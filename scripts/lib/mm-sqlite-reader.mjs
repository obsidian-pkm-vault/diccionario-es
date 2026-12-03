import { searchPlan, mergeSearchResults, demonymDetailQueries, placeLabel } from './mm-word-class.mjs';

function parseJsonArray(value) {
  return value ? JSON.parse(value) : [];
}

function getLeaves(db, table, column, senseId, subsenseId) {
  return db
    .prepare(`SELECT ${column} AS value FROM ${table} WHERE sense_id IS ? AND subsense_id IS ?`)
    .all(senseId, subsenseId)
    .map((row) => row.value);
}

function getLeafData(db, senseId, subsenseId) {
  return {
    examples: getLeaves(db, 'examples', 'text', senseId, subsenseId),
    synonyms: getLeaves(db, 'synonyms', 'word', senseId, subsenseId),
    crossReferences: getLeaves(db, 'cross_references', 'word', senseId, subsenseId),
    antonym: getLeaves(db, 'antonyms', 'word', senseId, subsenseId)[0] ?? null,
    catalog: getLeaves(db, 'catalog_items', 'text', senseId, subsenseId),
  };
}

function getSubsenses(db, senseId) {
  const rows = db.prepare('SELECT id, definition FROM subsenses WHERE sense_id = ?').all(senseId);
  return rows.map((row) => ({
    definition: row.definition,
    ...getLeafData(db, null, row.id),
  }));
}

function getSenses(db, entryId, expressionId) {
  const rows = db
    .prepare('SELECT id, number, definition FROM senses WHERE entry_id = ? AND expression_id IS ? ORDER BY number')
    .all(entryId, expressionId);
  return rows.map((row) => ({
    number: row.number,
    definition: row.definition,
    ...getLeafData(db, row.id, null),
    subsenses: getSubsenses(db, row.id),
  }));
}

function getExpressions(db, entryId) {
  const rows = db.prepare('SELECT id, phrase FROM expressions WHERE entry_id = ?').all(entryId);
  return rows.map((row) => ({
    phrase: row.phrase,
    senses: getSenses(db, entryId, row.id),
  }));
}

const tablesCache = new WeakMap();

// Which optional search tables this database has (older ones lack them).
function searchTables(db) {
  if (!tablesCache.has(db)) {
    const names = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    const columns = new Set(db.prepare('PRAGMA table_info(entries)').all().map((row) => row.name));
    const formColumns = names.has('forms') ? new Set(db.prepare('PRAGMA table_info(forms)').all().map((row) => row.name)) : new Set();
    tablesCache.set(db, {
      forms: names.has('forms'),
      phrases: names.has('phrases'),
      sounds: columns.has('sound_key'),
      reversed: columns.has('reversed_head'),
      formSounds: formColumns.has('sound_key'),
      demonyms: names.has('demonyms'),
    });
  }
  return tablesCache.get(db);
}

// The query plan and the merge live in word-class.js, shared with
// browser-sqlite-reader.js; this only runs the SQL.
export function searchEntries(db, prefix, limit, filters = {}) {
  const plan = searchPlan(prefix, limit, filters, searchTables(db));
  if (!plan) return [];
  const run = (query) => (query ? db.prepare(query.sql).all(...query.params) : []);
  const rows = { lemma: run(plan.lemma), form: run(plan.form), phrase: run(plan.phrase), demonym: run(plan.demonym) };
  if (Object.values(rows).every((list) => !list.length)) rows.sound = run(plan.sound);
  return mergeSearchResults(plan, rows, limit);
}

function demonymDetail(db, lemma) {
  if (!searchTables(db).demonyms) return { demonymOf: [], placeDemonyms: [] };
  const queries = demonymDetailQueries(lemma);
  return {
    demonymOf: db.prepare(queries.of.sql).all(...queries.of.params).map(placeLabel),
    placeDemonyms: db.prepare(queries.for.sql).all(...queries.for.params).map((row) => row.demonym),
  };
}

export function getEntryDetail(db, entryId) {
  const entry = db.prepare('SELECT * FROM entries WHERE id = ?').get(entryId);
  if (!entry) return null;

  const hasEnrichment = entry.etymology !== null;

  return {
    lemma: entry.lemma,
    types: parseJsonArray(entry.types),
    wordClasses: parseJsonArray(entry.word_classes),
    usageLevels: parseJsonArray(entry.usage_levels),
    subjects: parseJsonArray(entry.subjects),
    ...demonymDetail(db, entry.lemma),
    initialMeta: entry.initial_meta,
    header: entry.header,
    source: entry.source,
    senses: getSenses(db, entryId, null),
    expressions: getExpressions(db, entryId),
    enrichment: hasEnrichment
      ? {
          etymology: parseJsonArray(entry.etymology),
          usageArea: parseJsonArray(entry.usage_area),
          usageLevel: parseJsonArray(entry.usage_level),
          partOfSpeech: parseJsonArray(entry.part_of_speech),
          gender: parseJsonArray(entry.gender),
          scientificName: entry.scientific_name,
          conjugation: entry.conjugation,
          usageNotes: entry.usage_notes,
          headword: entry.headword,
          anagram: entry.anagram,
          archaic: Boolean(entry.archaic),
          obsolete: Boolean(entry.obsolete),
          synonymsLucene: parseJsonArray(entry.synonyms_lucene),
        }
      : null,
  };
}
