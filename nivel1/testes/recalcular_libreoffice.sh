#!/usr/bin/env bash
# Opcional: recalcula as planilhas de testes/saida no LibreOffice (recalcular sempre ao abrir) e
# imprime Z12 (Escopos 1+2) para comparar com a prévia do motor. Não altera os arquivos de saída.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"; mkdir -p "$TMP/perfil/user" "$TMP/conv"
cat > "$TMP/perfil/user/registrymodifications.xcu" <<'XCU'
<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>
XCU
soffice -env:UserInstallation="file://$TMP/perfil" --headless --calc --convert-to xlsx:"Calc MS Excel 2007 XML" --outdir "$TMP/conv" "$AQUI"/saida/*.xlsx >/dev/null 2>&1
python3 - "$TMP/conv" <<'PY'
import sys, glob, os, warnings, openpyxl
warnings.simplefilter("ignore")
for f in sorted(glob.glob(os.path.join(sys.argv[1], "*.xlsx"))):
    ws = openpyxl.load_workbook(f, data_only=True)["Declaração Simplificada"]
    print(f"{os.path.basename(f)}: Z12 (Escopos 1+2) = {ws['Z12'].value} tCO2e")
PY
rm -rf "$TMP"
