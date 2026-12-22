// Las reglas de las liquidaciones, sin tocar el DOM ni el backend: qué filas tiene cada comprobante,
// en qué orden y con qué signo, cómo se le muestra cada estado y cuánto suma cada uno.
// Está separado de la página para poder probarlo con Node (tests/liquidaciones-modelo.test.cjs).
//
// El modelo no formatea nada: devuelve los importes y los porcentajes como vienen del backend
// ("351239.67", "7.50") y la página los pasa por formatearPrecio y formatearPorcentaje.
const LiquidacionesModelo = (() => {
  // Cómo se le muestra cada estado al usuario. La ayuda explica el por qué, que es lo que
  // el propietario necesita entender cuando una liquidación no se le pagó.
  const ESTADOS = {
    pendiente: {
      texto: "Pendiente",
      clase: "estado-pendiente",
      ayuda: "Calculada y lista para transferirte.",
    },
    retenida_por_deuda: {
      texto: "Retenida por deuda",
      clase: "estado-retenida",
      ayuda: "No se liquida lo que todavía no se cobró.",
    },
    pagada: {
      texto: "Pagada",
      clase: "estado-pagada",
      ayuda: "Ya se te transfirió.",
    },
  };

  // Cómo mostrar un estado. Si el backend agrega uno nuevo, se muestra tal cual en vez de romper la página.
  function estado(nombre) {
    return (
      ESTADOS[nombre] ?? { texto: nombre, clase: "estado-pendiente", ayuda: "" }
    );
  }

  // Lo que el backoffice puede hacer con cada liquidación (GET /backoffice/liquidaciones manda "situacion").
  // Es más fino que el estado: una pendiente puede estar lista para pagar, saliendo o esperando una billetera.
  const SITUACIONES = {
    para_pagar: {
      texto: "Para pagar",
      clase: "estado-pendiente",
      ayuda: "Lista: se puede pagar ahora.",
    },
    saliendo: {
      texto: "Saliendo",
      clase: "estado-pendiente",
      ayuda: "Ya se mandó al contrato: se confirma en unos minutos.",
    },
    sin_billetera: {
      texto: "Sin billetera",
      clase: "estado-retenida",
      ayuda: "Falta la billetera de cobro de alguna de las partes.",
    },
    retenida: {
      texto: "Retenida por deuda",
      clase: "estado-retenida",
      ayuda: "No se liquida lo que todavía no se cobró.",
    },
    pagada: {
      texto: "Pagada",
      clase: "estado-pagada",
      ayuda: "Cada parte ya recibió lo suyo.",
    },
  };

  // Cómo mostrar la situación de una liquidación en el backoffice. Una situación nueva del backend se muestra tal cual.
  function situacion(nombre) {
    return (
      SITUACIONES[nombre] ?? { texto: nombre, clase: "estado-pendiente", ayuda: "" }
    );
  }

  // Las liquidaciones de esa situación ("" = todas), para el filtro del backoffice
  function filtrarPorSituacion(liquidaciones, nombre) {
    return nombre === ""
      ? liquidaciones
      : liquidaciones.filter((liquidacion) => liquidacion.situacion === nombre);
  }

  // Cómo nombrar cuántas reservas faltan liquidar, para el botón "Generar" del backoffice
  function textoSinLiquidar(cantidad) {
    if (cantidad === 0) return "No hay reservas esperando su liquidación.";
    if (cantidad === 1) return "Hay 1 reserva lista para liquidarse.";
    return `Hay ${cantidad} reservas listas para liquidarse.`;
  }

  // Por qué se liquida, que es lo primero que el propietario necesita entender cuando ve un cobro:
  // no es lo mismo una estadía que una reserva que no se usó. El backend lo manda en "motivo".
  const MOTIVOS = {
    estadia: {
      texto: "Estadía",
      ayuda: "El huésped ingresó: lo que cobró la reserva ya es tuyo.",
    },
    cancelacion: {
      texto: "Cancelación",
      ayuda: "Es lo que retuvo la política de cancelación que aceptó el huésped.",
    },
    no_show: {
      texto: "No se presentó",
      ayuda:
        "Nadie registró el ingreso dentro de las 24 hs del horario de check-in: se retuvo todo lo que había pagado.",
    },
    extension: {
      texto: "Extensión",
      ayuda: "Son las noches extra que el huésped agregó a una estadía en curso.",
    },
    cambio_de_fechas: {
      texto: "Cambio de fechas",
      ayuda: "Es el pago adicional por un cambio de fechas previo al ingreso. Se liquida cuando el huésped ingresa a la reserva original.",
    },
  };

  // Cómo mostrar el motivo de una liquidación: { clave, texto, ayuda }.
  // En una extensión el texto nombra la reserva original, que es lo que le permite al propietario
  // relacionar ese cobro con la estadía a la que se le agregaron las noches.
  // Un motivo nuevo del backend se muestra tal cual en vez de romper la página.
  function motivo(liquidacion) {
    const clave = liquidacion.motivo;
    const base = MOTIVOS[clave] ?? { texto: clave, ayuda: "" };
    if (clave === "cambio_de_fechas" && liquidacion.reserva?.cambio_de_reserva_id != null) {
      return { clave, ...base, texto: `Cambio de fechas de la reserva n.º ${liquidacion.reserva.cambio_de_reserva_id}` };
    }
    const original = liquidacion.reserva?.extiende_reserva_id ?? null;
    if (!esExtension(liquidacion) || original === null) {
      return { clave, ...base };
    }
    return { clave, ...base, texto: `Extensión de la reserva n.º ${original}` };
  }

  // Si la liquidación es de una extensión: sus noches son las noches extra, no las de la estadía original (#70)
  function esExtension(liquidacion) {
    return liquidacion.motivo === "extension";
  }

  // Cómo se nombra el período que liquida: las noches de la estadía, o las noches extra de una extensión
  function tituloDelPeriodo(liquidacion) {
    return esExtension(liquidacion) ? "Noches extra" : "Estadía";
  }

  // El aviso que corresponde mostrar cuando falta alguna billetera de cobro, o null si no falta ninguna.
  // El backend manda faltan_billeteras: ["propietario"], ["administrador"], las dos, o vacío.
  //
  // El texto cambia según quién esté mirando ("propietario" o "administrador"), porque las dos situaciones
  // se resuelven distinto: si falta LA SUYA, la puede cargar él y la pantalla lo lleva al perfil; si falta
  // la del otro, no puede hacer nada, y lo único que necesita es entender por qué no le pagaron todavía.
  // Devuelve { propia, texto }: 'propia' dice si hay algo que pueda hacer quien mira.
  function avisoDeBilletera(faltanBilleteras, quienMira) {
    const faltan = faltanBilleteras ?? [];
    if (faltan.length === 0) return null;

    if (faltan.includes(quienMira)) {
      return {
        propia: true,
        texto:
          "Para poder transferirte, necesitamos tu billetera de cobro. Cargala en tu perfil: " +
          "hasta entonces, lo que cobró esta estadía queda retenido en el contrato.",
      };
    }
    // Falta la del otro: las dos partes se transfieren en la misma operación, así que tampoco se le paga a él
    const elOtro = quienMira === "propietario" ? "El administrador" : "El propietario";
    return {
      propia: false,
      texto:
        `${elOtro} de la unidad todavía no cargó su billetera de cobro. Hasta que la cargue, esta ` +
        "liquidación no se paga, porque las dos partes se transfieren juntas.",
    };
  }

  // Cómo se nombra cada tramo de la política de cancelación. Son los mismos cortes con los que se le devolvió
  // la plata al huésped: lo que falte para el COBRO DEL SALDO, no para el ingreso.
  const TRAMOS = {
    mas_de_30: "más de 30 días",
    de_15_a_30: "entre 15 y 30 días",
    menos_de_15: "menos de 15 días",
  };

  // Quién canceló, como se lee en el comprobante
  const QUIEN_CANCELO = {
    huesped: "el huésped",
    propietario: "el propietario",
    plataforma: "la plataforma",
  };

  // Cómo terminó la reserva. Es el estado final que el backend manda en reserva.estado: el comprobante lo
  // dice con todas las letras, porque no es lo mismo cobrar por una estadía que por una que no se usó.
  const ESTADOS_DE_RESERVA = {
    finalizada: "Finalizada",
    cancelada: "Cancelada",
    no_show: "El huésped no se presentó",
    confirmada: "Confirmada",
  };

  // Cómo se lee el estado final de la reserva. Uno nuevo del backend se muestra tal cual en vez de romper.
  function estadoDeLaReserva(comprobante) {
    const estado = comprobante.reserva?.estado ?? null;
    if (estado === null) return null;
    return ESTADOS_DE_RESERVA[estado] ?? estado;
  }

  // Quién canceló, para encabezar el renglón del comprobante. Uno desconocido se muestra tal cual.
  function quienCancelo(por) {
    const quien = QUIEN_CANCELO[por] ?? por ?? "";
    return quien.charAt(0).toUpperCase() + quien.slice(1);
  }

  // La política de cancelación que decidió lo que se retuvo, o null si esta liquidación no pasó por ninguna
  // (una estadía normal, una extensión o un cambio de fechas). El backend la manda en "politica".
  //
  // Devuelve { porcentaje, titulo, ayuda, aceptada }. Cuando hubo retención por política viene 'porcentaje'
  // (crudo, lo formatea la página) y 'titulo' en null; cuando no la hubo es al revés, y el título dice qué
  // pasó en lugar de un número. 'aceptada' son los tres porcentajes que el huésped aceptó al reservar: es lo
  // que justifica la retención en un comprobante que se imprime.
  function politicaAplicada(comprobante) {
    const politica = comprobante.politica ?? null;
    if (politica === null) return null;

    const aceptada = Object.keys(TRAMOS)
      .filter((tramo) => politica.retenciones?.[tramo] != null)
      .map((tramo) => ({ tramo, etiqueta: TRAMOS[tramo], porcentaje: politica.retenciones[tramo] }));

    if (politica.caso === "no_show") {
      return {
        porcentaje: null,
        titulo: "Se retuvo todo lo que había pagado",
        ayuda: "El huésped no se presentó: no corre ningún tramo de la política de cancelación.",
        aceptada,
      };
    }
    if (politica.caso === "cancelacion_sin_politica") {
      const quien = QUIEN_CANCELO[comprobante.cancelacion?.por] ?? "la otra parte";
      return {
        porcentaje: null,
        titulo: "No se retuvo por política",
        ayuda: `Canceló ${quien}, así que no se aplicó ningún tramo: la política solo retiene cuando cancela el huésped.`,
        aceptada,
      };
    }

    const dias = politica.dias_hasta_cobro;
    const cuando =
      dias === null
        ? "antes del cobro del saldo"
        : dias >= 0
          ? `${dias} ${dias === 1 ? "día" : "días"} antes del cobro del saldo`
          : `${-dias} ${dias === -1 ? "día" : "días"} después del cobro del saldo`;
    return {
      porcentaje: politica.porcentaje_retencion,
      titulo: null,
      ayuda: `El huésped canceló ${cuando}: el tramo de ${TRAMOS[politica.tramo] ?? politica.tramo}.`,
      aceptada,
    };
  }

  // El aviso para el administrador al que le faltan los datos con los que factura su comisión aparte (RF-19),
  // o null si los tiene. Sin CUIT no puede facturar, así que el comprobante se lo dice en vez de dejar el
  // renglón en "sin CUIT ni DNI cargado" y que se entere cuando vaya a facturar.
  function avisoParaFacturar(comprobante) {
    const faltan = comprobante.faltan_datos_para_facturar ?? [];
    if (faltan.length === 0) return null;

    const nombres = { cuit: "el CUIT", dni: "el DNI" };
    const lista = faltan.map((dato) => nombres[dato] ?? dato).join(" ni ");
    return (
      `En tu perfil no tenemos cargado ${lista}. Este comprobante no tiene valor fiscal: para facturar ` +
      "tu comisión aparte vas a necesitar esos datos, así que cargalos en tu perfil."
    );
  }

  // Si el propietario le devolvió algo al huésped de su parte. Una excepción de 0 es no haber devuelto nada:
  // anotarla igual sirve para saber que ya decidió, pero en el comprobante no es una fila.
  function hayExcepcion(comprobante) {
    return comprobante.excepcion != null && Number(comprobante.excepcion) > 0;
  }

  // Las filas del comprobante del propietario, en el orden que pidió el contador (RN-25).
  // Cada fila: { clave, concepto, porcentaje (o null), importe, signo, destacada }.
  // El signo es para mostrar: '' suma o informa, '-' resta, '=' es el total.
  // Si el propietario no discrimina IVA no hay fila de IVA: no hay nada que discriminar.
  // RN-24 desde el 22/12/2026: las comisiones van sobre el total cobrado, y el IVA es un dato para el propietario
  // (está dentro de su importe y lo paga él), así que va al final, después del total. Las liquidaciones de antes
  // del cambio tienen como base el neto sin IVA: esas se siguen mostrando como se calcularon.
  function filasDelPropietario(comprobante) {
    const filas = [
      fila("cobrado", "Importe cobrado al huésped", null, comprobante.importe_cobrado),
    ];
    const baseSobreElTotal = Number(comprobante.base_comisiones) === Number(comprobante.importe_cobrado);
    if (baseSobreElTotal) {
      filas.push(fila("base", "Base de comisiones (el total cobrado)", null, comprobante.base_comisiones));
    } else if (comprobante.propietario.cobra_iva) {
      filas.push(
        fila("iva", "IVA incluido", comprobante.porcentaje_iva, comprobante.importe_iva),
        fila("base", "Base de comisiones (neto sin IVA)", null, comprobante.base_comisiones),
      );
    } else {
      filas.push(
        fila("base", "Base de comisiones (no discrimina IVA)", null, comprobante.base_comisiones),
      );
    }
    filas.push(
      fila(
        "plataforma",
        "Comisión de la plataforma",
        comprobante.porcentaje_comision_plataforma,
        comprobante.comision_plataforma,
        "-",
      ),
    );
    if (comprobante.administrador !== null) {
      filas.push(
        fila(
          "administrador",
          "Comisión del administrador",
          comprobante.administrador.porcentaje,
          comprobante.comision_administrador,
          "-",
        ),
      );
    }
    // Lo que el propietario eligió devolverle al huésped de su parte (#65). Ya está descontado del importe
    // final, así que va como una resta más: si no, el total no cerraría con las filas de arriba.
    if (hayExcepcion(comprobante)) {
      filas.push(fila("excepcion", "Excepción devuelta al huésped", null, comprobante.excepcion, "-"));
    }
    filas.push(
      fila("propietario", "Importe para el propietario", null, comprobante.importe_propietario, "=", true),
    );
    // el IVA, informativo: no se resta, porque ya está dentro del importe del propietario
    if (baseSobreElTotal && comprobante.propietario.cobra_iva) {
      filas.push(fila("iva", "IVA incluido en tu importe (lo pagás vos)", comprobante.porcentaje_iva, comprobante.importe_iva));
    }
    return filas;
  }

  // Las filas del comprobante del administrador (RF-19): su comisión y nada más, porque la factura aparte
  function filasDelAdministrador(comprobante) {
    return [
      fila("base", "Base de comisiones", null, comprobante.base_comisiones),
      fila(
        "comision",
        "Tu comisión",
        comprobante.administrador.porcentaje,
        comprobante.comision,
        "=",
        true,
      ),
    ];
  }

  // Una fila del comprobante
  function fila(clave, concepto, porcentaje, importe, signo = "", destacada = false) {
    return { clave, concepto, porcentaje, importe, signo, destacada };
  }

  // Cuánto suma cada estado y cuántas liquidaciones hay en cada uno, para el resumen de arriba.
  // $importe dice qué columna sumar: el importe del propietario o la comisión del administrador.
  // Devuelve { pendiente: {cantidad, total}, retenida_por_deuda: {...}, pagada: {...} }.
  function totales(liquidaciones, importe) {
    const resumen = {
      pendiente: { cantidad: 0, total: "0.00" },
      retenida_por_deuda: { cantidad: 0, total: "0.00" },
      pagada: { cantidad: 0, total: "0.00" },
    };
    for (const liquidacion of liquidaciones) {
      const grupo = resumen[liquidacion.estado];
      if (grupo === undefined) continue; // un estado nuevo del backend no rompe el resumen
      grupo.cantidad++;
      grupo.total = sumar(grupo.total, liquidacion[importe]);
    }
    return resumen;
  }

  // Suma dos importes del backend sin coma flotante: "0.10" + "0.20" da "0.30" y no "0.30000000000000004"
  function sumar(a, b) {
    return aPesos(aCentavos(a) + aCentavos(b));
  }

  // El detalle de la columna "Pagó el huésped" del backoffice: lo que pagó y, debajo, a dónde fue lo que no se reparte.
  // Devuelve { pagado, detalle: ["Devuelto al huésped: 59500.00", ...] } con los importes como texto ("59500.00"),
  // para formatearlos afuera. Con esto la fila cierra: pagado = devuelto + excepción + propietario + comisiones.
  // En una estadía sin devolución ni excepción el detalle queda vacío (se reparte todo lo que pagó).
  function detalleDelPago(liquidacion) {
    const detalle = [];
    if (aCentavos(liquidacion.devuelto_huesped ?? "0") > 0) {
      detalle.push({ concepto: "Devuelto al huésped", importe: liquidacion.devuelto_huesped });
    }
    if (hayExcepcion(liquidacion)) {
      detalle.push({ concepto: "Excepción del propietario", importe: liquidacion.excepcion });
    }
    if (detalle.length > 0) {
      const repartido = aPesos(aCentavos(liquidacion.importe_cobrado) - aCentavos(liquidacion.excepcion ?? "0"));
      detalle.push({ concepto: "Se reparte", importe: repartido });
    }
    return { pagado: liquidacion.pagado_huesped ?? liquidacion.importe_cobrado, detalle };
  }

  // "351239.67" → 35123967 centavos
  function aCentavos(monto) {
    const [entera, decimal = "0"] = String(monto).split(".");
    return Number(entera) * 100 + Number(decimal.padEnd(2, "0").slice(0, 2));
  }

  // 35123967 centavos → "351239.67"
  function aPesos(centavos) {
    return `${Math.trunc(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
  }

  return {
    estado,
    situacion,
    filtrarPorSituacion,
    textoSinLiquidar,
    motivo,
    esExtension,
    tituloDelPeriodo,
    avisoDeBilletera,
    estadoDeLaReserva,
    quienCancelo,
    politicaAplicada,
    hayExcepcion,
    avisoParaFacturar,
    filasDelPropietario,
    filasDelAdministrador,
    totales,
    sumar,
    detalleDelPago,
  };
})();

// Para poder probar estas reglas con Node (en el navegador no existe module)
if (typeof module !== "undefined") module.exports = LiquidacionesModelo;
