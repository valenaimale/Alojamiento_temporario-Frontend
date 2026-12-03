// Smoke de producción, parte blockchain: comprueba que los pagos pueden funcionar antes de probarlos con MetaMask.
// SOLO LECTURA: le pregunta a la red pública de Base Sepolia (eth_getCode, eth_call y eth_getBalance), sin firmar ni
// mandar ninguna transacción, y no usa ninguna clave.
//
// Las direcciones son las del contrato desplegado (ver el README del repo de contratos y CONTRATO_DIRECCION en Railway).
// Si se vuelve a desplegar el contrato, se cambian acá o se pasan con SMOKE_CONTRATO y SMOKE_PLATAFORMA.
const { test, expect } = require('@playwright/test');

const RPC = process.env.SMOKE_RPC || 'https://sepolia.base.org';
const CONTRATO = (process.env.SMOKE_CONTRATO || '0x00E210a57DC178a9c8bBDAdEf130A86434BFafdd').toLowerCase();
const PLATAFORMA = (process.env.SMOKE_PLATAFORMA || '0x734779432891a4E2C9152FdF6eCFFC34825b36B4').toLowerCase();
const CHAIN_ID = 84532;//Base Sepolia, la misma red que usa el front (pagos-modelo.js, RED)

// Lo mínimo que tiene que tener la plataforma para pagar el gas de devoluciones y liquidaciones. En las pruebas del
// 03/12 cada una costó unos 0,000003 ETH: con 0,0005 alcanzan más de cien.
const GAS_MINIMO_WEI = 500_000_000_000_000n;//0,0005 ETH
const SELECTOR_OWNER = '0x8da5cb5b';//owner() de Ownable (OpenZeppelin)

// Hace una llamada JSON-RPC de solo lectura a Base Sepolia y devuelve su resultado
async function rpc(request, metodo, parametros) {
  const respuesta = await request.post(RPC, {
    data: { jsonrpc: '2.0', id: 1, method: metodo, params: parametros },
  });
  expect(respuesta.ok(), `Base Sepolia tiene que responder ${metodo}`).toBe(true);
  const cuerpo = await respuesta.json();
  expect(cuerpo.error, `${metodo} no tiene que devolver error`).toBeUndefined();
  return cuerpo.result;
}

// Un saldo en wei, como texto de ETH para los mensajes ("0,00123 ETH")
function enEth(wei) {
  return `${(Number(wei) / 1e18).toLocaleString('es-AR', { maximumFractionDigits: 6 })} ETH`;
}

// La red es la de los pagos: si el RPC fuera de otra red, todo lo demás no diría nada
test('el RPC es de Base Sepolia', async ({ request }) => {
  // Act
  const chainId = await rpc(request, 'eth_chainId', []);

  // Assert
  expect(Number(chainId)).toBe(CHAIN_ID);
});

// En la dirección del contrato hay código: si no, cada pago del huésped iría a una dirección vacía
test('el contrato de pagos está desplegado', async ({ request }) => {
  // Act
  const codigo = await rpc(request, 'eth_getCode', [CONTRATO, 'latest']);

  // Assert
  expect(codigo.length, `no hay contrato en ${CONTRATO}`).toBeGreaterThan(2);//'0x' es una dirección sin código
});

// La dueña del contrato es la billetera de la plataforma: es la única que puede devolver y liquidar
test('la dueña del contrato es la billetera de la plataforma', async ({ request }) => {
  // Act
  const resultado = await rpc(request, 'eth_call', [{ to: CONTRATO, data: SELECTOR_OWNER }, 'latest']);

  // Assert: el resultado son 32 bytes con la dirección en los últimos 20
  const duena = `0x${resultado.slice(-40)}`.toLowerCase();
  expect(duena, 'la plataforma configurada no es la dueña del contrato').toBe(PLATAFORMA);
});

// La plataforma tiene ETH para el gas: sin eso fallan las devoluciones de las cancelaciones y las liquidaciones
test('la billetera de la plataforma tiene ETH para el gas', async ({ request }) => {
  // Act
  const saldo = BigInt(await rpc(request, 'eth_getBalance', [PLATAFORMA, 'latest']));

  // Assert
  expect(
    saldo >= GAS_MINIMO_WEI,
    `la plataforma tiene ${enEth(saldo)}: cargale ETH de prueba (mínimo ${enEth(GAS_MINIMO_WEI)}) antes de probar devoluciones o liquidaciones`,
  ).toBe(true);
});
