const _ = require('lodash');
const { fold } = require('./textSimilarity');

/**
 * How alike a searched street name and a name from the index sound, from 0 to 1.
 *
 * The rules of a language are in helper/sound. For each one:
 *
 *   const sound = soundSimilarity(require('./sound/pl'));
 *   sound.compare(sound.heard('Wejgla'), 'Rudolfa Weigla')   { similar: 1, score: 0.995, same: true }
 */

// the caller said a word the street does not have
const EXTRA_WORD_PENALTY = 0.1;

// the street has a word the caller did not say: "Weigla" is Rudolfa Weigla
const UNSAID_WORD_PENALTY = 0.005;

// a shorter word names a street only when it is the last one: not "3" for 3 Maja
const SHORTEST_WORD = 4;

// the cost of a sound taken for another one, both ways, the lowest when a pair is in more than one group
function costs(groups) {
  const table = new Map();
  groups.forEach(([sounds, cost]) => _.forEach(sounds.split(''), (a, i, all) => all.forEach(b => {
    if (a !== b) { table.set(a + b, Math.min(cost, table.has(a + b) ? table.get(a + b) : 1)); }
  })));
  return table;
}

const countNumbers = words => words.filter(word => /^\d/.test(word)).length;

module.exports = (language) => {
  const types = new Map(_.flatMap(_.toPairs(language.types), ([type, words]) => words.map(word => [word, type])));
  // a language that does not set them ignores the type and an unsaid number
  const penalties = _.defaults({}, language.penalties, { otherType: 0, unsaidType: 0, unsaidNumber: 0 });
  const clean = language.clean || _.identity;
  const confused = costs(language.confused);
  const missed = new Map(_.flatMap(language.missed, ([sounds, cost]) => sounds.split('').map(sound => [sound, cost])));

  const costOfMissing = sound => missed.get(sound) || 1;
  const costOfChange = (a, b) => a === b ? 0 : confused.get(a + b) || 1;

  // 1 for the same sounds, less for each one changed, missed or added
  function alike(a, b) {
    if (!a || !b) { return 0; }
    if (a === b) { return 1; }
    let previous = [0];
    for (let j = 0; j < b.length; j++) { previous.push(previous[j] + costOfMissing(b[j])); }
    for (let i = 0; i < a.length; i++) {
      const current = [previous[0] + costOfMissing(a[i])];
      for (let j = 0; j < b.length; j++) {
        current.push(Math.min(
          previous[j] + costOfChange(a[i], b[j]),
          previous[j + 1] + costOfMissing(a[i]),
          current[j] + costOfMissing(b[j])
        ));
      }
      previous = current;
    }
    return Math.max(0, 1 - previous[b.length] / Math.max(a.length, b.length));
  }

  // the words of a name without its type, in lower case. Marks stay: "ł" and "l" are two sounds.
  const allWords = name => clean(String(name || '').normalize('NFC')).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

  function words(name) {
    const all = allWords(name);
    const rest = all.filter(word => !types.has(word));
    return rest.length ? rest : all;
  }

  // the type of a street, only in languages where it tells two streets apart
  function typeOf(name) {
    if (!language.penalties) { return undefined; }
    return types.get(allWords(name).find(word => types.has(word)));
  }

  const sameName = (a, b) => _.isEqual(words(a).map(fold), words(b).map(fold)) &&
    (typeOf(a) || language.usualType) === (typeOf(b) || language.usualType);

  // How alike two names from the index are, when they may be two spellings of one street. 0 for streets of another
  // type or number: "1-й провулок Миру" is next to "2-й провулок Миру".
  function alikeNames(a, b) {
    const numbers = name => allWords(name).filter(word => /^\d/.test(word));
    if ((typeOf(a) || language.usualType) !== (typeOf(b) || language.usualType) || !_.isEqual(numbers(a), numbers(b))) { return 0; }
    return Math.max(compare(heard(a), b).similar, compare(heard(b), a).similar);
  }

  // what the caller may have meant, as sounds: the whole name, or only its last word with a penalty for the words left out
  function heard(name) {
    const said = words(name);
    const type = typeOf(name);
    const last = _.last(said) || '';
    const endings = _.uniq(language.forms(last));
    const whole = endings.map(word => ({ sounds: said.slice(0, -1).concat(word).map(language.phones).join(''), type, left: 0 }));
    const short = said.length > 1 && last.length > SHORTEST_WORD;
    const left = (said.length - 1) * EXTRA_WORD_PENALTY + countNumbers(said.slice(0, -1)) * penalties.unsaidNumber;
    return whole.concat(short ? endings.map(word => ({ sounds: language.phones(word), type, left })) : []);
  }

  // the parts of a name a caller may use for it: words in a row, or the first and the last of them
  const parts = _.memoize((name) => {
    const all = words(name);
    const sounds = all.map(language.phones);
    const lengths = all.map(word => word.length);
    const numbers = (from, to) => countNumbers(all.slice(from, to));
    const list = [];
    for (let from = 0; from < sounds.length; from++) {
      for (let to = from; to < sounds.length; to++) {
        if (from === to && to < sounds.length - 1 && lengths[from] < SHORTEST_WORD) { continue; }
        const outside = numbers(0, from) + numbers(to + 1);
        list.push({ sounds: sounds.slice(from, to + 1).join(''), unsaid: sounds.length - (to - from + 1), unsaidNumbers: outside });
        if (to - from >= 2) {
          list.push({ sounds: sounds[from] + sounds[to], unsaid: sounds.length - 2, unsaidNumbers: outside + numbers(from + 1, to) });
        }
      }
    }
    return { list, type: typeOf(name) || language.usualType };
  });
  // names repeat from one request to the next, but the memory must not grow forever
  const remembered = (name) => {
    if (parts.cache.size > 20000) { parts.cache.clear(); }
    return parts(name);
  };

  /**
   * @param {object[]} said from heard()
   * @param {string} name from the index
   * @returns {{similar: number, score: number, same: boolean}} the similarity, the score to order by,
   *   and whether the whole searched name sounds the same as (a part of) this one
   */
  function compare(said, name) {
    const best = { similar: 0, score: 0, same: false };
    const { list, type } = remembered(name);
    list.forEach(part => said.forEach((heard, i) => {
      const otherType = !!heard.type && heard.type !== type;
      const similar = Math.max(0, alike(heard.sounds, part.sounds) - heard.left - (otherType ? penalties.otherType : 0));
      const score = similar - part.unsaid * UNSAID_WORD_PENALTY - part.unsaidNumbers * penalties.unsaidNumber -
        (!heard.type && type !== language.usualType ? penalties.unsaidType : 0);
      if (score > best.score) { Object.assign(best, { similar, score }); }
      best.same = best.same || (i === 0 && !otherType && heard.sounds === part.sounds);
    }));
    return best;
  }

  return { words, heard, compare, alike, sameName, alikeNames };
};
