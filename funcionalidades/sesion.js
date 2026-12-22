// Dirección del backend, en un solo lugar (todas las páginas cargan sesion.js antes que su propio JS).
// - En la máquina de cada uno (Live Server en localhost): el php -S local, como siempre.
// - Desplegado en Vercel: '/api'. vercel.json reenvía esas peticiones al backend en Railway, así el
//   navegador ve front y back como el MISMO sitio y la cookie de sesión funciona sin problemas.
const URL_BACK = ['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'http://localhost:8000' : '/api';

/*es lo mismo que hacer esto:
let URL_BACK;
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    URL_BACK = 'http://localhost:8000';   // desarrollo: el back está en tu máquina
} else {
    URL_BACK = '/api';                    // producción
}
al hacer el deploy, vercel lee el vercel.json y guarda
las reglas que hay en él en su servidor. Tiene estas reglas:
{
  "redirects": [
    { "source": "/", "destination": "/vistas/homes/index-sin-sesion.html", "permanent": false }
  ],
  "rewrites": [
    { "source": "/api/:ruta*", "destination": "https://alojamientotemporario-backend-production.up.railway.app/:ruta*" }
  ]
}
esto quiere decir que si el navegador le hace una peticion
a la URL del front (https://alojamientotemporario-frontend.vercel.app/)
sin nada despues de la barra (/), el servidor de vercel
devuelve el html de vistas/home/index-sin-sesion.html. 
La otra regla es que si la peticion que le hace el navegador
a la URL del front lleva /api/:ruta*, se hace un rewrite
a https://alojamientotemporario-backend-production.up.railway.app/:ruta*
y es el mismo front de vercel quien le hace la peticion al back
y quien le devuelve una respuesta al navegador.

*/

// Los enlaces que van directo al back (por ejemplo "Continuar con Google") no pueden usar URL_BACK desde el HTML.
// Se escriben con href="#" y data-ruta-back="/ruta", y acá se completa su dirección real.
// sesion.js se carga con defer, así que cuando esto corre los enlaces ya existen.
//con defer el JavaScript se descarga cuando termina de leerse todo el html
document.querySelectorAll('a[data-ruta-back]').forEach((enlace) => {
    enlace.href = URL_BACK + enlace.dataset.rutaBack;
});

// Mensaje para cuando el back no responde (servidor apagado o sin internet).
// Es para el usuario, así que no dice nada técnico: el detalle queda en la consola (F12).
const MENSAJE_SIN_CONEXION = 'No pudimos conectarnos. Revisá tu conexión a internet y volvé a intentar en unos minutos.';

// Reemplaza el contenido de la página por un aviso con un botón para reintentar.
// Se usa en las páginas que no se pueden mostrar sin saber quién es el usuario.
function mostrarPantallaSinConexion(error) {
    console.error('No se pudo conectar con el back:', error);
    document.body.innerHTML = `
        <main>
            <h1>No pudimos cargar la página</h1>
            <p>${MENSAJE_SIN_CONEXION}</p>
            <button type="button" class="boton boton-primario">Reintentar</button>
        </main>`;
    document.querySelector('button').addEventListener('click', () => window.location.reload());
    document.body.hidden = false;
}
// Cierra la sesión en el backend y vuelve al inicio sin sesión
async function cerrarSesion() {
    try {
        const respuesta = await fetch(URL_BACK + '/cerrar-sesion', {
            method: 'POST',
            credentials: 'include',
        });
        if (!respuesta.ok) {
            throw new Error('No se pudo cerrar la sesión');
        }
    } catch (error) {//fetch falla solo si no pudo llegar al back
        console.error('No se pudo conectar con el back:', error);
        alert(MENSAJE_SIN_CONEXION);
        return;
    }

    //una vez que el back cerró la sesión, llevamos al usuario al login
    window.location.href = '../homes/index-sin-sesion.html';
}
//Si el back no responde, fetch lanza un error: lo atrapa quien llama a esta función
//(así se distingue "no hay sesión" de "no hay conexión").
async function obtenerSesion() {
    const respuesta = await fetch(URL_BACK + '/sesion', {
        method: 'GET',
        credentials: 'include',
    });

    //si el back respondió 401 (no hay sesión), devolvemos null y cortamos acá
    if (respuesta.status === 401) {
        return null;
    }
    if (!respuesta.ok) {
        throw new Error('No se pudo comprobar la sesión');
    }

    //leemos el JSON {"usuario": {...}} y devolvemos solo lo de adentro
    const resultado = await respuesta.json();
    if (!resultado.usuario || typeof resultado.usuario !== 'object' || !resultado.usuario.rol) {
        throw new Error('La respuesta de sesión no es válida');
    }
    return resultado.usuario;
}
// Qué páginas puede ver cada rol: para cada rol, los roles que "incluye".
// El propietario es un huésped con funciones extra, así que también entra a las páginas de huésped.
// Operador, administrador y backoffice son cuentas aparte. Es la misma regla que usa el back (Autorizacion.php).
const PERMISOS = {
    huesped: ['huesped'],
    propietario: ['propietario', 'huesped'],
    operador: ['operador'],
    administrador: ['administrador'],
    backoffice: ['backoffice'],
};
// true si un usuario con ese rol puede ver lo que pide ese rol (la misma tabla que el backend)
function tienePermiso(rolUsuario, rolRequerido) {
    return (PERMISOS[rolUsuario] ?? []).includes(rolRequerido);
}
// Protege una página según el rol que pide (el atributo data-rol del body).
// Sin sesión: manda al login. Con sesión pero sin permiso: manda a "acceso denegado".
// El body arranca con el atributo hidden y solo se muestra si el usuario puede verla,
// así no se llega a ver el contenido antes de la redirección.
// Acepta un rol o una lista de roles: alcanza con que el usuario tenga permiso para uno.
async function protegerPagina(rolRequerido) {
    let usuario;
    try {
        usuario = await obtenerSesion();
    } catch (error) {
        mostrarPantallaSinConexion(error);
        return;
    }

    if (usuario === null) {
        window.location.href = '../sesion/inicio-sesion.html';
        return;
    }
    if (![].concat(rolRequerido).some(rol => tienePermiso(usuario.rol, rol))) {
        window.location.href = '../errores/acceso-denegado.html';
        return;
    }
    armarMenu(usuario.rol);//función de menu.js
    document.body.hidden = false;
}
// Para páginas de visitantes (home sin sesión): si ya hay sesión, lleva al home de su rol.
async function redirigirSiHaySesion() {
    let usuario;
    try {
        usuario = await obtenerSesion();
    } catch (error) {//es una página pública: sin conexión se muestra igual
        console.error('No se pudo conectar con el back:', error);
        document.body.hidden = false;
        return;
    }

    if (usuario === null) {
        document.body.hidden = false;
        return;
    }
    irAlHome(usuario.rol);
}
// Lleva al usuario al inicio que corresponde a su rol
function irAlHome(rol) {
    switch (rol){
        case 'huesped':
        case 'propietario'://comparte el inicio con el huésped; "Mis propiedades" la tiene en el menú
            window.location.href= '../homes/index-huesped.html';
            break;
        case 'administrador':
            window.location.href= '../homes/index-administrador.html';
            break;
        case 'operador':
            window.location.href= '../homes/index-operador.html';
            break;
        case 'backoffice'://el home lo crea la Tarea 2
            window.location.href= '../homes/index-backoffice.html';
            break;
    }
}
// La página a la que hay que volver después de iniciar sesión (?volver=...): el detalle de un alojamiento con las
// fechas elegidas para reservar, o el listado con su búsqueda. Solo se aceptan esas dos páginas: si se aceptara
// cualquier URL, un enlace armado por otro podría llevar al usuario a un sitio falso justo después de poner su contraseña.
// Devuelve la ruta, o null para ir al inicio de su rol.
function paginaParaVolver() {
    const volver = new URLSearchParams(window.location.search).get('volver');
    return volver !== null && /^\.\.\/alojamientos\/(detalle|listado|grupal)\.html(\?[\w=&%.-]*)?$/.test(volver) ? volver : null;
}
