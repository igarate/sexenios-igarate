"""Reglas del panel «Revisión» (estatico/js/revision.js)."""

from __future__ import annotations


def revisar(js, proyecto, datos, salida=None, **extra):
    contexto = {"reglas": proyecto.reglas, "catalogo": proyecto.catalogo,
                "anioActual": 2026, "limite": 4000}
    contexto.update(extra)
    salida = salida or {"resumen": "", "indicios": ""}
    hallazgos = js(("revision.js", "revisar", datos, salida, contexto))[0]
    return {h["id"] for h in hallazgos}


def test_mezcla_de_fuentes(js, proyecto):
    ids = revisar(js, proyecto, {"fuente": "Scopus / SciVal", "citas": "10",
                                 "contexto": "En Web of Science tiene 12 citas."})
    assert "mezcla_fuentes" in ids


def test_indice_h(js, proyecto):
    assert "indice_h" in revisar(js, proyecto, {"otros": "Mi índice h es 16."})


def test_coautoria_sin_credit(js, proyecto):
    assert "coautoria_sin_credit" in revisar(js, proyecto, {"autoria": "co"})


def test_normalizada_de_otra_fuente(js, proyecto):
    ids = revisar(js, proyecto, {"fuente": "Dimensions", "citas": "5",
                                 "norm": "FWCI de 2,4", "fecha": "01/12/2026"})
    assert "normalizada_otra_fuente" in ids


def test_aportacion_reciente(js, proyecto):
    ids = revisar(js, proyecto, {"anio": "2025", "pct": "percentil 90"})
    assert "reciente_normalizada" in ids


def test_fuente_distinta_en_otra_aportacion(js, proyecto):
    ids = revisar(js, proyecto, {"pid": "10.1/b", "fuente": "OpenAlex"},
                  historialFuentes={"10.1/a": "Scopus / SciVal"})
    assert "fuente_distinta_otras_aportaciones" in ids


def test_texto_demasiado_largo(js, proyecto):
    ids = revisar(js, proyecto, {}, {"resumen": "x" * 4001, "indicios": ""})
    assert "supera_limite" in ids


def test_errores_primero(js, proyecto):
    contexto = {"reglas": proyecto.reglas, "catalogo": proyecto.catalogo,
                "anioActual": 2026}
    hallazgos = js(("revision.js", "revisar", {"credit": ["Software"]},
                    {"resumen": "", "indicios": ""}, contexto))[0]
    orden = ["error", "aviso", "info", "ok"]
    gravedades = [orden.index(h["gravedad"]) for h in hallazgos]
    assert gravedades == sorted(gravedades)
