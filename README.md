# WorkerBank · WorkerHub

Panel de puntos virtuales para actividades internas de WorkerHub. Identidad visual: WorkerBank by Synapse.

## Funciones

- Registro e inicio de sesión con Firebase Authentication y correo verificado.
- Saldo individual, transferencias con límites e historial de movimientos.
- Creación de actividades para todo el equipo o para una cuenta específica, con instrucciones y recompensa fija en puntos.
- Entrega de evidencia con descripción y enlace HTTPS opcional.
- Aprobación o solicitud de cambios; una aprobación acredita una sola vez el importe establecido en la actividad.
- Cierre y reapertura de actividades.
- Gestión de roles de usuario y administrador desde el panel.
- El navegador no puede editar saldos, entregas, actividades ni roles. Las operaciones sensibles pasan por Cloud Functions con Admin SDK y transacciones atómicas.

Los puntos son virtuales y no tienen valor monetario. Las recompensas se acreditan como puntos dentro de WorkerBank; no se envía dinero real.

## Proyecto

- Firebase project ID: `workerhub-ba16a`.
- Cloud Firestore Standard, región `northamerica-south1` (México).
- Firebase Authentication con correo y contraseña y política de contraseña fuerte.
- Sitio: https://panamafalso-cpu.github.io/WorkerHub/

Las contraseñas no se guardan en Firestore. Firebase Authentication administra las credenciales. Firebase cifra los datos en tránsito y en reposo. Este proyecto no implementa cifrado de extremo a extremo con claves propias.

## Despliegue de reglas e índices

Las reglas están en `firestore.rules` y los índices en `firestore.indexes.json`. Despliega ambos desde una computadora con Firebase CLI y acceso al proyecto:

```sh
firebase use workerhub-ba16a
firebase deploy --only firestore:rules,firestore:indexes
```

Las reglas permiten a una persona acceder a sus propios datos. Las cuentas con rol de administrador pueden ver perfiles, actividades y entregas necesarios para operar el panel. Los roles y datos de pagos solo los modifica el servidor.

## Cloud Functions

El backend en `functions/index.js` incluye transferencias, creación y cierre de actividades, entrega de evidencia, revisión de entregas con pago idempotente y gestión de roles.

```sh
firebase deploy --only functions
```

Cloud Functions requiere el plan Blaze y una cuenta de facturación vinculada. Blaze es de pago por uso; revisa precios y configura alertas de presupuesto antes de activar facturación. El plan Spark no despliega ni ejecuta estas funciones.

## Cuenta administradora inicial

Registra y verifica `panamafalso@gmail.com`. Al iniciar sesión, el perfil debe existir en Firestore como `users/{uid}`. Asigna `role: "admin"` al documento de esa cuenta desde Firebase Console. La web bloquea cambios de rol desde el cliente y la función del servidor impide quitar el rol a esta cuenta principal.

Los administradores pueden promover y retirar el rol de otras cuentas desde el panel. Evita compartir cuentas o contraseñas.

## Datos principales

- `users/{uid}`: correo, nombre, rol y estado.
- `wallets/{uid}`: saldo individual.
- `activities/{activityId}`: instrucciones, recompensa fija, asignación y estado.
- `activities/{activityId}/submissions/{uid}`: evidencia y decisión de revisión.
- `transactions/{id}`: historial inmutable de transferencias, emisiones y recompensas.
- `dailyUsage/{uid_YYYY-MM-DD}`: control de límites diarios de transferencia.

Antes de compartir ampliamente la aplicación, revisa las reglas, confirma la facturación y despliega Cloud Functions e índices.
