const splitStreetAndNumber = require('./splitStreetAndNumber');

/**
  Ukrainian and Bulgarian streets often start with a number: "4-й Транзитний провулок 21".

  The parser splits words on the hyphen and takes any number for a housenumber, so that
  street became "й Транзитний провулок" (the 5th and the 7th lane are then as good as the
  4th one) and "3-тя Садова вулиця 5" became the street "тя Садова вулиця", number 3.

  hide() writes such a number with private use characters, so for the parser it is one word
  without digits, a part of the name. restore() turns the parsed fields back.
**/
const SYMBOLS = '0123456789-';
const FIRST = 0xE000;
const HIDDEN = /[\uE000-\uE00A]/g;

// "4-й", "3-тя", "192-га", "100-річчя" at the start of the text or after a comma. A word has to
// follow: "Садова 12-а" is a housenumber. In an address the hyphen may be missing ("4й", "3тя"),
// the map always has it; "12а" stays, that is a house too.
const START = '(?<=^\\s*|[,\\n\\t]\\s*)';
const HOUSE = '\\d{1,4}\\p{L}?(?:[/-]\\d+\\p{L}?)?';
const ORDINAL = new RegExp(
  `${START}(\\d+)(?:-|(?=(?:й|ша|га|тя|та|ма|го)\\s.*[\\s,]\\d))(\\p{Script=Cyrillic}+)(?=\\s+\\p{L})`, 'giu');

// "4-й Транзитний провулок, 21, Житомир"
const COMMA_BEFORE_HOUSE = new RegExp(`${START}(\\d+-?\\p{Script=Cyrillic}+\\s+\\p{L}[^,]*?)\\s*,\\s*(?=${HOUSE}\\s*(?:,|$))`, 'giu');

const hideSymbols = (text) => text.replace(/[\d-]/g, (c) => String.fromCharCode(FIRST + SYMBOLS.indexOf(c)));

module.exports.hide = (text) => text
  .replace(COMMA_BEFORE_HOUSE, '$1 ')
  .replace(ORDINAL, (_match, number, ending) => hideSymbols(`${number}-`) + ending);

module.exports.restore = (text) => text.replace(HIDDEN, (c) => SYMBOLS[c.charCodeAt(0) - FIRST]);

/**
  An address on such a street, before restore(). The housenumber goes last in the subject, as in
  the names in the index: "4 11-та лінія" is closer to "4-та лінія 11" than to "11-та лінія 4".
  The parser does not know "1-й провулок Кармелюка 5", then the number is taken from the end.
**/
module.exports.numberLast = (parsed_text) => {
  const { street, housenumber } = splitStreetAndNumber({ parsed_text }) || {};
  if (!housenumber || street.search(HIDDEN) !== 0) { return parsed_text; }
  return Object.assign({}, parsed_text, { subject: `${street} ${housenumber}`, street, housenumber });
};

module.exports.startsWithOrdinal = (street) => /^\d+-\p{Script=Cyrillic}/u.test(street || '');
