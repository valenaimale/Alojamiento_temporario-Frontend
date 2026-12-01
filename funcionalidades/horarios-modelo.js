// Cómo se leen los horarios de una unidad: desde qué hora puede entrar el huésped el día del ingreso y hasta
// cuál puede quedarse el día de la salida. El back los manda en "HH:MM", hora de Argentina.
//
// Está separado de las páginas porque los muestran cuatro (el detalle del alojamiento, Mis reservas, el pago y
// la agenda del operador) y así el texto es uno solo y se puede probar con Node (tests/horarios-modelo.test.cjs).
const HorariosModelo = (() => {
  // "14:00" si es una hora del día; null si no vino o no se entiende. Una respuesta vieja del back no los trae:
  // mejor no decir nada que inventar una hora, porque el huésped organiza el viaje con esto.
  function hora(valor) {
    return typeof valor === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d/.test(valor) ? valor.slice(0, 5) : null;
  }

  // "Entrada desde las 14:00 · Salida hasta las 10:00", o null si falta alguno de los dos.
  // Es el renglón corto: el que va en una tarjeta de reserva, en el resumen del pago y en la agenda.
  function resumen(unidad) {
    const entrada = hora(unidad?.hora_check_in);
    const salida = hora(unidad?.hora_check_out);
    if (entrada === null || salida === null) {
      return null;
    }
    return `Entrada desde las ${entrada} · Salida hasta las ${salida}`;
  }

  // La frase completa, para el detalle del alojamiento, donde el huésped todavía está decidiendo si reserva.
  function explicacion(unidad) {
    const entrada = hora(unidad?.hora_check_in);
    const salida = hora(unidad?.hora_check_out);
    if (entrada === null || salida === null) {
      return null;
    }
    return (
      `Podés entrar desde las ${entrada} del día de ingreso, y el día de salida el alojamiento queda libre ` +
      `a las ${salida}. Son horarios de Argentina.`
    );
  }

  return { hora, resumen, explicacion };
})();

// Para poder probar estas reglas con Node (en el navegador no existe module)
if (typeof module !== "undefined") module.exports = HorariosModelo;
