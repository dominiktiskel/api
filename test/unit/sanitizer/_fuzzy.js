const sanitizer = require('../../../sanitizer/_fuzzy')();

module.exports.tests = {};

module.exports.tests.sanitize = function (test, common) {
  ['1', 'true', 1, true].forEach((value) => {
    test(`on: ${typeof value} ${value}`, (t) => {
      const clean = {};
      t.deepEqual(sanitizer.sanitize({ fuzzy: value }, clean), { errors: [], warnings: [] });
      t.deepEqual(clean, { fuzzy: true });
      t.end();
    });
  });
  [undefined, '', '0', 'false', 'yes'].forEach((value) => {
    test(`off, clean is left as it was: ${value}`, (t) => {
      const clean = {};
      sanitizer.sanitize({ fuzzy: value }, clean);
      t.deepEqual(clean, {});
      t.end();
    });
  });
  test('expected parameter', (t) => {
    t.deepEqual(sanitizer.expected(), [{ name: 'fuzzy' }]);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`SANITIZE _fuzzy: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
