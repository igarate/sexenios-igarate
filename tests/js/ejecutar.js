/**
 * Puente para las pruebas de Python: ejecuta funciones de los módulos JS.
 *
 * Lee de la entrada estándar {"llamadas": [{"modulo", "funcion", "args"}]}
 * y escribe en la salida estándar la lista de resultados en JSON.
 */
'use strict';

const path = require('path');

const raiz = path.resolve(__dirname, '..', '..', 'estatico', 'js');
let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', function (trozo) {
  entrada += trozo;
});
process.stdin.on('end', function () {
  const peticion = JSON.parse(entrada);
  const resultados = peticion.llamadas.map(function (llamada) {
    const modulo = require(path.join(raiz, llamada.modulo));
    const funcion = modulo[llamada.funcion];
    if (typeof funcion !== 'function') {
      throw new Error('No existe ' + llamada.modulo + '.' + llamada.funcion);
    }
    return funcion.apply(null, llamada.args || []);
  });
  process.stdout.write(JSON.stringify(resultados));
});
