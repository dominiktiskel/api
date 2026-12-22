const _ = require('lodash');

// "Braci Gierymskich 7", "Dluga 28b", "Polna 3/5"
const NUMBER_LAST = /^(.*\p{L}.*?)[\s,]+(\d+\s?\p{L}?(?:\s?[/-]\s?\d+\p{L}?)?)$/u;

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
    return { street: parsed.street, housenumber: parsed.housenumber };
  }

  const subject = _.trim(parsed.street || parsed.subject || _.get(clean, 'text', ''));
  const match = subject.match(NUMBER_LAST);
  if (match) { return { street: match[1], housenumber: match[2] }; }

  return /\p{L}/u.test(subject) ? { street: subject, housenumber: undefined } : undefined;
};
