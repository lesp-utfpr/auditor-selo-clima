/* Leitura SEM IA, no próprio navegador: PDF com camada de texto (pdf.js local) e XML de NF-e.
   Nada é enviado a servidor. Arquivo sem texto (digitalizado, foto) vira pendência
   «Documento não reconhecido» com o botão «Copiar pedido» para leitura por IA externa ou à mão. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const { semAcento, lerNumero, somenteDigitos, formatarCnpj, normalizarUnidade } = L;
  const MESES_N = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const RE_CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
  const RE_CODIGO_DEMO = /C[óo]digo da evid[êe]ncia hipot[ée]tica:\s*(EV-[A-Z0-9-]+)/;

  function norm(t) { return semAcento(String(t || "")).toLowerCase(); }

  /** Agrupa os itens de texto do pdf.js em linhas (mesma altura), da esquerda para a direita. */
  function linhasDeItens(itens) {
    const linhas = [];
    const ordenados = itens.filter((i) => i.str && i.str.trim()).map((i) => ({ y: i.transform[5], x: i.transform[4], s: i.str }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    for (const it of ordenados) {
      const ult = linhas[linhas.length - 1];
      if (ult && Math.abs(ult.y - it.y) <= 2) ult.partes.push(it); else linhas.push({ y: it.y, partes: [it] });
    }
    return linhas.map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s).join(" ").replace(/\s+/g, " ").trim());
  }

  function dataIso(t) {
    if (!t) return null;
    let m = String(t).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = String(t).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return null;
  }
  function mesDeTexto(t) {
    const n = norm(t).trim();
    let m = n.match(/^(\d{1,2})(?:\/(\d{4}))?$/);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return Number(m[1]);
    for (let i = 0; i < 12; i++) if (n.startsWith(MESES_N[i]) || n.startsWith(MESES_N[i].slice(0, 3) + "/") || n === MESES_N[i].slice(0, 3)) return i + 1;
    return null;
  }

  const ROTULOS = {
    fornecedor: ["fornecedor", "distribuidora", "concessionaria", "emitente", "posto", "revendedor"],
    organizacao: ["organizacao", "cliente", "destinatario", "razao social", "consumidor", "titular"],
    cnpj: ["cnpj", "cnpj do cliente", "cnpj do destinatario", "cnpj/cpf"],
    documento: ["documento", "numero do documento", "nota fiscal", "no da nota", "n da nota", "numero da nota", "nf-e", "numero", "fatura"],
    periodo: ["periodo", "periodo de leitura", "periodo de referencia", "vigencia"],
    ano: ["ano de referencia", "ano", "ano-base"],
    mes: ["mes de referencia da fatura", "mes de referencia", "referencia", "mes/ano", "mes"],
    combustivel: ["combustivel", "produto"],
    uso: ["uso", "finalidade", "aplicacao"],
    quantidade: ["quantidade", "consumo", "consumo total", "consumo (kwh)", "consumo kwh", "volume", "energia"],
  };

  function mapaRotulos(linhas) {
    const mapa = {};
    for (const linha of linhas) {
      const m = linha.match(/^\s*([^:]{2,60}?)\s*:\s*(.+?)\s*$/);
      if (!m) continue;
      const k = norm(m[1]).replace(/[º°]/g, "o").replace(/\s+/g, " ").trim();
      if (!(k in mapa)) mapa[k] = m[2];
    }
    return mapa;
  }
  function rotulo(mapa, campo) {
    for (const k of ROTULOS[campo]) if (mapa[k] !== undefined && !/^[—-]$/.test(mapa[k].trim())) return mapa[k].trim();
    return null;
  }

  function detectarTipo(n, linhas) {
    const mesesComKwh = linhas.filter((l) => { const x = norm(l); return MESES_N.some((m) => x.startsWith(m)) && /kwh|nao informado/.test(x); }).length;
    if (/comprovante de inscricao e (de )?situacao cadastral/.test(n)) return "cartao_cnpj";
    if (/^certidao|\ncertidao/.test(n)) return "certidao";
    if (/instrucao interna/.test(n)) return "instrucao_interna";
    if (/memoria de calculo/.test(n)) return "memoria_calculo";
    if (/recarga/.test(n) && /(refrigerante|r-22|r-410|r-134|gas)/.test(n)) return "recarga_gas";
    if (/relatorio anual|historico de consumo|consumo mensal informado/.test(n) || mesesComKwh >= 3) return "relatorio_anual_energia";
    if (/i-rec|\birec\b|certificado de energia renovavel/.test(n)) return "irec";
    if (/(fatura|conta) de energia|energia eletrica/.test(n) && /kwh/.test(n)) return "fatura_energia";
    if (/combustivel|diesel|gasolina|etanol|\bglp\b|\bgnv\b|biodiesel|lenha|oleo combustivel/.test(n)) return "nota_combustivel";
    return null;
  }

  /** Lê o texto de um PDF e devolve uma evidência no esquema do motor. */
  function lerTexto(linhas, arquivo, org, codigoSugerido) {
    const textoTodo = linhas.join("\n");
    const n = norm(textoTodo);
    const mapa = mapaRotulos(linhas);
    const codigoDemo = textoTodo.match(RE_CODIGO_DEMO);
    const codigo = codigoDemo ? codigoDemo[1] : codigoSugerido;
    const base = { codigo, arquivo, metodo_leitura: "texto_pdf", trecho_fonte: null };
    if (textoTodo.replace(/\s/g, "").length < 25) {
      return Object.assign(base, { tipo: "outro", confianca: 0.1, aguardando_ia: true, metodo_leitura: "sem_texto",
        observacao: `«${arquivo}» não tem texto selecionável (parece digitalizado ou foto). Nada foi lançado. Use «Copiar pedido» para ler com IA externa ou preencha a tabela à mão.` });
    }
    const tipo = detectarTipo(n, linhas);
    if (!tipo) {
      return Object.assign(base, { tipo: "outro", confianca: 0.2, aguardando_ia: true,
        observacao: `O texto de «${arquivo}» não foi reconhecido como fatura de energia, nota de combustível, relatório anual, I-REC ou documento de cadastro. Nada foi lançado. Use «Copiar pedido» ou preencha a tabela à mão.` });
    }
    let heuristico = false;
    const faltando = [];
    const ev = Object.assign(base, { tipo, fornecedor: rotulo(mapa, "fornecedor"), organizacao: rotulo(mapa, "organizacao"),
      cnpj: null, numero_documento: rotulo(mapa, "documento"), periodo_inicio: null, periodo_fim: null, ano: null, mes: null,
      combustivel: null, uso: null, quantidade: null, unidade: null, meses_kwh: [], observacao: null });

    // CNPJ: o da organização, se aparecer; senão o rotulado; senão o primeiro do texto.
    const achados = (textoTodo.match(RE_CNPJ) || []).map(formatarCnpj);
    const rot = rotulo(mapa, "cnpj");
    if (achados.some((c) => L.mesmoCnpj(c, org && org.cnpj))) ev.cnpj = formatarCnpj(org.cnpj);
    else if (rot && somenteDigitos(rot).length === 14) ev.cnpj = formatarCnpj(rot);
    else if (achados.length) { ev.cnpj = achados[0]; heuristico = true; }

    const per = rotulo(mapa, "periodo");
    if (per) {
      const datas = per.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/g) || [];
      ev.periodo_inicio = dataIso(datas[0]); ev.periodo_fim = dataIso(datas[1] || datas[0]);
    }
    const anoR = rotulo(mapa, "ano");
    if (anoR && /\b(19|20)\d{2}\b/.test(anoR)) ev.ano = Number(anoR.match(/\b(19|20)\d{2}\b/)[0]);
    const mesR = rotulo(mapa, "mes");
    if (mesR) {
      ev.mes = mesDeTexto(mesR);
      const a = mesR.match(/\b(20\d{2})\b/); if (a && !ev.ano) ev.ano = Number(a[1]);
    }
    if (!ev.mes && tipo === "fatura_energia") {
      const m = n.match(/(?:referencia|mes\/ano)[^0-9a-z]{0,12}(\d{2})\/(20\d{2})/) || n.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\/(20\d{2})/);
      if (m) { ev.mes = /\d/.test(m[1]) ? Number(m[1]) : MESES_N.findIndex((x) => x.startsWith(m[1])) + 1; if (!ev.ano) ev.ano = Number(m[2]); heuristico = true; }
    }
    if (!ev.ano && ev.periodo_fim) ev.ano = Number(ev.periodo_fim.slice(0, 4));

    const comb = rotulo(mapa, "combustivel");
    if (comb) ev.combustivel = comb;
    const uso = rotulo(mapa, "uso");
    if (uso) { const u = norm(uso); ev.uso = /frota|veicul|movel|transporte/.test(u) ? "frota" : /biomassa/.test(u) ? "biomassa" : /estacion|caldeira|forno|fixa|gerador/.test(u) ? "estacionario" : null; }

    const qtd = rotulo(mapa, "quantidade");
    if (qtd) {
      const m = qtd.match(/(-?[\d.,]+)\s*([A-Za-z³0-9/]+)?/);
      if (m) { ev.quantidade = lerNumero(m[1]); ev.unidade = m[2] || null; ev.trecho_fonte = qtd; }
    }
    if (ev.quantidade === null && tipo === "fatura_energia") {
      const m = textoTodo.match(/consumo[^\n0-9]{0,40}?([\d.]+(?:,\d+)?)\s*kwh/i) || textoTodo.match(/([\d.]+(?:,\d+)?)\s*kWh/);
      if (m) { ev.quantidade = lerNumero(m[1]); ev.unidade = "kWh"; ev.trecho_fonte = m[0]; heuristico = true; }
    }
    if (tipo === "relatorio_anual_energia") {
      for (const linha of linhas) {
        const x = norm(linha);
        const i = MESES_N.findIndex((m) => x.startsWith(m));
        if (i < 0) continue;
        const m = linha.match(/([\d.]+(?:,\d+)?)\s*(kwh|mwh)/i);
        if (!m) continue;
        let v = lerNumero(m[1]); if (/mwh/i.test(m[2])) v = v * 1000;
        ev.meses_kwh.push({ mes: i + 1, kwh: v });
      }
      if (!ev.meses_kwh.length) faltando.push("consumo mensal");
      else { ev.quantidade = ev.meses_kwh.reduce((a, b) => a + b.kwh, 0); ev.unidade = "kWh"; }
    } else if (["fatura_energia", "nota_combustivel", "irec", "recarga_gas"].includes(tipo) && ev.quantidade === null) {
      faltando.push("quantidade");
    }
    if (tipo === "nota_combustivel" && !ev.combustivel) {
      const m = n.match(/oleo diesel|diesel|gasolina|etanol|biodiesel|\bglp\b|\bgnv\b|lenha|oleo combustivel/);
      if (m) { ev.combustivel = m[0]; heuristico = true; } else faltando.push("combustível");
    }
    if (faltando.length && ["fatura_energia", "nota_combustivel", "relatorio_anual_energia", "irec"].includes(tipo)) {
      return Object.assign(base, { tipo: "outro", confianca: 0.3, aguardando_ia: true, tipo_provavel: tipo,
        observacao: `«${arquivo}» parece ser ${tipo.replace(/_/g, " ")}, mas a leitura sem IA não encontrou: ${faltando.join(", ")}. Nada foi lançado. Use «Copiar pedido» ou preencha a tabela à mão.` });
    }
    let c = 0.95;
    if (heuristico) c = 0.65;
    if (!ev.cnpj) c -= 0.05;
    if (!ev.ano) c -= 0.05;
    if (tipo === "fatura_energia" && !ev.mes) c -= 0.1;
    ev.confianca = Math.round(c * 100) / 100;
    if (heuristico) ev.observacao = "Leitura sem IA por padrão de texto (sem rótulo explícito). Conferir no documento.";
    return ev;
  }

  async function textoPdf(bytes, pdfjs) {
    const lib = pdfjs || g.pdfjsLib;
    if (!lib) throw new Error("pdf.js não foi carregado.");
    const doc = await lib.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
    const linhas = [];
    for (let p = 1; p <= Math.min(doc.numPages, 8); p++) {
      const pagina = await doc.getPage(p);
      const conteudo = await pagina.getTextContent();
      linhas.push(...linhasDeItens(conteudo.items));
    }
    await doc.destroy();
    return linhas;
  }

  // ---------- NF-e ----------
  function tag(xml, nome) { const m = xml.match(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`)); return m ? m[1].trim() : null; }
  function tags(xml, nome) { const r = new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, "g"); const o = []; let m; while ((m = r.exec(xml))) o.push(m[1]); return o; }
  function nomeCombustivelAnp(desc) {
    const d = norm(desc).toUpperCase();
    if (/BIODIESEL|B100/.test(d)) return "Biodiesel (B100)";
    if (/DIESEL/.test(d)) return "Óleo diesel (comercial)";
    if (/GASOLINA/.test(d) && !/AVIACAO/.test(d)) return "Gasolina automotiva (comercial)";
    if (/ETANOL|ALCOOL/.test(d)) return "Etanol";
    if (/\bGLP\b|GAS LIQUEFEITO/.test(d)) return "GLP";
    if (/\bGNV\b|GAS NATURAL VEICULAR/.test(d)) return "GNV";
    if (/LENHA/.test(d)) return "Lenha";
    if (/OLEO COMBUSTIVEL|\bBPF\b/.test(d)) return "Óleo combustível";
    return null;
  }
  /** Lê um XML de NF-e (modelo 55/65). Cada item de combustível vira uma evidência. */
  function lerNFe(xml, arquivo, org, prefixo) {
    const inf = tag(xml, "infNFe");
    if (!inf) return [{ codigo: prefixo, arquivo, tipo: "outro", confianca: 0.2, aguardando_ia: true, metodo_leitura: "xml",
      observacao: `«${arquivo}» não é um XML de NF-e (não há <infNFe>). Nada foi lançado.` }];
    const idm = xml.match(/<(?:\w+:)?infNFe[^>]*\sId="NFe(\d{44})"/);
    const chave = idm ? idm[1] : null;
    const ide = tag(inf, "ide") || "", emit = tag(inf, "emit") || "", dest = tag(inf, "dest") || "";
    const nNF = tag(ide, "nNF"), serie = tag(ide, "serie");
    const data = dataIso(tag(ide, "dhEmi") || tag(ide, "dEmi"));
    const cnpjDest = tag(dest, "CNPJ");
    const dets = tags(inf, "det");
    const itens = [];
    dets.forEach((det, i) => {
      const prod = tag(det, "prod") || det;
      const comb = tag(prod, "comb");
      const desc = (comb && tag(comb, "descANP")) || tag(prod, "xProd") || "";
      const nome = nomeCombustivelAnp(desc) || (comb ? desc : null);
      if (!nome) return;
      itens.push({ i, nome, desc, xProd: tag(prod, "xProd"), q: lerNumero(tag(prod, "qCom")), u: tag(prod, "uCom") });
    });
    if (!itens.length) return [{ codigo: prefixo, arquivo, tipo: "outro", confianca: 0.3, aguardando_ia: false, metodo_leitura: "xml",
      numero_documento: nNF ? `NF-e ${nNF}` : null,
      observacao: `A NF-e ${nNF || ""} de «${arquivo}» não tem item de combustível reconhecido. Nada foi lançado.` }];
    return itens.map((it, k) => ({
      codigo: itens.length > 1 ? `${prefixo}-${k + 1}` : prefixo, arquivo, tipo: "nota_combustivel", metodo_leitura: "xml",
      fornecedor: tag(emit, "xNome"), organizacao: tag(dest, "xNome"), cnpj: cnpjDest ? formatarCnpj(cnpjDest) : null,
      numero_documento: `NF-e ${nNF}${serie ? ` série ${serie}` : ""}${itens.length > 1 ? ` item ${it.i + 1}` : ""}`,
      periodo_inicio: data, periodo_fim: data, ano: data ? Number(data.slice(0, 4)) : null, mes: data ? Number(data.slice(5, 7)) : null,
      combustivel: it.nome, uso: null, quantidade: it.q, unidade: it.u ? normalizarUnidade(it.u) : null, meses_kwh: [],
      confianca: it.q !== null ? 0.99 : 0.4, trecho_fonte: `${it.xProd || it.desc}: qCom ${tag(dets[it.i], "qCom")} ${it.u || ""}`,
      observacao: `NF-e${chave ? ` chave ${chave}` : ""}. O XML não informa o uso (frota, fonte fixa ou biomassa): confirme na revisão.`,
    }));
  }

  let contador = 0;
  function novoCodigo(nome) {
    contador += 1;
    const base = L.slugificar(String(nome).replace(/\.[^.]+$/, "")).toUpperCase().slice(0, 18) || "ARQ";
    return `EV-${base}-${Date.now().toString(36).slice(-4).toUpperCase()}${contador}`;
  }

  /** Lê um arquivo do navegador (File) ou {name, bytes}. Devolve lista de evidências. */
  async function lerArquivo(arq, org, opcoes = {}) {
    const nome = arq.name;
    const ext = (nome.match(/\.([^.]+)$/) || [, ""])[1].toLowerCase();
    // Atenção: Blob.prototype.bytes() existe nos navegadores novos; só usa .bytes quando já é Uint8Array (testes no Node).
    const bytes = arq.bytes instanceof Uint8Array ? arq.bytes : new Uint8Array(await arq.arrayBuffer());
    const codigo = opcoes.codigo || novoCodigo(nome);
    if (ext === "xml") return lerNFe(new TextDecoder("utf-8").decode(bytes), nome, org, codigo);
    if (ext === "pdf") {
      let linhas;
      try { linhas = await textoPdf(bytes.slice(0), opcoes.pdfjs); } catch (e) {
        return [{ codigo, arquivo: nome, tipo: "outro", confianca: 0.1, aguardando_ia: true, metodo_leitura: "sem_texto",
          observacao: `Não foi possível abrir «${nome}» como PDF (${e.message}). Use «Copiar pedido» ou preencha a tabela à mão.` }];
      }
      return [lerTexto(linhas, nome, org, codigo)];
    }
    return [{ codigo, arquivo: nome, tipo: "outro", confianca: 0.1, aguardando_ia: true, metodo_leitura: "sem_texto",
      observacao: `«${nome}» é imagem ou formato sem leitura automática no Nível 1. Nada foi lançado. Use «Copiar pedido» ou preencha a tabela à mão.` }];
  }

  Object.assign(L, { linhasDeItens, lerTexto, textoPdf, lerNFe, lerArquivo, nomeCombustivelAnp });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
