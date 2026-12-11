"""Captura (estatico/js/captura.js) con respuestas reales guardadas."""

from __future__ import annotations

import pytest

from conftest import fixture


@pytest.fixture(scope="module")
def contexto(proyecto):
    return {"formulario": proyecto.formulario,
            "repo": proyecto.config["repositorio_institucional"]}


@pytest.fixture(scope="module")
def ficha_leiden(js, proyecto, contexto):
    citantes = fixture("citantes_leiden.json")
    analisis = js(("captura.js", "analizarCitantes", citantes["results"],
                   citantes["meta"]["count"],
                   proyecto.formulario["disciplinas_openalex"]))[0]
    respuestas = {
        "doi": "10.1038/520429a",
        "cr": fixture("crossref_leiden.json"),
        "oa": fixture("openalex_leiden.json"),
        "oc": 2201, "autocitas": 10, "orcid": "0000-0001-8249-1752",
        "citantes": analisis,
    }
    return js(("captura.js", "ficha", respuestas, contexto))[0]


@pytest.mark.parametrize("entrada, esperado", [
    ("https://doi.org/10.1038/520429A", "10.1038/520429a"),
    ("doi: 10.1186/1476-069X-11-28", "10.1186/1476-069x-11-28"),
])
def test_normalizar_doi(js, entrada, esperado):
    assert js(("captura.js", "normalizarDoi", entrada))[0] == esperado


@pytest.mark.parametrize("percentil, cuartil", [
    (99, "Q1"), (75, "Q1"), (74, "Q2"), (50, "Q2"), (30, "Q3"), (10, "Q4"),
])
def test_cuartil_q1_son_los_valores_mas_altos(js, percentil, cuartil):
    assert js(("captura.js", "cuartil", percentil))[0] == cuartil


def test_ficha_identifica_por_orcid_y_resta_autocitas(ficha_leiden):
    assert ficha_leiden["autoria"]["yo"] == 2
    indicadores = ficha_leiden["indicadores"]
    assert indicadores["sinAutocitas"] == 4171
    assert indicadores["percentil"] == 99
    assert indicadores["cuartil"] == "Q1"


def test_ficha_traduce_disciplinas(ficha_leiden):
    disciplinas = [d[0] for d in ficha_leiden["quienCita"]["disciplinas"]]
    assert "Ciencias Sociales" in disciplinas


def fragmentos(js, proyecto, variante=0):
    return js(("composicion.js", "resolver", proyecto.fragmentos, variante))[0]


def test_propuesta_completa(js, proyecto, ficha_leiden):
    valores = js(("captura.js", "propuesta", ficha_leiden, "todo",
                  {"fecha": "10/12/2026"}, {"F": fragmentos(js, proyecto)}))[0]
    assert valores["posicion"] == "firmante 3.º de 5"
    assert valores["fuente"] == "OpenAlex"
    assert valores["sinauto"] is True
    assert valores["pct"] == "percentil 99 de su campo y año (primer cuartil)"
    assert "[Completar:" in valores["contexto"]


def test_detecta_el_repositorio_institucional(js, proyecto, contexto):
    ficha = js(("captura.js", "ficha",
                {"oa": fixture("openalex_accedacris.json")}, contexto))[0]
    copias = ficha["abierto"]["copias"]
    institucionales = [c for c in copias if c["institucional"]]
    assert institucionales and institucionales[0]["handle"] == "10553/7886"
    assert all(c["repositorio"] == "accedaCRIS" for c in institucionales)
    valores = js(("captura.js", "propuesta", ficha, "oa", {},
                  {"F": fragmentos(js, proyecto)}))[0]
    assert valores["apertura"] == "final"
    assert "accedaCRIS (versión aceptada, Handle 10553/7886)" in valores["repo"]


def test_la_importacion_usa_la_variante_de_la_aportacion(js, proyecto, ficha_leiden):
    valores = js(("captura.js", "propuesta", ficha_leiden, "aut", {},
                  {"F": fragmentos(js, proyecto, 1)}))[0]
    assert valores["autjust"].startswith("Es fruto de la colaboración internacional")
