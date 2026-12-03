import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { classifyEntry, describeTypes, normalizeUsageLevels, normalizeSubjects, phoneticKey, splitAbbreviations, SUBJECTS, WORD_CLASSES } from './mm-word-class.mjs';
import { addDerivedColumns } from './mm-derived-columns.mjs';
import { bareLemma, formPairs, writeFormsTable } from './mm-forms.mjs';
import { phraseRows, phraseSearchText, writePhrasesTable } from './mm-phrases.mjs';
import { demonymPairs, demonymRows, writeDemonymsTable } from './mm-demonyms.mjs';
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

test('entries without type marks are classified by lemma shape or first definition', () => {
  assert.deepEqual(classifyEntry({ lemma: '-ado, -a', definition: 'Sufijo de participios' }), ['afijo']);
  assert.deepEqual(classifyEntry({ lemma: 'cuadri-' }), ['afijo']);
  assert.deepEqual(classifyEntry({ lemma: 'xilo- o -xilo' }), ['afijo']);
  assert.deepEqual(classifyEntry({ lemma: 'neumato-', definition: 'véase/véanse neum' }), ['afijo']);
  assert.deepEqual(classifyEntry({ lemma: 'ribo', definition: 'Elemento prefijo correspondiente a ribosa' }), ['afijo']);
  assert.deepEqual(classifyEntry({ lemma: 'abochornado, -a', definition: 'Participio adjetivo de abochornar' }), ['adjetivo']);
  assert.deepEqual(classifyEntry({ lemma: 'in extenso', definition: 'Expresión latina que significa por extenso' }), ['locución']);
  // OCR leftovers before the marker, other languages, exclamations.
  assert.deepEqual(classifyEntry({ lemma: 'inscripto, -a', definition: 'usado hoy en Participio de inscribir' }), ['adjetivo']);
  assert.deepEqual(classifyEntry({ lemma: 'à la page', definition: 'Expresión francesa que significa...' }), ['locución']);
  assert.deepEqual(classifyEntry({ lemma: 'zas', definition: 'Exclamación onomatopéyica' }), ['interjección']);
  // "Expresión que..." is not a marker.
  assert.deepEqual(classifyEntry({ lemma: 'repanocha', definition: 'Expresión con que se califica' }), []);
  // A Latin phrase with a gender is used as a noun; a participle's gender is not.
  assert.deepEqual(classifyEntry({ lemma: 'ex libris', gender: ['masculino'], definition: 'Expresión latina...' }), ['sustantivo', 'locución']);
  assert.deepEqual(classifyEntry({ lemma: 'abatido, -a', gender: ['masculino'], definition: 'Participio adjetivo de abatir' }), ['adjetivo']);
  // Type marks win: an adjective whose definition mentions a participle stays an adjective only.
  assert.deepEqual(classifyEntry({ types: ['m'], lemma: 'participio', definition: 'Participio...' }), ['sustantivo']);
  // "acojonado, -a" is not an affix: the hyphen belongs to the feminine ending.
  assert.deepEqual(classifyEntry({ lemma: 'acojonado, -a' }), []);
});

test('abbreviations are found with their meaning', () => {
  const marked = (text, min) => splitAbbreviations(text, min).filter((part) => part.title).map((part) => `${part.text}=${part.title}`);
  assert.deepEqual(marked('(Arg., Chi.) tr. y prnl.'), ['Arg.=Argentina', 'Chi.=Chile', 'tr.=verbo transitivo', 'prnl.=verbo pronominal']);
  // Longest first: "n. p." is one mark, not "n." plus "p.".
  assert.deepEqual(marked('(n. p.) m.'), ['n. p.=nombre propio', 'm.=nombre masculino']);
  // In running text the short marks are skipped.
  assert.deepEqual(marked('Medida de 3 m. (inf.)', 4), ['inf.=informal']);
  // Inside parentheses the short ones count again.
  assert.deepEqual(marked('(Arg., Ur.) Parar un golpe. Ur.', 4), ['Arg.=Argentina', 'Ur.=Uruguay']);
  // Capitalized at the start of a sentence, but initials are not marks.
  assert.deepEqual(marked('Dim. frec. de «tufo». Escrito por M. Moliner.'), ['Dim.=diminutivo', 'frec.=frecuente, frecuentemente']);
  // Part of a word is not a mark.
  assert.deepEqual(marked('cantr. Trinidad'), []);
  // The pieces put back together give the original text.
  const text = 'abanto 1 (n. calif.; inf.) adj. y n. m.';
  assert.equal(splitAbbreviations(text).map((part) => part.text).join(''), text);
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

test('the phonetic key matches words that sound alike', () => {
  // Pairs taken from the original sugerencias index.
  assert.equal(phoneticKey('chamán'), 'kaman');
  assert.equal(phoneticKey('cigarrería'), 'sigareria');
  assert.equal(phoneticKey('reequilibrar'), 'rekilibrar');
  assert.equal(phoneticKey('infraccionar'), 'infraxionar');
  assert.equal(phoneticKey('excretor'), 'eskretor');
  assert.equal(phoneticKey('exención'), 'exension');
  assert.equal(phoneticKey('casting'), 'kastinj');
  assert.equal(phoneticKey('pingüino'), 'pingüino');
  // What a user might type instead.
  assert.equal(phoneticKey('kaman'), phoneticKey('chamán'));
  assert.equal(phoneticKey('ise'), phoneticKey('hice'));
  assert.equal(phoneticKey('baca'), phoneticKey('vaca'));
});

test('sound-alikes fill only an empty result list', () => {
  const db = formsDb();
  const suggestions = searchEntries(db, 'avanico', 30, {});
  assert.deepEqual(suggestions.map((row) => [row.lemma, row.suggestion]), [['abanico', true]]);
  // A word that matches as written gets no suggestions.
  assert.ok(searchEntries(db, 'abanico', 30, {}).every((row) => !row.suggestion));
  // Filters apply to suggestions too.
  assert.deepEqual(searchEntries(db, 'avanico', 30, { wordClass: 'verbo' }), []);
});

test('a misspelled form suggests its entry, after same-sounding lemmas', () => {
  const results = searchEntries(formsDb(), 'ise', 30, {});
  assert.deepEqual(results.map((row) => [row.lemma, row.form ?? null, row.suggestion]), [
    ['hice', null, true],
    ['hacer', 'hice', true],
    ['hicea', null, true],
  ]);
});

test('phrase text drops punctuation and keeps the variants', () => {
  assert.equal(phraseSearchText('¿a qué [viene]...?'), 'a qué viene');
  assert.deepEqual(
    phraseRows([
      { expresion: 'sagrado texto [texto sacro o texto sagrado]', texto: '@ sagrado texto texto sacro texto sagrado', lema: 'texto' },
      { expresion: 'sagrado texto [texto sacro o texto sagrado]', texto: '@ x', lema: 'texto' },
      { expresion: 'el quinto infierno', texto: '@ el quinto infierno', lema: 'infierno 1' },
    ]).map((row) => [row.phrase, row.lemma]),
    [['sagrado texto [texto sacro o texto sagrado]', 'texto'], ['el quinto infierno', 'infierno']],
  );
});

test('a search of several words finds the entry of a set phrase', () => {
  const db = formsDb();
  db.prepare('INSERT INTO entries (id, lemma, header, types) VALUES (?, ?, ?, ?)').run(20, 'infierno', 'infierno m.', '["m"]');
  addDerivedColumns(db);
  assert.deepEqual(
    writePhrasesTable(db, phraseRows([{ expresion: 'el quinto infierno', texto: '@ el quinto infierno', lema: 'infierno' }, { expresion: 'x y', lema: 'nadie' }])),
    { rows: 2, written: 1 },
  );
  const results = searchEntries(db, 'quinto infierno', 30, {});
  assert.deepEqual(results.map((row) => [row.lemma, row.phrase]), [['infierno', 'el quinto infierno']]);
  // One word does not search phrases: "infierno" is a plain lemma search.
  assert.ok(searchEntries(db, 'infierno', 30, {}).every((row) => !row.phrase));
});

test('a leading * searches by ending, shortest first', () => {
  const db = formsDb();
  assert.deepEqual(searchEntries(db, '*ar', 30, {}).map((row) => row.lemma), ['hacer', 'abandonar', 'abarrotar'].filter((l) => l.endsWith('ar')));
  assert.deepEqual(searchEntries(db, '*ICO', 30, {}).map((row) => row.lemma), ['abanico']);
  assert.deepEqual(searchEntries(db, '*ar', 30, { usageLevel: 'informal' }).map((row) => row.lemma), ['abarrotar']);
  // A bare * is no search, unless a filter is set.
  assert.deepEqual(searchEntries(db, '*', 30, {}), []);
  assert.equal(searchEntries(db, '*', 30, { wordClass: 'verbo' }).length, 3);
});

test('derived columns add the lookup indexes', () => {
  const db = formsDb();
  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((row) => row.name);
  for (const name of ['idx_senses_lookup', 'idx_expressions_lookup', 'idx_entries_reversed_head', 'idx_entries_sound_key']) {
    assert.ok(indexes.includes(name), name);
  }
});

const CRETA = '<ITEM-GENTILICIOS-TOPONIMOS><GENTILICIO>cretense</GENTILICIO><TOPONIMO><POBLACION>Cretas</POBLACION><LUGAR>Teruel</LUGAR></TOPONIMO><TOPONIMO><POBLACION>Creta</POBLACION><LUGAR>Grecia</LUGAR></TOPONIMO></ITEM-GENTILICIOS-TOPONIMOS>';
const ABADIANO = '<ITEM-TOPONIMOS-GENTILICIOS><TOPONIMO><POBLACION>Abadiano / Abadiño</POBLACION><LUGAR>Vizcaya</LUGAR></TOPONIMO><GENTILICIO>abadiñarra</GENTILICIO></ITEM-TOPONIMOS-GENTILICIOS>';
const ABADIA = '<ITEM-GENTILICIOS-TOPONIMOS><GENTILICIO>abadiense</GENTILICIO><TOPONIMO><POBLACION>Abadía</POBLACION><LUGAR>Cáceres</LUGAR></TOPONIMO></ITEM-GENTILICIOS-TOPONIMOS>';

test('demonym items give one pair per demonym and place', () => {
  assert.deepEqual(demonymPairs(CRETA), [
    { demonym: 'cretense', place: 'Cretas', region: 'Teruel' },
    { demonym: 'cretense', place: 'Creta', region: 'Grecia' },
  ]);
  // A two-name place is found by either name; the entry lemma is linked by head word.
  const rows = demonymRows([ABADIANO, ABADIANO, CRETA], ['cretense', 'otra']);
  assert.deepEqual(rows.filter((row) => row.demonym === 'abadiñarra').map((row) => row.placeKey), ['abadiano', 'abadiño']);
  assert.equal(rows.find((row) => row.demonym === 'cretense').entryLemma, 'cretense');
  assert.equal(rows.find((row) => row.demonym === 'abadiñarra').entryLemma, null);
});

function demonymDb() {
  const db = formsDb();
  db.prepare('INSERT INTO entries (id, lemma, header, types) VALUES (?, ?, ?, ?)').run(30, 'cretense', 'cretense adj. y n.', '["adj","n"]');
  db.prepare('INSERT INTO entries (id, lemma, header, types) VALUES (?, ?, ?, ?)').run(31, 'Creta', 'Creta', '[]');
  addDerivedColumns(db);
  writeDemonymsTable(db, demonymRows([CRETA, ABADIANO, ABADIA], db.prepare('SELECT lemma FROM entries').all().map((row) => row.lemma)));
  return db;
}

test('a place name lists its demonyms; a demonym without an entry is information only', () => {
  const db = demonymDb();
  const byPlace = searchEntries(db, 'abadia', 30, {});
  assert.deepEqual(byPlace.map((row) => [row.id, row.lemma, row.demonymOf]), [[null, 'abadiense', ['Abadía (Cáceres)']]]);
  // The place name must match whole: "creta" is Creta, not Cretas. A demonym
  // that is an entry keeps its id, so it opens.
  const creta = searchEntries(db, 'creta', 30, {});
  assert.deepEqual(creta.map((row) => [row.lemma, row.demonymOf ?? null, Boolean(row.id)]), [
    ['Creta', null, true],
    ['cretense', ['Creta (Grecia)'], true],
  ]);
  // Prefix of a demonym that is not an entry.
  assert.deepEqual(searchEntries(db, 'abadi', 30, {}).map((row) => row.lemma), ['abadiense', 'abadiñarra']);
  // Filters leave demonyms out.
  assert.deepEqual(searchEntries(db, 'creta', 30, { wordClass: 'adjetivo' }).map((row) => row.lemma), []);
});

test('the entry page knows a demonym\'s places and a place\'s demonyms', () => {
  const db = demonymDb();
  assert.deepEqual(getEntryDetail(db, 30).demonymOf, ['Creta (Grecia)', 'Cretas (Teruel)']);
  assert.deepEqual(getEntryDetail(db, 31).placeDemonyms, ['cretense']);
  assert.deepEqual(getEntryDetail(db, 1).demonymOf, []);
});

test('an older database without the optional tables still searches', () => {
  const db = sampleDb();
  db.exec("ALTER TABLE entries ADD COLUMN word_classes TEXT; UPDATE entries SET word_classes = '[]'");
  assert.deepEqual(searchEntries(db, 'aban', 30, {}).map((row) => row.lemma), ['abandonar', 'abanico']);
  assert.deepEqual(searchEntries(db, 'zzzz', 30, {}), []);
});
