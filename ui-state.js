// Favorites and history, kept in the browser's localStorage. Shared by both
// entry points (main.js and main.pages.js); entry ids are the same in both
// because they read the same SQLite file.
//
// Every read and write is wrapped: private windows, blocked site data or a
// full quota must leave the dictionary working, just without memory.

const HISTORY_KEY = 'diccionario.history.v1';
const FAVORITES_KEY = 'diccionario.favorites.v1';
const HISTORY_LIMIT = 30;

function createUiState(storage) {
    function read(key) {
        try {
            const value = JSON.parse(storage?.getItem(key) ?? '[]');
            return Array.isArray(value) ? value.filter((item) => item && Number.isInteger(item.id)) : [];
        } catch {
            return [];
        }
    }

    function write(key, items) {
        try {
            storage?.setItem(key, JSON.stringify(items));
        } catch {
            // Storage unavailable: keep working without remembering.
        }
    }

    const summary = (entry) => ({ id: entry.id, lemma: entry.lemma, header: entry.header || entry.lemma });

    return {
        history: () => read(HISTORY_KEY),
        favorites: () => read(FAVORITES_KEY),

        /** Most recent first, one row per entry, at most HISTORY_LIMIT. */
        recordVisit(entry) {
            const rest = read(HISTORY_KEY).filter((item) => item.id !== entry.id);
            write(HISTORY_KEY, [summary(entry), ...rest].slice(0, HISTORY_LIMIT));
        },

        clearHistory() {
            write(HISTORY_KEY, []);
        },

        isFavorite(id) {
            return read(FAVORITES_KEY).some((item) => item.id === id);
        },

        /** Returns whether the entry is a favorite after the toggle. */
        toggleFavorite(entry) {
            const favorites = read(FAVORITES_KEY);
            if (favorites.some((item) => item.id === entry.id)) {
                write(FAVORITES_KEY, favorites.filter((item) => item.id !== entry.id));
                return false;
            }
            const next = [...favorites, summary(entry)].sort((a, b) => a.lemma.localeCompare(b.lemma, 'es'));
            write(FAVORITES_KEY, next);
            return true;
        },
    };
}

function browserStorage() {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}
