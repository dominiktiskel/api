const _ = require('lodash');
const peliasQuery = require('pelias-query');
const toMultiFields = require('./view/helper').toMultiFields;
const createVars = require('./autocomplete').createVars;
const splitStreetAndNumber = require('../helper/splitStreetAndNumber');
const addHardFilters = require('./view/hard_filters');
const languages = require('../helper/sound');

/**
  Fallback for autocomplete, before the fuzzy one: houses with the searched number, in the searched
  town, on streets that sound like the searched one ("Betowena 5, Wrocław").

  Only for a text with a town and a housenumber, and only in countries whose language is in helper/sound.
  This query only collects candidates. middleware/rankSoundMatches compares the names.
**/

// One street can take a few of them (5, 5a, 5b). With 200 the right street was among them in all but one of 538 searches.
const CANDIDATES = 300;

// the least part of the searched name's pieces of two and three letters a candidate has to share
const SHARED_PIECES = '20%';

// The street itself, whether it has the housenumber or not, must not be crowded out by the houses
const STREET_BOOST = 1000;

const layerIs = (layer) => ({ term: { layer } });
const anyOf = (should) => ({ bool: { should, minimum_should_match: 1 } });

// "Wrocław" or "Wrocław, Polska"
function inTown(admin) {
  const names = admin.split(',').map(_.trim).filter(Boolean);
  const fields = ['parent.locality', 'parent.localadmin'];
  return anyOf(_.flatMap(names, query => fields.map(field => ({ match: { [field]: { query, operator: 'and' } } }))));
}

const inCountry = (names) => anyOf(names.map(query => ({ match: { 'parent.country': { query, operator: 'and' } } })));

function houses(language, target) {
  return {
    bool: {
      filter: [
        layerIs('address'),
        inCountry(language.countries),
        { match: { 'address_parts.number': { query: target.housenumber, analyzer: 'peliasHousenumber' } } }
      ],
      must: [{
        match: {
          [`address_parts.street.${language.field}`]: {
            query: language.words(target.street).join(' '),
            minimum_should_match: SHARED_PIECES
          }
        }
      }]
    }
  };
}

// a street with the searched name or one that is spelled almost like it
function streetItself(language, target) {
  return (vs) => ({
    constant_score: {
      filter: {
        bool: {
          filter: [
            layerIs('street'),
            inCountry(language.countries),
            {
              multi_match: {
                type: 'best_fields',
                fields: toMultiFields(vs.var('phrase:field').get(), vs.var('lang').get()),
                query: language.words(target.street).join(' '),
                analyzer: 'peliasQuery',
                operator: 'and',
                fuzziness: 'AUTO'
              }
            }
          ]
        }
      },
      boost: STREET_BOOST
    }
  });
}

function generateQuery(clean) {
  const target = splitStreetAndNumber(clean);
  const admin = _.get(clean, 'parsed_text.admin');

  // returning undefined tells the controller to skip this query
  if (!target || !target.housenumber || _.isEmpty(admin)) { return undefined; }
  if (!_.isEmpty(clean.layers) && !clean.layers.includes('address')) { return undefined; }

  const spoken = languages.filter(language => language.script.test(target.street));
  if (_.isEmpty(spoken)) { return undefined; }

  const vs = createVars(clean);
  vs.var('size', CANDIDATES);
  vs.var('layers', ['address', 'street']);

  const query = new peliasQuery.layout.FilteredBooleanQuery();
  query.score((vs) => anyOf(_.flatMap(spoken, language => [houses(language, target), streetItself(language, target)(vs)])), 'must');
  query.filter(() => inTown(admin));
  addHardFilters(query);

  return {
    type: 'autocomplete_sound',
    body: query.render(vs)
  };
}

module.exports = generateQuery;
