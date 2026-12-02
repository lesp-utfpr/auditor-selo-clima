/* Projeto do Nível 1: tudo o que a organização produz fica num arquivo .json que ela mesma guarda.
   Nada é enviado a servidor. Cada decisão humana fica registrada com justificativa, data e responsável. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const FORMATO = "lesp-auditor-selo-clima/projeto";
  const VERSAO_FORMATO = 1;
  const VERSAO_FERRAMENTA = "Nível 1 · 2026.12";
  const STATUS_VALIDOS = ["aberta", "aceita_pelo_humano", "rejeitada_pelo_humano", "corrigida"];

  function agora() {
    const d = new Date();
    const off = -d.getTimezoneOffset();
    const s = off >= 0 ? "+" : "-";
    const p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
    const iso = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${s}${p(off / 60)}:${p(off % 60)}`;
    return iso;
  }
  function dataLegivel(iso) {
    if (!iso) return "";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?([+-]\d{2}):?(\d{2})?/);
    if (!m) return String(iso);
    const off = m[6] === "+00" && (m[7] || "00") === "00" ? "UTC" : `UTC${Number(m[6]) >= 0 ? "+" : "-"}${Math.abs(Number(m[6]))}${m[7] && m[7] !== "00" ? ":" + m[7] : ""}`;
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]} (${off})`;
  }

  function validarOrganizacao(org) {
    const erros = {};
    if (!org.razao_social || String(org.razao_social).trim().length < 3) erros.razao_social = "Informe a razão social.";
    if (!L.cnpjValido(org.cnpj)) erros.cnpj = L.somenteDigitos(org.cnpj).length !== 14 ? "O CNPJ precisa ter 14 dígitos." : "CNPJ inválido: os dígitos verificadores não conferem.";
    if (Number(org.ano_base) !== L.ANO_BASE) erros.ano_base = `Nesta edição (Selo Clima Paraná 2026) o ano-base é ${L.ANO_BASE}.`;
    const f = Number(org.funcionarios);
    if (org.funcionarios === "" || org.funcionarios === null || org.funcionarios === undefined || !Number.isInteger(f) || f < 0) erros.funcionarios = "Informe o número de funcionários (inteiro, 0 ou mais).";
    if (org.receita !== undefined && org.receita !== null && org.receita !== "" && !(Number(org.receita) >= 0)) erros.receita = "Receita anual deve ser um número.";
    if (org.responsavel_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(org.responsavel_email)) erros.responsavel_email = "E-mail inválido.";
    return erros;
  }

  function novoProjeto(org) {
    const organizacao = Object.assign({ id: "projeto", ano_base: L.ANO_BASE, modalidade: "Mercado Interno", declaracao: "Declaração Simplificada" }, org);
    organizacao.cnpj = L.formatarCnpj(organizacao.cnpj);
    organizacao.funcionarios = Number(organizacao.funcionarios);
    const t = agora();
    return { formato: FORMATO, versao_formato: VERSAO_FORMATO, ferramenta: VERSAO_FERRAMENTA, criado_em: t, atualizado_em: t,
      demo: null, organizacao, evidencias: [], decisoes: {}, historico: [{ data: t, tipo: "projeto_criado", texto: `Projeto criado para ${organizacao.razao_social}.` }],
      ias_usadas: [], aprovacao: null };
  }

  function projetoDemo(id) {
    const caso = (g.LESP_CASOS.casos || []).find((c) => c.organizacao.id === id);
    if (!caso) return null;
    const org = JSON.parse(JSON.stringify(caso.organizacao));
    org.ano_base = L.ANO_BASE;
    const p = novoProjeto(org);
    p.organizacao.id = id;
    p.demo = id;
    p.evidencias = JSON.parse(JSON.stringify(caso.evidencias)).map((e) => Object.assign(e, { metodo_leitura: "demo" }));
    p.historico = [{ data: p.criado_em, tipo: "projeto_criado", texto: `Demonstração com a organização hipotética ${org.razao_social}.` }];
    return p;
  }

  function resultado(p) { return L.montar(p.organizacao, p.evidencias, p.decisoes); }

  function tocar(p) { p.atualizado_em = agora(); }
  function invalidarAprovacao(p) {
    if (p.aprovacao) p.historico.push({ data: agora(), tipo: "aprovacao_invalidada", texto: "A aprovação humana anterior perdeu efeito porque houve nova alteração." });
    p.aprovacao = null;
  }
  function exigirJustificativa(j) {
    if (!j || String(j).trim().length < 3) throw new Error("Escreva uma justificativa curta para registrar a decisão.");
    return String(j).trim();
  }

  function registrarDecisao(p, pendencia, status, opcao, justificativa, responsavel) {
    if (!STATUS_VALIDOS.includes(status)) throw new Error("Status de revisão desconhecido.");
    const j = status === "aberta" ? String(justificativa || "Pendência reaberta").trim() : exigirJustificativa(justificativa);
    const data = agora();
    if (status === "aberta") delete p.decisoes[pendencia.id];
    else p.decisoes[pendencia.id] = { status, opcao: opcao || null, justificativa: j, data, responsavel: responsavel || null };
    p.historico.push({ data, tipo: "decisao", pendencia_id: pendencia.id, codigo: pendencia.codigo, titulo: pendencia.titulo,
      status, opcao: opcao || null, justificativa: j, responsavel: responsavel || null });
    invalidarAprovacao(p); tocar(p);
  }

  function codigoUnico(p, sugestao) {
    const usados = new Set(p.evidencias.map((e) => e.codigo));
    let c = sugestao || `EV-${p.evidencias.length + 1}`, i = 2;
    while (usados.has(c)) c = `${sugestao}-${i++}`;
    return c;
  }

  /** Acrescenta evidências lidas. Uma evidência nova substitui a pendente (aguardando_ia) do mesmo arquivo. */
  function adicionarEvidencias(p, evs, info = {}) {
    const data = agora();
    const substituidas = [];
    for (const ev0 of evs) {
      const ev = Object.assign({}, ev0);
      const pendente = p.evidencias.find((e) => e.arquivo === ev.arquivo && e.aguardando_ia && !substituidas.includes(e.codigo));
      if (pendente && ev.metodo_leitura !== "texto_pdf" && ev.metodo_leitura !== "xml") {
        p.evidencias = p.evidencias.filter((e) => e !== pendente);
        substituidas.push(pendente.codigo);
        if (!ev.codigo) ev.codigo = pendente.codigo;
      }
      ev.codigo = codigoUnico(p, ev.codigo || `EV-${L.slugificar(ev.arquivo).toUpperCase().slice(0, 16)}`);
      p.evidencias.push(ev);
    }
    const metodo = info.metodo || (evs[0] && evs[0].metodo_leitura) || "texto_pdf";
    p.historico.push({ data, tipo: "evidencias_adicionadas", metodo, ferramenta: info.ferramenta || null,
      texto: `${evs.length} leitura(s) incluída(s) por ${rotuloMetodo(metodo, info.ferramenta)}${substituidas.length ? `; substituiu ${substituidas.length} arquivo(s) pendente(s)` : ""}.`,
      arquivos: [...new Set(evs.map((e) => e.arquivo))] });
    if (metodo === "ia_externa") {
      p.ias_usadas.push({ data, ferramenta: info.ferramenta || "IA externa", origem: info.origem || null,
        arquivos: [...new Set(evs.map((e) => e.arquivo))], finalidade: "extração de dados de documentos comprobatórios (tipo, período, CNPJ, quantidade e unidade) em tabela" });
    }
    invalidarAprovacao(p); tocar(p);
  }

  const CAMPOS_EDITAVEIS = ["tipo", "cnpj", "numero_documento", "periodo_inicio", "periodo_fim", "ano", "mes", "combustivel", "uso", "quantidade", "unidade"];
  function corrigirEvidencia(p, codigo, campos, justificativa, responsavel) {
    const j = exigirJustificativa(justificativa);
    const ev = p.evidencias.find((e) => e.codigo === codigo);
    if (!ev) throw new Error("Evidência não encontrada.");
    const antes = {}, depois = {};
    for (const k of CAMPOS_EDITAVEIS) {
      if (!(k in campos)) continue;
      let v = campos[k];
      if (v === "") v = null;
      if (["ano", "mes"].includes(k) && v !== null) v = Number(v);
      if (k === "quantidade" && v !== null) { v = L.lerNumero(v); if (v === null) throw new Error("Quantidade inválida."); }
      if (k === "cnpj" && v) v = L.formatarCnpj(v);
      if (JSON.stringify(ev[k] ?? null) !== JSON.stringify(v)) { antes[k] = ev[k] ?? null; depois[k] = v; ev[k] = v; }
    }
    if (!Object.keys(depois).length) throw new Error("Nada foi alterado.");
    if (ev.tipo !== "outro") ev.aguardando_ia = false;
    if (ev.metodo_leitura === "sem_texto") { ev.metodo_leitura = "manual"; if (!(ev.confianca >= L.CONFIANCA_MINIMA)) ev.confianca = 0.9; }
    ev.corrigida_pelo_humano = true;
    const data = agora();
    p.historico.push({ data, tipo: "correcao_evidencia", codigo, arquivo: ev.arquivo, antes, depois, justificativa: j, responsavel: responsavel || null, status: "corrigida" });
    invalidarAprovacao(p); tocar(p);
  }

  function removerEvidencia(p, codigo, justificativa, responsavel) {
    const j = exigirJustificativa(justificativa);
    const ev = p.evidencias.find((e) => e.codigo === codigo);
    if (!ev) throw new Error("Evidência não encontrada.");
    p.evidencias = p.evidencias.filter((e) => e.codigo !== codigo);
    p.historico.push({ data: agora(), tipo: "evidencia_removida", codigo, arquivo: ev.arquivo, justificativa: j, responsavel: responsavel || null });
    invalidarAprovacao(p); tocar(p);
  }

  function aprovar(p, responsavel) {
    const r = resultado(p);
    if (r.bloqueios_abertos) throw new Error("Ainda há pendências bloqueantes em aberto.");
    if (!responsavel || responsavel.trim().length < 3) throw new Error("Informe o nome de quem fez a revisão.");
    const data = agora();
    p.aprovacao = { aprovada_em: dataLegivel(data), data, responsavel: responsavel.trim() };
    p.historico.push({ data, tipo: "aprovacao", responsavel: responsavel.trim(), texto: "Revisão humana registrada (não é decisão da SEDEST)." });
    tocar(p);
  }

  function serializar(p) { return JSON.stringify(p, null, 2); }
  function carregar(texto) {
    let p;
    try { p = JSON.parse(texto); } catch (e) { throw new Error("O arquivo não é um JSON válido."); }
    if (!p || p.formato !== FORMATO) throw new Error("Este arquivo não é um projeto do Auditor de evidências (LESP).");
    if (p.versao_formato > VERSAO_FORMATO) throw new Error("O projeto foi salvo por uma versão mais nova da ferramenta.");
    const erros = validarOrganizacao(p.organizacao || {});
    if (Object.keys(erros).length && !p.demo) throw new Error("Dados da organização inválidos no projeto: " + Object.values(erros).join(" "));
    p.evidencias = Array.isArray(p.evidencias) ? p.evidencias : [];
    p.decisoes = p.decisoes || {}; p.historico = p.historico || []; p.ias_usadas = p.ias_usadas || [];
    return p;
  }

  function rotuloMetodo(m, ferramenta) {
    return { texto_pdf: "leitura sem IA (texto do PDF)", xml: "leitura sem IA (XML da NF-e)", ia_externa: `IA externa${ferramenta ? ` (${ferramenta})` : ""}`,
      manual: "preenchimento manual", sem_texto: "arquivo sem texto (aguardando leitura)", demo: "leitura hipotética da demonstração" }[m] || m || "—";
  }

  /** Declaração de uso de IA generativa, montada com as IAs efetivamente usadas neste projeto. */
  function declaracaoIA(p) {
    const usos = p.ias_usadas || [];
    const porFerramenta = new Map();
    for (const u of usos) {
      const k = u.ferramenta;
      const a = porFerramenta.get(k) || { ferramenta: k, arquivos: new Set(), datas: [] };
      u.arquivos.forEach((x) => a.arquivos.add(x)); a.datas.push(u.data);
      porFerramenta.set(k, a);
    }
    const contagem = { texto_pdf: 0, xml: 0, manual: 0, ia_externa: 0, demo: 0 };
    for (const e of p.evidencias) if (e.metodo_leitura in contagem) contagem[e.metodo_leitura] += 1;
    const linhas = [];
    linhas.push(`Declaração de uso de inteligência artificial generativa`);
    linhas.push(`Organização: ${p.organizacao.razao_social} · CNPJ ${p.organizacao.cnpj} · ano-base ${p.organizacao.ano_base || L.ANO_BASE}`);
    linhas.push(`Ferramenta de apoio: Auditor de evidências · Selo Clima Paraná (LESP/PPGEP-UTFPR), ${VERSAO_FERRAMENTA}. Regras, cálculo e preenchimento da planilha são determinísticos e não usam IA.`);
    linhas.push("");
    if (!porFerramenta.size) {
      linhas.push("Nenhuma ferramenta de IA generativa foi usada neste projeto. As evidências foram lidas sem IA (texto de PDF e XML de NF-e) ou digitadas por uma pessoa.");
    } else {
      linhas.push("Ferramentas de IA generativa usadas:");
      for (const a of porFerramenta.values()) {
        linhas.push(`- Ferramenta e versão: ${a.ferramenta}`);
        linhas.push(`  Fase: coleta e organização de dados (leitura de documentos comprobatórios do inventário de GEE).`);
        linhas.push(`  Finalidade: extração de tipo, período, CNPJ, quantidade e unidade para uma tabela; sem cálculo de emissões.`);
        linhas.push(`  Arquivos lidos (${a.arquivos.size}): ${[...a.arquivos].join(", ")}`);
        linhas.push(`  Datas de importação: ${a.datas.map(dataLegivel).join("; ")}`);
      }
    }
    linhas.push("");
    linhas.push(`Leituras no projeto: ${contagem.texto_pdf} por texto de PDF, ${contagem.xml} por XML de NF-e, ${contagem.ia_externa} por IA externa, ${contagem.manual} manuais${contagem.demo ? `, ${contagem.demo} hipotéticas da demonstração` : ""}.`);
    linhas.push("Verificação humana: toda leitura por IA externa gera a pendência «Leitura por IA externa – revisar», que só sai da fila com decisão registrada por uma pessoa, com justificativa e data. A validação final não foi delegada à IA.");
    if (p.aprovacao) linhas.push(`Revisão humana registrada por ${p.aprovacao.responsavel} em ${p.aprovacao.aprovada_em}.`);
    linhas.push("");
    linhas.push("Modelo alinhado ao art. 4º da Portaria CNPq nº 3.004, de 16 de novembro de 2026 (ferramenta e versão, fase da pesquisa e finalidade específica), e aos arts. 5º e 6º (LGPD e responsabilidade humana pela validação).");
    linhas.push(`Gerada em ${dataLegivel(agora())}.`);
    return { texto: linhas.join("\n"), ferramentas: [...porFerramenta.values()].map((a) => ({ ferramenta: a.ferramenta, arquivos: [...a.arquivos], datas: a.datas })), contagem };
  }

  Object.assign(L, { FORMATO_PROJETO: FORMATO, VERSAO_FERRAMENTA, agora, dataLegivel, validarOrganizacao, novoProjeto, projetoDemo,
    resultadoProjeto: resultado, registrarDecisao, adicionarEvidencias, corrigirEvidencia, removerEvidencia, aprovar,
    serializarProjeto: serializar, carregarProjeto: carregar, rotuloMetodo, declaracaoIA, CAMPOS_EDITAVEIS });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
