// Cómo se lee en pantalla lo que calcula el back (GET /unidades/estadisticas, RF-12), para unas fechas o una temporada. Las cuentas ya vienen hechas
// de allá: acá solo se decide qué estado muestra la pantalla, cómo se escribe cada número y cómo se comparan dos
// unidades, y el período que se mide (las fechas, sus atajos y que estén bien elegidas).
// Lo usan vistas/unidades/estadisticas-unidad.html y los tests de Node.
const EstadisticasModelo = (() => {
  const SIN_DATOS = "sin_datos"; // en el período no hubo ni una reserva ni una cancelación
  const CON_DATOS = "con_datos";

  // El texto del estado vacío de una temporada lo pide así, exacto, el documento de la entrega
  const TEXTO_SIN_DATOS = "Todavía no hay datos de esta temporada";
  const TEXTO_SIN_DATOS_FECHAS = "Todavía no hay datos en estas fechas";
  const DETALLE_SIN_DATOS = "En cuanto haya reservas en estas fechas vas a ver acá cómo le fue a tu alojamiento.";

  // El período más largo que acepta el back de una vez: dos años
  const MAXIMO_NOCHES = 731;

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
    return datos && datos.estadisticas && datos.estadisticas.hay_datos ? CON_DATOS : SIN_DATOS;
  }

  // El título del estado vacío: el texto exacto del documento si el período es una temporada, y si no, el de fechas
  function textoSinDatos(datos) {
    return datos && datos.temporada ? TEXTO_SIN_DATOS : TEXTO_SIN_DATOS_FECHAS;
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
      detalle: detalleOcupacion,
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
      detalle: (e) => `${e.reservas} ${e.reservas === 1 ? "reserva" : "reservas"} en el período`,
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

  // De dónde sale la ocupación: las noches que ya pasaron y, si el período sigue, cuántas de las que vienen ya están
  // reservadas (no entran en el porcentaje: todavía pueden cancelarse)
  function detalleOcupacion(e) {
    const pasadas = `${e.noches_ocupadas} de ${e.noches_disponibles} ${e.noches_disponibles === 1 ? "noche" : "noches"}`;
    const porVenir = Number(e.noches_por_venir ?? 0);
    if (porVenir === 0) return pasadas;
    const reservadas = Number(e.noches_reservadas_por_venir ?? 0);
    const futuras = `${reservadas} de ${porVenir} ${porVenir === 1 ? "noche que viene ya está reservada" : "noches que vienen ya reservadas"}`;
    return Number(e.noches_disponibles) === 0 ? futuras : `${pasadas} hasta anoche · ${futuras}`;
  }

  // Las tarjetas del período: [{clave, etiqueta, valor, detalle}], listas para dibujar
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
  // `mejor` es "a", "b" o "iguales", y queda en null si alguna de las dos no tuvo movimiento en el período:
  // ganarle a una unidad sin una sola reserva no significa nada.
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

  // El período como se lee arriba de los paneles: "Del 01/12/2026 al 01/03/2027", y la temporada si es una
  function textoPeriodo(periodo, temporada = null) {
    const fechas = `Del ${fecha(periodo.desde)} al ${fecha(periodo.hasta)}`;
    return temporada ? `${fechas} · Temporada ${temporada.nombre}` : fechas;
  }

  // "AAAA-MM-DD" + N días. Se cuenta en UTC, así no hay corrimientos por zona horaria ni por cambio de horario.
  function sumarDias(texto, dias) {
    const dia = new Date(`${texto}T12:00:00Z`);
    dia.setUTCDate(dia.getUTCDate() + dias);
    return dia.toISOString().slice(0, 10);
  }

  // El último día del mes de "AAAA-MM-DD" (mes 1 a 12)
  function finDeMes(anio, mes) {
    return new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  }

  // Los atajos para completar las fechas: períodos comunes y las temporadas de la unidad.
  // [{valor, texto, desde, hasta}]; `hoy` es "AAAA-MM-DD". Las fechas son noches: "hasta" es la última, incluida.
  function atajos(hoy, temporadas = []) {
    const [anio, mes] = hoy.split("-").map(Number);
    const mesAnterior = mes === 1 ? [anio - 1, 12] : [anio, mes - 1];
    const comunes = [
      { valor: "ultimos-30", texto: "Últimos 30 días", desde: sumarDias(hoy, -30), hasta: sumarDias(hoy, -1) },
      { valor: "este-mes", texto: "Este mes", desde: `${hoy.slice(0, 7)}-01`, hasta: finDeMes(anio, mes) },
      {
        valor: "mes-pasado",
        texto: "El mes pasado",
        desde: `${mesAnterior[0]}-${String(mesAnterior[1]).padStart(2, "0")}-01`,
        hasta: finDeMes(...mesAnterior),
      },
      { valor: "proximos-90", texto: "Próximos 90 días", desde: hoy, hasta: sumarDias(hoy, 89) },
      { valor: "este-anio", texto: "Este año", desde: `${anio}-01-01`, hasta: `${anio}-12-31` },
      { valor: "anio-pasado", texto: "El año pasado", desde: `${anio - 1}-01-01`, hasta: `${anio - 1}-12-31` },
    ];
    const deTemporadas = temporadas.map((temporada) => ({
      valor: `temporada-${temporada.id}`,
      texto: textoTemporada(temporada),
      desde: temporada.fecha_inicio.slice(0, 10),
      hasta: temporada.fecha_fin.slice(0, 10),
    }));
    return [...comunes, ...deTemporadas];
  }

  // Qué tiene de malo el período elegido, o null si está bien (las mismas reglas que el back)
  function errorDelPeriodo(desde, hasta) {
    // una fecha real: "2026-02-30" no lo es aunque Date la corra al 2 de marzo
    const esFecha = (texto) => {
      const dia = new Date(`${texto}T12:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(texto ?? "") && !Number.isNaN(dia.getTime()) && dia.toISOString().slice(0, 10) === texto;
    };
    if (!esFecha(desde) || !esFecha(hasta)) return "Elegí las fechas desde y hasta";
    if (hasta < desde) return "La fecha hasta no puede ser anterior a la fecha desde";
    const noches = Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000) + 1;
    if (noches > MAXIMO_NOCHES) return "El período puede ser de hasta dos años";
    return null;
  }

  return {
    SIN_DATOS,
    CON_DATOS,
    TEXTO_SIN_DATOS,
    TEXTO_SIN_DATOS_FECHAS,
    DETALLE_SIN_DATOS,
    TRAMOS,
    estado,
    textoSinDatos,
    textoPeriodo,
    sumarDias,
    atajos,
    errorDelPeriodo,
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
