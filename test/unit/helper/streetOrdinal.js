const { hide, restore, numberLast, startsWithOrdinal } = require('../../../helper/streetOrdinal');

module.exports.tests = {};

module.exports.tests.ordinals = function (test, common) {
  const ordinals = {
    '4-й Транзитний провулок 21': '4-й Транзитний провулок 21',
    '3-тя Садова вулиця 5, Київ': '3-тя Садова вулиця 5, Київ',
    '192-га Садова вулиця': '192-га Садова вулиця',
    '1-а Садова вулиця 5': '1-а Садова вулиця 5',
    '100-річчя Перемоги вулиця 5': '100-річчя Перемоги вулиця 5',
    // the map always has the hyphen
    '4й Транзитний провулок 21': '4-й Транзитний провулок 21',
    '3тя Садова вулиця 5': '3-тя Садова вулиця 5',
    // a comma before the housenumber
    '4-й Транзитний провулок, 21, Житомир': '4-й Транзитний провулок 21, Житомир',
    '1-й провулок Добролюбова, 4А': '1-й провулок Добролюбова 4А',
  };
  Object.keys(ordinals).forEach((text) => {
    test(`one word without digits: ${text}`, (t) => {
      const hidden = hide(text);
      t.notOk(/[\d-]/.test(hidden.split(' ')[0]), 'no digits and no hyphen');
      t.equal(restore(hidden), ordinals[text], 'restored');
      t.end();
    });
  });

  test('also after a comma', (t) => {
    const hidden = hide('Житомир, 4-й Транзитний провулок 21');
    t.notOk(/4-й/.test(hidden));
    t.equal(restore(hidden), 'Житомир, 4-й Транзитний провулок 21');
    t.end();
  });
};

module.exports.tests.untouched = function (test, common) {
  [
    '3 Maja 5, Wrocław', '1 Maja 5', '3 Maja, 5, Wrocław', '3-go Maja 5', '11 Listopada 12-14', '8 Березня 5',
    '10-12 Main Street, London', '12-a Main Street', '26th Street', '4 Main Street',
    'Садова вулиця 12-а, Київ', 'Садова вулиця 12-а Київ', '12а Садова вулиця', '12-14 Садова вулиця',
    '4-й', '4-й, Житомир', 'провулок 4-й Транзитний 21', '1ша Лінія, Київ', '',
  ].forEach((text) => {
    test(`left as it is: ${text}`, (t) => {
      t.equal(hide(text), text);
      t.equal(restore(text), text);
      t.end();
    });
  });

  test('a postcode after the street is not its housenumber', (t) => {
    t.equal(restore(hide('4-й Транзитний провулок, 10001, Житомир')), '4-й Транзитний провулок, 10001, Житомир');
    t.end();
  });
};

module.exports.tests.numberLast = function (test, common) {
  const restored = (parsed) => Object.fromEntries(Object.entries(numberLast(parsed)).map(([k, v]) => [k, restore(v)]));

  test('housenumber goes last in the subject', (t) => {
    const street = hide('11-та лінія');
    t.deepEqual(restored({ subject: `4 ${street}`, street, housenumber: '4', admin: 'Київ' }),
      { subject: '11-та лінія 4', street: '11-та лінія', housenumber: '4', admin: 'Київ' });
    t.end();
  });
  test('street not recognised by the parser', (t) => {
    t.deepEqual(restored({ subject: hide('1-й провулок Кармелюка 5'), admin: 'Житомир' }),
      { subject: '1-й провулок Кармелюка 5', street: '1-й провулок Кармелюка', housenumber: '5', admin: 'Житомир' });
    t.end();
  });
  test('no housenumber', (t) => {
    const parsed = { subject: hide('2-га міська лікарня'), admin: 'Київ' };
    t.equal(numberLast(parsed), parsed);
    t.end();
  });
  test('other streets and intersections are left as they are', (t) => {
    [
      { subject: '21 Садова вулиця', street: 'Садова вулиця', housenumber: '21' },
      { subject: '3 Maja 5', admin: 'Wrocław' },
      { subject: 'a & b', street: hide('1-й Березівський провулок'), cross_street: 'Київська вулиця' },
    ].forEach((parsed) => t.equal(numberLast(parsed), parsed));
    t.end();
  });
};

module.exports.tests.startsWithOrdinal = function (test, common) {
  test('only a number with a Cyrillic ending at the start', (t) => {
    ['4-й Транзитний провулок', '3-тя Садова вулиця'].forEach((street) => t.true(startsWithOrdinal(street), street));
    ['3 Maja', '3-go Maja', '26th Street', 'провулок 4-й Транзитний', 'Садова вулиця', '', undefined]
      .forEach((street) => t.false(startsWithOrdinal(street), street));
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) {
    return tape(`helper streetOrdinal: ${name}`, testFunction);
  }

  for (const testCase in module.exports.tests) {
    module.exports.tests[testCase](test, common);
  }
};
