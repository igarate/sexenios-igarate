"""Composición del texto (estatico/js/composicion.js), ejecutada en Node."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

ESPERADOS = Path(__file__).parent / "esperados" / "casos.json"


def componer(js, proyecto, datos):
    return js(("composicion.js", "componer", datos, proyecto.fragmentos,
               proyecto.formulario))[0]


def test_los_casos_de_ejemplo_producen_el_texto_esperado(js, proyecto):
    esperados = json.loads(ESPERADOS.read_text(encoding="utf-8"))
    for caso in proyecto.casos:
        salida = componer(js, proyecto, dict(caso["datos"], rotulos=True))
        assert salida == esperados[caso["id"]], caso["id"]


def test_una_cita_va_en_singular(js, proyecto):
    salida = componer(js, proyecto, {"fuente": "OpenAlex", "citas": "1"})
    assert "registra 1 cita." in salida["indicios"]


def test_las_siglas_no_se_rompen_tras_un_prefijo(js, proyecto):
    salida = componer(js, proyecto, {"prioridad": "ODS 7 y estrategia nacional"})
    assert "Prioridad temática: ODS 7" in salida["indicios"]


def test_no_se_duplica_el_prefijo(js, proyecto):
    salida = componer(js, proyecto, {
        "medio": "Complementariamente, la revista figura en DOAJ.",
        "uso": "Uso: 40 descargas desde 3 países",
    })
    assert "Complementariamente, complementariamente" not in salida["indicios"]
    assert salida["indicios"].count("Uso:") == 1


def test_conjuncion_e_ante_i(js, proyecto):
    salida = componer(js, proyecto, {
        "autoria": "co", "avance": "x",
        "credit": ["Conceptualización", "Investigación"],
    })
    assert "Conceptualización e Investigación" in salida["resumen"]


def test_la_sigla_del_indicador_depende_de_la_fuente(js, proyecto):
    salida = componer(js, proyecto, {"fuente": "Dimensions", "norm": "2,10"})
    assert "alcanza un FCR de 2,10" in salida["indicios"]


@pytest.mark.parametrize("tipo, campo, ordinaria, preferente", [
    ("articulo", "7.1", True, True),
    ("dataset", "6.2", False, True),
    ("dataset", "7.1", False, False),
    ("traduccion", "11", True, True),
])
def test_clasificacion(js, proyecto, tipo, campo, ordinaria, preferente):
    k = js(("composicion.js", "clasificar", {"tipo": tipo, "campo": campo},
            proyecto.catalogo))[0]
    assert (k["ordinaria"], k["preferente"]) == (ordinaria, preferente)
