"""Verifica as planilhas geradas pelo motor JS (testes/saida/*.xlsx) com openpyxl, só leitura (nada é salvo).

1. Toda fórmula do modelo oficial SEDEST continua igual, em todas as abas.
2. Validações de dados, mesclagens e nomes definidos continuam iguais.
3. As células de entrada têm exatamente os valores propostos pelo motor.
4. (Opcional) Se o protótipo Python estiver disponível (LESP_AUDITOR_PY), compara o XML das abas
   com a gravação do auditor/planilha.py para os mesmos casos e decisões.
Uso: python testes/verificar_xlsx.py [modelo.xlsx]
"""
import json, os, sys, warnings, zipfile, tempfile, re
from pathlib import Path
import openpyxl

warnings.simplefilter("ignore")
AQUI = Path(__file__).resolve().parent
SAIDA = AQUI / "saida"
FOLHAS = {"xl/worksheets/sheet7.xml": "Declaração Simplificada", "xl/worksheets/sheet2.xml": "Informações Gerais",
          "xl/worksheets/sheet3.xml": "Unidades", "xl/worksheets/sheet4.xml": "Certificados"}


def modelo_padrao():
    if len(sys.argv) > 1:
        return Path(sys.argv[1])
    import base64
    js = (AQUI.parent / "motor" / "modelo-planilha.js").read_text(encoding="utf-8")
    b64 = re.search(r'"([A-Za-z0-9+/=]{1000,})"', js).group(1)
    tmp = Path(tempfile.mkstemp(suffix=".xlsx")[1]); tmp.write_bytes(base64.b64decode(b64))
    return tmp


def formulas(wb):
    out = {}
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                v = c.value
                if isinstance(v, str) and v.startswith("="):
                    out[(ws.title, c.coordinate)] = v
                elif v is not None and type(v).__name__ == "ArrayFormula":
                    out[(ws.title, c.coordinate)] = ("array", v.ref, v.text)
    return out


def estrutura(wb):
    return {ws.title: (sorted((str(dv.type), str(dv.formula1), str(dv.sqref)) for dv in ws.data_validations.dataValidation),
                       sorted(str(r) for r in ws.merged_cells.ranges)) for ws in wb.worksheets}, sorted(wb.defined_names.keys()) if hasattr(wb.defined_names, "keys") else sorted(d.name for d in wb.defined_names.definedName)


def main():
    modelo = modelo_padrao()
    wm = openpyxl.load_workbook(modelo)
    fm, em = formulas(wm), estrutura(wm)
    arquivos = sorted(SAIDA.glob("*.xlsx"))
    assert arquivos, "Rode antes: node --test testes/*.test.js"
    falhas = 0
    for x in arquivos:
        wb = openpyxl.load_workbook(x)
        fx = formulas(wb)
        perdidas = [k for k in fm if fx.get(k) != fm[k]]
        novas = [k for k in fx if k not in fm]
        ok_estr = estrutura(wb) == em
        with zipfile.ZipFile(x) as z:
            calc = 'fullCalcOnLoad="1"' in z.read("xl/workbook.xml").decode()
        erros_celula = []
        meta = x.with_suffix(".json")
        if meta.exists():
            celulas = json.loads(meta.read_text(encoding="utf-8"))["celulas"]
            for folha, valores in celulas.items():
                ws = wb[FOLHAS[folha]]
                for ref, esperado in valores.items():
                    v = ws[ref].value
                    if hasattr(v, "year"):  # célula com formato de data: openpyxl devolve datetime
                        v = (v - __import__("datetime").datetime(1899, 12, 30)).days
                    if esperado is None:
                        if v not in (None, ""):
                            erros_celula.append(f"{ws.title}!{ref}={v!r} (esperado vazio)")
                    elif isinstance(esperado, (int, float)):
                        if not isinstance(v, (int, float)) or abs(v - esperado) > 1e-9 * max(1, abs(esperado)):
                            erros_celula.append(f"{ws.title}!{ref}={v!r} (esperado {esperado})")
                    elif str(v) != str(esperado) :
                        erros_celula.append(f"{ws.title}!{ref}={v!r} (esperado {esperado!r})")
        ok = not perdidas and not novas and ok_estr and calc and not erros_celula
        falhas += not ok
        print(f"{'OK ' if ok else 'ERRO'} {x.name}: {len(fx)}/{len(fm)} fórmulas preservadas; validações/mesclagens/nomes {'iguais' if ok_estr else 'DIFERENTES'}; "
              f"recálculo ao abrir {'sim' if calc else 'NÃO'}; células de entrada {'conferidas' if not erros_celula else erros_celula[:5]}"
              + (f"; perdidas {perdidas[:5]}" if perdidas else "") + (f"; novas {novas[:5]}" if novas else ""))
    py = os.environ.get("LESP_AUDITOR_PY")
    if py:
        falhas += comparar_python(Path(py))
    print("RESULTADO:", "tudo certo" if not falhas else f"{falhas} falha(s)")
    sys.exit(1 if falhas else 0)


def comparar_python(raiz):
    """Compara o XML das abas com a gravação do protótipo Python (mesmos casos e decisões)."""
    sys.path.insert(0, str(raiz))
    from auditor.empresas import CATALOGO, CORRECOES
    from auditor.regras import montar
    from auditor.planilha import preencher
    from auditor.schema import Decisao
    cen = {"campos-gerais": {"eletricidade:2025-06": "relatorio", "unidade:EV-A-DIE-04": "lancar_como_unidade_oficial"},
           "vale-iguacu": {}, "serra-do-mar": {"mistura:C6": "lancar_mesmo_assim"}}
    falhas = 0
    for empresa, org, evs in [(o.id, o, e) for o, e in CATALOGO]:
        for suf in ("sem", "com"):
            dec = {k: Decisao(status="corrigida", opcao=v) for k, v in cen[empresa].items()} if suf == "com" else {}
            r = montar(org, evs, dec)
            tmp = Path(tempfile.mkstemp(suffix=".xlsx")[1])
            preencher(tmp, org, r)
            with zipfile.ZipFile(tmp) as a, zipfile.ZipFile(SAIDA / f"{empresa}_{suf}.xlsx") as b:
                for folha in FOLHAS:
                    xa, xb = a.read(folha).decode(), b.read(folha).decode()
                    if folha.endswith("sheet2.xml"):
                        xa = re.sub(r'<c r="E33"[^>]*?(/>|>.*?</c>)', "", xa); xb = re.sub(r'<c r="E33"[^>]*?(/>|>.*?</c>)', "", xb)
                    igual = xa == xb
                    falhas += not igual
                    print(f"{'OK ' if igual else 'ERRO'} {empresa}_{suf} {folha}: XML {'idêntico ao do protótipo Python' if igual else 'DIFERENTE'}{' (exceto E33, texto de observação)' if folha.endswith('sheet2.xml') else ''}")
    return falhas


if __name__ == "__main__":
    main()
