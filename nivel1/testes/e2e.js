// Teste ponta a ponta no navegador (Chrome headless, Playwright) abrindo o site por file://.
// Uso: NODE_PATH=<pasta com playwright> node testes/e2e.js [pasta-das-capturas]
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const assert = require("assert/strict");
const RAIZ = path.resolve(__dirname, "..");
const AM = path.join(__dirname, "amostras");
const SAIDA = path.join(__dirname, "saida");
const CAP = path.resolve(process.argv[2] || path.join(SAIDA, "capturas"));
fs.mkdirSync(CAP, { recursive: true }); fs.mkdirSync(SAIDA, { recursive: true });
const URL0 = "file://" + path.join(RAIZ, "index.html");
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, "referencia", "resultados-python.json"), "utf8"));
const ORG = JSON.parse(fs.readFileSync(path.join(AM, "organizacao.json"), "utf8"));
const passos = [];
const ok = (m) => { passos.push(m); console.log("✔", m); };

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const page = await ctx.newPage();
  const erros = [], externas = [];
  page.on("pageerror", (e) => erros.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
  page.on("request", (r) => { if (!/^(file|data|blob):/.test(r.url())) externas.push(r.url()); });
  const foto = (nome, opts = {}) => opts.app ? page.locator("#app").screenshot({ path: path.join(CAP, nome) }) : page.screenshot({ path: path.join(CAP, nome), fullPage: opts.fullPage ?? false });
  const baixar = async (seletor, nome) => { const [d] = await Promise.all([page.waitForEvent("download"), page.click(seletor)]); const dest = path.join(SAIDA, nome); await d.saveAs(dest); return dest; };

  // 1. Início
  await page.goto(URL0);
  await page.waitForSelector("text=Começar um projeto");
  await foto("01-inicio.png", { fullPage: true });
  ok("Página inicial abre por file:// com formulário, abrir .json e 3 demonstrações");

  // 2. Demonstrações: as regras no navegador batem com o protótipo Python
  for (const id of ["campos-gerais", "vale-iguacu", "serra-do-mar"]) {
    await page.goto(`${URL0}?empresa=${id}&aba=pendencias`);
    await page.waitForSelector(".pend");
    const r = await page.evaluate(() => { const r = window.LESP_APP.estado.resultado; return { ids: r.pendencias.map((p) => p.id), totais: r.totais, bloqueios: r.bloqueios_abertos }; });
    const ref = REF.find((x) => x.empresa === id && Object.keys(x.decisoes || {}).length === 0 && !x.correcao);
    assert.deepEqual(r.ids, ref.resultado.pendencias.map((p) => p.id), id);
    assert.ok(Math.abs(r.totais.total_escopos_tco2e - ref.resultado.totais.total_escopos_tco2e) < 1e-9, id);
    assert.equal(r.bloqueios, ref.resultado.bloqueios_abertos);
    if (id === "campos-gerais") await foto("02-demo-campos-gerais-pendencias.png");
    ok(`Demo ${id}: ${r.ids.length} pendências e ${r.totais.total_escopos_tco2e.toFixed(3)} tCO2e, iguais ao protótipo Python`);
  }
  // decisão com justificativa na demo
  await page.goto(`${URL0}?empresa=campos-gerais&aba=pendencias`);
  const card = page.locator('.pend[data-id="eletricidade:2025-06"]');
  await card.locator("button", { hasText: "Adotar o relatório anual" }).click();
  await page.waitForSelector("text=justificativa");
  await card.locator("textarea").fill("Relatório anual da distribuidora confere com o medidor; fatura de junho ausente.");
  await card.locator("button", { hasText: "Adotar o relatório anual" }).click();
  await page.waitForSelector("text=Decisão registrada");
  const st = await page.evaluate(() => window.LESP_APP.estado.resultado.pendencias.find((p) => p.id === "eletricidade:2025-06").status);
  assert.equal(st, "corrigida");
  const refDec = REF.find((x) => x.empresa === "campos-gerais" && x.decisoes && x.decisoes["eletricidade:2025-06"]);
  await page.locator('.pend[data-id="unidade:EV-A-DIE-04"] textarea').fill("Conferido com o motorista: 1.200 L.");
  await page.locator('.pend[data-id="unidade:EV-A-DIE-04"] button', { hasText: "Lançar" }).click();
  const tot = await page.evaluate(() => window.LESP_APP.estado.resultado.totais.total_escopos_tco2e);
  assert.ok(Math.abs(tot - refDec.resultado.totais.total_escopos_tco2e) < 1e-9);
  await page.click('.pend[data-id="eletricidade:2025-06"]').catch(() => {});
  await page.click('button[role="tab"][data-aba="pendencias"]');
  await page.click("text=Todas");
  await foto("03-demo-decisao-registrada.png");
  ok("Demo: decisões exigem justificativa; com as 2 decisões o total recalculado bate com o Python");
  await page.click('button[role="tab"][data-aba="inventario"]');
  await foto("04-demo-inventario.png");

  // 3. Projeto real
  await page.goto(URL0);
  await page.fill("#f-razao_social", ORG.razao_social);
  await page.fill("#f-cnpj", "45.678.912/0001-56");
  await page.fill("#f-funcionarios", String(ORG.funcionarios));
  await page.click("text=Criar projeto");
  await page.waitForSelector(".campo.invalido");
  await foto("05-cnpj-invalido.png");
  ok("CNPJ com dígito verificador errado é recusado");
  await page.fill("#f-cnpj", ORG.cnpj);
  await page.click("text=Criar projeto");
  await page.waitForSelector("text=Arraste aqui");
  await page.setInputFiles("#entradaEvid", ["fatura_energia_2025-01.pdf", "fatura_energia_2025-02.pdf", "nota_glp_2025-03.pdf", "NFe_12345_diesel_2025-05.xml", "fatura_digitalizada_2025-04.pdf", "foto_fatura_2025-03.png"].map((f) => path.join(AM, f)));
  await page.waitForSelector("text=leitura(s) sem IA concluída(s)", { timeout: 30000 });
  const evs = await page.evaluate(() => window.LESP_APP.estado.projeto.evidencias.map((e) => [e.arquivo, e.metodo_leitura, e.quantidade, e.aguardando_ia || false]));
  assert.equal(evs.length, 6);
  assert.deepEqual(evs.filter((e) => e[3]).map((e) => e[0]).sort(), ["fatura_digitalizada_2025-04.pdf", "foto_fatura_2025-03.png"]);
  assert.ok(evs.some((e) => e[0].endsWith(".xml") && e[1] === "xml" && e[2] === 850));
  assert.ok(evs.some((e) => e[0] === "fatura_energia_2025-01.pdf" && e[1] === "texto_pdf" && e[2] === 18500));
  await foto("06-evidencias-lidas.png", { app: true });
  ok("Upload: 3 PDFs com texto e 1 XML NF-e lidos sem IA; PDF digitalizado e foto viraram «Copiar pedido»");

  // 4. Copiar pedido
  await page.click('button[role="tab"][data-aba="leitura"]');
  await page.click("#btnCopiar");
  await page.waitForSelector("text=Pedido copiado");
  const pedido = await page.evaluate(() => navigator.clipboard.readText().catch(() => document.querySelector("#textoPedido").value));
  assert.ok(pedido.includes("foto_fatura_2025-03.png") && pedido.includes("fatura_digitalizada_2025-04.pdf") && pedido.includes("arquivo\ttipo\tcnpj"));
  await page.selectOption("#origemLeitura", "gemini_utfpr");
  await page.fill("#ferramentaIA", "Gemini 3 Flash (NotebookLM, conta UTFPR)");
  const tsv = ["arquivo\ttipo\tcnpj\tnumero_documento\tperiodo_inicio\tperiodo_fim\tano\tmes\tcombustivel\tuso\tquantidade\tunidade\tconfianca\ttrecho_fonte\tobservacao",
    `foto_fatura_2025-03.png\tfatura_energia\t${ORG.cnpj}\tFAT-2025-03-7783\t2025-03-01\t2025-03-31\t2025\t3\t\t\t19300\tkWh\t0.8\tFATURA DE ENERGIA - MARCO/2025 - 19.300 kWh\t`,
    `fatura_digitalizada_2025-04.pdf\tfatura_energia\t${ORG.cnpj}\tFAT-2025-04-7784\t2025-04-01\t2025-04-30\t2025\t4\t\t\t18.750\tkWh\t0.75\tConsumo 18.750 kWh\t`,
    "linha_ruim.pdf\tfatura\t\t\t\t\t2025\t13\t\t\tdez\tkWh\t\t\t"].join("\n");
  await page.fill("#tabelaColada", tsv);
  await foto("07-copiar-pedido.png", { app: true });
  await page.click("#btnImportar");
  await page.waitForSelector(".resultadoimport");
  await foto("08-tabela-importada.png", { app: true });
  const depois = await page.evaluate(() => { const p = window.LESP_APP.estado.projeto; return { pend: p.evidencias.filter((e) => e.aguardando_ia).length, ia: p.evidencias.filter((e) => e.metodo_leitura === "ia_externa").length, n: p.evidencias.length }; });
  assert.deepEqual(depois, { pend: 0, ia: 2, n: 6 });
  assert.ok(await page.locator(".resultadoimport .erro", { hasText: "Linha 4" }).count());
  ok("Copiar pedido: pedido copiado; tabela colada importada (2 linhas) e linha inválida recusada com motivo");

  // 5. Pendências: decidir todas com justificativa
  await page.click('button[role="tab"][data-aba="pendencias"]');
  await foto("09-pendencias-projeto.png", { app: true });
  const titulos = await page.locator(".pend h3").allTextContents();
  assert.ok(titulos.filter((t) => t === "Leitura por IA externa – revisar").length === 2);
  await page.fill("#revisor", "Revisora Hipotética");
  for (let i = 0; i < 30; i++) {
    const aberta = page.locator(".pend.s-aberta").first();
    if (!(await aberta.count())) break;
    await aberta.locator("textarea").fill("Conferido no documento original pela revisora (teste automatizado).");
    await aberta.locator("button", { hasText: /^Aceitar$/ }).click();
  }
  const bloq = await page.evaluate(() => window.LESP_APP.estado.resultado.bloqueios_abertos);
  assert.equal(bloq, 0);
  ok(`Pendências decididas com justificativa: ${titulos.length}, incluindo 2 «Leitura por IA externa – revisar»`);

  // 6. Exportar
  await page.click('button[role="tab"][data-aba="exportar"]');
  await page.fill("#nomeAprov", "Revisora Hipotética");
  await page.check("#confirmo");
  await page.click("button:has-text('Registrar revisão humana')");
  await page.waitForSelector("text=Revisão registrada por", { timeout: 8000 }).catch(async (e) => { console.log(await page.evaluate(() => [window.LESP_APP.estado.erro, window.LESP_APP.estado.aviso])); await foto("falha.png", { fullPage: true }); throw e; });
  const xlsx = await baixar("#expPlanilha", "e2e-planilha.xlsx");
  const rel = await baixar("#expRelatorio", "e2e-relatorio.html");
  const decl = await baixar("#expDeclaracao", "e2e-declaracao-ia.html");
  const dossie = await baixar("#expDossie", "e2e-dossie.zip");
  const json = await baixar("text=Salvar projeto (.json)", "e2e-projeto.json");
  await foto("10-exportar.png", { app: true });
  assert.ok(fs.statSync(xlsx).size > 100000 && fs.statSync(dossie).size > 100000);
  const dtxt = fs.readFileSync(decl, "utf8");
  assert.ok(dtxt.includes("Gemini 3 Flash (NotebookLM, conta UTFPR)") && dtxt.includes("3.004"));
  fs.writeFileSync(path.join(SAIDA, "e2e-planilha.json"), JSON.stringify({ celulas: await page.evaluate(() => window.LESP.pacoteCelulas(window.LESP_APP.estado.projeto.organizacao, window.LESP_APP.estado.resultado, window.LESP_APP.estado.projeto.aprovacao)) }));
  ok("Exportes baixados: planilha .xlsx, relatório, declaração de IA (com a ferramenta usada), dossiê .zip e projeto .json");

  // 7. Reabrir o .json salvo
  await page.goto(URL0);
  await page.setInputFiles("#abrirJson", json);
  await page.waitForSelector(".faixa");
  const reaberto = await page.evaluate(() => { const p = window.LESP_APP.estado.projeto; return { n: p.evidencias.length, h: p.historico.length, ap: Boolean(p.aprovacao) }; });
  const salvo = JSON.parse(fs.readFileSync(json, "utf8"));
  assert.deepEqual(reaberto, { n: salvo.evidencias.length, h: salvo.historico.length, ap: true });
  ok("Projeto .json reaberto com evidências, decisões, histórico e revisão humana");

  // 8. Relatório (impresso em PDF) e celular
  const relPage = await ctx.newPage();
  await relPage.goto("file://" + rel);
  await relPage.screenshot({ path: path.join(CAP, "11-relatorio-rastreabilidade.png"), fullPage: false });
  await relPage.pdf({ path: path.join(CAP, "relatorio-rastreabilidade-amostra.pdf"), format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" } });
  ok("Relatório de rastreabilidade abre e imprime em PDF");
  const cel = await ctx.newPage();
  await cel.setViewportSize({ width: 390, height: 844 });
  await cel.goto(`${URL0}?empresa=vale-iguacu&aba=pendencias`);
  await cel.waitForSelector(".pend");
  await cel.screenshot({ path: path.join(CAP, "12-celular-demo.png") });
  await page.goto(`${URL0}`);
  await page.click('[data-go="como-usar"]');
  await page.waitForTimeout(600);
  await page.locator("#como-usar").screenshot({ path: path.join(CAP, "13-como-usar.png") });
  await page.locator("#creditos").screenshot({ path: path.join(CAP, "14-creditos.png") });

  assert.deepEqual(externas, [], "requisições externas: " + externas.join(", "));
  ok("Nenhuma requisição de rede fora de file://, data: e blob:");
  const errosReais = erros.filter((e) => !/favicon/.test(e));
  assert.deepEqual(errosReais, []);
  ok("Sem erros de JavaScript no console");
  await browser.close();
  fs.writeFileSync(path.join(SAIDA, "e2e-resultado.txt"), passos.map((p) => "✔ " + p).join("\n") + "\n");
  console.log(`\n${passos.length} verificações OK`);
})().catch((e) => { console.error("✖", e); process.exit(1); });
