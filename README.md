# WorkerHub

Portal web inicial de WorkerHub. Esta primera versión contiene únicamente la interfaz estática.

## Estado actual

- Página de bienvenida adaptable a móviles y escritorio.
- Formulario visual de inicio de sesión.
- No existe todavía autenticación real, registro de usuarios ni base de datos.
- El formulario no envía ni almacena credenciales.

## Publicar con GitHub Pages

1. Abre **Settings → Pages** en este repositorio.
2. En **Build and deployment**, selecciona **Deploy from a branch**.
3. Selecciona la rama `main` y la carpeta `/(root)`.
4. Guarda y espera a que GitHub Pages publique el sitio.

## Próxima fase: backend seguro

Antes de habilitar cuentas reales se debe elegir y configurar un backend. GitHub Pages solo aloja archivos estáticos; no puede validar contraseñas ni proteger saldos.

Para WorkerBank, el servidor deberá:
- autenticar la identidad del usuario;
- comprobar permisos de administrador en el servidor;
- emitir puntos solo desde operaciones autorizadas;
- validar saldo, límites diarios y destinatarios;
- registrar cada movimiento con identificador único;
- evitar transferencias duplicadas y saldos negativos mediante operaciones atómicas.

Nunca pongas contraseñas, tokens privados ni claves administrativas en archivos JavaScript públicos.

## Estructura

- `index.html`: interfaz principal.
- `styles.css`: estilos adaptables.
- `app.js`: comportamiento de la interfaz.
