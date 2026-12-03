// Columns derived from the stored entry fields, for filtering:
//   word_classes  JSON array of higher categories (sustantivo, verbo...)
//   usage_levels  JSON array of normalized usage levels (inf -> informal...)
// Derived, not extracted: they are recomputed from types / part_of_speech /
// gender / usage_level, so they can be added to an existing database without
// the copyrighted sources. Idempotent.
import { classifyEntry, normalizeUsageLevels } from './mm-word-class.mjs';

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

export function addDerivedColumns(db) {
  if (!hasColumn(db, 'entries', 'word_classes')) db.exec('ALTER TABLE entries ADD COLUMN word_classes TEXT');
  if (!hasColumn(db, 'entries', 'usage_levels')) db.exec('ALTER TABLE entries ADD COLUMN usage_levels TEXT');

  const rows = db.prepare('SELECT id, types, part_of_speech, gender, usage_level FROM entries').all();
  const update = db.prepare('UPDATE entries SET word_classes = ?, usage_levels = ? WHERE id = ?');
  const counts = { entries: rows.length, classified: 0 };

  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const classes = classifyEntry({
        types: parse(row.types),
        partOfSpeech: parse(row.part_of_speech),
        gender: parse(row.gender),
      });
      if (classes.length) counts.classified += 1;
      update.run(JSON.stringify(classes), JSON.stringify(normalizeUsageLevels(parse(row.usage_level))), row.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return counts;
}
