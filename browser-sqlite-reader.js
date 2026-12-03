// Browser port of scripts/lib/mm-sqlite-reader.mjs, targeting sql.js's API
// instead of node:sqlite. Query logic and output shape are kept identical
// on purpose so main.js's render functions don't need to know which one
// produced the data.

function queryAll(db, sql, params) {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
}

function queryOne(db, sql, params) {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const row = stmt.step() ? stmt.getAsObject() : null;
    stmt.free();
    return row;
}

function parseJsonArray(value) {
    return value ? JSON.parse(value) : [];
}

function getLeaves(db, table, column, senseId, subsenseId) {
    return queryAll(
        db,
        `SELECT ${column} AS value FROM ${table} WHERE sense_id IS ? AND subsense_id IS ?`,
        [senseId, subsenseId],
    ).map((row) => row.value);
}

function getLeafData(db, senseId, subsenseId) {
    return {
        examples: getLeaves(db, 'examples', 'text', senseId, subsenseId),
        synonyms: getLeaves(db, 'synonyms', 'word', senseId, subsenseId),
        crossReferences: getLeaves(db, 'cross_references', 'word', senseId, subsenseId),
        antonym: getLeaves(db, 'antonyms', 'word', senseId, subsenseId)[0] ?? null,
        catalog: getLeaves(db, 'catalog_items', 'text', senseId, subsenseId),
    };
}

function getSubsenses(db, senseId) {
    const rows = queryAll(db, 'SELECT id, definition FROM subsenses WHERE sense_id = ?', [senseId]);
    return rows.map((row) => ({
        definition: row.definition,
        ...getLeafData(db, null, row.id),
    }));
}

function getSenses(db, entryId, expressionId) {
    const rows = queryAll(
        db,
        'SELECT id, number, definition FROM senses WHERE entry_id = ? AND expression_id IS ? ORDER BY number',
        [entryId, expressionId],
    );
    return rows.map((row) => ({
        number: row.number,
        definition: row.definition,
        ...getLeafData(db, row.id, null),
        subsenses: getSubsenses(db, row.id),
    }));
}

function getExpressions(db, entryId) {
    const rows = queryAll(db, 'SELECT id, phrase FROM expressions WHERE entry_id = ?', [entryId]);
    return rows.map((row) => ({
        phrase: row.phrase,
        senses: getSenses(db, entryId, row.id),
    }));
}

const tablesCache = new WeakMap();

// Which optional search tables this database has (older ones lack them).
function searchTables(db) {
    if (!tablesCache.has(db)) {
        const names = new Set(queryAll(db, "SELECT name FROM sqlite_master WHERE type = 'table'", []).map((row) => row.name));
        const columns = new Set(queryAll(db, 'PRAGMA table_info(entries)', []).map((row) => row.name));
        const formColumns = names.has('forms') ? new Set(queryAll(db, 'PRAGMA table_info(forms)', []).map((row) => row.name)) : new Set();
        tablesCache.set(db, {
            forms: names.has('forms'),
            phrases: names.has('phrases'),
            sounds: columns.has('sound_key'),
            reversed: columns.has('reversed_head'),
            formSounds: formColumns.has('sound_key'),
            demonyms: names.has('demonyms'),
        });
    }
    return tablesCache.get(db);
}

// Plan and merge come from word-class.js, as in mm-sqlite-reader.mjs.
function searchEntries(db, prefix, limit, filters = {}) {
    const plan = searchPlan(prefix, limit, filters, searchTables(db));
    if (!plan) return [];
    const run = (query) => (query ? queryAll(db, query.sql, query.params) : []);
    const rows = { lemma: run(plan.lemma), form: run(plan.form), phrase: run(plan.phrase), demonym: run(plan.demonym) };
    if (Object.values(rows).every((list) => !list.length)) rows.sound = run(plan.sound);
    return mergeSearchResults(plan, rows, limit);
}

function demonymDetail(db, lemma) {
    if (!searchTables(db).demonyms) return { demonymOf: [], placeDemonyms: [] };
    const queries = demonymDetailQueries(lemma);
    return {
        demonymOf: queryAll(db, queries.of.sql, queries.of.params).map(placeLabel),
        placeDemonyms: queryAll(db, queries.for.sql, queries.for.params).map((row) => row.demonym),
    };
}

function getEntryDetail(db, entryId) {
    const entry = queryOne(db, 'SELECT * FROM entries WHERE id = ?', [entryId]);
    if (!entry) return null;

    const hasEnrichment = entry.etymology !== null;

    return {
        lemma: entry.lemma,
        types: parseJsonArray(entry.types),
        wordClasses: parseJsonArray(entry.word_classes),
        usageLevels: parseJsonArray(entry.usage_levels),
        subjects: parseJsonArray(entry.subjects),
        ...demonymDetail(db, entry.lemma),
        initialMeta: entry.initial_meta,
        header: entry.header,
        source: entry.source,
        senses: getSenses(db, entryId, null),
        expressions: getExpressions(db, entryId),
        enrichment: hasEnrichment
            ? {
                etymology: parseJsonArray(entry.etymology),
                usageArea: parseJsonArray(entry.usage_area),
                usageLevel: parseJsonArray(entry.usage_level),
                partOfSpeech: parseJsonArray(entry.part_of_speech),
                gender: parseJsonArray(entry.gender),
                scientificName: entry.scientific_name,
                conjugation: entry.conjugation,
                usageNotes: entry.usage_notes,
                headword: entry.headword,
                anagram: entry.anagram,
                archaic: Boolean(entry.archaic),
                obsolete: Boolean(entry.obsolete),
                synonymsLucene: parseJsonArray(entry.synonyms_lucene),
            }
            : null,
    };
}
