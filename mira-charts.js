/* MIRA NEXUS — gráficos SVG propios (sin librerías). Solo pintan los datos recibidos; si no hay datos,
   muestran un estado vacío en vez de inventar valores. */
(function (root, factory) { var a = factory(); if (typeof module === "object" && module.exports) module.exports = a; else root.MiraCharts = a; })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var esc = function (v) { return String(v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  // data: [{label, value}] → cadena SVG de barras horizontales accesibles.
  function barChart(data, o) {
    o = o || {};
    var rows = (data || []).filter(function (d) { return d && isFinite(d.value) && d.value >= 0; });
    if (!rows.length) return '<p class="nx-chart-empty">Sin datos para mostrar.</p>';
    var w = o.width || 520, rh = 28, pad = 8, lab = o.labelWidth || 150, h = rows.length * (rh + pad) + pad;
    var max = Math.max.apply(null, rows.map(function (d) { return d.value; })) || 1;
    var title = esc(o.title || "Gráfico de barras");
    var bars = rows.map(function (d, i) {
      var y = pad + i * (rh + pad), bw = Math.max(2, (w - lab - 60) * d.value / max);
      return '<text x="0" y="' + (y + rh / 2 + 4) + '" class="nx-chart-label">' + esc(d.label) + '</text><rect x="' + lab + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + rh + '" rx="6" class="nx-chart-bar"/><text x="' + (lab + bw + 8).toFixed(1) + '" y="' + (y + rh / 2 + 4) + '" class="nx-chart-value">' + d.value.toLocaleString("es-CO") + "</text>";
    }).join("");
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" role="img" aria-label="' + title + '"><title>' + title + "</title>" + bars + "</svg>";
  }
  return { barChart: barChart };
});
