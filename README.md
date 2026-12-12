# WorkerBank · WorkerHub

Panel gratuito de puntos virtuales para actividades internas de WorkerHub. Identidad visual: **WorkerBank by Synapse**.

## Funciones

- Registro e inicio de sesión con Firebase Authentication y verificación de correo.
- Saldo individual e historial privado de movimientos.
- Creación y asignación de actividades con recompensa fija.
- Entrega de evidencia, revisión y acreditación de una sola vez al aprobar.
- Gestión de roles y envío de enlaces de cambio de contraseña desde el panel de administración.
- Restablecimiento de contraseña por correo para autoservicio.

## Seguridad criptográfica

- Firebase Auth administra las credenciales; las contraseñas no se guardan en los documentos de WorkerBank.
- Firebase cifra Auth y Firestore en tránsito mediante HTTPS y cifra los datos de Firestore en reposo automáticamente.
- Se mantiene el saldo numérico legible por las reglas para validar recompensas; no se añade cifrado del lado del navegador que impida esas verificaciones.

## Arquitectura sin facturación

- Sitio estático publicado en GitHub Pages.
- Firebase Authentication y Cloud Firestore en el plan Spark.
- Las reglas de Firestore validan roles, acceso a datos, revisiones y pagos. El navegador no puede modificar saldos libremente.
- No se despliegan Cloud Functions ni se requiere plan Blaze.

Firestore ofrece cuotas gratuitas; si se exceden, el servicio puede quedar limitado hasta el siguiente ciclo. Consulta [planes de Firebase](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) y [cuotas de Firestore](https://firebase.google.com/docs/firestore/pricing).

## Configuración

El cliente de Firebase se configura en `app.js`. En Firebase Console deben estar habilitados Authentication por correo, Firestore y el dominio de GitHub Pages. El administrador inicial debe asignarse desde Firebase Console; luego los administradores autorizados podrán gestionar roles en el panel.
