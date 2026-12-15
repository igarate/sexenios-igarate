"""Métricas consultadas a mano: Web of Science/InCites, Scopus y Dialnet."""

from __future__ import annotations

import copy
import re

import pytest

from sexenios import __version__
from sexenios.catalogos import (
    ErrorDeCatalogo, campos_manuales, validar_formulario, validar_fragmentos,
)

WOS = {"wos_citas": "18", "wos_pct": "4,8", "wos_cnci": "2,31", "wos_jnci": "1,47",
       "wos_fecha": "02/12/2026"}
SCOPUS = {"scopus_citas": "22", "scopus_fwci": "2,05", "scopus_pct": "93",
          "scopus_fecha": "01/12/2026"}
DIALNET = {"dialnet_citas": "9", "dialnet_fecha": "03/12/2026"}


def componer(js, proyecto, datos):
    return js(("composicion.js", "componer", datos, proyecto.fragmentos,
               proyecto.formulario))[0]["indicios"]


def revisar(js, proyecto, datos):
    contexto = {"reglas": proyecto.reglas, "catalogo": proyecto.catalogo,
                "formulario": proyecto.formulario, "anioActual": 2026, "limite": 4000}
    hallazgos = js(("revision.js", "revisar", datos, {"resumen": "", "indicios": ""},
                    contexto))[0]
    return {h["id"]: h["mensaje"] for h in hallazgos}


def test_la_version_es_la_0_2_0(proyecto):
    assert __version__ == "0.2.0"
    assert proyecto.config["sitio"]["version"] == "0.2.0"


def test_web_of_science_incites(js, proyecto):
    texto = componer(js, proyecto, dict(WOS, aportacion="1"))
    assert texto.startswith("Según Web of Science e InCites (consulta 02/12/2026)")
    assert "18 citas excluidas las autocitas" in texto
    assert "grupo del 4,8 % de trabajos más citados" in texto
    assert "CNCI (impacto normalizado por categoría) de 2,31" in texto
    assert "y un JNCI (impacto normalizado por revista) de 1,47." in texto


def test_scopus(js, proyecto):
    texto = componer(js, proyecto, dict(SCOPUS, aportacion="1"))
    assert "22 citas excluidas las autocitas" in texto
    assert "percentil 93 de su área temática" in texto
    assert "FWCI de 2,05" in texto


def test_dialnet_sin_autocitas_ni_normalizada(js, proyecto):
    texto = componer(js, proyecto, dict(DIALNET, dialnet_citas="1", aportacion="1"))
    assert texto == "Según Dialnet Métricas (consulta 03/12/2026), la aportación registra 1 cita."


def test_cada_fuente_en_su_frase_y_sin_sumar(js, proyecto):
    texto = componer(js, proyecto, {**WOS, **SCOPUS, **DIALNET, "aportacion": "1"})
    assert len(re.findall(r"\(consulta \d", texto)) == 3
    assert "49" not in texto  # 18 + 22 + 9: nunca se suman


@pytest.mark.parametrize("n", range(1, 6))
def test_las_frases_encadenadas_no_repiten_formula(js, proyecto, n):
    texto = componer(js, proyecto, {**WOS, **SCOPUS, **DIALNET, "aportacion": str(n)})
    aperturas = [f.split("(consulta")[0].replace("Web of Science e InCites", "X")
                 .replace("Scopus", "X").replace("Dialnet Métricas", "X")
                 for f in texto.split(". ") if "(consulta" in f]
    assert len(aperturas) == 3 and len(set(aperturas)) == 3


def test_cinco_aportaciones_cinco_redacciones(js, proyecto):
    textos = {componer(js, proyecto, {**WOS, "aportacion": str(n)}) for n in range(1, 6)}
    assert len(textos) == 5


def test_sin_fecha_propia_usa_la_general(js, proyecto):
    texto = componer(js, proyecto, {"dialnet_citas": "4", "fecha": "05/12/2026"})
    assert "(consulta 05/12/2026)" in texto


def test_con_metricas_manuales_no_se_dice_sin_citas(js, proyecto):
    texto = componer(js, proyecto, {"fuente": "ninguna", **DIALNET})
    assert "reciente publicación" not in texto and "9 citas" in texto


def test_revision_falta_fecha(js, proyecto):
    hallazgos = revisar(js, proyecto, {"scopus_citas": "3"})
    assert "Scopus" in hallazgos["falta_fecha_manual"]
    assert "sin_fuente" not in hallazgos


def test_revision_varias_fuentes(js, proyecto):
    hallazgos = revisar(js, proyecto, {"fuente": "OpenAlex", "fecha": "01/12/2026",
                                       "citas": "5", **WOS, **DIALNET})
    assert "OpenAlex, Web of Science / InCites y Dialnet Métricas" in hallazgos["varias_fuentes"]
    assert "una_fuente" not in hallazgos


def test_revision_fuente_duplicada(js, proyecto):
    hallazgos = revisar(js, proyecto, {"fuente": "Scopus / SciVal", "fecha": "01/12/2026",
                                       "citas": "5", **SCOPUS})
    assert "fuente_duplicada" in hallazgos
    assert "varias_fuentes" not in hallazgos


def test_todos_los_campos_manuales_estan_en_la_pagina(tmp_path, proyecto):
    from sexenios.construir import construir

    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    for campo in campos_manuales(proyecto.formulario):
        assert f'id="{campo}"' in html, campo


def test_un_tipo_desconocido_se_detecta(proyecto):
    formulario = copy.deepcopy(proyecto.formulario)
    formulario["metricas_manuales"]["fuentes"][0]["campos"][0]["tipo"] = "h_index"
    with pytest.raises(ErrorDeCatalogo, match="tipos desconocidos"):
        validar_formulario(formulario)


def test_un_indicador_sin_fragmento_se_detecta(proyecto):
    fragmentos = copy.deepcopy(proyecto.fragmentos)
    del fragmentos["indicios"]["manuales"]["indicadores"]["jnci"]
    with pytest.raises(ErrorDeCatalogo, match="jnci"):
        validar_fragmentos(fragmentos, proyecto.formulario)
