// Grammatical types, their higher categories and usage levels.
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
