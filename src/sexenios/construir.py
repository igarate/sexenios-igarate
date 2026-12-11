"""Genera el sitio estático en ``sitio/``.

Uso::

    python -m sexenios.construir            # genera sitio/
    python -m sexenios.construir --salida X # genera en otra carpeta

El resultado es autocontenido y usa rutas relativas: puede publicarse en
GitHub Pages o copiarse tal cual a cualquier servidor web.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined

from sexenios.catalogos import RAIZ, Proyecto, cargar


def datos_para_la_pagina(proyecto: Proyecto) -> dict:
    """Selecciona lo que el navegador necesita, sin datos internos."""
    config = proyecto.config
    return {
        "fragmentos": proyecto.fragmentos,
        "reglas": proyecto.reglas,
        "catalogo": proyecto.catalogo,
        "formulario": proyecto.formulario,
        "casos": proyecto.casos,
        "config": {
            "limite_caracteres": config["convocatoria"]["limite_caracteres"],
            "correo_crossref": config["fuentes"].get("correo_crossref", ""),
            "repositorio_institucional": config["repositorio_institucional"],
            "insignias": config.get("insignias", {}),
        },
    }


def json_para_script(datos: dict) -> str:
    """JSON seguro dentro de <script>: impide cerrar la etiqueta."""
    return (json.dumps(datos, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/"))


def huella(ruta: Path) -> str:
    """Primeros 10 caracteres del SHA-256 del archivo."""
    return hashlib.sha256(ruta.read_bytes()).hexdigest()[:10]


def versionador(estatico: Path):
    """Devuelve una función que añade ?v=<huella> a cada recurso estático.

    Cuando cambia el contenido de un CSS o JS cambia su dirección, y el
    navegador descarga la versión nueva en lugar de usar la de su caché.
    """
    def recurso(ruta: str) -> str:
        return f"{ruta}?v={huella(estatico / ruta)}"

    return recurso


def construir(salida: Path, raiz: Path = RAIZ) -> Path:
    """Genera el sitio en ``salida`` y devuelve la ruta de index.html."""
    proyecto = cargar(raiz)
    entorno = Environment(
        loader=FileSystemLoader(raiz / "plantillas" / "sitio"),
        autoescape=True,
        undefined=StrictUndefined,
        trim_blocks=True,
        lstrip_blocks=True,
    )
    datos = datos_para_la_pagina(proyecto)
    html = entorno.get_template("index.html.j2").render(
        config=proyecto.config,
        catalogo=proyecto.catalogo,
        formulario=proyecto.formulario,
        datos=datos,
        datos_json=json_para_script(datos),
        generado=datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
        recurso=versionador(raiz / "estatico"),
    )
    if salida.exists():
        shutil.rmtree(salida)
    shutil.copytree(raiz / "estatico", salida)
    indice = salida / "index.html"
    indice.write_text(html, encoding="utf-8")
    (salida / ".nojekyll").write_text("", encoding="utf-8")
    return indice


def main() -> None:
    """Punto de entrada de la línea de órdenes."""
    analizador = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    analizador.add_argument("--salida", type=Path, default=RAIZ / "sitio",
                            help="carpeta de destino (por defecto, sitio/)")
    argumentos = analizador.parse_args()
    indice = construir(argumentos.salida)
    print(f"Sitio generado en {indice.parent}")


if __name__ == "__main__":
    main()
