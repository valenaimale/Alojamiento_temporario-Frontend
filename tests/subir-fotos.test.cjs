// Las subidas firmadas de las fotos: el front pide la firma al back y sube a Cloudinary con ella, sin preset sin firma
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../funcionalidades/subir-fotos.js'), 'utf8');

const FIRMA = { cuenta: 'ynclnyuh', api_key: '123', timestamp: 1700000000, folder: 'unidades/4', signature: 'abc' };

// Carga subir-fotos.js con el back y Cloudinary de mentira. Devuelve lo que se le pidió a cada uno.
function entorno({ firmaOk = true } = {}) {
  const pedidosAlBack = [];
  const subidas = [];
  class FormDataFalso {
    constructor() { this.campos = {}; }
    append(clave, valor) { this.campos[clave] = valor; }
  }
  const contexto = vm.createContext({
    FormData: FormDataFalso,
    MENSAJE_SIN_CONEXION: 'Sin conexión',
    console: { error: () => {} },
    pedirAlBack: async (ruta, opciones) => {
      pedidosAlBack.push({ ruta, cuerpo: JSON.parse(opciones.body) });
      if (ruta === '/unidades/fotos/firma') {
        return firmaOk
          ? { respuesta: { ok: true }, resultado: FIRMA }
          : { respuesta: { ok: false }, resultado: { error: 'Ahora no se pueden subir fotos' } };
      }
      return { respuesta: { ok: true }, resultado: { fotos: [{ id: 1 }] } };
    },
    fetch: async (url, opciones) => {
      subidas.push({ url, campos: opciones.body.campos });
      return { ok: true, json: async () => ({ secure_url: 'https://res.cloudinary.com/ynclnyuh/image/upload/v1/unidades/4/a.jpg' }) };
    },
  });
  vm.runInContext(source, contexto);
  return { contexto, pedidosAlBack, subidas };
}

const foto = nombre => ({ name: nombre, type: 'image/jpeg', size: 1000 });

// Pide una sola firma para todas las fotos y sube cada una con ella, a la carpeta de la unidad
test('sube las fotos con la firma del back y sin preset', async () => {
  // Arrange
  const { contexto, pedidosAlBack, subidas } = entorno();

  // Act
  const resultado = await contexto.subirFotos(4, [foto('a.jpg'), foto('b.jpg')], () => {});

  // Assert
  assert.equal(pedidosAlBack.filter(p => p.ruta === '/unidades/fotos/firma').length, 1);
  assert.equal(subidas.length, 2);
  assert.equal(subidas[0].url, 'https://api.cloudinary.com/v1_1/ynclnyuh/image/upload');
  assert.equal(subidas[0].campos.signature, 'abc');
  assert.equal(subidas[0].campos.folder, 'unidades/4');
  assert.equal(subidas[0].campos.upload_preset, undefined);
  assert.equal(resultado.errores.length, 0);
});

// Si el back no da la firma, no se sube nada a Cloudinary y se muestra el motivo
test('sin firma no sube nada y avisa por qué', async () => {
  // Arrange
  const { contexto, subidas } = entorno({ firmaOk: false });

  // Act
  const resultado = await contexto.subirFotos(4, [foto('a.jpg')], () => {});

  // Assert
  assert.equal(subidas.length, 0);
  assert.equal(resultado.fotos, null);
  assert.deepEqual([...resultado.errores], ['Ahora no se pueden subir fotos.']);
});
