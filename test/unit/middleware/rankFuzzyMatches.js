const rankFuzzyMatches = require('../../../middleware/rankFuzzyMatches')();

const address = (street, number, locality, center_point) => ({
  layer: 'address',
  name: { default: `${street} ${number}` },
  address_parts: { street, number },
  parent: { locality: [locality] },
  center_point: center_point || { lat: 51.1, lon: 17.0 }
});

const street = (name, locality, center_point) => ({
  layer: 'street',
  name: { default: name },
  parent: { locality: [locality] },
  center_point: center_point || { lat: 51.1, lon: 17.0 }
});

function run(clean, data, query_type) {
  const req = { clean: Object.assign({ fuzzy: true }, clean) };
  const res = { data, meta: { query_type: query_type || 'autocomplete_fuzzy' } };
  rankFuzzyMatches(req, res, () => {});
  return res.data;
}
const labels = (docs) => docs.map(doc => `${doc.name.default}, ${doc.parent.locality[0]}`);
const wejgla5 = { parsed_text: { street: 'Wejgla', housenumber: '9', admin: 'Wrocław' } };

module.exports.tests = {};

module.exports.tests.marking = function (test, common) {
  test('without the flag nothing changes', (t) => {
    const docs = [address('Rudolfa Weigla', '9', 'Wrocław')];
    const before = JSON.stringify(docs);
    t.equal(JSON.stringify(run(Object.assign({}, wejgla5, { fuzzy: undefined }), docs)), before);
    t.end();
  });
  test('results of the autocomplete query are exact and keep their order', (t) => {
    const docs = run(wejgla5, [address('Wesoła', '9', 'Wrocław'), address('Rudolfa Weigla', '9', 'Wrocław')], 'autocomplete');
    t.deepEqual(docs.map(doc => doc.match_method), ['exact', 'exact']);
    t.deepEqual(labels(docs), ['Wesoła 9, Wrocław', 'Rudolfa Weigla 9, Wrocław']);
    t.false(docs[0].hasOwnProperty('match_similarity'));
    t.end();
  });
  test('results of the fallback are fuzzy and carry the similarity', (t) => {
    const [doc] = run(wejgla5, [address('Rudolfa Weigla', '9', 'Wrocław')]);
    t.equal(doc.match_method, 'fuzzy');
    t.equal(doc.match_similarity, 0.833);
    t.end();
  });
  test('no results', (t) => {
    t.deepEqual(run(wejgla5, []), []);
    t.end();
  });
};

module.exports.tests.ranking = function (test, common) {
  test('names which are not similar enough are dropped', (t) => {
    t.deepEqual(labels(run(wejgla5, [address('Wesoła', '9', 'Wrocław'), address('Rudolfa Weigla', '9', 'Wrocław')])),
      ['Rudolfa Weigla 9, Wrocław']);
    t.end();
  });
  test('the town from the text comes before the same name elsewhere', (t) => {
    const clean = { parsed_text: { street: 'Bukofa', housenumber: '3', admin: 'Wrocław' } };
    t.deepEqual(labels(run(clean, [address('Bukowa', '3', 'Żerniki Wrocławskie'), address('Bukowa', '3', 'Wrocław')])),
      ['Bukowa 3, Wrocław', 'Bukowa 3, Żerniki Wrocławskie']);
    t.end();
  });
  test('without a town the street nearer to the focus point comes first', (t) => {
    const clean = { parsed_text: { street: 'Bukofa' }, 'focus.point.lat': 51.1, 'focus.point.lon': 17.0 };
    t.deepEqual(labels(run(clean, [
      address('Bukowa', '3', 'Legnica', { lat: 51.2, lon: 16.2 }), address('Bukowa', '3', 'Wrocław', { lat: 51.1, lon: 17.0 })
    ])), ['Bukowa 3, Wrocław', 'Bukowa 3, Legnica']);
    t.end();
  });
  test('a street of another type needs an almost identical name', (t) => {
    const clean = { parsed_text: { street: 'Linkoln Road', housenumber: '9', admin: 'Manchester' } };
    t.deepEqual(labels(run(clean, [address('Lincoln Grove', '9', 'Manchester'), address('Lincoln Road', '9', 'Salford')])),
      ['Lincoln Road 9, Salford']);
    const [doc] = run({ parsed_text: { street: 'Edinburgh Street', admin: 'Manchester' } }, [street('Edinburgh Square', 'Manchester')]);
    t.equal(doc.match_similarity, 0.8);
    t.end();
  });
  test('of equally similar names the one with fewer unsaid words', (t) => {
    const clean = { parsed_text: { street: 'Зелеий провулок', admin: 'Житомир' } };
    t.deepEqual(labels(run(clean, [street('3-й Зелений провулок', 'Житомир'), street('Зелений провулок', 'Житомир')])),
      ['Зелений провулок, Житомир', '3-й Зелений провулок, Житомир']);
    t.end();
  });
  test('the exact housenumber hides 9a and 9b of the same street', (t) => {
    t.deepEqual(labels(run(wejgla5, ['9a', '9', '5B'].map(number => address('Rudolfa Weigla', number, 'Wrocław')))),
      ['Rudolfa Weigla 9, Wrocław']);
    t.end();
  });
  test('9a and 9b stay when there is no 9', (t) => {
    t.equal(run(wejgla5, ['9a', '5B'].map(number => address('Rudolfa Weigla', number, 'Wrocław'))).length, 2);
    t.end();
  });
};

module.exports.tests.unknownNumber = function (test, common) {
  const clean = { layers: ['address'], parsed_text: { street: 'Warwick Road', housenumber: '9', admin: 'Manchester' } };
  const other = () => address('Warwick Street', '9', 'Manchester');

  test('the street exists in the town, only its number is unknown: no other street', (t) => {
    t.deepEqual(run(clean, [other(), street('Warwick Road', 'Manchester')]), []);
    t.end();
  });
  test('the street exists in another town only: does not count', (t) => {
    t.deepEqual(labels(run(clean, [other(), street('Warwick Road', 'Salford')])), ['Warwick Street 9, Manchester']);
    t.end();
  });
  test('without a town in the text the street has to be near the focus point', (t) => {
    const near = { layers: ['address'], parsed_text: { street: 'Warwick Road', housenumber: '9' },
      'focus.point.lat': 51.1, 'focus.point.lon': 17.0 };
    t.deepEqual(run(near, [other(), street('Warwick Road', 'Salford', { lat: 51.15, lon: 17.0 })]), []);
    t.equal(run(near, [other(), street('Warwick Road', 'Salford', { lat: 51.5, lon: 17.0 })]).length, 1);
    t.end();
  });
  test('addresses on the street itself stay ("ulica Stawowa 4")', (t) => {
    const stawowa = { layers: ['address'], parsed_text: { street: 'ulica Stawowa', housenumber: '4', admin: 'Wrocław' } };
    const docs = [address('Sławowa', '4', 'Wrocław'), address('Stawowa', '4', 'Wrocław'), street('Stawowa', 'Wrocław')];
    t.deepEqual(labels(run(stawowa, docs)), ['Stawowa 4, Wrocław']);
    t.end();
  });
  test('streets are returned when they were asked for', (t) => {
    const both = Object.assign({}, clean, { layers: ['address', 'street'] });
    t.equal(run(both, [other(), street('Warwick Road', 'Manchester')]).length, 2);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`[middleware] rankFuzzyMatches: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
