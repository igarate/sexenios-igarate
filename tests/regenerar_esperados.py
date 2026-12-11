"""Regenera tests/esperados/casos.json a partir de los casos de ejemplo.

Úselo solo después de cambiar a propósito un fragmento de texto, y revise
el resultado con ``git diff`` antes de confirmarlo: las pruebas comparan
la salida de composicion.js con este archivo.

    python tests/regenerar_esperados.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "src"))

from sexenios.catalogos import cargar  # noqa: E402


def main() -> None:
    """Compone los casos de ejemplo y guarda la salida esperada."""
    proyecto = cargar(RAIZ)
    llamadas = [
        {"modulo": "composicion.js", "funcion": "componer",
         "args": [dict(c["datos"], rotulos=True), proyecto.fragmentos,
                  proyecto.formulario]}
        for c in proyecto.casos
    ]
    resultado = subprocess.run(
        ["node", str(RAIZ / "tests" / "js" / "ejecutar.js")],
        input=json.dumps({"llamadas": llamadas}), capture_output=True,
        text=True, check=True, encoding="utf-8",
    )
    salidas = json.loads(resultado.stdout)
    esperados = {c["id"]: s for c, s in zip(proyecto.casos, salidas)}
    destino = RAIZ / "tests" / "esperados" / "casos.json"
    destino.write_text(json.dumps(esperados, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8")
    print(f"Actualizado {destino.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
