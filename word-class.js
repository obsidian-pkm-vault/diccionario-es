// Grammatical types, their higher categories, usage levels, subject areas
// and the search filters built on them.
// Classic browser script (loaded by both index pages) that Node also loads
// through node:vm: scripts/lib/mm-word-class.mjs re-exports it for the
// pipeline and the tests, so the rules live in one place.
//
// Moliner marks each entry with abbreviations ("tr.", "adj. y n. m.") — the
// *types*. Each one belongs to a higher *category* (the part of speech):
//   m, f, n                    -> sustantivo
//   tr, intr, prnl, abs, aux   -> verbo
//   part                       -> adjetivo (participles listed as entries)
//   pl, sing                   -> number only, no category
// The Lucene index adds full part-of-speech words. An entry with neither but
// with a gender is a noun: Moliner gives gender only to nouns.

const WORD_CLASSES = [
    { id: 'sustantivo', label: 'Sustantivo' },
    { id: 'adjetivo', label: 'Adjetivo' },
    { id: 'verbo', label: 'Verbo' },
    { id: 'adverbio', label: 'Adverbio' },
    { id: 'pronombre', label: 'Pronombre' },
    { id: 'determinante', label: 'Determinante' },
    { id: 'preposición', label: 'Preposición' },
    { id: 'conjunción', label: 'Conjunción' },
    { id: 'interjección', label: 'Interjección' },
    { id: 'afijo', label: 'Afijo (prefijo o sufijo)' },
    { id: 'locución', label: 'Locución' },
];

// Entries with no type marks often say what they are in their first
// definition ("Participio adjetivo de «abochornar»", "Elemento prefijo del
// griego...", "Expresión latina que significa..."). Checked in order.
// The OCR sometimes leaves a few words before the marker ("o Participio...",
// "usado hoy en Participio de..."), hence the short lead allowed.
const DEFINITION_CLASSES = [
    [/^(Elemento\s+(prefijo|sufijo|compositivo)|Prefijo|Sufijo|Infijo)\b/u, 'afijo'],
    [/^(?:\S+\s+){0,3}Participio\b/u, 'adjetivo'],
    [/^(?:o\s+)?(Expresión|Locución|Frase)\s+(latina|francesa|italiana|inglesa|alemana|griega|portuguesa|catalana)\b/u, 'locución'],
    [/^Exclamación\b/u, 'interjección'],
];

// type abbreviation -> [readable label, higher category or null]
const TYPE_INFO = {
    m: ['masculino', 'sustantivo'],
    f: ['femenino', 'sustantivo'],
    n: ['nombre', 'sustantivo'],
    adj: ['adjetivo', 'adjetivo'],
    part: ['participio', 'adjetivo'],
    tr: ['transitivo', 'verbo'],
    intr: ['intransitivo', 'verbo'],
    prnl: ['pronominal', 'verbo'],
    abs: ['uso absoluto', 'verbo'],
    aux: ['auxiliar', 'verbo'],
    adv: ['adverbio', 'adverbio'],
    pron: ['pronombre', 'pronombre'],
    art: ['artículo', 'determinante'],
    prep: ['preposición', 'preposición'],
    conj: ['conjunción', 'conjunción'],
    interj: ['interjección', 'interjección'],
    pl: ['plural', null],
    sing: ['singular', null],
};

const CLASS_IDS = new Set(WORD_CLASSES.map((item) => item.id));

// The common levels first; the long tail of single uses stays searchable in
// the entry but is not offered as a filter.
const USAGE_LEVELS = [
    { id: 'informal', label: 'Informal' },
    { id: 'culto', label: 'Culto' },
    { id: 'literario', label: 'Literario' },
    { id: 'formal', label: 'Formal' },
    { id: 'popular', label: 'Popular' },
    { id: 'vulgar', label: 'Vulgar' },
    { id: 'despectivo', label: 'Despectivo' },
    { id: 'humorístico', label: 'Humorístico' },
    { id: 'argot', label: 'Argot' },
];

const USAGE_LEVEL_ALIASES = {
    inf: 'informal',
    pop: 'popular',
    vulg: 'vulgar',
    lit: 'literario',
    desp: 'despectivo',
    form: 'formal',
    jocoso: 'humorístico',
    'argot juvenil': 'argot',
};

// Subject areas ("epígrafe" in the Lucene index: medicina, marina...). The
// source mixes full words and abbreviations (Quím, Biol); both map to one id.
const SUBJECT_IDS = [
    'aeronáutica', 'agricultura', 'anatomía', 'apicultura', 'arqueología', 'arquitectura', 'arte',
    'artes gráficas', 'artillería', 'astrología', 'astronomía', 'biología', 'bioquímica', 'botánica',
    'cantería', 'carpintería', 'caza', 'cetrería', 'científico', 'cinematografía', 'cirugía',
    'construcción', 'deportes', 'derecho', 'dibujo', 'economía', 'electricidad electrónica',
    'equitación', 'escultura', 'esgrima', 'farmacia', 'filosofía', 'física', 'fisiología',
    'fonética fonología', 'fortificación', 'fotografía', 'geografía', 'geología', 'geometría',
    'gramática', 'heráldica', 'informática', 'lingüística', 'literatura', 'lógica', 'marina',
    'matemáticas', 'mecánica', 'medicina', 'metalurgia', 'meteorología', 'métrica', 'milicia',
    'mineralogía', 'minería', 'mitología', 'música', 'óptica', 'pintura', 'psicología psiquiatría',
    'química', 'radiodifusión', 'tauromaquia', 'técnica', 'teología', 'televisión', 'topografía',
    'veterinaria', 'zoología',
];

const SUBJECT_LABELS = {
    'electricidad electrónica': 'Electricidad y electrónica',
    'fonética fonología': 'Fonética y fonología',
    'psicología psiquiatría': 'Psicología y psiquiatría',
};

const SUBJECTS = SUBJECT_IDS.map((id) => ({
    id,
    label: SUBJECT_LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1),
})).sort((a, b) => a.label.localeCompare(b.label, 'es'));

const SUBJECT_ALIASES = {
    aero: 'aeronáutica', agráf: 'artes gráficas', anat: 'anatomía', arq: 'arquitectura',
    arqueol: 'arqueología', artill: 'artillería', biol: 'biología', bioquím: 'bioquímica',
    bot: 'botánica', cant: 'cantería', carp: 'carpintería', cient: 'científico', cine: 'cinematografía',
    cir: 'cirugía', constr: 'construcción', dep: 'deportes', der: 'derecho', dib: 'dibujo',
    electr: 'electricidad electrónica', escult: 'escultura', farm: 'farmacia', fil: 'filosofía',
    fís: 'física', fisiol: 'fisiología', fon: 'fonética fonología', fort: 'fortificación',
    fot: 'fotografía', geogr: 'geografía', geol: 'geología', gram: 'gramática', inform: 'informática',
    ling: 'lingüística', liter: 'literatura', lóg: 'lógica', mar: 'marina', mat: 'matemáticas',
    mec: 'mecánica', med: 'medicina', mil: 'milicia', minerología: 'mineralogía', mit: 'mitología',
    ópt: 'óptica', pint: 'pintura', quím: 'química', rad: 'radiodifusión', taurom: 'tauromaquia',
    téc: 'técnica', teol: 'teología', zool: 'zoología',
};

// The search filters: URL parameter, entries column (a JSON array) and the
// allowed values. Values are checked against the list before reaching SQL.
const FILTERS = [
    { key: 'wordClass', param: 'categoria', column: 'word_classes', items: WORD_CLASSES },
    { key: 'usageLevel', param: 'nivel', column: 'usage_levels', items: USAGE_LEVELS },
    { key: 'subject', param: 'materia', column: 'subjects', items: SUBJECTS },
];

// { wordClass, usageLevel, subject } -> { where: [sql...], params: [...] };
// unknown values are dropped. Column names come from FILTERS, never from input.
function filterClause(filters = {}, alias = '') {
    const where = [];
    const params = [];
    for (const filter of FILTERS) {
        const value = filters[filter.key];
        if (value && filter.items.some((item) => item.id === value)) {
            where.push(`${alias}${filter.column} LIKE ?`);
            params.push(`%"${value}"%`);
        }
    }
    return { where, params };
}

// Spelling-tolerant key: words that sound alike in Spanish share it
// ("chamán", "kaman" -> kaman; "hice", "ise" -> ise). Same rules as the
// original dictionary's sugerencias index, which it reproduces for 99.9 % of
// the lemmas; the misses are foreign phrases.
function phoneticKey(text) {
    return String(text ?? '')
        .toLowerCase()
        .replace(/[áàéèíìóòúù]/gu, (c) => 'aaeeiioouu'['áàéèíìóòúù'.indexOf(c)])
        .replace(/h/gu, '')
        .replace(/cc/gu, 'x')
        .replace(/qu/gu, 'k')
        .replace(/c(?=[ei])/gu, 's')
        .replace(/c/gu, 'k')
        .replace(/z/gu, 's')
        .replace(/v/gu, 'b')
        .replace(/ll/gu, 'y')
        .replace(/g(?=[ei]|$|\s)/gu, 'j')
        .replace(/x(?![ei])/gu, 's')
        .replace(/(.)\1+/gu, '$1')
        .trim();
}

// Lowercase without accents, to compare names typed with or without them
// ("Ávila" = "avila"). The ñ is kept: "Peña" and "Pena" are different places.
function foldText(text) {
    return String(text ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/ñ/gu, 'ñ')
        .replace(/[̀-ͯ]/gu, '')
        .normalize('NFC')
        .trim();
}

// "bueno, -a" -> "bueno": the word an entry is looked up by.
function headWord(lemma) {
    return String(lemma).split(',')[0].trim().toLowerCase();
}

// The search, shared by both readers, which only run the SQL. Each query
// returns entry rows; `tables` says which optional tables the database has.
//   lemma   entries whose lemma starts with the text (and pass the filters)
//   form    entries the text is an inflected form of ("hice" -> hacer)
//   phrase  entries with a set phrase containing the text ("quinto infierno"
//           -> infierno); only for text of two or more words
//   demonym demonyms of a place ("Creta" -> cretense), and demonyms that are
//           not entries; only without filters
//   sound   entries that sound like the text ("kaman" -> chamán); run only
//           when the others find nothing
// Returns null when there is nothing to search for.
function searchPlan(text, limit, filters = {}, tables = {}) {
    const raw = String(text ?? '').trim();
    // "*ción": entries whose head word ends with the text (rhymes, suffixes).
    if (raw.startsWith('*')) return endingPlan(raw.slice(1).trim().toLowerCase(), limit, filters, tables);
    const word = raw;
    const lemmaClause = filterClause(filters);
    if (word) {
        lemmaClause.where.unshift('lemma LIKE ?');
        lemmaClause.params.unshift(`${word}%`);
    }
    if (!lemmaClause.where.length) return null;
    const columns = 'e.id, e.lemma, e.header, e.word_classes';
    const joined = filterClause(filters, 'e.');
    const extra = joined.where.map((sql) => ` AND ${sql}`).join('');
    const plan = {
        word: word.toLowerCase(),
        lemma: {
            sql: `SELECT ${columns} FROM entries e WHERE ${lemmaClause.where.join(' AND ')} ORDER BY e.lemma, e.id LIMIT ?`,
            params: [...lemmaClause.params, limit],
        },
        form: null,
        phrase: null,
        demonym: null,
        sound: null,
    };
    if (!word) return plan;
    if (tables.forms) {
        plan.form = {
            sql: `SELECT DISTINCT ${columns} FROM forms f JOIN entries e ON e.lemma = f.lemma WHERE f.form = ?${extra} ORDER BY e.lemma, e.id LIMIT ?`,
            params: [plan.word, ...joined.params, limit],
        };
    }
    if (tables.phrases && /\s/u.test(word)) {
        plan.phrase = {
            sql: `SELECT ${columns}, p.phrase FROM phrases p JOIN entries e ON e.lemma = p.lemma WHERE p.search LIKE ?${extra} ORDER BY length(p.phrase), e.lemma, e.id LIMIT ?`,
            params: [`%${plan.word}%`, ...joined.params, limit],
        };
    }
    if (tables.demonyms && !joined.where.length) {
        // A place name ("Creta") lists its demonyms; a demonym that is not an
        // entry ("abadiense") still shows, as information.
        const folded = foldText(word);
        plan.demonym = {
            sql: `SELECT d.demonym, d.place, d.region, d.place_key = ? AS by_place, ${columns} FROM demonyms d LEFT JOIN entries e ON e.lemma = d.entry_lemma WHERE d.place_key = ? OR (d.entry_lemma IS NULL AND d.demonym_key BETWEEN ? AND ?) ORDER BY by_place DESC, d.demonym, e.id LIMIT ?`,
            params: [folded, folded, folded, `${folded}￿`, limit * 3],
        };
    }
    const key = phoneticKey(word);
    if (tables.sounds && key.length >= 3) {
        // Lemmas with the same key first, then forms with it ("ise" -> hice
        // -> hacer), then lemmas whose key starts with it. BETWEEN uses the index.
        const ranked = `SELECT ${columns}, NULL AS form, CASE WHEN e.sound_key = ? THEN 0 ELSE 2 END AS rank FROM entries e WHERE e.sound_key BETWEEN ? AND ?${extra}`;
        const forms = tables.formSounds
            ? ` UNION ALL SELECT ${columns}, f.form AS form, 1 AS rank FROM forms f JOIN entries e ON e.lemma = f.lemma WHERE f.sound_key = ?${extra}`
            : '';
        plan.sound = {
            sql: `SELECT id, lemma, header, word_classes, form FROM (${ranked}${forms}) ORDER BY rank, length(lemma), lemma LIMIT ?`,
            params: [
                key, key, `${key}￿`, ...joined.params,
                ...(tables.formSounds ? [key, ...joined.params] : []),
                Math.min(limit, 8),
            ],
        };
    }
    return plan;
}

// "Ends with" search: a prefix search on the reversed head word, which the
// index serves; an older database without that column falls back to LIKE.
// Ordered from the shortest word, so "-ción" shows "acción" before
// "contraindicación".
function endingPlan(ending, limit, filters, tables) {
    const clause = filterClause(filters, 'e.');
    if (!ending) return clause.where.length ? searchPlan('', limit, filters, tables) : null;
    const reversed = [...ending].reverse().join('');
    const match = tables.reversed
        ? { sql: 'e.reversed_head BETWEEN ? AND ?', params: [reversed, `${reversed}￿`] }
        : { sql: 'e.lemma LIKE ?', params: [`%${ending}`] };
    // Affix entries ("-ción") would come first, being the shortest; they are
    // not words that end that way.
    const notAffix = "e.lemma NOT LIKE '-%'";
    return {
        word: '',
        lemma: {
            sql: `SELECT e.id, e.lemma, e.header, e.word_classes FROM entries e WHERE ${[match.sql, notAffix, ...clause.where].join(' AND ')} ORDER BY length(e.lemma), e.lemma, e.id LIMIT ?`,
            params: [...match.params, ...clause.params, limit],
        },
        form: null,
        phrase: null,
        demonym: null,
        sound: null,
    };
}

// For the entry page: the places an entry is the demonym of ("cretense" ->
// Creta (Grecia)) and, for a place name, its demonyms ("Creta" -> cretense).
function demonymDetailQueries(lemma) {
    return {
        of: {
            sql: 'SELECT DISTINCT place, region FROM demonyms WHERE entry_lemma = ? ORDER BY place, region',
            params: [lemma],
        },
        for: {
            sql: 'SELECT DISTINCT demonym FROM demonyms WHERE place_key = ? ORDER BY demonym',
            params: [foldText(headWord(lemma))],
        },
    };
}

function placeLabel(row) {
    return row.region ? `${row.place} (${row.region})` : row.place;
}

// Demonym rows -> one result per entry (or per demonym without one) with all
// its places: [{ result, byPlace }].
function groupDemonyms(rows, toResult) {
    const groups = new Map();
    for (const row of rows) {
        const key = row.id ?? `d:${row.demonym}`;
        if (!groups.has(key)) {
            const base = row.id
                ? toResult(row)
                : { id: null, lemma: row.demonym, header: row.demonym, classes: [] };
            groups.set(key, { result: { ...base, demonymOf: [] }, byPlace: Boolean(row.by_place) });
        }
        const label = placeLabel(row);
        const group = groups.get(key);
        if (!group.result.demonymOf.includes(label)) group.result.demonymOf.push(label);
    }
    return [...groups.values()];
}

// Rows from searchPlan's queries ({ lemma, form, phrase, sound }) -> results:
// entries whose head word is the text itself, then set phrases (marked with
// `phrase`), then entries the text is a form of (`form`), then the rest of
// the prefix matches. Sound-alikes (`suggestion`) only fill an empty list.
function mergeSearchResults(plan, rows, limit) {
    const parse = (value) => (value ? JSON.parse(value) : []);
    const toResult = (row, extra = {}) => ({
        id: row.id,
        lemma: row.lemma,
        header: row.header,
        classes: parse(row.word_classes),
        ...extra,
    });
    const lemmaRows = rows.lemma ?? [];
    const exact = lemmaRows.filter((row) => plan.word && headWord(row.lemma) === plan.word);
    const demonyms = groupDemonyms(rows.demonym ?? [], toResult);
    let ordered = [
        ...exact.map((row) => toResult(row)),
        ...(rows.phrase ?? []).map((row) => toResult(row, { phrase: row.phrase })),
        ...(rows.form ?? []).map((row) => toResult(row, { form: plan.word })),
        ...demonyms.filter((group) => group.byPlace).map((group) => group.result),
        ...lemmaRows.filter((row) => !exact.includes(row)).map((row) => toResult(row)),
        ...demonyms.filter((group) => !group.byPlace).map((group) => group.result),
    ];
    if (!ordered.length) {
        ordered = (rows.sound ?? []).map((row) => toResult(row, { suggestion: true, ...(row.form ? { form: row.form } : {}) }));
    }
    // An entry listed twice keeps its first place; demonyms without an entry
    // are told apart by name.
    const seen = new Set();
    return ordered
        .filter((item) => {
            const key = item.id ?? `d:${item.lemma}`;
            return !seen.has(key) && seen.add(key);
        })
        .slice(0, limit);
}

function subjectLabel(id) {
    return SUBJECTS.find((item) => item.id === id)?.label ?? id;
}

// Raw epígrafe marks -> subject ids, duplicates removed, order kept.
function normalizeSubjects(subjects = []) {
    const out = [];
    for (const subject of subjects) {
        const key = String(subject).trim().toLowerCase();
        const id = SUBJECT_ALIASES[key] ?? key;
        if (id && !out.includes(id)) out.push(id);
    }
    return out;
}

// The dictionary's own abbreviations, from the "Abreviaturas y símbolos"
// table at the front of the book, OCR errors corrected (inter]. -> interj.).
const ABBREVIATIONS = {
    'abrev.': 'abreviatura', 'abs.': 'absoluto', 'acep.': 'acepción', 'acrón.': 'acrónimo',
    'adj.': 'adjetivo', 'adv.': 'adverbio', 'Aero.': 'aeronáutica', 'afér.': 'aféresis',
    'Agr.': 'agricultura', 'AGráf.': 'artes gráficas', 'al.': 'alemán', 'amb.': 'ambiguo',
    'Am. C.': 'América Central', 'Am. S.': 'América del Sur', 'Anat.': 'anatomía', 'Antill.': 'Antillas',
    'Apic.': 'apicultura', 'apóc.': 'apócope', 'Arg.': 'Argentina', 'Arq.': 'arquitectura',
    'Artill.': 'artillería', 'Astrol.': 'astrología', 'Astron.': 'astronomía', 'atrib.': 'verbo atributivo',
    'aum.': 'aumentativo', 'aux.': 'verbo auxiliar', 'Biol.': 'biología', 'Bioquím.': 'bioquímica',
    'Bol.': 'Bolivia', 'Bot.': 'botánica', 'Cant.': 'cantería', 'Carp.': 'carpintería',
    'cat.': 'catalán', 'Cetr.': 'cetrería', 'Chi.': 'Chile', 'cient.': 'científico',
    'Cine.': 'cinematografía', 'Cir.': 'cirugía', 'Col.': 'Colombia', 'comp.': 'comparativo',
    'conj.': 'conjunción', 'Conjug.': 'conjugación', 'Constr.': 'construcción', 'C. Rica': 'Costa Rica',
    'dem.': 'demostrativo', 'Dep.': 'deportes', 'Der.': 'derecho', 'desp.': 'despectivo',
    'Dib.': 'dibujo', 'dim.': 'diminutivo', 'Ec.': 'Ecuador', 'Econ.': 'economía',
    'Electr.': 'electricidad, electrónica', 'Equit.': 'equitación', 'Escult.': 'escultura', 'Esgr.': 'esgrima',
    'euf.': 'eufemismo', 'excl.': 'exclamativo', 'f.': 'nombre femenino', 'Farm.': 'farmacia',
    'Fil.': 'filosofía', 'Fís.': 'física', 'Fisiol.': 'fisiología', 'Fon.': 'fonética, fonología',
    'form.': 'formal', 'Fort.': 'fortificación', 'Fot.': 'fotografía', 'fr.': 'francés',
    'frec.': 'frecuente, frecuentemente', 'fut.': 'futuro', 'gall.': 'gallego', 'Geol.': 'geología',
    'Geom.': 'geometría', 'gralm.': 'generalmente', 'Gram.': 'gramática', 'Guat.': 'Guatemala',
    'Heráld.': 'heráldica', 'hiperb.': 'hiperbólico', 'Hispam.': 'Hispanoamérica', 'Hond.': 'Honduras',
    'hum.': 'humorístico', 'imperat.': 'imperativo', 'imperf.': 'imperfecto', 'impers.': 'verbo impersonal',
    'ind.': 'indicativo', 'indef.': 'indefinido', 'inf.': 'informal', 'Inform.': 'informática',
    'ingl.': 'inglés', 'interj.': 'interjección', 'interr.': 'interrogativo', 'intr.': 'verbo intransitivo',
    'irón.': 'irónico', 'irreg.': 'irregular', 'it.': 'italiano', 'jap.': 'japonés',
    'lat.': 'latín', 'laud.': 'laudatorio', 'Ling.': 'lingüística', 'lit.': 'literario',
    'Liter.': 'literatura', 'Lóg.': 'lógica', 'm.': 'nombre masculino', 'Mar.': 'marina',
    'Mat.': 'matemáticas', 'Med.': 'medicina', 'Méj.': 'Méjico', 'Metal.': 'metalurgia', 'Meteor.': 'meteorología',
    'Métr.': 'métrica', 'Mil.': 'milicia', 'Miner.': 'minería', 'Mineral.': 'mineralogía',
    'minúsc.': 'minúscula', 'Mit.': 'mitología', 'm. registr.': 'marca registrada', 'Mús.': 'música',
    'n.': 'nombre masculino y femenino', 'n. calif.': 'nombre calificativo', 'n. comerc.': 'nombre comercial',
    'Nic.': 'Nicaragua', 'n. p.': 'nombre propio', 'Ópt.': 'óptica', 'Pan.': 'Panamá', 'Par.': 'Paraguay',
    'part.': 'participio', 'pers.': 'personal', 'Pint.': 'pintura', 'pl.': 'plural',
    'pond.': 'ponderativo', 'pop.': 'popular', 'port.': 'portugués', 'pos.': 'posesivo',
    'pot.': 'potencial', 'prep.': 'preposición', 'pres.': 'presente', 'pret.': 'pretérito',
    'P. Rico': 'Puerto Rico', 'prnl.': 'verbo pronominal', 'pron.': 'pronombre', 'pronunc.': 'pronunciación',
    'Psi.': 'psicología, psiquiatría', 'Quím.': 'química', 'Rad.': 'radiodifusión', 'recípr.': 'recíproco',
    'R. Dom.': 'República Dominicana', 'reflex.': 'reflexivo', 'rel.': 'relativo', 'R. Pl.': 'Río de la Plata',
    'Salv.': 'El Salvador', 'Símb.': 'símbolo', 'sing.': 'singular', 'subj.': 'subjuntivo',
    'superl.': 'superlativo', 'Taurom.': 'tauromaquia', 'Telev.': 'televisión', 'Teol.': 'teología',
    'terciop.': 'terciopersonal', 'Topogr.': 'topografía', 'tr.': 'verbo transitivo', 'Ur.': 'Uruguay',
    'V.': 'véase, véanse', 'var.': 'variante', 'vasc.': 'vascuence', 'Ven.': 'Venezuela',
    'Vet.': 'veterinaria', 'vulg.': 'vulgar', 'Zool.': 'zoología',
};

// At the start of a sentence a lowercase mark is capitalized ("Dim. frec.",
// "Part. de"); only for marks of three letters or more, so that "M." or
// "N." (initials) are not taken for "m." or "n.".
function abbreviationMeaning(text) {
    if (ABBREVIATIONS[text]) return ABBREVIATIONS[text];
    const lower = text.charAt(0).toLowerCase() + text.slice(1);
    return text.length >= 4 ? ABBREVIATIONS[lower] : undefined;
}

const ABBREVIATION_KEYS = [
    ...Object.keys(ABBREVIATIONS),
    ...Object.keys(ABBREVIATIONS)
        .filter((key) => key.length >= 4 && /^\p{Ll}/u.test(key))
        .map((key) => key.charAt(0).toUpperCase() + key.slice(1))
        .filter((key) => !ABBREVIATIONS[key]),
];

// One regex for all of them, longest first so "n. p." wins over "n.".
// A match needs a non-letter (or the edge) on both sides.
const ABBREVIATION_PATTERN = new RegExp(
    `(?<!\\p{L})(${ABBREVIATION_KEYS
        .sort((a, b) => b.length - a.length)
        .map((key) => key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
        .join('|')})(?!\\p{L})`,
    'gu',
);

// Text -> [{ text }, { text, title }...]: the abbreviations it contains, with
// their meaning. `minLength` skips the short ones ("m.", "f.", "V.") that are
// unambiguous in a header but too risky in running text; inside parentheses,
// where the dictionary puts its marks ("(Arg., Ur.)"), every one counts.
function splitAbbreviations(text, minLength = 0) {
    const source = String(text ?? '');
    const parts = [];
    let last = 0;
    const insideParentheses = (index) => {
        let depth = 0;
        for (const char of source.slice(0, index)) {
            if (char === '(') depth += 1;
            else if (char === ')' && depth > 0) depth -= 1;
        }
        return depth > 0;
    };
    for (const match of source.matchAll(ABBREVIATION_PATTERN)) {
        if (match[1].length < minLength && !insideParentheses(match.index)) continue;
        if (match.index > last) parts.push({ text: source.slice(last, match.index) });
        parts.push({ text: match[1], title: abbreviationMeaning(match[1]) });
        last = match.index + match[1].length;
    }
    if (last < source.length) parts.push({ text: source.slice(last) });
    return parts;
}

function typeLabel(type) {
    return TYPE_INFO[type]?.[0] ?? type;
}

function wordClassLabel(id) {
    return WORD_CLASSES.find((item) => item.id === id)?.label ?? id;
}

function usageLevelLabel(id) {
    return USAGE_LEVELS.find((item) => item.id === id)?.label ?? id;
}

// { types, partOfSpeech, gender } (arrays), lemma and first definition ->
// category ids in WORD_CLASSES order. The type marks and the Lucene part of
// speech come first; the rest only fill an entry that has neither.
function classifyEntry({ types = [], partOfSpeech = [], gender = [], lemma = '', definition = '' } = {}) {
    const found = new Set();
    for (const type of types) {
        const category = TYPE_INFO[type]?.[1];
        if (category) found.add(category);
    }
    for (const word of partOfSpeech) {
        if (CLASS_IDS.has(word)) found.add(word);
    }
    if (found.size === 0) {
        const head = headWord(lemma);
        const fromDefinition = DEFINITION_CLASSES.find(([pattern]) => pattern.test(String(definition).trim()))?.[1];
        // "-ado, -a", "cuadri-", "xilo- o -xilo": a hyphen at either end.
        if (/^-|-$/u.test(head) || /-\s+o\s+-|-\s+o\s+\S+-$/u.test(String(lemma))) found.add('afijo');
        else if (fromDefinition) found.add(fromDefinition);
        // A gender means a noun, also for a Latin phrase used as one ("ex
        // libris"); a participle's gender is just its -o/-a ending.
        if (gender.length > 0 && !found.has('afijo') && !found.has('adjetivo')) found.add('sustantivo');
    }
    return WORD_CLASSES.map((item) => item.id).filter((id) => found.has(id));
}

// Raw usage-level marks -> normalized ids, duplicates removed, order kept.
function normalizeUsageLevels(levels = []) {
    const out = [];
    for (const level of levels) {
        const key = String(level).trim().toLowerCase();
        const id = USAGE_LEVEL_ALIASES[key] ?? key;
        if (id && !out.includes(id)) out.push(id);
    }
    return out;
}

// Readable summary for an entry header, e.g. "verbo · transitivo, pronominal".
function describeTypes(types = [], classes = []) {
    const details = types
        .filter((type) => TYPE_INFO[type] && TYPE_INFO[type][0] !== TYPE_INFO[type][1])
        .map(typeLabel);
    const head = classes.map((id) => wordClassLabel(id).toLowerCase()).join(', ');
    if (head && details.length) return `${head} · ${details.join(', ')}`;
    return head || details.join(', ');
}
