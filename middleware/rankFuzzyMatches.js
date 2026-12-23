const _ = require('lodash');
const field = require('../helper/fieldValue');
const similarity = require('../helper/textSimilarity');
const splitStreetAndNumber = require('../helper/splitStreetAndNumber');
const streetType = require('../helper/streetType');

/**
 * Only for requests with the `fuzzy` flag. Marks every result with the way it was found:
 *
 *   match_method      exact: by the autocomplete query, fuzzy: by the fallback query
 *                     (phonetic is set in middleware/rankSoundMatches)
 *   match_similarity  0 to 1, how close the street name is to the searched one (fuzzy only)
 *
 * and puts the fuzzy candidates in order: the most similar name first, then the nearest.
 * When the searched street exists here and only its housenumber is unknown, no other street
 * is offered: "Warwick Road 5" is not Warwick Street 5.
 */

// names less similar than this are not worth showing: two edits are fine in a word of seven letters
const MIN_SIMILARITY = 0.7;

// How much similarity a street loses for its place. With a town in the text ("Bukofa 3, Wrocław"):
// everything when it lies elsewhere. Without: the farther from the focus point the more, up to the limit (km).
const PLACE_PENALTY = 0.1;
const DISTANCE_LIMIT = 60;

// misplaced by no more than this (15 km, or the town from the text) is where the caller means
const HERE = 0.25;

// "Gloster Road" is rather Gloucester Road than Gloucester Street, a street of another type
// needs an almost identical name
const TYPE_PENALTY = 0.2;

// between equally similar names the one with fewer words left unsaid: "Зелений провулок", not "3-й Зелений провулок"
const UNSAID_WORD_PENALTY = 0.01;

const RADIANS = Math.PI / 180;

function distance(a, b) {
  const h = Math.sin((b.lat - a.lat) * RADIANS / 2) ** 2 +
    Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.sin((b.lon - a.lon) * RADIANS / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function streetNames(doc) {
  return _.castArray(doc.layer === 'street' ? _.get(doc, 'name.default') : _.get(doc, 'address_parts.street')).filter(_.isString);
}

// how far off the place of a result is, from 0 (right there) to 1
function misplaced(clean, doc) {
  const admin = similarity.tokenize(_.get(clean, 'parsed_text.admin') || '').join(' ');
  if (admin) {
    const towns = ['locality', 'localadmin'].map(layer => field.getStringValue(_.get(doc, ['parent', layer])));
    return towns.some(town => town && ` ${admin} `.includes(` ${similarity.tokenize(town).join(' ')} `)) ? 0 : 1;
  }
  const lat = clean['focus.point.lat'];
  const lon = clean['focus.point.lon'];
  return _.isFinite(lat) && _.isFinite(lon) ? Math.min(1, distance({ lat, lon }, doc.center_point) / DISTANCE_LIMIT) : 0;
}

// how similar a name is to the searched street, and the score to order by
function compare(searched, name) {
  const found = streetType(name);
  const words = similarity.coverage(searched.words, found.words);
  const otherType = searched.type && found.type && searched.type !== found.type;
  const similar = Math.max(0, words - (otherType ? TYPE_PENALTY : 0));
  const unsaid = Math.max(0, found.words.length - searched.words.length);
  return { similar, score: similar - unsaid * UNSAID_WORD_PENALTY };
}

function rank(clean, docs) {
  const target = splitStreetAndNumber(clean);
  const searched = streetType(target.street);
  const wantedNumber = similarity.fold(target.housenumber || '').replace(/\s/g, '');

  const candidates = docs.map(doc => {
    const names = streetNames(doc);
    const best = _.maxBy(names.map(name => compare(searched, name)), 'score') || { similar: 0, score: 0 };
    return {
      doc,
      similar: best.similar,
      score: best.score - misplaced(clean, doc) * PLACE_PENALTY,
      sameNumber: !!wantedNumber && similarity.fold(field.getStringValue(_.get(doc, 'address_parts.number'))) === wantedNumber,
      street: [doc.layer, similarity.fold(names[0] || ''), field.getStringValue(_.get(doc, 'parent.locality'))].join('|')
    };
  }).filter(candidate => candidate.similar >= MIN_SIMILARITY);

  // the query adds the street itself to an address search only to tell that it exists
  const unasked = !_.isEmpty(clean.layers) && !clean.layers.includes('street');
  const [streetsOnly, wanted] = _.partition(candidates, candidate => unasked && candidate.doc.layer === 'street');
  const exists = streetsOnly.some(candidate => candidate.similar === 1 && misplaced(clean, candidate.doc) <= HERE);
  const offered = exists ? wanted.filter(candidate => candidate.similar === 1) : wanted;

  // keep the results of one street in one town together
  const streets = _.values(_.groupBy(offered, 'street')).map(group => {
    // "5a" and "5b" only matter when there is no "5"
    const exact = group.filter(candidate => candidate.sameNumber);
    return { score: _.max(_.map(group, 'score')), group: exact.length ? exact : group };
  });

  return _.flatMap(_.orderBy(streets, 'score', 'desc'), 'group').map(candidate => {
    candidate.doc.match_method = 'fuzzy';
    candidate.doc.match_similarity = _.round(candidate.similar, 3);
    return candidate.doc;
  });
}

module.exports = () => (req, res, next) => {
  if (_.get(req, 'clean.fuzzy') !== true || _.isEmpty(_.get(res, 'data'))) { return next(); }

  if (_.get(res, 'meta.query_type') === 'autocomplete_fuzzy') {
    res.data = rank(req.clean, res.data);
  } else if (_.get(res, 'meta.query_type') !== 'autocomplete_sound') {
    res.data.forEach(doc => { doc.match_method = 'exact'; });
  }
  next();
};
