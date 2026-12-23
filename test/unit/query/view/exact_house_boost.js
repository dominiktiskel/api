const { Vars } = require('pelias-query');
const defaults = require('../../../../query/autocomplete_defaults');
const view = require('../../../../query/view/exact_house_boost');

module.exports.tests = {};

module.exports.tests.view = function (test, common) {
  const render = (input) => {
    const vs = new Vars(defaults);
    vs.var('lang', 'uk');
    Object.keys(input).forEach((key) => vs.var(`input:${key}`, input[key]));
    return view(vs);
  };

  test('street which starts with a number', (t) => {
    const { constant_score } = JSON.parse(JSON.stringify(render({ street: '4-й Транзитний провулок', housenumber: '8' })));
    const { multi_match } = constant_score.filter;
    t.true(constant_score.boost > 1);
    t.equal(multi_match.type, 'phrase');
    t.equal(multi_match.query, '4-й Транзитний провулок 8', 'as in the name of the address');
    t.deepEqual(multi_match.fields, ['phrase.default', 'phrase.uk'], 'whole words, 8 is not 8а');
    t.end();
  });
  test('nothing added to any other query', (t) => {
    t.equal(render({ street: 'Садова вулиця', housenumber: '8' }), null);
    t.equal(render({ street: '3 Maja', housenumber: '5' }), null);
    t.equal(render({ street: '4-й Транзитний провулок' }), null, 'no housenumber');
    t.equal(render({ housenumber: '8' }), null, 'no street');
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`exact_house_boost ${name}`, testFunction);
  }

  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
