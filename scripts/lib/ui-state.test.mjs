import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// ui-state.js is a classic browser script: load it the way a page would.
const source = fs.readFileSync(new URL('../../ui-state.js', import.meta.url), 'utf8');
const context = {};
vm.runInNewContext(`${source}\nthis.createUiState = createUiState;`, context);

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}

// Values from the vm realm: compare as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

const entry = (id, lemma) => ({ id, lemma, header: `${lemma} 1 tr.` });

test('history keeps the latest visit first, once per entry, at most 30', () => {
  const state = context.createUiState(memoryStorage());
  for (let i = 1; i <= 35; i += 1) state.recordVisit(entry(i, `p${i}`));
  state.recordVisit(entry(10, 'p10'));
  const history = state.history();
  assert.equal(history.length, 30);
  assert.equal(history[0].id, 10);
  assert.equal(history.filter((item) => item.id === 10).length, 1);
  state.clearHistory();
  assert.deepEqual(plain(state.history()), []);
});

test('favorites toggle and stay sorted alphabetically in Spanish', () => {
  const state = context.createUiState(memoryStorage());
  assert.equal(state.toggleFavorite(entry(2, 'ñandú')), true);
  assert.equal(state.toggleFavorite(entry(1, 'nube')), true);
  assert.equal(state.toggleFavorite(entry(3, 'abeja')), true);
  assert.deepEqual(plain(state.favorites().map((f) => f.lemma)), ['abeja', 'nube', 'ñandú']);
  assert.equal(state.isFavorite(1), true);
  assert.equal(state.toggleFavorite(entry(1, 'nube')), false);
  assert.equal(state.isFavorite(1), false);
});

test('blocked or corrupt storage never throws', () => {
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const state = context.createUiState(throwing);
  state.recordVisit(entry(1, 'a'));
  assert.deepEqual(plain(state.history()), []);
  assert.equal(state.toggleFavorite(entry(1, 'a')), true);

  const corrupt = memoryStorage();
  corrupt.setItem('diccionario.history.v1', '{not json');
  corrupt.setItem('diccionario.favorites.v1', '[{"id":"x"},{"id":4,"lemma":"b"}]');
  const recovered = context.createUiState(corrupt);
  assert.deepEqual(plain(recovered.history()), []);
  assert.deepEqual(plain(recovered.favorites().map((f) => f.id)), [4]);

  assert.deepEqual(plain(context.createUiState(null).favorites()), []);
});
