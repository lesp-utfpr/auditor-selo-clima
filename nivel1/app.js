/* Auditor de evidências · Selo Clima Paraná · Nível 1 (sem servidor).
   Toda a leitura, auditoria, cálculo e exportação acontece neste navegador. */
(function () {
  "use strict";
  const L = window.LESP;
  const app = document.querySelector("#app");
  const ABAS = [["organizacao", "Organização"], ["evidencias", "Evidências"], ["leitura", "Copiar pedido"], ["pendencias", "Pendências"], ["inventario", "Inventário"], ["exportar", "Exportar"]];
  const estado = { projeto: null, resultado: null, aba: "pendencias", arquivos: {}, sujo: false, erro: "", aviso: "", revisor: "",
    editando: null, importacao: null, pedidoSel: null, lendo: false, filtro: "abertas" };

  // ---------- utilidades de DOM ----------
  function el(tag, attrs = {}, filhos = []) {
    const no = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") no.className = v;
      else if (k.startsWith("on") && typeof v === "function") no.addEventListener(k.slice(2), v);
      else if (k === "value") no.value = v;
      else if (k === "checked") no.checked = Boolean(v);
      else if (k === "html") no.innerHTML = v;
      else no.setAttribute(k, v === true ? "" : v);
    }
    for (const f of [].concat(filhos)) if (f !== null && f !== undefined && f !== false) no.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return no;
  }
  const t = (tag, txt, attrs) => el(tag, attrs, [txt]);
  const num = (v, c = 2) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }));

  function baixar(nome, dados, mime) {
    const blob = dados instanceof Blob ? dados : new Blob([dados], { type: mime || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: nome });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function copiar(texto, area) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (_e) {
      if (area) { area.focus(); area.select(); try { return document.execCommand("copy"); } catch (_e2) { return false; } }
      return false;
    }
  }
  function carregarScript(src) {
    return new Promise((ok, falha) => { const s = el("script", { src }); s.onload = ok; s.onerror = () => falha(new Error(`Não foi possível carregar ${src}`)); document.head.append(s); });
  }
  async function garantirPdfjs() {
    if (!window.pdfjsLib) await carregarScript("vendor/pdf.min.js");
    if (!window.pdfjsWorker) await carregarScript("vendor/pdf.worker.min.js");
  }
  async function garantirModelo() { if (!window.LESP_MODELO_XLSX) await carregarScript("motor/modelo-planilha.js"); }

  // ---------- estado ----------
  function recalcular() { estado.resultado = estado.projeto ? L.resultadoProjeto(estado.projeto) : null; }
  function mudou() { estado.sujo = !estado.projeto.demo; recalcular(); }
  function falhar(e) { estado.erro = e.message || String(e); estado.aviso = ""; desenhar(); }
  function avisar(msg) { estado.aviso = msg; estado.erro = ""; }

  function sincronizarUrl() {
    const ps = new URLSearchParams();
    if (estado.projeto) {
      if (estado.projeto.demo) ps.set("empresa", estado.projeto.demo);
      ps.set("aba", estado.aba);
    }
    const qs = ps.toString();
    history.replaceState({}, "", qs ? `${location.pathname}?${qs}` : location.pathname);
  }
  function abrirProjeto(p, aba) {
    estado.projeto = p; estado.arquivos = {}; estado.sujo = false; estado.erro = ""; estado.aviso = ""; estado.editando = null; estado.importacao = null;
    estado.revisor = p.revisor || p.organizacao.responsavel_nome || "";
    estado.aba = ABAS.some(([id]) => id === aba) ? aba : (p.evidencias.length ? "pendencias" : "evidencias");
    recalcular(); sincronizarUrl(); desenhar(); window.scrollTo({ top: 0 });
  }
  function fecharProjeto() {
    if (estado.sujo && !confirm("Há alterações não salvas no arquivo do projeto. Fechar mesmo assim?")) return;
    estado.projeto = null; estado.resultado = null; estado.sujo = false; estado.erro = ""; estado.aviso = "";
    sincronizarUrl(); desenhar();
  }
  function salvarProjeto() {
    const p = estado.projeto; p.revisor = estado.revisor || null;
    const nome = `projeto-selo-clima_${L.slugOrganizacao(p.organizacao.razao_social)}_${L.agora().slice(0, 10)}.json`;
    baixar(nome, L.serializarProjeto(p), "application/json");
    estado.sujo = false; avisar(`Projeto salvo como «${nome}». Guarde esse arquivo na pasta da organização; ele não fica no site.`); desenhar();
  }

  // ---------- telas ----------
  function desenharMensagens() {
    const out = [];
    if (estado.erro) out.push(t("p", estado.erro, { class: "erro", role: "alert" }));
    if (estado.aviso) out.push(t("p", estado.aviso, { class: "okmsg", role: "status" }));
    return out;
  }

  function desenharInicio() {
    const raiz = el("section", { class: "inicio" });
    raiz.append(el("p", { class: "intro", html: "Monte a <b>Declaração Simplificada (Escopos 1 e 2)</b> do Selo Clima Paraná com evidências conferidas: a ferramenta lê faturas e notas, aponta o que precisa de revisão e preenche a planilha oficial da SEDEST. <b>Tudo acontece neste navegador</b>: nenhum arquivo é enviado a servidor." }));
    const passos = el("div", { class: "passos" }, [
      passo("1", "Organização", "Razão social, CNPJ e número de funcionários. Ano-base 2025."),
      passo("2", "Evidências", "PDF com texto e XML de NF-e são lidos sem IA. O resto vai para «Copiar pedido»."),
      passo("3", "Revisão", "Cada pendência é aceita, corrigida ou rejeitada por uma pessoa, com justificativa."),
      passo("4", "Exportar", "Planilha oficial preenchida, relatório de rastreabilidade e declaração de uso de IA."),
    ]);
    raiz.append(passos);
    const acoes = el("div", { class: "cards" });
    acoes.append(desenharFormNovo());
    const entrada = el("input", { type: "file", accept: ".json,application/json", id: "abrirJson", class: "oculto",
      onchange: async (ev) => { const f = ev.target.files[0]; if (!f) return; try { abrirProjeto(L.carregarProjeto(await f.text())); avisar(`Projeto «${f.name}» aberto.`); desenhar(); } catch (e) { falhar(e); } } });
    acoes.append(el("article", { class: "card" }, [
      t("p", "Continuar", { class: "meta" }), t("h2", "Abrir projeto salvo"),
      t("p", "Abra o arquivo .json que você salvou da última vez. O progresso, as decisões e o histórico voltam exatamente como estavam."),
      t("p", "Os arquivos de evidência não ficam dentro do .json: para gerar o dossiê .zip com eles, carregue-os de novo na aba Evidências.", { class: "meta" }),
      entrada, el("label", { for: "abrirJson", class: "botao primario" }, ["Escolher arquivo .json"]),
    ]));
    raiz.append(acoes);
    raiz.append(t("h2", "Demonstração com três organizações hipotéticas", { class: "secao" }));
    const demos = el("div", { class: "cards" });
    for (const c of window.LESP_CASOS.casos) {
      const r = L.montar(c.organizacao, c.evidencias, {});
      demos.append(el("article", { class: "card" }, [
        t("p", `${c.organizacao.municipio} · dados fictícios`, { class: "meta" }), t("h2", c.organizacao.razao_social),
        t("p", c.organizacao.caso), t("p", c.organizacao.resumo),
        t("p", `${r.pendencias.length} pendências · ${num(r.totais.total_escopos_tco2e)} tCO2e nos Escopos 1 e 2`, { class: "meta" }),
        el("button", { type: "button", onclick: () => abrirProjeto(L.projetoDemo(c.organizacao.id), "pendencias") }, ["Abrir demonstração"]),
      ]));
    }
    raiz.append(demos);
    return raiz;
  }
  function passo(i, tit, d) { return el("article", { class: "passo" }, [t("strong", `${i}. ${tit}`), t("p", d)]); }

  function campo(rotulo, nome, attrs = {}, ajuda, erro) {
    const id = `f-${nome}`;
    const ctrl = attrs.tag === "select"
      ? el("select", { id, name: nome }, attrs.opcoes.map(([v, r]) => el("option", { value: v, selected: String(attrs.value ?? "") === String(v) ? "selected" : null }, [r])))
      : el("input", Object.assign({ id, name: nome }, attrs, { tag: null, opcoes: null }));
    return el("div", { class: `campo${erro ? " invalido" : ""}` }, [el("label", { for: id }, [rotulo]), ctrl, ajuda ? t("small", ajuda) : null, erro ? t("small", erro, { class: "msgerro" }) : null]);
  }

  function formOrganizacao(org, erros, aoEnviar, rotuloBotao) {
    const f = el("form", { class: "form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); aoEnviar(Object.fromEntries(new FormData(ev.target).entries())); } });
    f.append(
      campo("Razão social *", "razao_social", { value: org.razao_social || "", required: true, autocomplete: "organization" }, null, erros.razao_social),
      campo("CNPJ *", "cnpj", { value: org.cnpj || "", required: true, inputmode: "numeric", placeholder: "00.000.000/0000-00" }, "Conferimos os dígitos verificadores; não consultamos a Receita.", erros.cnpj),
      campo("Ano-base *", "ano_base", { tag: "select", value: org.ano_base || L.ANO_BASE, opcoes: [[L.ANO_BASE, `${L.ANO_BASE} (Selo Clima Paraná 2026)`]] }, null, erros.ano_base),
      campo("Nº de funcionários *", "funcionarios", { type: "number", min: "0", step: "1", value: org.funcionarios ?? "", required: true }, null, erros.funcionarios),
      el("details", { class: "mais" }, [el("summary", {}, ["Dados opcionais para a aba Informações Gerais da planilha"]), el("div", { class: "form" }, [
        campo("Município (PR)", "municipio", { value: org.municipio || "" }),
        campo("Endereço", "endereco", { value: org.endereco || "" }),
        campo("Número", "numero", { type: "number", value: org.numero ?? "" }),
        campo("CEP", "cep", { value: org.cep || "" }),
        campo("CNAE principal", "cnae", { value: org.cnae || "" }),
        campo("Receita anual (R$)", "receita", { type: "number", min: "0", value: org.receita ?? "" }, null, erros.receita),
        campo("Responsável pelo preenchimento", "responsavel_nome", { value: org.responsavel_nome || "" }),
        campo("E-mail do responsável", "responsavel_email", { type: "email", value: org.responsavel_email || "" }, null, erros.responsavel_email),
        campo("Telefone do responsável", "responsavel_telefone", { value: org.responsavel_telefone || "" }),
      ])]),
      el("div", { class: "acoes" }, [el("button", { type: "submit", class: "primario" }, [rotuloBotao])]),
    );
    return f;
  }
  function limparOrg(dados) {
    const o = {};
    for (const [k, v] of Object.entries(dados)) o[k] = typeof v === "string" ? v.trim() : v;
    for (const k of ["numero", "receita"]) o[k] = o[k] === "" || o[k] === undefined ? null : Number(o[k]);
    o.funcionarios = o.funcionarios === "" ? "" : Number(o.funcionarios);
    o.ano_base = Number(o.ano_base);
    return o;
  }
  let errosNovo = {}, rascunhoNovo = {};
  function desenharFormNovo() {
    return el("article", { class: "card largo" }, [
      t("p", "Uso real", { class: "meta" }), t("h2", "Começar um projeto"),
      formOrganizacao(rascunhoNovo, errosNovo, (dados) => {
        const org = limparOrg(dados);
        rascunhoNovo = org; errosNovo = L.validarOrganizacao(org);
        if (Object.keys(errosNovo).length) { estado.erro = "Confira os campos marcados."; desenhar(); return; }
        const p = L.novoProjeto(org); errosNovo = {}; rascunhoNovo = {};
        abrirProjeto(p, "evidencias"); estado.sujo = true;
        avisar("Projeto criado. Salve o arquivo .json de tempos em tempos (botão «Salvar projeto»).");
        desenhar();
      }, "Criar projeto"),
    ]);
  }

  function desenharProjeto() {
    const p = estado.projeto, r = estado.resultado, org = p.organizacao, tot = r.totais;
    const status = L.statusPacote(r, p.aprovacao && p.aprovacao.aprovada_em);
    const rotStatus = { rascunho: "rascunho", pronto_para_revisao_final: "pronto para revisão final", revisado: "revisado" }[status];
    const raiz = el("section");
    raiz.append(el("div", { class: "faixa" }, [
      el("div", {}, [
        t("p", `${p.demo ? "DEMONSTRAÇÃO · dados fictícios · " : ""}${org.municipio ? `${org.municipio}/PR · ` : ""}CNPJ ${org.cnpj} · ano-base ${org.ano_base || L.ANO_BASE}`, { class: "meta" }),
        t("h2", org.razao_social),
        p.demo ? t("p", org.caso) : t("p", `${org.funcionarios} funcionário(s) · ${p.evidencias.length} evidência(s) · ${r.pendencias.filter((x) => x.status === "aberta").length} pendência(s) aberta(s)`),
      ]),
      el("div", { class: "chips" }, [
        t("span", `Escopo 1 ${num(tot.escopo1_tco2e)} t`, { class: "chip" }),
        t("span", `Escopo 2 ${num(tot.escopo2_tco2e)} t`, { class: "chip" }),
        t("span", `1+2 ${num(tot.total_escopos_tco2e)} tCO2e`, { class: tot.limiar_excedido ? "chip alerta" : "chip ok" }),
        t("span", p.aprovacao ? `Revisado em ${p.aprovacao.aprovada_em}` : `${rotStatus} · ${r.bloqueios_abertos} bloqueio(s)`, { class: "chip", "data-status": status }),
      ]),
      el("div", { class: "acoes projetoacoes" }, [
        p.demo ? null : el("button", { type: "button", class: estado.sujo ? "primario" : "secundario", onclick: salvarProjeto }, [estado.sujo ? "Salvar projeto (.json) *" : "Salvar projeto (.json)"]),
        el("button", { type: "button", class: "secundario", onclick: fecharProjeto }, [p.demo ? "Voltar ao início" : "Fechar projeto"]),
      ]),
    ]));
    const abas = el("div", { class: "abas", role: "tablist" });
    for (const [id, rot] of ABAS) {
      let rotulo = rot;
      if (id === "pendencias") rotulo = `${rot} (${r.pendencias.filter((x) => x.status === "aberta").length})`;
      if (id === "leitura") { const n = p.evidencias.filter((e) => e.aguardando_ia).length; if (n) rotulo = `${rot} (${n})`; }
      abas.append(el("button", { type: "button", role: "tab", "data-aba": id, "aria-selected": estado.aba === id ? "true" : "false",
        onclick: () => { estado.aba = id; estado.erro = ""; estado.aviso = ""; sincronizarUrl(); desenhar(); } }, [rotulo]));
    }
    const painel = el("div", { class: "painel" });
    const desenhos = { organizacao: abaOrganizacao, evidencias: abaEvidencias, leitura: abaLeitura, pendencias: abaPendencias, inventario: abaInventario, exportar: abaExportar };
    painel.append(desenhos[estado.aba]());
    raiz.append(abas, ...desenharMensagens(), painel);
    return raiz;
  }

  // ---- aba Organização ----
  let errosOrg = {};
  function abaOrganizacao() {
    const p = estado.projeto;
    const b = el("div");
    if (p.demo) b.append(t("p", "Na demonstração os dados da organização são fictícios e não podem ser alterados.", { class: "meta" }));
    b.append(formOrganizacao(p.organizacao, errosOrg, (dados) => {
      if (p.demo) return;
      const org = Object.assign({}, p.organizacao, limparOrg(dados));
      errosOrg = L.validarOrganizacao(org);
      if (Object.keys(errosOrg).length) { estado.erro = "Confira os campos marcados."; desenhar(); return; }
      org.cnpj = L.formatarCnpj(org.cnpj);
      p.organizacao = org;
      p.historico.push({ data: L.agora(), tipo: "organizacao_alterada", texto: "Dados da organização atualizados." });
      if (p.aprovacao) { p.aprovacao = null; p.historico.push({ data: L.agora(), tipo: "aprovacao_invalidada", texto: "A aprovação humana anterior perdeu efeito porque houve nova alteração." }); }
      mudou(); avisar("Dados da organização atualizados."); desenhar();
    }, "Salvar dados da organização"));
    return b;
  }

  // ---- aba Evidências ----
  const ROT_TIPO = { fatura_energia: "Fatura de energia", nota_combustivel: "Nota de combustível", relatorio_anual_energia: "Relatório anual de energia",
    irec: "I-REC", cartao_cnpj: "Cartão CNPJ", certidao: "Certidão", instrucao_interna: "Instrução interna", memoria_calculo: "Memória de cálculo",
    recarga_gas: "Recarga de gás", outro: "Não reconhecido" };
  async function lerArquivos(lista) {
    const p = estado.projeto;
    if (!lista.length) return;
    estado.lendo = true; estado.erro = ""; estado.aviso = `Lendo ${lista.length} arquivo(s) neste navegador…`; desenhar();
    try {
      if ([...lista].some((f) => /\.pdf$/i.test(f.name))) await garantirPdfjs();
      let semTexto = 0, lidas = 0;
      const novas = [];
      for (const f of lista) {
        if (f.size > 25 * 1024 * 1024) { semTexto++; continue; }
        const evs = await L.lerArquivo(f, p.organizacao);
        for (const ev of evs) { novas.push(ev); if (ev.aguardando_ia) semTexto++; else lidas++; }
        evs.forEach((ev) => { estado.arquivos[ev.codigo] = f; });
      }
      // agrupa por método para o histórico
      for (const metodo of ["xml", "texto_pdf", "sem_texto"]) {
        const grupo = novas.filter((e) => e.metodo_leitura === metodo || (metodo === "texto_pdf" && !["xml", "sem_texto"].includes(e.metodo_leitura)));
        if (!grupo.length) continue;
        const antes = grupo.map((e) => e.codigo);
        L.adicionarEvidencias(p, grupo, { metodo });
        // o código pode ter mudado para ficar único: reassocia os arquivos
        grupo.forEach((e, i) => { const final = p.evidencias[p.evidencias.length - grupo.length + i]; if (final && estado.arquivos[antes[i]]) estado.arquivos[final.codigo] = estado.arquivos[antes[i]]; });
      }
      mudou();
      avisar(`${lidas} leitura(s) sem IA concluída(s).${semTexto ? ` ${semTexto} arquivo(s) sem leitura automática foram para «Copiar pedido».` : ""}`);
    } catch (e) { estado.erro = e.message; }
    estado.lendo = false; desenhar();
  }
  function abaEvidencias() {
    const p = estado.projeto;
    const b = el("div");
    const entrada = el("input", { type: "file", multiple: true, accept: ".pdf,.xml,.png,.jpg,.jpeg,.webp", id: "entradaEvid", class: "oculto",
      onchange: (ev) => lerArquivos([...ev.target.files]) });
    const zona = el("div", { class: "drop", ondragover: (ev) => { ev.preventDefault(); zona.classList.add("sobre"); }, ondragleave: () => zona.classList.remove("sobre"),
      ondrop: (ev) => { ev.preventDefault(); zona.classList.remove("sobre"); lerArquivos([...ev.dataTransfer.files]); } }, [
      t("strong", estado.lendo ? "Lendo…" : "Arraste aqui faturas, notas, relatório anual e certificados"),
      t("p", "PDF com texto e XML de NF-e são lidos sem IA, neste computador. Imagens e PDFs digitalizados viram pendência com o botão «Copiar pedido»."),
      entrada, el("label", { for: "entradaEvid", class: "botao primario" }, ["Escolher arquivos"]),
    ]);
    if (!p.demo) b.append(zona);
    else b.append(t("p", "Demonstração: as evidências hipotéticas já estão lidas. Você pode corrigir uma leitura, remover um arquivo ou carregar o relatório anual de correção (exemplos/correcao/vale-iguacu) para ver as regras recalcularem.", { class: "meta" }), zona);
    if (!p.evidencias.length) { b.append(t("p", "Nenhuma evidência ainda.", { class: "vazio" })); return b; }
    const grade = el("div", { class: "grade" });
    for (const ev of p.evidencias) grade.append(cartaoEvidencia(ev));
    b.append(grade);
    return b;
  }
  function hrefEvidencia(ev) {
    if (estado.arquivos[ev.codigo]) return URL.createObjectURL(estado.arquivos[ev.codigo]);
    if (estado.projeto.demo) return `exemplos/${estado.projeto.demo}/${encodeURIComponent(ev.arquivo)}`;
    return null;
  }
  function cartaoEvidencia(ev) {
    const href = hrefEvidencia(ev);
    const metodo = ev.metodo_leitura || "demo";
    const art = el("article", { class: `evid${ev.aguardando_ia ? " aguardando" : ""}`, "data-codigo": ev.codigo }, [
      el("header", {}, [t("span", ROT_TIPO[ev.tipo] || ev.tipo, { class: "tag info" }), t("span", L.rotuloMetodo(metodo, ev.ferramenta_ia), { class: `badge m-${metodo}` }), ev.corrigida_pelo_humano ? t("span", "corrigida por pessoa", { class: "badge m-manual" }) : null]),
      href ? el("a", { href, class: "arquivo", target: "_blank", rel: "noopener" }, [ev.arquivo]) : t("p", ev.arquivo, { class: "arquivo" }),
      ev.aguardando_ia ? el("p", { class: "aviso-ia" }, [ev.observacao || "Sem leitura automática.", " ", el("button", { type: "button", class: "link", onclick: () => { estado.aba = "leitura"; estado.pedidoSel = null; sincronizarUrl(); desenhar(); } }, ["Ir para «Copiar pedido»"])]) : null,
      ev.tipo !== "outro" ? el("dl", { class: "dados" }, [
        ...par("CNPJ", ev.cnpj || "—"), ...par("Documento", ev.numero_documento || "—"),
        ...par("Referência", `${ev.ano || "—"}${ev.mes ? `-${String(ev.mes).padStart(2, "0")}` : ""}`),
        ev.combustivel ? par("Combustível", `${ev.combustivel}${ev.uso ? ` · ${ev.uso}` : " · uso não informado"}`) : [],
        ...par("Quantidade", ev.quantidade !== null && ev.quantidade !== undefined ? `${num(ev.quantidade, 4)} ${ev.unidade || ""}` : "—"),
        ev.trecho_fonte ? par("Trecho", ev.trecho_fonte) : [],
      ].flat()) : null,
      el("div", { class: "barra", title: `confiança ${num(ev.confianca, 2)}` }, [el("span", { style: `width:${Math.round((ev.confianca || 0) * 100)}%` })]),
      t("p", `confiança ${num(ev.confianca, 2)} · código ${ev.codigo}`, { class: "meta" }),
      el("div", { class: "acoes" }, [
        el("button", { type: "button", class: "secundario", onclick: () => { estado.editando = estado.editando === ev.codigo ? null : ev.codigo; desenhar(); } }, [ev.aguardando_ia ? "Preencher à mão" : "Corrigir leitura"]),
        el("button", { type: "button", class: "secundario", onclick: () => removerEvid(ev) }, ["Remover"]),
      ]),
    ]);
    if (estado.editando === ev.codigo) art.append(formCorrecao(ev));
    return art;
  }
  function par(k, v) { return [t("dt", k), t("dd", v)]; }
  function removerEvid(ev) {
    const j = prompt(`Remover «${ev.arquivo}» do projeto. Escreva a justificativa (fica no histórico):`);
    if (j === null) return;
    try { L.removerEvidencia(estado.projeto, ev.codigo, j, estado.revisor); mudou(); avisar("Evidência removida e registrada no histórico."); } catch (e) { estado.erro = e.message; }
    desenhar();
  }
  function formCorrecao(ev) {
    const opTipo = L.TIPOS.map((x) => [x, ROT_TIPO[x] || x]);
    const meses = [["", "—"]].concat(L.MESES.map((m, i) => [i + 1, m]));
    const f = el("form", { class: "form correcao", onsubmit: (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target).entries());
      const j = d.justificativa; delete d.justificativa;
      try { L.corrigirEvidencia(estado.projeto, ev.codigo, d, j, estado.revisor); estado.editando = null; mudou(); avisar("Correção registrada (status: corrigida), com justificativa e data."); } catch (er) { estado.erro = er.message; }
      desenhar();
    } }, [
      campo("Tipo", "tipo", { tag: "select", value: ev.tipo === "outro" && ev.tipo_provavel ? ev.tipo_provavel : ev.tipo, opcoes: opTipo }),
      campo("CNPJ no documento", "cnpj", { value: ev.cnpj || "" }),
      campo("Nº do documento", "numero_documento", { value: ev.numero_documento || "" }),
      campo("Início do período", "periodo_inicio", { type: "date", value: ev.periodo_inicio || "" }),
      campo("Fim do período", "periodo_fim", { type: "date", value: ev.periodo_fim || "" }),
      campo("Ano de referência", "ano", { type: "number", value: ev.ano ?? "" }),
      campo("Mês de referência", "mes", { tag: "select", value: ev.mes ?? "", opcoes: meses }),
      campo("Combustível", "combustivel", { value: ev.combustivel || "" }),
      campo("Uso", "uso", { tag: "select", value: ev.uso || "", opcoes: [["", "não informado"], ["frota", "frota própria"], ["estacionario", "fonte fixa"], ["biomassa", "biomassa"]] }),
      campo("Quantidade", "quantidade", { value: ev.quantidade ?? "", inputmode: "decimal" }),
      campo("Unidade", "unidade", { value: ev.unidade || "", placeholder: "kWh, L, kg, t, m3" }),
      el("div", { class: "campo largo" }, [el("label", { for: `j-${ev.codigo}` }, ["Justificativa *"]), el("textarea", { id: `j-${ev.codigo}`, name: "justificativa", rows: "2", required: true, placeholder: "Ex.: conferido na fatura, página 1; uso = frota própria (caminhões)." })]),
      el("div", { class: "acoes" }, [el("button", { type: "submit", class: "primario" }, ["Registrar correção"]), el("button", { type: "button", class: "secundario", onclick: () => { estado.editando = null; desenhar(); } }, ["Cancelar"])]),
    ]);
    return f;
  }

  // ---- aba Copiar pedido ----
  function abaLeitura() {
    const p = estado.projeto;
    const b = el("div", { class: "leitura" });
    const pendentes = p.evidencias.filter((e) => e.aguardando_ia).map((e) => e.arquivo);
    if (estado.pedidoSel === null) estado.pedidoSel = new Set(pendentes);
    b.append(el("p", { class: "intro", html: "Para imagens, PDFs digitalizados e documentos que a leitura sem IA não entendeu: <b>1)</b> copie o pedido, <b>2)</b> cole na ferramenta de IA que a organização já usa, junto com os arquivos (ou peça que leia a pasta do Drive), <b>3)</b> cole aqui a tabela que ela devolver. Sem IA, preencha a mesma tabela à mão numa planilha e cole aqui." }));
    b.append(t("p", "Use preferencialmente a conta institucional (Gemini/NotebookLM da UTFPR) ou um plano que não use os dados para treinar modelos. Não envie documentos sigilosos para IA: preencha esses à mão.", { class: "aviso" }));
    const lista = el("div", { class: "pendentes" });
    if (!pendentes.length) lista.append(t("p", "Nenhum arquivo aguardando leitura. O pedido abaixo serve para qualquer documento que você queira ler com IA.", { class: "meta" }));
    for (const a of pendentes) {
      lista.append(el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: estado.pedidoSel.has(a), onchange: (ev) => { ev.target.checked ? estado.pedidoSel.add(a) : estado.pedidoSel.delete(a); desenhar(); } }), " ", a]));
    }
    const pedido = L.gerarPedido(p.organizacao, [...estado.pedidoSel].filter((a) => pendentes.includes(a)));
    const area = el("textarea", { class: "pedido", rows: "12", readonly: true, id: "textoPedido" }, [pedido]);
    b.append(t("h3", "1. Pedido pronto"), lista, area, el("div", { class: "acoes" }, [
      el("button", { type: "button", class: "primario", id: "btnCopiar", onclick: async () => { const ok = await copiar(pedido, area); avisar(ok ? "Pedido copiado. Cole na ferramenta de IA junto com os arquivos." : "Selecione o texto do pedido e copie com Ctrl+C."); desenhar(); } }, ["Copiar pedido"]),
      el("button", { type: "button", class: "secundario", onclick: () => baixar("modelo-tabela-evidencias.tsv", L.COLUNAS_TABELA.join("\t") + "\n", "text/tab-separated-values") }, ["Baixar modelo da tabela (sem IA)"]),
    ]));
    const imp = estado.importacao || { origem: "gemini_utfpr", ferramenta: "", texto: "" };
    estado.importacao = imp;
    const selOrigem = el("select", { id: "origemLeitura", onchange: (e) => { imp.origem = e.target.value; desenhar(); } },
      Object.entries(L.ORIGENS_LEITURA).map(([k, v]) => el("option", { value: k, selected: imp.origem === k ? "selected" : null }, [v])));
    const ferr = el("input", { id: "ferramentaIA", value: imp.ferramenta, placeholder: "ex.: Gemini 3.8 Flash no NotebookLM, ChatGPT GPT-5.4", oninput: (e) => { imp.ferramenta = e.target.value; } });
    const cola = el("textarea", { id: "tabelaColada", rows: "8", placeholder: L.COLUNAS_TABELA.join("\t"), oninput: (e) => { imp.texto = e.target.value; } }, [imp.texto]);
    b.append(t("h3", "2. Cole a tabela devolvida"), el("div", { class: "form" }, [
      el("div", { class: "campo" }, [el("label", { for: "origemLeitura" }, ["Quem leu os documentos"]), selOrigem]),
      imp.origem === "manual" ? null : el("div", { class: "campo" }, [el("label", { for: "ferramentaIA" }, ["Ferramenta e versão *"]), ferr, t("small", "Entra na declaração de uso de IA (Portaria CNPq nº 3.004/2026, art. 4º).")]),
      el("div", { class: "campo largo" }, [el("label", { for: "tabelaColada" }, ["Tabela (TSV, CSV ou tabela Markdown, com o cabeçalho do pedido)"]), cola]),
    ]), el("div", { class: "acoes" }, [el("button", { type: "button", class: "primario", id: "btnImportar", onclick: importar }, ["Importar tabela"])]));
    if (imp.relatorio) {
      const rel = imp.relatorio;
      b.append(el("div", { class: "resultadoimport" }, [
        rel.erros.length ? el("div", { class: "erro" }, [t("strong", `${rel.erros.length} problema(s) — linhas não importadas:`), el("ul", {}, rel.erros.map((x) => t("li", x)))]) : null,
        rel.avisos.length ? el("div", { class: "aviso" }, [t("strong", "Avisos:"), el("ul", {}, rel.avisos.map((x) => t("li", x)))]) : null,
        rel.importadas ? t("p", `${rel.importadas} leitura(s) importada(s) como «${imp.origem === "manual" ? "preenchimento manual" : "leitura por IA externa – revisar"}». Veja as pendências.`, { class: "okmsg" }) : null,
      ]));
    }
    return b;
  }
  function importar() {
    const imp = estado.importacao;
    if (imp.origem !== "manual" && !imp.ferramenta.trim()) { estado.erro = "Informe a ferramenta de IA e a versão usadas (vai para a declaração de uso de IA)."; desenhar(); return; }
    const r = L.importarTabela(imp.texto, estado.projeto.organizacao, { origem: imp.origem, ferramenta: imp.ferramenta, data: L.agora() });
    imp.relatorio = { erros: r.erros, avisos: r.avisos, importadas: r.evidencias.length };
    if (r.evidencias.length) {
      const metodo = imp.origem === "manual" ? "manual" : "ia_externa";
      const arquivosAntes = Object.assign({}, estado.arquivos);
      const pendentes = Object.fromEntries(estado.projeto.evidencias.filter((e) => e.aguardando_ia).map((e) => [e.arquivo, e.codigo]));
      L.adicionarEvidencias(estado.projeto, r.evidencias, { metodo, ferramenta: metodo === "manual" ? null : imp.ferramenta.trim(), origem: imp.origem });
      for (const ev of estado.projeto.evidencias) if (!estado.arquivos[ev.codigo] && pendentes[ev.arquivo] && arquivosAntes[pendentes[ev.arquivo]]) estado.arquivos[ev.codigo] = arquivosAntes[pendentes[ev.arquivo]];
      imp.texto = ""; estado.pedidoSel = null;
      mudou();
    }
    estado.erro = ""; desenhar();
  }

  // ---- aba Pendências ----
  const ROT_STATUS = { aberta: "aberta", aceita_pelo_humano: "aceita pelo humano", rejeitada_pelo_humano: "rejeitada pelo humano", corrigida: "corrigida" };
  function abaPendencias() {
    const p = estado.projeto, r = estado.resultado;
    const b = el("div");
    const rev = el("input", { id: "revisor", value: estado.revisor, placeholder: "Nome de quem está revisando", oninput: (e) => { estado.revisor = e.target.value; } });
    b.append(el("div", { class: "barrarev" }, [el("label", { for: "revisor" }, ["Revisor(a): "]), rev,
      el("span", { class: "filtro" }, [["abertas", "Abertas"], ["todas", "Todas"]].map(([k, rot]) => el("button", { type: "button", class: estado.filtro === k ? "primario" : "secundario", onclick: () => { estado.filtro = k; desenhar(); } }, [rot])))]));
    b.append(t("p", "Aceitar = uma pessoa conferiu e o ponto se sustenta como está. Rejeitar = o alerta não procede. Escolher uma opção = corrigir o lançamento. Toda decisão pede justificativa e fica no histórico com data.", { class: "meta" }));
    const lista = r.pendencias.filter((x) => estado.filtro === "todas" || x.status === "aberta");
    if (!lista.length) { b.append(t("p", estado.filtro === "abertas" ? "Nenhuma pendência aberta." : "Nenhuma pendência.", { class: "vazio" })); return b; }
    const grade = el("div", { class: "grade" });
    for (const item of lista) grade.append(cartaoPendencia(item));
    b.append(grade);
    return b;
  }
  function cartaoPendencia(item) {
    const p = estado.projeto;
    const dec = p.decisoes[item.id];
    const just = el("textarea", { rows: "2", class: "just", placeholder: "Justificativa (obrigatória)", "aria-label": `Justificativa para ${item.titulo}` });
    const decidir = (status, opcao) => {
      try { L.registrarDecisao(p, item, status, opcao, just.value, estado.revisor); mudou(); avisar(`Decisão registrada: ${ROT_STATUS[status]}.`); } catch (e) { estado.erro = e.message; estado.aviso = ""; }
      desenhar();
    };
    const acoes = el("div", { class: "acoes" });
    for (const op of item.opcoes) {
      const status = ["relatorio", "lancar_como_unidade_oficial", "lancar_mesmo_assim"].includes(op.id) ? "corrigida" : "aceita_pelo_humano";
      acoes.append(el("button", { type: "button", class: op.adotada ? "primario" : "secundario", onclick: () => decidir(status, op.id) }, [op.rotulo]));
    }
    if (item.status !== "aceita_pelo_humano") acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir("aceita_pelo_humano", null) }, ["Aceitar"]));
    if (item.status !== "rejeitada_pelo_humano") acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir("rejeitada_pelo_humano", null) }, ["Rejeitar"]));
    if (item.status !== "aberta") acoes.append(el("button", { type: "button", class: "secundario", onclick: () => decidir("aberta", null) }, ["Reabrir"]));
    const temIA = item.evidencias.some((c) => { const e = p.evidencias.find((x) => x.codigo === c); return e && e.aguardando_ia; });
    return el("article", { class: `pend s-${item.status}`, "data-id": item.id }, [
      el("header", {}, [t("span", item.severidade, { class: `tag ${item.severidade}` }), t("code", item.codigo), t("span", ROT_STATUS[item.status] || item.status, { class: "meta" })]),
      t("h3", item.titulo), t("p", item.descricao),
      temIA ? el("p", {}, [el("button", { type: "button", class: "link", onclick: () => { estado.aba = "leitura"; estado.pedidoSel = null; sincronizarUrl(); desenhar(); } }, ["Copiar pedido para este arquivo →"])]) : null,
      dec ? t("p", `Decisão: ${ROT_STATUS[dec.status]}${dec.opcao ? ` (${dec.opcao})` : ""} · «${dec.justificativa}» · ${L.dataLegivel(dec.data)}${dec.responsavel ? ` · ${dec.responsavel}` : ""}`, { class: "decisao" }) : null,
      just, acoes,
    ]);
  }

  // ---- aba Inventário ----
  function abaInventario() {
    const r = estado.resultado, tot = r.totais;
    const b = el("div");
    b.append(t("p", `Prévia calculada com as fórmulas e os fatores da própria planilha SEDEST (${r.fatores_versao}). O número oficial é o que o Excel calcular na planilha exportada. Biogênico, fora do limiar: ${num(tot.biogenico_tco2e)} tCO2; Z17 da planilha: ${num(tot.total_planilha_tco2e)} tCO2e.`, { class: "meta" }));
    if (tot.limiar_excedido) b.append(t("p", "Acima de 10.000 tCO2e: a Resolução SEDEST nº 54/2025 pede a Declaração Completa. Esta ferramenta não a preenche.", { class: "erro" }));
    const tab = el("table", {}, [el("thead", {}, [el("tr", {}, ["Quadro", "Item", "Célula", "Quantidade", "tCO2e", "Evidências"].map((x) => t("th", x)))])]);
    const corpo = el("tbody");
    for (const l of r.linhas) corpo.append(el("tr", {}, [t("td", l.quadro), t("td", l.rotulo), t("td", l.celula), t("td", `${num(l.quantidade, 4)} ${l.unidade || ""}`, { class: "num" }), t("td", num(l.tco2e, 4), { class: "num" }), t("td", `${l.fontes.length} arquivo(s)`)]));
    if (!r.linhas.length) corpo.append(el("tr", {}, [el("td", { colspan: "6" }, ["Nenhum combustível lançado."])]));
    tab.append(corpo);
    const en = el("table", {}, [el("thead", {}, [el("tr", {}, ["Mês", "Célula", "Fatura kWh", "Relatório kWh", "Proposta kWh", "Fonte", "Fator SIN"].map((x) => t("th", x)))])]);
    const ce = el("tbody");
    for (const m of r.meses_energia) ce.append(el("tr", {}, [t("td", m.nome), t("td", m.celula), t("td", num(m.kwh_fatura, 0), { class: "num" }), t("td", num(m.kwh_relatorio, 0), { class: "num" }), t("td", num(m.quantidade, 0), { class: "num" }), t("td", m.fonte_adotada), t("td", `${num(m.fator_tco2_mwh, 4)} t/MWh`, { class: "num" })]));
    en.append(ce);
    b.append(t("h3", "Combustíveis (Quadros 1 a 3)"), tab, t("h3", "Eletricidade (Quadro 4)"), en);
    return b;
  }

  // ---- aba Exportar ----
  async function gerarPlanilha() { await garantirModelo(); return L.preencherPlanilha(estado.projeto.organizacao, estado.resultado, estado.projeto.aprovacao); }
  function nomeBase() { return L.slugOrganizacao(estado.projeto.organizacao.razao_social); }
  async function exportar(tipo) {
    const p = estado.projeto, r = estado.resultado;
    try {
      if (tipo === "planilha") {
        const x = await gerarPlanilha();
        baixar(`Planilha_inscricao_ORGANIZACOES_PRIVADAS_2026_${nomeBase()}${p.aprovacao ? "_revisada" : "_rascunho"}.xlsx`, x, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        avisar("Planilha gerada. Abra no Microsoft Excel, confira e salve antes de enviar pelo formulário da SEDEST.");
      } else if (tipo === "relatorio") {
        baixar(`Relatorio_rastreabilidade_${nomeBase()}.html`, L.htmlRelatorio(p, r), "text/html");
      } else if (tipo === "imprimir") {
        const url = URL.createObjectURL(new Blob([L.htmlRelatorio(p, r)], { type: "text/html" }));
        window.open(url, "_blank");
      } else if (tipo === "declaracao") {
        baixar(`Declaracao_uso_IA_${nomeBase()}.html`, L.htmlDeclaracao(p), "text/html");
      } else if (tipo === "dossie") {
        const zip = new JSZip();
        zip.file(`Planilha_inscricao_ORGANIZACOES_PRIVADAS_2026_preenchida.xlsx`, await gerarPlanilha());
        zip.file("Relatorio_rastreabilidade.html", L.htmlRelatorio(p, r));
        zip.file("Declaracao_uso_IA.html", L.htmlDeclaracao(p));
        zip.file("Declaracao_uso_IA.txt", L.declaracaoIA(p).texto);
        zip.file("projeto.json", L.serializarProjeto(p));
        const mapa = L.nomesUnicos(r.evidencias, p.organizacao.razao_social);
        let faltam = 0;
        for (const ev of r.evidencias) {
          let f = estado.arquivos[ev.codigo];
          if (!f && p.demo && location.protocol !== "file:") {
            try { const resp = await fetch(`exemplos/${p.demo}/${encodeURIComponent(ev.arquivo)}`); if (resp.ok) f = await resp.blob(); } catch (_e) { /* fica como ausente */ }
          }
          if (f) zip.file(`evidencias/${mapa[ev.codigo]}`, f);
          else { faltam++; zip.file(`evidencias/${mapa[ev.codigo]}.ausente.txt`, `O arquivo «${ev.arquivo}» (${ev.codigo}) não foi carregado nesta sessão do navegador.\n`); }
        }
        zip.file("LEIA-ME.txt", [
          "Pacote gerado pelo Auditor de evidências · Selo Clima Paraná (LESP/PPGEP-UTFPR), " + L.VERSAO_FERRAMENTA + ".",
          p.demo ? "DEMONSTRAÇÃO COM DADOS HIPOTÉTICOS. Não protocolar." : "",
          "A planilha oficial foi preenchida só nas células de entrada; fórmulas e validações são as da SEDEST.",
          "Abra a planilha no Microsoft Excel, confira e salve antes de enviar pelo Formulário de Inscrição da SEDEST.",
          "Evidências renomeadas no padrão da 2ª etapa do Termo de Referência; o nome original está no relatório.",
          `Situação: ${L.statusPacote(r, p.aprovacao && p.aprovacao.aprovada_em)}.`,
          L.AVISO_SEDEST, "",
        ].filter((x) => x !== null).join("\n"));
        baixar(`dossie_selo_clima_${nomeBase()}.zip`, await zip.generateAsync({ type: "blob", compression: "DEFLATE" }));
        avisar(faltam ? `Dossiê gerado. ${faltam} evidência(s) não estavam carregadas nesta sessão e entraram como aviso .ausente.txt.` : "Dossiê gerado com todas as evidências desta sessão.");
      }
    } catch (e) { estado.erro = `Falha ao exportar: ${e.message}`; }
    desenhar();
  }
  function abaExportar() {
    const p = estado.projeto, r = estado.resultado;
    const b = el("div");
    b.append(t("p", L.AVISO_SEDEST, { class: "aviso" }));
    b.append(t("h3", "Arquivos"), el("div", { class: "exportes" }, [
      el("button", { type: "button", class: "primario", id: "expPlanilha", onclick: () => exportar("planilha") }, ["Planilha oficial preenchida (.xlsx)"]),
      el("button", { type: "button", class: "secundario", id: "expRelatorio", onclick: () => exportar("relatorio") }, ["Relatório de rastreabilidade (.html)"]),
      el("button", { type: "button", class: "secundario", onclick: () => exportar("imprimir") }, ["Abrir relatório para imprimir/PDF"]),
      el("button", { type: "button", class: "secundario", id: "expDeclaracao", onclick: () => exportar("declaracao") }, ["Declaração de uso de IA"]),
      el("button", { type: "button", class: "secundario", id: "expDossie", onclick: () => exportar("dossie") }, ["Dossiê completo (.zip)"]),
    ]));
    b.append(t("p", "A planilha é o modelo oficial da SEDEST (edição 2026). Só as células de entrada foram escritas; fórmulas, validações e formatação ficam como no original. Com pendências abertas, a planilha sai como rascunho e isso fica escrito nas observações.", { class: "meta" }));
    b.append(t("h3", "Declaração de uso de IA (prévia)"), el("pre", { class: "declaracao" }, [L.declaracaoIA(p).texto]));
    b.append(t("h3", "Registrar revisão humana"));
    if (p.aprovacao) b.append(t("p", `Revisão registrada por ${p.aprovacao.responsavel} em ${p.aprovacao.aprovada_em}. Qualquer nova alteração anula este registro.`, { class: "okmsg" }));
    else if (r.bloqueios_abertos) b.append(t("p", `Ainda há ${r.bloqueios_abertos} pendência(s) crítica(s) ou alta(s) em aberto. Resolva-as na aba Pendências para registrar a revisão.`, { class: "meta" }));
    else {
      const nome = el("input", { id: "nomeAprov", value: estado.revisor, placeholder: "Nome completo" });
      const caixa = el("input", { type: "checkbox", id: "confirmo" });
      b.append(el("div", { class: "form" }, [el("div", { class: "campo" }, [el("label", { for: "nomeAprov" }, ["Responsável pela revisão"]), nome])]),
        el("label", { class: "confirma" }, [caixa, t("span", "Confirmo que conferi as pendências e as evidências. Sei que isto não é a avaliação da SEDEST.")]),
        el("button", { type: "button", class: "primario", onclick: () => {
          if (!caixa.checked) { estado.erro = "Marque a confirmação."; desenhar(); return; }
          try { L.aprovar(p, nome.value); estado.revisor = nome.value; mudou(); avisar("Revisão humana registrada. Exporte de novo a planilha e o relatório."); } catch (e) { estado.erro = e.message; }
          desenhar();
        } }, ["Registrar revisão humana"]));
    }
    return b;
  }

  function desenhar() {
    const miolo = estado.projeto ? desenharProjeto() : el("div", {}, [...desenharMensagens(), desenharInicio()]);
    app.replaceChildren(miolo);
    document.querySelectorAll(".modbar .navbtn").forEach((bt) => bt.setAttribute("aria-current", bt.getAttribute("data-go") === (estado.projeto ? "projeto" : "inicio") ? "true" : "false"));
    const np = document.querySelector('[data-go="projeto"]');
    if (np) np.hidden = !estado.projeto;
  }

  // ---------- navegação, tema ----------
  function irPara(destino) {
    if (destino === "inicio") { if (estado.projeto) { fecharProjeto(); } window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (destino === "projeto") { document.querySelector("#app").scrollIntoView({ behavior: "smooth" }); return; }
    document.querySelector(`#${destino}`)?.scrollIntoView({ behavior: "smooth" });
  }
  function temaAtual() { const g = document.documentElement.getAttribute("data-theme"); if (g === "dark" || g === "light") return g; return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
  function aplicarTema(tm) { document.documentElement.setAttribute("data-theme", tm); try { localStorage.setItem("lesp-auditor-tema", tm); } catch (_e) { /* ok */ } }
  function iniciar() {
    try { const g = localStorage.getItem("lesp-auditor-tema"); if (g === "dark" || g === "light") aplicarTema(g); } catch (_e) { /* ok */ }
    document.querySelector("#themeBtn")?.addEventListener("click", () => aplicarTema(temaAtual() === "dark" ? "light" : "dark"));
    document.querySelectorAll("[data-go]").forEach((bt) => bt.addEventListener("click", () => irPara(bt.getAttribute("data-go"))));
    window.addEventListener("beforeunload", (ev) => { if (estado.sujo) { ev.preventDefault(); ev.returnValue = ""; } });
    const ps = new URLSearchParams(location.search);
    const demo = ps.get("empresa");
    if (demo) { const p = L.projetoDemo(demo); if (p) { abrirProjeto(p, ps.get("aba") || "pendencias"); return; } estado.erro = "Demonstração não encontrada."; }
    desenhar();
  }
  window.LESP_APP = { estado, desenhar, recalcular, lerArquivos };
  iniciar();
})();
