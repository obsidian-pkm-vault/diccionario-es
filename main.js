// Local dev entry point: talks to server.mjs over /api/*.
// The UI lives in app.js and render.js (shared with main.pages.js).

startApp({
    ready: Promise.resolve(),
    async search(query, { wordClass = '', usageLevel = '' } = {}) {
        const params = new URLSearchParams({ q: query });
        if (wordClass) params.set('categoria', wordClass);
        if (usageLevel) params.set('nivel', usageLevel);
        const response = await fetch(`/api/search?${params}`);
        return response.ok ? response.json() : [];
    },
    async entry(entryId) {
        const response = await fetch(`/api/entry/${entryId}`);
        return response.ok ? response.json() : null;
    },
});
