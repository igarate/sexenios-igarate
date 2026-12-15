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
    assert re.search(r'src="js/altmetricas\.js\?v=', html)


def test_los_recursos_llevan_huella_de_version(tmp_path):
    """Cada CSS y JS lleva ?v=<huella> para que el navegador no use una copia antigua."""
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    recursos = re.findall(r'(?:src|href)="((?:css|js)/[^"]+)"', html)
    assert recursos and all(re.search(r"\?v=[0-9a-f]{10}$", r) for r in recursos), recursos


def test_la_huella_cambia_con_el_contenido(tmp_path):
    from sexenios.construir import huella

    archivo = tmp_path / "a.js"
    archivo.write_text("uno", encoding="utf-8")
    antes = huella(archivo)
    archivo.write_text("dos", encoding="utf-8")
    assert huella(archivo) != antes


def test_el_pie_muestra_el_aviso_de_datos_y_las_licencias(tmp_path):
    html = construir(tmp_path / "sitio").read_text(encoding="utf-8")
    pie = re.search(r'<footer class="pie">(.*?)</footer>', html, re.S).group(1)
    assert "Los datos se consultan al momento en Crossref, OpenAlex y OpenCitations." in pie
    assert "El borrador se guarda solo en este navegador." in pie
    assert "MIT" in pie and "CC BY 4.0" in pie
    for retirado in ("Inspirado en", "Generado el"):
        assert retirado not in pie


def test_los_archivos_de_licencia_existen():
    from sexenios.catalogos import RAIZ

    assert "MIT License" in (RAIZ / "LICENSE").read_text(encoding="utf-8")
    cc = (RAIZ / "LICENSE-CC-BY-4.0.md").read_text(encoding="utf-8")
    assert "creativecommons.org/licenses/by/4.0" in cc
    assert "Delgado-Vázquez" in cc, "Falta la atribución del material adaptado"
