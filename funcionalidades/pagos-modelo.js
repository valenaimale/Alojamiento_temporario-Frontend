// Reglas de pagos compartidas por la pantalla de cobro, Mis reservas y los tests de Node.
const PagosModelo = (() => {
  const RED = 84532;
  const MAX_UINT256 = (1n << 256n) - 1n;
  const DIRECCION = /^0x[0-9a-fA-F]{40}$/;
  const HASH = /^0x[0-9a-fA-F]{64}$/;

  // Marca errores de datos sin exponer detalles internos de la billetera en pantalla.
  function errorDePago(codigo, mensaje, definitivo = false) {
    return Object.assign(new Error(mensaje), { codigo, definitivo });
  }

  // Conserva cada decimal mediante enteros; no pasa importes por Number.
  function decimal(valor) {
    if (typeof valor !== 'string' || !/^(0|[1-9]\d{0,59})(?:\.\d{1,18})?$/.test(valor)) {
      throw errorDePago('DATOS_INVALIDOS', 'El servicio devolvió un importe inválido. Volvé a cargar el pago.');
    }
    const [entero, fraccion = ''] = valor.split('.');
    return { numero: BigInt(entero + fraccion), escala: 10n ** BigInt(fraccion.length) };
  }

  // Convierte a wei enteros con el mismo truncamiento que el backend.
  function pesosAWei(monto, tasa) {
    const pesos = decimal(monto);
    const cambio = decimal(tasa);
    if (pesos.numero <= 0n || cambio.numero <= 0n) {
      throw errorDePago('DATOS_INVALIDOS', 'El importe y el tipo de cambio deben ser mayores que cero.');
    }
    const numerador = pesos.numero * cambio.escala * 10n ** 18n;
    const denominador = pesos.escala * cambio.numero;
    // Coincide con bcdiv(..., 0) del backend: trunca fracciones de wei.
    const wei = numerador / denominador;
    if (wei > MAX_UINT256) throw errorDePago('DATOS_INVALIDOS', 'El importe supera el límite admitido.');
    return wei;
  }

  // Valida identificadores enteros sin aceptar números que ya perdieron precisión.
  function identificador(valor) {
    if (typeof valor === 'number' && !Number.isSafeInteger(valor)) return null;
    const texto = String(valor ?? '');
    if (!/^[1-9]\d{0,77}$/.test(texto) || BigInt(texto) > MAX_UINT256) return null;
    return texto;
  }

  // Solo acepta fechas inequívocas: el servidor debe incluir la zona horaria.
  function vencimiento(valor) {
    if (valor == null) return null;
    if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(valor)) return NaN;
    return Date.parse(valor);
  }

  // Cuánto falta para que venza el plazo de pago, para la cuenta regresiva: {ms, texto: "09:42"}.
  // ms nunca es negativo (0 = venció). null si no hay un vencimiento válido.
  function tiempoRestante(venceEn, ahora = Date.now()) {
    const vence = vencimiento(venceEn);
    if (vence === null || Number.isNaN(vence)) return null;
    const ms = Math.max(0, vence - ahora);
    const segundos = Math.ceil(ms / 1000);
    const dos = n => String(n).padStart(2, '0');
    return { ms, texto: `${dos(Math.floor(segundos / 60))}:${dos(segundos % 60)}` };
  }

  // Rechaza cotizaciones para otra reserva, otro cobro, otra red o montos inconsistentes.
  function normalizarCotizacion(payload, { reservaId, tipo }) {
    const pago = payload?.pago;
    const id = identificador(reservaId);
    if (!pago || !id || identificador(payload.reserva_id) !== id || !['sena', 'saldo'].includes(tipo) || payload.tipo !== tipo) {
      throw errorDePago('DATOS_INVALIDOS', 'Los datos del pago no corresponden a esta reserva. Volvé a cargar.');
    }
    const simulado = pago.simulado === true;
    if (typeof pago.simulado !== 'boolean' || payload.red !== (simulado ? 31337 : RED)) throw errorDePago('RED_INCORRECTA', 'La modalidad del pago no coincide con la red informada. Volvé a cargar.');
    if (pago.funcion !== (tipo === 'sena' ? 'pagarSena' : 'pagarSaldo')) throw errorDePago('DATOS_INVALIDOS', 'La función de pago no corresponde a este importe.');
    if (!simulado && (!DIRECCION.test(pago.contrato ?? '') || /^0x0{40}$/i.test(pago.contrato))) {
      throw errorDePago('DATOS_INVALIDOS', 'El contrato de pago todavía no está configurado. Intentá más tarde.');
    }
    if (typeof payload.monto_wei !== 'string' || !/^[1-9]\d{0,77}$/.test(payload.monto_wei) || BigInt(payload.monto_wei) !== pesosAWei(payload.monto_pesos, payload.pesos_por_eth)) {
      throw errorDePago('DATOS_INVALIDOS', 'El importe en ETH no coincide con la cotización. Volvé a cargar el pago.');
    }
    if (Number.isNaN(vencimiento(payload.vence_en))) {
      throw errorDePago('DATOS_INVALIDOS', 'No pudimos validar el vencimiento del pago. Volvé a cargar.');
    }
    return Object.freeze({
      reserva_id: id, tipo, monto_pesos: payload.monto_pesos, monto_wei: BigInt(payload.monto_wei),
      pesos_por_eth: payload.pesos_por_eth, red: payload.red, contrato: pago.contrato,
      funcion: pago.funcion, simulado, vence_en: payload.vence_en ?? null,
      fecha_cobro: payload.fecha_cobro ?? null, vencido: payload.vencido === true,
    });
  }

  // La cotización del pago de una reserva grupal (GET /pagos/grupo/sena o /saldo, US4.4): la misma validación que la de
  // una reserva, más la lista de reservas del grupo. Cada monto en wei tiene que salir de sus pesos, y el total tiene
  // que ser la suma: es lo que exige el contrato en pagarSenaGrupal(ids, montos) y pagarSaldoGrupal(ids, montos).
  function normalizarCotizacionGrupal(payload, { grupoId, tipo }) {
    const pago = payload?.pago;
    const id = identificador(grupoId);
    if (!pago || !id || identificador(payload.grupo_id) !== id || !['sena', 'saldo'].includes(tipo) || payload.tipo !== tipo) {
      throw errorDePago('DATOS_INVALIDOS', 'Los datos del pago no corresponden a esta reserva grupal. Volvé a cargar.');
    }
    const simulado = pago.simulado === true;
    if (typeof pago.simulado !== 'boolean' || payload.red !== (simulado ? 31337 : RED)) throw errorDePago('RED_INCORRECTA', 'La modalidad del pago no coincide con la red informada. Volvé a cargar.');
    if (pago.funcion !== (tipo === 'sena' ? 'pagarSenaGrupal' : 'pagarSaldoGrupal')) throw errorDePago('DATOS_INVALIDOS', 'La función de pago no corresponde a este importe.');
    if (!simulado && (!DIRECCION.test(pago.contrato ?? '') || /^0x0{40}$/i.test(pago.contrato))) {
      throw errorDePago('DATOS_INVALIDOS', 'El contrato de pago todavía no está configurado. Intentá más tarde.');
    }
    const lista = Array.isArray(payload.reservas) ? payload.reservas : [];
    if (lista.length < 1 || lista.length > 10) throw errorDePago('DATOS_INVALIDOS', 'La reserva grupal no tiene unidades para pagar. Volvé a cargar.');
    const reservas = lista.map(reserva => {
      const reservaId = identificador(reserva?.reserva_id);
      if (!reservaId || typeof reserva.monto_wei !== 'string' || !/^[1-9]\d{0,77}$/.test(reserva.monto_wei)
          || BigInt(reserva.monto_wei) !== pesosAWei(reserva.monto_pesos, payload.pesos_por_eth)) {
        throw errorDePago('DATOS_INVALIDOS', 'El importe en ETH de una unidad no coincide con la cotización. Volvé a cargar el pago.');
      }
      return Object.freeze({ reserva_id: reservaId, unidad: String(reserva.unidad ?? ''), monto_pesos: reserva.monto_pesos, monto_wei: BigInt(reserva.monto_wei) });
    });
    if (new Set(reservas.map(r => r.reserva_id)).size !== reservas.length) throw errorDePago('DATOS_INVALIDOS', 'La cotización repite una unidad. Volvé a cargar.');
    const suma = reservas.reduce((total, r) => total + r.monto_wei, 0n);
    if (typeof payload.monto_wei !== 'string' || !/^[1-9]\d{0,77}$/.test(payload.monto_wei) || BigInt(payload.monto_wei) !== suma) {
      throw errorDePago('DATOS_INVALIDOS', 'El total en ETH no coincide con la suma de las unidades. Volvé a cargar el pago.');
    }
    if (Number.isNaN(vencimiento(payload.vence_en))) {
      throw errorDePago('DATOS_INVALIDOS', 'No pudimos validar el vencimiento del pago. Volvé a cargar.');
    }
    return Object.freeze({
      grupo_id: id, tipo, monto_pesos: payload.monto_pesos, monto_wei: suma,
      pesos_por_eth: payload.pesos_por_eth, red: payload.red, contrato: pago.contrato,
      funcion: pago.funcion, simulado, vence_en: payload.vence_en ?? null,
      fecha_cobro: payload.fecha_cobro ?? null, vencido: false, reservas: Object.freeze(reservas),
    });
  }

  // Presenta ETH exacto, sin notación científica ni redondeos de punto flotante.
  function formatearEth(wei) {
    if (!/^(0|[1-9]\d*)$/.test(String(wei))) throw errorDePago('DATOS_INVALIDOS', 'Importe en ETH inválido.');
    const texto = String(wei).padStart(19, '0');
    const fraccion = texto.slice(-18).replace(/0+$/, '');
    return texto.slice(0, -18) + (fraccion ? '.' + fraccion : '');
  }

  // Convierte a centavos sin punto flotante; la presentación monetaria conserva dos decimales.
  function weiAPesos(wei, tasa) {
    if (!/^(0|[1-9]\d*)$/.test(String(wei))) throw errorDePago('DATOS_INVALIDOS', 'Importe en wei inválido.');
    const cambio = decimal(tasa);
    const centavos = BigInt(wei) * cambio.numero * 100n / (10n ** 18n * cambio.escala);
    return `${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`;
  }

  // Una fecha de cobro sin hora vence al finalizar ese día en Argentina.
  function saldoVencido(fecha, ahora = Date.now()) {
    if (typeof fecha !== 'string') return false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return Date.parse(`${fecha}T23:59:59.999-03:00`) < ahora;
    const instante = vencimiento(fecha);
    return Number.isFinite(instante) && instante < ahora;
  }

  // Busca causas anidadas de viem/MetaMask sin depender de sus clases externas.
  function causas(error) {
    const resultado = [];
    const vistos = new Set();
    for (let actual = error; actual && !vistos.has(actual); actual = actual.cause) {
      resultado.push(actual); vistos.add(actual);
    }
    return resultado;
  }

  // Convierte errores técnicos frecuentes en una acción comprensible para el huésped.
  function mensajeErrorPago(error) {
    const lista = causas(error);
    const tiene = (codigo, patron) => lista.some(e => e.codigo === codigo || e.code === codigo || patron?.test(`${e.name ?? ''} ${e.shortMessage ?? ''} ${e.message ?? ''}`));
    if (lista.some(e => e.envioIncierto)) return 'MetaMask pudo haber enviado el pago, pero no recibimos su identificador. Revisá la actividad de tu billetera antes de volver a pagar.';
    if (tiene(4001, /UserRejected/i)) return 'Rechazaste la solicitud en MetaMask. Podés volver a intentar cuando quieras.';
    if (tiene(-32002)) return 'Hay una solicitud pendiente en MetaMask. Abrí la billetera para responderla.';
    if (tiene('SIN_BILLETERA')) return 'Necesitás MetaMask para pagar. Instalalo o abrí esta página desde su navegador.';
    if (tiene('CDN_NO_DISPONIBLE')) return 'No pudimos cargar la conexión con MetaMask. Revisá internet y volvé a intentar.';
    if (tiene('SIN_SALDO', /InsufficientFunds|insufficient funds/i)) return 'No tenés suficiente ETH de prueba en Base Sepolia. Necesitás cubrir el pago y la comisión de la red.';
    if (tiene('RED_INCORRECTA', /ChainMismatch|ChainNotConfigured|chain.*mismatch/i) || tiene(4902)) return 'Cambiá MetaMask a Base Sepolia y volvé a intentar. Este pago usa ETH de prueba.';
    if (tiene('CUENTA_CAMBIADA')) return 'Cambiaste de cuenta en MetaMask. Volvé a conectar la billetera antes de pagar.';
    if (tiene('TRANSACCION_FALLIDA')) return 'La transacción falló en la red. El pago no se completó; la red puede haber cobrado una comisión.';
    if (tiene('TRANSACCION_CANCELADA')) return 'Cancelaste la transacción en MetaMask. El pago no se completó.';
    if (tiene('TRANSACCION_REEMPLAZADA')) return 'La transacción cambió en MetaMask. Revisá su estado antes de realizar otro pago.';
    if (tiene('ESPERA_AGOTADA', /WaitForTransactionReceiptTimeout/)) return 'La red todavía no confirmó el pago. Conservamos la transacción: revisá su estado sin volver a pagar.';
    if (tiene('DATOS_INVALIDOS') || tiene('RESERVA_VENCIDA')) return lista.find(e => ['DATOS_INVALIDOS', 'RESERVA_VENCIDA'].includes(e.codigo)).message;
    if (tiene('CONTRATO_NO_DISPONIBLE')) return 'El contrato de pago todavía no está disponible en Base Sepolia. Intentá más tarde.';
    if (tiene(null, /ContractFunctionReverted|ExecutionReverted/)) return 'El contrato rechazó el pago. Actualizá la reserva antes de volver a intentar.';
    return 'No pudimos completar este paso. Revisá la conexión y volvé a intentar; si ya enviaste el pago, consultá su estado.';
  }

  // Si la seña de la reserva es el total (reservó con 5 días o menos, #75 del back): se paga todo junto y no queda saldo.
  // Una extensión o un cambio de fechas no cuentan: también se pagan enteros, pero tienen sus propios textos.
  function esPagoTotal(reserva) {
    if (!reserva || reserva.extiende_reserva_id || reserva.cambio_de_reserva_id) return false;
    const sena = Number(reserva.importe_sena);
    return Number.isFinite(sena) && sena > 0 && sena === Number(reserva.importe_total);
  }

  // Muestra solo acciones respaldadas por el estado y los importes que informó el servidor.
  function estadoPagoReserva(reserva, ahora = Date.now()) {
    const estado = (texto, tipo = null, accion = null, clase = 'estado-pendiente') => ({ texto, tipo, accion, clase });
    if (!['pendiente', 'pendiente_pago', 'confirmada'].includes(reserva.estado)) {
      const texto = { cancelada: 'Reserva cancelada', expirada: 'Seña no pagada a tiempo' }[reserva.estado] ?? 'Sin pagos habilitados';
      return estado(texto, null, null, 'estado-no-publicada');
    }
    const pagos = Array.isArray(reserva.pagos) ? reserva.pagos : [];
    // RF-27 (#83): el pago del cambio ya incluye el saldo de la reserva original.
    if (reserva.estado === 'confirmada' && reserva.cambio_pendiente) {
      return estado('Pago del cambio de fechas pendiente');
    }
    const confirmado = tipo => pagos.some(p => p.tipo === tipo && p.estado === 'confirmado');
    const enProceso = pagos.find(p => ['sena', 'saldo'].includes(p.tipo) && p.estado === 'pendiente' && HASH.test(p.tx_hash ?? ''));
    if (enProceso) return estado('Pago en proceso de confirmación', enProceso.tipo, 'Revisar pago');
    if (reserva.estado === 'pendiente' || reserva.estado === 'pendiente_pago') {
      const expira = vencimiento(reserva.vence_en);
      if (Number.isNaN(expira)) return estado('Consultá el vencimiento de tu reserva', null, null, 'estado-no-publicada');
      if (expira !== null && expira <= ahora) return estado('Plazo para pagar vencido', null, null, 'estado-no-publicada');
      if (confirmado('sena')) return estado('Seña pagada; actualizando reserva', null, null, 'estado-publicada');
      if (reserva.puede_pagar !== true) return estado('Seña no habilitada para pagar');
      return esPagoTotal(reserva) ? estado('Pago pendiente', 'sena', 'Pagar el total') : estado('Seña pendiente', 'sena', 'Pagar la seña');
    }
    if (confirmado('saldo')) return estado('Pago completo', null, null, 'estado-publicada');
    if (reserva.saldo != null) {
      try {
        const faltante = decimal(reserva.saldo);
        if (faltante.numero === 0n) return estado('Pago completo', null, null, 'estado-publicada');
        // Sin días de gracia (#75 del back): pasada la fecha de cobro ya no se paga y la reserva se cancela sola
        if (saldoVencido(reserva.fecha_cobro, ahora)) return estado('Saldo vencido: la reserva se cancela', null, null, 'estado-no-publicada');
        return reserva.puede_pagar_saldo === true ? estado('Saldo pendiente', 'saldo', 'Pagar el saldo') : estado('Saldo pendiente; pago no habilitado');
      } catch { return estado('Estado de pago no informado', null, null, 'estado-no-publicada'); }
    }
    return confirmado('sena') ? estado('Seña pagada', null, null, 'estado-publicada') : estado('Estado de pago no informado', null, null, 'estado-no-publicada');
  }

  // La cuenta y el tramo pertenecen al backend; el front valida y presenta su vista previa.
  function normalizarCancelacion(datos, reservaId) {
    const tramos = {mas_de_30: 'más de 30 días', de_15_a_30: 'entre 15 y 30 días', menos_de_15: 'menos de 15 días'};
    if (!identificador(reservaId) || identificador(datos?.reserva_id) !== identificador(reservaId) ||
        !['pendiente', 'confirmada'].includes(datos?.estado) || !tramos[datos?.tramo] ||
        !Number.isSafeInteger(datos?.dias_hasta_cobro)) {
      throw errorDePago('DATOS_INVALIDOS', 'No pudimos validar la cancelación. Actualizá tus reservas antes de continuar.');
    }
    for (const monto of [datos.pagado?.sena, datos.pagado?.saldo, datos.retencion, datos.devolucion]) decimal(monto);
    const porcentaje = decimal(datos.porcentaje_retencion);
    if (porcentaje.numero > 100n * porcentaje.escala || typeof datos.devolucion_wei !== 'string' ||
        !/^(0|[1-9]\d{0,77})$/.test(datos.devolucion_wei) || BigInt(datos.devolucion_wei) > MAX_UINT256) {
      throw errorDePago('DATOS_INVALIDOS', 'La devolución informada no es válida. Volvé a consultar antes de cancelar.');
    }
    const dias = datos.dias_hasta_cobro;
    const plazo = dias < 0 ? 'La fecha de cobro del saldo ya pasó.' : dias === 0 ? 'El cobro del saldo vence hoy.'
      : `Falta${dias === 1 ? '' : 'n'} ${dias} día${dias === 1 ? '' : 's'} para el cobro del saldo.`;
    // Con el saldo pago no se devuelve nada (decisión #62 del back): solo una excepción del propietario en 48 hs
    const conSaldo = decimal(datos.pagado.saldo).numero > 0n;
    const explicacion = datos.estado === 'pendiente'
      ? 'Las fechas quedarán libres. Si enviaste un pago, revisá primero su confirmación.'
      : conSaldo
        ? 'Ya pagaste el saldo: según la política, se retiene todo lo que pagaste y no corresponde devolución. El propietario puede decidir devolverte una parte en las 48 hs siguientes.'
        : `${plazo} Se aplica el tramo de ${tramos[datos.tramo]} de la política que aceptaste. La retención se calcula sobre la seña. ${decimal(datos.devolucion).numero > 0n ? 'La devolución corresponde a la billetera con la que pagaste.' : 'Según la política, no corresponde devolución.'}`;
    return {...datos, pagado: {...datos.pagado}, devolucion_wei: BigInt(datos.devolucion_wei), explicacion};
  }

  return { RED, identificador, normalizarCancelacion, normalizarCotizacion, normalizarCotizacionGrupal, pesosAWei, weiAPesos, formatearEth, mensajeErrorPago, esPagoTotal, estadoPagoReserva, vencimiento, tiempoRestante, saldoVencido };
})();
if (typeof module !== 'undefined') module.exports = PagosModelo;
