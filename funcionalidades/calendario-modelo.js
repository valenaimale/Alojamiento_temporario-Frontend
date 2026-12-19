// Fechas sin hora: la configuración incluye ambos extremos; el egreso de una reserva no se ocupa.
const CalendarioModelo = (() => {
  const DIA = 86400000;
  function fechaValida(texto) {
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(texto) &&
      !Number.isNaN(Date.parse(texto)) &&
      new Date(texto + "T12:00:00Z").toISOString().slice(0, 10) === texto
    );
  }
  function sumar(texto, cantidad) {
    return new Date(Date.parse(texto + "T12:00:00Z") + cantidad * DIA)
      .toISOString()
      .slice(0, 10);
  }
  function noches(desde, hasta) {
    return (
      Math.round(
        (Date.parse(hasta + "T12:00:00Z") - Date.parse(desde + "T12:00:00Z")) /
          DIA,
      ) + 1
    );
  }
  function rangoValido(desde, hasta) {
    return (
      fechaValida(desde) &&
      fechaValida(hasta) &&
      desde <= hasta &&
      noches(desde, hasta) <= 366
    );
  }
  function superpone(desde, hasta, inicio, fin) {
    return desde <= fin && hasta >= inicio;
  }
  function estadoNoche(noche, reservas, bloqueos, hoy) {
    if (noche.fecha < hoy) return "pasada";
    if (
      reservas.some((r) => noche.fecha >= r.ingreso && noche.fecha < r.egreso)
    )
      return "reservada";
    if (
      bloqueos.some(
        (b) => noche.fecha >= b.fecha_desde && noche.fecha <= b.fecha_hasta,
      )
    )
      return "bloqueada";
    return noche.precio === null ? "sin-precio" : "libre";
  }
  function hoyArgentina() {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const parte = (tipo) => partes.find((p) => p.type === tipo).value;
    return `${parte("year")}-${parte("month")}-${parte("day")}`;
  }
  // Cómo se lee el estado de un calendario externo (Booking, Airbnb: US3.5). $fecha formatea una fecha del
  // backend, que es cosa de la página; acá está qué decir, que es la regla.
  // Si la última lectura falló, la anterior que anduvo sigue valiendo: los bloqueos que dejó siguen puestos.
  function estadoDeCalendario(calendario, fecha) {
    if (calendario.ultimo_error) {
      return {
        clase: "mensaje-error",
        texto:
          "No pudimos leerlo" +
          (calendario.ultimo_error_en ? " el " + fecha(calendario.ultimo_error_en) : "") +
          ": " + calendario.ultimo_error,
      };
    }
    if (!calendario.ultima_sincronizacion) {
      return { clase: "ayuda", texto: "Todavía no lo leímos: lo hacemos en unos minutos." };
    }
    const periodos = calendario.noches_bloqueadas ?? 0;
    return {
      clase: "ayuda",
      texto:
        "Última lectura: " + fecha(calendario.ultima_sincronizacion) +
        " · " + periodos + (periodos === 1 ? " período bloqueado" : " períodos bloqueados"),
    };
  }

  // El enlace iCal completo para pegar en Booking o Airbnb, a partir de la ruta que da el back ("/calendario.ics?…").
  // urlBack puede ser relativa ("/api", en producción): se completa con la dirección de la página. "" si no hay ruta.
  function enlaceCompleto(ruta, urlBack, pagina) {
    return ruta ? new URL(urlBack + ruta, pagina).href : "";
  }

  // Las noches que la sincronización NO pudo bloquear porque acá ya estaban ocupadas. Es lo que el propietario
  // tiene que mirar: significa que la misma noche está vendida en los dos lados. "" si no hubo ninguna.
  function avisoDeConflictos(resultados, periodo) {
    const conflictos = (resultados || []).flatMap((r) => r.conflictos || []);
    if (conflictos.length === 0) {
      return "";
    }
    const fechas = conflictos.map((c) => periodo(c.desde, c.hasta)).join("; ");
    return conflictos.length === 1
      ? `. Ojo: no pudimos bloquear ${fechas} porque esas noches ya están ocupadas acá.`
      : `. Ojo: no pudimos bloquear ${conflictos.length} períodos porque esas noches ya están ocupadas acá (${fechas}).`;
  }

  return {
    enlaceCompleto,
    fechaValida,
    sumar,
    noches,
    rangoValido,
    superpone,
    estadoNoche,
    hoyArgentina,
    estadoDeCalendario,
    avisoDeConflictos,
  };
})();
if (typeof module !== "undefined") module.exports = CalendarioModelo;
