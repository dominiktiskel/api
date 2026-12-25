const rankSoundMatches = require('../../../middleware/rankSoundMatches')();

const parent = (locality, country) => ({ locality: [locality || 'Wrocław'], country: [country || 'Polska'] });
const address = (street, number, locality, country) => ({
  layer: 'address', name: { default: `${street} ${number}` }, address_parts: { street, number },
  parent: parent(locality, country), center_point: { lat: 51.1, lon: 17.0 }
});
const at = (doc, lat, lon) => Object.assign(doc, { center_point: { lat, lon } });
const street = (name, locality) => ({
  layer: 'street', name: { default: name }, parent: parent(locality), center_point: { lat: 51.1, lon: 17.0 }
});

const cleanFor = (name, housenumber) => ({ fuzzy: true, parsed_text: { street: name, housenumber: housenumber || '9', admin: 'Wrocław' } });

function run(clean, data, query_type) {
  const res = { data, meta: { query_type: query_type || 'autocomplete_sound' } };
  rankSoundMatches({ clean }, res, () => {});
  return res;
}
const names = (res) => res.data.map(doc => doc.name.default);

module.exports.tests = {};

module.exports.tests.marking = function (test, common) {
  test('without the flag, and for another query, nothing changes', (t) => {
    const docs = [address('Rudolfa Weigla', '9'), address('Wesoła', '9')];
    const before = JSON.stringify(docs);
    t.equal(JSON.stringify(run(Object.assign(cleanFor('Wejgla'), { fuzzy: undefined }), docs).data), before);
    t.equal(JSON.stringify(run(cleanFor('Wejgla'), docs, 'autocomplete').data), before);
    t.end();
  });
  test('the same sound with another spelling is not the same name', (t) => {
    const [doc] = run(cleanFor('Wejgla'), [address('Rudolfa Weigla', '9'), address('Wesoła', '9')]).data;
    t.equal(doc.name.default, 'Rudolfa Weigla 9');
    t.equal(doc.match_method, 'phonetic');
    t.equal(doc.match_similarity, 0.99);
    t.end();
  });
  test('the very same name has the similarity 1', (t) => {
    t.equal(run(cleanFor('ulica Weigla'), [address('Weigla', '9')]).data[0].match_similarity, 1);
    t.end();
  });
};

module.exports.tests.picking = function (test, common) {
  test('a name that is not similar enough', (t) => {
    t.deepEqual(names(run(cleanFor('Lipowa'), [address('Klonowa', '9')])), []);
    t.end();
  });
  test('two streets almost equally alike: none', (t) => {
    t.deepEqual(names(run(cleanFor('Kolna'), [address('Polna', '9'), address('Dolna', '9')])), []);
    t.deepEqual(names(run(cleanFor('Kolna'), [address('Polna', '9'), address('Kwiatowa', '9')])), ['Polna 9']);
    t.end();
  });
  test('the street is there and only the number is not: none', (t) => {
    t.deepEqual(names(run(cleanFor('Dolna', '75'), [address('Rolna', '75')])), ['Rolna 75']);
    t.deepEqual(names(run(cleanFor('Dolna', '75'), [address('Rolna', '75'), street('Dolna')])), []);
    t.deepEqual(names(run(cleanFor('Bruknera', '75'), [address('Brukowa', '75'), street('Aleksandra Brücknera')])), []);
    t.end();
  });
  test('the street itself is not a result', (t) => {
    t.deepEqual(names(run(cleanFor('Wejgla'), [street('Rudolfa Weigla'), address('Rudolfa Weigla', '9')])), ['Rudolfa Weigla 9']);
    t.end();
  });
  test('the searched number before the ones with a letter, another number never', (t) => {
    const docs = () => [address('Rudolfa Weigla', '9a'), address('Rudolfa Weigla', '9'), address('Rudolfa Weigla', '11')];
    t.deepEqual(names(run(cleanFor('Wejgla'), docs())), ['Rudolfa Weigla 9']);
    t.deepEqual(names(run(cleanFor('Wejgla', '9 A'), docs())), ['Rudolfa Weigla 9a']);
    t.deepEqual(names(run(cleanFor('Wejgla', '9c'), docs())), ['Rudolfa Weigla 9a', 'Rudolfa Weigla 9']);
    t.end();
  });
  test('another town and another country are left out', (t) => {
    t.deepEqual(names(run(cleanFor('Wejgla'), [address('Rudolfa Weigla', '9', 'Jelenia Góra')])), []);
    t.deepEqual(names(run(cleanFor('Wejgla'), [address('Rudolfa Weigla', '9', 'Wrocław', 'Česko')])), []);
    t.end();
  });
  test('of two towns with one name the nearer comes first', (t) => {
    const clean = Object.assign(cleanFor('Wejgla'), { 'focus.point.lat': 51.1, 'focus.point.lon': 17.0 });
    const far = at(address('Weigla', '9'), 53, 20);
    const near = at(address('Weigla', '9'), 51.2, 17.1);
    t.deepEqual(run(clean, [far, near]).data.map(doc => doc.center_point.lat), [51.2, 53]);
    t.end();
  });
};

// 0.0004 of a degree of latitude is 44 metres
module.exports.tests.spellings = function (test, common) {
  const there = (name, number, lat, lon) => at(address(name, number, 'Одеса', 'Україна'), lat || 46.4843, lon || 30.7417);
  const ask = (name, number) => ({ fuzzy: true, parsed_text: { street: name, housenumber: number || '10', admin: 'Одеса' } });
  const ukrainian = (lat, number) => there('Дерибасівська вулиця', number || '10', lat);
  const russian = (lat, number) => there('Дерибасовская улица', number || '10', lat);

  test('one house written in Ukrainian and in Russian: the Ukrainian one', (t) => {
    const res = run(ask('Дерібасовська'), [russian(46.4840), ukrainian()]);
    t.deepEqual(names(res), ['Дерибасівська вулиця 10']);
    t.equal(res.data[0].match_method, 'phonetic');
    t.equal(res.data[0].match_similarity, 0.925);
    t.end();
  });
  test('the Ukrainian one also when the Russian one sounds more like the searched one', (t) => {
    t.deepEqual(names(run(ask('Дерибасовска'), [russian(), ukrainian()])), ['Дерибасівська вулиця 10']);
    t.end();
  });
  test('only written in Russian: that one', (t) => {
    t.deepEqual(names(run(ask('Дерібасовська'), [russian()])), ['Дерибасовская улица 10']);
    t.end();
  });
  test('the same number in another place: none', (t) => {
    t.deepEqual(names(run(ask('Дерібасовська'), [ukrainian(), russian(46.4848)])), []);
    t.deepEqual(names(run(ask('Дерібасовська'), [ukrainian(), russian(), russian(46.4848)])), []);
    t.end();
  });
  test('a house with a letter further on does not matter when both have the searched number', (t) => {
    t.deepEqual(names(run(ask('Дерібасовська'), [ukrainian(), russian(), russian(46.4848, '10а')])), ['Дерибасівська вулиця 10']);
    t.end();
  });
  test('two streets with alike names next to each other: none', (t) => {
    const lanes = [there('1-й Транзитний провулок', '5'), there('2-й Транзитний провулок', '5')];
    t.deepEqual(names(run(ask('Трансітний провулок', '5'), lanes)), []);
    const sizes = [there('Велика Арнаутська вулиця', '5'), there('Мала Арнаутська вулиця', '5')];
    t.deepEqual(names(run(ask('Арнавутська', '5'), sizes)), []);
    t.end();
  });
  test('another street almost as alike still means none', (t) => {
    t.deepEqual(names(run(ask('Дерібасовська'), [ukrainian(), russian(), there('Дерибазівська вулиця', '10', 46.49)])), []);
    t.end();
  });
  test('the type before and after the name: the one with the searched number', (t) => {
    const docs = () => [there('вулиця Варненська', '7г'), there('Варненська вулиця', '7')];
    t.deepEqual(names(run(ask('Ворненська', '7'), docs())), ['Варненська вулиця 7']);
    t.deepEqual(names(run(ask('Ворненська', '7г'), docs())), ['вулиця Варненська 7г']);
    t.end();
  });
  test('two Polish spellings of one street', (t) => {
    const docs = () => [address('Bolesława Prusa', '9'), address('Bolsława Prusa', '9')];
    t.deepEqual(names(run(cleanFor('Bolesława Pruza'), docs())), ['Bolesława Prusa 9']);
    t.end();
  });
};

// routes/v1 runs the fuzzy query unless this one has left its type in res.meta
module.exports.tests.next_query = function (test, common) {
  test('houses were compared: an empty answer is final', (t) => {
    t.equal(run(cleanFor('Lipowa'), [address('Klonowa', '9')]).meta.query_type, 'autocomplete_sound');
    t.end();
  });
  test('no houses to compare, as in an index without the sound fields: the fuzzy query runs', (t) => {
    t.equal(run(cleanFor('Wejgla'), [street('Rudolfa Weigla')]).meta.query_type, undefined);
    t.equal(run(cleanFor('Wejgla'), [address('Rudolfa Weigla', '9', 'Jelenia Góra')]).meta.query_type, undefined);
    t.end();
  });
};

module.exports.tests.ukrainian = function (test, common) {
  const there = (name, number) => address(name, number, 'Житомир', 'Україна');
  const ask = (name, number) => ({ fuzzy: true, parsed_text: { street: name, housenumber: number, admin: 'Житомир' } });

  test('a misheard name', (t) => {
    const res = run(ask('Баришівська', '12'), [there('Барашівська вулиця', '12'), there('Київська вулиця', '12')]);
    t.deepEqual(names(res), ['Барашівська вулиця 12']);
    t.equal(res.data[0].match_method, 'phonetic');
    t.true(res.data[0].match_similarity > 0.9 && res.data[0].match_similarity < 1);
    t.end();
  });
  test('of streets that differ only in the type: the one with the type said, вулиця when none was', (t) => {
    const docs = () => [there('провулок Миру', '5'), there('вулиця Миру', '5')];
    t.deepEqual(names(run(ask('провулок Миру', '5'), docs())), ['провулок Миру 5']);
    t.deepEqual(names(run(ask('Миру', '5'), docs())), ['вулиця Миру 5']);
    t.end();
  });
  test('the street is there without the number: a street of another type is not offered', (t) => {
    const itself = Object.assign(street('вулиця Миру'), { parent: parent('Житомир', 'Україна') });
    t.deepEqual(names(run(ask('вулиця Миру', '5'), [itself, there('провулок Миру', '5')])), []);
    t.deepEqual(names(run(ask('вулиця Миру', '5'), [there('провулок Миру', '5')])), ['провулок Миру 5']);
    t.end();
  });
};

module.exports.all = function (tape, common) {
  function test(name, testFunction) { return tape('[middleware] rankSoundMatches: ' + name, testFunction); }
  for (const testCase in module.exports.tests) { module.exports.tests[testCase](test, common); }
};
