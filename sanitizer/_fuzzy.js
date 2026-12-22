const _ = require('lodash');

/**
 * Opt-in flag for the fuzzy fallback: when nothing matches the text exactly, look for
 * streets with a similar name. clean.fuzzy is only set when the flag is on, so requests
 * without it are handled and echoed exactly as before.
 */
function _sanitize(raw, clean) {
  if (_.includes(['true', '1', 1, true], _.get(raw, 'fuzzy'))) {
    clean.fuzzy = true;
  }
  return { errors: [], warnings: [] };
}

module.exports = () => ({
  sanitize: _sanitize,
  expected: () => [{ name: 'fuzzy' }]
});
