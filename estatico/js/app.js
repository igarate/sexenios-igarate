/**
 * Interfaz del generador: une el formulario, la captura en vivo,
 * la composición y la revisión. Toda la lógica de texto está en
 * composicion.js y revision.js; aquí solo se maneja la página.
 */
(function () {
  'use strict';

  const DATOS = JSON.parse(document.getElementById('sx-datos').textContent);
  const F = DATOS.fragmentos;
  const FORM = DATOS.formulario;
  const CAT = DATOS.catalogo;
  const CFG = DATOS.config;
  const CLAVE_BORRADOR = 'sx-borrador-v1';
  const CLAVE_FUENTES = 'sx-fuentes-v1';
  const CLAVE_MODO = 'sx-modo-v1';
  const CLAVE_ORCID = 'sx-orcid-v1';
  const CAMPOS = ['titulo', 'pid', 'anio', 'lengua', 'campo', 'tipo', 'avance', 'origen',
    'autoria', 'posicion', 'autjust', 'ia', 'original', 'metodo', 'prioridad', 'lenguaj',
    'fuente', 'fecha', 'citas', 'norm', 'pct', 'contexto', 'uso', 'medio', 'otros',
    'social', 'apertura', 'licencia', 'repo', 'datos'];

  const $ = function (sel) {
    return document.querySelector(sel);
  };
  const $$ = function (sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  };
  const esc = function (t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const hoy = function () {
    return new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  function leerAlmacen(clave, defecto) {
    try {
      const v = localStorage.getItem(clave);
      return v == null ? defecto : JSON.parse(v);
    } catch (e) {
      return defecto;
    }
  }

  function guardarAlmacen(clave, valor) {
    try {
      localStorage.setItem(clave, JSON.stringify(valor));
    } catch (e) {
      // Navegación privada o almacenamiento lleno: se sigue sin guardar.
    }
  }

  // ------------------------------------------------------------------
  // Formulario
  // ------------------------------------------------------------------

  function leer() {
    const d = {};
    CAMPOS.forEach(function (id) {
      d[id] = $('#' + id).value.trim();
    });
    d.sinauto = $('#sinauto').checked;
    d.rotulos = $('#rotulos').checked;
    d.credit = $$('#credit input:checked').map(function (c) {
      return c.value;
    });
    return d;
  }

  function escribir(d) {
    CAMPOS.forEach(function (id) {
      $('#' + id).value = d[id] || '';
    });
    $('#sinauto').checked = !!d.sinauto;
    if ('rotulos' in d) {
      $('#rotulos').checked = !!d.rotulos;
    }
    $$('#credit input').forEach(function (c) {
      c.checked = (d.credit || []).indexOf(c.value) >= 0;
    });
    actualizar();
  }

  function contador(id, texto) {
    const n = texto.length;
    const limite = CFG.limite_caracteres;
    $('#c-' + id).textContent = n.toLocaleString('es-ES') + ' / ' + limite.toLocaleString('es-ES') + ' caracteres';
    $('#m-' + id).classList.toggle('excede', n > limite);
    $('#m-' + id + ' i').style.width = Math.min(100, (n / limite) * 100) + '%';
  }

  function actualizar() {
    const d = leer();
    const salida = SxComposicion.componer(d, F, FORM);
    $('#o-res').textContent = salida.resumen || 'Escriba el avance que aporta para empezar.';
    $('#o-ind').textContent = salida.indicios || 'Los indicios aparecerán aquí, en el orden de los cuatro bloques.';
    contador('res', salida.resumen);
    contador('ind', salida.indicios);
    const k = SxComposicion.clasificar(d, CAT);
    $('#clasificacion').textContent = k ?
      (k.ordinaria ? 'Ordinaria' : 'Extraordinaria') + ' · ' + (k.preferente ? 'preferente' : 'no preferente') +
      ' en ' + k.campo.nombre : '';
    const hallazgos = SxRevision.revisar(d, salida, {
      reglas: DATOS.reglas,
      catalogo: CAT,
      clasificar: function (x) {
        return SxComposicion.clasificar(x, CAT);
      },
      anioActual: new Date().getFullYear(),
      limite: CFG.limite_caracteres,
      historialFuentes: leerAlmacen(CLAVE_FUENTES, {}),
      retractada: !!(estado.ficha && estado.ficha.bibliografia.retractada)
    });
    const errores = hallazgos.filter(function (h) {
      return h.gravedad === 'error';
    }).length;
    const avisos = hallazgos.filter(function (h) {
      return h.gravedad === 'aviso';
    }).length;
    $('#c-rev').textContent = errores || avisos ?
      errores + ' a corregir · ' + avisos + ' a revisar' : 'Sin observaciones';
    $('#revision').innerHTML = hallazgos.map(function (h) {
      return '<li class="' + h.gravedad + '">' + esc(h.mensaje) + '</li>';
    }).join('');
    guardarAlmacen(CLAVE_BORRADOR, d);
  }

  function vaciar() {
    escribir({ rotulos: true });
    $$('.importado').forEach(function (e) {
      e.classList.remove('importado');
      e.removeAttribute('title');
    });
    estado.ficha = null;
    $('#ficha').hidden = true;
    $('#ficha').innerHTML = '';
    $('#estado-captura').textContent = '';
    try {
      localStorage.removeItem(CLAVE_BORRADOR);
    } catch (e) {
      // Sin almacenamiento disponible.
    }
  }

  // ------------------------------------------------------------------
  // Captura en vivo y ficha
  // ------------------------------------------------------------------

  const estado = { respuestas: null, ficha: null, fecha: '' };

  function contexto() {
    return { formulario: FORM, repo: CFG.repositorio_institucional };
  }

  function rehacerFicha() {
    estado.ficha = SxCaptura.ficha(estado.respuestas, contexto());
    pintarFicha();
    actualizar();
  }

  function consultar(evento) {
    evento.preventDefault();
    const doi = SxCaptura.normalizarDoi($('#doi').value);
    const aviso = $('#estado-captura');
    if (!SxCaptura.esDoiValido(doi)) {
      aviso.textContent = 'Introduzca un DOI válido, por ejemplo 10.1038/520429a.';
      return;
    }
    const orcid = SxCaptura.normalizarOrcid($('#orcid').value);
    guardarAlmacen(CLAVE_ORCID, $('#orcid').value.trim());
    aviso.textContent = 'Consultando Crossref, OpenAlex y OpenCitations…';
    $('#consultar').disabled = true;
    SxCaptura.consultar(doi, { correoCrossref: CFG.correo_crossref }).then(function (r) {
      $('#consultar').disabled = false;
      if (!r.cr && !r.oa) {
        aviso.textContent = r.sinConexion ?
          'No se pudo conectar con Crossref ni con OpenAlex. Compruebe la conexión o rellene el formulario a mano.' :
          'Ni Crossref ni OpenAlex tienen un registro para ese DOI. Compruébelo o rellene el formulario a mano.';
        return;
      }
      estado.fecha = hoy();
      estado.respuestas = Object.assign(r, { orcid: orcid, autocitas: null, citantes: null });
      const fuentes = [r.cr && 'Crossref', r.oa && 'OpenAlex', r.oc != null && 'OpenCitations'].filter(Boolean);
      aviso.textContent = 'Datos obtenidos el ' + estado.fecha + ' de ' + SxComposicion.unir(fuentes) +
        '. Revise cada tarjeta y aplíquela al formulario.';
      estado.ficha = SxCaptura.ficha(estado.respuestas, contexto());
      return buscarAutocitas(estado.ficha.autoria.yo);
    }).catch(function () {
      $('#consultar').disabled = false;
      aviso.textContent = 'Se produjo un error inesperado en la consulta.';
    });
  }

  function buscarAutocitas(indice) {
    const r = estado.respuestas;
    const autor = estado.ficha.autoria.autores[indice];
    r.autocitas = null;
    if (!r.oa || !autor || !autor.oaid || !r.oa.cited_by_count) {
      rehacerFicha();
      return Promise.resolve();
    }
    return SxCaptura.consultarAutocitas(r.oa.id, autor.oaid).then(function (n) {
      r.autocitas = n;
    }).catch(function () {
      r.autocitas = null;
    }).then(rehacerFicha);
  }

  function lista(pares, traducir) {
    return pares.map(function (p) {
      return esc(traducir ? traducir(p[0]) : p[0]) + ' (' + p[1] + ')';
    }).join(', ');
  }

  function pintarFicha() {
    const f = estado.ficha;
    if (!f) {
      return;
    }
    const b = f.bibliografia;
    const a = f.autoria;
    const ind = f.indicadores;
    const ab = f.abierto;
    const max = Math.max.apply(null, [1].concat(ind.porAnio.map(function (x) {
      return x.cited_by_count;
    })));
    const tipo = (CAT.tipologias.find(function (t) {
      return t.id === b.tipo;
    }) || {}).nombre;
    const issn = f.revista.issn[0] || '';
    const tarjetas = [];

    tarjetas.push('<section class="tarjeta"><h3>Datos bibliográficos</h3><dl>' +
      '<dt>Título</dt><dd>' + esc(b.titulo || '—') + '</dd>' +
      '<dt>Medio</dt><dd>' + esc(b.medio || '—') + '</dd>' +
      '<dt>Año</dt><dd>' + esc(b.anio || '—') + '</dd>' +
      '<dt>Tipo</dt><dd>' + esc(tipo || 'Sin equivalencia (' + b.tipoOriginal + ')') + ' <span class="nota">verifíquelo</span></dd>' +
      '<dt>Lengua</dt><dd>' + esc(b.lengua || '—') + '</dd>' +
      '<dt>Financiación</dt><dd>' + esc(b.financiadores.join('; ') || '—') + '</dd>' +
      '<dt>ODS</dt><dd>' + esc(b.ods.join('; ') || '—') + '</dd></dl>' +
      '<button type="button" class="boton secundario" data-aplicar="bib">Aplicar</button></section>');

    tarjetas.push('<section class="tarjeta"><h3>Autoría</h3><p class="nota">' + a.autores.length +
      ' firmante' + (a.autores.length === 1 ? '' : 's') +
      (a.paises.length > 1 ? ' de ' + a.paises.length + ' países' : '') + '. ' +
      (a.yo >= 0 ? 'Se le ha identificado por su ORCID.' : 'Marque su nombre en la lista.') + '</p><ul class="lista">' +
      a.autores.map(function (x, i) {
        return '<li><label><input type="radio" name="yo" value="' + i + '"' + (i === a.yo ? ' checked' : '') + '> ' +
          '<span><strong>' + (i + 1) + '. ' + esc(x.nombre) + '</strong>' + (x.correspondencia ? ' · correspondencia' : '') +
          (x.orcid ? ' · ' + esc(x.orcid) : '') + '<br><span class="nota">' +
          esc(x.instituciones.join('; ') || 'Sin afiliación registrada') +
          (x.roles.length ? ' · CRediT: ' + esc(x.roles.join(', ')) : '') + '</span></span></label></li>';
      }).join('') + '</ul><button type="button" class="boton secundario" data-aplicar="aut">Aplicar</button></section>');

    tarjetas.push('<section class="tarjeta"><h3>Indicadores (OpenAlex)</h3>' + (ind.disponible ?
      '<dl><dt>Citas</dt><dd>' + esc(ind.citas) +
      (ind.sinAutocitas != null ? ' · <strong>' + esc(ind.sinAutocitas) + ' sin sus autocitas</strong>' :
        ' <span class="nota">(identifíquese en Autoría para excluir sus autocitas)</span>') + '</dd>' +
      '<dt>FWCI</dt><dd>' + (ind.fwci == null ? '—' : esc(ind.fwci.toFixed(2).replace('.', ','))) + '</dd>' +
      '<dt>Percentil</dt><dd>' + (ind.percentil == null ? '—' : esc(ind.percentil) + ' · <strong>' + esc(ind.cuartil) + '</strong>') + '</dd>' +
      (ind.openCitations != null ? '<dt>OpenCitations</dt><dd>' + esc(ind.openCitations) + ' citas</dd>' : '') + '</dl>' +
      (ind.porAnio.length ? '<div class="barras" aria-label="Citas por año">' + ind.porAnio.map(function (x) {
        return '<i style="height:' + (x.cited_by_count / max * 100) + '%" title="' + x.year + ': ' + x.cited_by_count + '"></i>';
      }).join('') + '</div><div class="barras-eje">' + ind.porAnio.map(function (x) {
        return '<span>' + String(x.year).slice(2) + '</span>';
      }).join('') + '</div>' : '') +
      '<p class="nota">Scopus y Web of Science: consulte la aportación con los enlaces y escriba la cifra a mano, con su fecha. ' +
      '<a href="https://www.scopus.com/results/results.uri?s=' + encodeURIComponent('DOI(' + f.doi + ')') + '" target="_blank" rel="noopener">Scopus</a> · ' +
      '<a href="https://www.webofscience.com/wos/woscc/basic-search" target="_blank" rel="noopener">Web of Science</a></p>' +
      '<button type="button" class="boton secundario" data-aplicar="ind">Aplicar OpenAlex como fuente única</button>' :
      '<p class="nota">OpenAlex no tiene este DOI.</p>') + '</section>');

    tarjetas.push('<section class="tarjeta"><h3>Acceso abierto y depósito</h3><p class="nota">Estado en OpenAlex: ' +
      esc(ab.estadoTexto || '—') + (ab.licencia ? ' · ' + esc(ab.licencia) : '') + '</p>' +
      (ab.copias.length ? '<ul class="lista">' + ab.copias.map(function (c, i) {
        return '<li><label><input type="checkbox" name="copia" value="' + i + '"' + (c.preseleccionada ? ' checked' : '') + '> ' +
          '<span><strong>' + esc(c.repositorio) + '</strong>' + (c.institucional ? ' · <span class="marca">institucional</span>' : '') +
          '<br><span class="nota">' + esc([SxCaptura.VERSIONES[c.version] || c.version, c.abierta ? 'abierta' : 'sin acceso abierto',
          c.handle ? 'Handle ' + c.handle : ''].filter(Boolean).join(' · ')) + '</span></span></label></li>';
      }).join('') + '</ul>' : '<p class="nota">OpenAlex no registra copias en repositorios. Compruebe el depósito en ' +
        esc(CFG.repositorio_institucional.nombre) + '.</p>') +
      '<button type="button" class="boton secundario" data-aplicar="oa">Aplicar</button></section>');

    tarjetas.push('<section class="tarjeta"><h3>Quién cita</h3>' + (f.quienCita ?
      '<dl><dt>Analizadas</dt><dd>' + f.quienCita.analizadas + ' de ' + f.quienCita.total + ' (OpenAlex)</dd>' +
      '<dt>Países</dt><dd>' + lista(f.quienCita.paises, SxCaptura.nombrePais) + '</dd>' +
      '<dt>Disciplinas</dt><dd>' + lista(f.quienCita.disciplinas) + '</dd>' +
      '<dt>Revistas</dt><dd>' + lista(f.quienCita.revistas) + '</dd></dl>' +
      '<button type="button" class="boton secundario" data-aplicar="cita">Aplicar</button>' :
      '<p class="nota">Países, disciplinas y revistas de los trabajos que la citan.</p>' +
      '<button type="button" class="boton secundario" id="analizar-citas"' + (ind.citas ? '' : ' disabled') + '>Analizar las citas</button>') +
      '</section>');

    tarjetas.push('<section class="tarjeta"><h3>Revista</h3><dl><dt>Revista</dt><dd>' + esc(f.revista.nombre || '—') + '</dd>' +
      '<dt>ISSN</dt><dd>' + esc(f.revista.issn.join(', ') || '—') + '</dd>' +
      (f.revista.doaj ? '<dt>DOAJ</dt><dd>incluida</dd>' : '') + '</dl>' +
      (issn ? '<p class="nota">Indicadores del medio, solo como complemento: ' +
        '<a href="https://miar.ub.edu/issn/' + encodeURIComponent(issn) + '" target="_blank" rel="noopener">MIAR</a> · ' +
        '<a href="https://www.scimagojr.com/journalsearch.php?q=' + encodeURIComponent(issn) + '" target="_blank" rel="noopener">SJR</a> · ' +
        '<a href="https://jcr.clarivate.com/" target="_blank" rel="noopener">JCR</a></p>' : '') +
      (f.revista.doaj ? '<button type="button" class="boton secundario" data-aplicar="revista">Aplicar</button>' : '') +
      '</section>');

    $('#ficha').innerHTML = (b.retractada ?
      '<p class="alerta">Este trabajo figura como retractado: la CNEAI excluye las aportaciones retractadas.</p>' : '') +
      '<div class="rejilla-ficha">' + tarjetas.join('') + '</div>' +
      (b.abstract ? '<details class="tarjeta"><summary>Resumen de la obra (abstract), como punto de partida</summary>' +
        '<p class="nota">Inspírese en él para redactar el avance, pero no lo copie: el «Breve resumen» explica con sus palabras la contribución y su papel en ella.</p>' +
        '<p>' + esc(b.abstract) + '</p></details>' : '') +
      '<div class="acciones"><label class="casilla"><input type="checkbox" id="sustituir"> Sustituir los campos que ya tienen texto</label>' +
      '<button type="button" class="boton" data-aplicar="todo">Aplicar todo</button><span id="aplicados" class="nota"></span></div>';
    $('#ficha').hidden = false;
  }

  function aplicar(bloque) {
    const f = estado.ficha;
    const yo = $('input[name=yo]:checked');
    const copias = $$('input[name=copia]:checked').map(function (c) {
      return Number(c.value);
    });
    const valores = SxCaptura.propuesta(f, bloque, {
      yo: yo ? Number(yo.value) : f.autoria.yo,
      copias: $$('input[name=copia]').length ? copias : null,
      fecha: estado.fecha
    }, { F: F });
    const sustituir = $('#sustituir') && $('#sustituir').checked;
    let cambiados = 0;
    Object.keys(valores).forEach(function (campo) {
      const valor = valores[campo];
      if (campo === 'credit') {
        if (!$$('#credit input:checked').length || sustituir) {
          $$('#credit input').forEach(function (c) {
            c.checked = valor.indexOf(c.value) >= 0;
          });
          cambiados += 1;
        }
        return;
      }
      if (campo === 'sinauto') {
        $('#sinauto').checked = !!valor;
        return;
      }
      const el = $('#' + campo);
      if (!el || valor === '' || valor == null) {
        return;
      }
      if (el.value.trim() && !sustituir && el.value.trim() !== String(valor)) {
        return;
      }
      el.value = valor;
      el.classList.add('importado');
      el.title = 'Importado el ' + estado.fecha + '. Revíselo antes de usarlo.';
      cambiados += 1;
    });
    actualizar();
    $('#aplicados').textContent = cambiados ?
      cambiados + ' campo' + (cambiados === 1 ? '' : 's') + ' rellenado' + (cambiados === 1 ? '' : 's') + ', marcados en el formulario.' :
      'Ningún campo cambiado: ya tenían texto. Marque «Sustituir» si quiere reemplazarlos.';
  }

  function analizarCitas() {
    const boton = $('#analizar-citas');
    boton.disabled = true;
    boton.textContent = 'Analizando…';
    SxCaptura.consultarCitantes(estado.respuestas.oa.id, FORM.disciplinas_openalex).then(function (q) {
      estado.respuestas.citantes = q;
      rehacerFicha();
    }).catch(function () {
      boton.disabled = false;
      boton.textContent = 'Analizar las citas';
      $('#estado-captura').textContent = 'OpenAlex no respondió al analizar las citas. Inténtelo de nuevo en unos minutos.';
    });
  }

  // ------------------------------------------------------------------
  // Modos, ejemplos, copiar y eventos
  // ------------------------------------------------------------------

  function ponerModo(modo) {
    $('#captura').hidden = modo === 'simple';
    $$('[data-modo]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
    });
    guardarAlmacen(CLAVE_MODO, modo);
  }

  function copiar(boton) {
    const destino = $('#' + boton.dataset.copiar);
    const original = boton.textContent;
    const terminar = function (texto) {
      boton.textContent = texto;
      setTimeout(function () {
        boton.textContent = original;
      }, 2200);
    };
    navigator.clipboard.writeText(destino.textContent).then(function () {
      terminar('Copiado');
    }, function () {
      const rango = document.createRange();
      rango.selectNodeContents(destino);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(rango);
      terminar('Seleccionado: pulse Ctrl+C');
    });
    const d = leer();
    const id = String(d.pid || d.titulo || '').trim().toLowerCase();
    if (id && !/ejemplo/.test(id) && d.fuente && d.fuente !== 'ninguna') {
      const historial = leerAlmacen(CLAVE_FUENTES, {});
      historial[id] = d.fuente;
      guardarAlmacen(CLAVE_FUENTES, historial);
    }
  }

  $('#formulario').addEventListener('input', function (e) {
    if (e.target.classList) {
      e.target.classList.remove('importado');
    }
    actualizar();
  });
  $('#formulario').addEventListener('change', actualizar);
  $('#formulario').addEventListener('submit', function (e) {
    e.preventDefault();
  });
  $('#form-captura').addEventListener('submit', consultar);
  $('#fuente').addEventListener('change', function () {
    if ($('#fuente').value === 'OpenAlex') {
      return;
    }
    ['citas', 'norm', 'pct'].forEach(function (id) {
      const el = $('#' + id);
      if (el.classList.contains('importado')) {
        el.value = '';
        el.classList.remove('importado');
      }
    });
    actualizar();
  });
  $('#ficha').addEventListener('click', function (e) {
    const boton = e.target.closest('[data-aplicar]');
    if (boton) {
      aplicar(boton.dataset.aplicar);
    } else if (e.target.closest('#analizar-citas')) {
      analizarCitas();
    }
  });
  $('#ficha').addEventListener('change', function (e) {
    if (e.target.name === 'yo') {
      buscarAutocitas(Number(e.target.value));
    }
  });
  $$('[data-modo]').forEach(function (b) {
    b.addEventListener('click', function () {
      ponerModo(b.dataset.modo);
    });
  });
  $$('[data-ejemplo]').forEach(function (b) {
    b.addEventListener('click', function () {
      const caso = DATOS.casos.find(function (c) {
        return c.id === b.dataset.ejemplo;
      });
      escribir(Object.assign({}, caso.datos, { rotulos: true }));
      $('#formulario').scrollIntoView({ block: 'start' });
    });
  });
  $$('[data-copiar]').forEach(function (b) {
    b.addEventListener('click', function () {
      copiar(b);
    });
  });
  $$('.vaciar').forEach(function (b) {
    b.addEventListener('click', vaciar);
  });

  // Arranque: modo, ORCID y borrador guardados en este navegador.
  ponerModo(leerAlmacen(CLAVE_MODO, 'captura'));
  $('#orcid').value = leerAlmacen(CLAVE_ORCID, '');
  const borrador = leerAlmacen(CLAVE_BORRADOR, null);
  if (borrador) {
    escribir(borrador);
  } else {
    actualizar();
  }
}());
