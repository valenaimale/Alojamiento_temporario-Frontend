// El comprobante sin valor fiscal de una liquidación (vistas/liquidaciones/comprobante.html), RN-25.
// Pide GET /liquidaciones/comprobante?id= y arma el comprobante que corresponda: el del propietario, con todo
// el reparto (RF-13), o el del administrador, con su comisión y su condición fiscal (RF-19). Lo decide el
// backend y lo dice en "para": el front no elige qué mostrar, solo cómo.
//
// Esta página la pueden ver tres roles (propietario, administrador y backoffice), así que no usa
// proteger-pagina.js, que protege una página para un solo rol: la sesión se controla acá.

const ROLES_QUE_PUEDEN_VER = ["propietario", "administrador", "backoffice"];

// Un par "término: valor" del encabezado del comprobante
function dato(termino, valor) {
  const dt = document.createElement("dt");
  dt.textContent = termino;
  const dd = document.createElement("dd");
  dd.textContent = valor;
  return [dt, dd];
}

// Cómo se nombra la condición fiscal de alguien. Es lo que el contador necesita leer en el comprobante.
function condicionFiscal(parte) {
  return parte.cobra_iva ? "responsable inscripto" : "no discrimina IVA";
}

// El documento con el que se identifica: el CUIT si discrimina IVA, y el DNI si no (lo pidió el contador)
function documentoDe(parte) {
  if (parte.cuit) {
    return `CUIT ${parte.cuit}`;
  }
  return parte.dni ? `DNI ${parte.dni}` : "sin CUIT ni DNI cargado";
}

// Un par "término: valor" con una aclaración abajo, para los renglones que necesitan explicar de dónde sale
// el número. La aclaración va dentro del mismo dd: así se lee junta y se imprime junta.
function datoConAyuda(termino, valor, aclaracion) {
  const [dt, dd] = dato(termino, valor);
  if (aclaracion) {
    const texto = document.createElement("span");
    texto.className = "ayuda";
    texto.textContent = aclaracion;
    dd.append(document.createElement("br"), texto);
  }
  return [dt, dd];
}

// Los datos de la estadía que liquida, con el motivo por el que se liquida (una estadía, lo retenido de una
// cancelación o de un no-show, o las noches extra de una extensión) y el período que corresponde a ese motivo:
// en una extensión, las noches del comprobante son las noches extra, no las de la reserva original (#70).
function mostrarEstadia(comprobante) {
  const reserva = comprobante.reserva;
  const motivo = LiquidacionesModelo.motivo(comprobante);
  const estadoDeLaReserva = LiquidacionesModelo.estadoDeLaReserva(comprobante);
  const datos = [
    ...dato("Alojamiento", `${reserva.unidad.nombre} · ${reserva.unidad.localidad}, ${reserva.unidad.provincia}`),
    ...dato("Reserva", `N.º ${reserva.id}`),
    // el estado final de la reserva solo si el backend lo manda: un renglón vacío no le dice nada a nadie
    ...(estadoDeLaReserva === null ? [] : dato("Estado de la reserva", estadoDeLaReserva)),
    ...dato("Motivo", `${motivo.texto} · ${motivo.ayuda}`),
    ...dato(
      LiquidacionesModelo.tituloDelPeriodo(comprobante),
      `Del ${formatearFecha(reserva.ingreso)} al ${formatearFecha(reserva.egreso)} · ` +
        `${reserva.noches} ${reserva.noches === 1 ? "noche" : "noches"} · ` +
        `${reserva.personas} ${reserva.personas === 1 ? "persona" : "personas"}`,
    ),
    ...dato("Huésped", reserva.huesped),
  ];
  document.getElementById("datos-estadia").replaceChildren(...datos);
}

// Las partes: quién cobra y quién factura. El comprobante del administrador solo nombra al propietario.
function mostrarPartes(comprobante) {
  const partes = [];
  if (comprobante.para === "propietario") {
    partes.push(
      ...dato(
        "Propietario",
        `${comprobante.propietario.nombre} · ${documentoDe(comprobante.propietario)} · ` +
          condicionFiscal(comprobante.propietario),
      ),
    );
    if (comprobante.administrador !== null) {
      partes.push(
        ...dato(
          "Administrador",
          `${comprobante.administrador.nombre} · ${documentoDe(comprobante.administrador)} · ` +
            `${condicionFiscal(comprobante.administrador)} · factura su comisión aparte`,
        ),
      );
    } else {
      partes.push(...dato("Administración", "La unidad es de autogestión"));
    }
  } else {
    partes.push(
      ...dato(
        "Administrador",
        `${comprobante.administrador.nombre} · ${documentoDe(comprobante.administrador)} · ` +
          condicionFiscal(comprobante.administrador),
      ),
      ...dato("Propietario", comprobante.propietario.nombre),
    );
  }
  // La billetera a la que se le transfiere lo que le toca: es parte del comprobante, porque es el destino
  // del dinero. Si no la cargó, el comprobante lo dice en vez de dejar el renglón vacío (#44).
  const quienCobra = comprobante.para === "propietario"
    ? comprobante.propietario
    : comprobante.administrador;
  partes.push(
    ...dato("Billetera de cobro", quienCobra.billetera ?? "todavía sin cargar: la liquidación queda pendiente"),
  );

  partes.push(...dato("Estado", LiquidacionesModelo.estado(comprobante.estado).texto));
  if (comprobante.liquidada_en !== null) {
    partes.push(...dato("Fecha de liquidación", formatearFecha(comprobante.liquidada_en)));
  }

  // La transacción con la que se pagó: es la prueba de que el dinero salió. El enlace al explorador lo arma el
  // backend, que es el que sabe en qué red salió; si fue una simulación no hay enlace que dar y se aclara.
  if (comprobante.transaccion !== null) {
    const [dt, dd] = dato("Transacción", comprobante.transaccion.tx_hash);
    dd.className = "hash-transaccion";
    if (comprobante.transaccion.enlace !== null) {
      const enlace = document.createElement("a");
      enlace.href = comprobante.transaccion.enlace;
      enlace.target = "_blank";
      enlace.rel = "noopener";
      enlace.className = "no-imprimir";
      enlace.textContent = "Ver en BaseScan";
      dd.append(" ", enlace);
    } else if (comprobante.transaccion.simulado) {
      const nota = document.createElement("span");
      nota.className = "ayuda";
      nota.textContent = "Pago simulado: no existe en el explorador de la red.";
      dd.append(document.createElement("br"), nota);
    }
    partes.push(dt, dd);
  }
  document.getElementById("datos-partes").replaceChildren(...partes);
}

// Por qué se retuvo lo que se retuvo: quién canceló, cuándo, con qué motivo, qué tramo de la política le tocó
// y la política completa que había aceptado al reservar. En una estadía normal no hay nada de esto y la
// sección no se muestra: el comprobante no tiene por qué hablar de una cancelación que no existió.
function mostrarCancelacion(comprobante) {
  const politica = LiquidacionesModelo.politicaAplicada(comprobante);
  const cancelacion = comprobante.cancelacion ?? null;
  const hayExcepcion = LiquidacionesModelo.hayExcepcion(comprobante);
  if (politica === null && cancelacion === null && !hayExcepcion) {
    return;
  }

  const datos = [];
  if (cancelacion !== null) {
    datos.push(
      ...dato(
        "Canceló",
        `${LiquidacionesModelo.quienCancelo(cancelacion.por)} · ${formatearFecha(cancelacion.cuando)}`,
      ),
    );
    if (cancelacion.motivo) {
      datos.push(...dato("Motivo de la cancelación", cancelacion.motivo));
    }
  }

  if (politica !== null) {
    datos.push(
      ...datoConAyuda(
        "Política aplicada",
        politica.porcentaje === null
          ? politica.titulo
          : `Se retuvo el ${formatearPorcentaje(politica.porcentaje)} de la seña`,
        politica.ayuda,
      ),
    );
    if (politica.aceptada.length > 0) {
      datos.push(
        ...datoConAyuda(
          "Política aceptada",
          politica.aceptada
            .map((tramo) => `${tramo.etiqueta}: ${formatearPorcentaje(tramo.porcentaje)}`)
            .join(" · "),
          "Es la política que el huésped aceptó al reservar: cuánto de la seña se retiene según cuándo cancele.",
        ),
      );
    }
  }

  // Lo que el propietario eligió devolverle de su parte (#65). En el detalle está como importe; acá, cuándo lo
  // decidió, que es lo que explica por qué una cancelada se liquidó por menos de lo que la política retuvo.
  if (hayExcepcion) {
    datos.push(
      ...datoConAyuda(
        "Excepción del propietario",
        formatearPrecio(comprobante.excepcion),
        comprobante.excepcion_en
          ? `El propietario decidió devolvérselos al huésped el ${formatearFecha(comprobante.excepcion_en)}, de su propia parte.`
          : null,
      ),
    );
  }

  document.getElementById("datos-cancelacion").replaceChildren(...datos);
  document.getElementById("seccion-cancelacion").hidden = false;
}

// El detalle: una fila por concepto, con el importe a la derecha. El orden y los signos salen del modelo.
function mostrarDetalle(comprobante) {
  const filas =
    comprobante.para === "propietario"
      ? LiquidacionesModelo.filasDelPropietario(comprobante)
      : LiquidacionesModelo.filasDelAdministrador(comprobante);

  document.getElementById("filas-detalle").replaceChildren(
    ...filas.map((fila) => {
      const tr = document.createElement("tr");
      if (fila.destacada) {
        tr.className = "fila-total";
      }

      const concepto = document.createElement("th");
      concepto.scope = "row";
      concepto.textContent =
        fila.porcentaje === null
          ? fila.concepto
          : `${fila.concepto} (${formatearPorcentaje(fila.porcentaje)})`;

      const importe = document.createElement("td");
      importe.className = "importe";
      // El menos va pegado al importe: "−$26.342,98" se entiende sin leer la fila entera
      importe.textContent = (fila.signo === "-" ? "−" : "") + formatearPrecio(fila.importe);

      tr.append(concepto, importe);
      return tr;
    }),
  );
}

// Pide el comprobante y lo muestra. $rol: quién está mirando (para saber a dónde vuelve "Volver")
async function cargarComprobante(rol) {
  const cargando = document.getElementById("cargando");
  const error = document.getElementById("mensaje-error");

  const id = Number(new URLSearchParams(window.location.search).get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    cargando.hidden = true;
    error.textContent = "No encontramos ese comprobante.";
    return;
  }

  let comprobante;
  try {
    const { respuesta, resultado } = await pedirAlBack(
      `/liquidaciones/comprobante?id=${encodeURIComponent(id)}`,
    );
    if (!respuesta.ok) {
      cargando.hidden = true;
      error.textContent = resultado.error ?? "No pudimos mostrar el comprobante.";
      return;
    }
    comprobante = resultado.comprobante;
  } catch (fallo) {
    console.error("No se pudo cargar el comprobante:", fallo);
    cargando.hidden = true;
    error.textContent = MENSAJE_SIN_CONEXION;
    return;
  }

  document.getElementById("numero").textContent =
    `N.º ${comprobante.numero} · emitido el ${formatearFecha(comprobante.creado_en)}`;
  mostrarEstadia(comprobante);
  mostrarPartes(comprobante);
  mostrarCancelacion(comprobante);
  mostrarDetalle(comprobante);

  // Sin CUIT el administrador no va a poder facturar su comisión aparte (RF-19): mejor que se entere acá
  const avisoFacturar = LiquidacionesModelo.avisoParaFacturar(comprobante);
  if (avisoFacturar !== null) {
    const aviso = document.getElementById("aviso-facturar");
    aviso.textContent = avisoFacturar;
    aviso.hidden = false;
  }

  // Si está retenida por deuda, se dice en el comprobante: no se liquida lo que todavía no se cobró (RN-16)
  if (comprobante.faltante !== null) {
    const aviso = document.getElementById("aviso-retenida");
    aviso.textContent =
      `Esta liquidación está retenida: falta cobrar ${formatearPrecio(comprobante.faltante)} ` +
      "de la reserva. No se liquida lo que todavía no se cobró.";
    aviso.hidden = false;
  }

  // "Volver" lleva a la pantalla del rol que está mirando
  const volverA = { administrador: "comisiones.html", backoffice: "../backoffice/liquidaciones.html" };
  document.getElementById("volver").href = volverA[rol] ?? "mis-liquidaciones.html";

  cargando.hidden = true;
  document.getElementById("comprobante").hidden = false;
  document.getElementById("imprimir").hidden = false;
}

// Controla la sesión (tres roles pueden ver esta página) y después carga el comprobante
async function abrirPagina() {
  let usuario;
  try {
    usuario = await obtenerSesion();
  } catch (fallo) {
    mostrarPantallaSinConexion(fallo);
    return;
  }
  if (usuario === null) {
    window.location.href = "../sesion/inicio-sesion.html";
    return;
  }
  if (!ROLES_QUE_PUEDEN_VER.includes(usuario.rol)) {
    window.location.href = "../errores/acceso-denegado.html";
    return;
  }

  armarMenu(usuario.rol);
  document.body.hidden = false;
  await cargarComprobante(usuario.rol);
}

document
  .getElementById("imprimir")
  .addEventListener("click", () => window.print());
abrirPagina();
