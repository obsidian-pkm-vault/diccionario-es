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
//   sound   entries that sound like the text ("kaman" -> chamán); run only
//           when the others find nothing
// Returns null when there is nothing to search for.
function searchPlan(text, limit, filters = {}, tables = {}) {
    const word = String(text ?? '').trim();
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
    let ordered = [
        ...exact.map((row) => toResult(row)),
        ...(rows.phrase ?? []).map((row) => toResult(row, { phrase: row.phrase })),
        ...(rows.form ?? []).map((row) => toResult(row, { form: plan.word })),
        ...lemmaRows.filter((row) => !exact.includes(row)).map((row) => toResult(row)),
    ];
    if (!ordered.length) {
        ordered = (rows.sound ?? []).map((row) => toResult(row, { suggestion: true, ...(row.form ? { form: row.form } : {}) }));
    }
    const seen = new Set();
    return ordered.filter((item) => !seen.has(item.id) && seen.add(item.id)).slice(0, limit);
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

function typeLabel(type) {
    return TYPE_INFO[type]?.[0] ?? type;
}

function wordClassLabel(id) {
    return WORD_CLASSES.find((item) => item.id === id)?.label ?? id;
}

function usageLevelLabel(id) {
    return USAGE_LEVELS.find((item) => item.id === id)?.label ?? id;
}

// { types, partOfSpeech, gender } (arrays) -> category ids in WORD_CLASSES order.
function classifyEntry({ types = [], partOfSpeech = [], gender = [] } = {}) {
    const found = new Set();
    for (const type of types) {
        const category = TYPE_INFO[type]?.[1];
        if (category) found.add(category);
    }
    for (const word of partOfSpeech) {
        if (CLASS_IDS.has(word)) found.add(word);
    }
    if (found.size === 0 && gender.length > 0) found.add('sustantivo');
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
