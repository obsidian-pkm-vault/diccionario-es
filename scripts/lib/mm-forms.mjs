// Inflected forms -> lemma ("hice" -> hacer, "casas" -> casa / casar), from the
// formasBuscar Lucene index, so a search for a conjugated or plural form finds
// its entry.
//
// The index numbers homographs its own way ("casar 1", "abombado 2, -a") and
// that numbering does not match the entries table, so a form points to the bare
// lemma and opens every entry with it.
import { phoneticKey } from './mm-word-class.mjs';

// "abombado 2, -a" -> "abombado, -a"; "casar 1" -> "casar".
export function bareLemma(rawLemma) {
  return String(rawLemma).replace(/\s+\d+(?=,|$)/u, '').trim();
}

// "bueno, -a" -> "bueno": the word a lemma search already matches.
const headWord = (lemma) => lemma.split(',')[0].trim().toLowerCase();

// docs: { forma, lema } records -> unique { form, lemma } pairs that a lemma
// search would miss (a form equal to its own head word adds nothing).
export function formPairs(docs) {
  const seen = new Set();
  const pairs = [];
  for (const doc of docs) {
    const form = String(doc.forma ?? '').trim().toLowerCase();
    const lemma = bareLemma(doc.lema ?? '');
    if (!form || !lemma || form === headWord(lemma)) continue;
    const key = `${form}\t${lemma}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({ form, lemma });
  }
  return pairs;
}

// Rebuilds the forms table, keeping only pairs whose lemma is an entry. Each
// form also gets its phonetic key, so "ise" can suggest hice -> hacer.
export function writeFormsTable(db, pairs) {
  db.exec(`
    DROP TABLE IF EXISTS forms;
    CREATE TABLE forms (form TEXT NOT NULL, lemma TEXT NOT NULL, sound_key TEXT NOT NULL, PRIMARY KEY (form, lemma)) WITHOUT ROWID;
  `);
  const known = new Set(db.prepare('SELECT DISTINCT lemma FROM entries').all().map((row) => row.lemma));
  const insert = db.prepare('INSERT OR IGNORE INTO forms (form, lemma, sound_key) VALUES (?, ?, ?)');
  let written = 0;
  db.exec('BEGIN');
  try {
    for (const { form, lemma } of pairs) {
      if (!known.has(lemma)) continue;
      insert.run(form, lemma, phoneticKey(form));
      written += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec('CREATE INDEX idx_forms_sound_key ON forms(sound_key)');
  return { pairs: pairs.length, written };
}
