const _ = require('lodash');

// "Braci Gierymskich 7", "Dluga 28b", "Polna 3/5"
const NUMBER_LAST = /^(.*\p{L}.*?)[\s,]+(\d+\s?\p{L}?(?:\s?[/-]\s?\d+\p{L}?)?)$/u;

// The parser cuts the number off a name that starts with one: "4-й Транзитний провулок 21" becomes
// "й Транзитний провулок", number 21, and then the 5th and the 7th lane are as good as the 4th
function withItsNumber(text, street, housenumber) {
  const start = _.toString(text).indexOf(street);
  const cut = start > 0 && /^\p{Script=Cyrillic}/u.test(street) ? /(?<![\p{L}\p{N}])(\d+)-$/u.exec(text.slice(0, start)) : null;
  return cut && cut[1] !== housenumber ? `${cut[0]}${street}` : street;
}

/**
 * The street name and the housenumber of the searched text. The parser does not always
 * recognise a misspelled street, or takes the number for a part of it ("Gloster Road 5"),
 * then the number is taken from the end.
 *
 * @param {object} clean
 * @returns {{street: string, housenumber: (string|undefined)}|undefined}
 */
module.exports = (clean) => {
  const parsed = _.get(clean, 'parsed_text', {});

  // two streets: an intersection, which has no address and no single street
  if (!_.isEmpty(parsed.cross_street)) { return undefined; }

  if (!_.isEmpty(parsed.street) && !_.isEmpty(parsed.housenumber)) {
    return { street: withItsNumber(clean.text, parsed.street, parsed.housenumber), housenumber: parsed.housenumber };
  }

  const subject = _.trim(parsed.street || parsed.subject || _.get(clean, 'text', ''));
  const match = subject.match(NUMBER_LAST);
  if (match) { return { street: match[1], housenumber: match[2] }; }

  return /\p{L}/u.test(subject) ? { street: subject, housenumber: undefined } : undefined;
};
