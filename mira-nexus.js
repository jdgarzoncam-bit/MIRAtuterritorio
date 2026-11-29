/* MIRA NEXUS — paleta de comandos (Ctrl/⌘+K). Vanilla, sin dependencias.
   No define permisos: solo lista los accesos que YA están visibles y habilitados en la interfaz
   y los activa con .click(), de modo que cada módulo aplica su propia autorización
   (y la base de datos aplica RLS). Un módulo oculto por rol nunca aparece aquí. */
(function () {
  "use strict";
  var SVG = {
    search: '<path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/>',
    go: '<path d="M5 12h14M12 5l7 7-7 7"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SVG[name] + "</svg>";
  }
  var SOURCES = ".activity-sidebar-tile[id], .hero-module-card[id]:not(.admin-login-modal), .mobile-ops-card[id]";
  function visible(el) {
    if (el.closest(".hidden, [hidden]")) return false;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }
  function labelOf(el) {
    var s = el.querySelector("strong, h3");
    var t = (s ? s.textContent : el.getAttribute("aria-label") || el.textContent) || "";
    return t.replace(/\s+/g, " ").trim();
  }
  function collect() {
    var seen = Object.create(null), out = [];
    document.querySelectorAll(SOURCES).forEach(function (el) {
      if (!visible(el)) return;
      var l = labelOf(el);
      if (!l || seen[l.toLowerCase()]) return;
      seen[l.toLowerCase()] = 1;
      out.push({ label: l, el: el });
    });
    return out;
  }
  var norm = function (s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); };

  var overlay, input, list, items = [], active = 0, lastFocus = null;
  function build() {
    overlay = document.createElement("div");
    overlay.className = "nx-cmdk-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="nx-cmdk" role="dialog" aria-modal="true" aria-label="Paleta de comandos">' +
      '<div class="nx-cmdk-head">' + icon("search") +
      '<input class="nx-cmdk-input" type="text" role="combobox" aria-expanded="true" aria-controls="nxCmdkList" aria-autocomplete="list" placeholder="Ir a un módulo…" autocomplete="off" spellcheck="false">' +
      '<span class="nx-cmdk-kbd">Esc</span></div>' +
      '<ul class="nx-cmdk-list" id="nxCmdkList" role="listbox"></ul></div>';
    document.body.appendChild(overlay);
    input = overlay.querySelector("input");
    list = overlay.querySelector("ul");
    input.addEventListener("input", render);
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(); });
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li[data-i]");
      if (li) run(+li.dataset.i);
    });
    overlay.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { e.preventDefault(); run(active); }
      else if (e.key === "Tab") { e.preventDefault(); input.focus(); }
    });
  }
  function render() {
    var q = norm(input.value.trim());
    items = collect().filter(function (c) { return !q || norm(c.label).indexOf(q) !== -1; });
    active = 0;
    list.innerHTML = "";
    if (!items.length) {
      var e = document.createElement("li");
      e.className = "nx-cmdk-empty"; e.setAttribute("role", "presentation");
      e.textContent = "Sin resultados disponibles para tu perfil.";
      list.appendChild(e);
      return;
    }
    items.forEach(function (c, i) {
      var li = document.createElement("li");
      li.className = "nx-cmdk-item"; li.id = "nxCmdk" + i; li.dataset.i = i;
      li.setAttribute("role", "option");
      li.innerHTML = icon("go");
      var s = document.createElement("span"); s.textContent = c.label; li.appendChild(s);
      list.appendChild(li);
    });
    mark();
  }
  function mark() {
    list.querySelectorAll("[role=option]").forEach(function (li, i) {
      li.setAttribute("aria-selected", i === active ? "true" : "false");
      if (i === active) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); }
    });
  }
  function move(d) { if (!items.length) return; active = (active + d + items.length) % items.length; mark(); }
  function open() {
    if (!overlay) build();
    lastFocus = document.activeElement;
    overlay.hidden = false;
    input.value = "";
    render();
    input.focus();
  }
  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function run(i) {
    var c = items[i];
    if (!c) return;
    close();
    c.el.click();
  }
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      overlay && !overlay.hidden ? close() : open();
    }
  });
  window.MiraNexus = { openCommandPalette: open, closeCommandPalette: close };
})();

/* ---- Barra superior NEXUS (solo escritorio, solo Centro de Operaciones) ----
   Migas de pan = módulo desplegado en la navegación existente; búsqueda universal = paleta de comandos;
   estado de conexión = navigator.onLine. No reemplaza la navegación ni la ubicación/volver actuales. */
(function () {
  "use strict";
  var bar, crumb, dot, label;
  function icon(path) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>"; }
  function build() {
    bar = document.createElement("header");
    bar.className = "nx-topbar";
    bar.setAttribute("role", "banner");
    bar.hidden = true;
    bar.innerHTML =
      '<nav class="nx-crumbs" aria-label="Ubicación"><ol><li>Centro de Operaciones</li></ol></nav>' +
      '<button type="button" class="nx-topbtn nx-top-search" aria-label="Buscar módulos (Ctrl K)">' + icon('<path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/>') + '<span>Buscar</span><kbd class="nx-cmdk-kbd">Ctrl K</kbd></button>' +
      '<span class="nx-conn" role="status"><i class="nx-conn-dot"></i><span class="nx-conn-label"></span></span>';
    document.body.appendChild(bar);
    crumb = bar.querySelector("ol");
    dot = bar.querySelector(".nx-conn-dot");
    label = bar.querySelector(".nx-conn-label");
    bar.querySelector(".nx-top-search").addEventListener("click", function () { window.MiraNexus.openCommandPalette(); });
    window.addEventListener("online", conn); window.addEventListener("offline", conn);
    document.addEventListener("toggle", sync, true);
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    conn(); sync();
  }
  function conn() { var on = navigator.onLine; bar.dataset.online = on; label.textContent = on ? "Conectado" : "Sin conexión"; }
  function sync() {
    var inOps = document.body.classList.contains("pmu-neomorphic");
    bar.hidden = !inOps;
    if (!inOps) return;
    var items = ["Centro de Operaciones"];
    var open = document.querySelector("sidebar details.custom-dropdown[open] .summary-title");
    if (open) { var c = open.cloneNode(true); var ic = c.querySelector(".neo-icon"); if (ic) ic.remove(); items.push(c.textContent.replace(/\s+/g, " ").trim()); }
    crumb.innerHTML = "";
    items.forEach(function (txt, i) {
      var li = document.createElement("li");
      li.textContent = txt;
      if (i === items.length - 1) li.setAttribute("aria-current", "page");
      crumb.appendChild(li);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
})();
