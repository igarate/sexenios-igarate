/**
 * Panel «Revisión»: comprueba el formulario y el texto compuesto.
 *
 * Cada comprobación lleva el id de una regla de reglas/revision.yaml,
 * donde están su gravedad y su mensaje. Módulo puro (navegador y Node).
 */
(function (raiz, fabrica) {
  'use strict';
  const modulo = fabrica();
  if (typeof module === 'object' && module.exports) {
    module.exports = modulo;
  } else {
    raiz.SxRevision = modulo;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ORDEN = ['error', 'aviso', 'info', 'ok'];

  /** Bases de datos que delatan una mezcla de fuentes en el texto libre. */
  const OTRAS_BASES = [
    ['Web of Science', /\b(web of science|wos|incites|cnci)\b/i],
    ['Scopus', /\b(scopus|scival|citescore)\b/i],
    ['Dimensions', /\b(dimensions|fcr)\b/i],
    ['OpenAlex', /\bopenalex\b/i],
    ['Dialnet', /\bdialnet\b/i],
    ['Google Académico', /\b(google (scholar|académico)|gs)\b/i]
  ];

  const ORIGEN_NORMALIZADA = {
    CNCI: 'Web of Science / InCites',
    FWCI: 'Scopus / SciVal',
    FCR: 'Dimensions',
    RCR: 'Dimensions'
  };

  function formatear(plantilla, valores) {
    return String(plantilla).replace(/\{(\w+)\}/g, function (todo, clave) {
      return valores && valores[clave] != null ? String(valores[clave]) : '';
    });
  }

  /**
   * Evalúa las reglas.
   * @param {Object} d Datos del formulario.
   * @param {{resumen: string, indicios: string}} salida Texto compuesto.
   * @param {Object} ctx reglas, catalogo, formulario (datos/formulario.json),
   *   clasificar, anioActual, limite, historialFuentes
   *   ({idAportacion: fuente}) y retractada.
   * @returns {Array<{id: string, gravedad: string, mensaje: string}>}
   */
  function revisar(d, salida, ctx) {
    const reglas = {};
    (ctx.reglas || []).forEach(function (r) {
      reglas[r.id] = r;
    });
    const hallazgos = [];
    function anotar(id, valores) {
      const regla = reglas[id];
      if (!regla) {
        throw new Error('Regla sin definir en revision.yaml: ' + id);
      }
      hallazgos.push({ id: id, gravedad: regla.gravedad, mensaje: formatear(regla.mensaje, valores) });
    }

    const credit = d.credit || [];
    const textoLibre = [d.avance, d.origen, d.original, d.metodo, d.contexto, d.uso,
      d.otros, d.social, d.datos, d.norm, d.pct].join(' ')
      .replace(/FWCI \(OpenAlex\)/gi, '').replace(/en OpenAlex/gi, '');

    // Clasificación de la aportación.
    const k = ctx.clasificar ? ctx.clasificar(d) : null;
    if (k) {
      const tipo = (ctx.catalogo.tipologias.find(function (t) {
        return t.id === d.tipo;
      }) || {}).nombre || d.tipo;
      anotar('clasificacion', {
        tipo: tipo,
        clase: k.ordinaria ? 'ordinaria' : 'extraordinaria',
        preferencia: (k.preferente ? ', preferente en este campo' : ', no preferente en este campo') +
          (k.ordinaria ? '' : '. Máximo de extraordinarias: ' + k.campo.maximo_extraordinarias)
      });
    } else {
      anotar('sin_clasificar');
    }

    if (ctx.retractada) {
      anotar('retractada');
    }
    if (!d.avance) {
      anotar('falta_avance');
    }

    // Autoría.
    if (d.autoria && d.autoria !== 'unica' && !credit.length) {
      anotar('coautoria_sin_credit');
    } else if (credit.length) {
      anotar('credit_declarado');
    }
    if (d.autoria === 'multi' && !d.autjust) {
      anotar('multiple_sin_justificar');
    }

    // Métricas consultadas a mano: una frase por fuente, cada una con su fecha.
    const manuales = ((ctx.formulario && ctx.formulario.metricas_manuales) || {}).fuentes || [];
    const conDatos = manuales.filter(function (fuente) {
      return fuente.campos.some(function (c) {
        return c.tipo !== 'fecha' && String(d[c.id] || '').trim();
      });
    });
    conDatos.forEach(function (fuente) {
      const campoFecha = fuente.campos.find(function (c) {
        return c.tipo === 'fecha';
      });
      if (!String((campoFecha && d[campoFecha.id]) || d.fecha || '').trim()) {
        anotar('falta_fecha_manual', { fuente: fuente.nombre });
      }
    });
    const unica = ((ctx.formulario && ctx.formulario.fuentes_citacion) || []).find(function (f) {
      return f.id === d.fuente;
    });
    const duplicada = unica && unica.manual && conDatos.some(function (fuente) {
      return fuente.id === unica.manual;
    });
    if (duplicada) {
      anotar('fuente_duplicada', { fuente: d.fuente });
    }
    const nombres = conDatos.map(function (fuente) {
      return fuente.nombre;
    });
    if (d.fuente && d.fuente !== 'ninguna' && !duplicada) {
      nombres.unshift(d.fuente);
    }
    if (nombres.length > 1) {
      const ultimo = nombres.pop();
      anotar('varias_fuentes', { fuentes: nombres.join(', ') + ' y ' + ultimo });
    }

    // Fuente de citación.
    if (d.fuente && d.fuente !== 'ninguna') {
      const elegida = OTRAS_BASES.find(function (b) {
        return d.fuente.toLowerCase().indexOf(b[0].toLowerCase().split(' ')[0]) >= 0;
      });
      const otras = OTRAS_BASES.filter(function (b) {
        return b[1].test(textoLibre) && (!elegida || b[0] !== elegida[0]);
      }).map(function (b) {
        return b[0];
      });
      if (otras.length) {
        anotar('mezcla_fuentes', { otras: otras.join(', '), fuente: d.fuente });
      } else if (!conDatos.length) {
        anotar('una_fuente');
      }
      const sigla = (String(d.norm || '').match(/\b(CNCI|FWCI|FCR|RCR)\b/) || [])[1];
      if (sigla) {
        const esperada = sigla === 'FWCI' && /openalex/i.test(d.norm) ? 'OpenAlex' : ORIGEN_NORMALIZADA[sigla];
        if (esperada !== d.fuente) {
          anotar('normalizada_otra_fuente', { indicador: sigla, esperada: esperada, fuente: d.fuente });
        }
      }
      const id = String(d.pid || d.titulo || '').trim().toLowerCase();
      if (id && ctx.historialFuentes) {
        const distintas = Object.keys(ctx.historialFuentes).filter(function (clave) {
          return clave !== id && ctx.historialFuentes[clave] !== d.fuente;
        }).map(function (clave) {
          return ctx.historialFuentes[clave];
        });
        const unicas = distintas.filter(function (v, i) {
          return distintas.indexOf(v) === i;
        });
        if (unicas.length) {
          anotar('fuente_distinta_otras_aportaciones', { otras: unicas.join(', ') });
        }
      }
      if (!d.fecha) {
        anotar('falta_fecha');
      }
      if (d.citas && !d.sinauto) {
        anotar('confirmar_autocitas');
      }
      if (d.citas && !d.norm && !d.pct && !d.contexto) {
        anotar('cita_sin_contexto');
      }
      if (/openalex/i.test(d.fuente) && d.citas) {
        anotar('openalex_conservador');
      }
      if (/google/i.test(d.fuente)) {
        anotar('google_sin_depurar');
      }
    } else if (!d.fuente && !conDatos.length) {
      anotar('sin_fuente');
    }

    // Malas prácticas de bibliometría evaluativa.
    const conMedio = textoLibre + ' ' + (d.medio || '');
    if (/(?<!\p{L})(índice|indice)\s+h(?!\p{L})|\bh[- ]?index\b/iu.test(conMedio)) {
      anotar('indice_h');
    }
    if (/\b(q[1-4]|cuartil|jif|factor de impacto|sjr|citescore)\b/i.test(conMedio) &&
        !(d.pct || d.norm || d.contexto)) {
      anotar('metrica_revista_sola');
    }
    if (/\b(colegas|compañer[oa]s|del departamento|más citad[oa] de)\b/i.test(textoLibre)) {
      anotar('comparaciones');
    }
    if (/attention score|altmetric score|puntuaci[oó]n (de atenci[oó]n|altmetric)|plum ?print/i.test(conMedio + ' ' + (d.social || ''))) {
      anotar('puntuacion_atencion');
    }
    if (d.uso && !/\bpa[ií]s|pa[ií]ses|ciudad|instituci|universidad/i.test(d.uso)) {
      anotar('uso_sin_contexto');
    }
    if (!d.social) {
      anotar('sin_impacto_social');
    }

    // Ciencia abierta.
    if (!d.apertura && !d.repo) {
      anotar('falta_deposito');
    } else if (d.apertura === 'embargo' || d.apertura === 'metadatos') {
      anotar('deposito_sin_apertura');
    } else if (d.apertura) {
      anotar('apertura_declarada');
    }
    if (!d.pid) {
      anotar('falta_pid');
    }

    // Antigüedad de la aportación.
    const anio = parseInt(d.anio, 10);
    const edad = (ctx.anioActual || new Date().getFullYear()) - anio;
    const normalizadaManual = conDatos.some(function (fuente) {
      return fuente.campos.some(function (c) {
        return /^(normalizada|percentil_)/.test(c.tipo) && String(d[c.id] || '').trim();
      });
    });
    if (anio && edad <= 2 && (d.norm || d.pct || normalizadaManual)) {
      anotar('reciente_normalizada', { anio: anio });
    } else if (anio && edad <= 2 && !d.citas && !d.uso && !conDatos.length) {
      anotar('reciente_sin_uso', { anio: anio });
    }

    // Texto final.
    const limite = ctx.limite || 4000;
    if (salida.resumen.length > limite || salida.indicios.length > limite) {
      anotar('supera_limite', { limite: limite.toLocaleString('es-ES') });
    }
    if (/\[Completar/.test(salida.resumen + salida.indicios)) {
      anotar('quedan_completar');
    }

    return hallazgos.sort(function (a, b) {
      return ORDEN.indexOf(a.gravedad) - ORDEN.indexOf(b.gravedad);
    });
  }

  return { revisar: revisar, ORDEN: ORDEN };
}));
