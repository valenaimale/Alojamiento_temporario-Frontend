const { test } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../funcionalidades/calendario-modelo.js");

test("configuración incluye la primera y la última noche", () => {
  assert.equal(M.noches("2026-12-05", "2026-12-10"), 6);
  assert.equal(M.noches("2026-12-05", "2026-12-05"), 1);
  assert.equal(M.noches("2026-12-31", "2027-01-02"), 3);
});
test("valida fechas reales, orden y límite de 366 noches", () => {
  assert.equal(M.fechaValida("2027-02-29"), false);
  assert.equal(M.fechaValida("2028-02-29"), true);
  assert.equal(M.rangoValido("2026-11-10", "2026-11-09"), false);
  assert.equal(M.rangoValido("2026-01-01", "2027-01-01"), true);
  assert.equal(M.rangoValido("2026-01-01", "2027-01-02"), false);
  assert.equal(M.rangoValido("", ""), false);
});
test("la noche de egreso puede usarse; un bloqueo incluye su último día", () => {
  const reservas = [{ ingreso: "2026-11-10", egreso: "2026-11-14" }];
  const bloqueos = [{ fecha_desde: "2026-11-05", fecha_hasta: "2026-11-07" }];
  const estado = (fecha) =>
    M.estadoNoche(
      { fecha, precio: "65000.00" },
      reservas,
      bloqueos,
      "2026-10-31",
    );
  assert.equal(estado("2026-11-10"), "reservada");
  assert.equal(estado("2026-11-13"), "reservada");
  assert.equal(estado("2026-11-14"), "libre");
  assert.equal(estado("2026-11-07"), "bloqueada");
  assert.equal(estado("2026-11-08"), "libre");
});
test("sin precio no equivale a libre; no se infiere ocupación histórica", () => {
  assert.equal(
    M.estadoNoche({ fecha: "2026-11-01", precio: null }, [], [], "2026-10-31"),
    "sin-precio",
  );
  assert.equal(
    M.estadoNoche({ fecha: "2026-10-30", precio: "100" }, [], [], "2026-10-31"),
    "pasada",
  );
  assert.equal(
    M.estadoNoche(
      { fecha: "2026-11-01", precio: null },
      [],
      [{ fecha_desde: "2026-11-01", fecha_hasta: "2026-11-02" }],
      "2026-10-31",
    ),
    "bloqueada",
  );
});
test("detecta cruces entre meses y no ocupa el egreso de una reserva", () => {
  assert.equal(
    M.superpone("2026-12-30", "2027-01-02", "2027-01-01", "2027-01-05"),
    true,
  );
  assert.equal(
    M.superpone(
      "2026-11-14",
      "2026-11-16",
      "2026-11-10",
      M.sumar("2026-11-14", -1),
    ),
    false,
  );
  assert.equal(M.sumar("2028-02-28", 1), "2028-02-29");
});

// ---------- calendarios de Booking y Airbnb (US3.5) ----------

const fechaDePrueba = (valor) => valor.slice(0, 10).split("-").reverse().join("/");
const periodoDePrueba = (desde, hasta) => `${fechaDePrueba(desde)} – ${fechaDePrueba(hasta)}`;

test("un calendario que nunca se leyó lo dice, en vez de parecer que falló", () => {
  const estado = M.estadoDeCalendario(
    { ultima_sincronizacion: null, ultimo_error: null, noches_bloqueadas: 0 },
    fechaDePrueba,
  );

  assert.equal(estado.clase, "ayuda");
  assert.match(estado.texto, /Todavía no lo leímos/);
});

test("un calendario que anduvo dice cuándo y cuántos períodos bloqueó, en singular y en plural", () => {
  const uno = M.estadoDeCalendario(
    { ultima_sincronizacion: "2026-12-01T14:10:00Z", ultimo_error: null, noches_bloqueadas: 1 },
    fechaDePrueba,
  );
  const varios = M.estadoDeCalendario(
    { ultima_sincronizacion: "2026-12-01T14:10:00Z", ultimo_error: null, noches_bloqueadas: 4 },
    fechaDePrueba,
  );

  assert.equal(uno.texto, "Última lectura: 01/12/2026 · 1 período bloqueado");
  assert.equal(varios.texto, "Última lectura: 01/12/2026 · 4 períodos bloqueados");
});

test("si la última lectura falló se muestra el error, aunque antes haya andado", () => {
  const estado = M.estadoDeCalendario(
    {
      ultima_sincronizacion: "2026-11-30T14:10:00Z",
      ultimo_error: "El calendario respondió 404",
      ultimo_error_en: "2026-12-01T14:10:00Z",
      noches_bloqueadas: 4,
    },
    fechaDePrueba,
  );

  assert.equal(estado.clase, "mensaje-error");
  assert.equal(estado.texto, "No pudimos leerlo el 01/12/2026: El calendario respondió 404");
});

test("sin conflictos no se agrega ningún aviso", () => {
  assert.equal(M.avisoDeConflictos([{ conflictos: [] }], periodoDePrueba), "");
  assert.equal(M.avisoDeConflictos([], periodoDePrueba), "");
  assert.equal(M.avisoDeConflictos(undefined, periodoDePrueba), "");
});

test("un conflicto avisa qué noches quedaron vendidas en los dos lados", () => {
  const aviso = M.avisoDeConflictos(
    [{ conflictos: [{ desde: "2027-03-10", hasta: "2027-03-14", motivo: "reserva" }] }],
    periodoDePrueba,
  );

  assert.equal(
    aviso,
    ". Ojo: no pudimos bloquear 10/03/2027 – 14/03/2027 porque esas noches ya están ocupadas acá.",
  );
});

test("con varios conflictos se dice cuántos son y cuáles", () => {
  const aviso = M.avisoDeConflictos(
    [
      { conflictos: [{ desde: "2027-03-10", hasta: "2027-03-14" }] },
      { conflictos: [{ desde: "2027-04-01", hasta: "2027-04-03" }] },
    ],
    periodoDePrueba,
  );

  assert.match(aviso, /no pudimos bloquear 2 períodos/);
  assert.match(aviso, /10\/03\/2027 – 14\/03\/2027; 01\/04\/2027 – 03\/04\/2027/);
});

// El enlace iCal se completa con la dirección del back: en producción es relativa ("/api") y en la PC, absoluta
test("el enlace propio se muestra con la dirección completa", () => {
  // Arrange
  const ruta = "/calendario.ics?token=abc";
  const pagina = "https://haylugar.example/vistas/unidades/temporadas-unidad.html?id=5";
  // Act
  const enlaces = [
    M.enlaceCompleto(ruta, "/api", pagina),
    M.enlaceCompleto(ruta, "http://localhost:8000", pagina),
    M.enlaceCompleto(null, "/api", pagina),
  ];
  // Assert
  assert.deepEqual(enlaces, [
    "https://haylugar.example/api/calendario.ics?token=abc", "http://localhost:8000/calendario.ics?token=abc", "",
  ]);
});
