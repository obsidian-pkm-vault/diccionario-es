// Node access to word-class.js, the browser script that holds the type and
// category rules. Loading it with node:vm keeps one copy of the rules for the
// pipeline, the server and both frontends.
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../word-class.js', import.meta.url), 'utf8');
const context = {};
vm.runInNewContext(
    `${source}\nthis.api = { WORD_CLASSES, USAGE_LEVELS, classifyEntry, normalizeUsageLevels, describeTypes, typeLabel };`,
    context,
);

// Values from the vm realm: hand back plain copies so callers can compare
// them with assert.deepStrictEqual and JSON.stringify them as usual.
const plain = (value) => JSON.parse(JSON.stringify(value));

export const WORD_CLASSES = plain(context.api.WORD_CLASSES);
export const USAGE_LEVELS = plain(context.api.USAGE_LEVELS);
export const classifyEntry = (entry) => plain(context.api.classifyEntry(entry));
export const normalizeUsageLevels = (levels) => plain(context.api.normalizeUsageLevels(levels));
export const describeTypes = (types, classes) => context.api.describeTypes(types, classes);
export const typeLabel = (type) => context.api.typeLabel(type);
