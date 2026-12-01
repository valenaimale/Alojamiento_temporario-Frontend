// Los horarios de la unidad, como se le muestran al huésped: desde qué hora puede entrar y hasta cuándo quedarse.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../funcionalidades/horarios-modelo.js");

const UNIDAD = { hora_check_in: "14:00", hora_check_out: "10:00" };

test("el renglón corto dice las dos horas, en el orden en que pasan", () => {
  assert.equal(M.resumen(UNIDAD), "Entrada desde las 14:00 · Salida hasta las 10:00");
});

test("la explicación del detalle aclara que son horarios de Argentina", () => {
  const texto = M.explicacion(UNIDAD);

  assert.match(texto, /desde las 14:00 del día de ingreso/);
  assert.match(texto, /queda libre a las 10:00/);
  assert.match(texto, /horarios de Argentina/);
});

test("sin horarios no se muestra nada: no se inventa una hora", () => {
  assert.equal(M.resumen({}), null);
  assert.equal(M.resumen({ hora_check_in: "14:00" }), null); // falta la salida
  assert.equal(M.resumen(undefined), null);
  assert.equal(M.explicacion({}), null);
});

test("una hora que no se entiende se descarta, y una con segundos se corta en los minutos", () => {
  assert.equal(M.hora("14:00:00"), "14:00"); // el back podría mandarla así
  assert.equal(M.hora("24:00"), null);
  assert.equal(M.hora("9:00"), null);
  assert.equal(M.hora(1400), null);
  assert.equal(M.hora(null), null);
});
