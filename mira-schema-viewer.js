/* MIRA NEXUS — visor de esquema de solo lectura. Recibe el JSON de mira.admin_schema_overview()
   (solo metadatos) y lo pinta; no ejecuta SQL ni muestra filas de datos. Todo texto se escapa. */
(function (root, factory) { var a = factory(); if (typeof module === "object" && module.exports) module.exports = a; else root.MiraSchemaViewer = a; })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var KIND = { p: "PK", f: "FK", u: "UNIQUE", c: "CHECK", x: "EXCLUDE" };
  // Dependencias: de cada FK se extrae «REFERENCES mira.tabla(...)».
  function dependencies(schema) {
    var out = [];
    (schema.tables || []).forEach(function (t) {
      (t.constraints || []).forEach(function (k) {
        if (k.kind !== "f") return;
        var m = /REFERENCES\s+(?:"?[\w]+"?\.)?"?([\w]+)"?/i.exec(k.definition || "");
        if (m) out.push({ from: t.name, to: m[1], constraint: k.name });
      });
    });
    return out;
  }
  function render(schema, filter) {
    if (!schema || !Array.isArray(schema.tables)) return '<p class="nx-chart-empty">Sin información de esquema.</p>';
    var q = String(filter || "").toLowerCase();
    var deps = dependencies(schema);
    var html = schema.tables.filter(function (t) { return !q || t.name.toLowerCase().indexOf(q) !== -1; }).map(function (t) {
      var pk = {};
      (t.constraints || []).forEach(function (k) { if (k.kind === "p") (/\(([^)]*)\)/.exec(k.definition) || [, ""])[1].split(",").forEach(function (c) { pk[c.trim().replace(/"/g, "")] = 1; }); });
      var uses = deps.filter(function (d) { return d.from === t.name; }).map(function (d) { return d.to; });
      var usedBy = deps.filter(function (d) { return d.to === t.name; }).map(function (d) { return d.from; });
      return '<details class="nx-schema-table"><summary><strong>' + esc(t.name) + "</strong> <small>" + (t.columns || []).length + " columnas · ~" + esc(t.estimated_rows) + " filas · RLS " + (t.rls ? "activo" : "INACTIVO") + "</small></summary>" +
        '<table class="nx-schema-cols"><thead><tr><th>Columna</th><th>Tipo</th><th>Nulo</th><th>Clave</th></tr></thead><tbody>' +
        (t.columns || []).map(function (c) { return "<tr><td>" + esc(c.name) + "</td><td>" + esc(c.type) + "</td><td>" + (c.not_null ? "NO" : "sí") + "</td><td>" + (pk[c.name] ? "PK" : "") + "</td></tr>"; }).join("") + "</tbody></table>" +
        "<h4>Restricciones</h4><ul>" + (t.constraints || []).map(function (k) { return "<li><b>" + esc(KIND[k.kind] || k.kind) + "</b> " + esc(k.name) + " — <code>" + esc(k.definition) + "</code></li>"; }).join("") + "</ul>" +
        "<h4>Índices</h4><ul>" + (t.indexes || []).map(function (i) { return "<li><code>" + esc(i.definition) + "</code></li>"; }).join("") + "</ul>" +
        "<p><b>Depende de:</b> " + (uses.length ? esc(uses.join(", ")) : "—") + " · <b>Referenciada por:</b> " + (usedBy.length ? esc(usedBy.join(", ")) : "—") + "</p></details>";
    }).join("");
    var fns = '<details class="nx-schema-table"><summary><strong>Funciones</strong> <small>' + (schema.functions || []).length + "</small></summary><ul>" +
      (schema.functions || []).map(function (f) { return "<li>" + esc(f.name) + "(" + esc(f.args) + ")" + (f.security_definer ? " <b>SECURITY DEFINER</b>" : "") + "</li>"; }).join("") + "</ul></details>";
    return html + fns;
  }
  return { render: render, dependencies: dependencies };
});
