// Une los CSS de MIRA en un solo archivo (menos peticiones). Orden = orden de cascada original.
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const PARTS = ["mira-mobile-performance.css", "mira-nexus.css", "mira-mobile-nexus.css", "mira-identity.css"];
function build() {
  return "/* GENERADO por scripts/build-css.cjs — no editar. Fuentes: " + PARTS.join(", ") + " */\n" +
    PARTS.map(function (f) { return "/* ===== " + f + " ===== */\n" + fs.readFileSync(path.join(ROOT, f), "utf8"); }).join("\n");
}
if (require.main === module) { fs.writeFileSync(path.join(ROOT, "mira-bundle.css"), build()); console.log("mira-bundle.css", fs.statSync(path.join(ROOT, "mira-bundle.css")).size, "bytes"); }
module.exports = { build };
