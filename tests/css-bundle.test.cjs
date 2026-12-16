const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const { build } = require("../scripts/build-css.cjs");
test("mira-bundle.css está al día con sus fuentes (ejecuta: node scripts/build-css.cjs)", () => {
  assert.strictEqual(fs.readFileSync(path.join(__dirname, "..", "mira-bundle.css"), "utf8"), build());
});
