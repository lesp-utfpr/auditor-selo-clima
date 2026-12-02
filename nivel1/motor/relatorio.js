/* Relatório de rastreabilidade (HTML autocontido, imprimível em PDF pelo navegador) e declaração de uso de IA. */
(function (g) {
  "use strict";
  const L = g.LESP;
  const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const num = (v, c = 2) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }));
  const CREDITOS = "Protótipo desenvolvido por Denilton da Conceição Fritz Junior e Nuria Armantina Silva del Aguila, alunos do LESP/PPGEP, com os Profs. Drs. Cassiano Moro Piekarski, Antonio Carlos de Francisco e Fabio Neves Puglieri";
  const APOIO = "O presente trabalho foi realizado com apoio do CNPq, Conselho Nacional de Desenvolvimento Científico e Tecnológico – Brasil (processo nº 315034/2026-2).";
  const AVISO = "Este relatório é apoio metodológico à Declaração Simplificada (Escopos 1 e 2) do Selo Clima Paraná. Não substitui a Comissão de Avaliação da SEDEST, não emite parecer de conformidade e não garante aprovação ou pontuação. A responsabilidade pelas informações enviadas é da organização declarante.";
  const STATUS = { aberta: "aberta", aceita_pelo_humano: "aceita", rejeitada_pelo_humano: "rejeitada", corrigida: "corrigida" };
  const ROT_STATUS_PACOTE = { rascunho: "Rascunho (há pendência crítica aberta)", pronto_para_revisao_final: "Pronto para revisão final", revisado: "Revisado por pessoa responsável" };

  const CSS = `body{font-family:Barlow,"Helvetica Neue",Arial,sans-serif;color:#111;margin:0;font-size:12.5px;line-height:1.45}
  .pg{max-width:980px;margin:0 auto;padding:24px 28px}
  .topo{display:flex;gap:18px;align-items:center;border-bottom:4px solid #F5C400;padding-bottom:12px}
  .topo img{height:56px} h1{font-size:21px;margin:0} h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #111;padding-bottom:3px}
  .faixa{background:#F5C400;padding:6px 10px;font-size:11.5px;margin:10px 0}
  .aviso{border-left:5px solid #C8352B;background:#F8E1DF;padding:8px 10px;margin:10px 0}
  table{border-collapse:collapse;width:100%;margin:6px 0;font-size:11.5px} th,td{border:1px solid #ccc;padding:4px 6px;vertical-align:top;text-align:left}
  th{background:#111;color:#fff;font-weight:600} .n{text-align:right;white-space:nowrap} .meta{color:#555;font-size:11px}
  .kpi{display:flex;gap:10px;flex-wrap:wrap} .kpi div{border:1px solid #111;padding:6px 10px} .kpi b{display:block;font-size:16px}
  .tag{display:inline-block;padding:0 6px;font-size:10.5px;font-weight:700;text-transform:uppercase} .critica,.alta{background:#F8E1DF;color:#8a1f17} .media{background:#FFF6C7} .baixa,.info{background:#D9E6F2}
  pre{white-space:pre-wrap;font-family:inherit;background:#F3F3F1;padding:10px;border:1px solid #ddd}
  footer{margin-top:24px;border-top:2px solid #111;padding-top:8px;font-size:11px;color:#333}
  @media print{.pg{padding:0} .naoimprimir{display:none} h2{break-after:avoid} tr{break-inside:avoid}}`;

  function htmlRelatorio(p, r) {
    const org = p.organizacao;
    const status = L.statusPacote(r, p.aprovacao && p.aprovacao.aprovada_em);
    const evPorCodigo = Object.fromEntries(r.evidencias.map((e) => [e.codigo, e]));
    const decl = L.declaracaoIA(p);
    const linhasComb = r.linhas.map((l) => `<tr><td>${esc(l.quadro)}</td><td>${esc(l.rotulo)}</td><td>${esc(l.celula)}</td><td class="n">${num(l.quantidade, 4)} ${esc(l.unidade)}</td><td class="n">${num(l.tco2e, 4)}</td>
      <td>${l.fontes.map((f) => `${esc(f.descricao)}${evPorCodigo[f.codigo] && evPorCodigo[f.codigo].trecho_fonte ? ` <span class="meta">«${esc(evPorCodigo[f.codigo].trecho_fonte)}»</span>` : ""}`).join("<br>")}</td>
      <td class="meta">${l.fatores.map((f) => `${esc(f.celula)} = ${esc(f.valor)} ${esc(f.unidade)} (${esc(f.papel)})`).join("<br>")}${l.alerta ? `<br><b>${esc(l.alerta)}</b>` : ""}</td></tr>`).join("");
    const linhasEnergia = r.meses_energia.map((m) => `<tr><td>${esc(m.nome)}</td><td>${esc(m.celula)}</td><td class="n">${num(m.kwh_fatura, 0)}</td><td class="n">${num(m.kwh_relatorio, 0)}</td><td class="n">${num(m.quantidade, 0)}</td><td>${esc(m.fonte_adotada)}</td><td class="n">${num(m.fator_tco2_mwh, 4)} (${esc(m.fator_celula)})</td><td class="n">${num(m.tco2e, 4)}</td></tr>`).join("");
    const pend = r.pendencias.map((x) => {
      const d = p.decisoes[x.id];
      return `<tr><td><span class="tag ${esc(x.severidade)}">${esc(x.severidade)}</span><br><code>${esc(x.codigo)}</code></td><td><b>${esc(x.titulo)}</b><br>${esc(x.descricao)}</td>
      <td>${esc(STATUS[x.status] || x.status)}${d ? `<br><span class="meta">${esc(d.justificativa)}${d.opcao ? ` · opção: ${esc(d.opcao)}` : ""}<br>${esc(L.dataLegivel(d.data))}${d.responsavel ? ` · ${esc(d.responsavel)}` : ""}</span>` : ""}</td></tr>`;
    }).join("");
    const evid = r.evidencias.map((e) => `<tr><td>${esc(e.codigo)}</td><td>${esc(e.arquivo)}</td><td>${esc(e.tipo)}</td><td>${esc(L.rotuloMetodo(e.metodo_leitura, e.ferramenta_ia))}${e.corrigida_pelo_humano ? "<br><b>corrigida por pessoa</b>" : ""}</td>
      <td>${esc(e.cnpj || "—")}</td><td>${esc(e.ano || "")}${e.mes ? `-${String(e.mes).padStart(2, "0")}` : ""}</td><td class="n">${e.quantidade !== null && e.quantidade !== undefined ? `${num(e.quantidade, 4)} ${esc(e.unidade || "")}` : "—"}</td><td class="n">${num(e.confianca, 2)}</td></tr>`).join("");
    const hist = (p.historico || []).map((h) => `<tr><td class="meta">${esc(L.dataLegivel(h.data))}</td><td>${esc(h.tipo)}</td><td>${esc(h.texto || h.titulo || h.arquivo || "")}${h.antes ? `<br><span class="meta">antes ${esc(JSON.stringify(h.antes))} → depois ${esc(JSON.stringify(h.depois))}</span>` : ""}${h.status ? ` · ${esc(STATUS[h.status] || h.status)}` : ""}${h.justificativa ? `<br>Justificativa: ${esc(h.justificativa)}` : ""}${h.responsavel ? ` · ${esc(h.responsavel)}` : ""}</td></tr>`).join("");
    const t = r.totais;
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Rastreabilidade · ${esc(org.razao_social)}</title><style>${CSS}</style></head><body><div class="pg">
<div class="topo">${g.LESP_LOGO_RELATORIO ? `<img alt="LESP" src="${g.LESP_LOGO_RELATORIO}">` : ""}<div><h1>Relatório de rastreabilidade · Selo Clima Paraná</h1>
<div class="meta">Declaração Simplificada · Escopos 1 e 2 · ano-base ${esc(org.ano_base || L.ANO_BASE)} · Auditor de evidências (LESP/PPGEP-UTFPR), ${esc(L.VERSAO_FERRAMENTA)}</div></div></div>
<div class="faixa">${esc(CREDITOS)}</div>
${p.demo ? `<div class="aviso"><b>Demonstração com dados hipotéticos.</b> Não protocolar.</div>` : ""}
<div class="aviso">${esc(AVISO)}</div>
<button class="naoimprimir" onclick="window.print()">Imprimir ou salvar em PDF</button>
<h2>Organização</h2>
<table><tr><th>Razão social</th><td>${esc(org.razao_social)}</td><th>CNPJ</th><td>${esc(org.cnpj)}</td></tr>
<tr><th>Município</th><td>${esc(org.municipio || "—")}</td><th>Funcionários</th><td>${esc(org.funcionarios ?? "—")}</td></tr>
<tr><th>Modalidade</th><td>${esc(org.modalidade || "Mercado Interno")}</td><th>Declaração</th><td>${esc(org.declaracao || "Declaração Simplificada")}</td></tr>
<tr><th>Situação do pacote</th><td>${esc(ROT_STATUS_PACOTE[status] || status)}</td><th>Revisão humana</th><td>${p.aprovacao ? `${esc(p.aprovacao.responsavel)} em ${esc(p.aprovacao.aprovada_em)}` : `não registrada · ${r.bloqueios_abertos} bloqueio(s) aberto(s)`}</td></tr></table>
<h2>Totais (prévia; o cálculo oficial é o da planilha SEDEST)</h2>
<div class="kpi"><div>Escopo 1<b>${num(t.escopo1_tco2e, 3)} tCO2e</b></div><div>Escopo 2<b>${num(t.escopo2_tco2e, 3)} tCO2e</b></div><div>Escopos 1+2 (Z12)<b>${num(t.total_escopos_tco2e, 3)} tCO2e</b></div><div>CO2 biogênico<b>${num(t.biogenico_tco2e, 3)} t</b></div><div>Eletricidade<b>${num(t.consumo_eletricidade_kwh, 0)} kWh</b></div></div>
<p class="meta">Fatores ${esc(r.fatores_versao)}. ${esc(r.fatores_fonte)} Limiar da Declaração Completa: ${num(t.limiar_tco2e, 0)} tCO2e${t.limiar_excedido ? " — <b>EXCEDIDO</b>" : ""}.</p>
<h2>Combustíveis (Quadros 1 a 3)</h2>${r.linhas.length ? `<table><tr><th>Quadro</th><th>Item</th><th>Célula</th><th>Quantidade</th><th>tCO2e</th><th>Evidências</th><th>Fatores aplicados</th></tr>${linhasComb}</table>` : "<p>Nenhum combustível lançado.</p>"}
<h2>Eletricidade (Quadro 4)</h2><table><tr><th>Mês</th><th>Célula</th><th>Fatura kWh</th><th>Relatório kWh</th><th>Proposta kWh</th><th>Fonte adotada</th><th>Fator SIN tCO2/MWh</th><th>tCO2e</th></tr>${linhasEnergia}</table>
${r.certificado ? `<p>Certificado lançado na aba Certificados: ${esc(r.certificado.descricao)} (${esc(r.certificado.arquivo)})</p>` : ""}
<h2>Pendências e decisões humanas</h2><table><tr><th>Severidade</th><th>Pendência</th><th>Situação e justificativa</th></tr>${pend}</table>
<h2>Evidências</h2><table><tr><th>Código</th><th>Arquivo</th><th>Tipo</th><th>Leitura</th><th>CNPJ</th><th>Ano-mês</th><th>Quantidade</th><th>Confiança</th></tr>${evid}</table>
<h2>Declaração de uso de IA</h2><pre>${esc(decl.texto)}</pre>
<h2>Histórico do projeto</h2><table><tr><th>Data</th><th>Evento</th><th>Detalhe</th></tr>${hist}</table>
<footer><b>LESP · PPGEP · UTFPR Ponta Grossa</b> · ${esc(CREDITOS)}.<br>${esc(APOIO)}<br>Gerado em ${esc(L.dataLegivel(L.agora()))}, no navegador; nenhum dado foi enviado a servidor.</footer>
</div></body></html>`;
  }

  function htmlDeclaracao(p) {
    const d = L.declaracaoIA(p);
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Declaração de uso de IA · ${esc(p.organizacao.razao_social)}</title><style>${CSS}</style></head><body><div class="pg">
<div class="topo">${g.LESP_LOGO_RELATORIO ? `<img alt="LESP" src="${g.LESP_LOGO_RELATORIO}">` : ""}<div><h1>Declaração de uso de IA generativa</h1><div class="meta">Auditor de evidências · Selo Clima Paraná · LESP/PPGEP-UTFPR</div></div></div>
<pre>${esc(d.texto)}</pre><button class="naoimprimir" onclick="window.print()">Imprimir ou salvar em PDF</button>
<footer>${esc(CREDITOS)}.<br>${esc(APOIO)}</footer></div></body></html>`;
  }

  Object.assign(L, { htmlRelatorio, htmlDeclaracao, CREDITOS, APOIO, AVISO_SEDEST: AVISO });
  if (typeof module !== "undefined") module.exports = L;
})(typeof window !== "undefined" ? window : globalThis);
