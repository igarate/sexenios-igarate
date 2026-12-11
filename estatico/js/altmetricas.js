/**
 * Atención en línea (altmétricas) a partir del texto copiado de las
 * páginas públicas de Altmetric.com y PlumX.
 *
 * Las versiones gratuitas de ambos servicios no permiten consultar sus
 * API desde un sitio público sin exponer una clave. Por eso la persona
 * usuaria abre la página oficial, copia el desglose y lo pega: este
 * módulo lo interpreta y propone el texto. Módulo puro (navegador y Node).
 */
(function (raiz, fabrica) {
  'use strict';
  const modulo = fabrica();
  if (typeof module === 'object' && module.exports) {
    module.exports = modulo;
  } else {
    raiz.SxAltmetricas = modulo;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENLACES = {
    altmetric: 'https://www.altmetric.com/details/doi/',
    plumx: 'https://plu.mx/plum/a/?doi='
  };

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

  function compilar(patrones) {
    return (patrones || []).map(function (p) {
      return new RegExp(p, 'i');
    });
  }

  function coincide(expresiones, etiqueta) {
    return expresiones.some(function (re) {
      return re.test(etiqueta);
    });
  }

  /** Enlaces a las páginas públicas de un DOI. */
  function enlaces(doi) {
    const d = encodeURIComponent(doi).replace(/%2F/gi, '/');
    return { altmetric: ENLACES.altmetric + d, plumx: ENLACES.plumx + d };
  }

  /** Altmetric, PlumX o '' según el texto pegado. */
  function detectarFuente(texto) {
    if (/plumx|plum print|\bcaptures\b|\bsocial media\b|\busage\b/i.test(texto)) {
      return 'PlumX';
    }
    if (/altmetric|mentioned by|attention score/i.test(texto)) {
      return 'Altmetric';
    }
    return '';
  }

  /**
   * Separa una línea en etiqueta y número. Admite «12 news outlets»
   * (Altmetric) y «Policy Citations: 12» (PlumX).
   */
  function partirLinea(linea) {
    const t = linea.replace(/\s+/g, ' ').trim();
    let m = t.match(/^([\d][\d.,\s]*)\s+([^\d].*)$/);
    if (m) {
      return { n: m[1], etiqueta: m[2] };
    }
    m = t.match(/^([^\d].*?)\s*[:\-–]?\s*([\d][\d.,\s]*)$/);
    if (m) {
      return { n: m[2], etiqueta: m[1] };
    }
    return null;
  }

  /**
   * Interpreta el desglose pegado.
   * @param {string} texto Texto copiado de Altmetric o PlumX.
   * @param {Object} catalogo formulario.altmetricas.
   * @returns {{fuente: string, elementos: Array, ignorados: Array, puntuacion: boolean}}
   */
  function analizar(texto, catalogo) {
    const categorias = catalogo.categorias.map(function (c) {
      return Object.assign({}, c, { expresiones: compilar(c.patrones) });
    });
    const puntuacion = compilar(catalogo.ignorar.puntuacion);
    const citas = compilar(catalogo.ignorar.citas);
    const suma = {};
    const ignorados = [];
    let hayPuntuacion = false;
    String(texto || '').split(/\r?\n/).forEach(function (linea) {
      const parte = partirLinea(linea);
      if (!parte) {
        return;
      }
      const etiqueta = parte.etiqueta.replace(/[:\s]+$/, '').trim();
      const n = parseInt(parte.n.replace(/[.,\s]/g, ''), 10);
      if (!n || isNaN(n)) {
        return;
      }
      if (coincide(puntuacion, etiqueta)) {
        hayPuntuacion = true;
        ignorados.push(etiqueta);
        return;
      }
      const categoria = categorias.find(function (c) {
        return coincide(c.expresiones, etiqueta);
      });
      if (categoria) {
        suma[categoria.clave] = (suma[categoria.clave] || 0) + n;
      } else if (coincide(citas, etiqueta)) {
        ignorados.push(etiqueta);
      }
    });
    const elementos = categorias.filter(function (c) {
      return suma[c.clave];
    }).map(function (c) {
      return { clave: c.clave, bloque: c.bloque, n: suma[c.clave], singular: c.singular, plural: c.plural };
    });
    return {
      fuente: detectarFuente(texto),
      elementos: elementos,
      ignorados: ignorados,
      puntuacion: hayPuntuacion
    };
  }

  function describir(elemento) {
    return elemento.n.toLocaleString('es-ES') + ' ' + (elemento.n === 1 ? elemento.singular : elemento.plural);
  }

  /**
   * Texto propuesto para los campos «social» (bloque 3) y «uso» (bloque 2).
   * @param {Object} analisis Resultado de analizar().
   * @param {Object} op fuente (si la detección falló) y fecha de consulta.
   * @param {Object} F Fragmentos (plantillas/fragmentos.yaml).
   */
  function propuesta(analisis, op, F) {
    const opciones = op || {};
    const fuente = analisis.fuente || opciones.fuente || 'Altmetric';
    const consulta = opciones.fecha ? formatear(F.indicios.consulta, { fecha: opciones.fecha }) : '';
    const P = F.importacion;
    const valores = {};
    const social = analisis.elementos.filter(function (e) {
      return e.bloque === 'social';
    }).map(describir);
    const uso = analisis.elementos.filter(function (e) {
      return e.bloque === 'uso';
    }).map(describir);
    if (social.length) {
      valores.social = formatear(P.altmetricas_social, {
        fuente: fuente, consulta: consulta, elementos: unir(social)
      }) + ' ' + P.completar_altmetricas;
    }
    if (uso.length) {
      valores.uso = formatear(P.altmetricas_uso, {
        fuente: fuente, consulta: consulta, elementos: unir(uso)
      });
    }
    return valores;
  }

  return {
    enlaces: enlaces,
    detectarFuente: detectarFuente,
    analizar: analizar,
    propuesta: propuesta
  };
}));
