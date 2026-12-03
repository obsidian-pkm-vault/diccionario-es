# Diccionario de María Moliner

App local para consultar el *Diccionario de uso del español* de María Moliner. Uso personal, no venta — ver [info/sources.md](info/sources.md) para las fuentes originales.

## Requisitos

- Node.js 22.5+ (usa `node:sqlite`, nativo desde esa versión — el pipeline de datos y el servidor local no tienen dependencias npm)

## Uso local

```sh
node server.mjs
```

Abre `http://localhost:3000`. El servidor sirve la app y consulta `data/diccionario-maria-moliner.sqlite` bajo demanda (la base tiene ~90k entradas; no se carga entera en el navegador).

## Versión estática (GitHub Pages)

`server.mjs` necesita Node corriendo del lado del servidor — GitHub Pages solo sirve archivos estáticos, así que hay una segunda variante del frontend que corre la base de datos entera en el navegador vía [sql.js](https://github.com/sql-js/sql.js) (SQLite compilado a WASM). Es la única dependencia npm del proyecto, y es solo del lado del navegador (el pipeline de datos sigue sin dependencias).

```sh
npm install
node scripts/export-static-site.mjs
```

Genera `dist/` con: el HTML/JS de la variante estática (`index.pages.html` → `index.html`, `main.pages.js` → `main.js`), sql.js vendorizado, y `data/diccionario-maria-moliner.sqlite` comprimido con gzip (~45 MB → ~17 MB, se descarga una sola vez y el navegador lo cachea). `.github/workflows/deploy-pages.yml` corre este mismo script en cada push a `main` y publica `dist/` en GitHub Pages — requiere activar Pages una vez en Settings → Pages → Source: GitHub Actions.

**Nota de exposición:** a diferencia de la versión local, la variante estática publica el contenido completo del diccionario (comprimido) a cualquier visitante público del sitio. La fuente original tiene copyright — confirmar que eso es aceptable antes de activar el deploy en un repo público.

## Uso

Con la búsqueda vacía se ven **Favoritos** y **Recientes** (últimas 30 entradas), guardados en `localStorage` de cada navegador. Cada entrada abierta queda en la URL (`#e=ID`), así que Atrás y los enlaces funcionan.

La búsqueda también entiende formas conjugadas y plurales: "hice" lleva a *hacer*, "abandonó" a *abandonar*, "ojos" a *ojo* (53.000 formas del índice `formasBuscar`). El resultado lo indica con «de "hice"». Si un lema tiene varias entradas (homógrafos), la forma las muestra todas.

Con dos o más palabras busca también en las 22.000 expresiones del índice `exprePlu2`: "tomar el pelo" lleva a *pelo*, "echar de menos" a *echar*. El índice no trae la definición de la expresión, así que se abre la entrada de su lema.

Si no encuentra nada tal como está escrito, propone palabras que suenan igual (**¿Quisiste decir…?**): "bentana" → *ventana*, "ogar" → *hogar*, "ise" → *hacer* (de «hice»). Usa una clave fonética (b/v, c/s/z, h muda, ll/y…) que reproduce la del índice `sugerencias` original en el 99,9 % de los lemas.

Filtros: **Categoría** (sustantivo, adjetivo, verbo, adverbio, pronombre, determinante, preposición, conjunción, interjección, afijo, locución), **Nivel de uso** (informal, culto, vulgar…) y **Materia** (medicina, marina, botánica, derecho… 70 en total; 15.481 entradas la tienen). Funcionan solos o junto con la búsqueda, y se guardan en la URL (`?categoria=verbo&nivel=informal&materia=medicina`). Las abreviaturas del diccionario (`tr.`, `prnl.`, `adj.`, `m.`…) se agrupan en esas categorías y la cabecera de la entrada las muestra en palabras ("verbo · transitivo, pronominal"). Las entradas sin marca de tipo se clasifican por la forma del lema (un guion al principio o al final: afijo) o por cómo empieza su definición ("Participio adjetivo de…": adjetivo; "Elemento prefijo…": afijo; "Expresión latina…": locución). El 99 % de las entradas tiene categoría; las ~800 restantes son sobre todo nombres propios, locuciones sin marca y restos de OCR.

Las abreviaturas del diccionario ("prnl.", "inf.", "Hispam.", "(Arg., Ur.)"…) muestran su significado al pasar el ratón, en la lista de resultados, bajo el título de la entrada y en las definiciones. La lista sale de la tabla "Abreviaturas y símbolos" del libro, con los errores de OCR corregidos (`ABBREVIATIONS` en `word-class.js`). En el texto de las definiciones se omiten las de una o dos letras ("m.", "V.") salvo entre paréntesis, para no confundirlas con medidas o iniciales. En móvil no hay ratón, así que el significado no se ve.

**Termina en:** con `*` delante busca por terminación, de la palabra más corta a la más larga: `*ción`, `*ería`. Sirve para rimas y sufijos, y se combina con los filtros.

**Gentilicios:** el nombre de un lugar lista sus gentilicios ("Ávila" → *abulense*, "Cádiz" → *gaditano*), con o sin tilde, y la entrada de un gentilicio dice de dónde es ("Gentilicio de: Madrid"). Salen de los índices `gentilicios` y `toponimos` (9.087 pares). Los gentilicios que no son entrada del diccionario aparecen igual, como información que no abre nada.

Sinónimos y "Véase también" son enlaces: abren la entrada si existe o buscan la palabra. **No hay antónimos:** ni el `.txt` OCR ni el índice Lucene los marcan, y el intento heurístico acertaba 0 de 8, así que la tabla `antonyms` queda vacía a propósito.

Teclado: `/` busca · `↑`/`↓` eligen · `Enter` abre · `Esc` vuelve (entrada → resultados → búsqueda vacía) · `f` marca o quita favorito.

## Estructura

```
index.html, main.js                         — frontend local: backend que llama a server.mjs (/api/*)
app.js, ui-state.js, render.js, style.css    — interfaz común: búsqueda, filtros, favoritos, historial y teclado
word-class.js                                — categorías, niveles, materias, filtros y el plan de búsqueda (lo usan la interfaz, los dos lectores y scripts/)
index.pages.html, main.pages.js,
browser-sqlite-reader.js                     — frontend estático (GitHub Pages + sql.js), comparte render.js
server.mjs                                   — servidor local: estáticos + /api/search, /api/entry/:id
scripts/export-static-site.mjs               — genera dist/ para GitHub Pages
scripts/lib/                                 — lógica de parseo/lectura, reutilizable
scripts/*.mjs                                — CLI para regenerar los datos
data/                                         — solo diccionario-maria-moliner.sqlite se commitea; el resto son fuentes con copyright (gitignored) o subproductos regenerables
AgenticHub/workspace-panel/working/ROADMAP.md       — trabajo abierto; el plan largo queda en el historial de git
```

## Regenerar los datos

Solo `data/diccionario-maria-moliner.sqlite` está en el repo — es lo único que la app lee en tiempo real. Los jsonl intermedios (`data/diccionario-maria-moliner*.jsonl`) son subproductos del pipeline, no se commitean.

**`data/book/` y `data/Diccionario_Maria_Moliner_3a_ed/` (el `.txt` OCR y el índice Lucene) tampoco están en el repo** (`.gitignore`, son las fuentes con derechos de autor) — sin esos archivos localmente no se puede regenerar nada. Si los tienes:

```sh
# 1. Extrae del .txt OCR (data/book/diccionario-maria-moliner.txt) — acepciones, subacepciones, catálogo, expresiones
node scripts/extract-mm-txt-to-jsonl.mjs

# 2. Extrae del índice Lucene (data/Diccionario_Maria_Moliner_3a_ed/Setup/index/todo/) — etymology, usageArea, usageLevel, scientificName, conjugation, etc.
node scripts/extract-mm-lucene-to-jsonl.mjs

# 3. Extrae las formas flexionadas (Setup/index/formasBuscar/) — "hice" -> hacer — y las expresiones (Setup/index/exprePlu2/) — "el quinto infierno" -> infierno
node scripts/extract-mm-forms-to-jsonl.mjs
node scripts/extract-mm-phrases-to-jsonl.mjs
node scripts/extract-mm-demonyms-to-jsonl.mjs   # gentilicios y topónimos

# 4. Combina las fuentes (enriquece las entradas del .txt, rellena con las que solo están en Lucene), añade formas y expresiones y escribe el SQLite final
node scripts/parse-mm-definitions.mjs
```

El paso 4 ya rellena las columnas `word_classes`, `usage_levels` y `subjects` que usan los filtros, `sound_key` para las sugerencias, `reversed_head` para buscar por terminación, los índices que usa la página de cada entrada, y las tablas `forms`, `phrases` y `demonyms` si existen los jsonl del paso 3. Para recalcularlas sobre un SQLite ya existente (por ejemplo tras cambiar `word-class.js`), sin las fuentes:

```sh
node scripts/add-derived-columns.mjs
```

Cada script acepta `--input`/`--output*` para rutas alternativas y `--limit N` para pruebas rápidas. El detalle de qué extrae cada fuente queda en el historial de git y en el ROADMAP central de AgenticHub.
