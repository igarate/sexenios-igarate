"""Coherencia de los archivos de datos editables."""

from __future__ import annotations

import copy
import re

import pytest

from sexenios.catalogos import (
    RAIZ, ErrorDeCatalogo, validar_catalogo, validar_reglas,
)


def test_el_proyecto_carga_sin_errores(proyecto):
    assert len(proyecto.catalogo["campos"]) == 15
    assert len(proyecto.casos) == 4


def test_una_tipologia_desconocida_se_detecta(proyecto):
    catalogo = copy.deepcopy(proyecto.catalogo)
    catalogo["campos"][0]["tipos_preferentes"].append("poema")
    with pytest.raises(ErrorDeCatalogo, match="desconocidas"):
        validar_catalogo(catalogo)


def test_una_gravedad_no_valida_se_detecta(proyecto):
    reglas = copy.deepcopy(proyecto.reglas)
    reglas[0]["gravedad"] = "grave"
    with pytest.raises(ErrorDeCatalogo, match="gravedad"):
        validar_reglas(reglas)


def test_cada_regla_tiene_su_comprobacion_en_javascript(proyecto):
    codigo = (RAIZ / "estatico" / "js" / "revision.js").read_text(encoding="utf-8")
    usadas = set(re.findall(r"anotar\('([a-z_]+)'", codigo))
    definidas = {r["id"] for r in proyecto.reglas}
    assert usadas == definidas, (
        f"Sin comprobación: {sorted(definidas - usadas)}; "
        f"sin regla: {sorted(usadas - definidas)}")


def test_no_hay_claves_de_api_en_la_configuracion():
    texto = (RAIZ / "config.yaml").read_text(encoding="utf-8")
    assert not re.search(r"api_key\s*:\s*\S", texto)
