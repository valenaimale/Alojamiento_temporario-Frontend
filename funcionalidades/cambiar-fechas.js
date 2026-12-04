// Cambiar las fechas de una reserva confirmada (RF-27): el formulario "Modificar fechas" de Mis reservas y la explicación
// de la cotización, que también usa la ayuda (vistas/ayuda/cambio-de-fechas.html). Contrato: docs/api/cambio-de-fechas.md del back.

// Cotiza (GET) o confirma (POST) un cambio. Devuelve {codigo, datos}; lanza el error del back si no salió.
async function pedirCambioFechas(accion, datos) {
  const cotizar = accion === 'cotizar';
  const { respuesta, resultado } = await pedirAlBack('/reservas/cambio-fechas' +
    (cotizar ? '?' + new URLSearchParams(datos) : ''), cotizar ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
    });
  if (!respuesta.ok) throw new Error(resultado?.error || 'No se pudo procesar el cambio de fechas.');
  return { codigo: respuesta.status, datos: resultado };
}

// Controla que la cotización sea de esta reserva y estas fechas, con montos válidos; si no, lanza un error.
function validarVistaCambio(vista, pedido) {
  const monto = valor => (typeof valor === 'string' || typeof valor === 'number') &&
    /^\d+(?:\.\d{1,2})?$/.test(String(valor)) && Number.isFinite(Number(valor));
  if (!vista || String(vista.reserva_id) !== String(pedido.reserva_id) ||
      vista.nuevo?.ingreso !== pedido.ingreso || vista.nuevo?.egreso !== pedido.egreso ||
      !['extender', 'reducir', 'correr'].includes(vista.tipo) ||
      ![vista.nuevo.importe_total, vista.a_pagar_ahora, vista.retencion, vista.devolucion, vista.saldo_nuevo].every(monto) ||
      Number(vista.devolucion) !== 0 ||
      typeof vista.se_paga_ahora !== 'boolean' || vista.se_paga_ahora !== (Number(vista.a_pagar_ahora) > 0)) {
    throw new Error('No pudimos verificar la cotización para esas fechas.');
  }
  return vista;
}

// Si dos cotizaciones dicen lo mismo (al confirmar se vuelve a cotizar: si cambió algo, se muestra de nuevo).
function mismaCotizacionCambio(a, b) {
  return a.tipo === b.tipo && a.nuevo.ingreso === b.nuevo.ingreso && a.nuevo.egreso === b.nuevo.egreso &&
    a.nuevo.fecha_cobro === b.nuevo.fecha_cobro && Number(a.nuevo.importe_total) === Number(b.nuevo.importe_total) &&
    ['a_pagar_ahora', 'retencion', 'devolucion', 'saldo_nuevo'].every(campo => Number(a[campo]) === Number(b[campo]));
}

// Qué hacer después de confirmar: {pagoId} si hay que pagar en el momento, {aplicado: true} si ya quedó.
function resultadoCambioFechas(codigo, datos, reservaId) {
  const pagoId = datos?.reserva_pago?.id;
  if (codigo === 201 && datos?.cambio?.estado === 'pendiente_pago' &&
      /^[1-9]\d*$/.test(String(pagoId)) && Number.isSafeInteger(Number(pagoId)) && String(pagoId) !== String(reservaId)) {
    return { pagoId: String(pagoId) };
  }
  if (codigo === 200 && datos?.cambio?.estado === 'aplicado') {
    return { aplicado: true };
  }
  throw new Error('No pudimos verificar el resultado del cambio.');
}

// ---------- la explicación de una cotización (la usan Mis reservas y la ayuda, vistas/ayuda/cambio-de-fechas.html) ----------

const TITULOS_DEL_CAMBIO = { extender: 'Extendés tu estadía', reducir: 'Acortás tu estadía', correr: 'Movés tu estadía' };

// Si un monto del back ("12.50") es mayor que cero
function hayMonto(valor) {
  return Number(valor) > 0;
}

// Las noches entre dos fechas "AAAA-MM-DD" (el egreso no es una noche)
function nochesEntre(ingreso, egreso) {
  return Math.round((Date.parse(`${egreso}T12:00:00Z`) - Date.parse(`${ingreso}T12:00:00Z`)) / 86400000);
}

// La fecha hasta la que se paga el saldo de una reserva grupal: la fecha de cobro más temprana de las unidades que
// todavía lo deben (decisión #79 del back). Las canceladas y las que ya lo pagaron no cuentan.
// reserva: la unidad que cambia; vista: su cotización (null = cómo está hoy); reservas: las de GET /reservas/mias.
// Devuelve "AAAA-MM-DD", o null si no es grupal o si en el grupo ya no se debe saldo.
function fechaCobroDelGrupo(reserva, vista, reservas = []) {
  if (!reserva?.grupo) return null;
  const fechas = reservas
    .filter(otra => otra.grupo?.id === reserva.grupo.id && String(otra.id) !== String(reserva.id) &&
      otra.estado === 'confirmada' && hayMonto(otra.saldo))
    .map(otra => otra.fecha_cobro).filter(Boolean);
  const debe = vista ? hayMonto(vista.saldo_nuevo) : hayMonto(reserva.saldo);
  const propia = vista ? vista.nuevo.fecha_cobro : reserva.fecha_cobro;
  if (debe && propia) fechas.push(propia);
  return fechas.sort()[0] ?? null;
}

// Arma, en palabras, qué pasa con un cambio: lo de antes y lo de después, la cuenta y una explicación.
// No toca la página (se prueba con Node). Devuelve
// { titulo, comparacion: [{etiqueta, antes, despues}], cuenta: [{clave, etiqueta, monto, ayuda?}], explicacion, grupal }.
function explicacionCambio(vista, reserva = {}, reservas = []) {
  // si la cotización no trae cómo estaba la reserva, sale de la reserva misma (las mismas fechas y el mismo total)
  const anterior = vista.anterior ?? {
    ingreso: reserva.ingreso, egreso: reserva.egreso, noches: reserva.noches,
    importe_total: reserva.importe_total, fecha_cobro: reserva.fecha_cobro,
  };
  const nuevo = { ...vista.nuevo, noches: vista.nuevo.noches ?? nochesEntre(vista.nuevo.ingreso, vista.nuevo.egreso) };
  const noches = cantidad => `${cantidad} ${Number(cantidad) === 1 ? 'noche' : 'noches'}`;
  const rango = (ingreso, egreso) => `Del ${formatearFecha(ingreso)} al ${formatearFecha(egreso)}`;
  const debiaSaldo = hayMonto(reserva.saldo);
  const quedaSaldo = hayMonto(vista.saldo_nuevo);

  const comparacion = [
    { etiqueta: 'Fechas', antes: rango(anterior.ingreso, anterior.egreso), despues: rango(nuevo.ingreso, nuevo.egreso) },
    { etiqueta: 'Noches', antes: noches(anterior.noches), despues: noches(nuevo.noches) },
    {
      etiqueta: 'Total de la estadía', antes: formatearPrecio(anterior.importe_total),
      despues: formatearPrecio(nuevo.importe_total) +
        (nuevo.porcentaje_descuento ? ` (con ${Number(nuevo.porcentaje_descuento).toLocaleString('es-AR')} % de descuento por estadía larga)` : ''),
    },
  ];
  // la fecha de cobro solo importa si hay (o había) un saldo que pagar
  if (debiaSaldo || quedaSaldo) {
    comparacion.push({
      etiqueta: 'Fecha de cobro del saldo',
      antes: anterior.fecha_cobro && debiaSaldo ? formatearFecha(anterior.fecha_cobro) : '—',
      despues: quedaSaldo ? formatearFecha(nuevo.fecha_cobro) : '—',
    });
  }

  const cuenta = [{ clave: 'pagado', etiqueta: 'Ya pagaste', monto: formatearPrecio(vista.pagado ?? 0) }];
  // con menos noches se aplica la política de cancelación sobre la seña (decisión #84 del back)
  const acorta = Number(nuevo.noches) < Number(anterior.noches);
  if (acorta || hayMonto(vista.retencion)) {
    cuenta.push({
      clave: 'retencion', etiqueta: 'Se retiene por acortar la estadía', monto: formatearPrecio(vista.retencion),
      ayuda: 'Es el porcentaje de tu seña que fija la política de cancelación, como si cancelaras. Nunca más de lo que te ahorrás.',
    });
  }
  cuenta.push(
    { clave: 'a_pagar_ahora', etiqueta: 'Pagás ahora', monto: formatearPrecio(vista.a_pagar_ahora) },
    { clave: 'saldo_nuevo', etiqueta: 'Saldo que te queda', monto: formatearPrecio(vista.saldo_nuevo) },
  );

  const fechaGrupo = fechaCobroDelGrupo(reserva, vista, reservas);
  const partes = [];
  const diferencia = Number(vista.diferencia ?? (Number(nuevo.importe_total) - Number(anterior.importe_total)));
  if (diferencia > 0) partes.push(`El total sube ${formatearPrecio(diferencia)}.`);
  if (diferencia < 0) {
    partes.push(`El total baja ${formatearPrecio(-diferencia)}` +
      (hayMonto(vista.retencion) ? `; por acortar la estadía se retienen ${formatearPrecio(vista.retencion)} de tu seña.` : '.'));
  }
  if (vista.se_paga_ahora) {
    partes.push(`Al confirmar vas a pagar ${formatearPrecio(vista.a_pagar_ahora)} en el momento` +
      (debiaSaldo ? ', que incluye el saldo que te faltaba pagar' : '') +
      '. Tenés 10 minutos: si no lo pagás, tu reserva sigue con las fechas de ahora.');
  } else if (quedaSaldo) {
    partes.push(`No pagás nada ahora. Te queda un saldo de ${formatearPrecio(vista.saldo_nuevo)}` +
      (fechaGrupo ? ', que se paga junto con el resto de la reserva grupal.' : `, que se paga hasta el ${formatearFecha(nuevo.fecha_cobro)} a las 23:59.`));
  } else {
    partes.push('No pagás nada ahora y no te queda saldo: la reserva queda paga.');
  }

  let grupal = null;
  if (reserva.grupo) {
    const fechaAntes = fechaCobroDelGrupo(reserva, null, reservas);
    grupal = fechaGrupo === null
      ? 'Esta unidad es parte de una reserva grupal y en el grupo ya no queda saldo por pagar.'
      : 'Esta unidad es parte de una reserva grupal: el saldo de todas las unidades se paga junto, en un solo pago, ' +
        `hasta el ${formatearFecha(fechaGrupo)} a las 23:59 (la fecha de cobro más temprana del grupo).` +
        (fechaAntes && fechaAntes !== fechaGrupo ? ` Con este cambio, esa fecha pasa del ${formatearFecha(fechaAntes)} al ${formatearFecha(fechaGrupo)}.` : '') +
        (vista.se_paga_ahora ? ' El saldo de esta unidad lo pagás ahora, con el cambio; el de las demás, en esa fecha.' : '') +
        ' Si no se paga a tiempo, se cancelan todas las unidades juntas.';
  }

  return {
    titulo: `${TITULOS_DEL_CAMBIO[vista.tipo]}: ` + (Number(anterior.noches) === Number(nuevo.noches)
      ? (Number(nuevo.noches) === 1 ? '1 noche, en otra fecha' : `las mismas ${nuevo.noches} noches`) :`de ${anterior.noches} a ${noches(nuevo.noches)}`),
    comparacion, cuenta, explicacion: partes.join(' '), grupal,
  };
}

// Dibuja la explicación de una cotización dentro de $contenedor (lo vacía antes). Todo va con textContent.
function dibujarCotizacionCambio(contenedor, explicacion) {
  const crear = (etiqueta, clase, texto) => {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto !== undefined) elemento.textContent = texto;
    return elemento;
  };
  const titulo = crear('p', 'cotizacion-titulo');
  titulo.append(crear('strong', '', explicacion.titulo));

  const tabla = crear('table', 'cotizacion-comparacion');
  const encabezado = crear('tr');
  encabezado.append(crear('td'), crear('th', '', 'Ahora'), crear('th', '', 'Con el cambio'));
  encabezado.querySelectorAll('th').forEach(celda => celda.setAttribute('scope', 'col'));
  const cabeza = crear('thead');
  cabeza.append(encabezado);
  const cuerpo = crear('tbody');
  for (const fila of explicacion.comparacion) {
    const tr = crear('tr');
    const th = crear('th', '', fila.etiqueta);
    th.setAttribute('scope', 'row');
    tr.append(th, crear('td', '', fila.antes), crear('td', '', fila.despues));
    cuerpo.append(tr);
  }
  tabla.append(cabeza, cuerpo);

  const cuenta = crear('dl', 'cotizacion-cuenta');
  for (const linea of explicacion.cuenta) {
    const fila = crear('div', `cotizacion-${linea.clave.replace(/_/g, '-')}`);
    fila.dataset.campo = linea.clave;
    const dt = crear('dt', '', linea.etiqueta);
    if (linea.ayuda) dt.append(crear('small', 'ayuda', linea.ayuda));
    fila.append(dt, crear('dd', '', linea.monto));
    cuenta.append(fila);
  }

  contenedor.replaceChildren(titulo, tabla, cuenta, crear('p', 'cotizacion-explicacion', explicacion.explicacion));
  if (explicacion.grupal) contenedor.append(crear('p', 'cotizacion-grupal', explicacion.grupal));
  contenedor.hidden = false;
}

// ---------- el formulario de Mis reservas ----------

// El formulario "Modificar fechas" de una reserva. $reservas: todas las de Mis reservas, para la fecha del saldo de
// una reserva grupal.
function formularioCambioFechas(reserva, reservas = []) {
  const panel = document.getElementById('formulario-cambio-fechas').content.firstElementChild.cloneNode(true);
  const form = panel.querySelector('form');
  const estado = panel.querySelector('[role=status]');
  const detalle = panel.querySelector('.cotizacion-cambio');
  const confirmar = panel.querySelector('button[type=button]');
  const { ingreso, egreso } = form.elements;
  ingreso.value = reserva.ingreso;
  egreso.value = reserva.egreso;
  let vista, ocupado = false;
  function invalidar() {
    vista = null; confirmar.hidden = true; estado.textContent = ''; detalle.hidden = true;
  }
  function bloquear(valor) {
    ocupado = valor;
    for (const control of form.elements) control.disabled = valor;
    confirmar.disabled = valor;
  }
  function mostrarCotizacion(cotizacion, aviso = '') {
    vista = cotizacion;
    dibujarCotizacionCambio(detalle, explicacionCambio(vista, reserva, reservas));
    estado.textContent = aviso + 'Revisá el detalle y confirmá si te sirve.';
    confirmar.textContent = vista.se_paga_ahora ? 'Confirmar y pasar al pago' : 'Confirmar cambio';
    confirmar.hidden = false;
  }
  function ofrecerActualizacion() {
    const enlace = document.createElement('a');
    enlace.href = 'mis-reservas.html'; enlace.textContent = 'Actualizar Mis reservas';
    estado.append(document.createTextNode(' '), enlace);
  }
  form.addEventListener('input', invalidar);
  form.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (ocupado) return;
    invalidar();
    if (!ingreso.value || !egreso.value || ingreso.value >= egreso.value ||
        (ingreso.value === reserva.ingreso && egreso.value === reserva.egreso)) {
      estado.textContent = 'Elegí fechas nuevas con el egreso posterior al ingreso.';
      return;
    }
    const pedido = { reserva_id: reserva.id, ingreso: ingreso.value, egreso: egreso.value };
    bloquear(true);
    try {
      const respuesta = await pedirCambioFechas('cotizar', pedido);
      mostrarCotizacion(validarVistaCambio(respuesta.datos, pedido));
    } catch (error) { estado.textContent = error.message; }
    finally { bloquear(false); }
  });
  confirmar.addEventListener('click', async () => {
    if (ocupado || !vista) return;
    bloquear(true);
    let enviado = false;
    const pedido = { reserva_id: reserva.id, ingreso: vista.nuevo.ingreso, egreso: vista.nuevo.egreso };
    try {
      const respuesta = await pedirCambioFechas('cotizar', pedido);
      const actual = validarVistaCambio(respuesta.datos, pedido);
      if (!mismaCotizacionCambio(vista, actual)) {
        mostrarCotizacion(actual, 'La cotización cambió. Revisá los importes y confirmá nuevamente. ');
        return;
      }
      enviado = true;
      const cambio = await pedirCambioFechas('confirmar', pedido);
      const resultado = resultadoCambioFechas(cambio.codigo, cambio.datos, reserva.id);
      if (resultado.pagoId) {
        window.location.assign('pagar.html?tipo=sena&reserva_id=' + encodeURIComponent(resultado.pagoId));
      } else {
        estado.textContent = 'Cambio aplicado. Las nuevas fechas ya están confirmadas.';
        confirmar.hidden = true;
        detalle.hidden = true;
        ofrecerActualizacion();
      }
    } catch (error) {
      estado.textContent = error.message + (enviado ? ' Revisá el estado antes de volver a intentar.' : '');
      if (enviado) ofrecerActualizacion();
    } finally {
      // Una respuesta perdida al POST exige consultar el estado antes de repetir la operación económica.
      if (!enviado) bloquear(false);
    }
  });
  return panel;
}

// En la tarjeta de una reserva: el aviso del cambio que espera el pago, o el formulario para pedir uno.
// $reservas: todas las de Mis reservas (para la fecha del saldo de una reserva grupal).
function mostrarCambioDeFechas(reserva, contenedor, reservas = []) {
  const pendiente = reserva.cambio_pendiente;
  if (pendiente) {
    const aviso = document.createElement('p');
    aviso.textContent = 'Cambio de fechas pendiente de pago. Tus fechas actuales se mantienen hasta confirmar el pago.';
    const id = String(pendiente.reserva_pago_id);
    if (/^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) && id !== String(reserva.id)) {
      const enlace = document.createElement('a');
      enlace.href = 'pagar.html?tipo=sena&reserva_id=' + encodeURIComponent(id);
      enlace.textContent = 'Pagar el cambio';
      aviso.append(document.createTextNode(' '), enlace);
    }
    contenedor.append(aviso);
  } else if (reserva.puede_cambiar_fechas === true) {
    contenedor.append(formularioCambioFechas(reserva, reservas));
  }
}

if (typeof module !== 'undefined') {
  module.exports = { validarVistaCambio, mismaCotizacionCambio, resultadoCambioFechas, fechaCobroDelGrupo, explicacionCambio };
}
