const { fold, tokenize, editDistance, coverage } = require('../../../helper/textSimilarity');

module.exports.tests = {};

module.exports.tests.fold = function (test, common) {
  test('fold: case and diacritics', (t) => {
    t.equal(fold('Łączna'), 'laczna');
    t.equal(fold('Brücknera'), 'brucknera');
    t.equal(fold('ŻÓŁĆ'), 'zolc');
    t.equal(fold('Ґонти'), 'гонти');
    t.equal(fold('В\'ячеслава'), 'вячеслава', 'no apostrophes, like in the index');
    t.equal(fold('Кам’янецька'), 'камянецька');
    t.end();
  });
  test('tokenize: punctuation and spaces', (t) => {
    t.deepEqual(tokenize('Barbary Hesse-Bukowskiej, 9a'), ['barbary', 'hesse', 'bukowskiej', '9a']);
    t.deepEqual(tokenize(' , '), []);
    t.end();
  });
};

module.exports.tests.editDistance = function (test, common) {
  test('editDistance', (t) => {
    t.equal(editDistance('weigla', 'weigla'), 0);
    t.equal(editDistance('wejgla', 'weigla'), 1, 'substitution');
    t.equal(editDistance('figwa', 'figowa'), 1, 'insertion');
    t.equal(editDistance('wiegla', 'weigla'), 1, 'swapped neighbours are one edit');
    t.equal(editDistance('', 'abc'), 3);
    t.equal(editDistance('abc', ''), 3);
    t.end();
  });
};

module.exports.tests.coverage = function (test, common) {
  const cover = (searched, name) => coverage(tokenize(searched), tokenize(name));

  test('coverage: words of the name which were not searched for do not matter', (t) => {
    t.equal(cover('Weigla', 'Rudolfa Weigla'), 1);
    t.equal(cover('Rudolfa Weigla', 'Rudolfa Weigla'), 1);
    t.end();
  });
  test('coverage: a closer name scores higher', (t) => {
    t.true(cover('Wejgla', 'Rudolfa Weigla') > cover('Wejgla', 'Wesoła'));
    t.end();
  });
  test('coverage: resembling only an earlier word scores lower', (t) => {
    t.true(cover('Mariacka', 'Mariana Rapackiego') < cover('Mariacka', 'Mariana'));
    t.end();
  });
  test('coverage: one word heard as two', (t) => {
    t.equal(cover('Кушні рука', 'Кушнірука'), 1);
    t.end();
  });
  test('coverage: nothing to compare', (t) => {
    t.equal(cover('', 'Wesoła'), 0);
    t.equal(cover('Wesoła', ''), 0);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`textSimilarity: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
