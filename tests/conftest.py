"""Utilidades comunes de las pruebas."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from sexenios.catalogos import RAIZ, cargar

FIXTURES = Path(__file__).parent / "fixtures"
PUENTE = Path(__file__).parent / "js" / "ejecutar.js"


@pytest.fixture(scope="session")
def proyecto():
    """Proyecto cargado y validado una sola vez."""
    return cargar(RAIZ)


@pytest.fixture(scope="session")
def js():
    """Devuelve una función que ejecuta funciones de los módulos JS en Node."""
    if shutil.which("node") is None:
        pytest.skip("Node.js no está instalado: se omiten las pruebas de JavaScript.")

    def ejecutar(*llamadas):
        peticion = {"llamadas": [
            {"modulo": modulo, "funcion": funcion, "args": list(args)}
            for modulo, funcion, *args in llamadas
        ]}
        resultado = subprocess.run(
            ["node", str(PUENTE)], input=json.dumps(peticion),
            capture_output=True, text=True, check=False, encoding="utf-8",
        )
        if resultado.returncode != 0:
            raise AssertionError(resultado.stderr)
        return json.loads(resultado.stdout)

    return ejecutar


def fixture(nombre: str):
    """Lee una respuesta real guardada en tests/fixtures."""
    return json.loads((FIXTURES / nombre).read_text(encoding="utf-8"))
