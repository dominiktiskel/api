const { tokenize } = require('./textSimilarity');

/**
 * Words for the type of a street. They say little about its name: "Baker Street" and
 * "Foster Street" share half of their letters and are still two different names.
 *
 * Only languages the fuzzy search was tested with. For another one the type is simply
 * treated as a part of the name.
 */
const TYPES = [
  // Polish: before the name
  { position: 'first', words: {
    ulica: ['ulica', 'ul'], aleja: ['aleja', 'aleje', 'al'], plac: ['plac', 'pl'], rondo: ['rondo'], skwer: ['skwer'],
    osiedle: ['osiedle', 'os']
  }},
  // English: after the name ("Grove Road" is a road, "St Marys Road" is not a street)
  { position: 'last', words: {
    road: ['road', 'rd'], street: ['street', 'st'], avenue: ['avenue', 'ave'], lane: ['lane', 'ln'], drive: ['drive', 'dr'],
    close: ['close'], grove: ['grove'], crescent: ['crescent'], court: ['court', 'ct'], place: ['place'], way: ['way'], walk: ['walk'],
    terrace: ['terrace'], gardens: ['gardens'], square: ['square'], mews: ['mews']
  }},
  // Ukrainian and Russian: on either side
  { position: 'any', words: {
    'вулиця': ['вулиця', 'вул', 'улица', 'ул'], 'провулок': ['провулок', 'пров', 'переулок', 'пер'], 'проспект': ['проспект', 'просп'],
    'бульвар': ['бульвар', 'бул'], 'площа': ['площа', 'площадь', 'пл'], 'шосе': ['шосе', 'шоссе'], 'узвіз': ['узвіз', 'спуск'],
    'проїзд': ['проїзд', 'проезд'], 'набережна': ['набережна', 'набережная'], 'тупик': ['тупик']
  }}
];

const lookup = new Map();
TYPES.forEach(({ position, words }) => Object.keys(words).forEach(type => words[type].forEach(word => {
  lookup.set(tokenize(word)[0], { type, position });
})));

// without these nothing is left to search for: "The Avenue"
const ARTICLES = new Set(['the']);

/**
 * @param {string} street
 * @returns {{words: string[], type: (string|undefined), typeWord: (string|undefined)}}
 *   the folded words of the name without the type, and the type when it was given
 */
module.exports = (street) => {
  const words = tokenize(street);
  const index = words.findIndex((word, i) => {
    const found = lookup.get(word);
    return found && (found.position === 'any' || i === (found.position === 'first' ? 0 : words.length - 1));
  });
  const rest = words.filter((_, i) => i !== index);
  if (index < 0 || rest.every(word => ARTICLES.has(word))) { return { words, type: undefined, typeWord: undefined }; }
  return { words: rest, type: lookup.get(words[index]).type, typeWord: words[index] };
};

// every spelling of the Ukrainian and Russian types
module.exports.CYRILLIC_TYPES = [].concat(...Object.values(TYPES.find(({ position }) => position === 'any').words));
