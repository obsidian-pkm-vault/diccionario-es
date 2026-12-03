// Columns derived from the stored entry fields, for filtering:
//   word_classes  JSON array of higher categories (sustantivo, verbo...)
//   usage_levels  JSON array of normalized usage levels (inf -> informal...)
//   subjects      JSON array of normalized subject areas (Quím -> química...)
//   sound_key     spelling-tolerant key of the head word (chamán -> kaman),
//                 indexed, for "¿quisiste decir...?"
// Derived, not extracted: they are recomputed from types / part_of_speech /
// gender / usage_level / subject_area / lemma, so they can be added to an existing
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

export function addDerivedColumns(db) {
  for (const column of ['word_classes', 'usage_levels', 'subjects', 'sound_key']) {
    if (!hasColumn(db, 'entries', column)) db.exec(`ALTER TABLE entries ADD COLUMN ${column} TEXT`);
  }
  const subjectSource = hasColumn(db, 'entries', 'subject_area') ? 'subject_area' : 'NULL AS subject_area';

  const rows = db
    .prepare(`SELECT id, lemma, types, part_of_speech, gender, usage_level, ${subjectSource} FROM entries`)
    .all();
  const update = db.prepare('UPDATE entries SET word_classes = ?, usage_levels = ?, subjects = ?, sound_key = ? WHERE id = ?');
  const counts = { entries: rows.length, classified: 0, withSubject: 0 };

  db.exec('BEGIN');
  try {
    for (const row of rows) {
      const classes = classifyEntry({
        types: parse(row.types),
        partOfSpeech: parse(row.part_of_speech),
        gender: parse(row.gender),
      });
      const subjects = normalizeSubjects(parse(row.subject_area));
      if (classes.length) counts.classified += 1;
      if (subjects.length) counts.withSubject += 1;
      update.run(
        JSON.stringify(classes),
        JSON.stringify(normalizeUsageLevels(parse(row.usage_level))),
        JSON.stringify(subjects),
        phoneticKey(headWord(row.lemma)),
        row.id,
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_entries_sound_key ON entries(sound_key)');
  return counts;
}
