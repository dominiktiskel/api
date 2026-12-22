const streetType = require('../../../helper/streetType');

module.exports.tests = {};

module.exports.tests.split = function (test, common) {
  const cases = {
    // text: [words, type]
    'ulica Wejgla': [['wejgla'], 'ulica'],
    'Plac Solny': [['solny'], 'plac'],
    'Rudolfa Weigla': [['rudolfa', 'weigla'], undefined],
    'Gloucester Rd': [['gloucester'], 'road'],
    'Grove Road': [['grove'], 'road'],
    'St Marys Road': [['st', 'marys'], 'road'],
    'The Avenue': [['the', 'avenue'], undefined],
    'Барашівська вулиця': [['барашівська'], 'вулиця'],
    'вул. Барашівська': [['барашівська'], 'вулиця'],
    '1-й провулок Кармелюка': [['1', 'и', 'кармелюка'], 'провулок'],
    'Садовая улица': [['садовая'], 'вулиця'],
    'Rondo': [['rondo'], undefined]
  };
  Object.keys(cases).forEach((text) => {
    test(text, (t) => {
      const { words, type } = streetType(text);
      t.deepEqual([words, type], cases[text]);
      t.end();
    });
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`streetType: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
