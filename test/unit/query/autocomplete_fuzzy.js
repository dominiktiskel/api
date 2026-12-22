const proxyquire = require('proxyquire').noCallThru();
const realPeliasConfig = require('pelias-config');
const config = { 'pelias-config': { generate: () => realPeliasConfig.generateDefaults() } };
const autocomplete = proxyquire('../../../query/autocomplete', config);
const generate = proxyquire('../../../query/autocomplete_fuzzy', { './autocomplete': autocomplete });

const cleanFor = (more) => Object.assign({
  text: 'Wejgla 9, Wrocław',
  parsed_text: { subject: '9 Wejgla', street: 'Wejgla', housenumber: '9', admin: 'Wrocław' },
  tokens: ['Wejgla', '9'], tokens_complete: ['Wejgla', '9'], tokens_incomplete: [],
  lang: { iso6391: 'pl' }
}, more);

// the per-layer options of the street view
const optionsOf = (rendered) => JSON.parse(JSON.stringify(rendered.body)).query.bool.must
  .map(view => view.bool && view.bool.should).find(Boolean);
const wordsOf = (street) => street.bool.must[0].dis_max.queries.map(query => query.multi_match);
const layerOf = (option) => option.bool.filter[0].term.layer;

module.exports.tests = {};

module.exports.tests.query = function (test, common) {
  test('address and street layers by default', (t) => {
    const rendered = generate(cleanFor());
    t.equal(rendered.type, 'autocomplete_fuzzy');
    t.deepEqual(optionsOf(rendered).map(layerOf), ['address', 'street']);
    t.end();
  });

  test('only the street name is fuzzy, the housenumber has to match', (t) => {
    const [street, number] = optionsOf(generate(cleanFor({ layers: ['address'] })))[0].bool.must;
    const [words] = wordsOf(street);
    t.equal(words.query, 'wejgla');
    t.deepEqual(words.fields, ['address_parts.street']);
    t.equal(words.fuzziness, 'AUTO');
    t.equal(words.operator, 'and');
    t.deepEqual(number, { match: { 'address_parts.number': { query: '9', analyzer: 'peliasHousenumber' } } });
    t.end();
  });

  test('the admin part is a separate, required and not fuzzy condition', (t) => {
    const withAdmin = JSON.stringify(generate(cleanFor()).body.query.bool.must.slice(1));
    t.true(withAdmin.includes('Wrocław'));
    t.false(withAdmin.includes('fuzziness'));
    t.end();
  });

  test('street layer: no housenumber condition', (t) => {
    const options = optionsOf(generate(cleanFor({ layers: ['street', 'locality'] })));
    t.deepEqual(options.map(layerOf), ['street']);
    t.equal(options[0].bool.must.length, 1);
    t.end();
  });

  test('address only: also the street with exactly this name, to know that it exists', (t) => {
    const rendered = generate(cleanFor({ layers: ['address'] }));
    const options = optionsOf(rendered);
    t.deepEqual(options.map(layerOf), ['address', 'street']);
    t.false(JSON.stringify(options[1]).includes('fuzziness'));
    t.true(JSON.stringify(rendered.body.query.bool.filter).includes('"layer":["address","street"]'));
    t.end();
  });

  test('the type of the street is optional', (t) => {
    const parsed_text = { street: 'Gloster Road', housenumber: '9', admin: 'Manchester' };
    const [street] = optionsOf(generate(cleanFor({ parsed_text })))[0].bool.must;
    t.equal(wordsOf(street)[0].query, 'gloster');
    t.equal(street.bool.should[0].multi_match.query, 'road');
    t.end();
  });

  test('several words are also searched for as one', (t) => {
    const parsed_text = { street: 'Кушні рука', housenumber: '3', admin: 'Хмельницький' };
    const [street] = optionsOf(generate(cleanFor({ parsed_text })))[0].bool.must;
    t.deepEqual(wordsOf(street).map(words => words.query), ['кушні рука', 'кушнірука']);
    t.end();
  });

  test('housenumber taken from the subject when the parser did not recognise a street', (t) => {
    const parsed_text = { subject: 'Braci Gierynskich 7', admin: 'Wrocław' };
    const must = optionsOf(generate(cleanFor({ parsed_text, layers: ['address'] })))[0].bool.must;
    t.equal(wordsOf(must[0])[0].query, 'braci gierynskich');
    t.equal(must[1].match['address_parts.number'].query, '7');
    t.end();
  });

  test('without a town in the text only the area around the focus point', (t) => {
    const distances = (more) => (JSON.stringify(generate(cleanFor(more)).body.query.bool.filter).match(/"distance":"\d+km"/g) || []);
    const focus = { 'focus.point.lat': 51.1, 'focus.point.lon': 17.0 };
    const noTown = { parsed_text: { street: 'Wejgla', housenumber: '9' } };
    t.true(distances(Object.assign({}, focus, noTown)).includes('"distance":"100km"'));
    t.false(distances(focus).includes('"distance":"100km"'), 'the town decides');
    t.false(distances(noTown).includes('"distance":"100km"'), 'no focus point');
    t.end();
  });

  test('skipped when there is nothing to look for', (t) => {
    t.equal(generate(cleanFor({ layers: ['venue'] })), undefined, 'other layers');
    t.equal(generate(cleanFor({ parsed_text: { street: 'Krzycka', cross_street: 'Sowia' } })), undefined, 'intersection');
    t.end();
  });

  test('keeps the filters of the autocomplete query', (t) => {
    const filters = JSON.stringify(generate(cleanFor({ sources: ['openstreetmap'], layers: ['address'] })).body.query.bool.filter);
    t.true(filters.includes('openstreetmap'));
    t.true(filters.includes('"layer":["address","street"]'));
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`autocomplete_fuzzy query: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
