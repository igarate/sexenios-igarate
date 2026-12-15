/**
 * Composición del «Breve resumen» y de los «Indicios de calidad e impacto».
 *
 * Módulo puro: no toca el DOM. Recibe los datos del formulario y los
 * fragmentos de texto (plantillas/fragmentos.yaml) y devuelve el texto.
 * Funciona en el navegador (window.SxComposicion) y en Node (pruebas).
 */
(function (raiz, fabrica) {
  'use strict';
  const modulo = fabrica();
  if (typeof module === 'object' && module.exports) {
    module.exports = modulo;
  } else {
    raiz.SxComposicion = modulo;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Sustituye {clave} por valores[clave]. */
  function formatear(plantilla, valores) {
    return String(plantilla).replace(/\{(\w+)\}/g, function (todo, clave) {
      return valores && valores[clave] != null ? String(valores[clave]) : '';
    });
  }

  /**
   * Elige una variante de cada fragmento. Un fragmento puede ser un texto
   * o una lista de textos; de una lista se toma la posición «variante»,
   * volviendo al principio cuando se acaba.
   */
  function resolver(fragmentos, variante) {
    const i = Math.max(0, parseInt(variante, 10) || 0);
    if (Array.isArray(fragmentos)) {
      return fragmentos.length ? fragmentos[i % fragmentos.length] : '';
    }
    if (fragmentos && typeof fragmentos === 'object') {
      const copia = {};
      Object.keys(fragmentos).forEach(function (clave) {
        copia[clave] = resolver(fragmentos[clave], i);
      });
      return copia;
    }
    return fragmentos;
  }

  /** Variante de redacción de una aportación: n.º 1 → 0, n.º 2 → 1… */
  function variante(d) {
    const n = parseInt(d && d.aportacion, 10);
    return n > 0 ? n - 1 : 0;
  }

  /** Quita tildes y pasa a minúsculas, para comparar textos. */
  function normalizar(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
  }

  /** Mayúscula inicial y punto final, si faltan. */
  function frase(texto) {
    let t = String(texto || '').trim();
    if (!t) {
      return '';
    }
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return /[.!?…]["»”)\]]*$/.test(t) ? t : t + '.';
  }

  /**
   * Minúscula inicial para encajar un texto tras un prefijo, salvo si la
   * primera palabra es una sigla, contiene mayúsculas internas o cifras
   * (ODS, OpenAlex, H2020...).
   */
  function inicialMinuscula(texto) {
    const t = String(texto || '').trim();
    const primera = t.split(/[\s,;:.()]/)[0];
    if (!primera) {
      return t;
    }
    const protegida = /^[A-ZÁÉÍÓÚÑÜ]{2,}/.test(primera) ||
      /.[A-ZÁÉÍÓÚÑÜ]/.test(primera) ||
      /\d/.test(primera);
    return protegida ? t : t.charAt(0).toLowerCase() + t.slice(1);
  }

  /**
   * Antepone el prefijo de una plantilla («Complementariamente, {texto}»)
   * salvo que el texto ya empiece por él.
   */
  function conPrefijo(plantilla, texto, variantes) {
    const t = String(texto || '').trim();
    if (!t) {
      return '';
    }
    const todas = [].concat(variantes || plantilla);
    const yaLoLleva = todas.some(function (p) {
      const nucleo = normalizar(String(p).split('{texto}')[0]).replace(/[\s,:;]+$/, '');
      return nucleo && normalizar(t).startsWith(nucleo);
    });
    if (yaLoLleva) {
      return frase(t);
    }
    return frase(formatear(plantilla, { texto: inicialMinuscula(t) }));
  }

  /** Une elementos con comas y «y» (o «e» ante /i/). */
  function unir(elementos) {
    const lista = (elementos || []).filter(Boolean);
    if (lista.length < 2) {
      return lista[0] || '';
    }
    const ultimo = lista[lista.length - 1];
    const conjuncion = /^h?[iíIÍ](?![aeiouáéíóú])/i.test(ultimo) ? ' e ' : ' y ';
    return lista.slice(0, -1).join(', ') + conjuncion + ultimo;
  }

  /** Convierte «1.480» o «24» en número; null si no es un recuento. */
  function numero(texto) {
    const limpio = String(texto || '').trim().replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : null;
  }

  function buscarFuente(formulario, id) {
    return (formulario.fuentes_citacion || []).find(function (f) {
      return f.id === id;
    }) || null;
  }

  function componerResumen(d, F) {
    const R = F.resumen;
    const partes = [];
    const cabecera = [d.titulo, d.pid && formatear(R.identificador, { pid: d.pid })]
      .filter(Boolean).join('. ');
    if (cabecera) {
      partes.push(frase(cabecera));
    }
    partes.push(d.avance ? frase(d.avance) : R.completar_avance);
    if (d.origen) {
      partes.push(frase(d.origen));
    }
    const roles = unir(d.credit || []);
    if (d.autoria === 'unica') {
      partes.push(frase(roles ? formatear(R.autoria_unica_roles, { roles: roles }) : R.autoria_unica));
    } else if (d.autoria || roles) {
      if (roles) {
        partes.push(frase(d.posicion ?
          formatear(R.coautoria_posicion, { posicion: inicialMinuscula(d.posicion), roles: roles }) :
          formatear(R.coautoria, { roles: roles })));
      } else {
        partes.push(R.completar_roles);
      }
      if (d.autjust) {
        partes.push(frase(d.autjust));
      } else if (d.autoria === 'multi') {
        partes.push(R.completar_multiple);
      }
    }
    if (d.ia) {
      partes.push(frase(formatear(R.ia, { texto: d.ia })));
    }
    const conContenido = d.avance || d.titulo || roles;
    return conContenido ? partes.join(' ') : '';
  }

  function fraseCitacion(d, F, formulario) {
    const I = F.indicios;
    const consulta = d.fecha ? formatear(I.consulta, { fecha: d.fecha }) : '';
    if (d.fuente === 'ninguna') {
      return frase(formatear(I.sin_citas, { consulta: consulta }));
    }
    if (!d.fuente || !(d.citas || d.norm || d.pct)) {
      return '';
    }
    const fuente = buscarFuente(formulario, d.fuente);
    const piezas = [];
    if (d.citas) {
      const n = numero(d.citas);
      const plantilla = n === 1 ? I.citas_singular : I.citas_plural;
      piezas.push(formatear(plantilla, { n: d.citas }) + (d.sinauto ? I.sin_autocitas : ''));
    }
    if (d.pct) {
      piezas.push(formatear(I.percentil, { texto: inicialMinuscula(d.pct) }));
    }
    if (d.norm) {
      const valor = String(d.norm).trim();
      const texto = /^[\d.,]+$/.test(valor) && fuente && fuente.normalizada ?
        formatear(I.normalizada_numero, { indicador: fuente.normalizada, valor: valor }) :
        valor;
      piezas.push(formatear(I.normalizada, { texto: texto }));
    }
    const nombre = fuente && fuente.corto ? fuente.corto : d.fuente;
    return frase(formatear(I.citacion, { fuente: nombre, consulta: consulta, piezas: unir(piezas) }));
  }

  /** ¿Es un valor numérico («2,31», «93», «1.480»)? */
  function esNumero(valor) {
    return /^[\d.,]+$/.test(String(valor || '').trim());
  }

  /** Fuentes de métricas consultadas a mano que tienen algún dato. */
  function fuentesManuales(d, formulario) {
    const config = (formulario && formulario.metricas_manuales) || {};
    return (config.fuentes || []).filter(function (fuente) {
      return fuente.campos.some(function (c) {
        return c.tipo !== 'fecha' && String(d[c.id] || '').trim();
      });
    });
  }

  /** Fecha de consulta de una fuente manual: la suya o, si falta, la general. */
  function fechaManual(d, fuente) {
    const campo = fuente.campos.find(function (c) {
      return c.tipo === 'fecha';
    });
    return String((campo && d[campo.id]) || d.fecha || '').trim();
  }

  /**
   * Frase de una fuente consultada a mano (Web of Science/InCites,
   * Scopus, Dialnet): citas, percentil e indicadores normalizados de esa
   * sola fuente, con su fecha. Nunca se suman cifras de fuentes distintas.
   */
  function fraseManual(d, I, fuente) {
    const M = I.manuales;
    const fecha = fechaManual(d, fuente);
    const consulta = fecha ? formatear(I.consulta, { fecha: fecha }) : '';
    const piezas = [];
    const normalizadas = [];
    fuente.campos.forEach(function (c) {
      const valor = String(d[c.id] || '').trim();
      if (!valor || c.tipo === 'fecha') {
        return;
      }
      if (c.tipo === 'citas') {
        const plantilla = numero(valor) === 1 ? I.citas_singular : I.citas_plural;
        piezas.push(formatear(plantilla, { n: valor }) + (c.sin_autocitas ? I.sin_autocitas : ''));
      } else if (c.tipo === 'percentil_menor' || c.tipo === 'percentil_mayor') {
        const texto = esNumero(valor) ? formatear(M[c.tipo], { valor: valor }) : inicialMinuscula(valor);
        piezas.push(formatear(I.percentil, { texto: texto }));
      } else if (c.tipo === 'normalizada') {
        normalizadas.push(esNumero(valor) ?
          formatear(I.normalizada_numero, { indicador: M.indicadores[c.indicador], valor: valor }) :
          valor);
      }
    });
    if (normalizadas.length) {
      const texto = normalizadas.reduce(function (primero, segundo) {
        return formatear(M.normalizada_y, { primero: primero, segundo: segundo });
      });
      piezas.push(formatear(I.normalizada, { texto: texto }));
    }
    return frase(formatear(I.citacion, { fuente: fuente.corto, consulta: consulta, piezas: unir(piezas) }));
  }

  /**
   * Frases de las fuentes manuales. La frase n.º k del bloque usa la
   * variante siguiente a la de la frase anterior, para que «Según…» no se
   * repita al encadenar fuentes en la misma aportación.
   */
  function frasesManuales(d, originales, formulario, inicio) {
    return fuentesManuales(d, formulario).map(function (fuente, k) {
      const I = resolver(originales, variante(d) + inicio + k).indicios;
      return fraseManual(d, I, fuente);
    });
  }

  function bloqueAbierta(d, F) {
    const I = F.indicios;
    const repositorio = d.repo ?
      (/^(el|la|los|las) /i.test(d.repo) ? inicialMinuscula(d.repo) : d.repo) : '';
    const licencia = d.licencia ? formatear(I.licencia, { licencia: d.licencia }) : '';
    let texto = '';
    if (d.apertura === 'final' || d.apertura === 'diamante') {
      texto = frase(I.apertura[d.apertura] + licencia);
      if (repositorio) {
        texto += ' ' + frase(formatear(I.ademas_depositada, { repositorio: repositorio }));
      }
    } else if (d.apertura || repositorio || d.licencia) {
      const base = d.apertura ? I.apertura[d.apertura] : I.depositada;
      const enRepo = repositorio ? formatear(I.en_repositorio, { repositorio: repositorio }) : '';
      texto = frase(base + enRepo + licencia);
    }
    return [texto, frase(d.datos)].filter(Boolean).join(' ');
  }

  function componerIndicios(d, F, formulario, originales) {
    const I = F.indicios;
    const O = originales.indicios;
    const progreso = [
      frase(d.original),
      conPrefijo(I.metodo, d.metodo, O.metodo),
      conPrefijo(I.prioridad, d.prioridad, O.prioridad),
      frase(d.lenguaj)
    ].filter(Boolean).join(' ');
    // Con métricas manuales, «sin citas todavía» ya no es cierto: se omite.
    const hayManuales = fuentesManuales(d, formulario).length > 0;
    const citacion = d.fuente === 'ninguna' && hayManuales ? '' : fraseCitacion(d, F, formulario);
    const cientifico = [
      citacion
    ].concat(frasesManuales(d, originales, formulario, citacion ? 1 : 0), [
      frase(d.contexto),
      conPrefijo(I.uso, d.uso, O.uso),
      conPrefijo(I.medio, d.medio, O.medio),
      frase(d.otros)
    ]).filter(Boolean).join(' ');
    const social = frase(d.social);
    const abierta = bloqueAbierta(d, F);
    const rotular = function (clave, cuerpo) {
      if (!cuerpo) {
        return '';
      }
      return (d.rotulos ? I.rotulos[clave] + '\n' : '') + cuerpo;
    };
    return [
      rotular('progreso', progreso),
      rotular('cientifico', cientifico),
      rotular('social', social),
      rotular('abierta', abierta)
    ].filter(Boolean).join('\n\n');
  }

  /**
   * Compone los dos textos.
   * @param {Object} d Datos del formulario.
   * @param {Object} F Fragmentos (plantillas/fragmentos.yaml). La variante
   *   de cada lista la decide d.aportacion (n.º de aportación, de 1 a 5).
   * @param {Object} formulario Catálogo datos/formulario.json.
   * @returns {{resumen: string, indicios: string}}
   */
  function componer(d, F, formulario) {
    const datos = Object.assign({ credit: [] }, d);
    const elegidos = resolver(F, variante(datos));
    return {
      resumen: componerResumen(datos, elegidos),
      indicios: componerIndicios(datos, elegidos, formulario || {}, F)
    };
  }

  /** Ordinaria/extraordinaria y preferente según campo y tipología. */
  function clasificar(d, catalogo) {
    const campo = (catalogo.campos || []).find(function (c) {
      return c.id === d.campo;
    });
    if (!campo || !d.tipo) {
      return null;
    }
    const ordinaria = catalogo.tipos_ordinarios.indexOf(d.tipo) >= 0 ||
      campo.tipos_ordinarios_adicionales.indexOf(d.tipo) >= 0;
    const preferente = campo.cualquier_tipo_preferente ||
      campo.tipos_preferentes.indexOf(d.tipo) >= 0 ||
      (campo.extraordinarias_preferentes &&
        campo.tipos_extraordinarios_admitidos.indexOf(d.tipo) >= 0);
    return { campo: campo, ordinaria: ordinaria, preferente: preferente };
  }

  return {
    componer: componer,
    clasificar: clasificar,
    resolver: resolver,
    variante: variante,
    formatear: formatear,
    frase: frase,
    inicialMinuscula: inicialMinuscula,
    conPrefijo: conPrefijo,
    unir: unir,
    numero: numero,
    fuentesManuales: fuentesManuales,
    fechaManual: fechaManual,
    normalizar: normalizar
  };
}));
