import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { classifyEntry, describeTypes, normalizeUsageLevels, WORD_CLASSES } from './mm-word-class.mjs';
import { addDerivedColumns } from './mm-derived-columns.mjs';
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
    archaic INTEGER, obsolete INTEGER, synonyms_lucene TEXT)`);
  for (const table of ['senses', 'expressions']) {
    db.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, entry_id INTEGER, expression_id INTEGER, number INTEGER, definition TEXT, phrase TEXT)`);
  }
  const insert = db.prepare('INSERT INTO entries (id, lemma, header, types, part_of_speech, gender, usage_level) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run(1, 'abandonar', 'abandonar tr.', '["tr"]', '["verbo"]', '[]', '[]');
  insert.run(2, 'abanico', 'abanico m.', '["m"]', '[]', '["masculino"]', '[]');
  insert.run(3, 'abarrotar', 'abarrotar tr.', '["tr"]', '[]', '[]', '["inf"]');
  insert.run(4, 'acetal', 'acetal', '[]', '[]', '["masculino"]', '[]');
  return db;
}

test('derived columns let the search filter by category and usage level', () => {
  const db = sampleDb();
  assert.deepEqual(addDerivedColumns(db), { entries: 4, classified: 4 });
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

test('every category has a label', () => {
  for (const item of WORD_CLASSES) assert.ok(item.id && item.label);
});
