/**
 * Similarity of a searched street name and a name from the index, used to rank the
 * candidates found by the fuzzy fallback query. Works on folded text (no case, no
 * diacritics, no apostrophes), the same way the elasticsearch analyzers see it.
 */

// letters which unicode decomposition does not split into a base letter and a mark
const UNDECOMPOSED = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ı': 'i', 'ґ': 'г' };

function fold(text) {
  return String(text)
    .toLowerCase()
    .replace(/['’ʼ`‘]/g, '')
    .replace(/[łøđßæœıґ]/g, c => UNDECOMPOSED[c])
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function tokenize(text) {
  return fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * Edit distance where a swap of two neighbouring letters counts as one edit
 * (optimal string alignment), like fuzzy_transpositions in elasticsearch.
 */
function editDistance(a, b) {
  let beforePrevious = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

function tokenSimilarity(a, b) {
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

// People leave out the first name, not the surname: "Weigla" for "Rudolfa Weigla". A search which
// only resembles an earlier word ("Mariacka" and "Mariana Rapackiego") is most likely a coincidence.
const LAST_WORD_MISSED = 0.1;

function coverageOf(words, name) {
  let total = 0;
  let weight = 0;
  let lastWordFound = false;
  words.forEach(word => {
    const similar = name.map(candidate => tokenSimilarity(word, candidate));
    const best = Math.max(...similar);
    lastWordFound = lastWordFound || similar[similar.length - 1] === best;
    total += word.length * best;
    weight += word.length;
  });
  return Math.max(0, total / weight - (lastWordFound ? 0 : LAST_WORD_MISSED));
}

/**
 * How well a name covers the searched words, from 0 to 1. Every searched word is compared
 * with its closest word of the name and longer words weigh more. Words of the name which
 * were not searched for do not matter, except the last one. Speech recognition may also
 * cut one word in two ("Кушні рука" for "Кушнірука"), so the words are tried joined too.
 *
 * @param {string[]} words searched, folded
 * @param {string[]} name words of the name, folded
 * @returns {number}
 */
function coverage(words, name) {
  if (!words.length || !name.length) { return 0; }
  return Math.max(coverageOf(words, name), words.length > 1 ? coverageOf([words.join('')], name) : 0);
}

module.exports = { fold, tokenize, editDistance, coverage };
