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
      '<button type="button" class="nx-home" aria-label="Inicio: ver el mapa" title="Inicio: ver el mapa">' + svg('<path d="M3 10.7 12 3l9 7.7V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>') + "</button>" +
      '<div class="nx-brand"><strong>Territorio Faca</strong><nav class="nx-crumbs" aria-label="Ubicación"><ol><li>Centro de Operaciones</li></ol></nav></div>' +
      '<nav class="nx-modnav" aria-label="Módulos"></nav>' +
      '<button type="button" class="nx-topbtn nx-top-search" aria-label="Buscar módulos (Ctrl K)">' + svg('<path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/>') + '<span>Buscar</span><kbd class="nx-cmdk-kbd">Ctrl K</kbd></button>' +
      '<span class="nx-conn" role="status"><i class="nx-conn-dot"></i><span class="nx-conn-label"></span></span>' +
      '<div class="nx-bellwrap"><button type="button" class="nx-roundbtn nx-bell" aria-label="Notificaciones" aria-haspopup="true" aria-expanded="false">' + svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>') + '<i class="nx-bell-dot" hidden></i></button><div class="nx-pop nx-notif" role="dialog" aria-label="Notificaciones" hidden></div></div>' +
      '<div class="nx-profwrap"><button type="button" class="nx-profile" aria-haspopup="true" aria-expanded="false"><span class="nx-avatar" aria-hidden="true">·</span><span class="nx-prof-txt"><strong class="nx-prof-name">Mi cuenta</strong><small class="nx-prof-role"></small></span></button><div class="nx-pop nx-profmenu" role="menu" hidden><div class="nx-profmenu-id"><strong class="nx-pm-name"></strong><small class="nx-pm-mail"></small></div><button type="button" role="menuitem" class="nx-pm-logout">' + svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>') + 'Cerrar sesión</button></div></div>';
    document.body.appendChild(bar);
    nav = bar.querySelector(".nx-modnav"); crumb = bar.querySelector("ol"); label = bar.querySelector(".nx-conn-label");
    bar.querySelector(".nx-top-search").addEventListener("click", function () { window.MiraNexus.openCommandPalette(); });
    bar.querySelector(".nx-home").addEventListener("click", function () {
      /* Inicio: cierra el módulo abierto y deja ver el mapa. NO cierra sesión (eso vive en el menú del perfil). */
      document.querySelectorAll("#mainSidebar .sidebar-content > details.custom-dropdown[open] > summary").forEach(function (s) { s.click(); });
    });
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

/* ---- Estilo "Halora": perfil + notificaciones (arriba a la derecha) y panel Resumen sobre el mapa ----
   Todo dato mostrado viene de Neon (MIRA_DATA) o del propio navegador; nada inventado. La autorización
   sigue en PostgreSQL/RLS: si la consulta falla o viene vacía, el panel lo dice. */
(function () {
  "use strict";
  var bar, notes = [], unread = 0;
  var ROLES = { admin: "Administrador", operator: "Operador", viewer: "Consulta" };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* --- Perfil --- */
  function fillProfile() {
    var u = window.MIRA_CURRENT_USER; if (!bar || !u) return;
    var name = u.displayName || u.email || "Mi cuenta";
    var ini = name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join("") || "·";
    $(".nx-avatar", bar).textContent = ini;
    $(".nx-prof-name", bar).textContent = name;
    $(".nx-prof-role", bar).textContent = ROLES[u.role] || "";
    $(".nx-pm-name", bar).textContent = name;
    $(".nx-pm-mail", bar).textContent = u.email || "";
  }
  /* --- Notificaciones --- */
  function renderNotes() {
    var box = $(".nx-notif", bar), dot = $(".nx-bell-dot", bar);
    dot.hidden = unread === 0;
    box.innerHTML = '<div class="nx-pop-h"><strong>Notificaciones</strong>' + (notes.length ? '<button type="button" class="nx-pop-link" data-clear>Limpiar</button>' : "") + "</div>" +
      (notes.length ? notes.map(function (n) { return '<div class="nx-note"><span class="nx-note-ic nx-note-' + n.kind + '"></span><div><strong>' + esc(n.title) + "</strong><small>" + esc(n.text) + '</small></div><time>' + esc(n.time) + "</time></div>"; }).join("") : '<p class="nx-pop-empty">Sin notificaciones nuevas.</p>');
  }
  function notify(title, text, kind) {
    notes.unshift({ title: title, text: text || "", kind: kind || "info", time: new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) });
    notes = notes.slice(0, 20); unread++; if (bar) renderNotes();
  }
  function togglePop(btn, pop, open) {
    var willOpen = open === undefined ? pop.hidden : open;
    document.querySelectorAll(".nx-pop").forEach(function (p) { p.hidden = true; });
    document.querySelectorAll(".nx-bell,.nx-profile").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
    pop.hidden = !willOpen; btn.setAttribute("aria-expanded", String(willOpen));
  }
  function wire() {
    bar = $(".nx-topbar"); if (!bar || bar.dataset.halora) return; bar.dataset.halora = "1";
    var bell = $(".nx-bell", bar), notif = $(".nx-notif", bar), prof = $(".nx-profile", bar), menu = $(".nx-profmenu", bar);
    renderNotes();
    bell.addEventListener("click", function () { togglePop(bell, notif); if (!notif.hidden) { unread = 0; renderNotes(); } });
    prof.addEventListener("click", function () { fillProfile(); togglePop(prof, menu); });
    notif.addEventListener("click", function (e) { if (e.target.closest("[data-clear]")) { notes = []; unread = 0; renderNotes(); } });
    $(".nx-pm-logout", bar).addEventListener("click", function () { var h = document.getElementById("platformHomeBtn"); if (h) h.click(); });
    document.addEventListener("click", function (e) { if (!e.target.closest(".nx-bellwrap,.nx-profwrap")) togglePop(bell, notif, false), togglePop(prof, menu, false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { togglePop(bell, notif, false); togglePop(prof, menu, false); } });
    window.addEventListener("offline", function () { notify("Sin conexión", "Los cambios no se guardarán hasta reconectar.", "warn"); });
    window.addEventListener("online", function () { notify("Conexión restablecida", "Ya puedes guardar de nuevo.", "ok"); });
    var tries = 0, t = setInterval(function () { fillProfile(); if (window.MIRA_CURRENT_USER || ++tries > 40) clearInterval(t); }, 500);
  }

  /* --- Panel Resumen electoral (sobre el mapa): datos de la base electoral Concejo Facatativá 2019/2023 --- */
  var panel, year = "2023";
  var fmt = function (n) { return Number(n || 0).toLocaleString("es-CO"); };
  function countUp(el, to) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt(to); return; }
    var t0 = performance.now(), d = 900;
    (function step(t) { var k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(to * e)); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  function gauge(pct, text, sub) {
    var r = 70, c = Math.PI * r, shown = Math.max(0, Math.min(100, pct)), off = c * (1 - shown / 100), ticks = "";
    for (var i = 0; i <= 24; i++) { var a = Math.PI * (1 - i / 24), x1 = 90 + Math.cos(a) * 82, y1 = 90 - Math.sin(a) * 82, x2 = 90 + Math.cos(a) * 88, y2 = 90 - Math.sin(a) * 88; ticks += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>'; }
    return '<svg viewBox="0 0 180 100" class="nx-gauge" role="img" aria-label="' + esc(text + " " + sub) + '"><g class="nx-g-ticks">' + ticks + '</g><path d="M20 90A70 70 0 0 1 160 90" class="nx-g-track"/><path d="M20 90A70 70 0 0 1 160 90" class="nx-g-val" style="stroke-dasharray:' + c.toFixed(1) + ";stroke-dashoffset:" + off.toFixed(1) + ';--len:' + c.toFixed(1) + '"/></svg><div class="nx-g-num"><strong>' + esc(text) + "</strong><small>" + esc(sub) + "</small></div>";
  }
  function bars(rows) {
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; })) || 1;
    return '<div class="nx-bars" style="grid-template-columns:repeat(' + rows.length + ',1fr)" role="img" aria-label="Votos por zona">' + rows.map(function (r, i) {
      return '<div class="nx-bar" style="--h:' + Math.max(r.n ? 8 : 3, Math.round(r.n / max * 100)) + "%;--i:" + i + '" title="' + esc(r.label + ": " + fmt(r.n) + " votos") + '"><b>' + fmt(r.n) + "</b><i></i><span>" + esc(r.label) + "</span></div>";
    }).join("") + "</div>";
  }
  function render() {
    var data = window["MTT_ELECTORAL_" + year], body = $(".nx-rs-body", panel);
    panel.querySelectorAll("[data-year]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.year === year)); });
    if (!data || !Array.isArray(data.puestos) || !data.puestos.length) { body.innerHTML = '<p class="nx-pop-empty">No hay datos electorales disponibles para ' + esc(year) + ".</p>"; return; }
    var P = data.puestos, sum = function (k) { return P.reduce(function (a, x) { return a + Number(x[k] || 0); }, 0); };
    var total = sum("votosTotales"), mesas = sum("mesas"), blanco = sum("votosBlanco"), nulos = sum("votosNulos"), diana = sum("votosDiana");
    var pct = total ? diana / total * 100 : 0;
    var zonas = {}; P.forEach(function (x) { zonas[x.zona] = (zonas[x.zona] || 0) + Number(x.votosTotales || 0); });
    var zrows = Object.keys(zonas).sort(function (a, b) { return a - b; }).map(function (z) { return { label: "Z" + z, n: zonas[z] }; });
    var top = P.slice().sort(function (a, b) { return b.votosTotales - a.votosTotales; }).slice(0, 4);
    body.innerHTML =
      '<div class="nx-tiles"><div class="nx-tile"><span class="nx-tile-l">Votos totales</span><strong data-n="' + total + '">0</strong><em class="nx-pill">Concejo ' + esc(year) + '</em></div>' +
      '<div class="nx-tile"><span class="nx-tile-l">Puestos</span><strong data-n="' + P.length + '">0</strong><em class="nx-pill">' + zrows.length + ' zonas</em></div>' +
      '<div class="nx-tile"><span class="nx-tile-l">Mesas</span><strong data-n="' + mesas + '">0</strong><em class="nx-pill">' + fmt(Math.round(total / (mesas || 1))) + ' votos/mesa</em></div>' +
      '<div class="nx-tile nx-tile-gauge"><span class="nx-tile-l">Diana M. Morales</span>' + gauge(pct, pct.toFixed(1).replace(".", ",") + "%", fmt(diana) + " VOTOS") + "</div></div>" +
      '<section class="nx-rs-card"><h3>Votos por zona</h3><p>Suma de los puestos de cada zona · ' + fmt(blanco) + ' en blanco · ' + fmt(nulos) + ' nulos</p>' + bars(zrows) + "</section>" +
      '<section class="nx-rs-card"><h3>Puestos con más votos</h3>' + top.map(function (x) { return '<div class="nx-recent"><span class="nx-avatar sm" aria-hidden="true">P' + esc(x.puesto) + '</span><div><strong>' + esc(x.nombre) + "</strong><small>Zona " + esc(x.zona) + " · " + fmt(x.mesas) + ' mesas</small></div><em class="nx-pill">' + fmt(x.votosTotales) + "</em></div>"; }).join("") + '</section>' +
      '<p class="nx-rs-src">Fuente: base electoral suministrada (Hoja Elecciones_' + esc(year) + "). Sin doble conteo de agrupaciones.</p>";
    body.querySelectorAll("[data-n]").forEach(function (el) { countUp(el, +el.dataset.n); });
  }
  function buildPanel() {
    panel = document.createElement("aside"); panel.className = "nx-resumen"; panel.setAttribute("aria-label", "Resumen electoral"); panel.hidden = true;
    panel.innerHTML = '<header><h2>Electoral</h2><div class="nx-seg" role="group" aria-label="Año de la elección"><button type="button" data-year="2023" aria-pressed="true">2023</button><button type="button" data-year="2019" aria-pressed="false">2019</button></div><button type="button" class="nx-roundbtn sm" data-collapse aria-label="Ocultar resumen" aria-expanded="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg></button></header><div class="nx-rs-body"></div>';
    document.body.appendChild(panel);
    if (store("nx-resumen") === "0") panel.classList.add("is-collapsed");
    panel.addEventListener("click", function (e) {
      var yb = e.target.closest("[data-year]"); if (yb) { year = yb.dataset.year; render(); return; }
      var b = e.target.closest("[data-collapse]"); if (!b) return;
      var c = panel.classList.toggle("is-collapsed"); b.setAttribute("aria-expanded", String(!c)); store("nx-resumen", c ? "0" : "1");
    });
  }
  function sync() {
    if (!panel) return;
    var inOps = document.body.classList.contains("nx-topnav-on");
    var moduleOpen = !!document.querySelector("#mainSidebar .sidebar-content > details.custom-dropdown[open]");
    var w = document.getElementById("floatingPuestoWidget");
    var cardOpen = !!(w && !w.classList.contains("hidden"));
    var show = inOps && !moduleOpen && !cardOpen; /* la ficha de un puesto ocupa el mismo lugar: se cede el sitio */
    if (show && panel.hidden) { panel.hidden = false; render(); } else if (!show) panel.hidden = true;
  }
  function init() {
    wire(); buildPanel(); sync();
    new MutationObserver(function () { wire(); sync(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("toggle", sync, true);
    var fw = document.getElementById("floatingPuestoWidget");
    if (fw) new MutationObserver(sync).observe(fw, { attributes: true, attributeFilter: ["class"] });
    setInterval(sync, 1500);
  }
  window.MiraNexus = window.MiraNexus || {}; window.MiraNexus.notify = notify;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
