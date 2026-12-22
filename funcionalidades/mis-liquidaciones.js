// Las liquidaciones del propietario (vistas/liquidaciones/mis-liquidaciones.html), RF-13.
// Pide GET /liquidaciones/mias y arma una tarjeta por estadía: la unidad y las fechas, el estado, el importe
// cobrado, las comisiones y lo que le queda, con el enlace al comprobante.
// La sesión y el rol los controla proteger-pagina.js (sin sesión o con otro rol, redirige).
// Las reglas de qué se muestra están en liquidaciones-modelo.js, que se prueba con Node.
let liquidacionesCargadas = [], paginaLiquidaciones = 1;
const LIQUIDACIONES_POR_PAGINA = 6;

// Un <span class="estado ..."> con el nombre del estado
function badgeDeEstado(nombre) {
  const estado = LiquidacionesModelo.estado(nombre);
  const badge = document.createElement("span");
  badge.className = `estado ${estado.clase}`;
  badge.textContent = estado.texto;
  return badge;
}

// Una línea del detalle: el concepto a la izquierda y el importe a la derecha.
// $signo: '-' para las comisiones, '=' para el total (se usa para el estilo y para que se lea bien).
function lineaDeDetalle(concepto, importe, signo = "") {
  const linea = document.createElement("div");
  linea.className = signo === "=" ? "linea-detalle linea-total" : "linea-detalle";

  const texto = document.createElement("span");
  texto.textContent = concepto;
  const monto = document.createElement("strong");
  // El menos va pegado al importe y no como texto suelto: "−$26.342,98" se entiende sin leer la fila entera
  monto.textContent = (signo === "-" ? "−" : "") + formatearPrecio(importe);
  linea.append(texto, monto);
  return linea;
}

// La tarjeta de una liquidación
function armarTarjeta(liquidacion) {
  const item = document.createElement("li");
  item.className = "tarjeta tarjeta-liquidacion";

  const encabezado = document.createElement("header");
  const titulo = document.createElement("h2");
  titulo.textContent = liquidacion.reserva.unidad.nombre;
  const fechas = document.createElement("p");
  fechas.className = "ayuda";
  // "Estadía del ... al ...", o "Noches extra del ... al ..." si lo que se liquida es una extensión (#70)
  fechas.textContent =
    `${LiquidacionesModelo.tituloDelPeriodo(liquidacion)} del ${formatearFecha(liquidacion.reserva.ingreso)} al ` +
    `${formatearFecha(liquidacion.reserva.egreso)} · ${liquidacion.reserva.noches} ` +
    `${liquidacion.reserva.noches === 1 ? "noche" : "noches"} · ${liquidacion.reserva.huesped}`;
  const columna = document.createElement("div");
  columna.append(titulo, fechas);
  encabezado.append(columna, badgeDeEstado(liquidacion.estado));
  item.appendChild(encabezado);

  // Por qué se liquida. En una estadía normal no hace falta decirlo (ya lo dice la línea de arriba), pero una
  // cancelación, un no-show o una extensión sí: el propietario tiene que entender de dónde salió ese cobro
  // sin que nadie se haya alojado esas noches (#57, #67 y #70).
  const motivo = LiquidacionesModelo.motivo(liquidacion);
  if (motivo.clave !== "estadia") {
    const linea = document.createElement("p");
    linea.className = "ayuda";
    const nombre = document.createElement("strong");
    nombre.textContent = `${motivo.texto}. `;
    linea.append(nombre, document.createTextNode(motivo.ayuda));
    item.appendChild(linea);
  }

  // Si el que no cargó la billetera es el administrador de la unidad, va en la tarjeta: es de esa unidad,
  // y el propietario no puede hacer nada más que entender por qué todavía no le transfirieron.
  // El caso de su propia billetera no va acá sino en el aviso de arriba, una sola vez para toda la página.
  const avisoBilletera = LiquidacionesModelo.avisoDeBilletera(
    liquidacion.faltan_billeteras,
    "propietario",
  );
  if (avisoBilletera !== null && !avisoBilletera.propia) {
    const aviso = document.createElement("p");
    aviso.className = "aviso-retenida";
    aviso.textContent = avisoBilletera.texto;
    item.appendChild(aviso);
  }

  // El motivo por el que está retenida, con cuánto falta cobrar (RN-16)
  if (liquidacion.faltante !== null) {
    const aviso = document.createElement("p");
    aviso.className = "aviso-retenida";
    aviso.textContent =
      `${LiquidacionesModelo.estado(liquidacion.estado).ayuda} ` +
      `Falta cobrar ${formatearPrecio(liquidacion.faltante)} de esta reserva.`;
    item.appendChild(aviso);
  }

  const detalle = document.createElement("div");
  detalle.className = "detalle-liquidacion";
  detalle.append(
    lineaDeDetalle("Importe cobrado al huésped", liquidacion.importe_cobrado),
  );
  if (liquidacion.cobra_iva) {
    detalle.append(
      lineaDeDetalle(
        // informativo: el IVA está dentro de lo que le queda y lo paga el propietario; no achica las comisiones (RN-24)
        `IVA incluido en tu importe (${formatearPorcentaje(liquidacion.porcentaje_iva)})`,
        liquidacion.importe_iva,
      ),
    );
  }
  detalle.append(
    lineaDeDetalle(
      `Comisión de la plataforma (${formatearPorcentaje(liquidacion.porcentaje_comision_plataforma)})`,
      liquidacion.comision_plataforma,
      "-",
    ),
  );
  if (liquidacion.administrador !== null) {
    detalle.append(
      lineaDeDetalle(
        `Comisión de ${liquidacion.administrador.nombre} ` +
          `(${formatearPorcentaje(liquidacion.administrador.porcentaje)})`,
        liquidacion.comision_administrador,
        "-",
      ),
    );
  }
  // Lo que le devolvió al huésped de su parte (#65 del back): sale de lo suyo, así que sin este renglón la cuenta no
  // cierra. Una excepción de 0 es no haber devuelto nada y no se muestra (lo mismo que hace el comprobante).
  if (liquidacion.excepcion != null && Number(liquidacion.excepcion) > 0) {
    detalle.append(lineaDeDetalle("Excepción devuelta al huésped", liquidacion.excepcion, "-"));
  }
  item.appendChild(lineaDeDetalle("Te queda", liquidacion.importe_propietario, "="));
  const desglose = document.createElement('details');
  desglose.className = 'desglose-liquidacion';
  const abrirDesglose = document.createElement('summary');
  abrirDesglose.textContent = 'Ver desglose de comisiones';
  desglose.append(abrirDesglose, detalle);
  item.appendChild(desglose);

  const acciones = document.createElement("div");
  acciones.className = "acciones-liquidacion";
  const comprobante = document.createElement("a");
  comprobante.href = `comprobante.html?id=${liquidacion.id}`;
  comprobante.className = "boton boton-outline";
  comprobante.textContent = "Ver comprobante";
  // El nombre oculto hace que el enlace se entienda solo ("Ver comprobante de Casa del Bosque")
  const nombreOculto = document.createElement("span");
  nombreOculto.className = "visualmente-oculto";
  nombreOculto.textContent = ` de ${liquidacion.reserva.unidad.nombre}`;
  comprobante.appendChild(nombreOculto);
  acciones.appendChild(comprobante);
  if (liquidacion.liquidada_en !== null) {
    const pagada = document.createElement("p");
    pagada.className = "ayuda";
    pagada.textContent = `Transferida el ${formatearFecha(liquidacion.liquidada_en)}`;
    acciones.appendChild(pagada);
  }
  item.appendChild(acciones);

  return item;
}

// El aviso de arriba: si no cargó su billetera de cobro, no hay a dónde transferirle y las liquidaciones
// quedan pendientes (#44 de las decisiones de pagos). Va una sola vez, con el enlace al perfil, y no en
// cada tarjeta: el problema es de la cuenta, no de una estadía.
function armarAvisoDeBilletera(liquidaciones) {
  const seccion = document.getElementById("aviso-billetera");
  seccion.replaceChildren();

  const aviso = liquidaciones
    .map((liquidacion) =>
      LiquidacionesModelo.avisoDeBilletera(liquidacion.faltan_billeteras, "propietario"),
    )
    .find((aviso) => aviso !== null && aviso.propia);

  seccion.hidden = aviso === undefined;
  if (aviso === undefined) return;

  const titulo = document.createElement("h2");
  titulo.textContent = "Nos falta tu billetera de cobro";
  const texto = document.createElement("p");
  texto.textContent = aviso.texto;
  const enlace = document.createElement("a");
  enlace.href = "../perfil/perfil.html#seccion-billetera";
  enlace.className = "boton boton-primario";
  enlace.textContent = "Cargar mi billetera";
  seccion.append(titulo, texto, enlace);
}

// El resumen de arriba: cuánto hay en cada estado. Los estados sin ninguna liquidación no se muestran.
function armarResumen(liquidaciones) {
  const totales = LiquidacionesModelo.totales(liquidaciones, "importe_propietario");
  const resumen = document.getElementById("resumen-liquidaciones");
  resumen.replaceChildren();

  for (const [nombre, { cantidad, total }] of Object.entries(totales)) {
    if (cantidad === 0) continue;
    const termino = document.createElement("dt");
    termino.textContent = LiquidacionesModelo.estado(nombre).texto;
    const valor = document.createElement("dd");
    valor.textContent = formatearPrecio(total);
    const detalle = document.createElement("span");
    detalle.className = "ayuda";
    detalle.textContent = cantidad === 1 ? "1 estadía" : `${cantidad} estadías`;
    valor.appendChild(detalle);
    // dt y dd van juntos en un <div> para que formen una tarjeta (el HTML lo permite dentro de un <dl>)
    const grupo = document.createElement("div");
    grupo.append(termino, valor);
    resumen.appendChild(grupo);
  }
  resumen.hidden = resumen.children.length === 0;
}

// Pide las liquidaciones y las muestra: las tarjetas, o el aviso de que todavía no hay ninguna
async function cargarLiquidaciones() {
  const cargando = document.getElementById("cargando");
  const error = document.getElementById("mensaje-error");
  const reintentar = document.getElementById("reintentar");
  error.textContent = "";
  reintentar.hidden = true;
  cargando.hidden = false;

  let liquidaciones;
  try {
    const { respuesta, resultado } = await pedirAlBack("/liquidaciones/mias");
    if (!respuesta.ok) {
      throw new Error(resultado.error || 'No pudimos cargar las liquidaciones.');
    }
    liquidaciones = resultado.liquidaciones;
  } catch (fallo) {
    console.error("No se pudieron cargar las liquidaciones:", fallo);
    cargando.hidden = true;
    error.textContent = fallo instanceof TypeError ? MENSAJE_SIN_CONEXION : fallo.message;
    reintentar.hidden = false;
    return;
  }

  cargando.hidden = true;
  document.getElementById("sin-liquidaciones").hidden = liquidaciones.length > 0;
  armarAvisoDeBilletera(liquidaciones);
  armarResumen(liquidaciones);
  liquidacionesCargadas = liquidaciones;
  document.getElementById('filtros-liquidaciones').hidden = !liquidaciones.length;
  mostrarLiquidaciones();
}

function mostrarLiquidaciones() {
  const normalizar = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-AR');
  const consulta = normalizar(document.getElementById('buscar-liquidaciones').value).trim();
  const estado = document.getElementById('estado-liquidaciones').value;
  const visibles = liquidacionesCargadas.filter(l => (estado === 'todos' || l.estado === estado)
    && (!consulta || normalizar(`${l.reserva.unidad.nombre} ${l.reserva.huesped}`).includes(consulta)));
  const paginas = Math.max(1, Math.ceil(visibles.length / LIQUIDACIONES_POR_PAGINA));
  paginaLiquidaciones = Math.min(paginaLiquidaciones, paginas);
  const inicio = (paginaLiquidaciones - 1) * LIQUIDACIONES_POR_PAGINA;
  document.getElementById('lista-liquidaciones').replaceChildren(...visibles.slice(inicio, inicio + LIQUIDACIONES_POR_PAGINA).map(armarTarjeta));
  document.getElementById('cantidad-liquidaciones').textContent = liquidacionesCargadas.length
    ? `${visibles.length} liquidaciones${visibles.length ? ` · Mostrando ${inicio + 1} a ${Math.min(inicio + LIQUIDACIONES_POR_PAGINA, visibles.length)}` : ''}. El resumen superior incluye todos los estados.` : '';
  document.getElementById('sin-coincidencias').hidden = !liquidacionesCargadas.length || visibles.length > 0;
  document.getElementById('paginas-liquidaciones').hidden = paginas < 2;
  document.getElementById('pagina-liquidaciones').textContent = `Página ${paginaLiquidaciones} de ${paginas}`;
  document.getElementById('liquidaciones-anterior').disabled = paginaLiquidaciones <= 1;
  document.getElementById('liquidaciones-siguiente').disabled = paginaLiquidaciones >= paginas;
}
for (const id of ['buscar-liquidaciones', 'estado-liquidaciones']) document.getElementById(id).addEventListener(id === 'buscar-liquidaciones' ? 'input' : 'change', () => {
  paginaLiquidaciones = 1; mostrarLiquidaciones();
});
for (const [id, cambio] of [['liquidaciones-anterior', -1], ['liquidaciones-siguiente', 1]]) document.getElementById(id).addEventListener('click', () => {
  paginaLiquidaciones = Math.max(1, paginaLiquidaciones + cambio); mostrarLiquidaciones(); document.getElementById('cantidad-liquidaciones').focus();
});

document
  .getElementById("reintentar")
  .addEventListener("click", cargarLiquidaciones);
cargarLiquidaciones();
