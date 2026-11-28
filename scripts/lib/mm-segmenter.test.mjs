import assert from 'node:assert/strict';
import test from 'node:test';
import { extractExamples, normalizeOcrMarks, splitExpressions } from './mm-segmenter.mjs';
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

const leafOf = (text) => buildEntry(`1 ${text}`).senses[0];

test('an asterisk before ¡, ¿ or a space after a colon opens an example', () => {
  assert.deepEqual(leafOf('Se dice al irse: *¡Vete de aquí!”.').examples, ['¡Vete de aquí!']);
  assert.deepEqual(leafOf('Expresión aditiva: * Además de eso, lo otro”.').examples, ['Además de eso, lo otro']);
});

test('a closing quote read as ? or ° ends the example', () => {
  const leaf = leafOf('Se usa para la edad: “Tiene veinte abriles?.');
  assert.deepEqual(leaf.examples, ['Tiene veinte abriles']);
  assert.equal(leaf.definition, 'Se usa para la edad.');
  assert.deepEqual(leafOf('Decir algo molesto: “Soltar una pulla °.').examples, ['Soltar una pulla']);
});

test('a real question keeps its question mark', () => {
  assert.deepEqual(leafOf('Pregunta: “¿Vienes?”.').examples, ['¿Vienes?']);
});

test('a closing quote with no opener takes the text after the colon', () => {
  const leaf = leafOf('Poner a alguien en un sitio: Me han puesto en un cuarto pequeño”.');
  assert.deepEqual(leaf.examples, ['Me han puesto en un cuarto pequeño']);
  assert.equal(leaf.definition, 'Poner a alguien en un sitio.');
});

test('an example cut off by the OCR is still an example, not definition', () => {
  const leaf = leafOf('Dejar entrar a alguien: “No le dejaron entrar en el sa-');
  assert.deepEqual(leaf.examples, ['No le dejaron entrar en el sa-']);
  assert.equal(leaf.definition, 'Dejar entrar a alguien.');
});

test('prose after an example already taken is not a second example', () => {
  const leaf = leafOf('Se dice así: “Hace frío”. Se usa también en frases como cae la noche”.');
  assert.deepEqual(leaf.examples, ['Hace frío']);
});

test('an exclamation phrase ends at its closing mark, not at the next period', () => {
  const { expressions } = splitExpressions('Cosa. / ¡ARRIBA! Voz para animar a alguien. / OTRA COSA. Lo que sea.');
  assert.deepEqual(expressions.map((e) => [e.phrase, e.text]), [
    ['¡ARRIBA!', 'Voz para animar a alguien.'],
    ['OTRA COSA', 'Lo que sea.'],
  ]);
});

test('alternative exclamations and questions stay in one phrase', () => {
  const { expressions } = splitExpressions('Cosa. / ¡VAMOS! o ¡VÁMONOS! Exclamación para irse. / ¿QUÉ TAL? Saludo.');
  assert.deepEqual(expressions.map((e) => [e.phrase, e.text]), [
    ['¡VAMOS! o ¡VÁMONOS!', 'Exclamación para irse.'],
    ['¿QUÉ TAL?', 'Saludo.'],
  ]);
});

test('periods inside an exclamation phrase do not end it', () => {
  const { expressions } = splitExpressions('Cosa. / ¡CUIDADO CON..! Aviso. / ¿QUÉ TE [LE, etc.] PASA? Pregunta.');
  assert.deepEqual(expressions.map((e) => e.phrase), ['¡CUIDADO CON..!', '¿QUÉ TE [LE, etc.] PASA?']);
});

test('an unclosed example stops before a trailing synonym', () => {
  const leaf = leafOf('Dirigir hacia arriba la vista: “Alzando los ojos al cielo... = Levantar.');
  assert.deepEqual(leaf.examples, ['Alzando los ojos al cielo']);
  assert.deepEqual(leaf.synonyms, ['Levantar']);
  assert.equal(leaf.definition, 'Dirigir hacia arriba la vista.');
});
