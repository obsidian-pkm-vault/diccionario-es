// GitHub Pages entry point: no server, queries a gzipped SQLite database
// loaded fully client-side via sql.js (WASM). The UI lives in app.js and
// render.js; SQL queries live in browser-sqlite-reader.js (shared shape
// with scripts/lib/mm-sqlite-reader.mjs).

const SEARCH_LIMIT = 30;
const DB_URL = 'data/diccionario-maria-moliner.sqlite.gz';

const searchInput = document.getElementById('searchInput');
const dbStatus = document.getElementById('dbStatus');

let db = null;

async function loadDatabase() {
    const response = await fetch(DB_URL);
    if (!response.ok) throw new Error(`No se pudo descargar ${DB_URL}: ${response.status}`);

    const decompressed = response.body.pipeThrough(new DecompressionStream('gzip'));
    const buffer = await new Response(decompressed).arrayBuffer();

    const SQL = await initSqlJs({ locateFile: (file) => `vendor/sql.js/${file}` });
    return new SQL.Database(new Uint8Array(buffer));
}

const ready = loadDatabase().then((loadedDb) => {
    db = loadedDb;
    dbStatus.remove();
    searchInput.disabled = false;
    searchInput.focus();
});
ready.catch((error) => {
    console.error(error);
    dbStatus.textContent = 'No se pudo cargar el diccionario. Recarga la página o prueba con otro navegador.';
});

startApp({
    ready,
    search: (query, filters) => searchEntries(db, query, SEARCH_LIMIT, filters),
    entry: (entryId) => getEntryDetail(db, entryId),
});
