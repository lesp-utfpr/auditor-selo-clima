# Auditor de evidências · Selo Clima Paraná · Nível 1

Ferramenta do **LESP – Laboratório de Estudos em Sistemas Produtivos Sustentáveis** (PPGEP/UTFPR Ponta Grossa).
Ela apoia a **Declaração Simplificada (Escopos 1 e 2, ano-base 2025)** do Selo Clima Paraná 2026.

Desenvolvido por Denilton da Conceição Fritz Junior e Nuria Armantina Silva del Aguila, alunos do LESP/PPGEP, com os Profs. Drs. Cassiano Moro Piekarski, Antonio Carlos de Francisco e Fabio Neves Puglieri.
O presente trabalho foi realizado com apoio do CNPq, Conselho Nacional de Desenvolvimento Científico e Tecnológico – Brasil (processo nº 315034/2026-2).

> Esta ferramenta não substitui a Comissão de Avaliação da SEDEST, não emite parecer de conformidade e não garante aprovação. A responsabilidade pelas informações enviadas é da organização declarante.

## O que é o Nível 1

É um site estático, feito só de HTML e JavaScript, **sem servidor e sem etapa de build**. Tudo roda no navegador de quem usa:
- leitura dos documentos;
- regras de auditoria;
- cálculo;
- preenchimento da planilha oficial.

Nenhum arquivo é enviado ao LESP, à UTFPR ou a terceiros. A página não usa CDN: pdf.js, JSZip e as fontes Barlow ficam em `vendor/`.

| Etapa | Como funciona |
|---|---|
| Projeto | Razão social, CNPJ (com dígitos verificadores conferidos), ano-base 2025 e nº de funcionários. O progresso é salvo e aberto como arquivo `.json` local (baixar/abrir). |
| Leitura sem IA | PDFs com texto (pdf.js local) e XML de NF-e. Extrai tipo, quantidade, unidade, período, CNPJ e nº do documento. |
| «Copiar pedido» | Foto, PDF digitalizado ou documento não reconhecido viram pendência. O botão copia um pedido pronto, que serve para qualquer IA (Gemini/NotebookLM da conta UTFPR, ChatGPT da organização ou outra). A IA devolve uma tabela TSV de colunas fixas, que é colada e validada na própria ferramenta. Sem IA, a mesma tabela pode ser preenchida à mão. |
| Regras e cálculo | São as mesmas do protótipo Python (`auditor/regras.py`), portadas para `motor/regras.js`. Os testes comparam o resultado com o do Python. Os fatores e fórmulas vêm da aba «Fatores de Emissão» da planilha SEDEST 2026. |
| Decisão humana | Cada pendência é aceita, rejeitada ou corrigida com justificativa. A decisão fica no histórico com data e nome de quem revisou. A leitura por IA externa sempre gera a pendência alta «Leitura por IA externa – revisar». |
| Exportes | São quatro: a planilha oficial `.xlsx` (só as células de entrada são escritas, pela edição do XML com JSZip; fórmulas, validações e formatação ficam intactas); o relatório de rastreabilidade (HTML imprimível em PDF); a declaração de uso de IA (Portaria CNPq nº 3.004/2026), feita com as IAs efetivamente usadas; e o dossiê `.zip`. |

**Limiar de confiança: 0,70.** É o valor do código do protótipo (`auditor/schema.py`, `CONFIANCA_MINIMA`). O `docs/regras-auditor.md` antigo citava 0,75, mas estava desatualizado.

## Como abrir

- **Local:** dê dois cliques em `index.html`. Funciona por `file://` no Chrome, Edge e Firefox.
- **GitHub Pages:** publique o conteúdo desta pasta na raiz do repositório (já há `.nojekyll`).
- **Demonstrações:** `?empresa=campos-gerais&aba=pendencias`, `?empresa=vale-iguacu` e `?empresa=serra-do-mar`.
  - Valores aceitos em `aba`: `organizacao`, `evidencias`, `leitura`, `pendencias`, `inventario` e `exportar`.

## Estrutura

```
index.html, app.js, app.css      interface
motor/                           motor (sem dependência de interface)
  util.js regras.js leitura.js ia-externa.js planilha.js projeto.js relatorio.js
  base-fatores.js casos-demo.js modelo-planilha.js logo-relatorio.js   (gerados a partir do protótipo Python)
vendor/                          pdf.js 3.11.174 (legacy), JSZip 3.10.1, fontes Barlow (OFL) e licenças
marca/                           logotipos do LESP (originais, sem alteração)
exemplos/                        PDFs hipotéticos das 3 demonstrações
testes/                          testes automatizados e amostras hipotéticas
```

## Testes

```
node --test testes/*.test.js                               # motor JS = Python, leitura PDF/XML, «Copiar pedido», projeto, planilhas
python3 testes/verificar_xlsx.py                     # openpyxl, só leitura: 1.322 fórmulas, validações e células de entrada
LESP_AUDITOR_PY=../lesp-auditor-ghg python3 testes/verificar_xlsx.py   # + XML das abas idêntico ao do protótipo Python
npm i && node testes/e2e.js                          # Chrome headless por file:// (Playwright, canal chrome)
testes/recalcular_libreoffice.sh                     # opcional: recálculo completo no LibreOffice, Z12 = prévia do motor
```

## Fora do Nível 1

- **OCR:** imagens e PDFs digitalizados vão para «Copiar pedido».
- **XML de NF3e** (energia elétrica) e leitura de layouts reais específicos de cada distribuidora. A leitura de PDF busca rótulos («Quantidade», «Consumo», «Mês de referência»…). Quando não acha, o arquivo vira pendência; nunca há chute.
- **Salvamento automático:** por privacidade, nada fica no navegador. O aviso ao fechar a página lembra de salvar o `.json`.
- **Envio à SEDEST e Declaração Completa** (acima de 10.000 tCO2e): fora do escopo.
- **Arquivos de evidência dentro do `.json`:** não ficam lá. Para o dossiê `.zip`, recarregue os arquivos na sessão; os que faltarem entram como `.ausente.txt`.
