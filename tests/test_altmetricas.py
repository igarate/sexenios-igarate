"""Atención en línea (estatico/js/altmetricas.js) a partir de texto pegado."""

from __future__ import annotations

import pytest

ALTMETRIC = """Overview of attention for article published in Nature, April 2015
Altmetric Attention Score 2958
Mentioned by
112 news outlets
35 blogs
3 policy sources
1,234 X users
2 patents
10 Wikipedia pages
4 video uploaders
Citations
4181 Dimensions
Readers on
5,120 Mendeley
"""

PLUMX = """PlumX Metrics
Citations
Citation Indexes: 4181
Policy Citations: 12
Usage
Abstract Views: 3,021
Link-outs: 450
Captures
Readers: 6544
Mentions
News Mentions: 15
References: 7
Social Media
Shares, Likes & Comments: 210
Tweets: 1
"""


@pytest.fixture(scope="module")
def catalogo(proyecto):
    return proyecto.formulario["altmetricas"]


def analizar(js, texto, catalogo):
    return js(("altmetricas.js", "analizar", texto, catalogo))[0]


def por_clave(analisis):
    return {e["clave"]: e["n"] for e in analisis["elementos"]}


def test_altmetric_se_reconoce_y_se_reparte(js, catalogo):
    a = analizar(js, ALTMETRIC, catalogo)
    assert a["fuente"] == "Altmetric"
    assert por_clave(a) == {
        "politicas": 3, "patentes": 2, "noticias": 112, "blogs": 35,
        "wikipedia": 10, "x_cuentas": 1234, "videos": 4, "mendeley": 5120,
    }


def test_altmetric_descarta_citas_de_otra_fuente_y_la_puntuacion(js, catalogo):
    a = analizar(js, ALTMETRIC, catalogo)
    assert a["puntuacion"] is True
    assert "Dimensions" in a["ignorados"]


def test_plumx_se_reconoce_y_se_reparte(js, catalogo):
    a = analizar(js, PLUMX, catalogo)
    assert a["fuente"] == "PlumX"
    assert por_clave(a) == {
        "politicas": 12, "noticias": 15, "wikipedia": 7, "x_publicaciones": 1,
        "facebook": 210, "mendeley": 6544, "resumenes": 3021, "enlaces": 450,
    }
    assert "Citation Indexes" in a["ignorados"]


def test_propuesta_de_texto(js, proyecto, catalogo):
    a = analizar(js, PLUMX, catalogo)
    fragmentos = js(("composicion.js", "resolver", proyecto.fragmentos, 0))[0]
    valores = js(("altmetricas.js", "propuesta", a, {"fecha": "11/12/2026"},
                  fragmentos))[0]
    assert valores["social"].startswith(
        "Según PlumX (consulta 11/12/2026), la aportación ha recibido menciones en "
        "12 documentos de políticas públicas, 15 medios de comunicación")
    assert "1 publicación en X" in valores["social"]
    assert "[Completar:" in valores["social"]
    assert valores["uso"] == (
        "Según PlumX (consulta 11/12/2026), la aportación suma 6544 personas lectoras "
        "en Mendeley, 3021 visualizaciones del resumen y 450 clics hacia el texto completo.")


def test_texto_sin_menciones(js, catalogo):
    a = analizar(js, "Sin datos para esta aportación", catalogo)
    assert a["elementos"] == []


def test_enlaces_publicos(js):
    e = js(("altmetricas.js", "enlaces", "10.1038/520429a"))[0]
    assert e["altmetric"] == "https://www.altmetric.com/details/doi/10.1038/520429a"
    assert e["plumx"] == "https://plu.mx/plum/a/?doi=10.1038/520429a"


def test_la_revision_avisa_de_la_puntuacion(js, proyecto):
    contexto = {"reglas": proyecto.reglas, "catalogo": proyecto.catalogo,
                "anioActual": 2026}
    hallazgos = js(("revision.js", "revisar",
                    {"social": "Tiene un Altmetric Attention Score de 2958."},
                    {"resumen": "", "indicios": ""}, contexto))[0]
    assert "puntuacion_atencion" in {h["id"] for h in hallazgos}
