/**
 * Ukrainian, see pl.js for what the parts are.
 *
 * Callers mix it with Russian, so letters and endings that only Russian has are read too ("Киевская").
 * Many streets share a name and differ in the type: вулиця Миру and провулок Миру, 1-й and 2-й провулок
 * Кармелюка. The type and the number therefore count here, which they do not in Polish.
 */

// Ѕ дз, Џ дж: one character per sound
const IOTATED = '(?<=^|[аеиіоуєюяїь])';
const SPELLING = [
  [/ё/g, 'йо'], [/ы/g, 'и'], [/э/g, 'е'], [/ъ/g, ''],
  [new RegExp(IOTATED + 'я', 'g'), 'йа'], [new RegExp(IOTATED + 'ю', 'g'), 'йу'], [new RegExp(IOTATED + 'є', 'g'), 'йе'], [/ї/g, 'йі'],
  // after a consonant they only soften it
  [/я/g, 'а'], [/ю/g, 'у'], [/є/g, 'е'], [/ь/g, ''],
  [/щ/g, 'шч'], [/дж/g, 'Џ'], [/дз/g, 'Ѕ'],
  // said as one: Братська, Проїзна, Тисменицька
  [/[тд]с|тц/g, 'ц'], [/[сз]ш/g, 'ш'], [/[сз]ч/g, 'шч'], [/стн/g, 'сн'], [/здн/g, 'зн'], [/стл/g, 'сл'],
  [/(.)\1+/g, '$1']
];

const phones = (word) => SPELLING.reduce((text, [from, to]) => text.replace(from, to), word.toLowerCase().normalize('NFC'));

// "Перший провулок", "1-й провулок" and "1-ша лінія" have the same number
const ORDINALS = [
  'перш', 'друг', 'трет', 'четверт', 'п[ʼ\'’]?ят', 'шост', 'сьом', 'восьм', 'дев[ʼ\'’]?ят', 'десят'
].map((stem, i) => [new RegExp(`(?<!\\p{L})${stem}(ий|ій|ого|ього|ому|ьому|а|я|ої|ьої|у|ю|е|є)(?!\\p{L})`, 'giu'), String(i + 1)]);

function clean(name) {
  return ORDINALS.reduce((text, [from, to]) => text.replace(from, to), name)
    .replace(/(\d)\s?-\s?(ша|га|тя|та|ма|ий|ій|й|а|я|е|є)(?!\p{L})/giu, '$1')
    .replace(/['’ʼ`]/g, '');
}

module.exports = {
  field: 'sound_uk',
  script: /\p{Script=Cyrillic}/u,
  countries: ['Україна', 'Ukraine'],

  types: {
    'вулиця': ['вулиця', 'вулиці', 'вулицю', 'вулицею', 'вул', 'улица', 'улице', 'улицу', 'ул'],
    'провулок': ['провулок', 'провулку', 'провулка', 'пров', 'переулок', 'переулке', 'пер'],
    'проспект': ['проспект', 'проспекті', 'проспекту', 'проспекте', 'просп'],
    'бульвар': ['бульвар', 'бульварі', 'бульвару', 'бульваре', 'бул'],
    'площа': ['площа', 'площі', 'площу', 'площадь', 'площади', 'пл'],
    'майдан': ['майдан', 'майдані'],
    'проїзд': ['проїзд', 'проїзді', 'проїзду', 'проізд', 'проезд', 'проезде'],
    'шосе': ['шосе', 'шоссе'],
    'узвіз': ['узвіз', 'узвозі', 'спуск'],
    'тупик': ['тупик', 'тупику', 'тупік'],
    'алея': ['алея', 'алеї', 'аллея']
  },
  usualType: 'вулиця',
  // "вулиця Миру" for провулок Миру; "Миру" for провулок Миру; "Кармелюка" for 1-й провулок Кармелюка
  penalties: { otherType: 0.15, unsaidType: 0.07, unsaidNumber: 0.1 },

  clean,
  phones,

  // A name written in Russian. The map has some addresses twice: Дерибасівська вулиця 10 and Дерибасовская улица 10.
  foreign: /[ёъыэ]|(ая|ский)(?!\p{L})|(?<!\p{L})(улица|переулок|площадь|проезд|аллея|шоссе)(?!\p{L})/iu,

  // on Київській, Київську; on Луговому; Russian Киевская, на Киевской
  forms: word => [
    word, word.replace(/(ій|ої|ой|ая)$/, 'а'), word.replace(/(ськ|цьк|зьк|н|в)у$/, '$1а'), word.replace(/(ому|ім|ый)$/, 'ий')
  ],

  confused: [
    // voiced and voiceless
    ...['бп', 'дт', 'зс', 'жш', 'ґк', 'Џч', 'Ѕц', 'вф'].map(sounds => [sounds, 0.3]),
    // г is a voiced х, and is written for ґ
    ['гхґ', 0.3], ['гк', 0.5], ['хк', 0.5],
    ...['сш', 'зж', 'цч', 'ЅЏ'].map(sounds => [sounds, 0.4]),
    ...['сц', 'шч', 'зЅ', 'жЏ', 'цт', 'дЅ'].map(sounds => [sounds, 0.5]),
    // unstressed е and и are nearly one sound
    ['еи', 0.2], ['иі', 0.2], ['іе', 0.4], ['оу', 0.4], ['оа', 0.4], ['аеиіоу', 0.7],
    ['ійи', 0.3], ['ву', 0.3], ['мн', 0.4],
    ...['рл', 'лй', 'лв', 'хф', 'гв', 'вм', 'вб', 'бм', 'дн'].map(sounds => [sounds, 0.6])
  ],

  // nobody leaves the number of a street out or adds one by mistake
  missed: [['йгхві', 0.5], ['нм', 0.6], ['аеиоу', 0.7], ['0123456789', 2]]
};
