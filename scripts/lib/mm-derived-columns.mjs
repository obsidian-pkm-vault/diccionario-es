// Columns derived from the stored entry fields, for filtering:
//   word_classes  JSON array of higher categories (sustantivo, verbo...)
//   usage_levels  JSON array of normalized usage levels (inf -> informal...)
//   subjects      JSON array of normalized subject areas (Quím -> química...)
//   sound_key     spelling-tolerant key of the head word (chamán -> kaman),
//                 indexed, for "¿quisiste decir...?"
//   reversed_head the head word backwards (canción -> nóicnac), indexed, for
//                 "ends with" searches (*ción)
// It also adds the indexes the entry page's lookups need.
// Derived, not extracted: they are recomputed from types / part_of_speech /
// gender / usage_level / subject_area / lemma and the first definition, so they can be added to an existing
// database without the copyrighted sources. A database built before
// subject_area existed gets empty subjects. Idempotent.
import { classifyEntry, normalizeUsageLevels, normalizeSubjects, phoneticKey, headWord } from './mm-word-class.mjs';

const parse = (value) => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

// entry id -> its first sense's definition (outside set phrases), read in one
// pass rather than one query per entry.
function readFirstDefinitions(db) {
  const first = new Map();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'senses'").get()) return first;
  const rows = db.prepare('SELECT entry_id, definition FROM senses WHERE expression_id IS NULL ORDER BY entry_id, number, id');
  for (const row of rows.iterate()) {
    if (!first.has(row.entry_id)) first.set(row.entry_id, row.definition);
  }
  return first;
}

// Indexes for the entry page's lookups (senses of an entry, examples of a
// sense...). Without them each lookup scans its whole table: opening "ir"
// took about half a second.
const LOOKUP_INDEXES = [
  ['senses', 'entry_id, expression_id'],
  ['subsenses', 'sense_id'],
  ['expressions', 'entry_id'],
  ['examples', 'sense_id, subsense_id'],
  ['synonyms', 'sense_id, subsense_id'],
  ['antonyms', 'sense_id, subsense_id'],
  ['cross_references', 'sense_id, subsense_id'],
  ['catalog_items', 'sense_id, subsense_id'],
];

function addLookupIndexes(db) {
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
  for (const [table, columns] of LOOKUP_INDEXES) {
    if (!tables.has(table)) continue;
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_lookup ON ${table}(${columns})`);
  }
}

// "canción" -> "nóicnac": with an index, "ends with -ción" becomes a prefix
// search on the reversed head word.
const reversed = (text) => [...text].reverse().join('');

export function addDerivedColumns(db) {
  for (const column of ['word_classes', 'usage_levels', 'subjects', 'sound_key', 'reversed_head']) {
    if (!hasColumn(db, 'entries', column)) db.exec(`ALTER TABLE entries ADD COLUMN ${column} TEXT`);
  }
  const subjectSource = hasColumn(db, 'entries', 'subject_area') ? 'subject_area' : 'NULL AS subject_area';

  const rows = db
    .prepare(`SELECT id, lemma, types, part_of_speech, gender, usage_level, ${subjectSource} FROM entries`)
    .all();
  const update = db.prepare(
    'UPDATE entries SET word_classes = ?, usage_levels = ?, subjects = ?, sound_key = ?, reversed_head = ? WHERE id = ?',
  );
  const counts = { entries: rows.length, classified: 0, withSubject: 0 };
  const firstDefinitions = readFirstDefinitions(db);

  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const classes = classifyEntry({
        types: parse(row.types),
        partOfSpeech: parse(row.part_of_speech),
        gender: parse(row.gender),
        lemma: row.lemma,
        definition: firstDefinitions.get(row.id) ?? '',
      });
      const subjects = normalizeSubjects(parse(row.subject_area));
      if (classes.length) counts.classified += 1;
      if (subjects.length) counts.withSubject += 1;
      update.run(
        JSON.stringify(classes),
        JSON.stringify(normalizeUsageLevels(parse(row.usage_level))),
        JSON.stringify(subjects),
        phoneticKey(headWord(row.lemma)),
        reversed(headWord(row.lemma)),
        row.id,
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_entries_sound_key ON entries(sound_key)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_entries_reversed_head ON entries(reversed_head)');
  addLookupIndexes(db);
  return counts;
}
