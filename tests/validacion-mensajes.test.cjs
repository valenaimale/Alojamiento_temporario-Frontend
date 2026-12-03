// Los mensajes propios de los formularios: reemplazan al "Rellene este campo" del navegador.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mensajeDeValidacion } = require("../funcionalidades/interfaz.js");

// Arma un campo como lo ve el navegador: su tipo, sus atributos y qué regla no cumple
function campo(validity, atributos = {}) {
  return { type: "text", tagName: "INPUT", value: "", validationMessage: "Mensaje del navegador", ...atributos, validity };
}

test("un campo obligatorio vacío pide completarlo, según qué tipo de campo es", () => {
  assert.equal(mensajeDeValidacion(campo({ valueMissing: true })), "Completá este campo");
  assert.equal(mensajeDeValidacion(campo({ valueMissing: true }, { type: "checkbox" })), "Marcá esta casilla para seguir");
  assert.equal(mensajeDeValidacion(campo({ valueMissing: true }, { type: "select-one", tagName: "SELECT" })), "Elegí una opción");
  assert.equal(mensajeDeValidacion(campo({ valueMissing: true }, { type: "file" })), "Elegí un archivo");
});

test("un mail mal escrito muestra un ejemplo", () => {
  assert.equal(mensajeDeValidacion(campo({ typeMismatch: true }, { type: "email" })), "Escribí un mail válido, por ejemplo nombre@mail.com");
});

test("el formato usa el title del campo, que explica qué se espera", () => {
  assert.equal(mensajeDeValidacion(campo({ patternMismatch: true }, { title: "0x y 64 caracteres" })), "0x y 64 caracteres");
  assert.equal(mensajeDeValidacion(campo({ patternMismatch: true })), "Revisá el formato");
  // Sin title, usa la primera oración de la ayuda que ya está debajo del campo
  assert.equal(
    mensajeDeValidacion(campo({ patternMismatch: true }), "Empieza con 0x y tiene 40 caracteres más. En MetaMask, tocá el nombre de tu cuenta."),
    "Revisá el formato. Empieza con 0x y tiene 40 caracteres más.",
  );
});

test("los largos y los rangos dicen el límite", () => {
  assert.equal(mensajeDeValidacion(campo({ tooShort: true }, { minLength: 8, value: "abc" })), "Tiene que tener al menos 8 caracteres (ahora tiene 3)");
  assert.equal(mensajeDeValidacion(campo({ tooLong: true }, { maxLength: 20 })), "Puede tener hasta 20 caracteres");
  assert.equal(mensajeDeValidacion(campo({ rangeUnderflow: true }, { type: "number", min: "1" })), "Tiene que ser 1 o más");
  assert.equal(mensajeDeValidacion(campo({ rangeOverflow: true }, { type: "number", max: "10" })), "Tiene que ser 10 o menos");
  assert.equal(mensajeDeValidacion(campo({ rangeUnderflow: true }, { type: "date", min: "2026-12-05" })), "La fecha tiene que ser desde el 05/12/2026");
  assert.equal(mensajeDeValidacion(campo({ stepMismatch: true }, { type: "number", step: "" })), "Tiene que ser un número entero");
});

test("si la página ya puso su propio mensaje, se respeta", () => {
  assert.equal(mensajeDeValidacion(campo({ customError: true }, { validationMessage: "Las contraseñas no coinciden" })), "Las contraseñas no coinciden");
});

test("nunca devuelve el texto del navegador para los casos conocidos", () => {
  for (const regla of ["valueMissing", "typeMismatch", "badInput", "patternMismatch", "tooShort", "tooLong", "rangeUnderflow", "rangeOverflow", "stepMismatch"]) {
    assert.notEqual(mensajeDeValidacion(campo({ [regla]: true })), "Mensaje del navegador", regla);
  }
});
