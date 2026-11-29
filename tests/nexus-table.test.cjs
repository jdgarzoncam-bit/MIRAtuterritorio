const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../mira-table.js");
const C = require("../mira-charts.js");
const cols = [{ key: "n", label: "Nombre" }, { key: "c", label: "Cédula" }];

test("ordena con acentos y números naturales, estable y sin mutar", () => {
  const rows = [{ n: "Óscar", c: 10 }, { n: "ana", c: 2 }, { n: "Zoe", c: null }];
  const out = T.sortRows(rows, { key: "n", dir: "asc" });
  assert.deepEqual(out.map((r) => r.n), ["ana", "Óscar", "Zoe"]);
  assert.equal(rows[0].n, "Óscar");
  assert.deepEqual(T.sortRows(rows, { key: "c", dir: "asc" }).map((r) => r.c), [2, 10, null]);
});
test("filtra por columna y búsqueda global sin distinguir tildes", () => {
  const rows = [{ n: "José Pérez", c: "123" }, { n: "Ana", c: "999" }];
  assert.equal(T.filterRows(rows, cols, {}, "jose").length, 1);
  assert.equal(T.filterRows(rows, cols, { c: "99" }, "").length, 1);
  assert.equal(T.filterRows(rows, cols, { n: "ana", c: "123" }, "").length, 0);
});
test("CSV escapa comillas y neutraliza inyección de fórmulas", () => {
  const csv = T.toCsv([{ n: '=HYPERLINK("x")', c: 'a,"b"' }], cols);
  assert.match(csv, /^﻿Nombre,Cédula\r\n/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)","a,""b"""/);
});
test("la ventana virtual solo cubre las filas visibles", () => {
  const r = T.windowRange(0, 480, 44, 100000, 6);
  assert.deepEqual(r, { start: 0, end: 17 });
  assert.equal(T.windowRange(44 * 5000, 480, 44, 100000, 6).start, 4994);
});
test("el gráfico no inventa datos y escapa etiquetas", () => {
  assert.match(C.barChart([]), /Sin datos/);
  const svg = C.barChart([{ label: "<img onerror=x>", value: 5 }]);
  assert.doesNotMatch(svg, /<img/);
  assert.match(svg, /&lt;img/);
});

const V = require("../mira-schema-viewer.js");
test("el visor de esquema escapa texto, detecta PK y dependencias FK", () => {
  const schema = { tables: [
    { name: "personas", rls: true, estimated_rows: 616, columns: [{ name: "id", type: "uuid", not_null: true }, { name: "<b>x", type: "text", not_null: false }], constraints: [{ name: "personas_pkey", kind: "p", definition: "PRIMARY KEY (id)" }], indexes: [] },
    { name: "asistencias", rls: false, estimated_rows: 99, columns: [], constraints: [{ name: "fk", kind: "f", definition: "FOREIGN KEY (persona_id) REFERENCES mira.personas(id)" }], indexes: [] }],
    functions: [{ name: "f", args: "x uuid", security_definer: true }] };
  assert.deepEqual(V.dependencies(schema), [{ from: "asistencias", to: "personas", constraint: "fk" }]);
  const html = V.render(schema);
  assert.doesNotMatch(html, /<b>x/);
  assert.match(html, /RLS INACTIVO/);
  assert.match(html, /<td>PK<\/td>/);
  assert.match(V.render(null), /Sin información/);
});
