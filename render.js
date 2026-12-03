// Pure rendering functions shared by both entry points:
// - main.js (local dev, server.mjs + node:sqlite)
// - main.pages.js (static GitHub Pages build, sql.js in the browser)
// Takes the same entry-detail JSON shape from either backend and turns it
// into HTML strings. No fetching, no DOM wiring here.

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text ?? '';
    return div.innerHTML;
}

// Escaped text with the dictionary's abbreviations ("prnl.", "Hispam.") as
// <abbr> with their meaning. minLength: see splitAbbreviations in
// word-class.js (4 skips "m.", "f.", "V." in running text).
function abbreviationsHtml(text, minLength = 0) {
    return splitAbbreviations(text, minLength)
        .map((part) => (part.title
            ? `<abbr title="${escapeHtml(part.title)}">${escapeHtml(part.text)}</abbr>`
            : escapeHtml(part.text)))
        .join('');
}

// Header marks the entry page shows under the title: region, register,
// construction ("(Arg., Chi.)", "(inf.)", "(«a, hacia»)"). initialMeta starts
// with the first sense number, which the senses already show.
function headerMarks(entry) {
    return String(entry.initialMeta ?? '').replace(/^\d+\s*/u, '').trim();
}

// A word from the dictionary's own text (synonym, cross reference) as a link
// that looks it up; app.js handles clicks on .word-link.
function wordLinks(words) {
    return words
        .map((word) => `<button type="button" class="word-link" data-word="${escapeHtml(word)}">${escapeHtml(word)}</button>`)
        .join(', ');
}

function renderLeafExtras(leaf) {
    let html = '';
    if (leaf.examples?.length) {
        html += `<ul class="examples">${leaf.examples.map((ex) => `<li>&ldquo;${escapeHtml(ex)}&rdquo;</li>`).join('')}</ul>`;
    }
    if (leaf.synonyms?.length) {
        html += `<p class="tag-line"><strong>Sinónimos:</strong> ${wordLinks(leaf.synonyms)}</p>`;
    }
    if (leaf.crossReferences?.length) {
        html += `<p class="tag-line"><strong>Véase también:</strong> ${wordLinks(leaf.crossReferences)}</p>`;
    }
    if (leaf.antonym) {
        html += `<p class="tag-line"><strong>Antónimo:</strong> ${escapeHtml(leaf.antonym)}</p>`;
    }
    if (leaf.catalog?.length) {
        html += `<ul class="catalog">${leaf.catalog.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
    }
    return html;
}

function renderSubsense(subsense) {
    return `
        <li class="subsense">
            <p>${abbreviationsHtml(subsense.definition, 4)}</p>
            ${renderLeafExtras(subsense)}
        </li>
    `;
}

function renderSense(sense) {
    return `
        <li class="sense">
            <p><span class="sense-number">${sense.number}.</span> ${abbreviationsHtml(sense.definition, 4)}</p>
            ${renderLeafExtras(sense)}
            ${sense.subsenses?.length ? `<ul class="subsenses">${sense.subsenses.map(renderSubsense).join('')}</ul>` : ''}
        </li>
    `;
}

function renderExpressions(expressions) {
    if (!expressions?.length) return '';
    const items = expressions
        .map(
            (expression) => `
                <div class="expression">
                    <h3>${escapeHtml(expression.phrase)}</h3>
                    <ol class="senses">${expression.senses.map(renderSense).join('')}</ol>
                </div>
            `,
        )
        .join('');
    return `<div class="expressions"><h2>Expresiones</h2>${items}</div>`;
}

// Every synonym shown in the senses, lower-cased, to avoid repeating them.
function senseSynonyms(entry) {
    const words = new Set();
    const visit = (leaf) => {
        for (const word of leaf.synonyms ?? []) words.add(word.toLowerCase());
        for (const sub of leaf.subsenses ?? []) visit(sub);
    };
    for (const sense of entry.senses ?? []) visit(sense);
    for (const expression of entry.expressions ?? []) for (const sense of expression.senses) visit(sense);
    return words;
}

// rows: [label, text] or [label, text, html] — html is trusted markup built here.
function renderEnrichment(entry) {
    // Entries that only come from the .txt have no Lucene enrichment, but may
    // still have subjects or demonym data.
    const enrichment = entry.enrichment ?? {};
    const shown = senseSynonyms(entry);
    const extraSynonyms = (enrichment.synonymsLucene ?? []).filter((word) => !shown.has(word.toLowerCase()));
    const levels = entry.usageLevels?.length ? entry.usageLevels : enrichment.usageLevel;
    const groups = [
        [['Género', enrichment.gender?.join(', ')]],
        [
            ['Materia', entry.subjects?.map((id) => subjectLabel(id).toLowerCase()).join(', ')],
            ['Área de uso', enrichment.usageArea?.join(', ')],
            ['Nivel de uso', levels?.join(', ')],
        ],
        [
            ['Gentilicio de', entry.demonymOf?.length ? entry.demonymOf.join('; ') : null],
            ['Gentilicios', entry.placeDemonyms?.length ? entry.placeDemonyms.join(', ') : null, wordLinks(entry.placeDemonyms ?? [])],
        ],
        [['Etimología', enrichment.etymology?.join(', ')]],
        [
            ['Nombre científico', enrichment.scientificName],
            ['Conjugación', enrichment.conjugation],
            ['Otros sinónimos', extraSynonyms.length ? extraSynonyms.join(', ') : null, wordLinks(extraSynonyms)],
        ],
    ]
        .map((rows) => rows.filter(([, value]) => value))
        .filter((rows) => rows.length > 0);

    if (groups.length === 0 && !enrichment.usageNotes) return '';

    const groupsHtml = groups
        .map(
            (rows) =>
                `<div class="enrichment-group">${rows.map(([label, value, html]) => `<p><strong>${label}:</strong> ${html ?? escapeHtml(value)}</p>`).join('')}</div>`,
        )
        .join('');
    const notas = enrichment.usageNotes ? `<p class="notas-uso">${escapeHtml(enrichment.usageNotes)}</p>` : '';
    return `<div class="enrichment">${groupsHtml}${notas}</div>`;
}

function renderEntry(entry) {
    const rawTypes = Array.isArray(entry.types) ? entry.types : [];
    const types = describeTypes(rawTypes, entry.wordClasses ?? []);
    const typesHtml = types
        ? `<span class="word-types" title="${escapeHtml(rawTypes.join('. ') + (rawTypes.length ? '.' : ''))}">${escapeHtml(types)}</span>`
        : '';

    const marks = headerMarks(entry);
    const marksHtml = marks ? `<p class="header-marks">${abbreviationsHtml(marks)}</p>` : '';

    return `
        <div class="word-result">
            <div class="word-header">
                <h1>${escapeHtml(entry.lemma)}</h1>
                ${typesHtml}
            </div>
            ${marksHtml}
            <ol class="senses">${entry.senses.map(renderSense).join('')}</ol>
            ${renderExpressions(entry.expressions)}
            ${renderEnrichment(entry)}
        </div>
    `;
}
