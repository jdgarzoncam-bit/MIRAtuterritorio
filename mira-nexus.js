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
  var bar, nav, crumb, built = false;
  var MOBILE = window.matchMedia("(max-width: 600px)");
  function svg(path) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>"; }
  function visible(el) { return !!(el && !el.closest(".hidden, [hidden]") && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function textOf(summary) {
    var c = summary.cloneNode(true); var ic = c.querySelector(".neo-icon"); if (ic) ic.remove();
    var a = c.querySelector(".arrow-icon"); if (a) a.remove();
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function shortName(s) { s = s.replace(/\s*·.*$/, "").replace(/ y auditoría.*$/i, ""); return ({ "Base de datos general": "Base de datos", "Barrios y puestos": "Barrios" })[s] || s; }
  function build() {
    if (built) return; built = true;
    bar = document.createElement("header");
    bar.className = "nx-topbar"; bar.setAttribute("role", "banner"); bar.hidden = true;
    bar.innerHTML =
      '<div class="nx-brand" hidden><nav class="nx-crumbs"><ol><li>Centro de Operaciones</li></ol></nav></div>' +
      '<nav class="nx-modnav" aria-label="Módulos"></nav>' +
      '<button type="button" class="nx-topbtn nx-top-search" aria-label="Buscar módulos (Ctrl K)">' + svg('<path d="m21 21-4.3-4.3"/><circle cx="11" cy="11" r="8"/>') + '<span>Buscar</span><kbd class="nx-cmdk-kbd">Ctrl K</kbd></button>' +
      '<div class="nx-bellwrap"><button type="button" class="nx-roundbtn nx-bell" aria-label="Notificaciones" aria-haspopup="true" aria-expanded="false">' + svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>') + '<i class="nx-bell-dot" hidden></i></button><div class="nx-pop nx-notif" role="dialog" aria-label="Notificaciones" hidden></div></div>' +
      '<div class="nx-profwrap"><button type="button" class="nx-profile" aria-haspopup="true" aria-expanded="false"><span class="nx-avwrap"><span class="nx-avatar" aria-hidden="true">·</span><i class="nx-presence" data-state="online" aria-hidden="true"></i></span><span class="nx-prof-txt"><strong class="nx-prof-name">Mi cuenta</strong><small class="nx-prof-role"></small></span></button><div class="nx-pop nx-profmenu" role="menu" hidden><div class="nx-profmenu-id"><strong class="nx-pm-name"></strong><small class="nx-pm-mail"></small><span class="nx-pm-state" role="status"></span></div><button type="button" role="menuitem" class="nx-pm-logout">' + svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>') + 'Cerrar sesión</button></div></div>';
    document.body.appendChild(bar);
    var utils = document.createElement("div"); utils.className = "nx-utils";
    ["nx-top-search", "nx-bellwrap", "nx-profwrap"].forEach(function (c) { var n = bar.querySelector("." + c); if (n) utils.appendChild(n); });
    bar.appendChild(utils);
    nav = bar.querySelector(".nx-modnav"); crumb = bar.querySelector("ol");
    bar.querySelector(".nx-top-search").addEventListener("click", function () { window.MiraNexus.openCommandPalette(); });
    nav.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-i]"); if (!b) return;
      var src = sources()[+b.dataset.i]; if (!src) return;
      var dd = src.closest && src.closest("details");
      if (dd && dd.classList.contains("module-access-restricted") && window.MiraAccount) { window.MiraAccount.showLock(b.title, dd.id === "dropdown-testigos"); return; }
      var isPerm = src.id === "openAdminPermissionsBtn", sameOpen = dd && dd.open;
      if (sameOpen) { src.click(); return; }
      resetModules(isPerm ? "admin" : (dd && dd.id));
      document.body.classList.add("nx-switching");
      setTimeout(function () { src.click(); setTimeout(function () { document.body.classList.remove("nx-switching"); }, 60); }, 150);
    });
    document.addEventListener("toggle", sync, true);
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    var sb = document.querySelector("#mainSidebar .sidebar-content");
    if (sb) new MutationObserver(sync).observe(sb, { attributes: true, subtree: true, attributeFilter: ["class", "hidden", "aria-hidden", "open", "style"] });
    MOBILE.addEventListener ? MOBILE.addEventListener("change", sync) : null;
    sync();
  }
  /* Al cambiar de módulo todo vuelve a su estado inicial: ventanas, buscadores, filtros, capas y fichas. */
  function resetModules(keep) {
    function click(id) { var e = document.getElementById(id); if (e) { try { e.click(); } catch (er) {} } }
    var adm = document.getElementById("adminPermissionsPanel");
    if (adm && !adm.classList.contains("hidden") && keep !== "admin") click("closeAdminPermissionsBtn");
    ["activitiesPlaceholder", "concejalWorkspace"].forEach(function (id) {
      var w = document.getElementById(id); if (w && !w.classList.contains("hidden")) click(id === "activitiesPlaceholder" ? "closeActivitiesPlaceholder" : "closeConcejalModuleBtn");
    });
    function val(id) { var e = document.getElementById(id); return !!(e && e.value); }
    var est = document.getElementById("miraEstadoSelect"), res = document.getElementById("miraInternalResultsContainer");
    var dirtyMira = val("cuidadorSearchInput") || (est && est.selectedIndex > 0) || (res && res.children.length > 0);
    var dirtyTerr = val("barriosSearchInput") || val("puestosSearchInput");
    if (keep !== "dropdown-infomira" && dirtyMira) click("miraResetBtn");
    if (keep !== "dropdown-barrios-puestos" && dirtyTerr) click("reset-barrios-filters");
    var fw = document.getElementById("floatingPuestoWidget"); if (fw) fw.classList.add("hidden");
    document.querySelectorAll("#mainSidebar details[open]").forEach(function (d) { if (d.id !== keep) d.open = false; });
    document.querySelectorAll("#mainSidebar .mira-module-flyout.is-visible").forEach(function (f) { var d = f.closest("details") || f.__dd; if (keep === "admin" || (d && !d.open)) f.classList.remove("is-visible"); });
    if (keep === "admin") document.querySelectorAll("#mainSidebar .mira-module-flyout").forEach(function (f) { f.classList.remove("is-visible"); });
  }
  window.MiraNexus = window.MiraNexus || {}; window.MiraNexus.resetModules = resetModules;
  function fitLabels(hasActive) {
    if (nav.classList.contains("nx-has-active") !== hasActive) nav.classList.toggle("nx-has-active", hasActive);
    if (hasActive) { if (nav.classList.contains("nx-names")) nav.classList.remove("nx-names"); return; }
    if (!nav.classList.contains("nx-names")) nav.classList.add("nx-names");
    if (nav.scrollWidth > nav.clientWidth + 1) nav.classList.remove("nx-names");
  }
  window.addEventListener("resize", function () { if (nav) sync(); });
  function sources() {
    var out = [];
    document.querySelectorAll("#mainSidebar .sidebar-content > details.custom-dropdown > summary").forEach(function (s) { out.push(s); });
    var a = document.getElementById("openAdminPermissionsBtn"); if (a) out.push(a);
    return out;
  }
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
      var icon, name, open = false, modId = "";
      if (isSettingsBtn) { icon = (window.MIRA_ICONS && window.MIRA_ICONS["admin-permissions"]) || ""; name = "Permisos"; modId = "admin-permissions"; }
      else { var ic = el.querySelector(".neo-icon"); modId = d ? d.id : ""; icon = (window.MIRA_ICONS && window.MIRA_ICONS[modId]) || (ic ? ic.innerHTML : ""); name = shortName(textOf(el)); open = d && d.open; if (open) activeLabel = textOf(el); }
      html += '<button type="button" style="--mod:' + ((window.MIRA_MODCOLOR || {})[modId] || "#5C86FF") + '" class="nx-chip' + (open ? " is-active" : "") + '" data-i="' + i + '" title="' + name.replace(/"/g, "&quot;") + '"' + (open ? ' aria-current="page"' : "") + ">" + icon + "<span>" + name.replace(/</g, "&lt;") + "</span></button>";
    });
    if (nav.dataset.sig !== html) { nav.innerHTML = html; nav.dataset.sig = html; }
    fitLabels(!!activeLabel || document.body.classList.contains("nx-win-open"));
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
      (notes.length ? notes.map(function (n) { return '<div class="nx-note"><span class="nx-note-ic nx-note-' + n.kind + '"></span><div><strong>' + esc(n.title) + "</strong><small>" + esc(n.text) + '</small></div><time>' + esc(n.time) + "</time></div>"; }).join("") : '<p class="nx-pop-empty">Sin notificaciones nuevas.</p>') +
      '<button type="button" class="nx-pop-link nx-pop-all" data-all>Ver historial completo</button>';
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
    notif.addEventListener("click", function (e) { if (e.target.closest("[data-all]")) { togglePop(bell, notif, false); if (window.MiraAccount && window.MiraAccount.openNotifications) window.MiraAccount.openNotifications(); return; } if (e.target.closest("[data-clear]")) { notes = []; unread = 0; renderNotes(); } });
    $(".nx-pm-logout", bar).addEventListener("click", function () { var h = document.getElementById("platformHomeBtn"); if (h) h.click(); });
    document.addEventListener("click", function (e) { if (!e.target.closest(".nx-bellwrap,.nx-profwrap")) togglePop(bell, notif, false), togglePop(prof, menu, false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { togglePop(bell, notif, false); togglePop(prof, menu, false); } });
    window.addEventListener("offline", function () { notify("Sin conexión", "Los cambios no se guardarán hasta reconectar.", "warn"); });
    window.addEventListener("online", function () { notify("Conexión restablecida", "Ya puedes guardar de nuevo.", "ok"); });
    var tries = 0, t = setInterval(function () { fillProfile(); if (window.MIRA_CURRENT_USER || ++tries > 40) clearInterval(t); }, 500);
  }

  /* --- Estadística Electoral (panel delgado sobre el mapa): base electoral Concejo Facatativá 2019/2023 --- */
  var panel, year = "2023", renderToken = 0;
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
  /* Barras horizontales: nombre · votos · barra proporcional al mayor */
  function hbars(rows, label) {
    if (!rows.length) return '<p class="nx-pop-empty">Sin detalle disponible.</p>';
    var max = rows[0].n || 1;
    return '<ol class="nx-hbars nx-hbars-all" aria-label="' + esc(label) + '">' + rows.map(function (r, i) {
      return '<li style="--w:' + Math.max(4, Math.round(r.n / max * 100)) + "%;--i:" + i + '"><span class="nx-hb-name" title="' + esc(r.name) + '">' + esc(r.name) + "</span><b>" + fmt(r.n) + "</b><i></i></li>";
    }).join("") + "</ol>";
  }
  function titleCase(t) { return String(t || "").toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  /* Suma, por candidato y por partido, los votos que obtuvo donde fue el más votado de cada puesto. */
  function winnersByYear(y) {
    var T = window.MTT_ELECTORAL_TOTALS && window.MTT_ELECTORAL_TOTALS[y];
    if (T) return {
      people: T.personas.map(function (r) { return { name: titleCase(r[0]), n: r[2] }; }),
      parties: T.partidos.map(function (r) { return { name: titleCase(r[0]), n: r[1] }; }), total: true
    };
    var W = window.MTT_ELECTORAL_WINNERS && window.MTT_ELECTORAL_WINNERS[y], people = {}, parties = {};
    if (!W || !W.puestos) return null;
    Object.keys(W.puestos).forEach(function (k) {
      var pu = W.puestos[k];
      (pu.candidato || []).forEach(function (c) { if (c && c.nombre) people[c.nombre] = (people[c.nombre] || 0) + Number(c.votos || 0); });
      (pu.partido || []).forEach(function (c) { if (c && c.nombre) parties[c.nombre] = (parties[c.nombre] || 0) + Number(c.votos || 0); });
    });
    var top = function (o) { return Object.keys(o).map(function (n) { return { name: titleCase(n), n: o[n] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 5); };
    return { people: top(people), parties: top(parties) };
  }
  function dianaVotes(y) { var d = window["MTT_ELECTORAL_" + y]; return d && d.puestos ? d.puestos.reduce(function (a, x) { return a + Number(x.votosDiana || 0); }, 0) : 0; }
  function renderMini() { var m = $(".nx-rs-mini-n", panel); if (m) m.textContent = fmt(dianaVotes("2023")); }
  function render() {
    var data = window["MTT_ELECTORAL_" + year], body = $(".nx-rs-body", panel), my = ++renderToken;
    renderMini();
    panel.querySelectorAll("[data-year]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.year === year)); });
    if (!data || !Array.isArray(data.puestos) || !data.puestos.length) { body.innerHTML = '<p class="nx-pop-empty">No hay datos electorales disponibles para ' + esc(year) + ".</p>"; return; }
    var P = data.puestos, sum = function (k) { return P.reduce(function (a, x) { return a + Number(x[k] || 0); }, 0); };
    var total = sum("votosTotales"), mesas = sum("mesas"), blanco = sum("votosBlanco"), nulos = sum("votosNulos"), diana = sum("votosDiana");
    var pct = total ? diana / total * 100 : 0;
    body.innerHTML =
      '<div class="nx-tiles"><div class="nx-tile"><span class="nx-tile-l">Votos totales</span><strong data-n="' + total + '">0</strong><em class="nx-pill">Concejo ' + esc(year) + '</em></div>' +
      '<div class="nx-tile"><span class="nx-tile-l">Puestos</span><strong data-n="' + P.length + '">0</strong><em class="nx-pill">' + fmt(mesas) + ' mesas</em></div>' +
      '<div class="nx-tile nx-tile-wide nx-tile-gauge"><span class="nx-tile-l">Diana M. Morales</span>' + gauge(pct, pct.toFixed(1).replace(".", ",") + "%", fmt(diana) + " VOTOS") + '<span class="nx-tile-foot">' + fmt(blanco) + ' en blanco · ' + fmt(nulos) + ' nulos</span></div></div>' +
      '<section class="nx-rs-card"><h3>Votos por persona</h3><p>Totalidad de votos por candidato (Concejo)</p><div data-slot="people"><div class="nx-skel sm"></div></div></section>' +
      '<section class="nx-rs-card"><h3>Votos por partido</h3><p>Totalidad de votos por partido, incluido el voto de lista</p><div data-slot="parties"><div class="nx-skel sm"></div></div></section>' +
      '<p class="nx-rs-src">Fuente: base electoral suministrada (Elecciones_' + esc(year) + ").</p>";
    body.querySelectorAll("[data-n]").forEach(function (el) { countUp(el, +el.dataset.n); });
    var ready = window.MTT_ELECTORAL_WINNERS_READY || Promise.resolve();
    Promise.resolve(ready).catch(function () {}).then(function () {
      if (my !== renderToken) return;
      var w = winnersByYear(year), pe = body.querySelector('[data-slot="people"]'), pa = body.querySelector('[data-slot="parties"]');
      if (pe) pe.innerHTML = w ? hbars(w.people, "Votos por persona") : '<p class="nx-pop-empty">Sin detalle de candidatos.</p>';
      if (pa) pa.innerHTML = w ? hbars(w.parties, "Votos por partido") : '<p class="nx-pop-empty">Sin detalle de partidos.</p>';
    });
  }
  function buildPanel() {
    panel = document.createElement("aside"); panel.className = "nx-resumen"; panel.setAttribute("aria-label", "Estadística Electoral"); panel.hidden = true;
    panel.innerHTML = '<button type="button" class="nx-rs-mini" data-collapse aria-label="Mostrar Estadística Electoral" aria-expanded="false"><span class="nx-avatar sm" aria-hidden="true">DM</span><span class="nx-rs-mini-txt"><small>Diana Morales · 2023</small><span><b class="nx-rs-mini-n">0</b> votos</span></span></button>' +
      '<header><h2>Estadística Electoral</h2><button type="button" class="nx-roundbtn sm" data-collapse aria-label="Ocultar estadística" aria-expanded="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg></button></header>' +
      '<div class="nx-seg" role="group" aria-label="Año de la elección"><button type="button" data-year="2023" aria-pressed="true">2023</button><button type="button" data-year="2019" aria-pressed="false">2019</button></div><div class="nx-rs-body"></div>';
    document.body.appendChild(panel);
    if (store("nx-resumen") === "0") panel.classList.add("is-collapsed");
    panel.addEventListener("click", function (e) {
      var yb = e.target.closest("[data-year]"); if (yb) { year = yb.dataset.year; render(); return; }
      var b = e.target.closest("[data-collapse]"); if (!b) return;
      var c = panel.classList.toggle("is-collapsed"); store("nx-resumen", c ? "0" : "1");
    });
  }
  function sync() {
    if (!panel) return;
    var inOps = document.body.classList.contains("nx-topnav-on");
    var moduleOpen = document.body.classList.contains("nx-win-open");
    var w = document.getElementById("floatingPuestoWidget");
    var cardOpen = !!(w && !w.classList.contains("hidden"));
    var show = inOps && !moduleOpen && !cardOpen;
    if (show && panel.hidden) { panel.hidden = false; render(); } else if (!show) panel.hidden = true;
  }

  /* --- Estado de la sesión (punto en el avatar): conectado · en pausa (5 min sin uso) · desconectado (10 min sin uso o sin red) --- */
  var lastActive = Date.now(), presence = "online", wasAuthed = false, suppressFarewell = false;
  var PAUSE_MS = window.MIRA_IDLE_PAUSE_MS || 5 * 60 * 1000, DISC_MS = window.MIRA_IDLE_DISCONNECT_MS || 10 * 60 * 1000;
  var PRES_TXT = { online: "Conectado", paused: "Sesión en pausa", offline: "Desconectado" };
  function setPresence(st) {
    if (!bar) return; presence = st;
    var d = $(".nx-presence", bar); if (d) d.dataset.state = st;
    var t = $(".nx-pm-state", bar); if (t) { t.textContent = PRES_TXT[st]; t.dataset.state = st; }
    var pr = $(".nx-profile", bar); if (pr) pr.setAttribute("aria-label", "Mi cuenta · " + PRES_TXT[st]);
  }
  function evalPresence() {
    if (!window.MIRA_CURRENT_USER) return;
    var idle = Date.now() - lastActive;
    setPresence(!navigator.onLine || idle >= DISC_MS ? "offline" : idle >= PAUSE_MS ? "paused" : "online");
  }
  function onActivity() {
    if (!window.MIRA_CURRENT_USER) { lastActive = Date.now(); return; }
    var idle = Date.now() - lastActive;
    if (idle >= DISC_MS) {
      /* Sesión desconectada por inactividad: al volver a usarla se cierra y se reinicia la página para entrar de nuevo. */
      suppressFarewell = true;
      var done = false, go = function () { if (done) return; done = true; location.reload(); };
      window.addEventListener("mira:signed-out", go, { once: true }); setTimeout(go, 2500);
      var h = document.getElementById("platformHomeBtn"); if (h) h.click(); else go();
      return;
    }
    lastActive = Date.now(); if (presence !== "online" && navigator.onLine) setPresence("online");
  }
  var actThrottle = 0;
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) { window.addEventListener(ev, onActivity, { passive: true, capture: true }); });
  window.addEventListener("mousemove", function () { var n = Date.now(); if (n - actThrottle > 4000) { actThrottle = n; if (presence === "online") lastActive = n; } }, { passive: true });
  setInterval(function () { if (!document.hidden) evalPresence(); }, 8000);
  window.addEventListener("online", evalPresence); window.addEventListener("offline", evalPresence);

  /* --- Bienvenida (notificación) y despedida (pantalla completa) --- */
  function firstName(u) { var n = (u && (u.displayName || u.email) || "").split(/[\s@]+/)[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ""; }
  window.addEventListener("mira:authenticated", function () {
    wasAuthed = true; suppressFarewell = false; lastActive = Date.now(); setPresence("online");
    var u = window.MIRA_CURRENT_USER, key = "nx-welcome-" + (u && u.authUserId || "");
    var seen = null; try { seen = sessionStorage.getItem(key); } catch (e) {}
    if (seen || !u) return;
    try { sessionStorage.setItem(key, "1"); } catch (e) {}
    var go = function () { if (bar) notify("Hola " + firstName(u) + ".", "Te damos la bienvenida y esperamos que disfrutes de una experiencia unificada en nuestro Centro de Operaciones MIRA Tu Territorio", "ok"); else setTimeout(go, 400); };
    go();
  });
  window.addEventListener("mira:signed-out", function () {
    try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("nx-welcome-") === 0) sessionStorage.removeItem(k); }); } catch (e) {}
    notes = []; unread = 0; if (bar) renderNotes();
    if (!wasAuthed) return; wasAuthed = false;
    if (suppressFarewell) return;
    showFarewell();
  });
  function showFarewell() {
    if ($(".nx-farewell")) return;
    var o = document.createElement("div"); o.className = "nx-farewell"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-labelledby", "nxFarewellT");
    o.innerHTML = '<div class="nx-farewell-card"><span class="nx-farewell-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 15c1-1.2 2.4-1.8 4-1.8s3 .6 4 1.8M9 9.5h.01M15 9.5h.01"/></svg></span>' +
      '<h1 id="nxFarewellT">Qué tristeza que nos abandones, pero esperamos que vuelvas pronto</h1>' +
      '<div class="nx-farewell-actions"><button type="button" class="nx-fw-btn primary" data-act="login">Ir al Centro de operaciones</button><button type="button" class="nx-fw-btn" data-act="home">Ir al menú principal</button></div></div>';
    document.body.appendChild(o);
    var first = $("[data-act=login]", o); if (first) first.focus();
    o.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      o.classList.add("is-leaving"); setTimeout(function () { o.remove(); }, 260);
      if (b.dataset.act === "login") setTimeout(function () { var l = document.getElementById("landingLoginBtn"); if (l) l.click(); }, 320);
    });
  }
  function init() {
    wire(); buildPanel(); sync(); evalPresence();
    new MutationObserver(function () { wire(); sync(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("toggle", sync, true);
    var fw = document.getElementById("floatingPuestoWidget");
    if (fw) new MutationObserver(sync).observe(fw, { attributes: true, attributeFilter: ["class"] });
    setInterval(function () { if (!document.hidden) sync(); }, 2500);
  }
  window.MiraNexus = window.MiraNexus || {}; window.MiraNexus.notify = notify;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

/* ---- Módulos como ventana central: todos los módulos del Centro de Operaciones se abren en el centro, con el
   mapa desenfocado detrás y el menú superior siempre visible. "Ver mapa" repliega la ventana para trabajar sobre el mapa. ---- */
(function () {
  "use strict";
  var back, last = null;
  function $(s, r) { return (r || document).querySelector(s); }
  function openFlyout() { return $("#mainSidebar .neo-tactile-sidebar > .mira-module-flyout.is-visible"); }
  function openWorkspace() {
    return Array.prototype.slice.call(document.querySelectorAll(".activities-workspace:not(.hidden), .admin-permissions-overlay:not(.hidden)")).filter(function (e) { return e.offsetWidth > 0; })[0] || null;
  }
  function closeFlyout() {
    var s = $("#mainSidebar .sidebar-content > details.custom-dropdown.mira-floating-active > summary, #mainSidebar .sidebar-content > details.custom-dropdown[open] > summary");
    if (s) s.click();
  }
  var MODMETA = {
    "dropdown-infomira": { area: "INFORMACIÓN", desc: "Consulta de solo lectura de la información institucional." },
    "dropdown-base-datos-general": { area: "DATOS", desc: "Base de datos general de personas con filtros y exportación." },
    "dropdown-testigos": { area: "ELECTORAL", desc: "Gestión de testigos electorales." },
    "dropdown-puestos": { area: "ELECTORAL", desc: "Información electoral por puesto, mesa y zona." },
    "dropdown-barrios-puestos": { area: "TERRITORIO", desc: "Barrios y puestos de votación asociados." },
    "dropdown-actividades": { area: "OPERACIÓN", desc: "Actividades, asistencia e inscripciones." },
    "dropdown-pqrs-admin": { area: "ATENCIÓN", desc: "Peticiones, quejas, reclamos y sugerencias." },
    "dropdown-concejal": { area: "GESTIÓN", desc: "Mi gestión como concejal." }
  };
  function ensureBar(fly) {
    if (!fly || $(":scope > .nx-win-bar", fly)) return;
    var d = $("#mainSidebar details.custom-dropdown.mira-floating-active") || $("#mainSidebar details.custom-dropdown[open]");
    var t = d ? (d.querySelector("summary").textContent || "").replace(/\s+/g, " ").trim() : (fly.getAttribute("aria-label") || "Módulo");
    fly.dataset.mod = d ? d.id : "";
    var bar = document.createElement("div"); bar.className = "nx-win-bar";
    bar.innerHTML = '<span class="nx-win-head"><span class="nx-eyebrow">MIRA TU TERRITORIO · MÓDULO</span><strong class="nx-win-title"></strong><p class="nx-win-desc"></p></span><span class="nx-win-actions"><button type="button" class="nx-win-btn" data-peek title="Ver el mapa sin cerrar el módulo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 3-6 3v15l6-3 6 3 6-3V3l-6 3z"/><path d="M9 3v15M15 6v15"/></svg><span>Ver mapa</span></button><button type="button" class="nx-win-btn icon" data-close aria-label="Cerrar módulo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></span>';
    bar.querySelector(".nx-win-title").textContent = t;
    var meta = MODMETA[fly.dataset.mod] || {};
    bar.querySelector(".nx-eyebrow").textContent = "MIRA TU TERRITORIO · " + (meta.area || "MÓDULO");
    bar.querySelector(".nx-win-desc").textContent = meta.desc || "";
    bar.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) { document.body.classList.remove("nx-win-peek"); closeFlyout(); }
      else if (e.target.closest("[data-peek]")) peek(!document.body.classList.contains("nx-win-peek"));
    });
    fly.insertBefore(bar, fly.firstChild);
  }
  /* Centra la ventana respecto al navegador sin depender del contenedor donde vive el menú lateral oculto. */
  function place(fly) {
    var st = fly.style, tr = st.transition, tf = st.transform;
    st.setProperty("transition", "none", "important"); st.setProperty("transform", "none", "important");
    st.setProperty("left", "0px", "important"); st.setProperty("top", "0px", "important");
    var r = fly.getBoundingClientRect();
    var left = Math.round((window.innerWidth - r.width) / 2 - r.left), top = Math.round(92 - r.top);
    st.setProperty("left", left + "px", "important"); st.setProperty("top", top + "px", "important");
    st.removeProperty("transform"); st.removeProperty("transition");
    if (tr) st.transition = tr; if (tf) st.transform = tf;
  }
  function peek(on) {
    if (document.body.classList.contains("nx-win-peek") !== on) document.body.classList.toggle("nx-win-peek", on);
    var b = $(".nx-win-bar [data-peek] span"); if (b) b.textContent = on ? "Volver al módulo" : "Ver mapa";
  }
  function sync() {
    var fly = openFlyout(), ws = openWorkspace(), widget = document.getElementById("floatingPuestoWidget");
    var any = !!fly || !!ws;
    if (document.body.classList.contains("nx-win-open") !== any) document.body.classList.toggle("nx-win-open", any);
    if (fly) { ensureBar(fly); var sig = window.innerWidth + "x" + window.innerHeight + fly.dataset.mod; if (fly.dataset.placed !== sig) { place(fly); fly.dataset.placed = sig; } }
    if (!fly && document.body.classList.contains("nx-win-peek")) document.body.classList.remove("nx-win-peek");
    /* al seleccionar un puesto/barrio en el mapa aparece su ficha: se repliega la ventana para verla */
    var card = !!(widget && !widget.classList.contains("hidden"));
    if (fly && card && !last) peek(true);
    last = card;
    if (!card) last = false;
    if (back) back.hidden = !(fly || ws) || document.body.classList.contains("nx-win-peek");
  }
  function init() {
    back = document.createElement("div"); back.className = "nx-backdrop"; back.hidden = true; (($("#mainSidebar") || {}).parentElement || document.body).appendChild(back);
    back.addEventListener("click", closeFlyout);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || document.querySelector(".nx-cmdk, .nx-pop:not([hidden])")) return;
      if (openFlyout()) closeFlyout();
    });
    var sb = $("#mainSidebar"); var cfg = { attributes: true, subtree: true, childList: true, attributeFilter: ["class", "open", "hidden"] };
    if (sb) new MutationObserver(sync).observe(sb, cfg);
    document.querySelectorAll(".activities-workspace, .admin-permissions-overlay, #floatingPuestoWidget").forEach(function (el) { new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ["class", "style", "aria-hidden"] }); });
    window.addEventListener("resize", function () { var f = openFlyout(); if (f) { delete f.dataset.placed; sync(); } });
    setInterval(function () { if (!document.hidden) sync(); }, 2000); sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
