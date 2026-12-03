#!/usr/bin/env node
// Adds or refreshes word_classes, usage_levels and subjects in an existing database.
// parse-mm-definitions.mjs already runs this; use it alone after changing the
// rules in word-class.js, without regenerating from the sources.
//
//   node scripts/add-derived-columns.mjs [--db data/diccionario-maria-moliner.sqlite]
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { addDerivedColumns } from './lib/mm-derived-columns.mjs';
import { parseArgs, resolvePath } from './lib/cli-args.mjs';

function main() {
  const options = parseArgs(
    process.argv.slice(2),
    { db: resolvePath('data/diccionario-maria-moliner.sqlite') },
    { '--db': { key: 'db', parse: resolvePath } },
  );
  const db = new DatabaseSync(options.db);
  const { entries, classified, withSubject } = addDerivedColumns(db);
  db.exec('VACUUM');
  db.close();
  const share = entries ? ((classified / entries) * 100).toFixed(1) : '0';
  console.log(`Entradas: ${entries}; con categoría: ${classified} (${share} %); con materia: ${withSubject}`);
  console.log(`SQLite: ${options.db}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
