// Las reglas del alta de una unidad sin página (funcionalidades/alta-unidad-modelo.js): qué fotos se aceptan,
// el período del precio inicial y el resumen de lo que salió al crearla.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../funcionalidades/alta-unidad-modelo.js');

// Un archivo como los que da el <input type="file">, con lo que mira el modelo
function archivo(nombre, tipo = 'image/jpeg', tamanio = 1000) {
  return { name: nombre, type: tipo, size: tamanio };
}

test('acepta fotos JPG, PNG y WEBP de hasta 5 MB, y explica las que quedan afuera', () => {
  // Arrange.
  const elegidas = [archivo('a.jpg'), archivo('b.png', 'image/png'), archivo('c.gif', 'image/gif'), archivo('d.webp', 'image/webp', 6 * 1024 * 1024)];
  // Act.
  const { fotos, errores } = M.sumarFotos([], elegidas);
  // Assert.
  assert.deepEqual(fotos.map(foto => foto.name), ['a.jpg', 'b.png']);
  assert.match(errores[0], /"c.gif" no es una foto/);
  assert.match(errores[1], /"d.webp" pesa más de 5 MB/);
});

test('no pasa el máximo de 10 fotos, contando las que ya estaban elegidas', () => {
  // Arrange.
  const actuales = Array.from({ length: 9 }, (_, i) => archivo(`${i}.jpg`));
  // Act.
  const { fotos, errores } = M.sumarFotos(actuales, [archivo('nueva.jpg'), archivo('otra.jpg')]);
  // Assert.
  assert.equal(fotos.length, 10);
  assert.equal(fotos.at(-1).name, 'nueva.jpg');
  assert.match(errores[0], /"otra.jpg" no entra: el máximo es de 10 fotos/);
});

test('el precio inicial va de hoy a un año, y para publicar tiene que cubrir 6 meses', () => {
  // Arrange / Act.
  const periodo = M.periodoDePrecio('2026-12-03');
  // Assert: 365 noches por defecto, 366 como máximo (lo que acepta el back por vez).
  assert.deepEqual(periodo, { desde: '2026-12-03', hasta: '2027-12-02', maximo: '2027-12-03', minimoParaPublicar: '2027-06-03' });
});

test('el resumen del alta: todo bien sin avisos, o un aviso por cada cosa que faltó', () => {
  // Arrange.
  const bien = { fotos: { errores: [] }, precio: { cargado: true }, publicacion: { pedida: true, ok: true } };
  const conProblemas = {
    fotos: { errores: ['"a.jpg" no se pudo subir.'] },
    precio: { error: 'El precio tiene que ser un monto mayor que 0' },
    publicacion: { pedida: true, ok: false, faltantes: ['Subí al menos una foto'] },
  };
  // Act.
  const resumenBien = M.resumenDelAlta(bien);
  const resumenMal = M.resumenDelAlta(conProblemas);
  // Assert.
  assert.deepEqual(resumenBien, { todoBien: true, avisos: [] });
  assert.equal(resumenMal.todoBien, false);
  assert.equal(resumenMal.avisos.length, 3);
  assert.match(resumenMal.avisos[2], /Quedó sin publicar. Te falta: Subí al menos una foto/);
});

test('si no se pidió publicar, quedar sin publicar no es un problema', () => {
  // Arrange / Act.
  const resumen = M.resumenDelAlta({ fotos: { errores: [] }, precio: {}, publicacion: { pedida: false } });
  // Assert.
  assert.equal(resumen.todoBien, true);
});
