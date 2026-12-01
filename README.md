# Auditor de evidências · Selo Clima Paraná (versão estática)

Pacote pronto para o GitHub Pages da organização **lesp-utfpr**, no mesmo espírito da [ferramenta de apoio ESG com IA](https://lesp-utfpr.github.io/apoio-esg-ia/). Não há servidor: HTML, CSS, JavaScript, logos, evidências hipotéticas e os rascunhos de exportação vêm neste diretório.

Protótipo desenvolvido por Denilton da Conceição Fritz Junior e Nuria Armantina Silva del Aguila, alunos do LESP/PPGEP, com os Profs. Drs. Cassiano Moro Piekarski, Antonio Carlos de Francisco e Fabio Neves Puglieri (LESP – Laboratório de Estudos em Sistemas Produtivos Sustentáveis, PPGEP/UTFPR Ponta Grossa).

## Abrir no próprio computador

Funciona de dois jeitos:

1. **Pelo arquivo.** Abra `index.html` no navegador (clique duas vezes ou arraste para o Chrome, o Firefox ou o Edge). Os dados estão em `dados.js`, então a tela inicial, as pendências e os três casos abrem mesmo em `file://`.
2. **Por um servidor local** (útil se algum navegador bloquear um PDF em `file://`):

```bash
cd lesp-auditor-pages
python3 -m http.server 8080
```

Depois abra http://127.0.0.1:8080/ e, para o caso com pendências, http://127.0.0.1:8080/?empresa=campos-gerais&aba=pendencias

Os outros atalhos são `?empresa=vale-iguacu&aba=pendencias` e `?empresa=serra-do-mar&aba=pendencias`.

## Publicar no GitHub Pages da organização LESP

Esta pasta ainda **não** foi enviada ao GitHub. Quem tiver permissão na organização `lesp-utfpr` pode:

1. Criar um repositório público na organização (sugestão de nome: `auditor-selo-clima` ou `lesp-auditor-ghg`).
2. Enviar o **conteúdo** desta pasta para a raiz da ramificação `main` (os arquivos `index.html`, `app.css`, `app.js`, `dados.js`, `.nojekyll`, `marca/`, `exemplos/` e `exportes/`). Não envie a pasta como um único subdiretório, senão a URL fica com um nível a mais.
3. Em Settings → Pages, escolher Deploy from a branch, ramificação `main`, pasta `/ (root)`.
4. A URL fixa fica `https://lesp-utfpr.github.io/<nome-do-repositorio>/`. O arquivo `.nojekyll` evita que o Jekyll ignore pastas ou arquivos que comecem com sublinhado.

O atalho da demonstração, depois no ar, será:

`https://lesp-utfpr.github.io/<nome-do-repositorio>/?empresa=campos-gerais&aba=pendencias`

## O que esta versão faz e o que não faz

- Abre os três casos hipotéticos, as abas de pendências, inventário, evidências e exportação.
- Aceitar, rejeitar ou reabrir pendências e registrar a aprovação humana vale só neste navegador (não há banco de dados).
- Os arquivos de exportação são o **rascunho inicial** de cada caso, gerado pelo motor do protótipo. Decisões tomadas na página não reconstroem a planilha.
- Não há envio de evidências novas. Isso permanece no protótipo completo (serviço FastAPI).

## Créditos e agradecimento

Protótipo desenvolvido por Denilton da Conceição Fritz Junior e Nuria Armantina Silva del Aguila, alunos do LESP/PPGEP, com os Profs. Drs. Cassiano Moro Piekarski, Antonio Carlos de Francisco e Fabio Neves Puglieri.

Apoio: Bolsa de Produtividade em Pesquisa do CNPq do Prof. Dr. Cassiano Moro Piekarski, projeto «Framework para desenvolvimento e uso de sistemas de IA generativa na gestão de ESG», processo nº 315034/2026-2 (vigência 01/08/2026–31/07/2029).

> O presente trabalho foi realizado com apoio do CNPq, Conselho Nacional de Desenvolvimento Científico e Tecnológico – Brasil (processo nº 315034/2026-2).

Os logos do LESP são os oficiais do laboratório, copiados sem alteração. A paleta, a tipografia Barlow e o desenho de cabeçalho e rodapé seguem a linguagem de https://lesp-utfpr.github.io/apoio-esg-ia/.
