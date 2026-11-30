// RF-27: contrato de docs/api/cambio-de-fechas.md del backend.
async function pedirCambioFechas(accion, datos) {
  const cotizar = accion === 'cotizar';
  const { respuesta, resultado } = await pedirAlBack('/reservas/cambio-fechas' +
    (cotizar ? '?' + new URLSearchParams(datos) : ''), cotizar ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
    });
  if (!respuesta.ok) throw new Error(resultado?.error || 'No se pudo procesar el cambio de fechas.');
  return { codigo: respuesta.status, datos: resultado };
}

function validarVistaCambio(vista, pedido) {
  const monto = valor => (typeof valor === 'string' || typeof valor === 'number') &&
    /^\d+(?:\.\d{1,2})?$/.test(String(valor)) && Number.isFinite(Number(valor));
  if (!vista || String(vista.reserva_id) !== String(pedido.reserva_id) ||
      vista.nuevo?.ingreso !== pedido.ingreso || vista.nuevo?.egreso !== pedido.egreso ||
      !['extender', 'reducir', 'correr'].includes(vista.tipo) ||
      ![vista.nuevo.importe_total, vista.a_pagar_ahora, vista.retencion, vista.devolucion, vista.saldo_nuevo].every(monto) ||
      typeof vista.se_paga_ahora !== 'boolean' || vista.se_paga_ahora !== (Number(vista.a_pagar_ahora) > 0)) {
    throw new Error('No pudimos verificar la cotización para esas fechas.');
  }
  return vista;
}

function mismaCotizacionCambio(a, b) {
  return a.tipo === b.tipo && a.nuevo.ingreso === b.nuevo.ingreso && a.nuevo.egreso === b.nuevo.egreso &&
    a.nuevo.fecha_cobro === b.nuevo.fecha_cobro && Number(a.nuevo.importe_total) === Number(b.nuevo.importe_total) &&
    ['a_pagar_ahora', 'retencion', 'devolucion', 'saldo_nuevo'].every(campo => Number(a[campo]) === Number(b[campo]));
}

function resultadoCambioFechas(codigo, datos, reservaId) {
  const pagoId = datos?.reserva_pago?.id;
  if (codigo === 201 && datos?.cambio?.estado === 'pendiente_pago' &&
      /^[1-9]\d*$/.test(String(pagoId)) && Number.isSafeInteger(Number(pagoId)) && String(pagoId) !== String(reservaId)) {
    return { pagoId: String(pagoId) };
  }
  if (codigo === 200 && datos?.cambio?.estado === 'aplicado') {
    return { aplicado: true, devolucionPendiente: Boolean(datos.devolucion && datos.devolucion.estado !== 'confirmada') };
  }
  throw new Error('No pudimos verificar el resultado del cambio.');
}

function formularioCambioFechas(reserva) {
  const panel = document.getElementById('formulario-cambio-fechas').content.firstElementChild.cloneNode(true);
  const form = panel.querySelector('form');
  const estado = panel.querySelector('[role=status]');
  const confirmar = panel.querySelector('button[type=button]');
  const { ingreso, egreso } = form.elements;
  ingreso.value = reserva.ingreso;
  egreso.value = reserva.egreso;
  let vista, ocupado = false;
  function invalidar() {
    vista = null; confirmar.hidden = true; estado.textContent = '';
  }
  function bloquear(valor) {
    ocupado = valor;
    for (const control of form.elements) control.disabled = valor;
    confirmar.disabled = valor;
  }
  function mostrarCotizacion(cotizacion, aviso = '') {
    vista = cotizacion;
    estado.textContent = aviso + 'Del ' + formatearFecha(vista.nuevo.ingreso) + ' al ' + formatearFecha(vista.nuevo.egreso) +
      ' · Total nuevo: ' + formatearPrecio(vista.nuevo.importe_total) +
      ' · A pagar ahora: ' + formatearPrecio(vista.a_pagar_ahora) +
      ' · Saldo nuevo: ' + formatearPrecio(vista.saldo_nuevo) +
      ' · Retención: ' + formatearPrecio(vista.retencion) + ' · A devolver: ' + formatearPrecio(vista.devolucion) +
      (vista.nuevo.fecha_cobro ? ' · Fecha de cobro: ' + formatearFecha(vista.nuevo.fecha_cobro) : '');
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
        estado.textContent = 'Cambio aplicado.' + (resultado.devolucionPendiente ? ' La devolución está pendiente de confirmación.' : '');
        confirmar.hidden = true;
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

function mostrarCambioDeFechas(reserva, contenedor) {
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
    contenedor.append(formularioCambioFechas(reserva));
  }
}

if (typeof module !== 'undefined') module.exports = { validarVistaCambio, mismaCotizacionCambio, resultadoCambioFechas };
