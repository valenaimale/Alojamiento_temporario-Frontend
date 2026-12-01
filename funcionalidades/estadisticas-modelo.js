// Cómo se lee en pantalla lo que calcula el back (GET /unidades/estadisticas, RF-12). Las cuentas ya vienen hechas
// de allá: acá solo se decide qué estado muestra la pantalla, cómo se escribe cada número y cómo se comparan dos
// unidades. Lo usan vistas/unidades/estadisticas-unidad.html y los tests de Node.
const EstadisticasModelo = (() => {
  // Los dos estados vacíos NO son el mismo caso y la pantalla no dice lo mismo en cada uno:
  const SIN_TEMPORADAS = "sin_temporadas"; // la unidad no tiene ninguna temporada cargada: no hay nada que medir
  const SIN_DATOS = "sin_datos"; // la temporada existe, pero todavía no tuvo ni una reserva
  const CON_DATOS = "con_datos";

  // El texto del estado vacío lo pide así, exacto, el documento de la entrega
  const TEXTO_SIN_DATOS = "Todavía no hay datos de esta temporada";
  const DETALLE_SIN_DATOS = "En cuanto haya reservas en estas fechas vas a ver acá cómo le fue a tu alojamiento.";
  const TEXTO_SIN_TEMPORADAS = "Todavía no cargaste ninguna temporada";
  const DETALLE_SIN_TEMPORADAS = "Las estadísticas se miden por temporada. Creá una desde el calendario de la unidad.";

  // Los tramos de cancelación, en el orden en que se muestran. Son los mismos que definen cuánto se le devuelve al
  // huésped, medidos contra la fecha en que se le cobraba el saldo. Las cancelaciones del propietario o de la
  // plataforma van aparte: no hubo retención por política, así que no hablan de cómo cancelan los huéspedes.
  const TRAMOS = [
    { clave: "mas_de_30", etiqueta: "Con más de 30 días" },
    { clave: "de_15_a_30", etiqueta: "De 15 a 30 días" },
    { clave: "menos_de_15", etiqueta: "Con menos de 15 días" },
    { clave: "otras", etiqueta: "Por vos o por la plataforma" },
  ];

  // Qué estado muestra la pantalla con lo que respondió el back
  function estado(datos) {
    if (!datos || !datos.temporada) return SIN_TEMPORADAS;
    return datos.estadisticas && datos.estadisticas.hay_datos ? CON_DATOS : SIN_DATOS;
  }

  // Los cinco números de la pantalla. `valor` saca el número comparable, `texto` lo escribe y `detalle` explica de
  // dónde sale. En las cancelaciones, menos es mejor; en todo lo demás, más.
  const METRICAS = [
    {
      clave: "ocupacion",
      etiqueta: "Ocupación",
      masEsMejor: true,
      valor: (e) => Number(e.ocupacion),
      texto: textoPorcentaje,
      detalle: (e) => `${e.noches_ocupadas} de ${e.noches_disponibles} ${e.noches_disponibles === 1 ? "noche" : "noches"}`,
    },
    {
      clave: "tarifa_promedio",
      etiqueta: "Tarifa promedio",
      masEsMejor: true,
      valor: (e) => Number(e.tarifa_promedio),
      texto: textoPesos,
      detalle: () => "Por noche ocupada",
    },
    {
      clave: "estadia_promedio",
      etiqueta: "Estadía promedio",
      masEsMejor: true,
      valor: (e) => Number(e.estadia_promedio),
      texto: textoNoches,
      detalle: (e) => `${e.reservas} ${e.reservas === 1 ? "reserva" : "reservas"} en la temporada`,
    },
    {
      clave: "huespedes_recurrentes",
      etiqueta: "Huéspedes recurrentes",
      masEsMejor: true,
      valor: (e) => Number(e.huespedes_recurrentes),
      texto: (valor) => String(valor),
      detalle: () => "Reservaron más de una vez en esta unidad",
    },
    {
      clave: "cancelaciones",
      etiqueta: "Cancelaciones",
      masEsMejor: false,
      valor: totalCancelaciones,
      texto: (valor) => String(valor),
      detalle: () => "Reservas que se dieron de baja",
    },
  ];

  // Las tarjetas de la temporada: [{clave, etiqueta, valor, detalle}], listas para dibujar
  function tarjetas(estadisticas) {
    return METRICAS.map((metrica) => ({
      clave: metrica.clave,
      etiqueta: metrica.etiqueta,
      valor: metrica.texto(metrica.valor(estadisticas)),
      detalle: metrica.detalle(estadisticas),
    }));
  }

  // Las cancelaciones por tramo. Los tres tramos del huésped se muestran siempre, aunque estén en cero: que haya
  // cero cancelaciones sobre la fecha también es información. El cuarto solo aparece si hubo alguna.
  function cancelaciones(estadisticas) {
    return TRAMOS.map((tramo) => ({ ...tramo, cantidad: estadisticas.cancelaciones[tramo.clave] })).filter(
      (tramo) => tramo.clave !== "otras" || tramo.cantidad > 0,
    );
  }

  function totalCancelaciones(estadisticas) {
    return TRAMOS.reduce((total, tramo) => total + Number(estadisticas.cancelaciones[tramo.clave]), 0);
  }

  // Las dos unidades lado a lado, una fila por número: [{clave, etiqueta, a, b, mejor}].
  // `mejor` es "a", "b" o "iguales", y queda en null si alguna de las dos temporadas no tuvo movimiento:
  // ganarle a una temporada sin una sola reserva no significa nada.
  function comparar(unaA, unaB) {
    const comparables = Boolean(unaA && unaA.hay_datos && unaB && unaB.hay_datos);
    return METRICAS.map((metrica) => {
      const a = metrica.valor(unaA);
      const b = metrica.valor(unaB);
      let mejor = null;
      if (comparables) mejor = a === b ? "iguales" : (a > b) === metrica.masEsMejor ? "a" : "b";
      return { clave: metrica.clave, etiqueta: metrica.etiqueta, a: metrica.texto(a), b: metrica.texto(b), mejor };
    });
  }

  // "78.0" → "78 %", "78.50" → "78,5 %"
  function textoPorcentaje(valor) {
    return `${Number(valor).toLocaleString("es-AR")} %`;
  }

  // "4.2" → "4,2 noches", "1.0" → "1 noche"
  function textoNoches(valor) {
    const noches = Number(valor);
    return `${noches.toLocaleString("es-AR")} ${noches === 1 ? "noche" : "noches"}`;
  }

  // "81400.00" → "$ 81.400". La tarifa promedio se muestra redondeada: los centavos de un promedio son ruido.
  function textoPesos(valor) {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    }).format(Number(valor));
  }

  // Una temporada como se lee en el selector: "Temporada alta · 01/01/2027 al 19/02/2027".
  // Las fechas se cortan como texto, no con Date, así no hay corrimientos por zona horaria.
  function textoTemporada(temporada) {
    return `Temporada ${temporada.nombre} · ${fecha(temporada.fecha_inicio)} al ${fecha(temporada.fecha_fin)}`;
  }

  function fecha(texto) {
    return texto.slice(0, 10).split("-").reverse().join("/");
  }

  return {
    SIN_TEMPORADAS,
    SIN_DATOS,
    CON_DATOS,
    TEXTO_SIN_DATOS,
    DETALLE_SIN_DATOS,
    TEXTO_SIN_TEMPORADAS,
    DETALLE_SIN_TEMPORADAS,
    TRAMOS,
    estado,
    tarjetas,
    cancelaciones,
    totalCancelaciones,
    comparar,
    textoPorcentaje,
    textoNoches,
    textoPesos,
    textoTemporada,
  };
})();
if (typeof module !== "undefined") module.exports = EstadisticasModelo;
