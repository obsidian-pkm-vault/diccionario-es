#!/usr/bin/env node
// Extracts set phrases -> lemma from the exprePlu2 Lucene index (every .cfs
// segment in the folder) into a jsonl of { phrase, search, lemma } rows.
// parse-mm-definitions.mjs loads it into the phrases table.
//
//   node scripts/extract-mm-phrases-to-jsonl.mjs [--input DIR] [--output FILE]

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCompoundDocuments } from './lib/lucene-cfs-reader.mjs';
import { phraseRows } from './lib/mm-phrases.mjs';
import { parseArgs, resolvePath } from './lib/cli-args.mjs';

const DEFAULT_INPUT = path.resolve('data/Diccionario_Maria_Moliner_3a_ed/Setup/index/exprePlu2');
const DEFAULT_OUTPUT = path.resolve('data/diccionario-maria-moliner-phrases.jsonl');

function* indexDocuments(dir) {
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.cfs')).sort()) {
    yield* readCompoundDocuments(fs.readFileSync(path.join(dir, name)));
  }
}

function main() {
  const options = parseArgs(
    process.argv.slice(2),
    { input: DEFAULT_INPUT, output: DEFAULT_OUTPUT },
    {
      '--input': { key: 'input', parse: resolvePath },
      '--output': { key: 'output', parse: resolvePath },
    },
  );
  const rows = phraseRows(indexDocuments(options.input));
  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  console.log(`Expresiones extraídas: ${rows.length}`);
  console.log(`Salida: ${options.output}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
