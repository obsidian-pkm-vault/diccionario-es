// OCR reads the printed object marker (and some `*` references) as a quote or
// `~` glued to a lowercase word, and the opening quote of an example as `*`.
// Left alone, the tolerant example pairing below swallows prose between a
// marker and the next real quote.
const OPENING_ASTERISK_REGEX = /(:\s*)\*\s*(?=[\p{Lu}¡¿])/gu;
// Not after a colon (a lowercase example may start there) and not a single
// word closed by its own quote (‘ser’).
const GLUED_MARKER_REGEX = /(?<!:\s*)(?<=^|[\s(«])[“‘’ʻ”~](?=\p{Ll})(?![\p{L}-]+[“”‘’ʻ])/gu;

export function normalizeOcrMarks(text) {
  return text.replace(OPENING_ASTERISK_REGEX, '$1“').replace(GLUED_MARKER_REGEX, '');
}

const EXAMPLE_REGEX =/[“‘’ʻ””’’](.{2,400}?)[“‘’ʻ””’’]/gu;

// What the pairing above leaves behind is OCR damage around an example that
// follows a colon. Each pattern only fires on text with no quote left in it.
// The first character may not be `.`: that colon's example was already taken
// and what follows is the definition going on.
const NO_QUOTE = '(?![.\\s])[^“”‘’ʻ:=]';
// Closing quote read as `?` or `°`: `: “Tiene quince abriles?.`
const MISREAD_CLOSER_REGEX = new RegExp(`(:\\s*)[“‘ʻ](${NO_QUOTE}{2,400}?)\\s*[?°](?=\\.?(?:\\s|$))`, 'gu');
// Opening quote lost: `: Me han instalado en una habitación”.`
const ORPHAN_CLOSER_REGEX = new RegExp(`(:\\s*|^—\\s*)(${NO_QUOTE}{2,400}?)[”’](?=\\.?(?:\\s|$))`, 'gu');
// Example cut off where the OCR text ends: `: “No le admitieron en el sa-`
// It stops before a trailing synonym (`= Levantar.`), which has its own pass.
const UNCLOSED_TAIL_REGEX = new RegExp(`(:\\s*)[“‘ʻ](${NO_QUOTE}{2,400}?)[\\s.'’]*(?=\\s=|$)`, 'u');

function rescueExamples(text, examples) {
  const take = (prefix, inner) => {
    examples.push(inner.trim().replace(/\.$/u, ''));
    return prefix.startsWith('—') ? '' : prefix;
  };
  return text
    .replace(MISREAD_CLOSER_REGEX, (match, prefix, inner) => (inner.includes('¿') ? match : take(prefix, inner)))
    .replace(ORPHAN_CLOSER_REGEX, (match, prefix, inner) => take(prefix, inner))
    .replace(UNCLOSED_TAIL_REGEX, (match, prefix, inner) => `${take(prefix, inner)}.`);
}

export function extractExamples(text) {
  const examples = [];
  const paired = text.replace(EXAMPLE_REGEX, (match, inner) => {
    examples.push(inner.trim());
    return '';
  });
  const cleaned = rescueExamples(paired, examples);
  return {
    text: cleaned.replace(/\s*:\s*(?=\.|$)/gu, '').replace(/\s{2,}/gu, ' ').trim(),
    examples,
  };
}

const SYNONYM_REGEX = /=\s*([^.]+)\./gu;

export function extractSynonyms(text) {
  const synonyms = [];
  const cleaned = text.replace(SYNONYM_REGEX, (match, group) => {
    for (const raw of group.split(',')) {
      const word = raw.trim();
      if (word) synonyms.push(word);
    }
    return '';
  });
  return { text: cleaned.replace(/\s{2,}/gu, ' ').trim(), synonyms };
}

const ASTERISK_REGEX = /\*(\p{L}[\p{L}-]*)/gu;

export function extractCrossReferencesAsterisk(text) {
  const crossReferences = [];
  const cleaned = text.replace(ASTERISK_REGEX, (match, word) => {
    crossReferences.push(word.toLowerCase());
    return word;
  });
  return { text: cleaned, crossReferences };
}

const VEASE_REGEX = /\bV\.\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{1,40}?)(?=[.,]|\s[a-záéíóúñ]|$)/gu;

export function extractCrossReferencesVease(text) {
  return [...text.matchAll(VEASE_REGEX)].map((match) => match[1].trim().toLowerCase());
}

const ANTONYM_REDIRECT_REGEX = /^(?:Opuesto|Contrario)\s+(?:a|de)\s+(.+?)\.?$/iu;

export function detectAntonymRedirect(text) {
  const match = ANTONYM_REDIRECT_REGEX.exec(text.trim());
  return match ? match[1].trim().toLowerCase() : null;
}

export function stripEnclosingQuotes(text) {
  return text.replace(/^["'ʻ“”‘’]+|["'ʻ“”‘’]+$/gu, '').trim();
}

const LEADING_SENSE_NUMBER_REGEX = /^(\d{1,2})\s+/u;
const GRAMMATICAL_TYPE_MARKER = '(?:adj|adv|m|f|n|tr|intr|prnl|prep|conj|interj|abs|aux|pl|sing|pron|art)\\.';
const SENSE_BOUNDARY_REGEX = new RegExp(
  `(?<=\\.\\s)(\\d{1,2})\\s+(?=[A-ZÁÉÍÓÚÑ¿¡(«]|${GRAMMATICAL_TYPE_MARKER})`,
  'gu',
);

export function splitNumberedSenses(text) {
  let working = text;
  let currentNumber = 1;

  const leadingMatch = working.match(LEADING_SENSE_NUMBER_REGEX);
  if (leadingMatch) {
    currentNumber = Number(leadingMatch[1]);
    working = working.slice(leadingMatch[0].length);
  }

  const senses = [];
  let lastIndex = 0;
  for (const match of working.matchAll(SENSE_BOUNDARY_REGEX)) {
    senses.push({ number: currentNumber, text: working.slice(lastIndex, match.index).trim() });
    currentNumber = Number(match[1]);
    lastIndex = match.index + match[0].length;
  }
  senses.push({ number: currentNumber, text: working.slice(lastIndex).trim() });

  return senses;
}

export function splitSubsenses(text) {
  const parts = text.split('©').map((part) => part.trim());
  const [main, ...subsenses] = parts;
  return { text: main, subsenses };
}

const CATALOG_BOUNDARY_REGEX = /(?<=[.,]\s)O\s+/gu;

export function splitCatalog(text) {
  const parts = text.split(CATALOG_BOUNDARY_REGEX).map((part) => part.trim());
  const [main, ...catalog] = parts;
  return { text: main, catalog };
}

const EXPRESSION_START_REGEX = /\/\s+/gu;
const ABBREVIATED_PHRASE_PREFIX_REGEX = /^\p{Lu}{1,4}\.\s+/u;

// `¡ABAJO!` or `¿QUÉ TAL?` carries no period: the phrase ends at its own
// closing mark, also across alternatives (`¡VAMOS! o ¡VÁMONOS!`).
// A period inside (`etc.]`, `CON..!`) is fine unless it ends a sentence.
const EXCLAMATION_PHRASE_REGEX = /^(?:[¡¿](?:[^!?.]|\.(?!\s+\p{Lu})){1,80}[!?](?:\s+[oO]\s+(?=[¡¿]))?)+/u;

function findPhraseEnd(segment) {
  const exclamation = segment.match(EXCLAMATION_PHRASE_REGEX);
  if (exclamation && !/\s[oO]\s+$/u.test(exclamation[0])) {
    let bodyStart = exclamation[0].length;
    while (bodyStart < segment.length && /[\s.]/u.test(segment[bodyStart])) bodyStart += 1;
    return { phrase: exclamation[0].trim(), bodyStart };
  }

  const prefixMatch = segment.match(ABBREVIATED_PHRASE_PREFIX_REGEX);
  let depth = 0;

  for (let i = prefixMatch ? prefixMatch[0].length : 0; i < segment.length; i += 1) {
    const char = segment[i];
    if (char === '(' || char === '[') {
      depth += 1;
    } else if (char === ')' || char === ']') {
      depth = Math.max(0, depth - 1);
    } else if (char === '.' && depth === 0) {
      let bodyStart = i + 1;
      while (bodyStart < segment.length && /\s/u.test(segment[bodyStart])) bodyStart += 1;
      return { phrase: segment.slice(0, i).trim(), bodyStart };
    }
  }

  return { phrase: segment.trim(), bodyStart: segment.length };
}

export function splitExpressions(text) {
  const starts = [...text.matchAll(EXPRESSION_START_REGEX)].map((match) => match.index);
  if (starts.length === 0) {
    return { text: text.trim(), expressions: [] };
  }

  const mainText = text.slice(0, starts[0]).trim();
  const expressions = starts.map((start, i) => {
    const segmentEnd = i + 1 < starts.length ? starts[i + 1] : text.length;
    const segment = text.slice(start, segmentEnd).replace(/^\/\s+/u, '');
    const { phrase, bodyStart } = findPhraseEnd(segment);
    return { phrase, text: segment.slice(bodyStart).trim() };
  });

  return { text: mainText, expressions };
}
