import { MIRA_DATA } from "./mira-data.js?v=20261127-data-unified-1";

const TOKEN_KEY = "miraParticipantAccessToken";
const TOKEN_EXPIRY_KEY = "miraParticipantAccessTokenExpiresAt";
const PIN_SALT_HEX = "29a690124de6919817cc26c444b99359";
const PIN_ITERATIONS = 310000;

const $ = id => document.getElementById(id);
const menu = $("miraQuickModules");
const toggle = $("miraQuickModulesToggle");
const panel = $("miraQuickModulesPanel");
const pinGate = $("miraModulePinGate");
const pinInput = $("miraModulePin");
const pinSubmit = $("miraModulePinSubmit");
const pinStatus = $("miraModulePinStatus");
const registerButton = $("miraQuickRegisterParticipantBtn");
const lockButton = $("miraQuickModulesLockBtn");

if (!menu || !toggle || !panel || !pinGate || !pinInput || !pinSubmit || !registerButton || !lockButton) {
  console.warn("[MIRA módulos] No se encontró la estructura completa del menú.");
} else {
  let authorized = Boolean(sessionStorage.getItem(TOKEN_KEY) && Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY)) > Date.now());
  let verifying = false;

  function setStatus(message, kind = "error") {
    pinStatus.textContent = message;
    pinStatus.dataset.kind = kind;
    pinStatus.hidden = !message;
  }

  function syncAuthorization() {
    authorized = Boolean(sessionStorage.getItem(TOKEN_KEY) && Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY)) > Date.now());
    if (!authorized) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
      sessionStorage.removeItem("miraParticipantAuthJwt");
    }
    renderAuthorization();
  }

  function renderAuthorization() {
    registerButton.disabled = !authorized;
    registerButton.setAttribute("aria-disabled", String(!authorized));
    registerButton.classList.toggle("is-locked", !authorized);
    registerButton.querySelector("small").textContent = authorized
      ? "PIN validado · token temporal"
      : "Requiere PIN de autorización";
    lockButton.hidden = !authorized;
    const testigos = $("miraQuickTestigosBtn");
    if (testigos) {
      testigos.disabled = true;
      testigos.setAttribute("aria-disabled", "true");
      testigos.classList.add("is-locked");
      testigos.querySelector("small").textContent = "En renovación · Acceso bloqueado";
    }
  }

  const isMobileMenu = () => window.matchMedia("(max-width: 600px)").matches;

  function updateMobileMenuLabel(open) {
    toggle.setAttribute("aria-expanded", String(open));
    const icon = toggle.querySelector(".mira-quick-toggle-icon");
    const label = toggle.querySelector("span:last-child");
    if (icon) icon.textContent = open ? "←" : "☰";
    if (label) label.textContent = "Módulos";
  }

  const pinBackdrop = document.createElement("div");
  pinBackdrop.className = "mira-pin-backdrop";
  pinBackdrop.hidden = true;
  document.body.appendChild(pinBackdrop);
  document.body.appendChild(pinGate); // fuera del menú: así se centra y queda por encima del fondo
  function dismissPinGate() {
    // Cerrar el PIN sin autorizar también cierra el menú: si no, queda una capa vacía encima de la portada.
    hidePinGate();
    syncAuthorization();
    if (!authorized) {
      menu.classList.remove("is-mobile-open");
      if (isMobileMenu()) menu.classList.add("hidden"); // si no, la capa fija cubre la portada y bloquea los toques
      panel.classList.add("hidden");
      updateMobileMenuLabel(false);
    }
  }
  pinBackdrop.addEventListener("click", () => dismissPinGate());
  const pinClose = document.getElementById("miraModulePinClose");
  if (pinClose) pinClose.addEventListener("click", () => dismissPinGate());
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !pinGate.hidden) dismissPinGate();
  });

  function showPinGate() {
    pinGate.hidden = false;
    pinBackdrop.hidden = false;
    if (isMobileMenu()) panel.classList.add("hidden");
    pinInput.value = "";
    setStatus("");
    window.setTimeout(() => pinInput.focus(), 40);
  }

  function hidePinGate() {
    pinGate.hidden = true;
    pinBackdrop.hidden = true;
    pinInput.value = "";
    setStatus("");
  }

  function lockAuthorization(message = "La autorización quedó bloqueada.") {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
    sessionStorage.removeItem("miraParticipantAuthJwt");
    authorized = false;
    renderAuthorization();
    hidePinGate();
    setStatus(message, "success");
  }

  function hexToBytes(hex) {
    return new Uint8Array(hex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
  }

  async function derivePinVerifier(pin) {
    if (!/^\d{10}$/.test(pin)) throw new Error("El PIN debe contener exactamente 10 dígitos.");
    if (!globalThis.crypto?.subtle) throw new Error("La verificación segura requiere HTTPS o localhost.");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: hexToBytes(PIN_SALT_HEX), iterations: PIN_ITERATIONS, hash: "SHA-256" },
      key, 256
    );
    return [...new Uint8Array(bits)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function authorize() {
    if (verifying) return;
    verifying = true;
    pinSubmit.disabled = true;
    pinSubmit.textContent = "Verificando…";
    try {
      setStatus("Verificando autorización…", "success");
      const verifier = await derivePinVerifier(pinInput.value.trim());
      const result = await MIRA_DATA.verifyParticipantAccessPin(verifier);
      if (result?.status === "invalid") {
        const left = Number(result.attempts_left);
        throw new Error(`El PIN es incorrecto.${Number.isFinite(left) ? ` Te quedan ${left} intento${left === 1 ? "" : "s"}.` : ""}`);
      }
      if (result?.status === "locked") {
        const mins = Math.max(1, Math.ceil(Number(result.retry_after_seconds || 900) / 60));
        throw new Error(`Demasiados intentos. Espera ${mins} minuto${mins === 1 ? "" : "s"} antes de intentar nuevamente.`);
      }
      if (result?.status !== "ok" || !result?.access_token) {
        throw new Error("No fue posible validar el PIN.");
      }
      sessionStorage.setItem(TOKEN_KEY, result.access_token);
      sessionStorage.setItem(TOKEN_EXPIRY_KEY, String(Date.now() + Number(result.expires_in || 2700) * 1000));
      authorized = true;
      renderAuthorization();
      hidePinGate();
      menu.classList.remove("hidden");
      panel.classList.remove("hidden");
      if (isMobileMenu()) menu.classList.add("is-mobile-open");
      updateMobileMenuLabel(true);
    } catch (error) {
      let msg = String(error?.message || "").replace(/^\[Neon Data API[^\]]*\]\s*/, "").trim();
      if (/c[oó]digo de acceso no es correcto/i.test(msg)) msg = "El PIN es incorrecto. Verifica los 10 dígitos e intenta de nuevo.";
      else if (/invalid origin|origin/i.test(msg)) msg = "Este sitio no está autorizado para iniciar sesión desde esta dirección. Abre la plataforma desde el enlace oficial de GitHub Pages.";
      else if (/failed to fetch|networkerror|load failed/i.test(msg)) msg = "Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
      else if (/no est[aá] configurado/i.test(msg)) msg = "El acceso por PIN no está habilitado en este momento. Contacta al administrador.";
      setStatus(msg || "No fue posible validar el PIN.");
    } finally {
      verifying = false;
      pinSubmit.disabled = false;
      pinSubmit.textContent = "Autorizar módulos";
    }
  }

  // app.js conserva el control original de apertura/cierre del panel.
  // Este listener en captura solo prepara la autorización y no duplica el toggle.
  toggle.addEventListener("click", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const mobile = isMobileMenu();
    // Menú "abierto" pero vacío (sin PIN visible ni panel): se trata como cerrado y se vuelve a abrir.
    const emptyOpen = mobile && menu.classList.contains("is-mobile-open") && pinGate.hidden && panel.classList.contains("hidden");
    const opening = mobile
      ? (emptyOpen || !menu.classList.contains("is-mobile-open"))
      : panel.classList.contains("hidden");
    if (!opening) {
      menu.classList.remove("is-mobile-open");
      if (mobile && document.body.classList.contains("mira-mobile-public-landing")) menu.classList.add("hidden");
      panel.classList.add("hidden");
      hidePinGate();
      updateMobileMenuLabel(false);
      return;
    }
    if (mobile) menu.classList.add("is-mobile-open");
    updateMobileMenuLabel(true);
    syncAuthorization();
    if (authorized) {
      hidePinGate();
      panel.classList.remove("hidden");
    } else {
      panel.classList.add("hidden");
      showPinGate();
    }
  }, true);

  pinSubmit.addEventListener("click", authorize);
  pinInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      authorize();
    }
    if (event.key === "Escape") dismissPinGate();
  });

  registerButton.addEventListener("click", () => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!authorized || !token || Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY)) <= Date.now()) {
      authorized = false;
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
      sessionStorage.removeItem("miraParticipantAuthJwt");
      renderAuthorization();
      showPinGate();
      return;
    }
    // Conserva el destino de regreso en la entrada actual del historial.
    // Así el botón Atrás del navegador también restaura el menú sin pedir otro PIN.
    history.replaceState({miraReturnToModules:true}, "", "index.html?openModules=1");
    menu.classList.remove("is-mobile-open");
    menu.classList.add("hidden");
    panel.classList.add("hidden");
    updateMobileMenuLabel(false);
    window.location.assign("actividad.html?v=20261125-participant-guard-3");
  });

  lockButton.addEventListener("click", () => {
    lockAuthorization();
    if (isMobileMenu() && menu.classList.contains("is-mobile-open")) {
      panel.classList.add("hidden");
      showPinGate();
    }
  });
  document.addEventListener("mira:signed-out", () => {
    // El PIN de participantes es independiente de la sesión PMU. Si el navegador
    // está regresando a Módulos, no cerrar ni borrar su autorización temporal.
    syncAuthorization();
    const returningToModules =
      new URLSearchParams(window.location.search).get("openModules") === "1" ||
      history.state?.miraReturnToModules === true;
    if (returningToModules) return;
    menu.classList.remove("is-mobile-open");
    panel.classList.add("hidden");
    menu.classList.add("hidden");
    updateMobileMenuLabel(false);
  });
  window.addEventListener("pagehide", () => {
    // sessionStorage se conserva entre páginas de la misma pestaña y se elimina al cerrar la pestaña.
  });

  renderAuthorization();
  window.addEventListener("pageshow", syncAuthorization);
  window.addEventListener("focus", syncAuthorization);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncAuthorization(); });

  function restoreModulesFromNavigation() {
    const returnToModules = new URLSearchParams(window.location.search).get("openModules") === "1";
    if (!returnToModules) return;
    menu.classList.remove("hidden");
    if (isMobileMenu()) menu.classList.add("is-mobile-open");
    updateMobileMenuLabel(true);
    syncAuthorization();
    if (authorized) {
      hidePinGate();
      panel.classList.remove("hidden");
    } else {
      panel.classList.add("hidden");
      showPinGate();
    }
    history.replaceState({...history.state, miraReturnToModules:true}, "", window.location.pathname);
  }
  restoreModulesFromNavigation();
  window.addEventListener("pageshow", restoreModulesFromNavigation);
}
window.__miraQuickReady = true;
window.dispatchEvent(new Event("mira:quick-ready"));
