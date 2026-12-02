// Carrega os scripts do site no Node, na mesma ordem do index.html.
const path = require("path");
const RAIZ = path.resolve(__dirname, "..");
globalThis.window = undefined;
for (const f of ["motor/base-fatores.js", "motor/casos-demo.js", "motor/logo-relatorio.js", "motor/modelo-planilha.js", "motor/util.js", "motor/regras.js", "motor/leitura.js", "motor/ia-externa.js", "motor/planilha.js", "motor/relatorio.js", "motor/projeto.js"]) {
  try { require(path.join(RAIZ, f)); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
}
module.exports = { L: globalThis.LESP, RAIZ };
