# WorkerBank · WorkerHub

Aplicación de puntos virtuales para WorkerHub.

## Funciones

- Registro e inicio de sesión con Firebase Authentication.
- Verificación obligatoria del correo antes de acceder a la billetera.
- Saldo individual, transferencias e historial.
- Emisión de puntos mediante una función de servidor para administradores.
- Límites de transferencia validados en el backend: 1–500 puntos por envío, máximo 1.000 puntos y 10 transferencias por día.
- Operaciones de saldo atómicas; el navegador no puede cambiar saldos ni emitir puntos directamente.

## Proyecto configurado

- Firebase project ID: `workerhub-ba16a`.
- Cloud Firestore: edición Standard, región `northamerica-south1` (México), inicializada en modo producción.
- Firebase Authentication: correo y contraseña.
- Configuración web pública ya conectada en `app.js`.
- Sitio: https://panamafalso-cpu.github.io/WorkerHub/

Las contraseñas no se guardan en Firestore. Firebase Authentication administra las credenciales. Firestore y Authentication aplican cifrado de datos en tránsito y en reposo; las reglas limitan las lecturas al dueño autenticado y verificado.

## Despliegue de reglas e índices

Las reglas están en `firestore.rules` y el índice del historial en `firestore.indexes.json`. Para publicarlos desde una computadora con Firebase CLI y acceso al proyecto:

```sh
firebase use workerhub-ba16a
firebase deploy --only firestore:rules,firestore:indexes
```

No uses reglas en modo de prueba. Las reglas de este repositorio son un prototipo de producción que debe revisarse antes de compartir la app ampliamente.

## Funciones de transferencias

El navegador llama a `transferPoints` y `issuePoints`; el código está en `functions/index.js`. Para desplegarlas:

```sh
firebase deploy --only functions
```

Cloud Functions requiere el plan Blaze y una cuenta de facturación vinculada. Blaze es de pago por uso: revisa precios, configura alertas y límites de gasto y autoriza la facturación antes de activarlo. El plan Spark actual no ejecuta estas funciones.

## Cuenta administradora

Registra `panamafalso@gmail.com` desde la web y verifica su correo. Después, un administrador del proyecto debe asignar `role: "admin"` al documento `users/{uid}` en Firebase Console. Las reglas bloquean los cambios de rol desde la web; nunca se debe permitir que un usuario se asigne ese rol a sí mismo.

## Estructura de datos

- `users/{uid}`: correo, nombre, rol y estado.
- `wallets/{uid}`: dueño, saldo y fecha de actualización.
- `transactions/{id}`: tipo, participantes, cantidad, concepto y fecha.
- `dailyUsage/{uid_YYYY-MM-DD}`: suma y número de transferencias diarias.

Los puntos son virtuales y no tienen valor monetario.
