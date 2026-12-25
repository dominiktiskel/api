const _ = require('lodash');
const field = require('../helper/fieldValue');
const { fold, tokenize } = require('../helper/textSimilarity');
const splitStreetAndNumber = require('../helper/splitStreetAndNumber');
const languages = require('../helper/sound');

/**
 * Only for requests with the `fuzzy` flag. Picks, from the candidates of query/autocomplete_sound, the one
 * street that sounds like the searched one and marks its houses:
 *
 *   match_method      phonetic
 *   match_similarity  0 to 1, how alike the two names sound. 1 only for the very same name: "Wejgla" and
 *                     "Weigla" sound the same and are still a question for the customer
 *
 * It rather finds nothing than guesses: when two streets sound almost equally alike, and when the searched
 * street is there and only its housenumber is not ("Dolna 75" is not Rolna 75). Two spellings of one street, with
 * the house in the same place, are not two streets.
 */

// chosen on failed searches in Wrocław, then checked once on other cities
const MIN_SIMILARITY = 0.75;
const CLEAR_BY = 0.06;

const ALMOST_THE_SAME = 0.99;

// Two spellings of one street. Measured on the addresses of Ukraine and Lower Silesia: closer than this and with names
// this alike it was always one street, or the same spot. One word of two that differs ("Велика" and "Мала
// Арнаутська") gives 0.9 at most.
const SAME_PLACE_METRES = 50;
const SPELLINGS_ALIKE = 0.9;

const RADIANS = Math.PI / 180;
const METRES_IN_DEGREE = 111195;

const house = (number) => (/\d+/.exec(number) || [''])[0];

function streetNames(doc) {
  return _.castArray(doc.layer === 'street' ? _.get(doc, 'name.default') : _.get(doc, 'address_parts.street')).filter(_.isString);
}

function isInTown(clean, doc) {
  const admin = ` ${tokenize(_.get(clean, 'parsed_text.admin') || '').join(' ')} `;
  const towns = ['locality', 'localadmin'].map(layer => field.getStringValue(_.get(doc, ['parent', layer])));
  return towns.some(town => town && admin.includes(` ${tokenize(town).join(' ')} `));
}

// good enough within a country
const metres = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * RADIANS)) * METRES_IN_DEGREE;

// to tell which of two towns of the same name is nearer
function distance(clean, doc) {
  const focus = { lat: clean['focus.point.lat'], lon: clean['focus.point.lon'] };
  return _.isFinite(focus.lat) && _.isFinite(focus.lon) && doc.center_point ? metres(focus, doc.center_point) : 0;
}

const isNear = (doc, docs) => docs.some(other => doc.center_point && other.center_point &&
  metres(doc.center_point, other.center_point) <= SAME_PLACE_METRES);

/** The houses of the one street the caller may have meant, in order, or none. */
function pick(language, clean, docs) {
  const target = splitStreetAndNumber(clean);
  const said = language.heard(target.street);
  const wantedNumber = fold(target.housenumber).replace(/\s/g, '');
  const numberOf = doc => fold(field.getStringValue(_.get(doc, 'address_parts.number'))).replace(/\s/g, '');

  const streets = _.values(_.groupBy(docs, doc => fold(streetNames(doc)[0] || ''))).map(group => {
    const names = _.uniq(_.flatMap(group, streetNames));
    const name = _.maxBy(names, candidate => language.compare(said, candidate).score);
    const alike = group.filter(doc => doc.layer === 'address' && house(numberOf(doc)) === house(wantedNumber));
    // "5a" and "5b" only matter when there is no "5"
    const exact = alike.filter(doc => numberOf(doc) === wantedNumber);
    const houses = exact.length ? exact : alike;
    return Object.assign({ name, houses }, language.compare(said, name));
  });

  const itself = streets.filter(street => street.same);
  if (itself.length && !itself.some(street => street.houses.length)) { return []; }

  // the map may have one street as "Варненська вулиця" and "вулиця Варненська": first the one with the searched number
  const hasNumber = street => street.houses.some(doc => numberOf(doc) === wantedNumber);
  const [best, ...others] = _.orderBy(streets.filter(street => street.houses.length), ['score', hasNumber], ['desc', 'desc']);
  if (!best || best.similar < MIN_SIMILARITY) { return []; }

  const [spellings, rivals] = _.partition(others, street => street.houses.every(doc => isNear(doc, best.houses)) &&
    language.alikeNames(street.name, best.name) > SPELLINGS_ALIKE);
  if (rivals.some(street => street.score > best.score - CLEAR_BY && !language.sameName(street.name, best.name))) { return []; }

  // of two spellings the one in the language of the country, even when the other sounds more like the searched one
  const isLocal = street => street.similar >= MIN_SIMILARITY && !(language.foreign && language.foreign.test(street.name));
  const chosen = [best, ...spellings].find(isLocal) || best;
  const similarity = language.sameName(target.street, chosen.name) ? 1 : Math.min(chosen.similar, ALMOST_THE_SAME);

  return _.sortBy(chosen.houses, doc => distance(clean, doc)).map(doc => {
    doc.match_method = 'phonetic';
    doc.match_similarity = _.round(similarity, 3);
    return doc;
  });
}

module.exports = () => (req, res, next) => {
  if (_.get(req, 'clean.fuzzy') !== true || _.get(res, 'meta.query_type') !== 'autocomplete_sound') { return next(); }

  const docs = _.filter(res.data, doc => isInTown(req.clean, doc));
  const countryOf = doc => field.getStringValue(_.get(doc, 'parent.country'));
  res.data = _.flatMap(languages, language => pick(language, req.clean, docs.filter(doc => language.countries.includes(countryOf(doc)))));

  // Houses of the town were compared, so an empty answer is an answer: routes/v1 runs the fuzzy query only when
  // there were none, as in an index made without the sound fields.
  res.meta = docs.some(doc => doc.layer === 'address') ? res.meta : {};
  next();
};
