#!/usr/bin/env node
// Extracts inflected forms -> lemma from the formasBuscar Lucene index
// (every .cfs segment in the folder) into a jsonl of { form, lemma } pairs.
// parse-mm-definitions.mjs loads it into the forms table.
//
//   node scripts/extract-mm-forms-to-jsonl.mjs [--input DIR] [--output FILE]

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCompoundDocuments } from './lib/lucene-cfs-reader.mjs';
import { formPairs } from './lib/mm-forms.mjs';
import { parseArgs, resolvePath } from './lib/cli-args.mjs';

const DEFAULT_INPUT = path.resolve('data/Diccionario_Maria_Moliner_3a_ed/Setup/index/formasBuscar');
const DEFAULT_OUTPUT = path.resolve('data/diccionario-maria-moliner-forms.jsonl');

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
  const pairs = formPairs(indexDocuments(options.input));
  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, pairs.map((pair) => JSON.stringify(pair)).join('\n') + (pairs.length ? '\n' : ''), 'utf8');
  console.log(`Formas extraídas: ${pairs.length}`);
  console.log(`Salida: ${options.output}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
