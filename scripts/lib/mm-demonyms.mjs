// Demonyms and places (gentilicios / toponimos Lucene indexes): "cretense" ->
// Creta (Grecia), Cretas (Teruel). The two indexes list the same pairs from
// either side; both are read and merged. A place with two official names is
// written "Abadiano / Abadiño" and is found by either. The REMISION items only
// point such an alternative name to its main item, so they add nothing.
import { foldText, headWord } from './mm-word-class.mjs';

const tagValues = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gu'))].map((match) => match[1].replace(/\s+/gu, ' ').trim());

// One item's XML -> [{ demonym, place, region }] for every demonym x place.
export function demonymPairs(xml) {
  const demonyms = tagValues(xml, 'GENTILICIO');
  const places = [...String(xml).matchAll(/<TOPONIMO>([\s\S]*?)<\/TOPONIMO>/gu)].map((match) => ({
    place: tagValues(match[1], 'POBLACION')[0] ?? '',
    region: tagValues(match[1], 'LUGAR')[0] ?? '',
  }));
  return demonyms.flatMap((demonym) => places.filter(({ place }) => place).map(({ place, region }) => ({ demonym, place, region })));
}

// Pairs from both indexes -> unique rows, each with the keys it is searched by
// (one row per name of a two-name place) and the entry lemma, if the
// demonym is an entry ("abanteño" -> "abanteño, -a").
export function demonymRows(xmlItems, entryLemmas = []) {
  const lemmaByHead = new Map();
  for (const lemma of entryLemmas) {
    const head = headWord(lemma);
    if (!lemmaByHead.has(head)) lemmaByHead.set(head, lemma);
  }
  const seen = new Set();
  const rows = [];
  for (const xml of xmlItems) {
    for (const { demonym, place, region } of demonymPairs(xml)) {
      for (const name of place.split(' / ')) {
        const key = `${demonym}\t${place}\t${region}\t${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
          demonym,
          demonymKey: foldText(demonym),
          place,
          region,
          placeKey: foldText(name),
          entryLemma: lemmaByHead.get(headWord(demonym)) ?? null,
        });
      }
    }
  }
  return rows;
}

export function writeDemonymsTable(db, rows) {
  db.exec(`
    DROP TABLE IF EXISTS demonyms;
    CREATE TABLE demonyms (
      demonym TEXT NOT NULL, demonym_key TEXT NOT NULL,
      place TEXT NOT NULL, region TEXT NOT NULL, place_key TEXT NOT NULL,
      entry_lemma TEXT
    );
  `);
  const insert = db.prepare(
    'INSERT INTO demonyms (demonym, demonym_key, place, region, place_key, entry_lemma) VALUES (?, ?, ?, ?, ?, ?)',
  );
  db.exec('BEGIN');
  try {
    for (const row of rows) insert.run(row.demonym, row.demonymKey, row.place, row.region, row.placeKey, row.entryLemma);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  db.exec(`
    CREATE INDEX idx_demonyms_place_key ON demonyms(place_key);
    CREATE INDEX idx_demonyms_demonym_key ON demonyms(demonym_key);
    CREATE INDEX idx_demonyms_entry_lemma ON demonyms(entry_lemma);
  `);
  return { rows: rows.length, entries: rows.filter((row) => row.entryLemma).length };
}
