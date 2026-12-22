const _ = require('lodash');
const peliasQuery = require('pelias-query');
const placeTypes = require('../helper/placeTypes');
const toMultiFields = require('./view/helper').toMultiFields;
const createVars = require('./autocomplete').createVars;
const splitStreetAndNumber = require('../helper/splitStreetAndNumber');
const streetType = require('../helper/streetType');

/**
  Fallback for autocomplete: streets and addresses whose street name is similar to the
  searched one ("Wejgla 9" finds "Rudolfa Weigla 9"). Only the street name may differ,
  the housenumber and the admin part still have to match.

  This query only collects candidates. middleware/rankFuzzyMatches puts them in order.
**/

const FUZZY_LAYERS = ['address', 'street'];

// candidates to fetch: one street can take many of them (9, 9a, 5b.. in several towns)
const CANDIDATES = 100;

// Without a town in the text only streets around the client count. The index has no usable country
// code, so this is also what keeps similar names from other countries out.
const RADIUS = '100km';

// "Warwick Road 9" when Warwick Road has no number 9: middleware/rankFuzzyMatches must know that the street
// is there, or it would offer Warwick Street 5. Without a town in the text it has to be this close.
const SAME_NAME_RADIUS = '15km';

// makes a more similar name outweigh a closer one when elasticsearch picks the candidates
const NAME_BOOST = 50;

const adminFields = placeTypes.concat(['locality_a', 'region_a', 'country_a']);

const views = {
  admin_multi_match_first: require('./view/admin_multi_match_first'),
  admin_multi_match_last: require('./view/admin_multi_match_last'),
  focus_point_filter: require('./view/focus_point_distance_filter')
};

function similarWords(fields, words) {
  return {
    multi_match: {
      type: 'best_fields',
      fields: fields,
      query: words,
      analyzer: 'peliasQuery',
      operator: 'and',
      fuzziness: 'AUTO',
      max_expansions: 500,
      // score a word by its similarity alone, ignoring how common it is
      fuzzy_rewrite: 'top_terms_boost_500',
      boost: NAME_BOOST
    }
  };
}

// The type (Road, вулиця) is not required, people leave it out or get it wrong. Matching it helps a little.
function similarName(fields, street) {
  const { words, typeWord } = streetType(street);
  const options = [similarWords(fields, words.join(' '))];
  // one word heard as two
  if (words.length > 1) { options.push(similarWords(fields, words.join(''))); }

  const view = { bool: { must: [{ dis_max: { queries: options } }] } };
  if (typeWord) { view.bool.should = [{ multi_match: { fields, query: typeWord, analyzer: 'peliasQuery' } }]; }
  return view;
}

// null when the text names a town or there is no focus point
function aroundFocusPoint(clean, distance) {
  return (vs) => {
    if (!_.isEmpty(_.get(clean, 'parsed_text.admin')) || !vs.isset('focus:point:lat') || !vs.isset('focus:point:lon')) { return null; }
    return {
      geo_distance: {
        distance,
        [vs.var('centroid:field')]: { lat: vs.var('focus:point:lat'), lon: vs.var('focus:point:lon') }
      }
    };
  };
}

// the street with exactly this name, whether it has the housenumber or not
function sameName(clean, target) {
  return (vs) => {
    const near = aroundFocusPoint(clean, SAME_NAME_RADIUS)(vs);
    if (!near && _.isEmpty(_.get(clean, 'parsed_text.admin'))) { return null; }
    const fields = toMultiFields(vs.var('phrase:field').get(), vs.var('lang').get());
    const query = streetType(target.street).words.join(' ');
    const name = { multi_match: { type: 'best_fields', fields, query, analyzer: 'peliasQuery', operator: 'and', boost: NAME_BOOST } };
    return { bool: { filter: [layerIs('street')].concat(near || []), must: [name] } };
  };
}

const layerIs = (layer) => ({ term: { layer } });

function streetView(clean, target, layers) {
  return (vs) => {
    const options = [];

    if (layers.includes('address')) {
      const must = [similarName(['address_parts.street'], target.street)];
      if (target.housenumber) {
        must.push({ match: { 'address_parts.number': { query: target.housenumber, analyzer: 'peliasHousenumber' } } });
      }
      options.push({ bool: { filter: [layerIs('address')], must } });
    }

    if (layers.includes('street')) {
      const fields = toMultiFields(vs.var('phrase:field').get(), vs.var('lang').get());
      options.push({ bool: { filter: [layerIs('street')], must: [similarName(fields, target.street)] } });
    } else if (target.housenumber) {
      const street = sameName(clean, target)(vs);
      if (street) { options.push(street); }
    }

    return { bool: { should: options, minimum_should_match: 1 } };
  };
}

function generateQuery(clean) {
  const layers = _.isEmpty(clean.layers) ? FUZZY_LAYERS : _.intersection(clean.layers, FUZZY_LAYERS);
  const target = splitStreetAndNumber(clean);

  // returning undefined tells the controller to skip this query
  if (_.isEmpty(layers) || !target) { return undefined; }

  const vs = createVars(clean);
  vs.var('size', CANDIDATES);
  // the street itself is fetched too, also when only addresses are asked for (see sameName)
  vs.var('layers', layers.length < FUZZY_LAYERS.length && target.housenumber ? FUZZY_LAYERS : layers);

  const query = new peliasQuery.layout.FilteredBooleanQuery();
  query.score(streetView(clean, target, layers), 'must');
  query.score(views.admin_multi_match_first(adminFields), 'must');
  query.score(views.admin_multi_match_last(adminFields), 'must');
  query.score(peliasQuery.view.focus(peliasQuery.view.leaf.match_all));

  // the same hard filters as in the autocomplete query
  query.filter(peliasQuery.view.sources);
  query.filter(peliasQuery.view.layers);
  query.filter(peliasQuery.view.boundary_rect);
  query.filter(peliasQuery.view.boundary_circle);
  query.filter(peliasQuery.view.leaf.multi_match('boundary_country'));
  query.filter(peliasQuery.view.categories);
  query.filter(peliasQuery.view.boundary_gid);
  query.filter(views.focus_point_filter);
  query.filter(aroundFocusPoint(clean, RADIUS));

  return {
    type: 'autocomplete_fuzzy',
    body: query.render(vs)
  };
}

module.exports = generateQuery;
