// Coordina la cotización, la firma y el registro del pago sin repetir transferencias.
// También paga una reserva grupal (US4.4) con ?grupo_id=: la seña o el saldo de todas sus unidades en una transacción
// (pagarSenaGrupal o pagarSaldoGrupal), con la misma pantalla y las mismas protecciones que una reserva.
const estadoDelPago = {
  reservaId: null, grupoId: null, tipo: null, usuario: null, reserva: null,
  cotizacion: null, billetera: null, pendiente: null, ocupado: false, completo: false, espera: false, temporizador: null, inicioConsulta: null, consultaAgotada: false, saliendo: false, conflicto: false, fallido: false,
};
const INTERVALO_CONSULTA_PAGO_MS = 3500;

// Centraliza el acceso a los elementos de esta pantalla.
function elementoPago(id) { return document.getElementById(id); }

// Permite elegir fechas nuevamente cuando venció la seña, sin reutilizar la reserva.
function mostrarRegresoAlAlojamiento() {
  const reserva = estadoDelPago.reserva;
  const expira = PagosModelo.vencimiento(reserva?.vence_en);
  const vencida = reserva?.estado === 'expirada' || (reserva?.estado === 'pendiente' && expira !== null && expira <= Date.now());
  const id = PagosModelo.identificador(reserva?.alojamiento?.id);
  const enlace = elementoPago('volver-alojamiento');
  enlace.hidden = !(estadoDelPago.tipo === 'sena' && vencida && id && !reserva.cambio_de_reserva_id);
  if (!enlace.hidden) enlace.href = `../alojamientos/detalle.html?id=${id}`;
}

// Identifica mensajes de la aplicación para distinguirlos de errores técnicos de la billetera.
function errorPantallaPago(mensaje) {
  return Object.assign(new Error(mensaje), { mensajeUsuario: mensaje });
}

// Conserva la reserva al volver a iniciar sesión, sin guardar credenciales.
function enlaceSesionPago() {
  const volver = estadoDelPago.grupoId
    ? `../reservas/pagar.html?grupo_id=${estadoDelPago.grupoId}&tipo=${estadoDelPago.tipo}`
    : `../reservas/pagar.html?reserva_id=${estadoDelPago.reservaId}&tipo=${estadoDelPago.tipo}`;
  return `../sesion/inicio-sesion.html?volver=${encodeURIComponent(volver)}`;
}

// Aísla la transacción pendiente por usuario, reserva y concepto.
function clavePagoPendiente() {
  const que = estadoDelPago.grupoId ? `grupo-${estadoDelPago.grupoId}` : estadoDelPago.reservaId;
  return `haylugar:pago:${estadoDelPago.usuario.id}:${que}:${estadoDelPago.tipo}`;
}

// Recupera exclusivamente un hash válido; el servidor siempre verifica su pertenencia.
function leerPagoPendiente() {
  const valor = sessionStorage.getItem(clavePagoPendiente());
  if (!valor) return null;
  let pendiente;
  try { pendiente = JSON.parse(valor); }
  catch { throw errorPantallaPago('No pudimos leer el pago guardado. Revisá tu transacción en MetaMask antes de volver a pagar.'); }
  if (pendiente?.estado === 'envio_incierto' && pendiente.red === 84532 && pendiente.simulado === false) return pendiente;
  if (!/^0x[0-9a-fA-F]{64}$/.test(pendiente?.hash) || !((pendiente?.red === 84532 && pendiente.simulado === false) || (pendiente?.red === 31337 && pendiente.simulado === true))) {
    throw errorPantallaPago('El identificador guardado no es válido. Revisá tu transacción en MetaMask antes de volver a pagar.');
  }
  return pendiente;
}

// Guarda antes de esperar la red para poder recuperar el pago tras una interrupción.
function guardarPagoPendiente(hash, datos = estadoDelPago.pendiente || estadoDelPago.cotizacion) {
  estadoDelPago.pendiente = { hash, red: datos.red, simulado: datos.simulado };
  mostrarTransaccionPago();
  try { sessionStorage.setItem(clavePagoPendiente(), JSON.stringify(estadoDelPago.pendiente)); }
  catch { throw errorPantallaPago('No pudimos guardar el identificador en este dispositivo. Copialo antes de cerrar esta página.'); }
}

// Comprueba la persistencia antes de pedir una firma.
function comprobarAlmacenamientoPago() {
  const clave = `${clavePagoPendiente()}:comprobacion`;
  try { sessionStorage.setItem(clave, '1'); sessionStorage.removeItem(clave); }
  catch { throw errorPantallaPago('Habilitá el almacenamiento de este sitio para recuperar la confirmación si se interrumpe el pago.'); }
}

// Presenta un enlace del explorador solamente para hashes validados.
function mostrarTransaccionPago() {
  const hash = estadoDelPago.pendiente?.hash;
  elementoPago('transaccion-pago').hidden = !hash;
  if (!hash) return;
  elementoPago('hash-pago').textContent = hash;
  elementoPago('enlace-transaccion').hidden = estadoDelPago.pendiente.simulado;
  elementoPago('enlace-transaccion').href = `https://sepolia.basescan.org/tx/${hash}`;
}

// Marca el paso actual y anuncia su estado sin depender del color.
function mostrarPasoPago(paso, texto) {
  ['firma', 'red', 'registro'].forEach((nombre, indice) => {
    const item = elementoPago(`paso-${nombre}`);
    item.classList.toggle('paso-completo', indice < paso);
    if (indice === paso) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  elementoPago('estado-pago').textContent = texto;
}

// Ofrece reintentar la confirmación cuando ya existe un envío.
function actualizarBotonPago() {
  const boton = elementoPago('boton-pagar');
  const incierto = estadoDelPago.pendiente?.estado === 'envio_incierto';
  boton.hidden = estadoDelPago.completo || incierto || estadoDelPago.conflicto;
  elementoPago('recuperar-transaccion').hidden = !incierto;
  elementoPago('hash-recuperar').disabled = estadoDelPago.ocupado;
  elementoPago('boton-recuperar').disabled = estadoDelPago.ocupado;
  elementoPago('boton-reintentar').disabled = estadoDelPago.ocupado;
  boton.disabled = estadoDelPago.ocupado || estadoDelPago.espera || (!estadoDelPago.pendiente && !estadoDelPago.cotizacion && !estadoDelPago.fallido);
  boton.textContent = estadoDelPago.ocupado || estadoDelPago.espera ? 'Confirmando pago…'
    : estadoDelPago.consultaAgotada ? 'Volver a verificar'
    : estadoDelPago.pendiente ? 'Retomar confirmación'
    : estadoDelPago.fallido ? 'Pagar de nuevo'
    : estadoDelPago.cotizacion?.simulado ? 'Pagar (simulado)'
    : estadoDelPago.tipo === 'saldo' ? 'Pagar el saldo'
    : estadoDelPago.reserva?.cambio_de_reserva_id ? 'Pagar el cambio de fechas'
    : estadoDelPago.reserva?.extiende_reserva_id ? 'Pagar la extensión'
    : esPagoTotal(estadoDelPago.reserva) ? 'Pagar el total' : 'Pagar la seña';
}

// Traduce los errores HTTP y conserva el hash si la sesión vence.
async function consultarPago(ruta, opciones, devolverRespuesta = false) {
  let respuesta, resultado;
  try { ({ respuesta, resultado } = await pedirAlBack(ruta, opciones)); }
  catch { throw errorPantallaPago('No pudimos conectar con el servicio de pagos. Revisá la conexión y volvé a intentar.'); }
  if (!respuesta.ok) {
    if (respuesta.status === 401) {
      const enlace = elementoPago('sesion-pago');
      enlace.href = enlaceSesionPago();
      enlace.hidden = false;
    }
    const mensaje = resultado?.error || (respuesta.status === 404 || respuesta.status === 503
      ? 'El pago todavía no está disponible para esta reserva. Volvé a intentarlo más tarde desde Mis reservas.'
      : 'No pudimos consultar el pago. Volvé a intentar.');
    throw Object.assign(errorPantallaPago(mensaje), { status: respuesta.status });
  }
  return devolverRespuesta ? { respuesta, resultado } : resultado;
}

// Valida una cotización nueva; el navegador no decide cuánto cobrar.
async function consultarCotizacionPago() {
  if (estadoDelPago.grupoId) {
    const grupal = await consultarPago(`/pagos/grupo/${estadoDelPago.tipo}?grupo_id=${estadoDelPago.grupoId}`);
    return PagosModelo.normalizarCotizacionGrupal(grupal, { grupoId: estadoDelPago.grupoId, tipo: estadoDelPago.tipo });
  }
  const resultado = await consultarPago(`/pagos/${estadoDelPago.tipo}?reserva_id=${estadoDelPago.reservaId}`);
  return PagosModelo.normalizarCotizacion(resultado, { reservaId: estadoDelPago.reservaId, tipo: estadoDelPago.tipo });
}

// Muestra las fechas usando la convención local de reservas.
function fechaVisiblePago(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return 'No informada';
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${fecha}T12:00:00`));
}

// Renderiza el resumen autorizado obtenido de las reservas de la sesión.
function mostrarResumenPago() {
  const reserva = estadoDelPago.reserva;
  elementoPago('contenido-pago').hidden = false;
  elementoPago('numero-reserva').textContent = reserva.cambio_de_reserva_id ? `Cambio de fechas · Reserva ${reserva.cambio_de_reserva_id}` : reserva.grupo
    ? `Reserva grupal · ${reserva.unidades.join(', ')}`
    : `Reserva ${reserva.id}`;
  elementoPago('nombre-alojamiento').textContent = reserva.alojamiento?.nombre || 'Tu alojamiento';
  elementoPago('lugar-reserva').textContent = [reserva.alojamiento?.localidad, reserva.alojamiento?.provincia].filter(Boolean).join(', ');
  // los horarios de la unidad, si el back los manda: a qué hora entra y hasta cuándo se queda
  const horarios = HorariosModelo.resumen(reserva.alojamiento);
  elementoPago('horarios-reserva').textContent = horarios ?? '';
  elementoPago('horarios-reserva').hidden = horarios === null;
  elementoPago('ingreso-reserva').textContent = fechaVisiblePago(reserva.ingreso);
  elementoPago('egreso-reserva').textContent = fechaVisiblePago(reserva.egreso);
  elementoPago('personas-reserva').textContent = `${reserva.noches} ${reserva.noches === 1 ? 'noche' : 'noches'} · ${reserva.personas} ${reserva.personas === 1 ? 'huésped' : 'huéspedes'}`;
  elementoPago('total-reserva').textContent = formatearPrecio(reserva.importe_total);
  elementoPago('sena-reserva').textContent = formatearPrecio(reserva.importe_sena);
  // Una extensión se paga entera (sin seña ni saldo) y se liquida apenas se paga, porque el ingreso ya se registró (#70, #71)
  const esExtension = Boolean(reserva.extiende_reserva_id);
  elementoPago('etiqueta-total-reserva').textContent = reserva.cambio_de_reserva_id ? 'Importe a pagar por el cambio' : esExtension ? 'Total de la extensión' : 'Total de la estadía';
  // Reservando con 5 días o menos se paga el total al reservar (#75 del back): no hay una seña aparte que mostrar
  elementoPago('fila-sena-reserva').hidden = Boolean(reserva.cambio_de_reserva_id) || esExtension || esPagoTotal(reserva);
  elementoPago('destino-pago-guia').textContent = esExtension
    ? 'Como ya registraron tu ingreso, el pago le llega al propietario apenas se confirma.'
    : 'Tu plata queda guardada en el contrato hasta que registren tu ingreso.';
}

// Si la seña de la reserva es el total (reservó con 5 días o menos, #75 del back): la regla está en PagosModelo,
// la misma que usa Mis reservas
function esPagoTotal(reserva) {
  return PagosModelo.esPagoTotal(reserva);
}

// Presenta pesos, ETH exacto y tipo de cambio del servidor antes de firmar.
function mostrarCotizacionPago() {
  const pago = estadoDelPago.cotizacion;
  elementoPago('cotizacion-pago').hidden = !pago;
  if (!pago) return;
  const esExtension = Boolean(estadoDelPago.reserva?.extiende_reserva_id);
  const esCambio = Boolean(estadoDelPago.reserva?.cambio_de_reserva_id);
  elementoPago('concepto-pago').textContent = esCambio ? 'Cambio de fechas a pagar' : pago.tipo === 'saldo' ? 'Saldo a pagar' : esExtension ? 'Extensión a pagar'
    : esPagoTotal(estadoDelPago.reserva) ? 'Total a pagar' : 'Seña a pagar';
  elementoPago('monto-pesos').textContent = formatearPrecio(pago.monto_pesos);
  elementoPago('monto-eth').textContent = `${PagosModelo.formatearEth(pago.monto_wei)} ETH de prueba`;
  elementoPago('cambio-pago').textContent = `Conversión de prueba: 1 ETH = ${formatearPrecio(pago.pesos_por_eth)}.${pago.simulado ? ' No se transfieren fondos.' : ' El costo de la red se suma en MetaMask.'}`;
  mostrarModalidadPago(pago);
  const plazo = pago.tipo === 'sena' ? pago.vence_en : pago.fecha_cobro ?? estadoDelPago.reserva.fecha_cobro;
  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(plazo || '');
  const fecha = plazo && new Date(soloFecha ? `${plazo}T12:00:00-03:00` : plazo);
  elementoPago('plazo-pago').hidden = !fecha || Number.isNaN(fecha.getTime());
  if (!elementoPago('plazo-pago').hidden) {
    const formato = { dateStyle: 'medium', timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23' };
    if (!soloFecha) formato.timeStyle = 'short';
    const texto = new Intl.DateTimeFormat('es-AR', formato).format(fecha);
    const vencido = pago.tipo === 'saldo' && (pago.vencido || PagosModelo.saldoVencido(plazo));
    // El saldo se paga hasta las 23:59 de la fecha de cobro, sin días de gracia (#75 del back)
    elementoPago('plazo-pago').textContent = vencido
      ? `El plazo del saldo venció el ${texto}: la reserva se cancela sola.`
      : pago.tipo === 'saldo'
        ? `Pagá el saldo hasta el ${texto}, a las 23:59 (hora argentina).`
        : `${esCambio ? 'Pagá el cambio antes del' : esExtension ? 'Pagá la extensión antes del'
          : esPagoTotal(estadoDelPago.reserva) ? 'Pagá el total antes del' : 'Pagá la seña antes del'} ${texto}${soloFecha ? '.' : ' (hora argentina).'}`;
  }
  if (pago.tipo === 'sena') iniciarCuentaPago();
}

// La cuenta regresiva para pagar la seña (o la extensión): "Te quedan 09:42". Si llega a cero sin un pago en camino,
// la reserva ya expiró (el back también la ve así): se saca el botón de pagar y se ofrece volver al alojamiento.
// Un pago ya enviado se sigue confirmando: el back decide si llegó a tiempo.
let relojCuentaPago = null;
function actualizarCuentaPago() {
  const nodo = elementoPago('cuenta-pago');
  const reserva = estadoDelPago.reserva;
  const restante = estadoDelPago.tipo === 'sena' && reserva?.estado === 'pendiente' && !estadoDelPago.completo
    ? PagosModelo.tiempoRestante(reserva.vence_en) : null;
  nodo.hidden = !restante;
  if (!restante) return;
  const que = reserva.cambio_de_reserva_id ? 'el cambio de fechas' : reserva.extiende_reserva_id ? 'la extensión'
    : esPagoTotal(reserva) ? 'el total' : 'la seña';
  if (restante.ms > 0) {
    nodo.textContent = `Te quedan ${restante.texto} para pagar ${que}.`;
    return;
  }
  if (estadoDelPago.pendiente || estadoDelPago.ocupado || estadoDelPago.espera) {
    nodo.textContent = 'Se cumplió el plazo: estamos confirmando el pago que ya enviaste.';
    return;
  }
  reserva.estado = 'expirada';
  estadoDelPago.cotizacion = null;
  nodo.hidden = true;
  elementoPago('cotizacion-pago').hidden = true;
  elementoPago('error-pago').textContent = `Se venció el plazo para pagar ${que}: la reserva expiró y las fechas se liberaron.`;
  mostrarRegresoAlAlojamiento();
  actualizarBotonPago();
}
// Arranca el reloj de la cuenta regresiva una sola vez (en los tests no hay setInterval: ahí se llama a mano)
function iniciarCuentaPago() {
  actualizarCuentaPago();
  if (relojCuentaPago === null && typeof setInterval === 'function') relojCuentaPago = setInterval(actualizarCuentaPago, 1000);
}

// Carga viem solamente al iniciar o recuperar un pago.
async function obtenerBilleteraPago() {
  if (!estadoDelPago.billetera) {
    const { crearBilletera } = await import('./billetera.js');
    estadoDelPago.billetera = crearBilletera();
  }
  return estadoDelPago.billetera;
}

// Adapta las instrucciones a la modalidad explícita del backend.
function mostrarModalidadPago(pago) {
  const simulado = pago.simulado;
  elementoPago('modalidad-pago').textContent = simulado ? 'Pago simulado' : 'Pago en Base Sepolia';
  elementoPago('ayuda-modalidad').textContent = simulado
    ? 'Esta prueba registra el pago de tu reserva sin mover dinero ni conectar una billetera.'
    : 'Usamos ETH de prueba en Base Sepolia. Necesitás cubrir el importe y el costo de la transacción.';
  elementoPago('titulo-paso-firma').textContent = simulado ? 'Iniciá el pago simulado' : 'Confirmá en MetaMask';
  elementoPago('ayuda-paso-firma').textContent = simulado ? 'No necesitás MetaMask ni cambiar de red.' : 'Conectá tu billetera y autorizá el importe.';
  elementoPago('ayuda-paso-red').textContent = simulado ? 'Consultamos el resultado de la simulación.' : 'Verificamos tu transacción en Base Sepolia.';
}

// Genera un identificador único aceptado por el verificador de prueba.
function crearHashSimulado() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const hash = Array.from(bytes, valor => valor.toString(16).padStart(2, '0')).join('');
  // El verificador reserva dead para fallos y 0000 para pendiente permanente.
  return `0x${hash.slice(0, -4)}0001`;
}

// Detiene la consulta programada al salir o ante una respuesta terminal.
function detenerConsultaPago() {
  if (estadoDelPago.temporizador !== null) clearTimeout(estadoDelPago.temporizador);
  estadoDelPago.temporizador = null;
  estadoDelPago.espera = false;
}

// La pausa conserva el hash; una acción explícita inicia otro período de consulta, nunca otro pago.
function pausarVerificacionPago() {
  detenerConsultaPago();
  estadoDelPago.consultaAgotada = true;
  elementoPago('aviso-pago').textContent = 'Pasaron 2 minutos. Guardamos el identificador: podés volver a verificar sin pagar otra vez.';
  actualizarBotonPago();
}

// El backend es la autoridad de confirmación tanto en simulación como en blockchain.
async function confirmarPagoEnviado() {
  mostrarPasoPago(2, 'Registrando y verificando el pago…');
  const grupal = Boolean(estadoDelPago.grupoId);
  const { respuesta, resultado } = await consultarPago(grupal ? '/pagos/grupo/confirmar' : '/pagos/confirmar', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(grupal ? { grupo_id: estadoDelPago.grupoId } : { reserva_id: estadoDelPago.reservaId }),
      tipo: estadoDelPago.tipo, tx_hash: estadoDelPago.pendiente.hash,
    }),
  }, true);
  if (respuesta.status === 202) {
    const mensaje = resultado?.mensaje || 'La transacción todavía no se confirmó.';
    mostrarPasoPago(1, mensaje);
    const restante = 120000 - (Date.now() - estadoDelPago.inicioConsulta);
    if (restante <= 0) { pausarVerificacionPago(); return; }
    if (estadoDelPago.saliendo) return;
    estadoDelPago.espera = true;
    elementoPago('aviso-pago').textContent = 'Consultamos automáticamente durante un máximo de 2 minutos. No hace falta pagar otra vez.';
    estadoDelPago.temporizador = setTimeout(() => {
      estadoDelPago.espera = false;
      estadoDelPago.temporizador = null;
      if (Date.now() - estadoDelPago.inicioConsulta >= 120000) { pausarVerificacionPago(); return; }
      return pagarReserva();
    }, Math.min(INTERVALO_CONSULTA_PAGO_MS, restante));
    return;
  }
  if (respuesta.status !== 200) throw errorPantallaPago('No pudimos verificar el resultado. Retomá la confirmación.');
  estadoDelPago.completo = true;
  detenerConsultaPago();
  try { sessionStorage.removeItem(clavePagoPendiente()); } catch { /* El backend ya registró el pago. */ }
  mostrarPasoPago(3, estadoDelPago.reserva.cambio_de_reserva_id
    ? 'Pago del cambio registrado. Revisá las fechas actualizadas en Mis reservas.'
    : estadoDelPago.tipo === 'sena'
      ? (esPagoTotal(estadoDelPago.reserva) ? 'Pago registrado. Tu reserva está confirmada y paga.' : 'Seña registrada. Tu reserva está confirmada.')
      : 'Saldo registrado. Tu pago está completo.');
  elementoPago('aviso-pago').textContent = resultado?.ok || 'Pago registrado correctamente.';
  elementoPago('ayuda-transaccion').textContent = estadoDelPago.pendiente.simulado ? 'Este identificador corresponde a la simulación; no existe una transacción en blockchain.' : 'Podés consultar el comprobante de la transacción en BaseScan.';
  elementoPago('volver-confirmado').hidden = false;
  elementoPago('volver-confirmado').focus();
}

// Compara importes y destino para que cualquier cambio se revise antes de la firma.
function mismaCotizacionPago(anterior, nueva) {
  const unidades = cotizacion => (cotizacion?.reservas ?? []).map(r => `${r.reserva_id}:${r.monto_wei}`).join(',');
  return ['monto_wei', 'monto_pesos', 'pesos_por_eth', 'contrato', 'funcion', 'simulado', 'red', 'tipo', 'reserva_id', 'grupo_id']
    .every(campo => anterior?.[campo] === nueva[campo]) && unidades(anterior) === unidades(nueva);
}

// Ejecuta un único envío o retoma el existente, incluso después de recargar.
async function ejecutarPago() {
  estadoDelPago.pendiente = leerPagoPendiente() || estadoDelPago.pendiente;
  if (estadoDelPago.pendiente?.estado === 'envio_incierto') {
    throw errorPantallaPago('No sabemos si MetaMask envió el pago. Revisá su actividad y recuperá el identificador antes de continuar.');
  }
  if (!estadoDelPago.pendiente) {
    comprobarAlmacenamientoPago();
    const anterior = estadoDelPago.cotizacion;
    estadoDelPago.cotizacion = null;
    const nueva = await consultarCotizacionPago();
    estadoDelPago.cotizacion = nueva;
    mostrarCotizacionPago();
    if (!mismaCotizacionPago(anterior, nueva)) {
      throw errorPantallaPago('Los datos del pago cambiaron. Revisá el importe actualizado y volvé a confirmar.');
    }
    const expira = PagosModelo.vencimiento(nueva.vence_en);
    if (expira !== null && expira <= Date.now()) throw Object.assign(errorPantallaPago('Venció el plazo para pagar. Volvé a Mis reservas.'), {status: 409});
    let hash;
    if (nueva.simulado) {
      mostrarPasoPago(0, 'Iniciando el pago simulado…');
      hash = crearHashSimulado();
    } else {
      const billetera = await obtenerBilleteraPago();
      mostrarPasoPago(0, 'Conectá tu billetera y confirmá el pago en MetaMask.');
      const cuenta = await billetera.conectar();
      elementoPago('billetera-pago').textContent = `Billetera: ${cuenta.slice(0, 6)}…${cuenta.slice(-4)}`;
      hash = await billetera.enviarPago(nueva);
    }
    estadoDelPago.fallido = false;
    estadoDelPago.inicioConsulta = Date.now();
    guardarPagoPendiente(hash, nueva);
  }
  mostrarTransaccionPago();
  await confirmarPagoEnviado();
}

// Bloquea dobles clics y coordina pestañas cuando Web Locks está disponible.
async function pagarReserva() {
  if (estadoDelPago.ocupado || estadoDelPago.completo || estadoDelPago.espera || estadoDelPago.conflicto) return;
  if (estadoDelPago.inicioConsulta === null || estadoDelPago.consultaAgotada) estadoDelPago.inicioConsulta = Date.now();
  estadoDelPago.consultaAgotada = false;
  estadoDelPago.ocupado = true;
  elementoPago('error-pago').textContent = '';
  elementoPago('aviso-pago').textContent = '';
  actualizarBotonPago();
  try {
    if (navigator.locks?.request) {
      await navigator.locks.request(clavePagoPendiente(), { ifAvailable: true }, async bloqueo => {
        if (!bloqueo) throw errorPantallaPago('Ya hay un pago en curso en otra pestaña. Continuá allí o esperá su confirmación.');
        await ejecutarPago();
      });
    } else await ejecutarPago();
  } catch (error) {
    if (error.envioIncierto) {
      estadoDelPago.pendiente = { estado: 'envio_incierto', red: 84532, simulado: false };
      try { sessionStorage.setItem(clavePagoPendiente(), JSON.stringify(estadoDelPago.pendiente)); }
      catch { elementoPago('aviso-pago').textContent = 'Mantené esta página abierta mientras revisás la actividad en MetaMask.'; }
      mostrarPasoPago(1, 'El envío necesita revisión en MetaMask.');
    }
    detenerConsultaPago();
    if (error.status === 402 || (error.definitivo && ['TRANSACCION_FALLIDA', 'TRANSACCION_CANCELADA'].includes(error.codigo))) {
      try { sessionStorage.removeItem(clavePagoPendiente()); } catch { /* Reconciliar al volver a cargar si no puede borrarse. */ }
      estadoDelPago.pendiente = null;
      estadoDelPago.fallido = true;
      mostrarTransaccionPago();
      mostrarPasoPago(0, 'El pago fue rechazado. Podés iniciar otro intento.');
    }
    if (error.status === 409) {
      estadoDelPago.conflicto = true;
      mostrarRegresoAlAlojamiento();
      elementoPago('recargar-pago').hidden = false;
      mostrarPasoPago(1, 'Revisá el estado actualizado de tu reserva antes de continuar.');
    }
    const mensaje = error.mensajeUsuario || PagosModelo.mensajeErrorPago(error);
    elementoPago('error-pago').textContent = mensaje;
    if (estadoDelPago.pendiente?.hash && !estadoDelPago.conflicto) elementoPago('estado-pago').textContent = 'Transacción guardada. Podés retomar la confirmación sin volver a pagar.';
    elementoPago('error-pago').focus();
    if (!estadoDelPago.pendiente && !estadoDelPago.cotizacion) elementoPago('recargar-pago').hidden = false;
  } finally {
    estadoDelPago.ocupado = false;
    actualizarBotonPago();
  }
}

// Recupera un envío incierto con el hash que el huésped consulta en MetaMask.
async function recuperarTransaccionPago(evento) {
  evento.preventDefault();
  if (estadoDelPago.ocupado) return;
  const hash = elementoPago('hash-recuperar').value.trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) {
    elementoPago('error-pago').textContent = 'Copiá el identificador completo de la transacción desde MetaMask.';
    return;
  }
  try {
    guardarPagoPendiente(hash);
    await pagarReserva();
  } catch (error) {
    elementoPago('error-pago').textContent = error.mensajeUsuario || PagosModelo.mensajeErrorPago(error);
    actualizarBotonPago();
  }
}

// Cuando no sabemos si MetaMask envió el pago y el huésped no ve ninguno en su actividad, deja intentarlo de nuevo.
// Es seguro: si el primero sí había salido, la simulación de MetaMask o el contrato rechazan el segundo
// (SenaYaPagada / SaldoYaPagado), así que nunca se cobra dos veces.
async function reintentarPagoIncierto() {
  if (estadoDelPago.ocupado) return;
  try { sessionStorage.removeItem(clavePagoPendiente()); } catch { /* Si no se puede borrar, se vuelve a ofrecer al recargar. */ }
  estadoDelPago.pendiente = null;
  estadoDelPago.fallido = true;
  elementoPago('hash-recuperar').value = '';
  await pagarReserva();
}

// Autoriza al huésped y carga el resumen antes de ofrecer cualquier pago.
// RF-27 oculta la reserva de cobro de la lista y la incluye en cambio_pendiente.
// Solo reconstruimos el resumen; la autorización y el importe de la firma se vuelven a consultar al backend.
function pagoDeCambioPendiente(original, id) {
  const cambio = original.cambio_pendiente;
  if (!cambio || String(cambio.reserva_pago_id) !== id) return null;
  const fechaValida = valor => typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    Number.isFinite(Date.parse(valor)) && new Date(valor).toISOString().slice(0, 10) === valor;
  const monto = cambio.a_pagar;
  const vence = PagosModelo.vencimiento(cambio.vence_en);
  if (!PagosModelo.identificador(cambio.reserva_pago_id) || String(original.id) === id ||
      !fechaValida(cambio.ingreso) || !fechaValida(cambio.egreso) || cambio.ingreso >= cambio.egreso ||
      !['string', 'number'].includes(typeof monto) || !/^\d+(?:\.\d{1,2})?$/.test(String(monto)) ||
      !Number.isFinite(Number(monto)) || Number(monto) <= 0 || vence === null || Number.isNaN(vence)) {
    throw errorPantallaPago('No pudimos verificar el pago pendiente del cambio. Volvé a Mis reservas.');
  }
  return {
    id: cambio.reserva_pago_id, cambio_de_reserva_id: original.id,
    estado: 'pendiente', puede_pagar: true, vence_en: cambio.vence_en,
    ingreso: cambio.ingreso, egreso: cambio.egreso,
    noches: (Date.parse(cambio.egreso) - Date.parse(cambio.ingreso)) / 86400000,
    personas: original.personas, alojamiento: original.alojamiento,
    importe_total: monto, importe_sena: monto,
  };
}

async function cargarPaginaPago() {
  if (estadoDelPago.ocupado) return;
  detenerConsultaPago();
  estadoDelPago.conflicto = false;
  estadoDelPago.consultaAgotada = false;
  estadoDelPago.inicioConsulta = null;
  estadoDelPago.saliendo = false;
  estadoDelPago.fallido = false;
  estadoDelPago.ocupado = true;
  estadoDelPago.cotizacion = null;
  elementoPago('cotizacion-pago').hidden = true;
  elementoPago('error-pago').textContent = '';
  elementoPago('recargar-pago').hidden = true;
  elementoPago('volver-alojamiento').hidden = true;
  elementoPago('cargando-pago').hidden = false;
  actualizarBotonPago();
  try {
    const parametros = new URLSearchParams(window.location.search);
    const grupoId = parametros.get('grupo_id');
    const id = grupoId ? null : parametros.get('reserva_id');
    const tipo = parametros.get('tipo') || 'sena';
    if (!PagosModelo.identificador(grupoId ?? id) || !['sena', 'saldo'].includes(tipo)) throw errorPantallaPago('El enlace de pago no es válido. Abrí la reserva desde Mis reservas.');
    estadoDelPago.reservaId = id;
    estadoDelPago.grupoId = grupoId;
    estadoDelPago.tipo = tipo;
    estadoDelPago.usuario = await obtenerSesion();
    if (!estadoDelPago.usuario) { window.location.href = enlaceSesionPago(); return; }
    if (!tienePermiso(estadoDelPago.usuario.rol, 'huesped')) { window.location.href = '../errores/acceso-denegado.html'; return; }
    armarMenu(estadoDelPago.usuario.rol);
    document.body.hidden = false;
    elementoPago('titulo-pago').textContent = tipo === 'saldo' ? 'Pagá el saldo de tu reserva' : 'Confirmá tu reserva con la seña';
    const resultado = await consultarPago('/reservas/mias');
    const reservas = Array.isArray(resultado.reservas) ? resultado.reservas : [];
    if (grupoId) {
      // el grupo se muestra y se paga como una sola reserva: el resumen de sus unidades (GrupalModelo)
      const delGrupo = reservas.filter(reserva => String(reserva.grupo?.id) === grupoId);
      estadoDelPago.reserva = delGrupo.length ? GrupalModelo.resumen(delGrupo[0].grupo, delGrupo) : null;
      elementoPago('titulo-pago').textContent = tipo === 'saldo' ? 'Pagá el saldo de tu reserva grupal' : 'Confirmá tu reserva grupal con la seña';
    } else {
      estadoDelPago.reserva = reservas.find(reserva => String(reserva.id) === id);
    }
    if (!estadoDelPago.reserva && !grupoId) {
      for (const original of reservas) {
        const cambio = pagoDeCambioPendiente(original, id);
        if (cambio) {
          estadoDelPago.reserva = cambio;
          break;
        }
        const extension = original.extensiones?.find(reserva => String(reserva.id) === id);
        if (extension) {
          estadoDelPago.reserva = { ...extension, extiende_reserva_id: original.id, alojamiento: original.alojamiento };
          break;
        }
      }
    }
    if (!estadoDelPago.reserva) throw errorPantallaPago('No encontramos esta reserva en tu cuenta. Volvé a Mis reservas.');
    if (tipo === 'sena' && esPagoTotal(estadoDelPago.reserva)) {
      elementoPago('titulo-pago').textContent = 'Confirmá tu reserva pagando el total';
    }
    if (estadoDelPago.reserva.cambio_de_reserva_id) {
      if (tipo !== 'sena') throw errorPantallaPago('El cambio de fechas se paga en un solo pago. Abrilo desde Mis reservas.');
      elementoPago('titulo-pago').textContent = 'Pagar el cambio de fechas';
    }
    if (estadoDelPago.reserva.extiende_reserva_id) {
      if (tipo !== 'sena') throw errorPantallaPago('La extensión se paga entera en un solo pago. Abrila desde Mis reservas.');
      elementoPago('titulo-pago').textContent = 'Pagar la extensión';
    }
    mostrarResumenPago();
    estadoDelPago.pendiente = leerPagoPendiente();
    const pagoServidor = estadoDelPago.reserva.pagos?.find(pago => pago.tipo === tipo && ['pendiente', 'confirmado'].includes(pago.estado) && /^0x[0-9a-fA-F]{64}$/.test(pago.tx_hash || ''));
    if ((!estadoDelPago.pendiente || estadoDelPago.pendiente.estado === 'envio_incierto') && pagoServidor && [31337, 84532].includes(pagoServidor.red)) guardarPagoPendiente(pagoServidor.tx_hash, {red: pagoServidor.red, simulado: pagoServidor.red === 31337});
    if (estadoDelPago.pendiente) {
      mostrarModalidadPago(estadoDelPago.pendiente);
      mostrarTransaccionPago();
      mostrarPasoPago(1, estadoDelPago.pendiente.hash ? 'Encontramos una transacción enviada. Retomá su confirmación.' : 'Revisá Actividad en MetaMask para recuperar tu pago.');
    } else {
      const siguiente = PagosModelo.estadoPagoReserva(estadoDelPago.reserva);
      if (siguiente.tipo !== tipo) throw errorPantallaPago(`${siguiente.texto}. Revisá el estado actualizado en Mis reservas.`);
      estadoDelPago.cotizacion = await consultarCotizacionPago();
      mostrarCotizacionPago();
      mostrarPasoPago(0, estadoDelPago.cotizacion.simulado ? 'Todo listo para probar el pago simulado.' : 'Todo listo para pagar con tu billetera.');
    }
  } catch (error) {
    document.body.hidden = false;
    mostrarRegresoAlAlojamiento();
    elementoPago('error-pago').textContent = error.mensajeUsuario || PagosModelo.mensajeErrorPago(error);
    elementoPago('recargar-pago').hidden = false;
  } finally {
    estadoDelPago.ocupado = false;
    elementoPago('cargando-pago').hidden = true;
    actualizarBotonPago();
  }
}

window.addEventListener('pagehide', () => { estadoDelPago.saliendo = true; detenerConsultaPago(); });
window.addEventListener('pageshow', () => { estadoDelPago.saliendo = false; actualizarBotonPago(); });
elementoPago('boton-pagar').addEventListener('click', pagarReserva);
elementoPago('recargar-pago').addEventListener('click', cargarPaginaPago);
elementoPago('recuperar-transaccion').addEventListener('submit', recuperarTransaccionPago);
elementoPago('boton-reintentar').addEventListener('click', reintentarPagoIncierto);
cargarPaginaPago();
