import { WORD_CLASSES, USAGE_LEVELS } from './mm-word-class.mjs';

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

const WORD_CLASS_IDS = new Set(WORD_CLASSES.map((item) => item.id));
const USAGE_LEVEL_IDS = new Set(USAGE_LEVELS.map((item) => item.id));

// Builds the WHERE clause shared with browser-sqlite-reader.js. Filters are
// matched against known ids only, so a value from the URL never reaches LIKE.
// Returns null when there is nothing to search for.
export function searchQuery(prefix, limit, { wordClass, usageLevel } = {}) {
  const where = [];
  const params = [];
  if (prefix) {
    where.push('lemma LIKE ?');
    params.push(`${prefix}%`);
  }
  if (wordClass && WORD_CLASS_IDS.has(wordClass)) {
    where.push('word_classes LIKE ?');
    params.push(`%"${wordClass}"%`);
  }
  if (usageLevel && USAGE_LEVEL_IDS.has(usageLevel)) {
    where.push('usage_levels LIKE ?');
    params.push(`%"${usageLevel}"%`);
  }
  if (!where.length) return null;
  return {
    sql: `SELECT id, lemma, header, word_classes FROM entries WHERE ${where.join(' AND ')} ORDER BY lemma LIMIT ?`,
    params: [...params, limit],
  };
}

function searchRow(row) {
  return { id: row.id, lemma: row.lemma, header: row.header, classes: parseJsonArray(row.word_classes) };
}

export function searchEntries(db, prefix, limit, filters = {}) {
  const query = searchQuery(prefix, limit, filters);
  if (!query) return [];
  return db.prepare(query.sql).all(...query.params).map(searchRow);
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
