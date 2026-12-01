const app = document.querySelector("#app");
const MODO_ESTATICO = document.documentElement.getAttribute("data-modo") === "estatico";
const estado = { sessao: null, aba: "pendencias", empresas: [], erro: "", sessoesLocais: {} };

function el(tag, attrs = {}, filhos = []) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(attrs)) {
    if (chave === "class") no.className = valor;
    else if (chave === "style" && typeof valor === "string") no.setAttribute("style", valor);
    else if (chave.startsWith("on") && typeof valor === "function") no.addEventListener(chave.slice(2), valor);
    else if (valor !== null && valor !== undefined) no.setAttribute(chave, valor);
  }
  for (const filho of filhos) {
    no.append(filho instanceof Node ? filho : document.createTextNode(String(filho)));
  }
  return no;
}

function texto(tag, valor, attrs) {
  return el(tag, attrs, [valor]);
}

function numero(valor, casas = 2) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return "—";
  return Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas });
}

function clonar(objeto) {
  return JSON.parse(JSON.stringify(objeto));
}

function statusPacote(sessao) {
  if (sessao.aprovada_em) return "revisado";
  if ((sessao.pendencias || []).some((item) => item.severidade === "critica" && item.status === "aberta")) {
    return "rascunho";
  }
  return "pronto_para_revisao_final";
}

function recalcularBloqueios(sessao) {
  sessao.bloqueios_abertos = (sessao.pendencias || []).filter(
    (item) => item.bloqueia_definitivo && item.status === "aberta",
  ).length;
  sessao.status_dossie = statusPacote(sessao);
}

function apiEstatico(url, opcoes = {}) {
  const metodo = (opcoes.method || "GET").toUpperCase();
  if (typeof DADOS === "undefined") {
    throw new Error("Os dados de demonstração não foram carregados.");
  }
  if (url === "/api/empresas") {
    return { empresas: DADOS.empresas, provedor: "mock" };
  }
  if (metodo === "POST" && url === "/api/sessoes") {
    const corpo = JSON.parse(opcoes.body || "{}");
    const modelo = DADOS.sessoes[corpo.empresa_id];
    if (!modelo) throw new Error("Empresa hipotética não encontrada.");
    const sessao = clonar(modelo);
    sessao.sessao_id = `local-${corpo.empresa_id}-${Date.now().toString(36)}`;
    sessao.aprovada_em = null;
    sessao.provedor = "mock";
    recalcularBloqueios(sessao);
    estado.sessoesLocais[sessao.sessao_id] = sessao;
    return clonar(sessao);
  }
  const partes = url.match(/^\/api\/sessoes\/([^/]+)(?:\/(decisao|aprovacao|evidencias))?$/);
  if (!partes) throw new Error("Recurso indisponível nesta versão estática.");
  const sessao = estado.sessoesLocais[partes[1]];
  if (!sessao) throw new Error("Sessão não encontrada.");
  const acao = partes[2];
  if (!acao) return clonar(sessao);
  if (acao === "decisao" && metodo === "POST") {
    const corpo = JSON.parse(opcoes.body || "{}");
    const item = sessao.pendencias.find((p) => p.id === corpo.pendencia_id);
    if (!item) throw new Error("Pendência não encontrada.");
    item.status = corpo.status;
    if (item.opcoes) {
      for (const opcao of item.opcoes) opcao.adotada = Boolean(corpo.opcao) && opcao.id === corpo.opcao;
    }
    sessao.aprovada_em = null;
    recalcularBloqueios(sessao);
    return clonar(sessao);
  }
  if (acao === "aprovacao" && metodo === "POST") {
    const corpo = JSON.parse(opcoes.body || "{}");
    if (!corpo.confirmo) throw new Error("A aprovação humana precisa ser confirmada.");
    if (sessao.bloqueios_abertos) throw new Error("Ainda há pendências bloqueantes em aberto.");
    const agora = new Date();
    const iso = agora.toISOString().replace("T", " ").slice(0, 16);
    sessao.aprovada_em = `${iso} UTC`;
    sessao.status_dossie = "revisado";
    return clonar(sessao);
  }
  if (acao === "evidencias") {
    throw new Error("Nesta versão estática para GitHub Pages, a demonstração usa só as evidências hipotéticas já embutidas. O envio de arquivos novos fica no protótipo completo (serviço FastAPI).");
  }
  throw new Error("Recurso indisponível nesta versão estática.");
}

async function api(url, opcoes) {
  if (MODO_ESTATICO) {
    return apiEstatico(url, opcoes);
  }
  const resposta = await fetch(url, opcoes);
  if (!resposta.ok) {
    let detalhe = resposta.statusText;
    try {
      const corpo = await resposta.json();
      detalhe = corpo.detail || detalhe;
    } catch (_erro) {
      /* a resposta nem sempre é JSON */
    }
    throw new Error(detalhe);
  }
  const tipo = resposta.headers.get("content-type") || "";
  if (tipo.includes("application/json")) return resposta.json();
  return resposta;
}

function hrefEvidencia(item) {
  const empresa = estado.sessao.organizacao.id;
  const arquivo = encodeURIComponent(item.arquivo);
  return MODO_ESTATICO ? `exemplos/${empresa}/${arquivo}` : `/exemplos/${empresa}/${arquivo}`;
}

function hrefExportes() {
  if (!MODO_ESTATICO) {
    const id = estado.sessao.sessao_id;
    return {
      planilha: `/api/sessoes/${id}/planilha.xlsx`,
      html: `/api/sessoes/${id}/relatorio.html`,
      pdf: `/api/sessoes/${id}/relatorio.pdf`,
      zip: `/api/sessoes/${id}/dossie.zip`,
    };
  }
  const empresa = estado.sessao.organizacao.id;
  const base = `exportes/${empresa}`;
  return {
    planilha: `${base}/Planilha_Inscricao_rascunho.xlsx`,
    html: `${base}/Relatorio_Rastreabilidade.html`,
    pdf: `${base}/Relatorio_Rastreabilidade.pdf`,
    zip: `${base}/dossie_selo_clima.zip`,
  };
}

function sincronizarUrl() {
  const params = new URLSearchParams();
  if (estado.sessao) {
    params.set("empresa", estado.sessao.organizacao.id);
    if (estado.aba) params.set("aba", estado.aba);
  }
  const qs = params.toString();
  const proximo = qs ? `${location.pathname}?${qs}` : location.pathname;
  history.replaceState({}, "", proximo);
}

function marcarNavegacao(destino) {
  document.querySelectorAll(".modbar .navbtn").forEach((botao) => {
    botao.setAttribute("aria-current", botao.getAttribute("data-go") === destino ? "true" : "false");
  });
}

function irPara(destino) {
  if (destino === "inicio") {
    estado.sessao = null;
    estado.erro = "";
    estado.aba = "pendencias";
    sincronizarUrl();
    desenhar();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (destino === "creditos") {
    marcarNavegacao("creditos");
    document.querySelector("#creditos")?.scrollIntoView({ behavior: "smooth" });
  }
}

function desenharErro() {
  if (!estado.erro) return null;
  return texto("p", estado.erro, { class: "erro", role: "alert" });
}

function desenharInicio() {
  const raiz = el("section", {}, [
    texto("p", "Este protótipo lê evidências da declaração simplificada, calcula com os fatores da planilha da SEDEST e separa o que ainda precisa de uma pessoa. Nada entra como número definitivo sem essa revisão.", { class: "intro" }),
  ]);
  const passos = el("div", { class: "passos" }, [
    passo("1", "Evidências", "Faturas, notas de combustível, relatório anual e I-REC."),
    passo("2", "Leitura", "Esquema com quantidade, período, unidade e confiança. Sem chave, vale o modo offline."),
    passo("3", "Auditoria", "Período, CNPJ, unidade, duplicidade, meses faltantes, I-REC e o limiar de 10.000 tCO2e."),
    passo("4", "Saídas", "Planilha oficial, relatório linha a linha e dossiê com os nomes do termo."),
  ]);
  const cards = el("div", { class: "cards" });
  for (const empresa of estado.empresas) {
    const cartao = el("article", { class: "card" }, [
      texto("p", empresa.municipio, { class: "meta" }),
      texto("h2", empresa.razao_social),
      texto("p", empresa.caso),
      texto("p", empresa.resumo),
      texto("p", `${empresa.pendencias} pendências · ${numero(empresa.total_tco2e)} tCO2e nos Escopos I e II`, { class: "meta" }),
      el("button", { type: "button", onclick: () => abrir(empresa.id) }, ["Abrir demonstração"]),
    ]);
    cards.append(cartao);
  }
  raiz.append(passos, cards);
  return raiz;
}

function passo(indice, titulo, descricao) {
  return el("article", { class: "passo" }, [texto("strong", `${indice}. ${titulo}`), texto("p", descricao)]);
}

function desenharSessao() {
  const sessao = estado.sessao;
  const org = sessao.organizacao;
  const totais = sessao.totais;
  const raiz = el("section");
  const faixa = el("div", { class: "faixa" }, [
    el("div", {}, [
      texto("p", `${org.municipio}/PR · CNPJ ${org.cnpj}`, { class: "meta" }),
      texto("h2", org.razao_social),
      texto("p", org.caso),
    ]),
    el("div", { class: "chips" }, [
      texto("span", `Escopo I ${numero(totais.escopo1_tco2e)} t`, { class: "chip" }),
      texto("span", `Escopo II ${numero(totais.escopo2_tco2e)} t`, { class: "chip" }),
      texto("span", `I+II ${numero(totais.total_escopos_tco2e)} t`, { class: totais.limiar_excedido ? "chip alerta" : "chip ok" }),
      texto("span", sessao.aprovada_em ? `Revisada em ${sessao.aprovada_em}` : `${sessao.status_dossie || "rascunho"} · ${sessao.bloqueios_abertos} bloqueios`, { class: "chip" }),
    ]),
  ]);
  const abas = el("div", { class: "abas", role: "tablist" });
  for (const [id, rotulo] of [
    ["pendencias", "Pendências"],
    ["inventario", "Inventário"],
    ["evidencias", "Evidências"],
    ["exportar", "Exportar"],
  ]) {
    abas.append(el("button", {
      type: "button",
      role: "tab",
      "aria-selected": estado.aba === id ? "true" : "false",
      onclick: () => { estado.aba = id; sincronizarUrl(); desenhar(); },
    }, [rotulo]));
  }
  const painel = el("div", { class: "painel" });
  if (estado.aba === "pendencias") painel.append(desenharPendencias());
  if (estado.aba === "inventario") painel.append(desenharInventario());
  if (estado.aba === "evidencias") painel.append(desenharEvidencias());
  if (estado.aba === "exportar") painel.append(desenharExportar());
  raiz.append(faixa, abas, painel);
  return raiz;
}

function desenharPendencias() {
  const bloco = el("div", { class: "grade" });
  if (!estado.sessao.pendencias.length) {
    bloco.append(texto("p", "Nenhuma pendência nesta versão."));
    return bloco;
  }
  for (const item of estado.sessao.pendencias) {
    const acoes = el("div", { class: "acoes" });
    for (const opcao of item.opcoes) {
      const status = ["relatorio", "lancar_como_unidade_oficial", "lancar_mesmo_assim"].includes(opcao.id) ? "corrigida" : "aceita_pelo_humano";
      acoes.append(el("button", {
        type: "button",
        class: opcao.adotada ? "primario" : "secundario",
        onclick: () => decidir(item.id, status, opcao.id),
      }, [opcao.rotulo]));
    }
    if (item.status !== "aceita_pelo_humano") {
      acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir(item.id, "aceita_pelo_humano", null) }, ["Aceitar"]));
    }
    if (item.status !== "rejeitada_pelo_humano") {
      acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir(item.id, "rejeitada_pelo_humano", null) }, ["Rejeitar"]));
    }
    if (item.status !== "aberta") {
      acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir(item.id, "aberta", null) }, ["Reabrir"]));
    }
    bloco.append(el("article", { class: "pend" }, [
      el("header", {}, [
        texto("span", item.severidade, { class: `tag ${item.severidade}` }),
        texto("code", item.codigo),
        texto("span", rotuloStatus(item.status), { class: "meta" }),
      ]),
      texto("h3", item.titulo),
      texto("p", item.descricao),
      acoes,
    ]));
  }
  return bloco;
}

function desenharInventario() {
  const bloco = el("div");
  const totais = estado.sessao.totais;
  bloco.append(texto("p", `Biogênico, fora do limiar: ${numero(totais.biogenico_tco2e)} tCO2. A célula Z17 da planilha soma esse valor ao total e chega a ${numero(totais.total_planilha_tco2e)} tCO2e. Fatores ${estado.sessao.fatores_versao}.`, { class: "meta" }));
  const tabela = el("table", {}, [
    el("thead", {}, [el("tr", {}, ["Quadro", "Item", "Célula", "Quantidade", "tCO2e"].map((t) => texto("th", t)))]),
  ]);
  const corpo = el("tbody");
  for (const linha of estado.sessao.linhas) {
    corpo.append(el("tr", {}, [
      texto("td", linha.quadro),
      texto("td", linha.rotulo),
      texto("td", linha.celula),
      texto("td", `${numero(linha.quantidade, 4)} ${linha.unidade || ""}`, { class: "num" }),
      texto("td", numero(linha.tco2e, 4), { class: "num" }),
    ]));
  }
  tabela.append(corpo);
  const energia = el("table");
  energia.append(el("thead", {}, [el("tr", {}, ["Mês", "Célula", "Fatura", "Relatório", "Proposta", "Fator SIN"].map((t) => texto("th", t)))]));
  const corpoEnergia = el("tbody");
  for (const mes of estado.sessao.meses_energia) {
    corpoEnergia.append(el("tr", {}, [
      texto("td", mes.nome),
      texto("td", mes.celula),
      texto("td", numero(mes.kwh_fatura, 0), { class: "num" }),
      texto("td", numero(mes.kwh_relatorio, 0), { class: "num" }),
      texto("td", numero(mes.quantidade, 0), { class: "num" }),
      texto("td", `${numero(mes.fator_tco2_mwh, 4)} t/MWh`, { class: "num" }),
    ]));
  }
  energia.append(corpoEnergia);
  bloco.append(texto("h3", "Combustíveis"), tabela, texto("h3", "Eletricidade"), energia);
  return bloco;
}

function desenharEvidencias() {
  const bloco = el("div");
  if (MODO_ESTATICO) {
    bloco.append(texto("p", "Nesta versão estática, as evidências hipotéticas já vêm no pacote e podem ser abertas abaixo. O envio de arquivos novos permanece no protótipo completo, com o serviço FastAPI.", { class: "meta" }));
  } else {
    const formulario = el("form", { class: "acoes", onsubmit: enviar });
    const entrada = el("input", { type: "file", name: "arquivo", accept: ".pdf,.png,.jpg,.jpeg,.webp" });
    formulario.append(entrada, el("button", { type: "submit", class: "primario" }, ["Enviar evidência"]));
    bloco.append(texto("p", "No modo offline, os PDFs de exemplo são reconhecidos pelo código impresso no rodapé. Um arquivo desconhecido vira pendência e não entra na soma.", { class: "meta" }), formulario);
  }
  const grade = el("div", { class: "grade" });
  for (const item of estado.sessao.evidencias) {
    const campos = [
      texto("p", `${rotuloTipo(item.tipo)} · confiança ${numero(item.confianca, 2)}`, { class: "meta" }),
      item.quantidade != null ? texto("p", `${numero(item.quantidade, 4)} ${item.unidade || ""} ${item.combustivel || ""}`) : null,
      item.cnpj ? texto("p", `CNPJ ${item.cnpj}`) : null,
      el("a", { href: hrefEvidencia(item), class: "arquivo", target: "_blank" }, [item.arquivo]),
      el("div", { class: "barra" }, [el("span", { style: `width:${Math.round(item.confianca * 100)}%` })]),
    ].filter(Boolean);
    grade.append(el("article", { class: "evid" }, campos));
  }
  bloco.append(grade);
  return bloco;
}

function rotuloStatus(status) {
  return {
    aberta: "aberta",
    aceita_pelo_humano: "aceita pelo humano",
    rejeitada_pelo_humano: "rejeitada pelo humano",
    corrigida: "corrigida",
  }[status] || status;
}

function rotuloTipo(tipo) {
  return {
    fatura_energia: "Fatura de energia",
    nota_combustivel: "Nota de combustível",
    relatorio_anual_energia: "Relatório anual",
    irec: "I-REC",
    cartao_cnpj: "Cartão CNPJ",
    instrucao_interna: "Instrução interna",
    memoria_calculo: "Memória de cálculo",
    recarga_gas: "Recarga de gás",
    outro: "Não reconhecido",
  }[tipo] || tipo;
}

function desenharExportar() {
  const linksHref = hrefExportes();
  const bloco = el("div", {}, [
    texto("h3", "Arquivos desta sessão"),
    texto("p", "A planilha recebida aqui é o modelo oficial. Só as células de entrada foram alteradas; as fórmulas continuam as da SEDEST. O rascunho pode ser baixado com pendências abertas e deixa isso escrito nas observações."),
  ]);
  if (MODO_ESTATICO) {
    bloco.append(texto("p", "Os arquivos abaixo são o rascunho inicial de cada caso, gerado com o motor do protótipo. Decisões tomadas nesta página ficam só neste navegador e não reconstroem a planilha.", { class: "meta" }));
  }
  const links = el("div", { class: "exportes" }, [
    el("a", { class: "primario", href: linksHref.planilha }, ["Baixar planilha"]),
    el("a", { class: "secundario", href: linksHref.html, target: "_blank" }, ["Relatório HTML"]),
    el("a", { class: "secundario", href: linksHref.pdf }, ["Relatório PDF"]),
    el("a", { class: "secundario", href: linksHref.zip }, ["Dossiê .zip"]),
  ]);
  const caixa = el("input", { type: "checkbox", id: "confirmo" });
  const confirmar = el("button", { type: "button", class: "primario", onclick: () => consolidar(caixa.checked) }, ["Registrar aprovação humana"]);
  bloco.append(
    links,
    texto("h3", "Versão revisada"),
    texto("p", "A versão revisada só é marcada quando não restam pendências de severidade alta ou média. Aceitar registra que uma pessoa viu o problema. Dispensar registra que a pendência não se sustenta."),
    el("label", { class: "confirma" }, [caixa, texto("span", "Confirmo que uma pessoa revisou as pendências desta sessão de demonstração.")]),
    confirmar,
    el("p", {}, [el("button", { type: "button", class: "secundario", onclick: () => { estado.sessao = null; sincronizarUrl(); desenhar(); } }, ["Voltar aos três casos"])]),
  );
  return bloco;
}

async function abrir(empresaId) {
  estado.erro = "";
  app.replaceChildren(texto("p", "Lendo as evidências hipotéticas…", { class: "carregando" }));
  try {
    estado.sessao = await api("/api/sessoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ empresa_id: empresaId }),
    });
    estado.aba = new URLSearchParams(location.search).get("aba") || "pendencias";
    sincronizarUrl();
  } catch (erro) {
    estado.erro = erro.message;
  }
  desenhar();
}

async function decidir(id, status, opcao) {
  estado.erro = "";
  try {
    estado.sessao = await api(`/api/sessoes/${estado.sessao.sessao_id}/decisao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pendencia_id: id, status, opcao }),
    });
  } catch (erro) {
    estado.erro = erro.message;
  }
  desenhar();
}

async function consolidar(confirmado) {
  estado.erro = "";
  if (!confirmado) {
    estado.erro = "Marque a confirmação da revisão humana antes de consolidar.";
    desenhar();
    return;
  }
  try {
    estado.sessao = await api(`/api/sessoes/${estado.sessao.sessao_id}/aprovacao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmo: true }),
    });
  } catch (erro) {
    estado.erro = erro.message;
  }
  desenhar();
}

async function enviar(evento) {
  evento.preventDefault();
  const entrada = evento.target.arquivo;
  if (!entrada.files.length) return;
  const dados = new FormData();
  dados.append("arquivo", entrada.files[0]);
  estado.erro = "";
  try {
    estado.sessao = await api(`/api/sessoes/${estado.sessao.sessao_id}/evidencias`, { method: "POST", body: dados });
  } catch (erro) {
    estado.erro = erro.message;
  }
  desenhar();
}

function desenhar() {
  const provedor = document.querySelector("#provedor");
  const nomeProvedor = (estado.sessao && estado.sessao.provedor) || "mock";
  if (provedor) provedor.textContent = nomeProvedor === "mock" ? "modo offline" : `provedor ${nomeProvedor}`;
  const miolo = estado.sessao ? desenharSessao() : desenharInicio();
  const erro = desenharErro();
  app.replaceChildren(...[erro, miolo].filter(Boolean));
  marcarNavegacao(estado.sessao ? "inicio" : "inicio");
}

function temaAtual() {
  const gravado = document.documentElement.getAttribute("data-theme");
  if (gravado === "dark" || gravado === "light") return gravado;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  try { localStorage.setItem("lesp-auditor-tema", tema); } catch (_erro) { /* navegação privada */ }
}

function iniciarTema() {
  try {
    const gravado = localStorage.getItem("lesp-auditor-tema");
    if (gravado === "dark" || gravado === "light") aplicarTema(gravado);
  } catch (_erro) { /* ok */ }
  const botao = document.querySelector("#themeBtn");
  if (botao) {
    botao.addEventListener("click", () => aplicarTema(temaAtual() === "dark" ? "light" : "dark"));
  }
}

function iniciarNavegacao() {
  document.querySelectorAll("[data-go]").forEach((botao) => {
    botao.addEventListener("click", () => irPara(botao.getAttribute("data-go")));
  });
}

async function iniciar() {
  iniciarTema();
  iniciarNavegacao();
  try {
    const corpo = await api("/api/empresas");
    estado.empresas = corpo.empresas;
    const pedido = new URLSearchParams(location.search).get("empresa");
    if (pedido) await abrir(pedido);
    else desenhar();
  } catch (erro) {
    estado.erro = erro.message;
    desenhar();
  }
}

iniciar();
