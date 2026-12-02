/* Preenche a planilha oficial SEDEST editando só o XML das células de entrada (porta de auditor/planilha.py).
   Fórmulas, estilos, validações e formatação condicional ficam como no modelo. Usa JSZip local. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const FOLHAS = { declaracao: "xl/worksheets/sheet7.xml", gerais: "xl/worksheets/sheet2.xml",
    unidades: "xl/worksheets/sheet3.xml", certificados: "xl/worksheets/sheet4.xml" };
  const MARCAS = { "xl/worksheets/sheet7.xml": "R6*T6", "xl/worksheets/sheet2.xml": "Verificação!H41",
    "xl/worksheets/sheet3.xml": "Apoio_relatório!$A$5:$A$6", "xl/worksheets/sheet4.xml": "Informações Gerais" };
  const ENTRADAS = [];
  for (let l = 6; l < 16; l++) ENTRADAS.push(`C${l}`);
  for (let l = 6; l < 34; l++) ENTRADAS.push(`K${l}`);
  for (let l = 37; l < 49; l++) ENTRADAS.push(`K${l}`);
  for (let l = 6; l < 18; l++) ENTRADAS.push(`R${l}`);
  const RESIDUOS = ["F41", "H41"];

  const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  function numeroXml(v) {
    const n = Number(v);
    if (Math.abs(n - Math.round(n)) < 1e-9 && Math.abs(n) < 1e15) return String(Math.round(n));
    return n.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  }
  function render(ref, estilo, valor) {
    const s = estilo ? ` s="${estilo}"` : "";
    if (valor === null || valor === undefined) return `<c r="${ref}"${s}/>`;
    if (typeof valor === "number") return `<c r="${ref}"${s}><v>${numeroXml(valor)}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`;
  }
  function substituir(xml, atualizacoes) {
    const refs = Object.keys(atualizacoes);
    if (!refs.length) return xml;
    const vistas = new Set();
    const novo = xml.replace(/<c r="([A-Z]{1,3}[0-9]+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g, (todo, ref, attrs) => {
      if (!(ref in atualizacoes)) return todo;
      if (todo.includes("<f")) throw new Error(`A célula ${ref} contém fórmula e não pode ser sobrescrita.`);
      vistas.add(ref);
      const est = attrs.match(/\ss="([^"]+)"/);
      return render(ref, est ? est[1] : null, atualizacoes[ref]);
    });
    const falt = refs.filter((r) => !vistas.has(r)).sort();
    if (falt.length) throw new Error(`Células ausentes na planilha: ${falt.join(", ")}`);
    return novo;
  }
  function serialExcel(iso) {
    const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
    return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
  }
  const preenchido = (v) => v !== null && v !== undefined && String(v).trim() !== "";
  function somente(obj) { const o = {}; for (const [k, v] of Object.entries(obj)) if (preenchido(v)) o[k] = v; return o; }

  function textos(org, resultado, aprovacao) {
    const observacao = aprovacao && aprovacao.aprovada_em
      ? `Revisão humana registrada no Auditor de evidências (LESP/PPGEP-UTFPR, Nível 1) em ${aprovacao.aprovada_em}` +
        (aprovacao.responsavel ? ` por ${aprovacao.responsavel}` : "") +
        ". Pendências foram aceitas, corrigidas ou rejeitadas por uma pessoa. Isto não é decisão da Comissão de Avaliação da SEDEST."
      : `RASCUNHO gerado pelo Auditor de evidências (LESP/PPGEP-UTFPR, Nível 1). Há ${resultado.bloqueios_abertos} pendência(s) bloqueante(s) em aberto. Os valores não são definitivos e não substituem a avaliação da SEDEST.`;
    return Object.assign(somente({
      F6: org.razao_social, F7: org.cnpj ? L.formatarCnpj(org.cnpj) : null, H7: org.municipio, F8: org.endereco, F9: org.cep, H9: org.cnae,
      F15: org.responsavel_nome, H15: org.responsavel_telefone, F16: org.responsavel_cargo, H16: org.responsavel_celular,
      F17: org.responsavel_email, H17: org.organizacao_email, F19: org.direcao_nome, H19: org.direcao_telefone,
      F20: org.direcao_cargo, H20: org.direcao_celular, F21: org.direcao_email,
    }), {
      H26: org.modalidade || "Mercado Interno", H29: org.declaracao || "Declaração Simplificada",
      E32: `Fatores ${resultado.fatores_versao}, parâmetros 2025 da planilha SEDEST. I-REC não abate o Escopo II da declaração simplificada.`,
      E33: observacao,
    });
  }
  function numerosGerais(org) {
    const o = {};
    for (const [cel, k] of [["H8", "numero"], ["F10", "funcionarios"], ["H11", "receita"], ["F12", "latitude"], ["H12", "longitude"]]) {
      if (preenchido(org[k]) && Number.isFinite(Number(org[k]))) o[cel] = Number(org[k]);
    }
    return o;
  }
  function unidades(org) {
    const partes = [org.endereco, org.numero ? `nº ${org.numero}` : null, org.municipio ? `${org.municipio}/PR` : null, org.cep ? `CEP ${org.cep}` : null].filter(preenchido);
    return Object.assign(somente({ A4: org.cnpj ? L.formatarCnpj(org.cnpj) : null, B4: org.razao_social, C4: partes.join(", "), H4: org.municipio }), { I4: "Sim", J4: "Sede" });
  }

  /** Mapa folha → células a gravar. Exposto para testes. */
  function pacoteCelulas(org, resultado, aprovacao) {
    const declaracao = {};
    for (const c of ENTRADAS) declaracao[c] = null;
    Object.assign(declaracao, resultado.entradas_declaracao);
    const cert = resultado.certificado;
    const certificados = cert ? { E5: cert.titulo, F5: cert.descricao, H5: cert.dimensao, I5: cert.ods,
      J5: serialExcel(cert.data_emissao), K5: serialExcel(cert.data_validade), L5: cert.arquivo } : {};
    const gerais = Object.assign(textos(org, resultado, aprovacao), numerosGerais(org));
    for (const c of RESIDUOS) gerais[c] = null;
    return { [FOLHAS.declaracao]: declaracao, [FOLHAS.certificados]: certificados, [FOLHAS.gerais]: gerais, [FOLHAS.unidades]: unidades(org) };
  }

  function base64ParaBytes(b64) {
    if (typeof atob === "function") { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }

  /** Gera o .xlsx preenchido. Retorna Uint8Array. */
  async function preencherPlanilha(org, resultado, aprovacao, opcoes = {}) {
    const JSZipLib = opcoes.JSZip || g.JSZip;
    const modelo = opcoes.modelo || base64ParaBytes(g.LESP_MODELO_XLSX);
    const zip = await JSZipLib.loadAsync(modelo);
    const pacote = pacoteCelulas(org, resultado, aprovacao);
    for (const [nome, marca] of Object.entries(MARCAS)) {
      const xml = await zip.file(nome).async("string");
      if (!xml.includes(marca)) throw new Error(`A folha ${nome} não parece ser a planilha SEDEST esperada.`);
    }
    for (const [nome, valores] of Object.entries(pacote)) {
      const xml = await zip.file(nome).async("string");
      zip.file(nome, substituir(xml, valores));
    }
    let wb = await zip.file("xl/workbook.xml").async("string");
    const antigo = '<calcPr calcId="191029"/>';
    if (!wb.includes(antigo)) throw new Error("calcPr da planilha mudou; a gravação foi interrompida.");
    zip.file("xl/workbook.xml", wb.replace(antigo, '<calcPr calcId="191029" fullCalcOnLoad="1"/>'));
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 },
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  Object.assign(L, { preencherPlanilha, pacoteCelulas, ENTRADAS_DECLARACAO: ENTRADAS, base64ParaBytes });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
