const {onCall,HttpsError}=require("firebase-functions/v2/https");
const {initializeApp}=require("firebase-admin/app");
const {getFirestore,FieldValue}=require("firebase-admin/firestore");
initializeApp();
const db=getFirestore();

function requireUser(request){
 if(!request.auth)throw new HttpsError("unauthenticated","Inicia sesión.");
 if(request.auth.token.email_verified!==true)throw new HttpsError("permission-denied","Verifica tu correo.");
 return request.auth.uid;
}
function cleanAmount(value,max){
 if(typeof value!=="number"||!Number.isSafeInteger(value)||value<1||value>max)throw new HttpsError("invalid-argument","Cantidad no válida.");
 return value;
}
function cleanEmail(value){
 if(typeof value!=="string")throw new HttpsError("invalid-argument","Correo requerido.");
 const email=value.trim().toLowerCase();
 if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw new HttpsError("invalid-argument","Correo no válido.");
 return email;
}
function todayBogota(){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}

exports.transferPoints=onCall(async request=>{
 const uid=requireUser(request);
 const email=cleanEmail(request.data.recipientEmail);
 const amount=cleanAmount(request.data.amount,500);
 const concept=String(request.data.concept||"Transferencia").trim().slice(0,80)||"Transferencia";
 const me=await db.doc("users/"+uid).get();
 if(!me.exists||me.data().status!=="active")throw new HttpsError("permission-denied","Cuenta no activa.");
 if(String(me.data().email||"").toLowerCase()===email)throw new HttpsError("failed-precondition","No puedes transferirte puntos a ti mismo.");
 const found=await db.collection("users").where("email","==",email).limit(1).get();
 if(found.empty||found.docs[0].data().status!=="active")throw new HttpsError("not-found","No existe un destinatario activo.");
 const toUid=found.docs[0].id;
 const fromRef=db.doc("wallets/"+uid),toRef=db.doc("wallets/"+toUid);
 const usageRef=db.doc("dailyUsage/"+uid+"_"+todayBogota()),txRef=db.collection("transactions").doc();
 await db.runTransaction(async tx=>{
  const [from,to,use]=await Promise.all([tx.get(fromRef),tx.get(toRef),tx.get(usageRef)]);
  if(!from.exists||!to.exists)throw new HttpsError("not-found","Billetera no encontrada.");
  const balance=from.data().balance,used=use.exists?use.data():{amount:0,count:0};
  if(!Number.isSafeInteger(balance)||balance<amount)throw new HttpsError("failed-precondition","Saldo insuficiente.");
  if(Number(used.amount||0)+amount>1000||Number(used.count||0)+1>10)throw new HttpsError("resource-exhausted","Límite diario alcanzado.");
  tx.update(fromRef,{balance:balance-amount,updatedAt:FieldValue.serverTimestamp()});
  tx.update(toRef,{balance:to.data().balance+amount,updatedAt:FieldValue.serverTimestamp()});
  tx.set(usageRef,{uid,date:todayBogota(),amount:Number(used.amount||0)+amount,count:Number(used.count||0)+1});
  tx.set(txRef,{type:"transfer",fromUid:uid,toUid,participants:[uid,toUid],amount,concept,status:"completed",createdAt:FieldValue.serverTimestamp()});
 });
 return {ok:true,transactionId:txRef.id};
});

exports.issuePoints=onCall(async request=>{
 const uid=requireUser(request);
 const amount=cleanAmount(request.data.amount,10000);
 const email=cleanEmail(request.data.recipientEmail);
 const concept=String(request.data.concept||"").trim().slice(0,100);
 if(!concept)throw new HttpsError("invalid-argument","Motivo requerido.");
 const admin=await db.doc("users/"+uid).get();
 if(!admin.exists||admin.data().status!=="active"||admin.data().role!=="admin")throw new HttpsError("permission-denied","Solo administradores pueden emitir puntos.");
 const found=await db.collection("users").where("email","==",email).limit(1).get();
 if(found.empty||found.docs[0].data().status!=="active")throw new HttpsError("not-found","Usuario no encontrado.");
 const target=found.docs[0].id,wallet=db.doc("wallets/"+target),ref=db.collection("transactions").doc();
 await db.runTransaction(async tx=>{
  const w=await tx.get(wallet);
  if(!w.exists)throw new HttpsError("not-found","Billetera no encontrada.");
  const balance=w.data().balance;
  if(!Number.isSafeInteger(balance)||balance<0)throw new HttpsError("failed-precondition","Saldo inválido.");
  tx.update(wallet,{balance:balance+amount,updatedAt:FieldValue.serverTimestamp()});
  tx.set(ref,{type:"issuance",fromUid:null,toUid:target,participants:[target],amount,concept,status:"completed",issuedBy:uid,createdAt:FieldValue.serverTimestamp()});
 });
 return {ok:true,transactionId:ref.id};
});
