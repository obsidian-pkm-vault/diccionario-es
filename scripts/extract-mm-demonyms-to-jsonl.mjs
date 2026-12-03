#!/usr/bin/env node
// Extracts the XML items of the gentilicios and toponimos Lucene indexes into
// a jsonl of { xml } lines. parse-mm-definitions.mjs turns them into the
// demonyms table (it needs the entries to link each demonym to its lemma).
//
//   node scripts/extract-mm-demonyms-to-jsonl.mjs [--input INDEX_DIR] [--output FILE]

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCompoundDocuments } from './lib/lucene-cfs-reader.mjs';
import { parseArgs, resolvePath } from './lib/cli-args.mjs';

const DEFAULT_INPUT = path.resolve('data/Diccionario_Maria_Moliner_3a_ed/Setup/index');
const DEFAULT_OUTPUT = path.resolve('data/diccionario-maria-moliner-demonyms.jsonl');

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
  const lines = [];
  for (const index of ['gentilicios', 'toponimos']) {
    for (const doc of indexDocuments(path.join(options.input, index))) {
      if (doc.xmlDef) lines.push(JSON.stringify({ xml: doc.xmlDef }));
    }
  }
  fs.mkdirSync(path.dirname(options.output), { recursive: true });
  fs.writeFileSync(options.output, lines.join('\n') + (lines.length ? '\n' : ''), 'utf8');
  console.log(`Fichas de gentilicios y topónimos: ${lines.length}`);
  console.log(`Salida: ${options.output}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
