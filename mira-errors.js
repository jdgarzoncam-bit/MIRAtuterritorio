/* Traduce errores de Neon Auth a mensajes accionables. «Invalid origin» significa que la página se abrió
   desde una dirección (origen) que Neon Auth no tiene en su lista de orígenes de confianza. */
(function () {
  "use strict";
  var TRUSTED = "https://jdgarzoncam-bit.github.io";
  function isOriginError(e) {
    var s = e ? [e.message, e.code, e.error && e.error.message].join(" ") : "";
    return /invalid[ _]origin|invalid[ _]redirect|origin.*not.*(allowed|trusted)|INVALID_ORIGIN/i.test(s);
  }
  function message(e, fallback) {
    if (isOriginError(e)) {
      var here = location.origin === "null" ? location.protocol + "//" : location.origin;
      return "Esta dirección (" + here + ") no está autorizada para iniciar sesión. Abre la plataforma desde " + TRUSTED + "/MIRAtuterritorio/ o pide al administrador que registre esta dirección como origen de confianza en Neon Auth.";
    }
    var raw = e && e.message ? String(e.message).replace(/^\[Neon Data API[^\]]*\]\s*/, "") : "";
    return raw || fallback || "No fue posible completar la operación.";
  }
  window.miraAuthMessage = message;
  window.miraIsOriginError = isOriginError;
})();
