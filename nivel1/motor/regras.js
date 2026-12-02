/* Motor de regras e cálculo do Nível 1.
   Porta fiel de auditor/regras.py, auditor/calculo.py e auditor/combustiveis.py do protótipo
   (lesp-auditor-ghg). Os testes em testes/ comparam este motor com as saídas do motor Python. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const B = g.LESP_BASE;
  const { fmt, pyFloat, capitalizar, somenteDigitos, mesmoCnpj, normalizarUnidade, converter, nomeConformeTermo, semAcento } = L;
  const MESES = L.MESES;
  const ANO_BASE = B.constantes.ano_base;
  const CONFIANCA_MINIMA = B.constantes.confianca_minima;
  const LIMIAR_TCO2E = B.constantes.limiar_tco2e;
  const LIMIAR_ATIPICO = B.constantes.limiar_atipico;
  const RESIDUO_C6 = 52052, RESIDUO_R8 = 5220;
  const QUADROS = { frota: "Quadro 1 · frota", estacionario: "Quadro 2 · combustão estacionária", biomassa: "Quadro 3 · biomassa" };
  const STATUS = { aberta: "aberta", aceita: "aceita_pelo_humano", aceita_pelo_humano: "aceita_pelo_humano",
    dispensada: "rejeitada_pelo_humano", rejeitada: "rejeitada_pelo_humano", rejeitada_pelo_humano: "rejeitada_pelo_humano",
    corrigida: "corrigida" };
  const TIPOS = ["fatura_energia", "nota_combustivel", "relatorio_anual_energia", "irec", "cartao_cnpj", "certidao",
    "instrucao_interna", "memoria_calculo", "recarga_gas", "outro"];
  const USOS = ["frota", "estacionario", "biomassa"];

  // ---------- fatores ----------
  function numero(celula) {
    const v = B.valores[celula];
    if (typeof v !== "number") throw new Error(`Fator ausente: ${celula}`);
    return v;
  }
  function aplicar(celula, unidade, papel) {
    return { celula: `Fatores de Emissão!${celula}`, valor: numero(celula), unidade, papel, fonte: B.fonte, versao: B.versao };
  }
  function parte(q, celula, unidade, papel) { const f = aplicar(celula, unidade, papel); return [q * f.valor, f]; }

  const BLENDS = {
    blend_diesel_movel: ["Q54", "biodiesel no diesel comercial, média anual de 2025",
      ["E245", "CO2 do óleo diesel puro, frota"], ["F245", "CH4 do óleo diesel puro, frota"], ["G245", "N2O do óleo diesel puro, frota"],
      ["E260", "CO2 do biodiesel B100, frota"], ["F260", "CH4 do biodiesel B100, frota"], ["G260", "N2O do biodiesel B100, frota"]],
    blend_diesel_estat: ["Q54", "biodiesel no diesel comercial, média anual de 2025",
      ["D35", "CO2 do óleo diesel puro, combustão estacionária"], ["E35", "CH4 do óleo diesel puro, setor energia"], ["I35", "N2O do óleo diesel puro, setor energia"],
      ["C227", "CO2 do biodiesel B100, biomassa"], ["D227", "CH4 do biodiesel B100, biomassa"], ["H227", "N2O do biodiesel B100, biomassa"]],
    blend_gasolina_movel: ["Q53", "etanol anidro na gasolina comercial, média anual de 2025",
      ["E244", "CO2 da gasolina pura, frota"], ["F244", "CH4 da gasolina pura, frota"], ["G244", "N2O da gasolina pura, frota"],
      ["E266", "CO2 do etanol anidro, frota"], ["F266", "CH4 do etanol anidro, frota"], ["G266", "N2O do etanol anidro, frota"]],
    blend_gasolina_estat: ["Q53", "etanol anidro na gasolina comercial, média anual de 2025",
      ["D28", "CO2 da gasolina pura, combustão estacionária"], ["E28", "CH4 da gasolina pura, setor energia"], ["I28", "N2O da gasolina pura, setor energia"],
      ["C224", "CO2 do etanol anidro, biomassa"], ["D224", "CH4 do etanol anidro, biomassa"], ["H224", "N2O do etanol anidro, biomassa"]],
  };

  /** Retorna [co2, ch4, n2o, bio, fatores, alerta]. */
  function gases(especie, q) {
    const f = especie.formula, p = especie.params;
    if (BLENDS[f]) {
      const [cp, rot, pc, pm, pn, bc, bm, bn] = BLENDS[f];
      const proporcao = aplicar(cp, "fração volumétrica", rot);
      const fs = [proporcao, ...[pc, pm, pn, bc, bm, bn].map(([c, papel]) => aplicar(c, "kg/L", papel))];
      const [, puroCo2, puroCh4, puroN2o, bioCo2, bioCh4, bioN2o] = fs;
      const fossil = 1 - proporcao.valor;
      const co2 = q * fossil * puroCo2.valor;
      const ch4 = q * fossil * puroCh4.valor + q * proporcao.valor * bioCh4.valor;
      const n2o = q * fossil * puroN2o.valor + q * proporcao.valor * bioN2o.valor;
      const bio = q * proporcao.valor * bioCo2.valor;
      return [co2, ch4, n2o, bio, fs, null];
    }
    if (f === "bio_movel") {
      const [bio, fb] = parte(q, p.bio, "kg/unidade", "CO2 biogênico, frota");
      const [ch4, fc] = parte(q, p.ch4, "kg/unidade", "CH4, frota");
      const [n2o, fn] = parte(q, p.n2o, "kg/unidade", "N2O, frota");
      return [0, ch4, n2o, bio, [fb, fc, fn], null];
    }
    if (f === "fossil_movel") {
      const [co2, fa] = parte(q, p.co2, "kg/unidade", "CO2 fóssil, frota");
      const [ch4, fc] = parte(q, p.ch4, "kg/unidade", "CH4, frota");
      const [n2o, fn] = parte(q, p.n2o, "kg/unidade", "N2O, frota");
      return [co2, ch4, n2o, 0, [fa, fc, fn], null];
    }
    if (f === "simples") {
      const [co2, fa] = parte(q, p.co2, "kg/unidade", "CO2, combustão estacionária");
      const [ch4, fc] = parte(q, p.ch4, "kg/unidade", "CH4, combustão estacionária");
      const [n2o, fn] = parte(q, p.n2o, "kg/unidade", "N2O, combustão estacionária");
      return [co2, ch4, n2o, 0, [fa, fc, fn], null];
    }
    if (f === "biomassa") {
      const [bio, fb] = parte(q, p.bio, "kg/unidade", "CO2 biogênico, Quadro 3");
      const [ch4, fc] = parte(q, p.ch4, "kg/unidade", "CH4, Quadro 3");
      const [n2o, fn] = parte(q, p.n2o, "kg/unidade", "N2O, Quadro 3");
      return [0, ch4, n2o, bio, [fb, fc, fn], null];
    }
    if (f === "bagaco") {
      const [bio, fb] = parte(q, p.bio, "kg/t", "CO2 biogênico do bagaço");
      const [ch4, fc] = parte(q, p.ch4, "kg/t", "CH4 do bagaço");
      const n2o = q * B.n2o_bagaco_planilha;
      return [0, ch4, n2o, bio, [fb, fc, { celula: "Declaração Simplificada!N38", valor: B.n2o_bagaco_planilha,
        unidade: "kg/t", papel: "constante de N2O escrita na fórmula da planilha",
        fonte: "Fórmula nativa da planilha SEDEST, célula N38.", versao: B.versao }], null];
    }
    if (f === "coqueria") {
      const [co2, fa] = parte(q, p.co2, "kg/t", "CO2 do gás de coqueria");
      const [ch4, fc] = parte(q, p.ch4, "kg/t", "CH4 do gás de coqueria");
      const alerta = "A célula N13 da planilha oficial multiplica a legenda D22 pelo fator I23. " +
        "D22 contém texto, então o Excel não calcula o N2O dessa linha. " +
        "O N2O ficou de fora deste preview para não divergir em silêncio da planilha.";
      return [co2, ch4, 0, 0, [fa, fc], alerta];
    }
    throw new Error(`Fórmula desconhecida: ${f}`);
  }
  function tco2e(co2, ch4, n2o) { return (co2 * B.gwp.co2 + ch4 * B.gwp.ch4 + n2o * B.gwp.n2o) / 1000; }

  // ---------- combustíveis ----------
  function canonizar(nome) {
    if (!nome) return null;
    const chave = semAcento(nome).toLowerCase().replace(/_/g, " ").split(/\s+/).filter(Boolean).join(" ");
    return B.aliases[chave] || chave.replace(/ /g, "_");
  }
  function resolver(combustivel, uso) {
    const chave = canonizar(combustivel);
    if (!chave) return [null, "desconhecido"];
    const opcoes = B.especies.filter((e) => e.chave === chave);
    if (!opcoes.length) return [null, "desconhecido"];
    const de = (u) => opcoes.filter((e) => e.uso === u);
    if (uso === "frota") { const x = de("frota"); return x.length ? [x[0], null] : [null, "escopo"]; }
    if (uso === "estacionario") {
      const x = de("estacionario"); if (x.length) return [x[0], null];
      const b = de("biomassa"); if (b.length) return [b[0], "quadro3"];
      return [null, "escopo"];
    }
    if (uso === "biomassa") { const x = de("biomassa"); return x.length ? [x[0], null] : [null, "escopo"]; }
    if (opcoes.length === 1) return [opcoes[0], null];
    return [null, "uso"];
  }

  // ---------- regras ----------
  function pend(d) {
    return { id: d.id, codigo: d.codigo, severidade: d.severidade, titulo: d.titulo, descricao: d.descricao,
      evidencias: d.evidencias || [], celulas: d.celulas || [], status: "aberta",
      bloqueia_definitivo: d.bloqueia_definitivo !== undefined ? d.bloqueia_definitivo : ["critica", "alta"].includes(d.severidade),
      opcoes: d.opcoes || [] };
  }
  function anoFora(ev) {
    if (ev.ano !== null && ev.ano !== undefined) return Number(ev.ano) !== ANO_BASE;
    if (ev.periodo_fim && ev.periodo_fim.length >= 4 && /^\d{4}$/.test(ev.periodo_fim.slice(0, 4))) return Number(ev.periodo_fim.slice(0, 4)) !== ANO_BASE;
    return null;
  }
  const celulaMes = (m) => `R${5 + m}`;
  const mm = (m) => String(m).padStart(2, "0");
  const opcaoDe = (dec, pid) => (dec[pid] ? dec[pid].opcao || null : null);

  function marcadorExclusao(pends) {
    const s = new Set();
    for (const p of pends) if (["CNPJ_DIVERGENTE", "PERIODO_FORA_DO_ANO_BASE", "PERIODO_INDETERMINADO", "DOCUMENTO_NAO_RECONHECIDO"].includes(p.codigo)) p.evidencias.forEach((c) => s.add(c));
    return s;
  }
  function chaveQtd(it) { return JSON.stringify([it.quantidade ?? null, normalizarUnidade(it.unidade), it.tipo]); }
  function agrupaNumero(evs, fora) {
    const grupos = new Map();
    for (const ev of evs) {
      if (fora.has(ev.codigo) || ev.tipo === "outro" || !ev.numero_documento) continue;
      const k = ev.numero_documento.trim().toLowerCase();
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(ev);
    }
    return grupos;
  }
  function marcarDuplicados(evs, pends) {
    for (const [num, grupo] of agrupaNumero(evs, new Set())) {
      if (grupo.length < 2) continue;
      const iguais = new Set(grupo.map(chaveQtd)).size === 1;
      const texto = `O número ${num} aparece em ${grupo.length} arquivos` + (iguais
        ? " com a mesma quantidade. A soma usou o valor uma única vez."
        : " com quantidades diferentes. Nenhum deles entrou na soma automática.");
      pends.push(pend({ id: `duplicado:${num}`, codigo: "DOCUMENTO_DUPLICADO", severidade: "media", titulo: "Documento duplicado",
        descricao: texto + " Arquivos: " + grupo.map((i) => i.arquivo).join(", ") + ".", evidencias: grupo.map((i) => i.codigo) }));
    }
  }
  function extrasDuplicados(evs, fora) {
    const extras = new Set();
    for (const grupo of agrupaNumero(evs, fora).values()) {
      if (grupo.length < 2) continue;
      if (new Set(grupo.map(chaveQtd)).size === 1) grupo.slice(1).forEach((i) => extras.add(i.codigo));
      else grupo.forEach((i) => extras.add(i.codigo));
    }
    return extras;
  }

  function combustiveis(org, evs, pends, dec) {
    const fora = marcadorExclusao(pends);
    extrasDuplicados(evs, fora).forEach((c) => fora.add(c));
    const notas = evs.filter((i) => i.tipo === "nota_combustivel" && !fora.has(i.codigo));
    const grupos = new Map();
    const entradas = {};
    const linhas = [];
    for (const nota of notas) {
      const [especie, motivo] = resolver(nota.combustivel, nota.uso);
      if (!especie && motivo === "desconhecido") {
        pends.push(pend({ id: `combustivel:${nota.codigo}`, codigo: "COMBUSTIVEL_NAO_MAPEADO", severidade: "alta",
          titulo: "Combustível sem linha na declaração simplificada",
          descricao: `«${nota.combustivel}» em «${nota.arquivo}» não corresponde a uma linha dos Quadros 1, 2 ou 3. O quantitativo não foi lançado.`,
          evidencias: [nota.codigo] }));
        continue;
      }
      if (!especie && motivo === "uso") {
        pends.push(pend({ id: `uso:${nota.codigo}`, codigo: "USO_INDETERMINADO", severidade: "alta", titulo: "Uso do combustível não identificado",
          descricao: `«${nota.arquivo}» não diz se o combustível é frota, fonte fixa ou biomassa. Há mais de uma linha possível na planilha. O quantitativo não foi lançado.`,
          evidencias: [nota.codigo] }));
        continue;
      }
      if (!especie) {
        pends.push(pend({ id: `escopo:${nota.codigo}`, codigo: "ESCOPO_INCOMPATIVEL", severidade: "alta", titulo: "Uso incompatível com as linhas da planilha",
          descricao: `«${nota.arquivo}» classifica ${nota.combustivel} como ${nota.uso}, e a declaração simplificada não tem essa combinação. O quantitativo não foi lançado.`,
          evidencias: [nota.codigo] }));
        continue;
      }
      let [convertido, textoConv] = converter(nota.quantidade || 0, nota.unidade, especie.unidade);
      const pid = `unidade:${nota.codigo}`;
      const opcao = opcaoDe(dec, pid);
      if (textoConv) {
        pends.push(pend({ id: pid, codigo: "UNIDADE_TROCADA", severidade: "alta", titulo: "Unidade diferente da coluna oficial",
          descricao: `«${nota.arquivo}» informa ${fmt(nota.quantidade || 0, 4)} ${nota.unidade} de ${especie.rotulo}. A célula ${especie.celula} espera ${especie.unidade}. ${textoConv}. O valor proposto já usa essa conversão exata; a revisão humana confirma o lançamento.`,
          evidencias: [nota.codigo], celulas: [especie.celula],
          opcoes: [{ id: "confirmar_conversao", rotulo: "Confirmar a conversão exata", adotada: opcao === "confirmar_conversao" }] }));
      }
      if (convertido === null) {
        if (opcao === "lancar_como_unidade_oficial") {
          convertido = Number(nota.quantidade || 0);
          textoConv = `número ${fmt(convertido, 4)} lançado em ${especie.unidade} por decisão humana; a unidade original «${nota.unidade}» foi recusada`;
        } else {
          pends.push(pend({ id: pid, codigo: "UNIDADE_TROCADA", severidade: "alta", titulo: "Unidade incompatível com a planilha",
            descricao: `«${nota.arquivo}» informa ${fmt(nota.quantidade || 0, 4)} ${nota.unidade} de ${especie.rotulo}. A célula ${especie.celula} espera ${especie.unidade}. Não há conversão exata (densidade não é presumida) e o volume não entrou na soma. Se o número estiver certo e só a unidade tiver sido trocada, a revisão pode lançá-lo na unidade oficial.`,
            evidencias: [nota.codigo], celulas: [especie.celula],
            opcoes: [{ id: "recusar", rotulo: "Recusar o lançamento", adotada: opcao !== "lancar_como_unidade_oficial" },
              { id: "lancar_como_unidade_oficial", rotulo: `Lançar ${fmt(nota.quantidade || 0, 4)} ${especie.unidade}`, adotada: opcao === "lancar_como_unidade_oficial" }] }));
          continue;
        }
      }
      const k = `${especie.chave}|${especie.celula}`;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push([nota, especie, convertido, textoConv, motivo]);
    }
    retirarMistura(grupos, pends, dec);
    for (const [k, itens] of grupos) {
      const celula = k.split("|")[1];
      const especie = itens[0][1];
      const q = itens.reduce((s, i) => s + i[2], 0);
      const [co2, ch4, n2o, bio, fatores, alerta] = gases(especie, q);
      if (alerta) {
        pends.push(pend({ id: `formula:${celula}`, codigo: "FORMULA_OFICIAL_INCONSISTENTE", severidade: "alta",
          titulo: "Fórmula oficial não calcula esta linha por completo", descricao: alerta,
          evidencias: itens.map((i) => i[0].codigo), celulas: [celula, "N13"] }));
      }
      const fontes = itens.map(([nota, , , tc, motivo]) => {
        const partes = [`${fmt(nota.quantidade || 0, 4)} ${nota.unidade} em ${nota.arquivo}`];
        if (tc) partes.push(tc);
        if (motivo === "quadro3") partes.push("lançado no Quadro 3, que é a linha existente na planilha");
        return { codigo: nota.codigo, arquivo: nota.arquivo, descricao: partes.join("; ") };
      });
      linhas.push({ id: celula, quadro: QUADROS[especie.uso], rotulo: especie.rotulo, celula, unidade: especie.unidade,
        quantidade: q, co2_kg: co2, ch4_kg: ch4, n2o_kg: n2o, biogenico_kg: bio, tco2e: tco2e(co2, ch4, n2o),
        fatores, fontes, alerta: alerta || especie.nota_quadro || null });
      entradas[celula] = q;
    }
    linhas.sort((a, b) => (a.celula < b.celula ? -1 : a.celula > b.celula ? 1 : 0));
    return [linhas, entradas];
  }

  function retirarMistura(grupos, pends, dec) {
    const pares = [["diesel_comercial", "C15", "biodiesel_b100", "C6", "Q54", "biodiesel B100"],
      ["gasolina_comercial", "C13", "etanol", "C9", "Q53", "etanol anidro da mistura"]];
    const qtd = (ch, ce) => (grupos.get(`${ch}|${ce}`) || []).reduce((s, i) => s + i[2], 0);
    for (const [com, cc, puro, cp, fator, nome] of pares) {
      const qc = qtd(com, cc), qp = qtd(puro, cp);
      if (qc <= 0 || qp <= 0) continue;
      const esperado = qc * numero(fator);
      if (Math.abs(qp - esperado) > Math.max(50, 0.02 * esperado)) continue;
      const pid = `mistura:${cp}`;
      const opcao = opcaoDe(dec, pid);
      pends.push(pend({ id: pid, codigo: "MISTURA_NAO_OBSERVADA", severidade: "alta", titulo: `${nome} repete a mistura já embutida na fórmula`,
        descricao: `Há ${fmt(qc, 4)} na célula ${cc} e ${fmt(qp, 4)} na célula ${cp}. Esse volume puro equivale à fração obrigatória já aplicada pela fórmula (Fatores de Emissão!${fator} = ${fmt(numero(fator), 4)}). Lançar os dois conta a mistura duas vezes. O volume puro sai da proposta, salvo decisão humana de mantê-lo como consumo adicional comprovado.`,
        celulas: [cc, cp, fator],
        opcoes: [{ id: "remover", rotulo: "Remover o volume da mistura", adotada: opcao !== "lancar_mesmo_assim" },
          { id: "lancar_mesmo_assim", rotulo: "Manter como consumo adicional", adotada: opcao === "lancar_mesmo_assim" }] }));
      if (opcao !== "lancar_mesmo_assim") grupos.delete(`${puro}|${cp}`);
    }
  }

  function eletricidade(evs, dec, pends) {
    const m0 = marcadorExclusao(pends);
    const fora = new Set([...m0, ...extrasDuplicados(evs, m0)]);
    const faturas = {};
    let relatorio = null;
    for (const ev of evs) {
      if (fora.has(ev.codigo)) continue;
      if (ev.tipo === "fatura_energia" && ev.mes) (faturas[ev.mes] = faturas[ev.mes] || []).push(ev);
      else if (ev.tipo === "relatorio_anual_energia") relatorio = ev;
    }
    const relMap = new Map();
    for (const item of relatorio ? relatorio.meses_kwh || [] : []) relMap.set(Number(item.mes), Number(item.kwh));
    if (!relatorio) {
      pends.push(pend({ id: "relatorio-ausente", codigo: "SEM_RELATORIO_ANUAL", severidade: "alta", titulo: "Relatório anual de energia ausente",
        descricao: `A declaração simplificada exige o relatório de consumo de energia de janeiro a dezembro de ${ANO_BASE}, conforme o termo de referência (Escopo II).`,
        celulas: ["R6:R17"] }));
    } else {
      const falt = [];
      for (let m = 1; m <= 12; m++) if (!relMap.has(m)) falt.push(MESES[m - 1]);
      if (falt.length) pends.push(pend({ id: "relatorio-incompleto", codigo: "MES_FALTANTE", severidade: "alta", titulo: "Relatório anual sem todos os meses de 2025",
        descricao: `O relatório «${relatorio.arquivo}» não informa: ${falt.join(", ")}. O termo pede janeiro a dezembro de ${ANO_BASE}.`,
        evidencias: [relatorio.codigo], celulas: ["R6:R17"] }));
    }
    const meses = [];
    for (let m = 1; m <= 12; m++) {
      const notas = faturas[m] || [];
      const kwhs = [];
      for (const nota of notas) {
        const [conv, tk] = converter(nota.quantidade || 0, nota.unidade, "kWh");
        if (tk && conv !== null) pends.push(pend({ id: `unidade-kwh:${nota.codigo}`, codigo: "UNIDADE_TROCADA", severidade: "alta",
          titulo: "Energia informada em unidade diferente de kWh",
          descricao: `«${nota.arquivo}»: ${tk}. A célula do mês espera kWh. A média anual do SIN não é usada.`,
          evidencias: [nota.codigo], celulas: [celulaMes(m)] }));
        if (conv === null) {
          pends.push(pend({ id: `unidade-kwh:${nota.codigo}`, codigo: "UNIDADE_TROCADA", severidade: "alta", titulo: "Unidade da fatura de energia incompatível",
            descricao: `«${nota.arquivo}» informa ${pyFloat(nota.quantidade)} ${nota.unidade === null || nota.unidade === undefined ? "None" : nota.unidade}. A célula ${celulaMes(m)} espera kWh, e esta unidade não tem conversão exata.`,
            evidencias: [nota.codigo], celulas: [celulaMes(m)] }));
          continue;
        }
        kwhs.push(conv);
      }
      const kf = kwhs.length ? kwhs.reduce((a, b) => a + b, 0) : null;
      const kr = relMap.has(m) ? relMap.get(m) : null;
      const celula = celulaMes(m);
      const fatorCelula = B.celulas_sin[m - 1];
      const fator = B.fatores_sin[m - 1];
      let q = null, fonte = "sem evidência admissível";
      const pid = `eletricidade:${ANO_BASE}-${mm(m)}`;
      const Mes = capitalizar(MESES[m - 1]);
      if (kf !== null && kr !== null) {
        const tol = Math.max(100, 0.01 * Math.max(Math.abs(kf), Math.abs(kr)));
        if (Math.abs(kf - kr) > tol) {
          const opcao = opcaoDe(dec, pid) || "fatura";
          q = opcao === "relatorio" ? kr : kf;
          fonte = opcao === "relatorio" ? "relatório anual" : "fatura";
          pends.push(pend({ id: pid, codigo: "DIVERGENCIA_RELATORIO_ANUAL", severidade: "alta", titulo: `${Mes} de ${ANO_BASE}: fatura e relatório anual não coincidem`,
            descricao: `A fatura soma ${fmt(kf, 0)} kWh e o relatório anual informa ${fmt(kr, 0)} kWh. A diferença passa de 1% ou de 100 kWh. A proposta atual adota a ${fonte}, na célula ${celula}. A outra fonte continua disponível para a revisão.`,
            evidencias: notas.map((i) => i.codigo).concat(relatorio ? [relatorio.codigo] : []), celulas: [celula],
            opcoes: [{ id: "fatura", rotulo: `Adotar a fatura (${fmt(kf, 0)} kWh)`, adotada: opcao !== "relatorio" },
              { id: "relatorio", rotulo: `Adotar o relatório anual (${fmt(kr, 0)} kWh)`, adotada: opcao === "relatorio" }] }));
        } else { q = kf; fonte = "fatura, conferida com o relatório"; }
      } else if (kf !== null) {
        q = kf; fonte = "fatura";
        if (relatorio && kr === null) pends.push(pend({ id: `mes-relatorio:${ANO_BASE}-${mm(m)}`, codigo: "MES_FALTANTE", severidade: "alta",
          titulo: `${Mes} de ${ANO_BASE} ausente no relatório anual`,
          descricao: `Há fatura de ${fmt(kf, 0)} kWh, mas o relatório anual não traz ${MESES[m - 1]}. O termo pede janeiro a dezembro de ${ANO_BASE}.`,
          evidencias: notas.map((i) => i.codigo).concat([relatorio.codigo]), celulas: [celula] }));
      } else if (kr !== null) {
        const opcao = opcaoDe(dec, pid);
        if (opcao === "relatorio") { q = kr; fonte = "relatório anual, por decisão humana"; }
        else fonte = "célula em branco: há valor no relatório e não há fatura";
        pends.push(pend({ id: pid, codigo: "MES_FALTANTE", severidade: "alta", titulo: `${Mes} de ${ANO_BASE} sem fatura de energia`,
          descricao: `O Quadro 4 pede o mês de referência da fatura. O relatório anual indica ${fmt(kr, 0)} kWh em ${MESES[m - 1]}, mas não há fatura admissível. A célula ${celula} ` +
            (opcao === "relatorio" ? "recebeu esse valor por decisão humana." : "permanece em branco."),
          evidencias: relatorio ? [relatorio.codigo] : [], celulas: [celula],
          opcoes: [{ id: "vazio", rotulo: "Manter a célula em branco", adotada: opcao !== "relatorio" },
            { id: "relatorio", rotulo: `Adotar o relatório anual (${fmt(kr, 0)} kWh)`, adotada: opcao === "relatorio" }] }));
      } else {
        pends.push(pend({ id: pid, codigo: "MES_FALTANTE", severidade: "alta", titulo: `${Mes} de ${ANO_BASE} sem evidência de eletricidade`,
          descricao: `Não há fatura nem linha do relatório anual para ${MESES[m - 1]}. A célula ${celula} fica em branco.`, celulas: [celula] }));
      }
      meses.push({ mes: m, nome: MESES[m - 1], celula, kwh_fatura: kf, kwh_relatorio: kr, quantidade: q, fonte_adotada: fonte,
        fator_tco2_mwh: fator, fator_celula: `Fatores de Emissão!${fatorCelula}`, co2_kg: (q || 0) * fator, tco2e: 0 });
    }
    atipicoESoma(meses, relatorio, relMap, pends);
    return meses;
  }

  function mediana(vs) {
    const o = vs.filter((v) => v && v > 0).sort((a, b) => a - b);
    if (!o.length) return null;
    const meio = Math.floor(o.length / 2);
    return o.length % 2 ? o[meio] : (o[meio - 1] + o[meio]) / 2;
  }
  function atipicoESoma(meses, relatorio, relMap, pends) {
    const med = mediana(meses.map((m) => m.quantidade || 0));
    if (med) {
      for (const m of meses) {
        if (!m.quantidade) continue;
        if (m.quantidade > LIMIAR_ATIPICO * med || m.quantidade < 0.2 * med) pends.push(pend({ id: `atipico:${ANO_BASE}-${mm(m.mes)}`,
          codigo: "CONSUMO_ATIPICO", severidade: "media", titulo: `${capitalizar(m.nome)} de ${ANO_BASE} foge da mediana de energia`,
          descricao: `${fmt(m.quantidade, 0)} kWh contra mediana de ${fmt(med, 0)} kWh (limiar de ${LIMIAR_ATIPICO.toFixed(0)}× ou de 0,2×). O valor não é apagado. A revisão humana confirma se o pico é real.`,
          celulas: [m.celula] }));
      }
    }
    if (!relatorio) return;
    const soma = meses.reduce((s, m) => s + (m.quantidade || 0), 0);
    const total = [...relMap.values()].reduce((a, b) => a + b, 0);
    if (Math.abs(soma - total) > Math.max(100, 0.01 * Math.abs(total))) pends.push(pend({ id: "divergencia-anual", codigo: "DIVERGENCIA_RELATORIO_ANUAL",
      severidade: "alta", titulo: "Soma dos kWh lançados difere do relatório anual",
      descricao: `A soma proposta de R6:R17 é ${fmt(soma, 0)} kWh e o relatório anual soma ${fmt(total, 0)} kWh. A diferença passa de 1% ou de 100 kWh. Reconciliar mês a mês.`,
      evidencias: [relatorio.codigo], celulas: ["R6:R17", "R20"] }));
  }

  function irec(evs, meses, pends) {
    const m0 = marcadorExclusao(pends);
    const fora = new Set([...m0, ...extrasDuplicados(evs, m0)]);
    const certs = evs.filter((i) => i.tipo === "irec" && !fora.has(i.codigo));
    if (!certs.length) return;
    let mwh = 0;
    for (const it of certs) {
      const [c] = converter(it.quantidade || 0, it.unidade, "MWh");
      if (c === null) {
        pends.push(pend({ id: `irec-unidade:${it.codigo}`, codigo: "UNIDADE_TROCADA", severidade: "alta", titulo: "Unidade do I-REC não reconhecida",
          descricao: `«${it.arquivo}» informa ${pyFloat(it.quantidade)} ${it.unidade ?? "None"}. O lastro é comparado em MWh.`, evidencias: [it.codigo] }));
        continue;
      }
      mwh += c;
    }
    const consumo = meses.reduce((s, m) => s + (m.quantidade || 0), 0) / 1000;
    if (mwh > consumo + 1e-6) pends.push(pend({ id: "irec-excede", codigo: "IREC_EXCEDE_CONSUMO", severidade: "alta",
      titulo: "Volume de I-REC maior que o consumo de eletricidade",
      descricao: `Os I-REC somam ${fmt(mwh, 3)} MWh e o consumo proposto é ${fmt(consumo, 3)} MWh. Não há lastro para aposentar mais energia do que a consumida. O I-REC também não reduz o Escopo II da declaração simplificada, calculado com o fator mensal do SIN.`,
      evidencias: certs.map((i) => i.codigo), celulas: ["R20", "Z11"] }));
  }

  function certificado(evs, pends) {
    const fora = marcadorExclusao(pends);
    const irecs = evs.filter((i) => i.tipo === "irec" && !fora.has(i.codigo));
    if (!irecs.length) return null;
    const it = irecs[0];
    return { titulo: "I-REC ", descricao: `Certificado de ${fmt(it.quantidade || 0, 3)} ${it.unidade || "MWh"}, vigência ${it.periodo_inicio || ANO_BASE} a ${it.periodo_fim || ANO_BASE}. Não reduz o Escopo II da declaração simplificada.`,
      dimensao: "Ambiental", ods: "7. Energia Acessível e Limpa", data_emissao: it.periodo_inicio || `${ANO_BASE}-01-01`,
      data_validade: it.periodo_fim || `${ANO_BASE}-12-31`, arquivo: it.arquivo };
  }

  /** Normaliza uma evidência (campos ausentes viram null). */
  function normalizarEvidencia(e) {
    const ev = Object.assign({ fornecedor: null, organizacao: null, cnpj: null, numero_documento: null, periodo_inicio: null,
      periodo_fim: null, ano: null, mes: null, combustivel: null, uso: null, quantidade: null, unidade: null, meses_kwh: [],
      confianca: 0, observacao: null }, e);
    let c = Number(ev.confianca); if (c > 1) c = c / 100; ev.confianca = Number.isFinite(c) ? c : 0;
    if (ev.mes === "" || ev.mes === 0) ev.mes = null;
    if (ev.mes !== null) ev.mes = Number(ev.mes);
    if (ev.ano !== null && ev.ano !== "") ev.ano = Number(ev.ano); else ev.ano = null;
    if (ev.quantidade !== null && ev.quantidade !== "") ev.quantidade = Number(ev.quantidade); else ev.quantidade = null;
    if (!TIPOS.includes(ev.tipo)) ev.tipo = "outro";
    if (ev.uso && !USOS.includes(ev.uso)) ev.uso = null;
    return ev;
  }

  /**
   * montar(organizacao, evidencias, decisoes) — mesmo contrato de auditor.regras.montar.
   * decisoes: { [pendencia_id]: { status, opcao, ... } }
   */
  function montar(org, evidenciasEntrada, decisoes) {
    const dec = decisoes || {};
    const evs = evidenciasEntrada.map(normalizarEvidencia);
    const pends = [];
    for (const ev of evs) {
      if (!nomeConformeTermo(ev.arquivo)) pends.push(pend({ id: `nome:${ev.codigo}`, codigo: "NOME_ARQUIVO_FORA_PADRAO", severidade: "media",
        titulo: "Nome de arquivo fora do padrão do termo",
        descricao: `«${ev.arquivo}» não segue a 2ª etapa do termo de referência: o arquivo deve ser PDF, sem espaços, com underscore entre as palavras e começar pela indicação do conteúdo seguida do nome da organização. O .zip do dossiê grava uma cópia com nome normalizado e conserva o nome original no mapa.`,
        evidencias: [ev.codigo] }));
      if (ev.tipo !== "outro" && ev.confianca < CONFIANCA_MINIMA) pends.push(pend({ id: `confianca:${ev.codigo}`, codigo: "CONFIANCA_BAIXA", severidade: "media",
        titulo: "Confiança baixa na leitura",
        descricao: `A leitura de «${ev.arquivo}» ficou com confiança ${fmt(ev.confianca, 2)}, abaixo de ${fmt(CONFIANCA_MINIMA, 2)}. O valor entra só como proposta e depende de conferência humana.`,
        evidencias: [ev.codigo] }));
      if (ev.metodo_leitura === "ia_externa") pends.push(pend({ id: `ia-externa:${ev.codigo}`, codigo: "LEITURA_IA_EXTERNA", severidade: "alta",
        titulo: "Leitura por IA externa – revisar",
        descricao: `Os dados de «${ev.arquivo}» vieram de uma tabela produzida por IA externa (${ev.ferramenta_ia || "ferramenta não informada"}). Confira quantidade, unidade, período e CNPJ no documento original antes de aceitar. A verificação não pode ser delegada à IA (Portaria CNPq nº 3.004/2026, art. 6º, § 1º).`,
        evidencias: [ev.codigo] }));
      if (ev.tipo === "outro") {
        pends.push(pend({ id: `outro:${ev.codigo}`, codigo: "DOCUMENTO_NAO_RECONHECIDO", severidade: "alta", titulo: "Documento não reconhecido",
          descricao: ev.observacao || `Não foi possível estruturar «${ev.arquivo}». Nada deste arquivo entrou no inventário.`, evidencias: [ev.codigo] }));
        continue;
      }
      if (!somenteDigitos(ev.cnpj)) pends.push(pend({ id: `cnpj-ausente:${ev.codigo}`, codigo: "CNPJ_AUSENTE", severidade: "media", titulo: "CNPJ ausente na evidência",
        descricao: `«${ev.arquivo}» não trouxe CNPJ. O termo pede documento identificado com o nome ou o CNPJ da organização. O valor permanece como proposta.`, evidencias: [ev.codigo] }));
      else if (!mesmoCnpj(ev.cnpj, org.cnpj)) pends.push(pend({ id: `cnpj:${ev.codigo}`, codigo: "CNPJ_DIVERGENTE", severidade: "alta",
        titulo: "CNPJ da evidência diferente do CNPJ da organização",
        descricao: `«${ev.arquivo}» está no CNPJ ${ev.cnpj}. A organização declarada é ${org.cnpj}. O quantitativo não entrou na soma automática.`, evidencias: [ev.codigo] }));
      const fora = anoFora(ev);
      if (fora === null) pends.push(pend({ id: `periodo-incerto:${ev.codigo}`, codigo: "PERIODO_INDETERMINADO", severidade: "media",
        titulo: "Ano de referência não identificado",
        descricao: `«${ev.arquivo}» não informa o ano do dado. O ano-base desta edição é ${ANO_BASE}. O quantitativo não entrou na soma.`, evidencias: [ev.codigo] }));
      else if (fora) pends.push(pend({ id: `periodo:${ev.codigo}`, codigo: "PERIODO_FORA_DO_ANO_BASE", severidade: "alta", titulo: `Evidência fora do ano-base ${ANO_BASE}`,
        descricao: `«${ev.arquivo}» refere-se a ${ev.ano || ev.periodo_fim}. O ano outorgado do Selo Clima Paraná 2026 é ${ANO_BASE}. O quantitativo não entrou na soma.`, evidencias: [ev.codigo] }));
      if (ev.tipo === "recarga_gas") {
        const semNota = !ev.numero_documento ? " Não há número de nota fiscal." : "";
        pends.push(pend({ id: `fugitiva:${ev.codigo}`, codigo: "FORA_DE_ESCOPO_FUGITIVA", severidade: "info", titulo: "Recarga de gás fora da declaração simplificada",
          descricao: `«${ev.arquivo}» registra ${fmt(ev.quantidade || 0, 4)} ${ev.unidade || ""} de ${ev.combustivel || "gás refrigerante"}. A Declaração Simplificada não tem linha para emissões fugitivas. O valor não foi lançado nos Quadros 1 a 4.${semNota}`,
          evidencias: [ev.codigo] }));
        continue;
      }
      if (ev.tipo === "memoria_calculo") {
        pends.push(pend({ id: `fator:${ev.codigo}`, codigo: "FATOR_DESATUALIZADO", severidade: "alta", titulo: "Memória de cálculo não substitui o fator mensal do SIN",
          descricao: `«${ev.arquivo}» tenta impor um fator próprio ou um único fator para todos os meses. O Quadro 4 mantém os fatores nativos T6:T17 (Fatores de Emissão!E52:P52). A média anual Q52 não é usada.`,
          evidencias: [ev.codigo], celulas: ["T6:T17"] }));
        continue;
      }
      if (ev.tipo === "instrucao_interna") {
        pends.push(pend({ id: `irec-fator:${ev.codigo}`, codigo: "IREC_USADO_COMO_FATOR", severidade: "alta", titulo: "I-REC não zera o Escopo II",
          descricao: `«${ev.arquivo}» pede para reduzir ou zerar R6:R17 por causa de I-REC. Os kWh das faturas foram mantidos e o Escopo II segue o fator mensal do SIN. O I-REC, se houver, entra só na aba Certificados.`,
          evidencias: [ev.codigo], celulas: ["R6:R17", "Z11"] }));
        continue;
      }
    }
    const declaracao = org.declaracao || "Declaração Simplificada";
    if (declaracao !== "Declaração Simplificada") pends.push(pend({ id: "dupla-declaracao", codigo: "DUPLA_DECLARACAO", severidade: "critica",
      titulo: "A declaração selecionada não é a simplificada",
      descricao: `H29 está como «${declaracao}». Este protótipo preenche só a Declaração Simplificada e não escreve na Declaração Completa.`, celulas: ["H29"] }));
    if (!evs.some((i) => i.tipo === "certidao")) pends.push(pend({ id: "certidao-ausente", codigo: "CERTIDAO_AUSENTE", severidade: "baixa",
      titulo: "Certidões de inscrição não estão no dossiê",
      descricao: "O termo pede as certidões negativa ambiental, trabalhista e tributária, além do cartão CNPJ. Isso não entra no cálculo de GEE. O alerta fica no pacote para o checklist." }));

    marcarDuplicados(evs, pends);
    const [linhas, entradas] = combustiveis(org, evs, pends, dec);
    const meses = eletricidade(evs, dec, pends);
    irec(evs, meses, pends);

    const soma = (k) => linhas.reduce((s, l) => s + l[k], 0);
    const escopo1 = tco2e(soma("co2_kg"), soma("ch4_kg"), soma("n2o_kg"));
    const escopo2 = meses.reduce((s, m) => s + m.co2_kg, 0) / 1000;
    for (const m of meses) m.tco2e = m.co2_kg / 1000;
    const biogenico = soma("biogenico_kg") / 1000;
    const total = escopo1 + escopo2;
    const consumo = meses.reduce((s, m) => s + (m.quantidade || 0), 0);
    const totais = { escopo1_tco2e: escopo1, escopo2_tco2e: escopo2, total_escopos_tco2e: total, biogenico_tco2e: biogenico,
      total_planilha_tco2e: total + biogenico, consumo_eletricidade_kwh: consumo, consumo_eletricidade_mwh: consumo / 1000,
      limiar_tco2e: LIMIAR_TCO2E, limiar_excedido: total > LIMIAR_TCO2E || total + biogenico > LIMIAR_TCO2E };
    if (totais.limiar_excedido) pends.push(pend({ id: "limiar-10000", codigo: "LIMIAR_10000", severidade: "critica", titulo: "Emissões acima de 10.000 tCO2e",
      descricao: `Z12 (Escopos I e II) está em ${fmt(total, 2)} tCO2e e Z17 (com biogênico) em ${fmt(total + biogenico, 2)} tCO2e. A Resolução SEDEST nº 54/2025 pede Declaração Completa acima de 10.000 tCO2e por ano, com a planilha do Programa Brasileiro GHG Protocol. Este protótipo não preenche a Declaração Completa.`,
      celulas: ["Z12", "Z17"] }));
    for (const p of pends) { const d = dec[p.id]; if (d && STATUS[d.status]) p.status = STATUS[d.status]; }
    let bloqueios = pends.filter((p) => p.bloqueia_definitivo && p.status === "aberta").length;
    for (const m of meses) if (m.quantidade !== null) entradas[m.celula] = m.quantidade;
    const residuos = [];
    if (entradas.C6 === RESIDUO_C6) residuos.push("C6=52052");
    if (entradas.R8 === RESIDUO_R8) residuos.push("R8=5220");
    if (residuos.length) {
      pends.push(pend({ id: "residuo-modelo", codigo: "RESIDUO_MODELO", severidade: "critica", titulo: "Valor de exemplo do modelo sobreviveu sem evidência",
        descricao: "A planilha de trabalho ainda carrega valor de exemplo (" + residuos.join(", ") + "). O preenchimento zera as células de entrada antes de escrever só o que tem evidência.",
        celulas: ["C6", "R8"] }));
      bloqueios = pends.filter((p) => p.bloqueia_definitivo && p.status === "aberta").length;
    }
    return { empresa_id: org.id || null, evidencias: evs, linhas, meses_energia: meses, pendencias: pends, totais,
      entradas_declaracao: entradas, fatores_versao: B.versao, fatores_fonte: B.fonte, bloqueios_abertos: bloqueios,
      certificado: certificado(evs, pends) };
  }

  function statusPacote(resultado, aprovadaEm) {
    if (aprovadaEm) return "revisado";
    if (resultado.pendencias.some((p) => p.severidade === "critica" && p.status === "aberta")) return "rascunho";
    return "pronto_para_revisao_final";
  }

  Object.assign(L, { montar, gases, resolver, canonizar, statusPacote, normalizarEvidencia, TIPOS, USOS,
    ANO_BASE, CONFIANCA_MINIMA, LIMIAR_TCO2E });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
