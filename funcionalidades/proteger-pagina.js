// Se usa en los homes de cada rol. Lee los roles permitidos del atributo data-rol del body, separados por espacios
// (por ejemplo <body data-rol="propietario" hidden> o data-rol="operador propietario") y verifica la sesión con el back.
protegerPagina(document.body.dataset.rol.split(/\s+/));
