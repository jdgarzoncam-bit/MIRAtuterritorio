/* MIRA — Botón "Módulos" de la portada pública.
   Se carga async ANTES de Leaflet para no depender de CDN lentos. Usa delegación de eventos,
   espera (con aviso visible) a que mira-quick-modules.js esté listo y, si algo falla, muestra el detalle. */
(function () {
  function notice(html, id, keep) {
    var old = document.getElementById(id); if (old) old.remove();
    var box = document.createElement("div"); box.id = id; box.setAttribute("role", "status");
    box.style.cssText = "position:fixed;left:16px;right:16px;bottom:24px;z-index:2147483000;background:#0F172A;color:#F8FAFF;border:1px solid #3B82F6;border-radius:16px;padding:16px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)";
    box.innerHTML = html; document.body.appendChild(box);
    if (!keep) setTimeout(function () { box.remove(); }, 4000);
    return box;
  }
  function openModules() {
    var menu = document.getElementById("miraQuickModules"), toggle = document.getElementById("miraQuickModulesToggle");
    if (!menu || !toggle) { notice("<strong>No se encontró el menú de módulos.</strong> Recarga la página.", "miraModulesFallback", true); return; }
    menu.classList.remove("hidden"); toggle.click();
    setTimeout(function () {
      var gate = document.getElementById("miraModulePinGate"), panel = document.getElementById("miraQuickModulesPanel");
      if ((gate && !gate.hidden) || (panel && !panel.classList.contains("hidden"))) return;
      var errs = (window.__miraErrors || []).slice(-3).join(" · ").replace(/</g, "&lt;");
      var box = notice("<strong>Los módulos no terminaron de cargar.</strong><br>Pulsa Recargar o vuelve a abrir el enlace." + (errs ? '<br><small style="opacity:.7">Detalle: ' + errs + "</small>" : "") + '<div style="margin-top:12px;display:flex;gap:8px"><button type="button" data-r style="min-height:44px;flex:1;border-radius:12px;border:0;background:#1D4ED8;color:#fff;font-weight:700">Recargar</button><button type="button" data-c style="min-height:44px;flex:1;border-radius:12px;border:1px solid #3B82F6;background:transparent;color:#F8FAFF">Cerrar</button></div>', "miraModulesFallback", true);
      box.querySelector("[data-r]").onclick = function () { location.reload(); };
      box.querySelector("[data-c]").onclick = function () { box.remove(); };
    }, 700);
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("#landingModulesBtn");
    if (!btn) return;
    e.preventDefault();
    if (window.__miraQuickReady) { openModules(); return; }
    // Aún cargando: avisar de inmediato y abrir en cuanto esté listo.
    notice("<strong>Cargando módulos…</strong><br>Se abrirá automáticamente en unos segundos.", "miraModulesLoading", true);
    var done = false;
    function go() { if (done) return; done = true; var l = document.getElementById("miraModulesLoading"); if (l) l.remove(); openModules(); }
    window.addEventListener("mira:quick-ready", go, { once: true });
    setTimeout(function () { if (!done) { done = true; var l = document.getElementById("miraModulesLoading"); if (l) l.remove(); notice("<strong>Los módulos tardan en cargar.</strong><br>Revisa tu conexión y recarga la página.", "miraModulesFallback", true); } }, 45000);
  });
})();
