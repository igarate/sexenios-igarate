"""Variantes de redacción: cada n.º de aportación usa otras fórmulas."""

from __future__ import annotations

import copy

import pytest

from sexenios.catalogos import ErrorDeCatalogo, validar_fragmentos

DATOS = {
    "titulo": "Título. Revista, 2024", "pid": "10.0000/ejemplo.1", "avance": "Aporta X.",
    "autoria": "co", "posicion": "Segunda firmante", "credit": ["Software", "Validación"],
    "metodo": "Propone un protocolo.", "prioridad": "Gestión del agua (ODS 6).",
    "fuente": "Scopus / SciVal", "fecha": "01/12/2026", "citas": "24", "sinauto": True,
    "norm": "2,42", "pct": "percentil 91 de su campo y año", "uso": "900 descargas desde 12 países.",
    "medio": "la revista tiene el sello FECYT.", "apertura": "aam", "licencia": "CC BY 4.0",
    "repo": "accedaCRIS (Handle 10553/1)",
}


def componer(js, proyecto, datos):
    return js(("composicion.js", "componer", datos, proyecto.fragmentos,
               proyecto.formulario))[0]


def test_cinco_aportaciones_cinco_redacciones(js, proyecto):
    textos = [componer(js, proyecto, dict(DATOS, aportacion=str(n))) for n in range(1, 6)]
    assert len({t["indicios"] for t in textos}) == 5
    assert len({t["resumen"] for t in textos}) == 5


def test_las_variantes_vuelven_a_empezar(js, proyecto):
    """Cada lista se recorre en círculo según su propia longitud."""
    f = proyecto.fragmentos
    v0, v4, v5 = js(("composicion.js", "resolver", f, 0),
                    ("composicion.js", "resolver", f, 4),
                    ("composicion.js", "resolver", f, 5))
    assert len(f["indicios"]["citacion"]) == 5 and len(f["indicios"]["metodo"]) == 4
    assert v5["indicios"]["citacion"] == v0["indicios"]["citacion"]
    assert v4["indicios"]["metodo"] == v0["indicios"]["metodo"]
    assert v0["indicios"]["rotulos"] == f["indicios"]["rotulos"]


@pytest.mark.parametrize("n", range(1, 6))
def test_singular_en_todas_las_variantes(js, proyecto, n):
    texto = componer(js, proyecto, {"fuente": "OpenAlex", "citas": "1", "aportacion": str(n)})
    assert " 1 cita." in texto["indicios"] and "1 citas" not in texto["indicios"]


def test_no_duplica_un_prefijo_de_otra_variante(js, proyecto):
    texto = componer(js, proyecto, {
        "aportacion": "1",
        "medio": "Como indicio complementario, la revista figura en DOAJ.",
    })
    assert texto["indicios"].count("omplementari") == 1


def test_sin_aportacion_se_usa_la_primera_variante(js, proyecto):
    assert componer(js, proyecto, DATOS) == componer(js, proyecto, dict(DATOS, aportacion="1"))


def test_variantes_con_llaves_distintas_se_detectan(proyecto):
    fragmentos = copy.deepcopy(proyecto.fragmentos)
    fragmentos["indicios"]["medio"].append("Además, {otra_cosa}")
    with pytest.raises(ErrorDeCatalogo, match="mismas llaves"):
        validar_fragmentos(fragmentos, proyecto.formulario)


def test_los_rotulos_no_admiten_variantes(proyecto):
    fragmentos = copy.deepcopy(proyecto.fragmentos)
    fragmentos["indicios"]["rotulos"]["social"] = ["3. Impacto social", "3. Impacto en la sociedad"]
    with pytest.raises(ErrorDeCatalogo):
        validar_fragmentos(fragmentos, proyecto.formulario)


def test_singular_y_plural_emparejados(proyecto):
    fragmentos = copy.deepcopy(proyecto.fragmentos)
    fragmentos["indicios"]["citas_singular"].pop()
    with pytest.raises(ErrorDeCatalogo, match="mismo número"):
        validar_fragmentos(fragmentos, proyecto.formulario)
