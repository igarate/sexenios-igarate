"""Carga y validación de la configuración, los catálogos y los fragmentos.

Toda la información editable del proyecto vive en archivos de datos
(``config.yaml``, ``datos/``, ``plantillas/fragmentos.yaml`` y
``reglas/revision.yaml``). Este módulo los lee y comprueba que son
coherentes antes de generar el sitio, para que un error de edición se
detecte en las pruebas y no en la página publicada.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

RAIZ = Path(__file__).resolve().parents[2]
GRAVEDADES = {"error", "aviso", "info", "ok"}
TIPOS_MANUALES = {"citas", "percentil_menor", "percentil_mayor", "normalizada", "fecha"}
CAMPOS_FORMULARIO = {
    "titulo", "pid", "anio", "lengua", "campo", "tipo", "avance", "origen",
    "autoria", "posicion", "autjust", "ia", "original", "metodo", "prioridad",
    "lenguaj", "fuente", "fecha", "citas", "norm", "pct", "contexto", "uso",
    "medio", "otros", "social", "apertura", "licencia", "repo", "datos",
    "credit", "sinauto", "aportacion",
}


class ErrorDeCatalogo(ValueError):
    """Un archivo de datos tiene un error de contenido o de estructura."""


@dataclass(frozen=True)
class Proyecto:
    """Todo lo que necesita la generación del sitio."""

    config: dict[str, Any]
    catalogo: dict[str, Any]
    formulario: dict[str, Any]
    casos: list[dict[str, Any]]
    fragmentos: dict[str, Any]
    reglas: list[dict[str, Any]]


def leer_yaml(ruta: Path) -> Any:
    """Lee un archivo YAML en UTF-8."""
    with ruta.open(encoding="utf-8") as archivo:
        return yaml.safe_load(archivo)


def leer_json(ruta: Path) -> Any:
    """Lee un archivo JSON en UTF-8."""
    with ruta.open(encoding="utf-8") as archivo:
        return json.load(archivo)


def _exigir(condicion: bool, mensaje: str) -> None:
    if not condicion:
        raise ErrorDeCatalogo(mensaje)


def validar_catalogo(catalogo: dict[str, Any]) -> None:
    """Comprueba campos CNEAI y tipologías."""
    tipos = [t["id"] for t in catalogo["tipologias"]]
    _exigir(len(tipos) == len(set(tipos)), "Hay tipologías repetidas.")
    conocidos = set(tipos)
    _exigir(set(catalogo["tipos_ordinarios"]) <= conocidos,
            "tipos_ordinarios contiene tipologías desconocidas.")
    ids = [c["id"] for c in catalogo["campos"]]
    _exigir(len(ids) == len(set(ids)), "Hay campos CNEAI repetidos.")
    for campo in catalogo["campos"]:
        for clave in ("tipos_preferentes", "tipos_extraordinarios_admitidos",
                      "tipos_ordinarios_adicionales"):
            desconocidos = set(campo[clave]) - conocidos
            _exigir(not desconocidos,
                    f"Campo {campo['id']}: {clave} con tipologías "
                    f"desconocidas: {sorted(desconocidos)}")
        _exigir(bool(campo["nombre"].strip()),
                f"Campo {campo['id']} sin nombre.")


def validar_formulario(formulario: dict[str, Any]) -> None:
    """Comprueba las opciones de los desplegables."""
    credit = set(formulario["credit"])
    _exigir(len(credit) == 14, "La taxonomía CRediT debe tener 14 roles.")
    mapa = set(formulario["credit_desde_openalex"].values())
    _exigir(mapa <= credit,
            "credit_desde_openalex traduce a roles que no están en credit.")
    for fuente in formulario["fuentes_citacion"]:
        _exigir({"id", "corto", "normalizada"} <= set(fuente),
                f"Fuente incompleta: {fuente}")
    _exigir(len(formulario["ods"]) == 17, "Deben figurar los 17 ODS.")
    validar_altmetricas(formulario["altmetricas"])
    validar_metricas_manuales(formulario)


def campos_manuales(formulario: dict[str, Any]) -> list[str]:
    """Devuelve los ids de los campos de métricas consultadas a mano."""
    fuentes = formulario.get("metricas_manuales", {}).get("fuentes", [])
    return [campo["id"] for fuente in fuentes for campo in fuente["campos"]]


def validar_metricas_manuales(formulario: dict[str, Any]) -> None:
    """Comprueba las fuentes de métricas consultadas a mano.

    Cada fuente necesita nombre, nombre corto para la frase y exactamente
    un campo de fecha. Los ids de los campos no pueden repetirse ni
    coincidir con los del formulario general, y las fuentes únicas que
    remiten a una fuente manual («manual») deben existir.
    """
    fuentes = formulario["metricas_manuales"]["fuentes"]
    ids_fuentes = [f["id"] for f in fuentes]
    _exigir(len(ids_fuentes) == len(set(ids_fuentes)),
            "Hay fuentes de métricas manuales repetidas.")
    ids_campos = campos_manuales(formulario)
    _exigir(len(ids_campos) == len(set(ids_campos)),
            "Hay campos de métricas manuales repetidos.")
    _exigir(not set(ids_campos) & CAMPOS_FORMULARIO,
            "Un campo de métricas manuales repite un id del formulario.")
    for campo_id in ids_campos:
        _exigir(bool(re.fullmatch(r"[a-z]+(_[a-z]+)*", campo_id)),
                f"Métrica manual {campo_id}: use un id en snake_case.")
    for fuente in fuentes:
        _exigir(bool(fuente.get("nombre") and fuente.get("corto")),
                f"Fuente manual {fuente['id']}: falta nombre o corto.")
        tipos = [c["tipo"] for c in fuente["campos"]]
        desconocidos = set(tipos) - TIPOS_MANUALES
        _exigir(not desconocidos,
                f"Fuente manual {fuente['id']}: tipos desconocidos {sorted(desconocidos)}.")
        _exigir(tipos.count("fecha") == 1,
                f"Fuente manual {fuente['id']}: debe tener un solo campo de fecha.")
        for campo in fuente["campos"]:
            _exigir(bool(campo.get("etiqueta", "").strip()),
                    f"Métrica manual {campo['id']}: falta la etiqueta.")
            _exigir(campo["tipo"] != "normalizada" or bool(campo.get("indicador")),
                    f"Métrica manual {campo['id']}: falta el indicador.")
    enlazadas = {f["manual"] for f in formulario["fuentes_citacion"] if "manual" in f}
    _exigir(enlazadas <= set(ids_fuentes),
            "fuentes_citacion remite a fuentes manuales que no existen.")


def validar_altmetricas(altmetricas: dict[str, Any]) -> None:
    """Comprueba las categorías de atención en línea y sus patrones."""
    claves = [c["clave"] for c in altmetricas["categorias"]]
    _exigir(len(claves) == len(set(claves)),
            "Hay categorías de altmétricas repetidas.")
    patrones = [p for c in altmetricas["categorias"] for p in c["patrones"]]
    patrones += [p for lista in altmetricas["ignorar"].values()
                 if isinstance(lista, list) for p in lista]
    for categoria in altmetricas["categorias"]:
        _exigir(categoria["bloque"] in {"social", "uso"},
                f"Altmétrica {categoria['clave']}: bloque no válido.")
        _exigir(bool(categoria["singular"] and categoria["plural"]),
                f"Altmétrica {categoria['clave']}: falta singular o plural.")
    for patron in patrones:
        try:
            re.compile(patron)
        except re.error as error:
            raise ErrorDeCatalogo(f"Patrón no válido «{patron}»: {error}") from error


def validar_casos(casos: list[dict[str, Any]],
                  catalogo: dict[str, Any],
                  formulario: dict[str, Any] | None = None) -> None:
    """Comprueba que los ejemplos usan campos y valores existentes."""
    manuales = campos_manuales(formulario or {})
    campos = {c["id"] for c in catalogo["campos"]}
    tipos = {t["id"] for t in catalogo["tipologias"]}
    for caso in casos:
        datos = caso["datos"]
        sobrantes = set(datos) - CAMPOS_FORMULARIO - set(manuales)
        _exigir(not sobrantes,
                f"Caso {caso['id']}: campos desconocidos {sorted(sobrantes)}")
        _exigir(datos.get("campo") in campos,
                f"Caso {caso['id']}: campo CNEAI desconocido.")
        _exigir(datos.get("tipo") in tipos,
                f"Caso {caso['id']}: tipología desconocida.")
        _exigir(bool(re.search(r"ejemplo", datos.get("pid", ""))),
                f"Caso {caso['id']}: use un identificador ficticio.")


LLAVE = re.compile(r"\{(\w+)\}")


def _hojas(nodo: Any, ruta: str = ""):
    """Recorre los fragmentos y devuelve (ruta, valor) de cada hoja."""
    if isinstance(nodo, dict):
        for clave, valor in nodo.items():
            yield from _hojas(valor, f"{ruta}.{clave}" if ruta else clave)
    else:
        yield ruta, nodo


def validar_fragmentos(fragmentos: dict[str, Any],
                       formulario: dict[str, Any]) -> None:
    """Comprueba la estructura de los fragmentos y de sus variantes.

    Un fragmento es un texto o una lista de variantes. Todas las variantes
    de un fragmento deben usar las mismas llaves, para que cualquiera de
    ellas reciba los mismos datos.
    """
    for seccion in ("resumen", "indicios", "importacion", "cuartiles"):
        _exigir(seccion in fragmentos, f"Falta la sección {seccion}.")
    for ruta, valor in _hojas(fragmentos):
        if isinstance(valor, list):
            _exigir(bool(valor) and all(isinstance(v, str) and v.strip() for v in valor),
                    f"Fragmento {ruta}: la lista de variantes está vacía o tiene huecos.")
            llaves = {frozenset(LLAVE.findall(v)) for v in valor}
            _exigir(len(llaves) == 1,
                    f"Fragmento {ruta}: las variantes no usan las mismas llaves {{…}}.")
        else:
            _exigir(isinstance(valor, str),
                    f"Fragmento {ruta}: debe ser un texto o una lista de textos.")
    for fija in ("indicios.rotulos", "cuartiles"):
        seccion, _, sub = fija.partition(".")
        bloque = fragmentos[seccion][sub] if sub else fragmentos[seccion]
        _exigir(all(isinstance(v, str) for v in bloque.values()),
                f"{fija} no admite variantes: deben ser textos fijos.")
    aperturas = {a["id"] for a in formulario["apertura"]}
    _exigir(set(fragmentos["indicios"]["apertura"]) == aperturas,
            "Los fragmentos de apertura no coinciden con datos/formulario.json.")
    _exigir(set(fragmentos["cuartiles"]) == {"Q1", "Q2", "Q3", "Q4"},
            "Deben definirse los cuatro cuartiles.")
    singular = fragmentos["indicios"]["citas_singular"]
    plural = fragmentos["indicios"]["citas_plural"]
    _exigir(isinstance(singular, list) == isinstance(plural, list) and
            (not isinstance(singular, list) or len(singular) == len(plural)),
            "citas_singular y citas_plural deben tener el mismo número de variantes.")
    for clave in ("metodo", "prioridad", "uso", "medio"):
        variantes = fragmentos["indicios"][clave]
        for variante in variantes if isinstance(variantes, list) else [variantes]:
            _exigir("{texto}" in variante,
                    f"El fragmento «{clave}» debe contener {{texto}} en todas sus variantes.")
    manuales = fragmentos["indicios"].get("manuales")
    _exigir(isinstance(manuales, dict),
            "Falta el bloque de fragmentos indicios.manuales.")
    for clave in ("percentil_menor", "percentil_mayor", "normalizada_y", "indicadores"):
        _exigir(clave in manuales, f"Falta el fragmento indicios.manuales.{clave}.")
    for clave in ("percentil_menor", "percentil_mayor"):
        _exigir("{valor}" in str(manuales[clave]),
                f"El fragmento indicios.manuales.{clave} debe contener {{valor}}.")
    indicadores = {
        campo["indicador"]
        for fuente in formulario.get("metricas_manuales", {}).get("fuentes", [])
        for campo in fuente["campos"] if campo["tipo"] == "normalizada"
    }
    faltan = indicadores - set(manuales["indicadores"])
    _exigir(not faltan,
            f"Faltan en indicios.manuales.indicadores: {sorted(faltan)}.")
    for clave in ("altmetricas_social", "altmetricas_uso", "completar_altmetricas"):
        _exigir(clave in fragmentos["importacion"],
                f"Falta el fragmento importacion.{clave}.")


def validar_reglas(reglas: list[dict[str, Any]]) -> None:
    """Comprueba ids únicos, gravedades válidas y mensajes no vacíos."""
    ids = [r["id"] for r in reglas]
    _exigir(len(ids) == len(set(ids)), "Hay reglas con id repetido.")
    for regla in reglas:
        _exigir(regla["gravedad"] in GRAVEDADES,
                f"Regla {regla['id']}: gravedad no válida.")
        _exigir(bool(regla["mensaje"].strip()),
                f"Regla {regla['id']}: mensaje vacío.")


def cargar(raiz: Path = RAIZ) -> Proyecto:
    """Lee y valida todos los archivos de datos del proyecto."""
    config = leer_yaml(raiz / "config.yaml")
    catalogo = leer_json(raiz / "datos" / "campos_cneai.json")
    formulario = leer_json(raiz / "datos" / "formulario.json")
    casos = leer_json(raiz / "datos" / "casos_ejemplo.json")["casos"]
    fragmentos = leer_yaml(raiz / "plantillas" / "fragmentos.yaml")
    reglas = leer_yaml(raiz / "reglas" / "revision.yaml")["reglas"]
    validar_catalogo(catalogo)
    validar_formulario(formulario)
    validar_casos(casos, catalogo, formulario)
    validar_fragmentos(fragmentos, formulario)
    validar_reglas(reglas)
    return Proyecto(config, catalogo, formulario, casos, fragmentos, reglas)
