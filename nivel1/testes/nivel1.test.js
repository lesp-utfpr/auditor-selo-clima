// Testes do Nível 1: leitura sem IA (PDF com texto, XML NF-e), «Copiar pedido» e importação, projeto, planilha.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { L, RAIZ } = require("./carregar");
// Mesmos arquivos de vendor/ que o site usa; o worker roda na thread principal, como no file://.
const pdfjs = require(path.join(RAIZ, "vendor/pdf.min.js"));
globalThis.pdfjsWorker = require(path.join(RAIZ, "vendor/pdf.worker.min.js"));
const JSZip = require(path.join(RAIZ, "vendor/jszip.min.js"));
const AM = path.join(__dirname, "amostras");
const ORG = Object.assign(JSON.parse(fs.readFileSync(path.join(AM, "organizacao.json"), "utf8")), { ano_base: 2025 });
const arq = (nome) => ({ name: nome, bytes: new Uint8Array(fs.readFileSync(path.join(AM, nome))) });

test("CNPJ: dígitos verificadores", () => {
  assert.equal(L.cnpjValido("45.678.912/0001-55"), true);
  assert.equal(L.cnpjValido("45.678.912/0001-56"), false);
  assert.equal(L.cnpjValido("11.111.111/1111-11"), false);
  assert.equal(L.cnpjValido("11.222.333/0001-81"), true);
  const e = L.validarOrganizacao({ razao_social: "X", cnpj: "45.678.912/0001-56", ano_base: 2025, funcionarios: 3 });
  assert.ok(e.cnpj);
  assert.deepEqual(L.validarOrganizacao(ORG), {});
});

test("PDF com texto: fatura e nota lidas sem IA", async () => {
  const [f] = await L.lerArquivo(arq("fatura_energia_2025-01.pdf"), ORG, { pdfjs });
  assert.equal(f.tipo, "fatura_energia"); assert.equal(f.metodo_leitura, "texto_pdf");
  assert.equal(f.quantidade, 18500); assert.equal(f.unidade, "kWh"); assert.equal(f.mes, 1); assert.equal(f.ano, 2025);
  assert.equal(f.cnpj, "45.678.912/0001-55"); assert.equal(f.numero_documento, "FAT-2025-01-7781");
  assert.ok(f.confianca >= L.CONFIANCA_MINIMA);
  const [n] = await L.lerArquivo(arq("nota_glp_2025-03.pdf"), ORG, { pdfjs });
  assert.equal(n.tipo, "nota_combustivel"); assert.equal(n.quantidade, 1200); assert.equal(n.unidade, "kg"); assert.equal(n.uso, "estacionario");
  assert.match(n.combustivel, /GLP/);
});

test("PDF sem texto (digitalizado) e imagem viram pendência para «Copiar pedido»", async () => {
  const [d] = await L.lerArquivo(arq("fatura_digitalizada_2025-04.pdf"), ORG, { pdfjs });
  assert.equal(d.aguardando_ia, true); assert.equal(d.metodo_leitura, "sem_texto"); assert.equal(d.tipo, "outro");
  const [i] = await L.lerArquivo(arq("foto_fatura_2025-03.png"), ORG, { pdfjs });
  assert.equal(i.aguardando_ia, true);
  const r = L.montar(ORG, [d, i], {});
  assert.ok(r.pendencias.length >= 1);
});

test("XML de NF-e: item de combustível lido, item não combustível ignorado", async () => {
  const evs = await L.lerArquivo(arq("NFe_12345_diesel_2025-05.xml"), ORG, { codigo: "EV-X" });
  assert.equal(evs.length, 1);
  const e = evs[0];
  assert.equal(e.metodo_leitura, "xml"); assert.equal(e.tipo, "nota_combustivel");
  assert.equal(e.quantidade, 850); assert.equal(e.unidade, "L"); assert.equal(e.cnpj, "45.678.912/0001-55");
  assert.equal(e.numero_documento, "NF-e 12345 série 1"); assert.equal(e.mes, 5); assert.equal(e.ano, 2025);
  assert.match(e.combustivel, /[Dd]iesel/); assert.equal(e.uso, null);
  assert.match(e.observacao, /41250511444777000161550010000123451000123459/);
});

test("PDFs dos 3 casos de demonstração: leitura igual ao catálogo", async () => {
  let total = 0;
  for (const c of globalThis.LESP_CASOS.casos) {
    for (const ev of c.evidencias) {
      const p = path.join(RAIZ, "exemplos", c.organizacao.id, ev.arquivo);
      if (!fs.existsSync(p)) continue;
      const [lido] = await L.lerArquivo({ name: ev.arquivo, bytes: new Uint8Array(fs.readFileSync(p)) }, c.organizacao, { pdfjs, codigo: ev.codigo });
      for (const k of ["tipo", "cnpj", "numero_documento", "ano", "mes", "combustivel", "uso"]) assert.deepEqual(lido[k] ?? null, ev[k] ?? null, `${ev.arquivo} ${k}`);
      if (ev.tipo !== "relatorio_anual_energia" && ev.quantidade !== null && ev.quantidade !== undefined) assert.equal(lido.quantidade, ev.quantidade, `${ev.arquivo} quantidade`);
      total++;
    }
  }
  assert.ok(total >= 50, `só ${total} PDFs`);
});

test("Copiar pedido: pedido com cabeçalho fixo e arquivos", () => {
  const p = L.gerarPedido(ORG, ["foto_fatura_2025-03.png"]);
  assert.ok(p.includes(L.COLUNAS_TABELA.join("\t")));
  assert.ok(p.includes("foto_fatura_2025-03.png")); assert.ok(p.includes("45.678.912/0001-55"));
});

const CAB = L.COLUNAS_TABELA.join("\t");
test("Importar tabela colada (TSV) com validação e marcação «leitura por IA externa – revisar»", () => {
  const tsv = [CAB,
    "foto_fatura_2025-03.png\tfatura_energia\t45.678.912/0001-55\tFAT-2025-03-7783\t2025-03-01\t2025-03-31\t2025\t3\t\t\t19300\tkWh\t0.8\tConsumo ativo 19.300 kWh\t",
    "x.pdf\tfatura\t\t\t\t\t2025\t13\t\t\tabc\tkWh\t\t\t",
  ].join("\n");
  const r = L.importarTabela(tsv, ORG, { origem: "gemini_utfpr", ferramenta: "Gemini (NotebookLM UTFPR)", data: "2026-12-01T10:00:00-03:00" });
  assert.equal(r.evidencias.length, 1);
  assert.equal(r.erros.length, 1); assert.match(r.erros[0], /Linha 3/); assert.match(r.erros[0], /tipo/); assert.match(r.erros[0], /quantidade/); assert.match(r.erros[0], /mês/);
  const e = r.evidencias[0];
  assert.equal(e.metodo_leitura, "ia_externa"); assert.equal(e.ferramenta_ia, "Gemini (NotebookLM UTFPR)");
  const res = L.montar(ORG, [Object.assign({ codigo: "EV-IA-1" }, e)], {});
  const p = res.pendencias.find((x) => x.codigo === "LEITURA_IA_EXTERNA");
  assert.ok(p, "pendência LEITURA_IA_EXTERNA"); assert.equal(p.titulo, "Leitura por IA externa – revisar"); assert.equal(p.severidade, "alta");
  assert.ok(res.bloqueios_abertos >= 1);
});

test("Importar tabela Markdown dentro de ``` e relatório anual agrupado por mês", () => {
  const md = "```\n| " + L.COLUNAS_TABELA.join(" | ") + " |\n|" + L.COLUNAS_TABELA.map(() => "---").join("|") + "|\n" +
    [1, 2, 3].map((m) => `| relatorio_2025.pdf | relatorio_anual_energia | 45.678.912/0001-55 | | | | 2025 | ${m} | | | ${18000 + m} | kWh | 0,9 | | |`).join("\n") + "\n```";
  const r = L.importarTabela(md, ORG, { origem: "manual" });
  assert.deepEqual(r.erros, []);
  assert.equal(r.evidencias.length, 1);
  const e = r.evidencias[0];
  assert.equal(e.metodo_leitura, "manual"); assert.equal(e.meses_kwh.length, 3); assert.equal(e.quantidade, 18001 + 18002 + 18003);
});

test("Importar: cabeçalho errado é recusado; CSV com ; aceito", () => {
  assert.ok(L.importarTabela("a\tb\n1\t2", ORG, {}).erros[0].includes("arquivo"));
  const csv = L.COLUNAS_TABELA.join(";") + "\nn.pdf;nota_combustivel;45.678.912/0001-55;NF 1;2025-06-01;2025-06-01;2025;6;Gasolina comum;frota;120,5;L;0.9;;";
  const r = L.importarTabela(csv, ORG, { origem: "chatgpt", ferramenta: "ChatGPT" });
  assert.deepEqual(r.erros, []); assert.equal(r.evidencias[0].quantidade, 120.5); assert.equal(r.evidencias[0].uso, "frota");
});

test("Projeto: decisões exigem justificativa e ficam no histórico; salvar e abrir .json", async () => {
  const p = L.novoProjeto(ORG);
  const lidas = [];
  for (const n of ["fatura_energia_2025-01.pdf", "fatura_energia_2025-02.pdf", "nota_glp_2025-03.pdf"]) lidas.push(...await L.lerArquivo(arq(n), ORG, { pdfjs }));
  lidas.push(...await L.lerArquivo(arq("foto_fatura_2025-03.png"), ORG, {}));
  L.adicionarEvidencias(p, lidas, { metodo: "texto_pdf" });
  let r = L.resultadoProjeto(p);
  const pendIA = p.evidencias.filter((e) => e.aguardando_ia);
  assert.equal(pendIA.length, 1);
  const imp = L.importarTabela(`${CAB}\nfoto_fatura_2025-03.png\tfatura_energia\t45.678.912/0001-55\tFAT-3\t2025-03-01\t2025-03-31\t2025\t3\t\t\t19300\tkWh\t0.8\t19.300 kWh\t`, ORG, { origem: "gemini_utfpr", ferramenta: "Gemini 3 (NotebookLM UTFPR)" });
  L.adicionarEvidencias(p, imp.evidencias, { metodo: "ia_externa", ferramenta: "Gemini 3 (NotebookLM UTFPR)", origem: "gemini_utfpr" });
  assert.equal(p.evidencias.filter((e) => e.aguardando_ia).length, 0, "pendente substituída");
  assert.equal(p.ias_usadas.length, 1);
  r = L.resultadoProjeto(p);
  const pia = r.pendencias.find((x) => x.codigo === "LEITURA_IA_EXTERNA");
  assert.throws(() => L.registrarDecisao(p, pia, "aceita_pelo_humano", null, "", "Ana"), /justificativa/);
  L.registrarDecisao(p, pia, "aceita_pelo_humano", null, "Conferido na fatura física de março: 19.300 kWh.", "Ana Revisora");
  r = L.resultadoProjeto(p);
  assert.equal(r.pendencias.find((x) => x.id === pia.id).status, "aceita_pelo_humano");
  const h = p.historico.find((x) => x.tipo === "decisao");
  assert.equal(h.justificativa, "Conferido na fatura física de março: 19.300 kWh."); assert.match(h.data, /^2\d{3}-\d\d-\d\dT.*[+-]\d\d:\d\d$/);
  const ev = p.evidencias.find((e) => e.numero_documento === "FAT-2025-02-7782");
  L.corrigirEvidencia(p, ev.codigo, { quantidade: "17.950" }, "Fatura refaturada pela distribuidora.", "Ana");
  assert.equal(p.evidencias.find((e) => e.codigo === ev.codigo).quantidade, 17950);
  const json = L.serializarProjeto(p);
  const q = L.carregarProjeto(json);
  assert.deepEqual(q, JSON.parse(json));
  assert.throws(() => L.carregarProjeto('{"formato":"outro"}'));
  const d = L.declaracaoIA(q);
  assert.match(d.texto, /Gemini 3 \(NotebookLM UTFPR\)/); assert.match(d.texto, /Portaria CNPq nº 3\.004/);
  const sem = L.declaracaoIA(L.novoProjeto(ORG));
  assert.match(sem.texto, /[Nn]enhuma ferramenta de IA/);
  const html = L.htmlRelatorio(q, L.resultadoProjeto(q));
  for (const s of ["Denilton da Conceição Fritz Junior", "315034/2026-2", "Comissão de Avaliação da SEDEST", "leitura por IA externa", "Conferido na fatura física"]) assert.ok(html.toLowerCase().includes(s.toLowerCase()), s);
  assert.ok(!/RN-028|logo-cnpq/i.test(html));
  fs.mkdirSync(path.join(__dirname, "saida"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "saida", "projeto-amostra.json"), json);
  fs.writeFileSync(path.join(__dirname, "saida", "relatorio-amostra.html"), html);
  fs.writeFileSync(path.join(__dirname, "saida", "planilha-amostra.xlsx"), await L.preencherPlanilha(q.organizacao, L.resultadoProjeto(q), null, { JSZip }));
});

test("Planilha oficial dos 3 casos gerada no Node (verificação com openpyxl em verificar_xlsx.py)", async () => {
  fs.mkdirSync(path.join(__dirname, "saida"), { recursive: true });
  const cenarios = { "campos-gerais": { "eletricidade:2025-06": { status: "corrigida", opcao: "relatorio" }, "unidade:EV-A-DIE-04": { status: "corrigida", opcao: "lancar_como_unidade_oficial" } },
    "vale-iguacu": {}, "serra-do-mar": { "mistura:C6": { status: "corrigida", opcao: "lancar_mesmo_assim" } } };
  for (const [id, dec] of Object.entries(cenarios)) {
    const p = L.projetoDemo(id);
    for (const sufixo of ["sem", "com"]) {
      p.decisoes = sufixo === "com" ? dec : {};
      const r = L.resultadoProjeto(p);
      const x = await L.preencherPlanilha(p.organizacao, r, null, { JSZip });
      assert.ok(x.length > 100000);
      fs.writeFileSync(path.join(__dirname, "saida", `${id}_${sufixo}.xlsx`), x);
      fs.writeFileSync(path.join(__dirname, "saida", `${id}_${sufixo}.json`), JSON.stringify({ organizacao: p.organizacao, celulas: L.pacoteCelulas(p.organizacao, r, null) }));
    }
  }
});
