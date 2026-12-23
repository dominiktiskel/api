const split = require('../../../helper/splitStreetAndNumber');

module.exports.tests = {};

module.exports.tests.parsed = function (test, common) {
  test('street and housenumber recognised by the parser', (t) => {
    t.deepEqual(split({ parsed_text: { subject: '9 Wejgla', street: 'Wejgla', housenumber: '9' } }),
      { street: 'Wejgla', housenumber: '9' });
    t.end();
  });
  test('street without a housenumber', (t) => {
    t.deepEqual(split({ parsed_text: { subject: 'Wejgla', street: 'Wejgla' } }), { street: 'Wejgla', housenumber: undefined });
    t.end();
  });
  test('number taken for a part of the street by the parser', (t) => {
    t.deepEqual(split({ parsed_text: { subject: 'Gloster Road 9', street: 'Gloster Road 9' } }),
      { street: 'Gloster Road', housenumber: '9' });
    t.end();
  });
  test('intersection', (t) => {
    t.equal(split({ parsed_text: { street: 'Krzycka', cross_street: 'Sowia' } }), undefined);
    t.end();
  });
};

module.exports.tests.subject = function (test, common) {
  const cases = {
    'Braci Gierynskich 7': ['Braci Gierynskich', '7'],
    'Dluga 28b': ['Dluga', '28b'],
    'Dluga 28 b': ['Dluga', '28 b'],
    'Polna 3/9': ['Polna', '3/9'],
    'Wejgla': ['Wejgla', undefined],
    '3 Maja 7': ['3 Maja', '7'],
    '3 Maja': ['3 Maja', undefined]
  };
  Object.keys(cases).forEach((subject) => {
    test(`number taken from the end of the subject: ${subject}`, (t) => {
      t.deepEqual(split({ parsed_text: { subject } }), { street: cases[subject][0], housenumber: cases[subject][1] });
      t.end();
    });
  });
  test('no parsed text: falls back to the whole text', (t) => {
    t.deepEqual(split({ text: 'Wejgla 9' }), { street: 'Wejgla', housenumber: '9' });
    t.end();
  });
  test('a number the parser cut off the name comes back', (t) => {
    const parsed = (text, street, housenumber) => split({ text, parsed_text: { street, housenumber } }).street;
    t.equal(parsed('4-й Тланситний провулок 21, Житомир', 'й Тланситний провулок', '21'), '4-й Тланситний провулок');
    t.equal(parsed('4-й Житомир', 'й Житомир', '4'), 'й Житомир');
    t.equal(parsed('Київська 21, Житомир', 'Київська', '21'), 'Київська');
    t.equal(parsed('12-14 High Street', 'High Street', '14'), 'High Street');
    t.end();
  });
  test('no letters: not a street', (t) => {
    t.equal(split({ text: '50-001' }), undefined);
    t.equal(split({}), undefined);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`splitStreetAndNumber: ${name}`, testFunction);
  }
  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
