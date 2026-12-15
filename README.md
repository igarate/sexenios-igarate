# Bibliometría narrativa para sexenios · prototipo

> **Prototipo en pruebas.** No es un servicio de la Biblioteca Universitaria de la ULPGC ni una fuente oficial. Los textos que genera son borradores: la persona solicitante debe verificarlos y contrastarlos siempre con la convocatoria y la Resolución de criterios de la CNEAI vigentes.

Herramienta web para redactar el **«Breve resumen»** y los **«Indicios de calidad e impacto»** de las aportaciones a los sexenios de investigación, con la ficha de cada aportación consultada al momento a partir de su DOI.

Está inspirada en [*Bibliometría narrativa para sexenios de investigación*](https://github.com/adelvaz/bibliometria-narrativa), de Ángel M. Delgado-Vázquez (CC BY 4.0). De esa obra proceden, adaptados, el catálogo de campos CNEAI y los casos de ejemplo con datos simulados. El código de este repositorio es nuevo.

## Cómo funciona

```
config.yaml · datos/ · plantillas/ · reglas/      (lo que se edita)
        │
        ▼
GitHub Actions: pytest ──► sexenios.construir (Jinja2) ──► sitio/ ──► GitHub Pages
                                                            │
Navegador de la persona usuaria ◄───────────────────────────┘
  · consulta Crossref, OpenAlex y OpenCitations por DOI (ficha en vivo)
  · compone el texto con composicion.js y lo revisa con revision.js
  · guarda el borrador solo en su navegador (localStorage)
```

- **Python** valida los catálogos, ejecuta las pruebas y genera un sitio estático.
- **JavaScript mínimo** compone el texto en el navegador mientras se escribe.
- **Ningún dato de personas investigadoras se guarda en el repositorio.** La ficha se consulta al momento y desaparece al cerrar la página.

## Estructura

| Carpeta o archivo | Contenido | ¿Se edita? |
|---|---|---|
| `config.yaml` | Título, aviso, límite de caracteres, repositorio institucional, insignias, licencias del pie | Sí |
| `datos/campos_cneai.json` | Campos y subcampos CNEAI, tipologías preferentes y extraordinarias | Con cada convocatoria |
| `datos/formulario.json` | Opciones de los desplegables, roles CRediT, ODS, traducciones | Rara vez |
| `datos/casos_ejemplo.json` | Cuatro ejemplos con datos simulados | Opcional |
| `plantillas/fragmentos.yaml` | **Todas las frases fijas** con las que se compone el texto | Sí |
| `reglas/revision.yaml` | Gravedad y mensaje de cada regla del panel «Revisión» | Sí |
| `plantillas/sitio/` | Plantillas Jinja2 de la página | Para cambiar el diseño |
| `estatico/css`, `estatico/js` | Estilos (identidad ULPGC) y lógica del navegador | Para cambiar el comportamiento |
| `src/sexenios/` | Carga, validación y generación del sitio | Rara vez |
| `tests/` | Pruebas con pytest, respuestas reales de las API y salidas esperadas | Al cambiar el código |

## Trabajar en local (Antigravity)

Requisitos: Python 3.11 o superior y Node.js 20 o superior (Node solo se usa en las pruebas).

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate    · macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
pip install -e .                         # instala el paquete en modo edición

pytest                                   # pruebas
python -m sexenios.construir             # genera sitio/
python -m http.server 8000 -d sitio      # vista previa en http://localhost:8000
```

## Publicar en GitHub

1. Cree en GitHub un repositorio **público** llamado `sexenios-igarate` y suba este contenido a la rama `main`.
2. En el repositorio, vaya a **Settings › Pages** y, en *Build and deployment › Source*, elija **GitHub Actions**.
3. Cada `push` a `main` ejecuta las pruebas y, si pasan, publica el sitio en `https://<su-usuario>.github.io/sexenios-igarate/`.

La página lleva `noindex` para que no aparezca en buscadores mientras sea un prototipo (`indexable` en `config.yaml`).

## Tareas habituales

**Cambiar la redacción del texto generado.** Edite `plantillas/fragmentos.yaml`. Después ejecute `python tests/regenerar_esperados.py`, revise el cambio con `git diff tests/esperados/casos.json` y confírmelo junto con el fragmento.

**Variar la redacción entre aportaciones.** En `plantillas/fragmentos.yaml`, un fragmento puede ser un texto o una lista de variantes. El campo «Aportación n.º» del formulario (de 1 a 5) elige la variante: la n.º 1 usa la primera, la n.º 2 la segunda y así sucesivamente; si una lista es más corta, se vuelve a empezar. Para añadir una variante, basta con añadir una línea a la lista. La validación comprueba que todas las variantes de un fragmento usan las mismas llaves `{…}`, que `citas_singular` y `citas_plural` están emparejadas y que los rótulos de los bloques y los cuartiles siguen siendo textos fijos. Las variantes también se aplican a los textos que proponen la importación por DOI y las altmétricas.

**Añadir o cambiar una regla de revisión.** El mensaje y la gravedad van en `reglas/revision.yaml`. La condición va en `estatico/js/revision.js`, con el mismo `id`. Una prueba comprueba que ambos archivos coinciden.

**Actualizar a una nueva convocatoria.** Revise `datos/campos_cneai.json` y `convocatoria.anio` en `config.yaml`.

## Paso a un servidor institucional

El sitio generado es autocontenido y usa rutas relativas. Para servirlo desde la ULPGC:

1. Cambie en `config.yaml` lo que proceda (aviso, `indexable`, enlaces de las licencias).
2. En `.github/workflows/publicar.yml`, sustituya solo el trabajo `desplegar` por una copia de `sitio/` al servidor (SFTP o rsync, con las credenciales en *Secrets*). El trabajo `construir` no cambia.

## Atención en línea (Altmetric y PlumX)

La ficha incluye la tarjeta «Atención en línea», que funciona en dos niveles:

1. **Texto pegado (sin claves).** La persona usuaria abre la página pública de Altmetric o de PlumX de su DOI, copia el desglose de menciones y lo pega. `estatico/js/altmetricas.js` lo interpreta y propone el texto. Los documentos de políticas públicas, la prensa, las patentes, Wikipedia y las redes van al bloque 3 (impacto social). Las personas lectoras de Mendeley, las descargas y las visualizaciones van al bloque 2 (uso). Las citas de otras bases (Dimensions, Scopus…) se descartan para no mezclar fuentes, y la revisión avisa si se usa la puntuación compuesta (Altmetric Attention Score o PlumX Print).
2. **Insignias incrustadas.** El donut de Altmetric y el widget de PlumX se cargan desde los servidores de cada proveedor. Se activan o desactivan en `config.yaml` (`insignias.altmetric` e `insignias.plumx`).

Si el navegador no carga una insignia (por ejemplo, porque un bloqueador de rastreadores o la protección de privacidad bloquea `embed.altmetric.com` o `cdn.plu.mx`), la tarjeta lo explica y los enlaces siguen funcionando.

Las categorías y sus traducciones están en `datos/formulario.json` (`altmetricas`) y los textos, en `plantillas/fragmentos.yaml` (`importacion.altmetricas_*`).

**Condiciones de uso de las insignias.** Altmetric declara sus insignias gratuitas para repositorios académicos y para investigadoras e investigadores individuales, y pide contactar en otros usos. Elsevier ofrece el widget de PlumX gratis, previa solicitud y aprobación, a revistas de acceso abierto no comerciales y a repositorios. Antes de difundir el prototipo más allá de las pruebas internas, conviene confirmar el uso con ambos proveedores. Si no lo autorizan, ponga `false` en `config.yaml`: el texto pegado sigue funcionando.

## Métricas consultadas a mano (desde la versión 0.2.0)

El formulario tiene un apartado, «Impacto científico: métricas consultadas a mano», para las cifras que no pueden importarse porque proceden de bases de suscripción o sin API abierta:

| Fuente | Campos |
|---|---|
| Web of Science / InCites | Citas sin autocitas, percentil de citación (*Percentile in Subject Area*), CNCI, JNCI y fecha de consulta |
| Scopus | Citas sin autocitas, FWCI, percentil de citación y fecha de consulta |
| Dialnet Métricas | Citas y fecha de consulta |

Cada fuente se redacta en **su propia frase y con su fecha**, sin sumar ni comparar cifras de fuentes distintas. Si una fuente no tiene fecha propia, se usa la fecha de consulta general. Las frases usan las mismas variantes que el resto del texto según el n.º de aportación; además, cuando se encadenan varias fuentes en una misma aportación, cada frase toma la variante siguiente para que «Según…» no se repita.

**El percentil no se lee igual en las dos bases.** En InCites un valor menor indica más impacto (1 equivale al 1 % más citado de su categoría, año y tipo documental), y el texto lo redacta así: «se sitúa en el grupo del 4,8 % de trabajos más citados…». En Scopus un valor mayor indica más impacto (99 equivale al 1 % más citado): «se sitúa en el percentil 93…».

La revisión avisa si falta la fecha de una fuente, si la misma base figura como fuente única y en este apartado, y recuerda que las cifras de fuentes distintas no se suman.

Los campos se definen en `datos/formulario.json` (`metricas_manuales`) y las redacciones, en `plantillas/fragmentos.yaml` (`indicios.manuales`, junto con `citacion`, `citas_*`, `percentil` y `normalizada`).

## Caché del navegador

Cada CSS y JS se enlaza con una huella de su contenido (`js/app.js?v=…`), calculada al generar el sitio. Cuando cambia un archivo, cambia su dirección y el navegador descarga la versión nueva en lugar de usar la copia guardada.

## Limitaciones conocidas

- Las citas e indicadores de **Web of Science/InCites, Scopus y Dialnet** y los indicadores de las revistas (JIF, SJR) no pueden importarse: la ficha ofrece enlaces y las cifras se escriben a mano, con su fecha de consulta.
- OpenAlex limita el uso gratuito sin clave por dirección IP. Cada persona consulta desde su navegador, de modo que el uso normal queda muy por debajo. **No ponga claves de API en este repositorio**: el sitio es público y quedarían a la vista.
- La minúscula inicial tras prefijos («Prioridad temática: …») respeta siglas y palabras con mayúsculas internas, pero no puede reconocer todos los nombres propios.
- Las disciplinas de quienes citan son los campos de OpenAlex, traducidos al español.
- Las API de Altmetric y PlumX requieren clave y no se usan: los datos de atención en línea se pegan desde sus páginas públicas. Si estas cambian la redacción de sus etiquetas, ajuste los patrones de `datos/formulario.json`.

## Fundamentos

- Hicks, D., Wouters, P., Waltman, L., de Rijcke, S. y Rafols, I. (2015). The Leiden Manifesto for research metrics. *Nature*, 520, 429–431. https://doi.org/10.1038/520429a
- Torres-Salinas, D. (2023). Entre métricas y narraciones: definición y aplicaciones de la «Bibliometría Narrativa». https://doi.org/10.5281/zenodo.8399905
- Torres-Salinas, D., Orduña-Malea, E., Delgado-Vázquez, Á. y Arroyo-Machado, W. (2024). *Fundamentos de Bibliometría Narrativa*. https://doi.org/10.5281/zenodo.10512837

## Licencia

- **Código** (`src/`, `estatico/`, `plantillas/sitio/`, `tests/`, configuración y flujos de trabajo): licencia MIT. Véase [`LICENSE`](LICENSE).
- **Textos y datos** (`plantillas/fragmentos.yaml`, `reglas/revision.yaml`, `datos/` y documentación): licencia CC BY 4.0. Véase [`LICENSE-CC-BY-4.0.md`](LICENSE-CC-BY-4.0.md), que incluye la atribución del material adaptado de la obra de Delgado-Vázquez.

El pie de la página enlaza con ambas licencias.
