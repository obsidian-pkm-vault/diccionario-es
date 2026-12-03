#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCompoundFileDirectory, parseFieldNames, readStoredFields } from './lib/lucene-cfs-reader.mjs';
import { makeId } from './extract-mm-txt-to-jsonl.mjs';
import { parseArgs as parseCliArgs, resolvePath, parseInteger } from './lib/cli-args.mjs';
import { classifyPhrases } from './lib/mm-grammar.mjs';

const DEFAULT_INPUT = path.resolve('data/Diccionario_Maria_Moliner_3a_ed/Setup/index/todo/_7kh.cfs');
const DEFAULT_OUTPUT = path.resolve('data/diccionario-maria-moliner-lucene.jsonl');

const AT_SENTINEL_REGEX = /^@\s*/u;

// Maps each Lucene source field (fixed - baked into the index's .fnm schema) to
// the English output field name used throughout the rest of the pipeline.
// catGram is handled separately (see normalizeLuceneRecord) since it needs
// splitting into a clean grammatical category plus a separate gender field.
const PIPE_LIST_FIELDS = {
  etimologia: 'etymology',
  areaUso: 'usageArea',
  nivelUso: 'usageLevel',
  epigrafe: 'subjectArea',
};
const BOOLEAN_FIELDS = { antiguo: 'archaic', desuso: 'obsolete' };
const FREE_TEXT_FIELDS = {
  nombreCientifico: 'scientificName',
  conjugacion: 'conjugation',
  notasUso: 'usageNotes',
  voz: 'headword',
  anagrama: 'anagram',
};

function parseArgs(argv) {
  return parseCliArgs(
    argv,
    { input: DEFAULT_INPUT, output: DEFAULT_OUTPUT, limit: undefined },
    {
      '--input': { key: 'input', parse: resolvePath },
      '--output': { key: 'output', parse: resolvePath },
      '--limit': { key: 'limit', parse: parseInteger },
    },
  );
}

export function parseLemaField(rawLema) {
  const match = /^(.*?)\s+(\d+)\b(.*)$/u.exec(rawLema);
  if (!match) return { lemma: rawLema, homographNumber: null };
  const lemma = `${match[1]}${match[3]}`.trim();
  return { lemma, homographNumber: Number(match[2]) };
}

function stripSentinel(value) {
  return value.replace(AT_SENTINEL_REGEX, '').trim();
}

function parsePipeList(value) {
  const parts = stripSentinel(value)
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(parts)];
}

export function normalizeLuceneRecord(doc) {
  const { lemma, homographNumber } = parseLemaField(doc.lema);
  const record = {
    id: makeId(lemma),
    lemma,
    homographNumber,
    definition: doc.acepcion ? stripSentinel(doc.acepcion) : '',
    source: 'lucene-todo-index',
  };

  for (const [sourceField, outputField] of Object.entries(PIPE_LIST_FIELDS)) {
    record[outputField] = doc[sourceField] ? parsePipeList(doc[sourceField]) : [];
  }

  const { categories, genders } = classifyPhrases(doc.catGram ? parsePipeList(doc.catGram) : []);
  record.partOfSpeech = categories;
  record.gender = genders;

  for (const [sourceField, outputField] of Object.entries(BOOLEAN_FIELDS)) {
    record[outputField] = Boolean(doc[sourceField]);
  }

  for (const [sourceField, outputField] of Object.entries(FREE_TEXT_FIELDS)) {
    record[outputField] = doc[sourceField] ? stripSentinel(doc[sourceField]) : null;
  }

  record.synonyms = doc.sinonimos
    ? [...new Set(stripSentinel(doc.sinonimos).split(/\s+/u).filter(Boolean))]
    : [];

  return record;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const buffer = fs.readFileSync(options.input);
  const { files } = parseCompoundFileDirectory(buffer);
  const fnmFile = files.find((f) => f.name.endsWith('.fnm'));
  const fdtFile = files.find((f) => f.name.endsWith('.fdt'));
  const fdtIndex = files.indexOf(fdtFile);
  const fdtEnd = fdtIndex + 1 < files.length ? files[fdtIndex + 1].offset : buffer.length;

  const { fields } = parseFieldNames(buffer, fnmFile.offset);

  const records = [];
  for (const doc of readStoredFields(buffer, { start: fdtFile.offset, end: fdtEnd, fields })) {
    if (!doc.lema) continue;
    records.push(normalizeLuceneRecord(doc));
    if (options.limit && records.length >= options.limit) break;
  }

  const jsonl = records.map((record) => JSON.stringify(record)).join('\n');
  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, jsonl ? `${jsonl}\n` : '', 'utf8');

  console.log(`Entradas extraidas: ${records.length}`);
  console.log(`Salida: ${options.output}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
