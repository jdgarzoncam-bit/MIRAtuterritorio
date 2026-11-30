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

/* ---- Barra superior NEXUS: menú de módulos + migas + búsqueda + conexión (solo escritorio) ----
   El menú superior NO duplica lógica: cada botón activa el <summary> del menú lateral existente, de modo
   que filtros, permisos y paneles de cada módulo siguen siendo los de siempre. El rail lateral queda
   oculto visualmente (no eliminado) para conservar la ubicación/volver y los paneles flotantes. */
(function () {
  "use strict";
  var bar, nav, crumb, label, adminBtn, built = false;
  var MOBILE = window.matchMedia("(max-width: 900px)");
  function svg(path) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>"; }
  function visible(el) { return !!(el && !el.closest(".hidden, [hidden]") && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function textOf(summary) {
    var c = summary.cloneNode(true); var ic = c.querySelector(".neo-icon"); if (ic) ic.remove();
    var a = c.querySelector(".arrow-icon"); if (a) a.remove();
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function shortName(s) { return s.replace(/\s*·.*$/, "").replace(/ y auditoría.*$/i, ""); }
  function build() {
    if (built) return; built = true;
    bar = document.createElement("header");
    bar.className = "nx-topbar"; bar.setAttribute("role", "banner"); bar.hidden = true;
    bar.innerHTML =
      '<button type="button" class="nx-home" aria-label="Volver al inicio del mapa" title="Inicio del mapa">' + svg('<path d="M3 10.7 12 3l9 7.7V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>') + "</button>" +
      '<div class="nx-brand"><strong>Territorio Faca</strong><nav class="nx-crumbs" aria-label="Ubicación"><ol><li>Centro de Operaciones</li></ol></nav></div>' +
      '<nav class="nx-modnav" aria-label="Módulos"></nav>' +
      '<button type="button" class="nx-topbtn nx-top-search" aria-label="Buscar módulos (Ctrl K)">' + svg('<path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/>') + '<span>Buscar</span><kbd class="nx-cmdk-kbd">Ctrl K</kbd></button>' +
      '<span class="nx-conn" role="status"><i class="nx-conn-dot"></i><span class="nx-conn-label"></span></span>';
    document.body.appendChild(bar);
    nav = bar.querySelector(".nx-modnav"); crumb = bar.querySelector("ol"); label = bar.querySelector(".nx-conn-label");
    bar.querySelector(".nx-top-search").addEventListener("click", function () { window.MiraNexus.openCommandPalette(); });
    bar.querySelector(".nx-home").addEventListener("click", function () { var h = document.getElementById("platformHomeBtn"); if (h) h.click(); });
    nav.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-i]"); if (!b) return;
      var src = sources()[+b.dataset.i]; if (src) src.click();
    });
    window.addEventListener("online", conn); window.addEventListener("offline", conn);
    document.addEventListener("toggle", sync, true);
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    var sb = document.querySelector("#mainSidebar .sidebar-content");
    if (sb) new MutationObserver(sync).observe(sb, { attributes: true, subtree: true, attributeFilter: ["class", "hidden", "aria-hidden", "open", "style"] });
    MOBILE.addEventListener ? MOBILE.addEventListener("change", sync) : null;
    conn(); sync();
  }
  function sources() {
    var out = [];
    document.querySelectorAll("#mainSidebar .sidebar-content > details.custom-dropdown > summary").forEach(function (s) { out.push(s); });
    var a = document.getElementById("openAdminPermissionsBtn"); if (a) out.push(a);
    return out;
  }
  function conn() { var on = navigator.onLine; bar.dataset.online = on; label.textContent = on ? "Conectado" : "Sin conexión"; }
  function ensureRail() {
    // El menú superior reemplaza visualmente al lateral: se deja el rail contraído (paneles flotantes intactos).
    var g = document.getElementById("mainSidebar");
    if (g && !g.classList.contains("collapsed")) { var t = document.getElementById("sidebarToggleBtn"); if (t) t.click(); }
  }
  function sync() {
    if (!bar) return;
    var inOps = document.body.classList.contains("pmu-neomorphic") && !MOBILE.matches;
    bar.hidden = !inOps;
    document.body.classList.toggle("nx-topnav-on", inOps);
    if (!inOps) return;
    ensureRail();
    var html = "", activeLabel = null;
    sources().forEach(function (el, i) {
      var isSettingsBtn = el.id === "openAdminPermissionsBtn";
      if (isSettingsBtn ? el.classList.contains("hidden") : !visible(el.closest("details") || el) && !el.closest("details")) return;
      var d = el.closest && el.closest("details");
      if (d && d.hidden) return;
      var icon, name, open = false;
      if (isSettingsBtn) { icon = svg('<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'); name = "Permisos"; }
      else { var ic = el.querySelector(".neo-icon"); icon = ic ? ic.innerHTML : ""; name = shortName(textOf(el)); open = d && d.open; if (open) activeLabel = textOf(el); }
      html += '<button type="button" class="nx-chip' + (open ? " is-active" : "") + '" data-i="' + i + '" title="' + name.replace(/"/g, "&quot;") + '"' + (open ? ' aria-current="page"' : "") + ">" + icon + "<span>" + name.replace(/</g, "&lt;") + "</span></button>";
    });
    if (nav.dataset.sig !== html) { nav.innerHTML = html; nav.dataset.sig = html; }
    crumb.innerHTML = "";
    ["Centro de Operaciones"].concat(activeLabel ? [activeLabel] : []).forEach(function (txt, i, arr) {
      var li = document.createElement("li"); li.textContent = txt;
      if (i === arr.length - 1) li.setAttribute("aria-current", "page");
      crumb.appendChild(li);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
})();

/* ---- Foco luminoso que sigue al cursor en las tarjetas (solo punteros finos, sin coste en táctiles) ---- */
(function () {
  "use strict";
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  var raf = 0, last = null;
  document.addEventListener("pointermove", function (e) {
    var card = e.target.closest && e.target.closest(".hero-module-card, .activity-folder, .nx-glow");
    if (!card) return;
    last = { card: card, x: e.clientX, y: e.clientY };
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var r = last.card.getBoundingClientRect();
      last.card.style.setProperty("--mx", (last.x - r.left) + "px");
      last.card.style.setProperty("--my", (last.y - r.top) + "px");
    });
  }, { passive: true });
})();
