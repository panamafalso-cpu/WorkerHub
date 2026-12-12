const {onCall,HttpsError}=require("firebase-functions/v2/https");
const {initializeApp}=require("firebase-admin/app");
const {getFirestore,FieldValue}=require("firebase-admin/firestore");
initializeApp();
const db=getFirestore();
const OWNER_EMAIL="panamafalso@gmail.com";

function requireUser(request){
 if(!request.auth)throw new HttpsError("unauthenticated","Inicia sesión.");
 if(request.auth.token.email_verified!==true)throw new HttpsError("permission-denied","Verifica tu correo.");
 return request.auth.uid;
}
async function requireActive(uid){
 const snap=await db.doc("users/"+uid).get();
 if(!snap.exists||snap.data().status!=="active")throw new HttpsError("permission-denied","Cuenta no activa.");
 return snap.data();
}
async function requireAdmin(uid){
 const user=await requireActive(uid);
 if(user.role!=="admin")throw new HttpsError("permission-denied","Solo administradores pueden hacer esto.");
 return user;
}
function cleanAmount(value,max){
 if(typeof value!=="number"||!Number.isSafeInteger(value)||value<1||value>max)throw new HttpsError("invalid-argument","Cantidad no válida.");
 return value;
}
function cleanText(value,label,max,required=true){
 if(typeof value!=="string")throw new HttpsError("invalid-argument",label+" no válido.");
 const text=value.trim();
 if((required&&!text)||text.length>max)throw new HttpsError("invalid-argument",label+" no válido.");
 return text;
}
function cleanEmail(value){
 if(typeof value!=="string")throw new HttpsError("invalid-argument","Correo requerido.");
 const email=value.trim().toLowerCase();
 if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw new HttpsError("invalid-argument","Correo no válido.");
 return email;
}
function cleanId(value,label){
 if(typeof value!=="string"||!value||value.length>150||!/^[A-Za-z0-9_-]+$/.test(value))throw new HttpsError("invalid-argument",label+" no válido.");
 return value;
}
function todayBogota(){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
async function findActiveUser(email){
 const found=await db.collection("users").where("email","==",email).limit(1).get();
 if(found.empty||found.docs[0].data().status!=="active")throw new HttpsError("not-found","No existe una cuenta activa con ese correo.");
 return {uid:found.docs[0].id,data:found.docs[0].data()};
}

exports.transferPoints=onCall(async request=>{
 const uid=requireUser(request);
 const email=cleanEmail(request.data.recipientEmail);
 const amount=cleanAmount(request.data.amount,500);
 const concept=cleanText(request.data.concept||"Transferencia","Concepto",80,false)||"Transferencia";
 const me=await requireActive(uid);
 if(String(me.email||"").toLowerCase()===email)throw new HttpsError("failed-precondition","No puedes transferirte puntos a ti mismo.");
 const recipient=await findActiveUser(email);
 const toUid=recipient.uid,fromRef=db.doc("wallets/"+uid),toRef=db.doc("wallets/"+toUid);
 const usageRef=db.doc("dailyUsage/"+uid+"_"+todayBogota()),txRef=db.collection("transactions").doc();
 await db.runTransaction(async tx=>{
  const [from,to,use]=await Promise.all([tx.get(fromRef),tx.get(toRef),tx.get(usageRef)]);
  if(!from.exists||!to.exists)throw new HttpsError("not-found","Billetera no encontrada.");
  const balance=from.data().balance,used=use.exists?use.data():{amount:0,count:0};
  const toBalance=to.data().balance;
  if(!Number.isSafeInteger(balance)||balance<amount||!Number.isSafeInteger(toBalance)||toBalance<0||toBalance+amount>Number.MAX_SAFE_INTEGER)throw new HttpsError("failed-precondition","Saldo insuficiente o inválido.");
  if(Number(used.amount||0)+amount>1000||Number(used.count||0)+1>10)throw new HttpsError("resource-exhausted","Límite diario alcanzado.");
  tx.update(fromRef,{balance:balance-amount,updatedAt:FieldValue.serverTimestamp()});
  tx.update(toRef,{balance:toBalance+amount,updatedAt:FieldValue.serverTimestamp()});
  tx.set(usageRef,{uid,date:todayBogota(),amount:Number(used.amount||0)+amount,count:Number(used.count||0)+1});
  tx.set(txRef,{type:"transfer",fromUid:uid,toUid,participants:[uid,toUid],amount,concept,status:"completed",createdAt:FieldValue.serverTimestamp()});
 });
 return {ok:true,transactionId:txRef.id};
});

exports.createActivity=onCall(async request=>{
 const uid=requireUser(request);
 await requireAdmin(uid);
 const title=cleanText(request.data.title,"Título",100);
 const description=cleanText(request.data.description,"Descripción",2000);
 const reward=cleanAmount(request.data.reward,100000);
 let assigneeUid=null;
 const assigneeEmail=String(request.data.assigneeEmail||"").trim();
 if(assigneeEmail)assigneeUid=(await findActiveUser(cleanEmail(assigneeEmail))).uid;
 const ref=db.collection("activities").doc();
 await ref.set({title,description,reward,assigneeUid,active:true,createdBy:uid,createdAt:FieldValue.serverTimestamp()});
 return {ok:true,activityId:ref.id};
});

exports.setActivityActive=onCall(async request=>{
 const uid=requireUser(request);
 await requireAdmin(uid);
 const activityId=cleanId(request.data.activityId,"Actividad");
 if(typeof request.data.active!=="boolean")throw new HttpsError("invalid-argument","Estado no válido.");
 const ref=db.doc("activities/"+activityId);
 const snap=await ref.get();
 if(!snap.exists)throw new HttpsError("not-found","No existe la actividad.");
 await ref.update({active:request.data.active,updatedAt:FieldValue.serverTimestamp(),updatedBy:uid});
 return {ok:true};
});

exports.submitActivity=onCall(async request=>{
 const uid=requireUser(request);
 const user=await requireActive(uid);
 const activityId=cleanId(request.data.activityId,"Actividad");
 const evidence=cleanText(request.data.evidence,"Detalle de entrega",2000);
 const evidenceUrl=cleanText(request.data.evidenceUrl||"","Enlace",500,false);
 if(evidenceUrl&&!/^https:\/\/\S+$/i.test(evidenceUrl))throw new HttpsError("invalid-argument","El enlace debe empezar por https://.");
 const activityRef=db.doc("activities/"+activityId),submissionRef=db.doc("activities/"+activityId+"/submissions/"+uid);
 await db.runTransaction(async tx=>{
  const [activity,previous]=await Promise.all([tx.get(activityRef),tx.get(submissionRef)]);
  if(!activity.exists||activity.data().active!==true)throw new HttpsError("failed-precondition","La actividad ya no está disponible.");
  const task=activity.data();
  if(task.assigneeUid&&task.assigneeUid!==uid)throw new HttpsError("permission-denied","Esta actividad no está asignada a tu cuenta.");
  if(previous.exists&&["pending","approved"].includes(previous.data().status))throw new HttpsError("already-exists","Ya enviaste esta actividad.");
  tx.set(submissionRef,{uid,email:String(user.email||"").toLowerCase(),activityId,evidence,evidenceUrl,status:"pending",submittedAt:FieldValue.serverTimestamp(),reviewedAt:null,reviewedBy:null,reviewNote:""});
 });
 return {ok:true};
});

exports.reviewActivitySubmission=onCall(async request=>{
 const adminUid=requireUser(request);
 await requireAdmin(adminUid);
 const activityId=cleanId(request.data.activityId,"Actividad");
 const targetUid=cleanId(request.data.uid,"Usuario");
 const decision=request.data.decision;
 if(!["approved","rejected"].includes(decision))throw new HttpsError("invalid-argument","Decisión no válida.");
 const note=cleanText(request.data.note||"","Nota",500,false);
 const activityRef=db.doc("activities/"+activityId),submissionRef=db.doc("activities/"+activityId+"/submissions/"+targetUid);
 const walletRef=db.doc("wallets/"+targetUid),txRef=db.collection("transactions").doc();
 await db.runTransaction(async tx=>{
  const [activity,submission,target]=await Promise.all([tx.get(activityRef),tx.get(submissionRef),tx.get(db.doc("users/"+targetUid))]);
  if(!activity.exists||!submission.exists||submission.data().status!=="pending")throw new HttpsError("failed-precondition","La entrega ya fue revisada o no existe.");
  if(!target.exists||target.data().status!=="active")throw new HttpsError("failed-precondition","La cuenta no está activa.");
  let wallet=null;
  if(decision==="approved"){
   wallet=await tx.get(walletRef);
   if(!wallet.exists)throw new HttpsError("not-found","No se encontró la billetera.");
   const balance=wallet.data().balance,reward=activity.data().reward;
   if(!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(reward)||reward<1||balance+reward>Number.MAX_SAFE_INTEGER)throw new HttpsError("failed-precondition","El saldo o la recompensa no son válidos.");
   tx.update(walletRef,{balance:balance+reward,updatedAt:FieldValue.serverTimestamp()});
   tx.set(txRef,{type:"activity_reward",fromUid:null,toUid:targetUid,participants:[targetUid],amount:reward,concept:activity.data().title,status:"completed",activityId,issuedBy:adminUid,createdAt:FieldValue.serverTimestamp()});
  }
  tx.update(submissionRef,{status:decision,reviewedAt:FieldValue.serverTimestamp(),reviewedBy:adminUid,reviewNote:note});
 });
 return {ok:true,decision};
});

exports.setAccountRole=onCall(async request=>{
 const uid=requireUser(request);
 await requireAdmin(uid);
 const email=cleanEmail(request.data.email);
 const role=request.data.role;
 if(!["user","admin"].includes(role))throw new HttpsError("invalid-argument","Rol no válido.");
 if(email===OWNER_EMAIL&&role!=="admin")throw new HttpsError("failed-precondition","La cuenta principal no puede perder el rol administrador.");
 const target=await findActiveUser(email);
 await db.doc("users/"+target.uid).update({role,roleUpdatedAt:FieldValue.serverTimestamp(),roleUpdatedBy:uid});
 return {ok:true,uid:target.uid,role};
});
