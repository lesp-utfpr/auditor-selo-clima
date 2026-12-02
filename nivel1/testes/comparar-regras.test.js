const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { L, RAIZ } = require("./carregar");
const refs = JSON.parse(fs.readFileSync(path.join(RAIZ, "testes/referencia/resultados-python.json"), "utf8"));

function perto(a, b, msg) {
  if (a === null || b === null) return assert.equal(a, b, msg);
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: ${a} != ${b}`);
}

for (const ref of refs) {
  const nome = `${ref.empresa}${ref.com_correcao ? " + correção" : ""} decisões=${Object.keys(ref.decisoes).join(",") || "nenhuma"}`;
  test(`motor JS = motor Python · ${nome}`, () => {
    const caso = globalThis.LESP_CASOS.casos.find((c) => c.organizacao.id === ref.empresa);
    let evs = JSON.parse(JSON.stringify(caso.evidencias));
    if (ref.com_correcao) evs = evs.concat(JSON.parse(JSON.stringify(globalThis.LESP_CASOS.correcoes[ref.empresa])));
    const r = L.montar(caso.organizacao, evs, ref.decisoes);
    const py = ref.resultado;
    assert.deepEqual(r.pendencias.map((p) => p.id), py.pendencias.map((p) => p.id), "ordem e ids das pendências");
    r.pendencias.forEach((p, i) => {
      const q = py.pendencias[i];
      for (const k of ["codigo", "severidade", "titulo", "descricao", "status", "bloqueia_definitivo"]) assert.equal(p[k], q[k], `${p.id}.${k}`);
      assert.deepEqual(p.evidencias, q.evidencias, `${p.id}.evidencias`);
      assert.deepEqual(p.celulas, q.celulas, `${p.id}.celulas`);
      assert.deepEqual(p.opcoes, q.opcoes, `${p.id}.opcoes`);
    });
    for (const k of Object.keys(py.totais)) {
      if (typeof py.totais[k] === "number") perto(r.totais[k], py.totais[k], `totais.${k}`);
      else assert.equal(r.totais[k], py.totais[k], `totais.${k}`);
    }
    assert.deepEqual(Object.keys(r.entradas_declaracao).sort(), Object.keys(py.entradas_declaracao).sort(), "células de entrada");
    for (const k of Object.keys(py.entradas_declaracao)) perto(r.entradas_declaracao[k], py.entradas_declaracao[k], `entrada ${k}`);
    assert.equal(r.linhas.length, py.linhas.length);
    r.linhas.forEach((l, i) => {
      const q = py.linhas[i];
      assert.equal(l.celula, q.celula); perto(l.quantidade, q.quantidade, `${l.celula}.q`); perto(l.tco2e, q.tco2e, `${l.celula}.t`);
      assert.deepEqual(l.fontes, q.fontes, `${l.celula}.fontes`);
      assert.deepEqual(l.fatores.map((f) => [f.celula, f.valor, f.papel]), q.fatores.map((f) => [f.celula, f.valor, f.papel]));
      assert.equal(l.alerta, q.alerta);
    });
    r.meses_energia.forEach((m, i) => {
      const q = py.meses_energia[i];
      for (const k of ["mes", "celula", "fonte_adotada", "fator_celula"]) assert.equal(m[k], q[k], `mês ${i + 1}.${k}`);
      for (const k of ["kwh_fatura", "kwh_relatorio", "quantidade", "tco2e", "fator_tco2_mwh"]) perto(m[k], q[k], `mês ${i + 1}.${k}`);
    });
    assert.equal(r.bloqueios_abertos, py.bloqueios_abertos, "bloqueios");
    assert.deepEqual(r.certificado, py.certificado, "certificado");
  });
}
