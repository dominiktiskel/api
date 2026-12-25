const languages = require('../../../helper/sound');
const pl = languages.find(language => language.field === 'sound_pl');

const uk = languages.find(language => language.field === 'sound_uk');

const similar = (said, name) => Math.round(pl.compare(pl.heard(said), name).similar * 100) / 100;

module.exports.tests = {};

module.exports.tests.phones = function (test, common) {
  [
    ['Wejgla', 'Weigla'], ['Szczegomska', 'Strzegomska'], ['Bruknera', 'Brücknera'],
    ['Chubska', 'Hubska'], ['Żeczna', 'Rzeczna'],
    ['Krutka', 'Krótka'], ['Dombrowskiego', 'Dąbrowskiego'], ['Rembowska', 'Rębowska'], ['Halera', 'Hallera'],
    ['Pszybyszewskiego', 'Przybyszewskiego'], ['Wiwaldiego', 'Vivaldiego']
  ].forEach(([a, b]) => test(`${a} sounds like ${b}`, (t) => {
    t.equal(pl.phones(a), pl.phones(b));
    t.end();
  }));
  const different = [['Łąkowa', 'Lakowa'], ['Kasztanowa', 'Kastanowa'], ['Bukowa', 'Bukowy']];
  different.forEach(([a, b]) => test(`${a} does not sound exactly like ${b}`, (t) => {
    t.notEqual(pl.phones(a), pl.phones(b));
    t.end();
  }));
};

module.exports.tests.compare = function (test, common) {
  test('a first name may be left out', (t) => {
    t.equal(similar('Wejgla', 'Rudolfa Weigla'), 1);
    t.equal(similar('Józefa Poniatowskiego', 'Księdza Józefa Poniatowskiego'), 1);
    t.end();
  });
  test('the type of the street does not count', (t) => {
    t.equal(similar('ulica Wejgla', 'Rudolfa Weigla'), 1);
    t.equal(similar('Grunwaldzki', 'plac Grunwaldzki'), 1);
    t.end();
  });
  test('a name said in another case', (t) => {
    t.equal(similar('Drukarskiej', 'Drukarska'), 1);
    t.equal(similar('Drukarską', 'Drukarska'), 1);
    t.end();
  });
  test('sounds that are easily confused cost less than different ones', (t) => {
    t.true(similar('Bukofa', 'Bukowa') > similar('Bukota', 'Bukowa'));
    t.true(similar('Ruzwelta', 'Roosevelta') > 0.85);
    t.true(similar('Betowena', 'Beethovena') > 0.9);
    t.true(similar('Lipowa', 'Klonowa') < 0.7);
    t.end();
  });
  test('a word that is not in the name costs', (t) => {
    t.equal(similar('Jana Weigla', 'Weigla'), 0.9);
    t.end();
  });
  test('a short word alone is not a name', (t) => {
    t.true(similar('Maja', '3 Maja') === 1);
    t.true(similar('Jan', 'Jan Matejko') < 0.7);
    t.end();
  });
  test('the more similar of two names has the higher score, the one with fewer words left out wins a tie', (t) => {
    const said = pl.heard('Wejgla');
    t.true(pl.compare(said, 'Weigla').score > pl.compare(said, 'Rudolfa Weigla').score);
    t.end();
  });
  test('same: only when the whole searched name sounds the same', (t) => {
    t.true(pl.compare(pl.heard('Bruknera'), 'Aleksandra Brücknera').same);
    t.false(pl.compare(pl.heard('Jana Bruknera'), 'Aleksandra Brücknera').same);
    t.false(pl.compare(pl.heard('Drukarskiej'), 'Drukarska').same);
    t.end();
  });
  test('nothing to compare', (t) => {
    t.equal(similar('', 'Weigla'), 0);
    t.equal(similar('Wejgla', ''), 0);
    t.end();
  });
};

const alike = (said, name) => Math.round(uk.compare(uk.heard(said), name).similar * 100) / 100;
const score = (said, name) => uk.compare(uk.heard(said), name).score;

module.exports.tests.ukrainian = function (test, common) {
  [
    ['Саєнка', 'Сайєнка'], ['Щаслива', 'Шчаслива'], ['Братська', 'Брацька'], ['Воксальна', 'Воксалъна'], ['Мазепы', 'Мазепи']
  ].forEach(([a, b]) => test(`${a} sounds like ${b}`, (t) => {
    t.equal(uk.phones(a), uk.phones(b));
    t.end();
  }));
  [['Гагаріна', 'Хахаріна'], ['Володимирська', 'Володімірська']].forEach(([a, b]) => test(`${a} does not sound exactly like ${b}`, (t) => {
    t.notEqual(uk.phones(a), uk.phones(b));
    t.true(alike(a, b) > 0.85);
    t.end();
  }));
  test('a first name, a type and a mark may be left out', (t) => {
    t.equal(alike('Чорновола', 'вулиця В\'ячеслава Чорновола'), 1);
    t.equal(alike('Вячеслава Чорновола', 'вулиця Вʼячеслава Чорновола'), 1);
    t.end();
  });
  test('another case, and Russian endings', (t) => {
    t.equal(alike('Київській', 'Київська вулиця'), 1);
    t.equal(alike('Луговому провулку', 'Луговий провулок'), 1);
    t.true(alike('Киевская', 'Київська вулиця') > 0.85);
    t.end();
  });
  test('one name heard as two words', (t) => {
    t.equal(alike('Кушні рука', 'вулиця Кушнірука'), 1);
    t.end();
  });
  test('a street of another type is another street', (t) => {
    t.equal(alike('провулок Миру', 'вулиця Миру'), 0.85);
    t.false(uk.compare(uk.heard('провулок Миру'), 'вулиця Миру').same);
    t.true(uk.compare(uk.heard('вул. Миру'), 'вулиця Миру').same);
    t.end();
  });
  test('without a type it is rather вулиця', (t) => {
    t.true(score('Миру', 'вулиця Миру') - score('Миру', 'провулок Миру') > 0.06);
    t.end();
  });
  test('a number in the name: as a word or as a digit, and never left out', (t) => {
    t.equal(alike('Перший провулок Кармелюка', '1-й провулок Кармелюка'), 1);
    t.true(score('Перший Кармелюка', '1-й провулок Кармелюка') - score('Перший Кармелюка', '2-й провулок Кармелюка') > 0.06);
    t.true(score('Перший Кармелюка', '1-й провулок Кармелюка') - score('Перший Кармелюка', 'вулиця Кармелюка') > 0.06);
    t.true(score('провулок Кармелюка', '1-й провулок Кармелюка') < 0.95);
    t.end();
  });
  test('the very same name: letters, type and number', (t) => {
    t.true(uk.sameName('вул. Миру', 'вулиця Миру'));
    t.true(uk.sameName('Миру', 'вулиця Миру'));
    t.false(uk.sameName('Миру', 'провулок Миру'));
    t.false(uk.sameName('1-й провулок Миру', '2-й провулок Миру'));
    t.end();
  });
  test('two names of the map that may be one street', (t) => {
    t.true(uk.alikeNames('Дерибасівська вулиця', 'Дерибасовская улица') > 0.9);
    t.equal(uk.alikeNames('Дерибасівська вулиця', 'Дерибасовская улица'), uk.alikeNames('Дерибасовская улица', 'Дерибасівська вулиця'));
    t.true(uk.alikeNames('Велика Арнаутська вулиця', 'Мала Арнаутська вулиця') <= 0.9);
    t.equal(uk.alikeNames('1-й провулок Миру', '2-й провулок Миру'), 0);
    t.equal(uk.alikeNames('вулиця Миру', 'провулок Миру'), 0);
    t.end();
  });
  test('a name written in Russian', (t) => {
    ['Дерибасовская улица', 'Тираспольская', 'переулок Чехова', 'Никопольское шоссе', 'Малый провулок']
      .forEach(name => t.true(uk.foreign.test(name), name));
    ['Дерибасівська вулиця', 'Харківське шосе', 'провулок Чехова', 'Французький бульвар', 'Соборна площа']
      .forEach(name => t.false(uk.foreign.test(name), name));
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) { return tape('helper sound: ' + name, testFunction); }
  for (const testCase in module.exports.tests) { module.exports.tests[testCase](test, common); }
};
