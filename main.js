// Local dev entry point: talks to server.mjs over /api/*.
// The UI lives in app.js and render.js (shared with main.pages.js).

startApp({
    ready: Promise.resolve(),
    async search(query) {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        return response.ok ? response.json() : [];
    },
    async entry(entryId) {
        const response = await fetch(`/api/entry/${entryId}`);
        return response.ok ? response.json() : null;
    },
});
