/* Utilitários do motor do Nível 1. Porta fiel de auditor/cnpj.py, auditor/unidades.py e auditor/nomes.py. */
(function (g) {
  "use strict";
  const L = (g.LESP = g.LESP || {});

  L.MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

  function capitalizar(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t; }

  // Arredondamento com a mesma regra do format() do Python (meio para o par quando o empate é exato).
  function fixo(numero, casas) {
    const fator = Math.pow(10, casas);
    const escalado = numero * fator;
    const piso = Math.floor(escalado);
    if (escalado - piso === 0.5 && Number.isFinite(escalado) && Math.abs(escalado) < 2 ** 52) {
      const par = piso % 2 === 0 ? piso : piso + 1;
      const s = (par / fator).toFixed(casas);
      return s;
    }
    return numero.toFixed(casas);
  }

  /** Igual a regras._fmt: milhar com ponto, decimal com vírgula, zeros finais removidos. */
  function fmt(numero, casas = 2) {
    numero = Number(numero) || 0;
    const neg = numero < 0;
    let texto = fixo(Math.abs(numero), casas);
    let [inteiro, fracao] = texto.split(".");
    inteiro = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (fracao !== undefined) {
      fracao = fracao.replace(/0+$/, "");
      texto = fracao ? `${inteiro}.${fracao}` : inteiro;
    } else texto = inteiro;
    texto = texto.replace(/,/g, "X").replace(/\./g, ",").replace(/X/g, ".");
    return (neg && texto !== "0" ? "-" : "") + texto;
  }

  /** str() do Python para campos float (quantidade). */
  function pyFloat(valor) {
    if (valor === null || valor === undefined) return "None";
    const n = Number(valor);
    if (Number.isInteger(n)) return `${n}.0`;
    return String(n);
  }

  // ---- CNPJ ----
  function somenteDigitos(v) { return String(v || "").replace(/\D/g, ""); }
  function digitoVerificador(base) {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < pesos.length; i++) soma += Number(base[i]) * pesos[i];
    const resto = soma % 11;
    return resto < 2 ? "0" : String(11 - resto);
  }
  function cnpjValido(v) {
    const d = somenteDigitos(v);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    const p = digitoVerificador(d.slice(0, 12));
    const s = digitoVerificador(d.slice(0, 12) + p);
    return d.slice(12) === p + s;
  }
  function formatarCnpj(v) {
    const d = somenteDigitos(v);
    if (d.length !== 14) return String(v || "");
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  function mesmoCnpj(a, b) { const x = somenteDigitos(a), y = somenteDigitos(b); return Boolean(x) && x === y; }

  // ---- unidades ----
  const MAPA_UNIDADES = { l: "L", lt: "L", litro: "L", litros: "L", kg: "kg", quilo: "kg", quilos: "kg",
    quilograma: "kg", quilogramas: "kg", t: "t", ton: "t", tonelada: "t", toneladas: "t", m3: "m3",
    nm3: "m3", kwh: "kWh", mwh: "MWh", tj: "TJ" };
  function normalizarUnidade(u) {
    if (!u) return null;
    const chave = String(u).trim().toLowerCase().replace(/ /g, "").replace(/³/g, "3");
    return MAPA_UNIDADES[chave] || String(u).trim();
  }
  function fmtU(n) { return fmt(n, 4); }
  /** Converte só quando o fator é exato. Retorna [valor|null, texto|null]. */
  function converter(q, origem, destino) {
    const de = normalizarUnidade(origem), para = normalizarUnidade(destino);
    if (de === para) return [q, null];
    if (de === "kg" && para === "t") return [q / 1000, `${fmtU(q)} kg convertidos para ${fmtU(q / 1000)} t (1 t = 1.000 kg)`];
    if (de === "t" && para === "kg") return [q * 1000, `${fmtU(q)} t convertidos para ${fmtU(q * 1000)} kg`];
    if (de === "MWh" && para === "kWh") return [q * 1000, `${fmtU(q)} MWh convertidos para ${fmtU(q * 1000)} kWh`];
    if (de === "kWh" && para === "MWh") return [q / 1000, `${fmtU(q)} kWh convertidos para ${fmtU(q / 1000)} MWh`];
    return [null, null];
  }

  // ---- nomes do termo ----
  function semAcento(t) { return String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); }
  function slugificar(t) { return semAcento(t).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }
  function nomeConformeTermo(nome) {
    if (!nome || nome.includes("/") || nome.includes("\\")) return false;
    if (!nome.toLowerCase().endsWith(".pdf")) return false;
    if (/\s/.test(nome)) return false;
    if (!nome.slice(0, -4).includes("_")) return false;
    return /^[0-9A-Za-zÀ-ÿ._-]+\.pdf$/.test(nome);
  }
  function slugOrganizacao(rs) {
    const t = String(rs || "").replace("Ltda.", "").replace("Ltda", "").replace("S.A.", "").replace("S.A", "");
    return (slugificar(t) || "Organizacao").toUpperCase();
  }
  function nomeCanonico(ev, rs) {
    const org = slugOrganizacao(rs);
    const mm = (m) => String(m).padStart(2, "0");
    switch (ev.tipo) {
      case "fatura_energia": if (ev.ano && ev.mes) return `Fatura_energia_${ev.ano}-${mm(ev.mes)}_${org}.pdf`; break;
      case "relatorio_anual_energia": return `Relatorio_anual_energia_${org}.pdf`;
      case "irec": return `I-REC_${org}.pdf`;
      case "cartao_cnpj": return `CNPJ_${org}.pdf`;
      case "recarga_gas": return `Recarga_gas_${org}.pdf`;
      case "memoria_calculo": return `Memoria_calculo_${org}.pdf`;
      case "instrucao_interna": return `Instrucao_IREC_${org}.pdf`;
      case "nota_combustivel": {
        const c = slugificar(ev.combustivel || "combustivel");
        const p = ["estacionario", "biomassa"].includes(ev.uso) ? "Combustivel_estacionario" : "Combustivel_movel";
        const suf = ev.mes ? `_${ev.ano}-${mm(ev.mes)}` : "";
        return `${p}_${c}${suf}_${org}.pdf`;
      }
      case "certidao": return `Certidao_${slugificar(ev.numero_documento || ev.codigo)}_${org}.pdf`;
      default: break;
    }
    return `Evidencia_${slugificar(ev.codigo)}_${org}.pdf`;
  }
  function nomesUnicos(evidencias, rs) {
    const usados = new Set(), mapa = {};
    for (const ev of evidencias) {
      let nome = nomeCanonico(ev, rs);
      const ext = (ev.arquivo || "").toLowerCase().match(/\.(xml|png|jpe?g|webp)$/);
      if (ext) nome = nome.replace(/\.pdf$/, "." + ext[1]);
      if (usados.has(nome)) {
        const i = nome.lastIndexOf(".");
        nome = `${nome.slice(0, i)}_${slugificar(ev.codigo)}${nome.slice(i)}`;
      }
      usados.add(nome);
      mapa[ev.codigo] = nome;
    }
    return mapa;
  }

  /** Número escrito em pt-BR ou com ponto decimal. "12.345,6" → 12345.6; "43.950" → 43950; "18.4" → 18.4 */
  function lerNumero(texto) {
    if (texto === null || texto === undefined) return null;
    if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
    let t = String(texto).trim().replace(/\s/g, "").replace(/^R\$/, "");
    if (!t) return null;
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return Number(t);
  }

  Object.assign(L, { capitalizar, fmt, pyFloat, somenteDigitos, digitoVerificador, cnpjValido, formatarCnpj,
    mesmoCnpj, normalizarUnidade, converter, semAcento, slugificar, nomeConformeTermo, slugOrganizacao,
    nomeCanonico, nomesUnicos, lerNumero });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
