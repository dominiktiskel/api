const proxyquire = require('proxyquire').noCallThru();
const realPeliasConfig = require('pelias-config');
const config = { 'pelias-config': { generate: () => realPeliasConfig.generateDefaults() } };
const autocomplete = proxyquire('../../../query/autocomplete', config);
const generate = proxyquire('../../../query/autocomplete_sound', { './autocomplete': autocomplete });

const cleanFor = (more) => Object.assign({
  text: 'ulica Wejgla 9, Wrocław',
  parsed_text: { subject: '9 ulica Wejgla', street: 'ulica Wejgla', housenumber: '9', admin: 'Wrocław' },
  tokens: ['Wejgla', '9'], tokens_complete: ['Wejgla', '9'], tokens_incomplete: [],
  lang: { iso6391: 'pl' }
}, more);
const render = (clean) => JSON.parse(JSON.stringify(generate(clean))).body;
const optionsOf = (body) => body.query.bool.must[0].bool.should;

module.exports.tests = {};

module.exports.tests.query = function (test, common) {
  test('houses with the number, on streets that share pieces of the name', (t) => {
    t.equal(generate(cleanFor()).type, 'autocomplete_sound');
    const [houses] = optionsOf(render(cleanFor()));
    t.deepEqual(houses.bool.must, [{ match: { 'address_parts.street.sound_pl': { query: 'wejgla', minimum_should_match: '20%' } } }]);
    t.true(JSON.stringify(houses.bool.filter).includes('{"address_parts.number":{"query":"9","analyzer":"peliasHousenumber"}}'));
    t.end();
  });
  test('the street itself comes too and outweighs the houses', (t) => {
    const street = optionsOf(render(cleanFor()))[1].constant_score;
    t.true(JSON.stringify(street.filter).includes('{"layer":"street"}'));
    t.false(JSON.stringify(street.filter).includes('address_parts.number'));
    t.true(street.boost >= 1000);
    t.end();
  });
  test('only in the town, and only in a country whose language is known', (t) => {
    const body = render(cleanFor());
    const filter = JSON.stringify(body.query.bool.filter);
    t.true(filter.includes('{"parent.locality":{"query":"Wrocław","operator":"and"}}'));
    t.true(filter.includes('{"parent.localadmin":{"query":"Wrocław","operator":"and"}}'));
    optionsOf(body).forEach(option => t.true(JSON.stringify(option).includes('{"parent.country":{"query":"Polska","operator":"and"}}')));
    t.end();
  });
  test('a town with its country: any of the names', (t) => {
    const parsed_text = { street: 'Wejgla', housenumber: '9', admin: 'Wrocław, Polska' };
    const filter = JSON.stringify(render(cleanFor({ parsed_text })).query.bool.filter);
    t.true(filter.includes('{"parent.locality":{"query":"Wrocław","operator":"and"}}'));
    t.true(filter.includes('{"parent.locality":{"query":"Polska","operator":"and"}}'));
    t.end();
  });
  test('the letters of the name choose the language', (t) => {
    const parsed_text = { street: 'вулиця Баришівська', housenumber: '12', admin: 'Житомир' };
    const options = optionsOf(render(cleanFor({ parsed_text })));
    t.equal(options.length, 2);
    const sound = { query: 'баришівська', minimum_should_match: '20%' };
    t.deepEqual(options[0].bool.must, [{ match: { 'address_parts.street.sound_uk': sound } }]);
    options.forEach(option => t.true(JSON.stringify(option).includes('{"parent.country":{"query":"Україна","operator":"and"}}')));
    t.end();
  });
  test('the hard filters of the request stay', (t) => {
    const filter = JSON.stringify(render(cleanFor({ sources: ['openstreetmap'] })).query.bool.filter);
    t.true(filter.includes('openstreetmap'));
    t.end();
  });
};

module.exports.tests.skipped = function (test, common) {
  const without = (key) => ({ parsed_text: Object.assign({ street: 'Wejgla', housenumber: '9', admin: 'Wrocław' }, { [key]: undefined }) });
  test('without a town', (t) => { t.equal(generate(cleanFor(without('admin'))), undefined); t.end(); });
  test('without a housenumber', (t) => {
    t.equal(generate(cleanFor(Object.assign({ text: 'Wejgla, Wrocław' }, without('housenumber')))), undefined);
    t.end();
  });
  test('in letters no language here is written with', (t) => {
    t.equal(generate(cleanFor({ parsed_text: { street: 'Αθηνάς', housenumber: '9', admin: 'Αθήνα' } })), undefined);
    t.end();
  });
  test('when addresses are not asked for', (t) => {
    t.equal(generate(cleanFor({ layers: ['street'] })), undefined);
    t.notEqual(generate(cleanFor({ layers: ['street', 'address'] })), undefined);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) { return tape('autocomplete sound query: ' + name, testFunction); }
  for (const testCase in module.exports.tests) { module.exports.tests[testCase](test, common); }
};
