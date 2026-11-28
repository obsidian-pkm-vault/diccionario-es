import assert from 'node:assert/strict';
import test from 'node:test';
import { extractExamples, normalizeOcrMarks } from './mm-segmenter.mjs';
import { buildEntry } from './mm-build-entry.mjs';

// Fragments are invented; they only copy the OCR shapes seen in the corpus.

test('a quote glued to a lowercase word is an object marker, not an opening quote', () => {
  const { text, examples } = extractExamples(
    normalizeOcrMarks('Guardar una “cosa que se quiere, sin soltarla: ‘Guarda bien la llave”. Otra frase: “Lo guardó todo”.'),
  );
  assert.deepEqual(examples, ['Guarda bien la llave', 'Lo guardó todo']);
  assert.equal(text, 'Guardar una cosa que se quiere, sin soltarla. Otra frase.');
});

test('a tilde marker before a lowercase word is dropped too', () => {
  assert.equal(normalizeOcrMarks('Separarse de ~alguien cierta cosa.'), 'Separarse de alguien cierta cosa.');
});

test('an asterisk after a colon opening an uppercase sentence is an OCR quote', () => {
  const leaf = buildEntry('1 Irse de cierto *lugar: *Saldremos del pueblo al amanecer”.').senses[0];
  assert.deepEqual(leaf.examples, ['Saldremos del pueblo al amanecer']);
  assert.deepEqual(leaf.crossReferences, ['lugar']);
  assert.equal(leaf.definition, 'Irse de cierto lugar.');
});

test('a word quoted on both sides keeps working as an example', () => {
  assert.equal(normalizeOcrMarks('Con el verbo ‘ser’ o “estar”.'), 'Con el verbo ‘ser’ o “estar”.');
});

test('a lowercase example right after a colon is still an example', () => {
  const { examples } = extractExamples(normalizeOcrMarks('Se usa así: “a la vuelta de la esquina”.'));
  assert.deepEqual(examples, ['a la vuelta de la esquina']);
});

test('the synonym tilde before an uppercase word is left alone', () => {
  assert.equal(normalizeOcrMarks('Irse. ~ Marchar.'), 'Irse. ~ Marchar.');
});
