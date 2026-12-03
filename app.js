// Shared UI for both entry points. Each one supplies a backend:
//   { ready: Promise, search(query) -> results[], entry(id) -> detail | null }
// main.js talks to server.mjs; main.pages.js queries sql.js in the browser.
//
// Views: home (favorites + recent, empty search), results, entry. The open
// entry lives in the URL hash (#e=ID), so Back and links work. The filters
// (category, usage level, subject) live in the query string
// (?categoria=&nivel=&materia=); a filter with an empty search lists its
// entries alphabetically. A search also finds the entry a conjugated or
// plural form belongs to ("hice" -> hacer) and, for several words, the entry
// of a set phrase ("quinto infierno" -> infierno); when nothing matches it
// offers words that sound alike ("kaman" -> chamán).
//
// Keys: / focuses search · ↑/↓ move through a list · Enter opens ·
//       Esc goes back (entry → results → empty search) · f toggles favorite.

function startApp(backend) {
    const searchInput = document.getElementById('searchInput');
    const searchResults = document.getElementById('searchResults');
    const state = createUiState(browserStorage());

    // ---------- filters ----------

    // One <select data-filter="key"> per entry of FILTERS (word-class.js).
    const filterControls = FILTERS.map((filter) => ({
        ...filter,
        select: document.querySelector(`select[data-filter="${filter.key}"]`),
    })).filter((control) => control.select);

    for (const { select, items } of filterControls) {
        select.insertAdjacentHTML(
            'beforeend',
            items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join(''),
        );
    }

    function readFiltersFromUrl() {
        const params = new URLSearchParams(location.search);
        for (const { select, param } of filterControls) {
            const value = params.get(param) ?? '';
            if ([...select.options].some((option) => option.value === value)) select.value = value;
        }
    }

    function filters() {
        return Object.fromEntries(filterControls.map(({ key, select }) => [key, select.value]));
    }

    const hasFilter = () => filterControls.some(({ select }) => select.value);

    function writeFiltersToUrl() {
        const params = new URLSearchParams(location.search);
        for (const { select, param } of filterControls) {
            if (select.value) params.set(param, select.value);
            else params.delete(param);
        }
        const query = params.toString();
        history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
    }

    readFiltersFromUrl();

    let debounceTimer = null;
    let searchSeq = 0;
    let activeIndex = -1;
    let currentEntry = null;

    const entryIdFromHash = () => {
        const match = /^#e=(\d+)$/u.exec(location.hash);
        return match ? Number(match[1]) : null;
    };

    // ---------- lists ----------

    function listHtml(items, { id = '' } = {}) {
        const rows = items
            .map((item, i) => {
                const classes = item.classes?.length
                    ? ` <span class="word-class">${escapeHtml(item.classes.map(wordClassLabel).join(', ').toLowerCase())}</span>`
                    : '';
                const via = item.phrase ? `en «${item.phrase}»`
                    : item.form ? `de «${item.form}»`
                    : item.demonymOf?.length ? `gentilicio de ${item.demonymOf.join('; ')}`
                    : '';
                const form = via ? ` <span class="via-form">${escapeHtml(via)}</span>` : '';
                // The marks after the lemma get their meaning on hover; the
                // lemma itself is never read as an abbreviation.
                const header = item.header || item.lemma;
                const split = header.startsWith(item.lemma) ? item.lemma.length : 0;
                const headerHtml = escapeHtml(header.slice(0, split)) + abbreviationsHtml(header.slice(split));
                // A demonym that is not an entry is information only: no entry to open.
                const target = item.id ? `data-entry-id="${item.id}"` : 'aria-disabled="true"';
                const kind = item.id ? 'word-item' : 'word-item word-info';
                return `<li class="${kind}" role="option" id="opt-${id}${i}" ${target} aria-selected="false">${headerHtml}${classes}${form}</li>`;
            })
            .join('');
        return `<ul class="search-list" role="listbox">${rows}</ul>`;
    }

    function options() {
        return [...searchResults.querySelectorAll('.word-item')];
    }

    function setActive(index) {
        const items = options();
        if (!items.length) return;
        activeIndex = (index + items.length) % items.length;
        items.forEach((item, i) => item.setAttribute('aria-selected', String(i === activeIndex)));
        const active = items[activeIndex];
        searchInput.setAttribute('aria-activedescendant', active.id);
        active.scrollIntoView({ block: 'nearest' });
    }

    function resetActive() {
        activeIndex = -1;
        searchInput.removeAttribute('aria-activedescendant');
    }

    // ---------- views ----------

    function showHome() {
        currentEntry = null;
        resetActive();
        const favorites = state.favorites();
        const history = state.history();
        if (!favorites.length && !history.length) {
            searchResults.innerHTML = '<p class="hint">Escribe una palabra. Atajos: <kbd>/</kbd> buscar, <kbd>↑</kbd><kbd>↓</kbd> elegir, <kbd>Enter</kbd> abrir, <kbd>Esc</kbd> volver, <kbd>f</kbd> favorito. Con <kbd>*</kbd> delante busca por terminación: <kbd>*ción</kbd>.</p>';
            return;
        }
        let html = '';
        if (favorites.length) html += `<section class="home-section"><h2>★ Favoritos</h2>${listHtml(favorites, { id: 'f' })}</section>`;
        if (history.length) {
            html += `<section class="home-section"><div class="section-head"><h2>Recientes</h2><button type="button" class="link-button" id="clearHistory">Borrar</button></div>${listHtml(history, { id: 'h' })}</section>`;
        }
        searchResults.innerHTML = html;
        document.getElementById('clearHistory')?.addEventListener('click', () => {
            state.clearHistory();
            showHome();
        });
    }

    function showResults(results, query = '') {
        currentEntry = null;
        resetActive();
        if (!results.length) {
            searchResults.innerHTML = `<p class="no-results">No se encontraron palabras${hasFilter() ? ' con estos filtros' : ''}.</p>`;
            return;
        }
        // Sound-alikes only come back when nothing matched as written.
        if (results[0].suggestion) {
            searchResults.innerHTML = `<p class="hint">No hay entradas para «${escapeHtml(query)}». ¿Quisiste decir…?</p>${listHtml(results, { id: 'r' })}`;
            return;
        }
        // Both backends return at most 30 rows; say so when the list is cut.
        const more = results.length >= 30
            ? '<p class="hint">Se muestran las 30 primeras por orden alfabético; escribe para acotar.</p>'
            : '';
        searchResults.innerHTML = listHtml(results, { id: 'r' }) + more;
    }

    async function runSearch(query) {
        const seq = ++searchSeq;
        await backend.ready;
        const results = await backend.search(query, filters());
        // A slower earlier search must not overwrite a newer one.
        if (seq === searchSeq && !entryIdFromHash()) showResults(results, query);
    }

    function showListForInput() {
        const query = searchInput.value.trim();
        if (query || hasFilter()) runSearch(query);
        else showHome();
    }

    // "Abandonado, -a" and "Precipitarse" both look up their bare lemma.
    const bareWord = (word) => word.split(',')[0].trim().toLowerCase();

    // Synonyms and cross references: open the entry when one matches the
    // word exactly, otherwise list what starts with it. Filters are ignored:
    // the link names a specific word.
    async function lookUpWord(word) {
        const target = bareWord(word);
        if (!target) return;
        searchInput.value = target;
        await backend.ready;
        const results = await backend.search(target, {});
        // An exact lemma first; failing that, the one entry the word is a form
        // of ("entregarse" -> entregar).
        const viaForm = results.filter((item) => item.form);
        const exact = results.find((item) => bareWord(item.lemma) === target) ?? (viaForm.length === 1 ? viaForm[0] : null);
        if (exact) {
            openEntry(exact.id);
            return;
        }
        if (entryIdFromHash()) history.pushState(null, '', location.pathname + location.search);
        searchSeq++;
        showResults(results, target);
    }

    function favoriteButtonHtml(isFavorite) {
        return `<button type="button" class="favorite-button" id="favoriteButton" aria-pressed="${isFavorite}" title="Favorito (f)">${isFavorite ? '★' : '☆'}<span class="visually-hidden"> Favorito</span></button>`;
    }

    async function showEntry(entryId) {
        await backend.ready;
        const detail = await backend.entry(entryId);
        if (entryIdFromHash() !== entryId) return;
        resetActive();
        if (!detail) {
            currentEntry = null;
            searchResults.innerHTML = '<p class="no-results">Palabra no encontrada.</p>';
            return;
        }
        currentEntry = { ...detail, id: entryId };
        state.recordVisit(currentEntry);
        searchResults.innerHTML = renderEntry(currentEntry);
        searchResults.querySelector('.word-header')?.insertAdjacentHTML('beforeend', favoriteButtonHtml(state.isFavorite(entryId)));
        document.getElementById('favoriteButton').addEventListener('click', toggleFavorite);
        document.title = `${currentEntry.lemma} · Diccionario María Moliner`;
    }

    function toggleFavorite() {
        if (!currentEntry) return;
        const isFavorite = state.toggleFavorite(currentEntry);
        const button = document.getElementById('favoriteButton');
        if (button) button.outerHTML = favoriteButtonHtml(isFavorite);
        document.getElementById('favoriteButton')?.addEventListener('click', toggleFavorite);
    }

    function openEntry(entryId) {
        if (!entryId) return;
        if (entryIdFromHash() === entryId) showEntry(entryId);
        else location.hash = `e=${entryId}`;
    }

    function route() {
        const entryId = entryIdFromHash();
        if (entryId) {
            showEntry(entryId);
            return;
        }
        document.title = 'Diccionario María Moliner';
        showListForInput();
    }

    function goBack() {
        if (entryIdFromHash()) {
            history.pushState(null, '', location.pathname + location.search);
            route();
            searchInput.focus();
        } else if (searchInput.value) {
            searchInput.value = '';
            showHome();
        }
    }

    // ---------- wiring ----------

    searchInput.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        if (entryIdFromHash()) history.pushState(null, '', location.pathname + location.search);
        const query = searchInput.value.trim();
        if (!query && !hasFilter()) {
            searchSeq++;
            showHome();
            return;
        }
        debounceTimer = setTimeout(() => runSearch(query), 150);
    });

    for (const { select } of filterControls) {
        select.addEventListener('change', () => {
            writeFiltersToUrl();
            if (entryIdFromHash()) history.pushState(null, '', location.pathname + location.search);
            showListForInput();
        });
    }

    searchResults.addEventListener('click', (event) => {
        const link = event.target.closest('.word-link');
        if (link) {
            lookUpWord(link.dataset.word);
            return;
        }
        const item = event.target.closest('.word-item');
        if (item) openEntry(Number(item.dataset.entryId));
    });

    searchInput.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!options().length) return;
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive(activeIndex === -1 ? (step === 1 ? 0 : -1) : activeIndex + step);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const items = options();
            const chosen = items[activeIndex] ?? items[0];
            if (chosen) openEntry(Number(chosen.dataset.entryId));
            else showListForInput();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            goBack();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.target === searchInput || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
        if (event.key === '/') {
            event.preventDefault();
            searchInput.focus();
            searchInput.select();
        } else if (event.key === 'Escape') {
            goBack();
        } else if ((event.key === 'f' || event.key === 'F') && currentEntry) {
            toggleFavorite();
        }
    });

    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);

    // The button in the page markup.
    window.searchDictionary = () => {
        const items = options();
        if (searchInput.value.trim() || hasFilter()) runSearch(searchInput.value.trim());
        else if (items.length) openEntry(Number(items[0].dataset.entryId));
    };

    backend.ready.then(route, () => {});
}
