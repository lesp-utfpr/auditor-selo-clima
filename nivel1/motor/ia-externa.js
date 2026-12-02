/* «Copiar pedido»: pedido pronto, agnóstico de ferramenta (Gemini/NotebookLM da conta UTFPR, ChatGPT da
   organização, outra IA) ou preenchimento à mão. A resposta é uma tabela em formato fixo que a ferramenta importa. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const COLUNAS = ["arquivo", "tipo", "cnpj", "numero_documento", "periodo_inicio", "periodo_fim", "ano", "mes",
    "combustivel", "uso", "quantidade", "unidade", "confianca", "trecho_fonte", "observacao"];
  const TIPOS_TABELA = ["fatura_energia", "nota_combustivel", "relatorio_anual_energia", "irec", "cartao_cnpj", "certidao", "recarga_gas", "outro"];
  const ORIGENS = {
    gemini_utfpr: "Gemini / NotebookLM (conta Google institucional UTFPR)",
    chatgpt: "ChatGPT (conta da organização)",
    outra_ia: "Outra ferramenta de IA",
    manual: "Preenchida à mão, sem IA",
  };

  function gerarPedido(org, arquivos) {
    const lista = arquivos.length ? arquivos.map((a) => `- ${a}`).join("\n") : "- (todos os documentos da pasta de evidências)";
    return [
      "Você vai ler documentos comprobatórios do inventário de gases de efeito estufa de uma organização,",
      "para a Declaração Simplificada do Selo Clima Paraná (Escopos 1 e 2, ano-base 2025).",
      `Organização: ${org.razao_social || "(razão social)"} · CNPJ ${org.cnpj ? L.formatarCnpj(org.cnpj) : "(CNPJ)"}.`,
      "",
      "Leia só estes arquivos (anexados a esta conversa ou na pasta compartilhada):",
      lista,
      "",
      "Responda SOMENTE com uma tabela em texto separado por TAB (formato TSV), sem comentários antes ou depois,",
      "com exatamente esta primeira linha de cabeçalho:",
      COLUNAS.join("\t"),
      "",
      "Regras:",
      "1. Uma linha por documento. Relatório anual de consumo de energia: uma linha por mês (coluna mes de 1 a 12, quantidade em kWh do mês).",
      `2. tipo: ${TIPOS_TABELA.join(" | ")}.`,
      "3. Datas no formato AAAA-MM-DD. ano com 4 dígitos. mes de 1 a 12 = mês de REFERÊNCIA do consumo (não o mês de emissão).",
      "4. quantidade: só o número, com ponto como separador decimal e sem separador de milhar (ex.: 41200 ou 18.4).",
      "5. unidade exatamente como no documento (kWh, MWh, L, m3, kg, t).",
      "6. cnpj: o CNPJ do cliente/destinatário (a organização acima), não o do fornecedor.",
      "7. combustivel: o nome como está no documento (ex.: Óleo diesel S10, Gasolina comum, GLP).",
      "8. uso: frota | estacionario | biomassa, ou vazio se o documento não disser.",
      "9. Não invente nem estime: se não encontrar um valor, deixe a célula vazia e reduza a confiança.",
      "10. confianca: número de 0 a 1 para a leitura da linha.",
      "11. trecho_fonte: copie o trecho literal do documento de onde saiu a quantidade.",
      "12. Não calcule emissões e não converta unidades.",
    ].join("\n");
  }

  function semAcentoMin(t) { return L.semAcento(String(t || "")).toLowerCase().trim(); }

  /** Divide o texto colado em linhas de células. Aceita TSV, CSV (; ou ,) e tabela Markdown. */
  function dividir(texto) {
    let t = String(texto || "").replace(/\r/g, "").replace(/^\s*```[a-z]*\s*$/gim, "").trim();
    const linhas = t.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!linhas.length) return { cab: [], linhas: [] };
    let partir;
    if (linhas[0].trim().startsWith("|")) {
      partir = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const filtradas = linhas.filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l));
      return { cab: partir(filtradas[0]), linhas: filtradas.slice(1).map(partir) };
    }
    const d = linhas[0].includes("\t") ? "\t" : linhas[0].includes(";") ? ";" : ",";
    partir = (l) => {
      const out = []; let cur = "", q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === d && !q) { out.push(cur.trim()); cur = ""; } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    return { cab: partir(linhas[0]), linhas: linhas.slice(1).map(partir) };
  }

  /**
   * Importa a tabela colada. Retorna { evidencias, erros, avisos }.
   * origem: chave de ORIGENS; ferramenta: texto livre (nome e versão).
   */
  function importarTabela(texto, org, { origem = "outra_ia", ferramenta = "", data = null } = {}) {
    const erros = [], avisos = [];
    const { cab, linhas } = dividir(texto);
    const idx = {};
    cab.forEach((c, i) => { const k = semAcentoMin(c).replace(/\s+/g, "_"); if (COLUNAS.includes(k)) idx[k] = i; });
    for (const obrig of ["arquivo", "tipo", "quantidade", "unidade"]) if (!(obrig in idx)) erros.push(`Cabeçalho sem a coluna «${obrig}». Use o cabeçalho do pedido.`);
    if (erros.length) return { evidencias: [], erros, avisos };
    const manual = origem === "manual";
    const nomeFerramenta = manual ? "preenchimento manual" : (ferramenta.trim() || ORIGENS[origem] || "IA externa");
    const porArquivoRelatorio = new Map();
    const evidencias = [];
    linhas.forEach((cel, i) => {
      const n = i + 2;
      const v = (k) => (k in idx && cel[idx[k]] !== undefined ? cel[idx[k]].trim() : "");
      if (cel.every((c) => !c)) return;
      const arquivo = v("arquivo");
      const tipo = semAcentoMin(v("tipo")).replace(/\s+/g, "_");
      const errosLinha = [];
      if (!arquivo) errosLinha.push("arquivo vazio");
      if (!TIPOS_TABELA.includes(tipo)) errosLinha.push(`tipo «${v("tipo")}» inválido`);
      const qTexto = v("quantidade");
      const quantidade = qTexto ? L.lerNumero(qTexto) : null;
      if (qTexto && quantidade === null) errosLinha.push(`quantidade «${qTexto}» não é número`);
      if (qTexto && /^[1-9]\d{0,2}(\.\d{3})+$/.test(qTexto)) avisos.push(`Linha ${n}: «${qTexto}» foi lido como ${L.fmt(quantidade, 0)} (ponto como milhar). Confira.`);
      if (["fatura_energia", "nota_combustivel", "irec", "relatorio_anual_energia"].includes(tipo) && quantidade === null) errosLinha.push("quantidade vazia");
      const mesT = v("mes"); const mes = mesT ? Number(mesT) : null;
      if (mesT && !(Number.isInteger(mes) && mes >= 1 && mes <= 12)) errosLinha.push(`mês «${mesT}» fora de 1 a 12`);
      const anoT = v("ano"); const ano = anoT ? Number(anoT) : null;
      if (anoT && !/^\d{4}$/.test(anoT)) errosLinha.push(`ano «${anoT}» inválido`);
      for (const k of ["periodo_inicio", "periodo_fim"]) if (v(k) && !/^\d{4}-\d{2}-\d{2}$/.test(v(k))) errosLinha.push(`${k} «${v(k)}» fora do formato AAAA-MM-DD`);
      const cTexto = v("confianca"); let conf = cTexto ? L.lerNumero(cTexto.replace("%", "")) : null;
      if (conf !== null && conf > 1) conf = conf / 100;
      if (cTexto && (conf === null || conf < 0 || conf > 1)) errosLinha.push(`confiança «${cTexto}» fora de 0 a 1`);
      const cnpj = v("cnpj");
      if (cnpj && L.somenteDigitos(cnpj).length !== 14) avisos.push(`Linha ${n}: CNPJ «${cnpj}» não tem 14 dígitos.`);
      else if (cnpj && !L.cnpjValido(cnpj)) avisos.push(`Linha ${n}: CNPJ «${cnpj}» com dígito verificador inválido.`);
      const usoT = semAcentoMin(v("uso"));
      const uso = ["frota", "estacionario", "biomassa"].includes(usoT) ? usoT : null;
      if (usoT && !uso) avisos.push(`Linha ${n}: uso «${v("uso")}» ignorado (use frota, estacionario ou biomassa).`);
      if (errosLinha.length) { erros.push(`Linha ${n}: ${errosLinha.join("; ")}.`); return; }
      const confianca = conf !== null ? conf : manual ? 0.9 : 0.5;
      if (tipo === "relatorio_anual_energia") {
        let ev = porArquivoRelatorio.get(arquivo);
        if (!ev) {
          ev = novaEvidencia({ arquivo, tipo, cnpj: cnpj ? L.formatarCnpj(cnpj) : null, numero_documento: v("numero_documento") || null,
            periodo_inicio: v("periodo_inicio") || null, periodo_fim: v("periodo_fim") || null, ano, mes: null, combustivel: null, uso: null,
            quantidade: 0, unidade: "kWh", meses_kwh: [], confianca, trecho_fonte: v("trecho_fonte") || null, observacao: v("observacao") || null });
          porArquivoRelatorio.set(arquivo, ev); evidencias.push(ev);
        }
        if (!mes) { erros.push(`Linha ${n}: relatório anual precisa de uma linha por mês (coluna mes).`); return; }
        const [kwh] = L.converter(quantidade, v("unidade") || "kWh", "kWh");
        if (kwh === null) { erros.push(`Linha ${n}: unidade «${v("unidade")}» do relatório não é kWh nem MWh.`); return; }
        ev.meses_kwh = ev.meses_kwh.filter((x) => x.mes !== mes).concat([{ mes, kwh }]).sort((a, b) => a.mes - b.mes);
        ev.quantidade = ev.meses_kwh.reduce((s, x) => s + x.kwh, 0);
        ev.confianca = Math.min(ev.confianca, confianca);
        if (!ev.ano && ano) ev.ano = ano;
        return;
      }
      evidencias.push(novaEvidencia({ arquivo, tipo, cnpj: cnpj ? L.formatarCnpj(cnpj) : null, numero_documento: v("numero_documento") || null,
        periodo_inicio: v("periodo_inicio") || null, periodo_fim: v("periodo_fim") || null, ano, mes, combustivel: v("combustivel") || null,
        uso, quantidade, unidade: v("unidade") || null, meses_kwh: [], confianca, trecho_fonte: v("trecho_fonte") || null, observacao: v("observacao") || null }));
    });
    function novaEvidencia(campos) {
      return Object.assign({ codigo: null, metodo_leitura: manual ? "manual" : "ia_externa", ferramenta_ia: manual ? null : nomeFerramenta,
        origem_ia: origem, importado_em: data }, campos);
    }
    if (!linhas.length) erros.push("A tabela não tem linhas abaixo do cabeçalho.");
    return { evidencias, erros, avisos };
  }

  Object.assign(L, { COLUNAS_TABELA: COLUNAS, TIPOS_TABELA, ORIGENS_LEITURA: ORIGENS, gerarPedido, importarTabela, dividirTabela: dividir });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
