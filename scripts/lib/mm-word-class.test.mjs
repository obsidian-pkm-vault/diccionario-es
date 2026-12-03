import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { classifyEntry, describeTypes, normalizeUsageLevels, normalizeSubjects, SUBJECTS, WORD_CLASSES } from './mm-word-class.mjs';
import { addDerivedColumns } from './mm-derived-columns.mjs';
import { bareLemma, formPairs, writeFormsTable } from './mm-forms.mjs';
import { searchEntries, getEntryDetail } from './mm-sqlite-reader.mjs';

test('type abbreviations map to their higher category', () => {
  assert.deepEqual(classifyEntry({ types: ['tr', 'prnl'] }), ['verbo']);
  assert.deepEqual(classifyEntry({ types: ['m'] }), ['sustantivo']);
  // "adj. y n. m.": an adjective also used as a noun.
  assert.deepEqual(classifyEntry({ types: ['adj', 'n', 'm'] }), ['sustantivo', 'adjetivo']);
  assert.deepEqual(classifyEntry({ types: ['part', 'adj'] }), ['adjetivo']);
  assert.deepEqual(classifyEntry({ types: ['art'] }), ['determinante']);
});

test('number marks alone give no category', () => {
  assert.deepEqual(classifyEntry({ types: ['pl'] }), []);
});

test('Lucene part of speech is merged with the types', () => {
  assert.deepEqual(classifyEntry({ types: ['adv'], partOfSpeech: ['adverbio', 'conjunción'] }), ['adverbio', 'conjunción']);
  assert.deepEqual(classifyEntry({ partOfSpeech: ['determinante', 'pronombre'] }), ['pronombre', 'determinante']);
});

test('gender alone means a noun, but never overrides a known category', () => {
  assert.deepEqual(classifyEntry({ gender: ['femenino'] }), ['sustantivo']);
  assert.deepEqual(classifyEntry({ partOfSpeech: ['adjetivo'], gender: ['masculino'] }), ['adjetivo']);
  assert.deepEqual(classifyEntry({}), []);
});

test('usage levels are normalized and deduplicated', () => {
  assert.deepEqual(normalizeUsageLevels(['inf', 'despectivo', 'informal']), ['informal', 'despectivo']);
  assert.deepEqual(normalizeUsageLevels(['Vulg', 'lit']), ['vulgar', 'literario']);
});

test('types read as words in the entry header', () => {
  assert.equal(describeTypes(['tr', 'prnl'], ['verbo']), 'verbo · transitivo, pronominal');
  assert.equal(describeTypes(['adj'], ['adjetivo']), 'adjetivo');
  assert.equal(describeTypes([], ['sustantivo']), 'sustantivo');
});

function sampleDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE entries (
    id INTEGER PRIMARY KEY, source_id TEXT, lemma TEXT, types TEXT, initial_meta TEXT, header TEXT,
    source TEXT, etymology TEXT, usage_area TEXT, usage_level TEXT, part_of_speech TEXT, gender TEXT,
    scientific_name TEXT, conjugation TEXT, usage_notes TEXT, headword TEXT, anagram TEXT,
    archaic INTEGER, obsolete INTEGER, synonyms_lucene TEXT, subject_area TEXT)`);
  for (const table of ['senses', 'expressions']) {
    db.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, entry_id INTEGER, expression_id INTEGER, number INTEGER, definition TEXT, phrase TEXT)`);
  }
  const insert = db.prepare('INSERT INTO entries (id, lemma, header, types, part_of_speech, gender, usage_level, subject_area) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insert.run(1, 'abandonar', 'abandonar tr.', '["tr"]', '["verbo"]', '[]', '[]', null);
  insert.run(2, 'abanico', 'abanico m.', '["m"]', '[]', '["masculino"]', '[]', null);
  insert.run(3, 'abarrotar', 'abarrotar tr.', '["tr"]', '[]', '[]', '["inf"]', '["marina"]');
  insert.run(4, 'acetal', 'acetal', '[]', '[]', '["masculino"]', '[]', '["Quím"]');
  return db;
}

test('derived columns let the search filter by category and usage level', () => {
  const db = sampleDb();
  assert.deepEqual(addDerivedColumns(db), { entries: 4, classified: 4, withSubject: 2 });
  // Idempotent: a second run keeps the same values.
  addDerivedColumns(db);

  const lemmas = (rows) => rows.map((row) => row.lemma);
  assert.deepEqual(lemmas(searchEntries(db, 'ab', 30, { wordClass: 'verbo' })), ['abandonar', 'abarrotar']);
  assert.deepEqual(lemmas(searchEntries(db, '', 30, { wordClass: 'sustantivo' })), ['abanico', 'acetal']);
  assert.deepEqual(lemmas(searchEntries(db, '', 30, { usageLevel: 'informal' })), ['abarrotar']);
  assert.deepEqual(searchEntries(db, 'ab', 30, {})[0].classes, ['verbo']);
});

test('unknown filter values are ignored, and nothing to search returns nothing', () => {
  const db = sampleDb();
  addDerivedColumns(db);
  assert.equal(searchEntries(db, 'ab', 30, { wordClass: '%" OR 1=1 --' }).length, 3);
  assert.deepEqual(searchEntries(db, '', 30, { wordClass: 'nope' }), []);
});

test('entry detail carries the derived fields', () => {
  const db = sampleDb();
  addDerivedColumns(db);
  const detail = getEntryDetail(db, 3);
  assert.deepEqual(detail.wordClasses, ['verbo']);
  assert.deepEqual(detail.usageLevels, ['informal']);
});

test('every category and subject has a label', () => {
  for (const item of [...WORD_CLASSES, ...SUBJECTS]) assert.ok(item.id && item.label);
});

test('subject abbreviations map to one id', () => {
  assert.deepEqual(normalizeSubjects(['Quím', 'química', 'Arquitectura']), ['química', 'arquitectura']);
  assert.deepEqual(normalizeSubjects(['minerología', 'Cine']), ['mineralogía', 'cinematografía']);
  // Every alias lands on a subject offered as a filter.
  const ids = new Set(SUBJECTS.map((item) => item.id));
  for (const raw of ['Biol', 'Med', 'Fís', 'AGráf', 'Electr', 'Fon', 'téc', 'Lóg']) {
    assert.ok(ids.has(normalizeSubjects([raw])[0]), raw);
  }
});

test('the subject filter uses the derived column', () => {
  const db = sampleDb();
  addDerivedColumns(db);
  const lemmas = (rows) => rows.map((row) => row.lemma);
  assert.deepEqual(lemmas(searchEntries(db, '', 30, { subject: 'química' })), ['acetal']);
  assert.deepEqual(lemmas(searchEntries(db, 'ab', 30, { subject: 'marina', usageLevel: 'informal' })), ['abarrotar']);
  assert.deepEqual(getEntryDetail(db, 4).subjects, ['química']);
});

test('a database without subject_area gets empty subjects', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE entries (id INTEGER PRIMARY KEY, lemma TEXT, types TEXT, part_of_speech TEXT, gender TEXT, usage_level TEXT)');
  db.exec(`INSERT INTO entries VALUES (1, 'a', '["prep"]', NULL, NULL, NULL)`);
  assert.deepEqual(addDerivedColumns(db), { entries: 1, classified: 1, withSubject: 0 });
  assert.equal(db.prepare('SELECT subjects FROM entries').get().subjects, '[]');
});

test('homograph numbers are dropped from form lemmas', () => {
  assert.equal(bareLemma('casar 1'), 'casar');
  assert.equal(bareLemma('abombado 2, -a'), 'abombado, -a');
  assert.equal(bareLemma('este 2, -a, -o'), 'este, -a, -o');
  assert.equal(bareLemma('hacer'), 'hacer');
});

test('form pairs skip a form equal to its own head word and duplicates', () => {
  const pairs = formPairs([
    { forma: 'hice', lema: 'hacer' },
    { forma: 'hice', lema: 'hacer' },
    { forma: 'bueno', lema: 'bueno, -a' },
    { forma: 'casas', lema: 'casar 1' },
    { forma: 'casas', lema: 'casar 2' },
  ]);
  assert.deepEqual(pairs, [{ form: 'hice', lemma: 'hacer' }, { form: 'casas', lemma: 'casar' }]);
});

function formsDb() {
  const db = sampleDb();
  const insert = db.prepare('INSERT INTO entries (id, lemma, header, types, part_of_speech, gender, usage_level) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run(10, 'hacer', 'hacer tr.', '["tr"]', '[]', '[]', '[]');
  insert.run(11, 'hice', 'hice m.', '["m"]', '[]', '[]', '[]');
  insert.run(12, 'hicea', 'hicea f.', '["f"]', '[]', '[]', '[]');
  addDerivedColumns(db);
  const written = writeFormsTable(db, [
    { form: 'hice', lemma: 'hacer' },
    { form: 'hice', lemma: 'nonexistent' },
  ]);
  assert.deepEqual(written, { pairs: 2, written: 1 });
  return db;
}

test('a form finds its entry, after the exact lemma and before other prefixes', () => {
  const results = searchEntries(formsDb(), 'Hice', 30, {});
  assert.deepEqual(results.map((row) => [row.lemma, row.form ?? null]), [
    ['hice', null],
    ['hacer', 'hice'],
    ['hicea', null],
  ]);
});

test('filters also apply to form matches', () => {
  const db = formsDb();
  assert.deepEqual(searchEntries(db, 'hice', 30, { wordClass: 'sustantivo' }).map((row) => row.lemma), ['hice', 'hicea']);
  assert.deepEqual(searchEntries(db, 'hice', 30, { wordClass: 'verbo' }).map((row) => row.lemma), ['hacer']);
});

test('the result limit holds when forms are added', () => {
  assert.equal(searchEntries(formsDb(), 'hice', 2, {}).length, 2);
});
