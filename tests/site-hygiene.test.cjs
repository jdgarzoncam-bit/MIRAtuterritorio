const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

// El portal de actividades es público (sin sesión): lo que llega de la base de datos
// nunca debe interpretarse como HTML.
test("el portal público de actividades no inyecta datos en innerHTML", () => {
  const portal = read("activity-portal.js");
  assert.doesNotMatch(portal, /innerHTML\s*=[^;]*\$\{/, "no se debe interpolar en innerHTML");
  assert.doesNotMatch(portal, /innerHTML\s*=[^;]*activit/i, "las actividades no se pintan con innerHTML");
  assert.match(portal, /new Option\(/, "las opciones deben crearse con la API del DOM");
});

// Detecta archivos locales mal escritos o borrados que dejarían una página rota en producción.
test("todas las referencias locales de scripts, estilos y datos existen", () => {
  const sources = fs
    .readdirSync(root)
    .filter((name) => /\.(html|js)$/.test(name))
    .map((name) => ({ name, text: read(name) }));
  const missing = [];
  const attr = /(?:src|href)=["']([^"'#?]+\.(?:js|css|json|geojson|html|png|jpe?g|svg|ico|webmanifest))/g;
  const dyn = /(?:fetch|import)\(?\s*["'](\.?\/?[\w./-]+\.(?:json|geojson|js))/g;
  for (const { name, text } of sources) {
    for (const re of [attr, dyn]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const ref = m[1];
        if (/^(https?:)?\/\//.test(ref) || ref.startsWith("data:")) continue;
        if (!fs.existsSync(path.join(root, ref.replace(/^\.?\//, "")))) missing.push(`${name} -> ${ref}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

// Un ZIP con una copia antigua del proyecto no debe volver a versionarse.
test("no se versionan copias empaquetadas del proyecto", () => {
  const ignore = read(".gitignore");
  assert.match(ignore, /MIRAtuterritorio-preview-/);
  const tracked = fs.readdirSync(root).filter((n) => /^MIRAtuterritorio-preview-/.test(n));
  assert.deepEqual(tracked, []);
});

// La URL de Neon Auth / Data API y la versión del cliente de autenticación están repetidas en varios
// archivos. Si una se desalinea, una página puede hablar con otra base de datos o con otra versión.
test("todos los archivos usan el mismo endpoint de Neon y la misma versión del cliente de autenticación", () => {
  const files = fs.readdirSync(root).filter((n) => /\.(html|js)$/.test(n));
  const hosts = new Set();
  const esm = new Set();
  for (const name of files) {
    const text = read(name);
    for (const m of text.matchAll(/https:\/\/(ep-[a-z0-9-]+)\.(?:neonauth|apirest)\./g)) hosts.add(m[1]);
    for (const m of text.matchAll(/https:\/\/esm\.sh\/@neondatabase\/auth@[^"'` )]+/g)) esm.add(m[0]);
  }
  assert.equal(hosts.size, 1, "endpoints distintos: " + [...hosts].join(", "));
  assert.equal(esm.size, 1, "versiones distintas del cliente: " + [...esm].join(", "));
});

// Todas las páginas deben pedir la misma versión de style.css para no mezclar hojas viejas en caché.
test("todas las páginas piden la misma versión de style.css", () => {
  const versions = new Set();
  for (const name of fs.readdirSync(root).filter((n) => n.endsWith(".html"))) {
    const m = read(name).match(/href="style\.css\?v=([^"]+)"/);
    if (m) versions.add(m[1]);
  }
  assert.equal(versions.size, 1, "versiones de style.css: " + [...versions].join(", "));
});

// Regresión: mira-mobile-performance.css forzaba display:grid en .mobile-ops-back, lo que dejaba el botón
// «Módulos» visible y superpuesto en la portada pública.
test("el botón Módulos móvil solo se muestra con .is-visible", () => {
  const css = read("mira-mobile-performance.css");
  assert.doesNotMatch(css, /\.mobile-ops-back\s*\{[^}]*display\s*:\s*(grid|flex|block)/, "no forzar display en .mobile-ops-back");
});

// Regresión: el carrusel móvil apilaba 7 tarjetas con backdrop-filter y sombras grandes (jank).
test("las tarjetas del carrusel móvil no usan backdrop-filter", () => {
  const css = read("mira-mobile-performance.css");
  assert.match(css, /\.mobile-ops-card\s*\{[^}]*backdrop-filter:\s*none/);
});

// Regresión: el mismo listener de mira:pmu-ready estaba registrado dos veces.
test("mobile-operations.js registra una sola vez el listener de mira:pmu-ready", () => {
  const js = read("mobile-operations.js");
  assert.equal((js.match(/addEventListener\('mira:pmu-ready'/g) || []).length, 1);
});

// Regresión: la transición de la barra lateral tenía 0,82 s con rebote y animaba border-radius.
test("la barra lateral no usa transiciones de 0,82 s con rebote", () => {
  const css = read("style.css");
  assert.doesNotMatch(css, /cubic-bezier\(\.22,\s*1\.35,\s*\.36,\s*1\)/);
});

// MIRA NEXUS: el sistema de diseño debe ser autocontenido, accesible y conservar el acceso existente.
test("mira-nexus.css es autocontenido y respeta accesibilidad y movimiento reducido", () => {
  const css = read("mira-nexus.css");
  assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/, "sin fuentes ni recursos remotos");
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@supports\s*\(\(backdrop-filter/, "debe haber respaldo sin backdrop-filter");
  assert.doesNotMatch(css, /transition:\s*all\b/, "sin transition: all");
  for (const token of ["#080D18", "#101827", "#17243A", "#23354E", "#61D9FF", "#829BFF", "#A78BFA", "#55D6A0"]) {
    assert.ok(css.toUpperCase().includes(token), "falta el token " + token);
  }
  const html = read("index.html");
  assert.match(html, /mira-nexus\.css\?v=/);
  assert.match(html, /mira-nexus\.js\?v=/);
});

test("el rediseño del acceso conserva los ids que usa la autenticación", () => {
  const html = read("index.html");
  for (const id of ["adminCardContainer", "adminLoginFormInline", "username", "password", "loginBtn", "loginError", "forgotPasswordBtn", "createUserBtn", "cancelAdminInlineBtn", "closePasswordRecoveryBtn"]) {
    assert.match(html, new RegExp(`id="${id}"`), "falta #" + id);
  }
});

test("la paleta de comandos no define permisos propios: solo activa accesos ya visibles", () => {
  const js = read("mira-nexus.js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/openAdminPermissionsBtn/g, "").replace(/"[^"\n]*"/g, '""');
  assert.doesNotMatch(js, /\b(isAdmin|hasPermission|userRole|currentRole|canAccess|permisos?|permissions?)\b/i, "no debe codificar permisos en JavaScript");
  assert.match(js, /visible\(/);
  assert.match(js, /\.click\(\)/);
});

test("los módulos NEXUS cargados existen y la barra superior no define permisos", () => {
  const html = read("index.html");
  for (const f of ["mira-table.js", "mira-charts.js", "mira-schema-viewer.js", "mira-nexus.js"]) assert.match(html, new RegExp(f.replace(".", "\\.")));
  const js = read("mira-nexus.js");
  assert.match(js, /nx-topbar/);
  assert.match(js, /pmu-neomorphic/);
});

test("las páginas de cuenta cargan el sistema NEXUS y el traductor de errores de origen", () => {
  for (const name of ["registro-usuario.html", "reset-password.html", "actividad.html"]) assert.match(read(name), /mira-nexus\.css/, name);
  for (const name of ["index.html", "registro-usuario.html", "reset-password.html"]) assert.match(read(name), /mira-errors\.js/, name);
  const errs = read("mira-errors.js");
  assert.match(errs, /invalid\[ _\]origin/i);
  // El mensaje no debe sugerir debilitar la seguridad: solo orienta a la dirección oficial.
  assert.doesNotMatch(errs, /allow_localhost|trusted_origins\s*[:=]/);
});

test("el explorador de Base de datos general pagina en servidor con tamaño de página seleccionable", () => {
  const app = read("app.js");
  assert.match(app, /databasePageSize/);
  assert.match(app, /limit:size\+1,offset:page\*size/);
  assert.doesNotMatch(app, /listExplorerRows\([^)]*limit:26,offset:page\*25/);
});
