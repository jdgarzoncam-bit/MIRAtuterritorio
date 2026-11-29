/* MIRA NEXUS — tabla avanzada (vanilla, sin dependencias, gratuita).
   Núcleo puro (ordenar, filtrar, CSV) + renderizador DOM con virtualización de filas.
   Los datos llegan por fetchPage({offset, limit, sort, filters, search}) → {rows, total}; así la
   paginación y el filtrado pueden hacerse en el servidor (RLS de Neon) y nunca se carga todo de una vez.
   Si no se pasa fetchPage, se usa `rows` en memoria con el mismo núcleo.
   No contiene permisos: quien la use decide qué columnas/acciones entrega. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MiraTable = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var norm = function (s) { return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };

  function compare(a, b) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a).localeCompare(String(b), "es", { numeric: true, sensitivity: "base" });
  }
  function sortRows(rows, sort) {
    if (!sort || !sort.key) return rows.slice();
    var dir = sort.dir === "desc" ? -1 : 1;
    return rows.map(function (r, i) { return [r, i]; })
      .sort(function (x, y) { return dir * compare(x[0][sort.key], y[0][sort.key]) || x[1] - y[1]; })
      .map(function (x) { return x[0]; });
  }
  function filterRows(rows, columns, filters, search) {
    var q = norm(search || "").trim();
    var f = Object.keys(filters || {}).filter(function (k) { return filters[k] !== "" && filters[k] != null; });
    return rows.filter(function (r) {
      for (var i = 0; i < f.length; i++) if (norm(r[f[i]]).indexOf(norm(filters[f[i]])) === -1) return false;
      if (!q) return true;
      return columns.some(function (c) { return norm(r[c.key]).indexOf(q) !== -1; });
    });
  }
  // CSV seguro: comillas dobles escapadas y prefijo ' contra inyección de fórmulas en Excel (= + - @).
  function csvCell(v) {
    var s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows, columns) {
    var head = columns.map(function (c) { return csvCell(c.label || c.key); }).join(",");
    var body = rows.map(function (r) { return columns.map(function (c) { return csvCell(c.format ? c.format(r[c.key], r) : r[c.key]); }).join(","); });
    return "﻿" + [head].concat(body).join("\r\n");
  }
  // Ventana visible para virtualizar: índices [start, end) con colchón (overscan).
  function windowRange(scrollTop, viewport, rowH, total, overscan) {
    var o = overscan == null ? 6 : overscan;
    var start = Math.max(0, Math.floor(scrollTop / rowH) - o);
    var end = Math.min(total, Math.ceil((scrollTop + viewport) / rowH) + o);
    return { start: start, end: end };
  }

  var DENSITY = { compact: 32, normal: 44, comfortable: 56 };

  function create(host, opts) {
    var cols = opts.columns.map(function (c) { return Object.assign({ visible: true, width: 160 }, c); });
    var st = { page: 0, pageSize: opts.pageSize || 50, sort: null, filters: {}, search: "", density: "normal", selected: new Set(), rows: [], total: 0, loading: false, error: "" };
    var viewportH = opts.height || 480;
    var searchTimer;
    var rowId = opts.rowId || function (r) { return r.id; };

    host.classList.add("nx-table-host");
    host.innerHTML =
      '<div class="nx-table-bar">' +
      '<input class="nx-input nx-table-search" type="search" placeholder="Buscar…" aria-label="Buscar en la tabla">' +
      '<select class="nx-input nx-table-density" aria-label="Densidad"><option value="compact">Compacta</option><option value="normal" selected>Normal</option><option value="comfortable">Cómoda</option></select>' +
      '<details class="nx-table-cols"><summary class="nx-btn">Columnas</summary><div class="nx-table-colmenu"></div></details>' +
      '<button type="button" class="nx-btn nx-table-csv">Exportar CSV</button></div>' +
      '<div class="nx-table-scroll nx-table" tabindex="0" role="region" aria-label="' + (opts.label || "Tabla de datos") + '"></div>' +
      '<div class="nx-table-foot"><span class="nx-table-status" role="status" aria-live="polite"></span>' +
      '<span class="nx-table-pager"><button type="button" class="nx-btn nx-prev" aria-label="Página anterior">‹</button><span class="nx-pageinfo"></span><button type="button" class="nx-btn nx-next" aria-label="Página siguiente">›</button></span></div>';
    var q = function (s) { return host.querySelector(s); };
    var scroller = q(".nx-table-scroll");
    scroller.style.maxHeight = viewportH + "px";

    function visibleCols() { return cols.filter(function (c) { return c.visible; }); }
    function rowH() { return DENSITY[st.density]; }

    function load() {
      st.loading = true; st.error = ""; paint();
      var req = { offset: st.page * st.pageSize, limit: st.pageSize, sort: st.sort, filters: st.filters, search: st.search };
      var p;
      if (opts.fetchPage) p = Promise.resolve(opts.fetchPage(req));
      else {
        var all = sortRows(filterRows(opts.rows || [], cols, st.filters, st.search), st.sort);
        p = Promise.resolve({ rows: all.slice(req.offset, req.offset + req.limit), total: all.length });
      }
      return p.then(function (res) { st.rows = res.rows || []; st.total = res.total == null ? st.rows.length : res.total; })
        .catch(function (e) { st.rows = []; st.total = 0; st.error = (e && e.message) || "No fue posible cargar los datos."; })
        .then(function () { st.loading = false; scroller.scrollTop = 0; paint(); });
    }

    function paint() {
      var vc = visibleCols(), h = rowH();
      var w = vc.reduce(function (a, c) { return a + c.width; }, 44);
      var head = '<div class="nx-tr nx-th" style="width:' + w + 'px"><span class="nx-td nx-sel" style="width:44px"></span>' + vc.map(function (c) {
        var s = st.sort && st.sort.key === c.key ? (st.sort.dir === "desc" ? "descending" : "ascending") : "none";
        return '<span class="nx-td" style="width:' + c.width + 'px" role="columnheader" aria-sort="' + s + '"><button type="button" class="nx-sortbtn" data-sort="' + c.key + '">' + esc(c.label || c.key) + (s === "ascending" ? " ▲" : s === "descending" ? " ▼" : "") + '</button>' +
          '<input class="nx-colfilter" data-filter="' + c.key + '" aria-label="Filtrar ' + esc(c.label || c.key) + '" value="' + esc(st.filters[c.key] || "") + '"></span>';
      }).join("") + "</div>";
      scroller.innerHTML = '<div class="nx-head">' + head + '</div><div class="nx-body" style="height:' + (st.rows.length * h) + 'px;width:' + w + 'px;position:relative"></div>';
      paintRows();
      var from = st.total ? st.page * st.pageSize + 1 : 0, to = Math.min(st.total, (st.page + 1) * st.pageSize);
      q(".nx-table-status").textContent = st.loading ? "Cargando…" : st.error ? st.error : st.total ? from + "–" + to + " de " + st.total + " · " + st.selected.size + " seleccionadas" : "Sin resultados.";
      var pages = Math.max(1, Math.ceil(st.total / st.pageSize));
      q(".nx-pageinfo").textContent = " " + (st.page + 1) + " / " + pages + " ";
      q(".nx-prev").disabled = st.page <= 0 || st.loading;
      q(".nx-next").disabled = st.page + 1 >= pages || st.loading;
    }
    function paintRows() {
      var body = scroller.querySelector(".nx-body"); if (!body) return;
      var h = rowH(), vc = visibleCols();
      var r = windowRange(scroller.scrollTop, viewportH, h, st.rows.length);
      var out = "";
      for (var i = r.start; i < r.end; i++) {
        var row = st.rows[i], id = rowId(row), sel = st.selected.has(id);
        out += '<div class="nx-tr' + (sel ? " is-selected" : "") + '" data-i="' + i + '" style="position:absolute;top:' + i * h + "px;height:" + h + 'px"><span class="nx-td nx-sel" style="width:44px"><input type="checkbox" data-sel="' + i + '" aria-label="Seleccionar fila"' + (sel ? " checked" : "") + "></span>" +
          vc.map(function (c) { var v = c.format ? c.format(row[c.key], row) : row[c.key]; return '<span class="nx-td nx-num" style="width:' + c.width + 'px" title="' + esc(v) + '">' + esc(v) + "</span>"; }).join("") + "</div>";
      }
      body.innerHTML = out;
    }
    function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

    scroller.addEventListener("scroll", paintRows, { passive: true });
    scroller.addEventListener("click", function (e) {
      var s = e.target.closest("[data-sort]");
      if (s) { var k = s.dataset.sort; st.sort = st.sort && st.sort.key === k ? (st.sort.dir === "asc" ? { key: k, dir: "desc" } : null) : { key: k, dir: "asc" }; st.page = 0; load(); return; }
      var cb = e.target.closest("[data-sel]");
      if (cb) { var id = rowId(st.rows[+cb.dataset.sel]); cb.checked ? st.selected.add(id) : st.selected.delete(id); paintRows(); q(".nx-table-status").textContent = st.selected.size + " seleccionadas"; if (opts.onSelect) opts.onSelect(Array.from(st.selected)); return; }
      var rw = e.target.closest(".nx-body .nx-tr");
      if (rw && opts.onRowOpen) opts.onRowOpen(st.rows[+rw.dataset.i]);
    });
    scroller.addEventListener("input", function (e) {
      var f = e.target.closest("[data-filter]"); if (!f) return;
      st.filters[f.dataset.filter] = f.value; clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { st.page = 0; load().then(function () { var n = scroller.querySelector('[data-filter="' + f.dataset.filter + '"]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 300);
    });
    q(".nx-table-search").addEventListener("input", function (e) { st.search = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(function () { st.page = 0; load(); }, 300); });
    q(".nx-table-density").addEventListener("change", function (e) { st.density = e.target.value; paint(); });
    q(".nx-prev").addEventListener("click", function () { if (st.page > 0) { st.page--; load(); } });
    q(".nx-next").addEventListener("click", function () { st.page++; load(); });
    q(".nx-table-colmenu").innerHTML = cols.map(function (c, i) { return '<label><input type="checkbox" data-col="' + i + '" checked> ' + esc(c.label || c.key) + "</label>"; }).join("");
    q(".nx-table-colmenu").addEventListener("change", function (e) { var i = e.target.dataset.col; if (i != null) { cols[+i].visible = e.target.checked; paint(); } });
    // Exporta TODAS las filas del filtro actual recorriendo páginas (no se carga todo de una vez en pantalla).
    q(".nx-table-csv").addEventListener("click", function () {
      var out = [], off = 0, step = 500, btn = q(".nx-table-csv"); btn.disabled = true;
      (function next() {
        var req = { offset: off, limit: step, sort: st.sort, filters: st.filters, search: st.search };
        var p = opts.fetchPage ? Promise.resolve(opts.fetchPage(req)) : Promise.resolve({ rows: sortRows(filterRows(opts.rows || [], cols, st.filters, st.search), st.sort).slice(off, off + step) });
        p.then(function (res) {
          out = out.concat(res.rows || []); off += step;
          if ((res.rows || []).length === step && off < 100000) return next();
          var blob = new Blob([toCsv(out, visibleCols())], { type: "text/csv;charset=utf-8" });
          var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (opts.filename || "mira-datos") + ".csv"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        }).catch(function (e) { st.error = e.message || "Error al exportar"; paint(); }).then(function () { btn.disabled = false; });
      })();
    });
    load();
    return { reload: load, state: st };
  }

  return { create: create, sortRows: sortRows, filterRows: filterRows, toCsv: toCsv, csvCell: csvCell, windowRange: windowRange };
});
