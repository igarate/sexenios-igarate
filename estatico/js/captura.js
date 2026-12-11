/**
 * Captura en vivo de los datos de una aportación a partir de su DOI.
 *
 * Las funciones de consulta (consultar, consultarAutocitas,
 * consultarCitantes) hablan con las API públicas desde el navegador.
 * El resto son funciones puras que convierten las respuestas en la
 * «ficha» que se muestra y en propuestas para el formulario; se prueban
 * en Node con respuestas reales guardadas en tests/fixtures.
 */
(function (raiz, fabrica) {
  'use strict';
  const modulo = fabrica();
  if (typeof module === 'object' && module.exports) {
    module.exports = modulo;
  } else {
    raiz.SxCaptura = modulo;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = {
    openalex: 'https://api.openalex.org',
    crossref: 'https://api.crossref.org',
    opencitations: 'https://api.opencitations.net/index/v2'
  };

  const VERSIONES = {
    publishedVersion: 'versión publicada',
    acceptedVersion: 'versión aceptada',
    submittedVersion: 'preprint'
  };

  const ESTADOS_OA = {
    gold: 'oro', green: 'verde', hybrid: 'híbrido', bronze: 'bronce',
    diamond: 'diamante', closed: 'cerrado'
  };

  // ------------------------------------------------------------------
  // Utilidades
  // ------------------------------------------------------------------

  function formatear(plantilla, valores) {
    return String(plantilla).replace(/\{(\w+)\}/g, function (todo, clave) {
      return valores && valores[clave] != null ? String(valores[clave]) : '';
    });
  }

  function unir(elementos) {
    const lista = (elementos || []).filter(Boolean);
    if (lista.length < 2) {
      return lista[0] || '';
    }
    const ultimo = lista[lista.length - 1];
    const conjuncion = /^h?[iíIÍ](?![aeiouáéíóú])/i.test(ultimo) ? ' e ' : ' y ';
    return lista.slice(0, -1).join(', ') + conjuncion + ultimo;
  }

  function normalizarDoi(doi) {
    return String(doi || '').trim()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
      .replace(/^doi:\s*/i, '')
      .toLowerCase();
  }

  function esDoiValido(doi) {
    return /^10\.\d{4,9}\/\S+$/.test(doi);
  }

  function normalizarOrcid(orcid) {
    const m = String(orcid || '').match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i);
    return m ? m[0].toUpperCase() : '';
  }

  function idCorto(url) {
    return String(url || '').split('/').pop();
  }

  function decimal(valor, cifras) {
    return Number(valor).toFixed(cifras == null ? 2 : cifras).replace('.', ',');
  }

  /** Cuartil de un percentil de 0 a 100: Q1 agrupa los valores más altos. */
  function cuartil(percentil) {
    if (percentil == null || isNaN(percentil)) {
      return '';
    }
    if (percentil >= 75) {
      return 'Q1';
    }
    if (percentil >= 50) {
      return 'Q2';
    }
    if (percentil >= 25) {
      return 'Q3';
    }
    return 'Q4';
  }

  function nombrePais(codigo) {
    try {
      return new Intl.DisplayNames(['es'], { type: 'region' }).of(codigo) || codigo;
    } catch (e) {
      return codigo;
    }
  }

  function textoAbstract(indice) {
    if (!indice) {
      return '';
    }
    const palabras = [];
    Object.keys(indice).forEach(function (palabra) {
      indice[palabra].forEach(function (pos) {
        palabras[pos] = palabra;
      });
    });
    return palabras.filter(function (p) {
      return p !== undefined;
    }).join(' ');
  }

  function licenciaLegible(licencia) {
    if (!licencia) {
      return '';
    }
    if (/^cc-/i.test(licencia)) {
      return 'CC ' + licencia.slice(3).toUpperCase();
    }
    if (licencia === 'public-domain') {
      return 'dominio público';
    }
    if (licencia === 'other-oa') {
      return 'otra licencia abierta';
    }
    return licencia;
  }

  function handleDe(texto) {
    const t = String(texto || '');
    const m = t.match(/hdl\.handle\.net\/(\d+(?:\.\d+)*\/[^\s?#]+)/i) ||
      t.match(/\/handle\/(\d+(?:\.\d+)*\/\d+)/i) ||
      t.match(/^pmh:oai:[^:]+:(\d+(?:\.\d+)*\/\d+)$/i);
    return m ? m[1] : '';
  }

  function mas(lista, n) {
    const cuenta = new Map();
    lista.forEach(function (x) {
      if (x) {
        cuenta.set(x, (cuenta.get(x) || 0) + 1);
      }
    });
    return Array.from(cuenta.entries()).sort(function (a, b) {
      return b[1] - a[1];
    }).slice(0, n);
  }

  // ------------------------------------------------------------------
  // De las respuestas de las API a la ficha
  // ------------------------------------------------------------------

  /** Autores en orden de firma, con afiliación, países y roles CRediT. */
  function autores(oa, cr, mapaCredit) {
    const lista = [];
    if (oa && oa.authorships && oa.authorships.length) {
      oa.authorships.forEach(function (a) {
        const instituciones = (a.institutions || []).map(function (i) {
          return i.display_name;
        }).filter(Boolean);
        const paises = (a.countries && a.countries.length) ? a.countries :
          (a.institutions || []).map(function (i) {
            return i.country_code;
          }).filter(Boolean);
        const roles = (a.contributor_roles || []).map(function (r) {
          return (mapaCredit || {})[idCorto(r.id)];
        }).filter(Boolean);
        lista.push({
          nombre: (a.author && a.author.display_name) || a.raw_author_name || '—',
          orcid: normalizarOrcid(a.author && a.author.orcid),
          oaid: idCorto(a.author && a.author.id),
          instituciones: instituciones,
          paises: paises.filter(function (p, i) {
            return paises.indexOf(p) === i;
          }),
          correspondencia: !!a.is_corresponding,
          roles: roles
        });
      });
    } else if (cr && cr.author) {
      cr.author.forEach(function (a) {
        lista.push({
          nombre: [a.given, a.family].filter(Boolean).join(' ') || a.name || '—',
          orcid: normalizarOrcid(a.ORCID),
          oaid: '',
          instituciones: (a.affiliation || []).map(function (x) {
            return x.name;
          }),
          paises: [],
          correspondencia: false,
          roles: []
        });
      });
    }
    return lista;
  }

  function indiceDe(listaAutores, orcid) {
    const buscado = normalizarOrcid(orcid);
    if (!buscado) {
      return -1;
    }
    return listaAutores.findIndex(function (a) {
      return a.orcid === buscado;
    });
  }

  /** Copias en repositorios, sin duplicados, marcando la institucional. */
  function copiasRepositorio(oa, repo) {
    const patron = repo && repo.patron_nombre ? new RegExp(repo.patron_nombre, 'i') : null;
    const prefijo = repo && repo.prefijo_handle ? String(repo.prefijo_handle) + '/' : null;
    const copias = [];
    ((oa && oa.locations) || []).forEach(function (l) {
      const fuente = l.source || {};
      const url = l.landing_page_url || l.pdf_url || '';
      const handle = handleDe(url) || handleDe(l.pdf_url) || handleDe(l.id);
      if (fuente.type !== 'repository' && !handle) {
        return;
      }
      const nombre = fuente.display_name || 'Repositorio';
      const institucional = !!((prefijo && handle.indexOf(prefijo) === 0) ||
        (patron && patron.test(nombre)));
      const clave = handle || url.replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase();
      const previa = copias.find(function (c) {
        return c.clave === clave;
      });
      if (previa) {
        previa.abierta = previa.abierta || !!l.is_oa;
        previa.institucional = previa.institucional || institucional;
        previa.licencia = previa.licencia || licenciaLegible(l.license);
        if (institucional && repo && repo.nombre) {
          previa.repositorio = repo.nombre;
        }
        return;
      }
      copias.push({
        clave: clave,
        repositorio: institucional && repo && repo.nombre ? repo.nombre : nombre.replace(/\s+/g, ' ').trim(),
        url: handle ? 'https://hdl.handle.net/' + handle : url,
        handle: handle,
        version: l.version || '',
        abierta: !!l.is_oa,
        licencia: licenciaLegible(l.license),
        institucional: institucional
      });
    });
    copias.forEach(function (c) {
      c.preseleccionada = c.institucional || c.abierta;
    });
    return copias.sort(function (a, b) {
      return Number(b.institucional) - Number(a.institucional);
    });
  }

  /** Grado de apertura propuesto a partir de OpenAlex y de las copias elegidas. */
  function estadoAbierto(oa, copiasElegidas) {
    const acceso = (oa && oa.open_access) || {};
    const estado = acceso.oa_status || '';
    const principal = (oa && oa.primary_location) || {};
    const mejor = (oa && oa.best_oa_location) || {};
    const enRevista = ['diamond', 'gold', 'hybrid', 'bronze'].indexOf(estado) >= 0;
    let apertura = '';
    if (estado === 'diamond') {
      apertura = 'diamante';
    } else if (enRevista) {
      apertura = 'final';
    } else {
      const abiertas = (copiasElegidas || []).filter(function (c) {
        return c.abierta;
      });
      const versiones = abiertas.map(function (c) {
        return c.version;
      });
      if (versiones.indexOf('publishedVersion') >= 0) {
        apertura = 'final';
      } else if (versiones.indexOf('acceptedVersion') >= 0) {
        apertura = 'aam';
      } else if (abiertas.length) {
        apertura = 'preprint';
      } else if ((copiasElegidas || []).length) {
        apertura = 'metadatos';
      }
    }
    const licencia = licenciaLegible(enRevista ? (principal.license || mejor.license) : mejor.license);
    return { estado: estado, estadoTexto: ESTADOS_OA[estado] || estado, apertura: apertura, licencia: licencia };
  }

  /** Resumen de quién cita a partir de una muestra de trabajos citantes. */
  function analizarCitantes(resultados, total, disciplinas) {
    const trabajos = resultados || [];
    const traducir = disciplinas || {};
    return {
      analizadas: trabajos.length,
      total: total == null ? trabajos.length : total,
      paises: mas(trabajos.flatMap(function (w) {
        const p = (w.authorships || []).flatMap(function (a) {
          return a.countries || [];
        });
        return p.filter(function (x, i) {
          return p.indexOf(x) === i;
        });
      }), 6),
      disciplinas: mas(trabajos.map(function (w) {
        const campo = w.primary_topic && w.primary_topic.field && w.primary_topic.field.display_name;
        return campo ? traducir[campo] || campo : '';
      }), 5),
      revistas: mas(trabajos.map(function (w) {
        return w.primary_location && w.primary_location.source && w.primary_location.source.display_name;
      }), 5)
    };
  }

  /**
   * Construye la ficha de la aportación.
   * @param {Object} r Respuestas: cr (Crossref), oa (OpenAlex), oc (recuento
   *   de OpenCitations), autocitas (número o null), orcid, citantes.
   * @param {Object} ctx formulario (datos/formulario.json) y repo (config).
   */
  function ficha(r, ctx) {
    const cr = r.cr || {};
    const oa = r.oa || {};
    const formulario = ctx.formulario || {};
    const listaAutores = autores(r.oa, r.cr, formulario.credit_desde_openalex);
    const yo = indiceDe(listaAutores, r.orcid);
    const fuente = (oa.primary_location && oa.primary_location.source) || {};
    const issn = (cr.ISSN || []).concat(fuente.issn || [], fuente.issn_l ? [fuente.issn_l] : [])
      .filter(function (x, i, a) {
        return x && a.indexOf(x) === i;
      });
    const tipoCr = cr.type || oa.type || '';
    const financiadores = (cr.funder || []).map(function (f) {
      return f.name;
    }).concat((oa.funders || []).map(function (f) {
      return f.display_name;
    })).filter(function (x, i, a) {
      return x && a.indexOf(x) === i;
    });
    const ods = (oa.sustainable_development_goals || []).filter(function (g) {
      return (g.score == null ? 1 : g.score) >= 0.4;
    }).map(function (g) {
      const n = parseInt(idCorto(g.id), 10);
      const nombres = formulario.ods || [];
      return n && nombres[n - 1] ? 'ODS ' + n + ' (' + nombres[n - 1] + ')' : g.display_name;
    });
    const retractada = !!oa.is_retracted || (cr['update-to'] || []).some(function (u) {
      return /retraction/i.test(u.type || '');
    });
    const percentilBruto = oa.citation_normalized_percentile && oa.citation_normalized_percentile.value;
    const percentil = percentilBruto == null ? null : Math.min(99, Math.floor(percentilBruto * 100));
    const citas = oa.cited_by_count == null ? null : oa.cited_by_count;
    const anio = (cr.issued && cr.issued['date-parts'] && cr.issued['date-parts'][0][0]) ||
      (cr.published && cr.published['date-parts'] && cr.published['date-parts'][0][0]) ||
      oa.publication_year || '';
    const copias = copiasRepositorio(r.oa, ctx.repo);
    return {
      doi: r.doi || normalizarDoi(oa.doi || cr.DOI),
      bibliografia: {
        titulo: (cr.title && cr.title[0]) || oa.title || oa.display_name || '',
        medio: (cr['container-title'] && cr['container-title'][0]) || fuente.display_name || cr.publisher || '',
        anio: anio,
        tipo: (formulario.tipos_desde_crossref || {})[tipoCr] || '',
        tipoOriginal: tipoCr,
        lengua: (formulario.lenguas_openalex || {})[oa.language] || oa.language || '',
        financiadores: financiadores,
        ods: ods,
        retractada: retractada,
        abstract: textoAbstract(oa.abstract_inverted_index)
      },
      autoria: {
        autores: listaAutores,
        yo: yo,
        paises: listaAutores.flatMap(function (a) {
          return a.paises;
        }).filter(function (x, i, a) {
          return a.indexOf(x) === i;
        })
      },
      indicadores: {
        disponible: !!r.oa,
        citas: citas,
        autocitas: r.autocitas == null ? null : r.autocitas,
        sinAutocitas: citas != null && r.autocitas != null ? citas - r.autocitas : null,
        fwci: oa.fwci == null ? null : oa.fwci,
        percentil: percentil,
        cuartil: cuartil(percentil),
        top10: !!(oa.citation_normalized_percentile && oa.citation_normalized_percentile.is_in_top_10_percent),
        porAnio: (oa.counts_by_year || []).slice().sort(function (a, b) {
          return a.year - b.year;
        }).slice(-8),
        openCitations: r.oc == null ? null : r.oc
      },
      abierto: Object.assign(estadoAbierto(r.oa, copias.filter(function (c) {
        return c.preseleccionada;
      })), { copias: copias }),
      revista: { nombre: fuente.display_name || '', issn: issn, doaj: !!fuente.is_in_doaj },
      quienCita: r.citantes || null
    };
  }

  // ------------------------------------------------------------------
  // De la ficha al formulario
  // ------------------------------------------------------------------

  /**
   * Valores que un bloque de la ficha propone para el formulario.
   * @param {Object} f Ficha.
   * @param {string} bloque bib | aut | ind | cita | oa | revista | todo.
   * @param {Object} op yo (índice elegido), copias (índices elegidos), fecha.
   * @param {Object} ctx F (fragmentos.importacion y cuartiles), repo.
   * @returns {Object} Campo del formulario → valor.
   */
  function propuesta(f, bloque, op, ctx) {
    const P = ctx.F.importacion;
    const C = ctx.F.cuartiles || {};
    const opciones = op || {};
    const valores = {};
    const todos = bloque === 'todo';

    if (bloque === 'bib' || todos) {
      const b = f.bibliografia;
      valores.titulo = b.medio || b.anio ?
        formatear(P.titulo_referencia, { titulo: b.titulo, medio: b.medio, anio: b.anio })
          .replace(/, $/, '').replace(/\. , /, '. ') :
        b.titulo;
      valores.pid = f.doi;
      valores.anio = String(b.anio || '');
      valores.lengua = b.lengua;
      if (b.tipo) {
        valores.tipo = b.tipo;
      }
      if (b.financiadores.length) {
        valores.origen = formatear(P.financiacion, { financiadores: b.financiadores.join('; ') });
      }
      if (b.ods.length) {
        valores.prioridad = formatear(P.ods, { ods: unir(b.ods) });
      }
    }

    if (bloque === 'aut' || todos) {
      const lista = f.autoria.autores;
      const yo = opciones.yo == null ? f.autoria.yo : opciones.yo;
      if (lista.length) {
        valores.autoria = lista.length === 1 ? 'unica' : 'co';
      }
      if (yo >= 0 && lista.length > 1) {
        valores.posicion = formatear(P.posicion, { orden: yo + 1, total: lista.length }) +
          (lista[yo].correspondencia ? P.correspondencia : '');
      }
      if (yo >= 0 && lista[yo].roles.length) {
        valores.credit = lista[yo].roles.slice();
      }
      if (f.autoria.paises.length > 1) {
        valores.autjust = formatear(P.colaboracion, { paises: unir(f.autoria.paises.map(nombrePais)) });
      }
    }

    if ((bloque === 'ind' || todos) && f.indicadores.disponible) {
      const ind = f.indicadores;
      valores.fuente = 'OpenAlex';
      valores.fecha = opciones.fecha || '';
      const n = ind.sinAutocitas != null ? ind.sinAutocitas : ind.citas;
      valores.citas = n == null ? '' : n.toLocaleString('es-ES');
      valores.sinauto = ind.sinAutocitas != null;
      valores.norm = ind.fwci == null ? '' : formatear(P.fwci, { valor: decimal(ind.fwci) });
      valores.pct = ind.percentil == null ? '' :
        formatear(P.percentil, { valor: ind.percentil, cuartil: C[ind.cuartil] || ind.cuartil });
    }

    if ((bloque === 'cita' || todos) && f.quienCita && f.quienCita.paises.length) {
      const q = f.quienCita;
      const nombres = q.paises.slice(0, 4).map(function (p) {
        return nombrePais(p[0]);
      });
      const paises = q.paises.length > 4 ?
        formatear(P.quien_cita_paises_muchos, { total: q.paises.length, paises: unir(nombres) }) :
        unir(nombres);
      const disciplinas = q.disciplinas.length > 1 ?
        formatear(P.quien_cita_disciplinas, {
          disciplinas: unir(q.disciplinas.slice(0, 3).map(function (d) {
            return d[0];
          }))
        }) : '';
      valores.contexto = formatear(P.quien_cita, { paises: paises, disciplinas: disciplinas }) +
        ' ' + P.completar_quien_cita;
    }

    if (bloque === 'oa' || todos) {
      const elegidas = opciones.copias ?
        opciones.copias.map(function (i) {
          return f.abierto.copias[i];
        }).filter(Boolean) :
        f.abierto.copias.filter(function (c) {
          return c.preseleccionada;
        });
      const estado = estadoAbierto({ open_access: { oa_status: f.abierto.estado } }, elegidas);
      if (estado.apertura) {
        valores.apertura = estado.apertura;
      }
      if (f.abierto.licencia) {
        valores.licencia = f.abierto.licencia;
      }
      if (elegidas.length) {
        valores.repo = unir(elegidas.map(function (c) {
          const detalle = [VERSIONES[c.version] || '', c.handle ? 'Handle ' + c.handle : c.url]
            .filter(Boolean).join(', ');
          return formatear(P.repositorio, { repositorio: c.repositorio, detalle: detalle });
        }));
      }
    }

    if ((bloque === 'revista' || todos) && f.revista.doaj) {
      valores.medio = P.doaj;
    }
    return valores;
  }

  // ------------------------------------------------------------------
  // Consultas a las API (solo en el navegador)
  // ------------------------------------------------------------------

  function pedirJSON(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) {
        const error = new Error('HTTP ' + r.status);
        error.status = r.status;
        throw error;
      }
      return r.json();
    });
  }

  /** Consulta Crossref, OpenAlex y OpenCitations a la vez. */
  function consultar(doi, opciones) {
    const correo = opciones && opciones.correoCrossref ?
      '?mailto=' + encodeURIComponent(opciones.correoCrossref) : '';
    return Promise.allSettled([
      pedirJSON(API.crossref + '/works/' + encodeURIComponent(doi) + correo),
      pedirJSON(API.openalex + '/works/doi:' + encodeURI(doi)),
      pedirJSON(API.opencitations + '/citation-count/doi:' + encodeURI(doi))
    ]).then(function (r) {
      const oc = r[2].status === 'fulfilled' && Array.isArray(r[2].value) && r[2].value[0] ?
        Number(r[2].value[0].count) : null;
      return {
        doi: doi,
        cr: r[0].status === 'fulfilled' ? r[0].value.message : null,
        oa: r[1].status === 'fulfilled' ? r[1].value : null,
        oc: oc,
        sinConexion: r.slice(0, 2).every(function (x) {
          return x.status === 'rejected' && !x.reason.status;
        })
      };
    });
  }

  /** Número de trabajos de una autora o autor que citan la aportación. */
  function consultarAutocitas(trabajo, autor) {
    return pedirJSON(API.openalex + '/works?filter=cites:' + idCorto(trabajo) +
      ',authorships.author.id:' + idCorto(autor) + '&per_page=1&select=id')
      .then(function (j) {
        return j.meta ? j.meta.count : null;
      });
  }

  /** Muestra de hasta 100 trabajos citantes, analizada. */
  function consultarCitantes(trabajo, disciplinas) {
    return pedirJSON(API.openalex + '/works?filter=cites:' + idCorto(trabajo) +
      '&per_page=100&select=authorships,primary_location,primary_topic')
      .then(function (j) {
        return analizarCitantes(j.results, j.meta ? j.meta.count : null, disciplinas);
      });
  }

  return {
    API: API,
    normalizarDoi: normalizarDoi,
    esDoiValido: esDoiValido,
    normalizarOrcid: normalizarOrcid,
    cuartil: cuartil,
    nombrePais: nombrePais,
    autores: autores,
    copiasRepositorio: copiasRepositorio,
    estadoAbierto: estadoAbierto,
    analizarCitantes: analizarCitantes,
    ficha: ficha,
    propuesta: propuesta,
    consultar: consultar,
    consultarAutocitas: consultarAutocitas,
    consultarCitantes: consultarCitantes,
    VERSIONES: VERSIONES
  };
}));
