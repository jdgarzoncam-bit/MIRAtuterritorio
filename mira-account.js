/* MIRA NEXUS · Mi cuenta (perfil, solicitudes) y Mensajes internos.
   Toda la autorización vive en PostgreSQL (RPC SECURITY DEFINER). Este archivo solo muestra lo que el servidor devuelve.
   Si las RPC aún no existen en la base, las funciones se ocultan sin romper nada. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ACTIONS = { view: "Consultar", create: "Crear", edit: "Editar", delete: "Eliminar", export: "Exportar", manage: "Administrar", annul: "Anular" };
  var ROLE_LABEL = { viewer: "Consulta", operator: "Operador", admin: "Administrador" };
  var api = function (n, a) { return window.MIRA_DATA ? window.MIRA_DATA.rpc(n, a || {}) : Promise.reject(new Error("sin datos")); };
  var seen = {}, account = null, available = null, win = null, pollT = null, thread = { other: null, name: "" }, directory = [], convos = [];

  function ico(p) { return '<svg class="nx-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"; }
  function initials(n) { return String(n || "?").split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join("") || "?"; }
  function avatar(name, url, cls) { return '<span class="nx-av ' + (cls || "") + '"' + (url ? ' style="background-image:url(' + esc(url) + ')"' : "") + ">" + (url ? "" : esc(initials(name))) + "</span>"; }
  function toast(t, x) { if (window.MiraNexus && window.MiraNexus.notify) window.MiraNexus.notify(t, x, "info"); }

  /* ---------- ventana a pantalla completa ---------- */
  function openWin(kind, title, eyebrow, desc, body) {
    closeWin();
    var back = document.createElement("div"); back.className = "nx-backdrop nx-app-back";
    win = document.createElement("section"); win.className = "nx-appwin nx-appwin-" + kind; win.setAttribute("role", "dialog"); win.setAttribute("aria-label", title);
    win.innerHTML = '<header class="nx-win-bar"><span class="nx-win-head"><span class="nx-eyebrow">' + esc(eyebrow) + '</span><strong class="nx-win-title">' + esc(title) + '</strong><p class="nx-win-desc">' + esc(desc) + '</p></span><span class="nx-win-actions"><button type="button" class="nx-win-btn nx-win-close" aria-label="Cerrar">&times;</button></span></header><div class="nx-appbody"></div>';
    $(".nx-appbody", win).appendChild(body);
    document.body.appendChild(back); document.body.appendChild(win);
    document.body.classList.add("nx-win-open");
    win._back = back;
    $(".nx-win-close", win).addEventListener("click", closeWin);
    back.addEventListener("click", closeWin);
    return win;
  }
  function closeWin() {
    if (!win) return;
    if (win._back) win._back.remove(); win.remove(); win = null;
    if (!document.querySelector(".mira-module-flyout.is-visible, .activities-workspace:not(.hidden)")) document.body.classList.remove("nx-win-open");
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && win) closeWin(); });

  /* ---------- pantalla "sin acceso" ---------- */
  function showLock(name, renewal) {
    var old = $(".nx-lock"); if (old) old.remove();
    var el = document.createElement("section"); el.className = "nx-lock"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-label", "Sin acceso");
    el.innerHTML = '<div class="nx-lock-card"><span class="nx-lock-ico">' + ico('<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/><circle cx="12" cy="16" r="1.2"/>').replace('width="20" height="20"', 'width="64" height="64"') + "</span>" +
      "<h2>" + (renewal ? "Módulo en renovación" : "No tienes acceso a este módulo") + "</h2>" +
      "<p>" + (renewal ? "Este módulo está temporalmente inactivo. Vuelve a consultarlo más adelante." : "Solicítalo al administrador por mensaje.") + "</p>" +
      '<button type="button" class="nx-btn-pri nx-lock-back">Volver al Centro de Operaciones</button></div>';
    document.body.appendChild(el);
    var b = $(".nx-lock-back", el); b.focus();
    var done = function () { el.remove(); document.removeEventListener("keydown", esc2); };
    var esc2 = function (e) { if (e.key === "Escape") done(); };
    document.addEventListener("keydown", esc2);
    b.addEventListener("click", done);
  }

  /* ---------- cuenta ---------- */
  function loadAccount() {
    return api("get_my_account").then(function (a) { account = a; available = !!a; applyAvatar(); return a; }).catch(function () { available = false; account = null; });
  }
  function applyAvatar() {
    var el = $(".nx-topbar .nx-avatar"); if (!el || !account) return;
    if (account.avatar_url) { el.style.backgroundImage = "url(" + account.avatar_url + ")"; el.textContent = ""; el.classList.add("has-img"); }
    else { el.style.backgroundImage = ""; el.classList.remove("has-img"); }
    if (account.display_name) { var n = $(".nx-topbar .nx-prof-name"); if (n) n.textContent = account.display_name; var m = $(".nx-topbar .nx-pm-name"); if (m) m.textContent = account.display_name; }
  }
  function resizeImage(file) {
    return new Promise(function (ok, bad) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return bad(new Error("Usa una imagen PNG, JPG o WebP."));
      var r = new FileReader();
      r.onerror = function () { bad(new Error("No se pudo leer la imagen.")); };
      r.onload = function () {
        var im = new Image();
        im.onerror = function () { bad(new Error("Imagen no válida.")); };
        im.onload = function () {
          var s = 192, c = document.createElement("canvas"); c.width = c.height = s;
          var m = Math.min(im.width, im.height), x = (im.width - m) / 2, y = (im.height - m) / 2;
          c.getContext("2d").drawImage(im, x, y, m, m, 0, 0, s, s); ok(c.toDataURL("image/jpeg", 0.82));
        };
        im.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  function openProfile() {
    loadAccount().then(function () {
      var body = document.createElement("div"); body.className = "nx-prof-grid";
      if (!account) { body.innerHTML = '<p class="nx-empty">Tu perfil personalizado estará disponible cuando se active en la base de datos. Mientras tanto, tu cuenta funciona con normalidad.</p>'; return openWin("profile", "Mi cuenta", "MIRA TU TERRITORIO · CUENTA", "Perfil, imagen y solicitudes.", body); }
      var have = {}; (account.permissions || []).forEach(function (p) { have[p.module_key + ":" + p.action_key] = 1; });
      var pend = {}; (account.pending || []).forEach(function (p) { pend[(p.kind === "role" ? "role:" + p.requested_role : p.module_key + ":" + p.action_key)] = 1; });
      var mods = (account.modules || []).map(function (m) {
        return '<div class="nx-req-mod"><strong>' + esc(m.module_name) + '</strong><div class="nx-req-acts">' + Object.keys(ACTIONS).map(function (a) {
          var k = m.module_key + ":" + a;
          if (have[k]) return '<span class="nx-tag ok">' + ACTIONS[a] + " ✓</span>";
          if (pend[k]) return '<span class="nx-tag wait">' + ACTIONS[a] + " · pendiente</span>";
          return '<button type="button" class="nx-tag ask" data-kind="permission" data-m="' + esc(m.module_key) + '" data-a="' + a + '">Solicitar ' + ACTIONS[a].toLowerCase() + "</button>";
        }).join("") + "</div></div>";
      }).join("");
      var roles = Object.keys(ROLE_LABEL).filter(function (r) { return r !== account.role; }).map(function (r) {
        return pend["role:" + r] ? '<span class="nx-tag wait">' + ROLE_LABEL[r] + " · pendiente</span>" : '<button type="button" class="nx-tag ask" data-kind="role" data-r="' + r + '">Solicitar rol ' + ROLE_LABEL[r] + "</button>";
      }).join("");
      var isAdm = account.role === "admin" || (window.MIRA_CURRENT_USER && window.MIRA_CURRENT_USER.role === "admin");
      body.innerHTML =
        '<aside class="nx-card nx-prof-card"><div class="nx-prof-av">' + avatar(account.display_name || account.email, account.avatar_url, "xl") + '</div>' +
        '<label class="nx-field">Nombre para mostrar<input id="nxProfName" maxlength="60" value="' + esc(account.display_name || "") + '" autocomplete="name"></label>' +
        '<div class="nx-row"><label class="nx-btn-sec">Cambiar imagen<input id="nxProfImg" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="nx-btn-sec" id="nxProfNoImg">Quitar</button></div>' +
        '<button type="button" class="nx-btn-pri" id="nxProfSave">Guardar perfil</button><p class="nx-msg" id="nxProfMsg" role="status"></p>' +
        '<small class="nx-mail">' + esc(account.email) + " · " + esc(ROLE_LABEL[account.role] || account.role) + "</small></aside>" +
        (isAdm ? "" : '<div class="nx-card nx-req"><h3>Solicitar permisos por módulo</h3><p class="nx-sub">La solicitud llega al administrador; él decide y aplica el cambio.</p>' + mods + '<h3>Solicitar otro rol</h3><div class="nx-req-acts">' + roles + "</div></div>");
      if (isAdm) body.classList.add("nx-prof-solo");
      var newAvatar = null, clear = false;
      $("#nxProfImg", body).addEventListener("change", function (e) {
        var f = e.target.files[0]; if (!f) return;
        resizeImage(f).then(function (u) { newAvatar = u; clear = false; $(".nx-prof-av", body).innerHTML = avatar(account.display_name, u, "xl"); }).catch(function (er) { $("#nxProfMsg", body).textContent = er.message; });
      });
      $("#nxProfNoImg", body).addEventListener("click", function () { newAvatar = null; clear = true; $(".nx-prof-av", body).innerHTML = avatar($("#nxProfName", body).value || account.email, null, "xl"); });
      $("#nxProfSave", body).addEventListener("click", function () {
        var msg = $("#nxProfMsg", body); msg.textContent = "Guardando…";
        api("update_my_profile", { p_display_name: $("#nxProfName", body).value, p_avatar_url: newAvatar, p_clear_avatar: clear })
          .then(function () { msg.textContent = "Perfil actualizado."; return loadAccount(); }).catch(function (er) { msg.textContent = "No se pudo guardar: " + (er.message || er); });
      });
      body.addEventListener("click", function (e) {
        var b = e.target.closest(".nx-tag.ask"); if (!b) return; b.disabled = true;
        var args = b.dataset.kind === "role" ? { p_kind: "role", p_role: b.dataset.r } : { p_kind: "permission", p_module_key: b.dataset.m, p_action_key: b.dataset.a };
        api("request_access", args).then(function () { b.outerHTML = '<span class="nx-tag wait">' + esc(b.textContent.replace("Solicitar ", "")) + " · enviada</span>"; toast("Solicitud enviada", "El administrador la recibirá como notificación."); })
          .catch(function (er) { b.disabled = false; $("#nxProfMsg", body).textContent = er.message || "No se pudo enviar."; });
      });
      openWin("profile", "Mi cuenta", "MIRA TU TERRITORIO · CUENTA", "Tu perfil, imagen y solicitudes de acceso.", body);
    });
  }

  /* ---------- mensajes (estilo Teams) ---------- */
  function nameOf(id) { var d = directory.filter(function (x) { return x.auth_user_id === id; })[0]; return d ? d.display_name : "Usuario"; }
  function avOf(id) { var d = directory.filter(function (x) { return x.auth_user_id === id; })[0]; return d ? d.avatar_url : null; }
  function openMessages() {
    var body = document.createElement("div"); body.className = "nx-teams";
    body.innerHTML = '<aside class="nx-t-list"><div class="nx-t-search"><input type="search" id="nxTSearch" placeholder="Buscar personas" aria-label="Buscar personas"></div><div class="nx-t-items" id="nxTItems"></div></aside>' +
      '<section class="nx-t-main"><header class="nx-t-head" id="nxTHead"><span class="nx-t-title">Chats</span></header><div class="nx-t-thread" id="nxTThread" aria-live="polite"></div>' +
      '<form class="nx-t-compose" id="nxTForm" hidden><input id="nxTText" maxlength="2000" placeholder="Escribe un mensaje" autocomplete="off" aria-label="Mensaje"><button class="nx-btn-pri nx-t-send" type="submit" aria-label="Enviar"><span>Enviar</span><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z"/></svg></button></form></section>';
    openWin("teams", "Mensajes", "MIRA TU TERRITORIO · MENSAJES", "Chat corporativo entre las personas de la plataforma.", body);
    win.classList.add("nx-full");
    Promise.all([api("list_message_directory"), api("list_conversations")]).then(function (r) { directory = r[0] || []; convos = r[1] || []; renderList(""); })
      .catch(function () { $("#nxTItems", body).innerHTML = '<p class="nx-empty">Los mensajes se activarán cuando la base de datos tenga habilitada esta función.</p>'; });
    $("#nxTSearch", body).addEventListener("input", function (e) { renderList(e.target.value); });
    $("#nxTItems", body).addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) openThread(b.dataset.id); });
    $("#nxTForm", body).addEventListener("submit", function (e) {
      e.preventDefault(); var inp = $("#nxTText", body), t = inp.value.trim(); if (!t || !thread.other) return; inp.value = "";
      api("send_message", { p_to: thread.other, p_body: t }).then(function () { return refreshThread(); }).catch(function (er) { inp.value = t; toast("No se envió", er.message || ""); });
    });
  }
  function renderList(q) {
    var box = $("#nxTItems"); if (!box) return; q = (q || "").toLowerCase();
    var byId = {}; convos.forEach(function (c) { byId[c.other_id] = c; });
    var rows = directory.filter(function (d) { return !q || d.display_name.toLowerCase().indexOf(q) >= 0; }).sort(function (a, b) {
      var ca = byId[a.auth_user_id], cb = byId[b.auth_user_id]; return (cb ? Date.parse(cb.last_at) : 0) - (ca ? Date.parse(ca.last_at) : 0) || a.display_name.localeCompare(b.display_name);
    });
    box.innerHTML = rows.map(function (d) {
      var c = byId[d.auth_user_id];
      return '<button type="button" class="nx-t-item' + (thread.other === d.auth_user_id ? " is-on" : "") + '" data-id="' + esc(d.auth_user_id) + '">' + avatar(d.display_name, d.avatar_url) + '<span class="nx-t-txt"><strong>' + esc(d.display_name) + "</strong><small>" + esc(c ? c.last_body : "Iniciar conversación") + "</small></span>" + '<span class="nx-t-meta">' + (c && c.last_at ? "<time>" + new Date(c.last_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) + "</time>" : "") + (c && Number(c.unread) ? '<i class="nx-t-badge">' + c.unread + "</i>" : "") + "</span></button>";
    }).join("") || '<p class="nx-empty">No hay personas para mostrar.</p>';
  }
  function openThread(id) {
    thread = { other: id, name: nameOf(id), sig: "" };
    $("#nxTHead").innerHTML = '<button type="button" class="nx-t-back" id="nxTBack" aria-label="Volver a los chats"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' + avatar(thread.name, avOf(id)) + '<span class="nx-t-title">' + esc(thread.name) + "</span>";
    $("#nxTForm").hidden = false; var tm = $(".nx-teams"); if (tm) tm.classList.add("is-chat"); renderList($("#nxTSearch").value); refreshThread();
    $("#nxTBack").addEventListener("click", function () { var t2 = $(".nx-teams"); if (t2) t2.classList.remove("is-chat"); thread = { other: null, name: "", sig: "" }; $("#nxTForm").hidden = true; $("#nxTHead").innerHTML = '<span class="nx-t-title">Chats</span>'; renderList($("#nxTSearch").value); });
    if (!window.matchMedia("(max-width: 900px)").matches) $("#nxTText").focus();
  }
  function refreshThread() {
    if (!thread.other) return Promise.resolve();
    var id = thread.other;
    return api("list_conversation", { p_other: id }).then(function (rows) {
      if (id !== thread.other) return; var box = $("#nxTThread"); if (!box) return;
      var last = (rows || [])[(rows || []).length - 1], sig = (rows || []).length + "|" + (last ? last.created_at + last.body : ""); if (thread.sig === sig && box.children.length) return; thread.sig = sig;
      box.innerHTML = (rows || []).map(function (m) { return '<div class="nx-bubble ' + (m.mine ? "mine" : "") + '"><p>' + esc(m.body) + "</p><time>" + new Date(m.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) + "</time></div>"; }).join("") || '<p class="nx-empty">Aún no hay mensajes. Escribe el primero.</p>';
      box.scrollTop = box.scrollHeight;
      api("mark_conversation_read", { p_other: id }).then(function () { return api("list_conversations"); }).then(function (c) { convos = c || []; renderList($("#nxTSearch").value); updateBadge(); }).catch(function () {});
    }).catch(function () {});
  }
  function updateBadge() {
    var n = convos.reduce(function (s, c) { return s + Number(c.unread || 0); }, 0), dot = $(".nx-msg-dot"); if (dot) dot.hidden = n === 0;
  }

  /* ---------- centro de notificaciones (móvil y escritorio) ---------- */
  var notifRows = [], SEEN_KEY = "miraNotifSeenAt";
  function seenAt() { try { return Number(localStorage.getItem(SEEN_KEY) || 0); } catch (e) { return 0; } }
  function markSeen() { try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch (e) {} }
  function unreadNotifs() { var t = seenAt(); return notifRows.filter(function (r) { return !r.read_at || Date.parse(r.created_at) > t; }).filter(function (r) { return Date.parse(r.created_at) > t; }).length; }
  function updateNotifDot() {
    var n = unreadNotifs();
    document.querySelectorAll(".nx-notif-dot-m").forEach(function (d) { d.hidden = n === 0; });
  }
  function fmtWhen(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function openNotifications() {
    var body = document.createElement("div"); body.className = "nx-notifs";
    body.innerHTML = '<p class="nx-empty">Cargando notificaciones…</p>';
    openWin("notifs", "Notificaciones", "MIRA TU TERRITORIO · AVISOS", "Solicitudes, respuestas y avisos de la plataforma.", body);
    var render = function () {
      body.innerHTML = notifRows.length ? notifRows.map(function (r) {
        return '<article class="nx-notifrow' + (Date.parse(r.created_at) > seenAt() ? " is-new" : "") + '"><span class="nx-note-ic nx-note-' + (r.kind === "request" ? "warn" : "info") + '"></span><div><strong>' + esc(r.title) + "</strong><p>" + esc(r.body || "") + "</p><time>" + esc(fmtWhen(r.created_at)) + "</time></div></article>";
      }).join("") : '<p class="nx-empty">Sin notificaciones por ahora. Cuando alguien solicite un permiso o recibas una respuesta, aparecerá aquí.</p>';
    };
    var isAdm = account && account.role === "admin", pendRows = {};
    var pendBox = document.createElement("section"); pendBox.className = "nx-pendreq"; pendBox.hidden = true;
    var histBox = document.createElement("div");
    var loadPending = function () {
      if (!isAdm) return;
      api("list_pending_access_requests").then(function (rows) {
        rows = rows || []; pendRows = {}; rows.forEach(function (r) { pendRows[r.id] = r; });
        if (!rows.length) { pendBox.hidden = false; pendBox.innerHTML = '<h3 class="nx-pend-h">Solicitudes pendientes (0)</h3><p class="nx-pend-note">No hay solicitudes pendientes. Cuando un usuario pida un permiso, aparecerá aquí con los botones Aprobar y Rechazar.</p>'; return; }
        pendBox.hidden = false;
        pendBox.innerHTML = '<h3 class="nx-pend-h">Solicitudes pendientes (' + rows.length + ")</h3>" + rows.map(function (r) {
          var what = r.kind === "role" ? "cambio de rol a " + esc(r.requested_role || "") : "permiso de " + esc((ACTIONS[r.action_key] || r.action_key || "").toLowerCase()) + " en " + esc(r.module_key || "");
          return '<article class="nx-notifrow is-new"><div><strong>' + esc(r.requester_name || r.requester_email || "Usuario") + "</strong><p>Solicita " + what + (r.note ? ". Nota: " + esc(r.note) : "") + "</p><time>" + esc(fmtWhen(r.created_at)) + '</time><div class="nx-pend-act"><button type="button" class="nx-btn-pri" data-res="1" data-id="' + esc(r.id) + '">Aprobar</button><button type="button" class="nx-btn" data-res="0" data-id="' + esc(r.id) + '">Rechazar</button></div></div></article>';
        }).join("") + '<p class="nx-pend-note">Al aprobar un permiso se aplica automáticamente y el solicitante recibe aviso. Los cambios de rol se hacen en el módulo Permisos.</p>';
      }).catch(function () { pendBox.hidden = true; });
    };
    pendBox.addEventListener("click", function (e) {
      var b = e.target.closest("[data-res]"); if (!b) return;
      var card = b.closest("article"), act = b.closest(".nx-pend-act"), ok = b.dataset.res === "1", req = pendRows[b.dataset.id] || {};
      var say = function (msg, cls) { act.innerHTML = '<span class="nx-pend-state ' + (cls || "") + '">' + esc(msg) + "</span>"; };
      act.querySelectorAll("button").forEach(function (x) { x.disabled = true; }); say("Procesando…");
      var apply = Promise.resolve(false);
      if (ok && req.kind === "permission" && req.profile_id && window.MIRA_DATA && window.MIRA_DATA.setModulePermission) {
        apply = window.MIRA_DATA.setModulePermission(req.profile_id, req.module_key, req.action_key, true).then(function () { return true; });
      }
      apply.then(function (applied) {
        return api("resolve_access_request", { p_id: b.dataset.id, p_approve: ok }).then(function () {
          say(!ok ? "Solicitud rechazada. Se avisó al solicitante." : applied ? "Aprobada y permiso aplicado. Se avisó al solicitante." : "Aprobada. Aplica el cambio de rol en el módulo Permisos.", "ok");
          toast("Solicitud " + (ok ? "aprobada" : "rechazada"), "Se notificó al solicitante.");
          setTimeout(loadPending, 2500);
        });
      }).catch(function (er) {
        act.innerHTML = '<span class="nx-pend-state err">No se pudo completar: ' + esc((er && er.message) || "error de conexión") + '</span><button type="button" class="nx-btn" data-retry>Reintentar</button>';
        act.querySelector("[data-retry]").addEventListener("click", loadPending);
      });
    });
    body.innerHTML = ""; body.appendChild(pendBox); body.appendChild(histBox);
    body = histBox; body.innerHTML = '<p class="nx-empty">Cargando notificaciones…</p>'; loadPending();
    api("list_my_notifications", { p_limit: 50 }).then(function (rows) {
      notifRows = rows || []; render(); markSeen(); updateNotifDot();
      if (notifRows.some(function (r) { return !r.read_at; })) api("mark_notifications_read").catch(function () {});
    }).catch(function () { body.innerHTML = '<p class="nx-empty">No fue posible cargar las notificaciones. Revisa tu conexión.</p>'; });
  }

  /* ---------- notificaciones del servidor ---------- */
  var fastT = 0, busy = false;
  function fastPoll() {
    if (!available || document.hidden || busy || !win || !win.classList.contains("nx-appwin-teams")) return;
    busy = true;
    api("list_conversations").then(function (c) { convos = c || []; updateBadge(); renderList($("#nxTSearch") ? $("#nxTSearch").value : ""); if (thread.other) return refreshThread(); }).catch(function () {}).then(function () { busy = false; });
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { poll(); fastPoll(); } });
  function poll() {
    if (!available) return;
    api("list_my_notifications", { p_limit: 20 }).then(function (rows) {
      notifRows = rows || []; updateNotifDot();
      var fresh = (rows || []).filter(function (r) { return !r.read_at && !seen[r.id]; }).reverse();
      fresh.forEach(function (r) { seen[r.id] = 1; if (window.MiraNexus && window.MiraNexus.notify) window.MiraNexus.notify(r.title, r.body, r.kind === "request" ? "warn" : "info"); });
      if (fresh.length) api("mark_notifications_read").catch(function () {});
    }).catch(function () {});
    api("list_conversations").then(function (c) { convos = c || []; updateBadge(); renderList($("#nxTSearch") ? $("#nxTSearch").value : ""); if (thread.other && win) refreshThread(); }).catch(function () {});
  }

  /* ---------- montaje en la barra ---------- */
  function mount() {
    var bar = $(".nx-topbar"); if (!bar || bar.dataset.acc) return; bar.dataset.acc = "1";
    var bell = $(".nx-bellwrap", bar); if (!bell) return;
    var w = document.createElement("div"); w.className = "nx-msgwrap";
    w.innerHTML = '<button type="button" class="nx-roundbtn nx-msg" aria-label="Mensajes">' + ico('<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>') + '<i class="nx-bell-dot nx-msg-dot" hidden></i></button>';
    bell.parentNode.insertBefore(w, bell);
    $(".nx-msg", w).addEventListener("click", openMessages);
    var menu = $(".nx-profmenu", bar), lo = $(".nx-pm-logout", bar);
    if (menu && lo) {
      var b = document.createElement("button"); b.type = "button"; b.className = "nx-pm-logout nx-pm-profile"; b.setAttribute("role", "menuitem");
      b.innerHTML = ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>') + "<span>Mi perfil y solicitudes</span>";
      b.addEventListener("click", function () { document.querySelectorAll(".nx-pop").forEach(function (p) { p.hidden = true; }); openProfile(); });
      menu.insertBefore(b, lo);
    }
  }
  function mountMobile() {
    var box = $(".mobile-ops-header-actions"); if (!box || box.dataset.acc) return; box.dataset.acc = "1";
    var exit = $(".mobile-ops-exit", box);
    [["Mi cuenta", '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', openProfile], ["Notificaciones", '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>', openNotifications], ["Mensajes", '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', openMessages]].forEach(function (d) {
      var b = document.createElement("button"); b.type = "button"; b.className = "mobile-ops-iconbtn"; b.setAttribute("aria-label", d[0]); b.innerHTML = ico(d[1]) + (d[0] === "Notificaciones" ? '<i class="nx-bell-dot nx-notif-dot-m" hidden></i>' : "");
      b.style.position = "relative";
      b.addEventListener("click", d[2]); box.insertBefore(b, exit);
    });
  }
  function start() {
    mount(); mountMobile();
    loadAccount().then(function () { var w = $(".nx-msgwrap"); if (w) w.hidden = !available; poll(); clearInterval(pollT); pollT = setInterval(poll, 15000); clearInterval(fastT); fastT = setInterval(fastPoll, 3000); });
  }
  window.addEventListener("mira:authenticated", function () { setTimeout(start, 600); });
  window.addEventListener("mira:signed-out", function () { clearInterval(pollT); closeWin(); account = null; available = null; seen = {}; });
  if (window.MIRA_CURRENT_USER) setTimeout(start, 800);
  window.MiraAccount = { openNotifications: openNotifications, openProfile: openProfile, openMessages: openMessages, showLock: showLock };
})();
