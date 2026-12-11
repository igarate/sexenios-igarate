"""Generación del sitio estático."""

from __future__ import annotations

import json
import re

from sexenios.construir import construir


def test_genera_un_sitio_autocontenido(tmp_path):
    indice = construir(tmp_path / "sitio")
    html = indice.read_text(encoding="utf-8")
    for archivo in ("css/estilos.css", "js/composicion.js", "js/revision.js", "js/altmetricas.js",
                    "js/captura.js", "js/app.js", ".nojekyll"):
        assert (indice.parent / archivo).exists(), archivo
    assert not re.search(r'(href|src)="/', html), "Hay rutas absolutas"


def test_no_indexable_por_defecto(tmp_path):
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    assert '<meta name="robots" content="noindex, nofollow">' in html


def test_los_datos_incrustados_son_json_valido(tmp_path):
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    bloque = re.search(r'<script type="application/json" id="sx-datos">(.*?)</script>',
                       html, re.S).group(1)
    datos = json.loads(bloque)
    assert {"fragmentos", "reglas", "catalogo", "formulario", "casos", "config"} <= set(datos)


def test_todos_los_campos_del_formulario_existen(tmp_path):
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    codigo = (tmp_path / "sitio" / "js" / "app.js").read_text(encoding="utf-8")
    lista = re.search(r"const CAMPOS = \[(.*?)\];", codigo, re.S).group(1)
    for campo in re.findall(r"'(\w+)'", lista):
        assert f'id="{campo}"' in html, campo


def test_gitignore_no_excluye_codigo_fuente():
    """La regla del sitio generado no debe excluir plantillas/sitio/."""
    from sexenios.catalogos import RAIZ

    reglas = (RAIZ / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert "/sitio/" in reglas
    assert "sitio/" not in reglas, "«sitio/» excluiría también plantillas/sitio/"


def test_las_insignias_se_pasan_a_la_pagina(tmp_path):
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    bloque = re.search(r'<script type="application/json" id="sx-datos">(.*?)</script>',
                       html, re.S).group(1)
    insignias = json.loads(bloque)["config"]["insignias"]
    assert set(insignias) == {"altmetric", "plumx"}
    assert 'src="js/altmetricas.js"' in html
