// Set phrases -> lemma ("el quinto infierno" -> infierno), from the exprePlu2
// Lucene index: 22,000 phrases, four times the ones parsed from the .txt. The
// index holds the phrase and its lemma, not its definition, so a search for a
// phrase opens the lemma's entry.
import { bareLemma } from './mm-forms.mjs';

// Lowercase text with the phrase punctuation removed, for LIKE matching:
// "¿a qué [viene]...?" -> "a qué viene".
export function phraseSearchText(...parts) {
  return parts
    .join(' ')
    .toLowerCase()
    .replace(/^@\s*/u, '')
    .replace(/[¿?¡!\[\]().,;:…"«»]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

// docs: { expresion, texto, lema } records -> unique { phrase, search, lemma }.
export function phraseRows(docs) {
  const seen = new Set();
  const rows = [];
  for (const doc of docs) {
    const phrase = String(doc.expresion ?? '').trim();
    const lemma = bareLemma(doc.lema ?? '');
    if (!phrase || !lemma) continue;
    const key = `${phrase}\t${lemma}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // texto repeats the phrase with its variants spelled out ("texto sacro
    // o texto sagrado"); both are searched.
    rows.push({ phrase, search: phraseSearchText(phrase, String(doc.texto ?? '').replace(/^@\s*/u, '')), lemma });
  }
  return rows;
}

// Rebuilds the phrases table, keeping only rows whose lemma is an entry.
export function writePhrasesTable(db, rows) {
  db.exec(`
    DROP TABLE IF EXISTS phrases;
    CREATE TABLE phrases (phrase TEXT NOT NULL, search TEXT NOT NULL, lemma TEXT NOT NULL);
  `);
  const known = new Set(db.prepare('SELECT DISTINCT lemma FROM entries').all().map((row) => row.lemma));
  const insert = db.prepare('INSERT INTO phrases (phrase, search, lemma) VALUES (?, ?, ?)');
  let written = 0;
  db.exec('BEGIN');
  try {
    for (const { phrase, search, lemma } of rows) {
      if (!known.has(lemma)) continue;
      insert.run(phrase, search, lemma);
      written += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { rows: rows.length, written };
}
