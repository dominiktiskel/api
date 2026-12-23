/**
 * Polish: how names are read, and which sounds are easily taken for each other.
 *
 * `phones` turns the spelling into a string with one character per sound, so that "Wejgla" and "Weigla" or
 * "Strzegomska" and "Szczegomska" come out the same.
 *
 * The index has a coarser version of these rules (address_parts.street.sound_pl), only to collect candidates.
 */

// Sounds written with more than one letter. Capitals are only names for them:
// S sz, Z ż, C cz, D dż, X ś, Q ź, V ć, W dź, N ń, T dz
const VOWEL = '(?=[aeouyąęó])';
const SPELLING = [
  [/strz|szcz/g, 'SC'], [/([pkt])rz/g, '$1S'], [/rz/g, 'Z'], [/sch|sz/g, 'S'], [/cz/g, 'C'], [/dż/g, 'D'], [/ż/g, 'Z'],
  [new RegExp('dzi' + VOWEL, 'g'), 'W'], [/dź/g, 'W'], [/dzi/g, 'Wi'], [/dz/g, 'T'],
  [new RegExp('si' + VOWEL, 'g'), 'X'], [/si/g, 'Xi'], [/ś/g, 'X'],
  [new RegExp('zi' + VOWEL, 'g'), 'Q'], [/zi/g, 'Qi'], [/ź/g, 'Q'],
  [new RegExp('ci' + VOWEL, 'g'), 'V'], [/ci/g, 'Vi'], [/ć/g, 'V'],
  [new RegExp('ni' + VOWEL, 'g'), 'N'], [/ni/g, 'Ni'], [/ń/g, 'N'],
  [/ch/g, 'h'], [/ph/g, 'f'], [/th/g, 't'], [/ck/g, 'k'], [/qu/g, 'kv'], [/x/g, 'ks'], [/ó|oo|ou/g, 'u'], [/ee/g, 'i'],
  [/([ae])[iy](?![aeouąęó])/g, '$1j'], [/w/g, 'v'],
  [/ą(?=[bp])/g, 'om'], [/ę(?=[bp])/g, 'em'], [/ą$/g, 'o'], [/ę$/g, 'e'], [/ą/g, 'on'], [/ę/g, 'en'],
  // an i that only softens the letter before it
  [new RegExp('([bcfghklmnprstvz])i' + VOWEL, 'g'), '$1j']
];

function phones(word) {
  return SPELLING.reduce((text, [from, to]) => text.replace(from, to), word.toLowerCase().normalize('NFC'))
    // letters no rule knows (é, ü, ö) lose their mark; ł is a sound of its own
    .replace(/[^\u0020-\u007eł]/g, c => c.normalize('NFKD').replace(/[^\u0020-\u007e]/g, ''))
    .replace(/(.)\1+/g, '$1');
}

module.exports = {
  // the subfield of address_parts.street
  field: 'sound_pl',

  // the letters it is written with: a name in others is not looked for here
  script: /\p{Script=Latin}/u,

  // the names of the country in the index, there is no usable country code
  countries: ['Polska', 'Poland'],

  // "ulica Weigla" is looked up as "Weigla"
  types: {
    ulica: ['ulica', 'ulicy', 'ulicę', 'ul'], aleja: ['aleja', 'aleje', 'alei', 'al'], plac: ['plac', 'placu', 'pl'],
    osiedle: ['osiedle', 'os'], rondo: ['rondo'], skwer: ['skwer'], bulwar: ['bulwar']
  },

  phones,

  // a name said in another case: "na Drukarskiej" is Drukarska
  forms: word => [word, word.replace(/i?ej$/, 'a'), word.replace(/ą$/, 'a')],

  // [sounds, cost of one taken for another], where a completely different sound costs 1
  confused: [
    // voiced and voiceless
    ...['bp', 'dt', 'gk', 'vf', 'zs', 'ZS', 'QX', 'Tc', 'DC', 'WV'].map(sounds => [sounds, 0.3]),
    // s, sz and ś
    ...['sSX', 'zZQ', 'cCV', 'TDW', 'nN'].map(sounds => [sounds, 0.3]),
    ...['sSXzZQ', 'cCVTDW', 'sc', 'SC', 'XV', 'zT', 'ZD', 'QW', 'tC', 'tV', 'dW'].map(sounds => [sounds, 0.5]),
    ['iy', 0.2], ['ij', 0.3], ['ey', 0.4], ['ou', 0.4], ['ao', 0.5], ['ae', 0.5], ['ei', 0.5], ['aeiouy', 0.7],
    ['mn', 0.4], ['mN', 0.5], ['lł', 0.3], ['łu', 0.3], ['łv', 0.5],
    ...['rl', 'lj', 'hk', 'hf', 'hg', 'vm', 'bv', 'bm', 'dn', 'jN'].map(sounds => [sounds, 0.6])
  ],

  // [sounds, cost of one missed or added], others cost 1
  missed: [['jhłiy', 0.5], ['nmN', 0.6], ['aeou', 0.7]]
};
