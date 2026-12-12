# WorkerBank · WorkerHub

Aplicación de puntos virtuales para WorkerHub.

## Incluye
- Registro e inicio de sesión con correo y contraseña (Firebase Authentication).
- Billetera individual y saldo.
- Transferencias entre usuarios.
- Historial de movimientos.
- Panel de emisión para administradores.
- Límites validados en servidor: 1–500 puntos por envío, máximo 1.000 puntos y 10 transferencias por día.
- Transacciones atómicas para impedir saldos negativos y escrituras parciales.

## 1. Configurar Firebase
1. Crea un proyecto en https://console.firebase.google.com/.
2. En Authentication → Sign-in method, activa Email/Password.
3. Crea Firestore Database en modo producción.
4. Registra una aplicación web y copia su configuración.
5. Reemplaza los valores PEGA_AQUI en app.js por apiKey, authDomain, projectId y appId.
6. Publica firestore.rules en Firestore → Rules.

## 2. Desplegar el backend seguro
El navegador no puede modificar saldos directamente. Las funciones de functions/index.js son las únicas autorizadas para transferir o emitir puntos.
1. Instala Node.js 20 y Firebase CLI: npm install -g firebase-tools
2. Ejecuta firebase login.
3. Descarga/clona este repositorio en tu computador.
4. Ejecuta firebase init en la carpeta del proyecto. Selecciona Firestore y Functions; JavaScript para Functions. Configura functions como directorio de funciones.
5. Conserva los archivos functions/index.js y functions/package.json de este repositorio.
6. Ejecuta firebase deploy --only firestore:rules,functions.

**Facturación:** el despliegue de Cloud Functions normalmente requiere el plan Blaze y una cuenta de facturación. No habilites Blaze ni aceptes cargos sin revisar precios y autorizarlo. Firebase Authentication y Firestore tienen cuotas gratuitas sujetas a límites.

## 3. Crear el primer administrador
1. Registra tu cuenta desde la web.
2. En Firebase Console → Firestore → users, abre el documento cuyo ID es tu UID.
3. Cambia role de user a admin. Mantén status como active.
4. Nunca permitas que usuarios normales editen ese campo.

## 4. Publicar la web
GitHub → Settings → Pages → Deploy from a branch → main → /(root) → Save.
URL prevista: https://panamafalso-cpu.github.io/WorkerHub/.

## Datos
- users/{uid}: email, displayName, role, status.
- wallets/{uid}: ownerUid, balance.
- transactions/{id}: type, fromUid, toUid, participants, amount, concept, status, createdAt.
- dailyUsage/{uid_YYYY-MM-DD}: amount, count.

Los puntos no son dinero real ni tienen valor monetario.