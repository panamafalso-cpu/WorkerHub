import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, sendEmailVerification, sendPasswordResetEmail, setPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, writeBatch, collection, query, where, orderBy, limit, getDocs, serverTimestamp, addDoc, updateDoc, runTransaction, increment } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

let auth,db,profile,mode="login",registrationTask=null,usersCache=[],currentWalletBalance=0,withdrawalCreditsCache=[];
const firebaseConfig={apiKey:"AIzaSyAhLDd6dgvgXBjoeGLg-SbckVX8LrO9kpc",authDomain:"workerhub-ba16a.firebaseapp.com",projectId:"workerhub-ba16a",appId:"1:642589758241:web:347b7eda6ef34e26806460"};
const ready=Object.values(firebaseConfig).every(v=>v&&!v.startsWith("PEGA_AQUI"));
let authReady=Promise.resolve();
if(ready){const firebaseApp=initializeApp(firebaseConfig);auth=getAuth(firebaseApp);db=getFirestore(firebaseApp);authReady=setPersistence(auth,browserSessionPersistence);}
const $=id=>document.getElementById(id);
const isOwnerAccount=user=>(user?.email||"").trim().toLowerCase()==="panamafalso@gmail.com";
const hasAdminAccess=()=>profile?.role==="admin"||profile?.role==="owner"||isOwnerAccount(auth?.currentUser);
const amountLimit=()=>hasAdminAccess()?Number.MAX_SAFE_INTEGER:1000000;
const transferLimit=()=>isOwnerAccount(auth?.currentUser)||profile?.role==="admin"?Number.MAX_SAFE_INTEGER:1000000;
const strongPassword=p=>p.length>=12&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/[0-9]/.test(p)&&/[^A-Za-z0-9]/.test(p);
function msg(id,text,error=false){const el=$(id);if(!el)return;el.textContent=text;el.classList.toggle("error",error)}
async function attempt(step,operation){try{return await operation()}catch(e){e.message=step+" ("+(e.code||"error")+"): "+(e.message||"sin detalle");throw e}}
function errorText(e){const map={"auth/invalid-credential":"Correo o contraseña incorrectos.","auth/user-not-found":"Correo o contraseña incorrectos.","auth/wrong-password":"Correo o contraseña incorrectos.","auth/email-already-in-use":"No se pudo crear la cuenta con esos datos. Si ya tienes cuenta, inicia sesión.","auth/weak-password":"Usa al menos 12 caracteres con mayúsculas, minúsculas, números y símbolos.","auth/invalid-email":"Escribe un correo válido.","auth/too-many-requests":"Demasiados intentos. Espera un momento e inténtalo de nuevo.","auth/network-request-failed":"No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.","auth/operation-not-allowed":"El acceso por correo no está habilitado en Firebase.","auth/unauthorized-domain":"Este dominio aún no está autorizado en Firebase.","app/weak-password":"Usa al menos 12 caracteres con mayúsculas, minúsculas, números y símbolos.","functions/failed-precondition":"No se pudo completar: revisa el estado de la actividad, entrega o cuenta.","functions/permission-denied":"La cuenta no tiene permisos para esta operación.","functions/not-found":"No se encontró una cuenta o actividad activa.","functions/already-exists":"Ya existe una entrega pendiente o aprobada para esta actividad.","functions/resource-exhausted":"Se alcanzó un límite de uso.","functions/unauthenticated":"Inicia sesión y verifica tu correo.","functions/unavailable":"El servicio no está disponible por el momento."};return map[e.code]||((e?.code||e?.message)?`Error de Firebase (${e.code||"sin código"}): ${e.message||"revisa las reglas de acceso."}`:"No se pudo completar la operación. Inténtalo de nuevo.")}
function showLogin(){$("auth-view").classList.remove("hidden");$("app-view").classList.add("hidden");$("user-area").classList.add("hidden")}
function showDashboard(){$("auth-view").classList.add("hidden");$("app-view").classList.remove("hidden");$("user-area").classList.remove("hidden")}
function showVerification(){showLogin();$("verify-actions").classList.remove("hidden")}
function hideVerification(){$("verify-actions").classList.add("hidden")}
function setMode(next){mode=next;document.querySelectorAll(".tab").forEach(t=>t.classList.toggle("active",t.dataset.tab===mode));$("auth-submit").textContent=mode==="login"?"Entrar":"Crear cuenta";$("password-reset").classList.toggle("hidden",mode!=="login");$("password").minLength=mode==="login"?8:12;$("password").maxLength=128;$("password").autocomplete=mode==="login"?"current-password":"new-password";$("password").placeholder=mode==="login"?"Tu contraseña":"12+ caracteres: mayúscula, minúscula, número y símbolo";msg("auth-message","");hideVerification()}
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node}
function button(text,className,attrs={}){const b=el("button","button "+className,text);b.type="button";Object.entries(attrs).forEach(([k,v])=>b.setAttribute(k,v));return b}
function dateText(value){return value?.toDate?.().toLocaleString("es-CO")||"—"}
function moneyText(value){return "$"+Number(value||0).toLocaleString("es-CO")}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.tab)));
$("password-reset").addEventListener("click",async()=>{const email=$("email").value.trim().toLowerCase(),control=$("password-reset");if(!email){msg("auth-message","Escribe tu correo para recibir las instrucciones.",true);$("email").focus();return}if(!$("email").checkValidity()){msg("auth-message","Escribe un correo válido.",true);$("email").focus();return}control.disabled=true;try{await authReady;auth.languageCode="es";await sendPasswordResetEmail(auth,email);msg("auth-message","Si el correo corresponde a una cuenta, recibirás instrucciones para restablecer la contraseña.")}catch(e){if(["auth/user-not-found","auth/invalid-email"].includes(e.code)){msg("auth-message","Si el correo corresponde a una cuenta, recibirás instrucciones para restablecer la contraseña.")}else msg("auth-message","No se pudo solicitar el correo. Espera un momento e inténtalo de nuevo.",true)}finally{control.disabled=false}});

$("auth-form").addEventListener("submit",async e=>{e.preventDefault();const btn=$("auth-submit");btn.disabled=true;try{if(!ready)throw new Error("Firebase no está configurado.");await authReady;const email=$("email").value.trim().toLowerCase(),password=$("password").value;if(mode==="register"){if(!strongPassword(password))throw {code:"app/weak-password"};registrationTask=(async()=>{const credential=await createUserWithEmailAndPassword(auth,email,password);await sendEmailVerification(credential.user);return credential.user})();await registrationTask;showVerification();msg("auth-message","Cuenta creada. Verifica tu correo y vuelve a iniciar sesión para activar el perfil.")}else{await signInWithEmailAndPassword(auth,email,password)}}catch(e){msg("auth-message",errorText(e),true)}finally{registrationTask=null;btn.disabled=false}});
$("logout").addEventListener("click",()=>signOut(auth));
$("auth-logout").addEventListener("click",()=>signOut(auth));
$("resend-verification").addEventListener("click",async()=>{try{const user=auth.currentUser;if(!user){msg("auth-message","Inicia sesión para reenviar la verificación.",true);return}await sendEmailVerification(user);msg("auth-message","Te enviamos otro correo de verificación.")}catch(e){msg("auth-message",errorText(e),true)}});
$("verify-email").addEventListener("click",async()=>{try{const user=auth.currentUser;if(!user){msg("auth-message","Inicia sesión de nuevo después de verificar el correo.",true);return}await user.reload();await user.getIdToken(true);if(!user.emailVerified){msg("auth-message","Aún no aparece verificado. Revisa tu correo o solicita otro enlace.",true);return}await handleSignedInUser(user)}catch(e){msg("auth-message",errorText(e),true)}});
function newAccountNumber(){const bytes=new Uint8Array(8);crypto.getRandomValues(bytes);let value=0n;for(const byte of bytes)value=(value<<8n)|BigInt(byte);return (100000000000000n+value%900000000000000n).toString()}
async function ensureAccountNumber(user){
 const userRef=doc(db,"users",user.uid);
 for(let attemptNumber=0;attemptNumber<5;attemptNumber++){
  const candidate=newAccountNumber();
  const result=await runTransaction(db,async transaction=>{
   const current=await transaction.get(userRef);if(!current.exists())throw new Error("No se encontró el perfil de la cuenta.");
   const profileData=current.data();
   if(profileData.accountNumber){
    const numberRef=doc(db,"accountNumbers",profileData.accountNumber),mapping=await transaction.get(numberRef);
    if(mapping.exists()&&mapping.data().uid!==user.uid)throw new Error("El número de cuenta está asociado a otro usuario.");
    if(!mapping.exists())transaction.set(numberRef,{uid:user.uid,createdAt:serverTimestamp()});
    return profileData.accountNumber;
   }
   const numberRef=doc(db,"accountNumbers",candidate),mapping=await transaction.get(numberRef);
   if(mapping.exists())return null;
   transaction.set(numberRef,{uid:user.uid,createdAt:serverTimestamp()});
   transaction.update(userRef,{accountNumber:candidate});
   return candidate;
  });
  if(result)return result;
 }
 throw new Error("No se pudo asignar un número de cuenta. Inténtalo de nuevo.");
}
async function ensureProfileAndWallet(user){
 const userRef=doc(db,"users",user.uid),walletRef=doc(db,"wallets",user.uid);let p=await attempt("leer perfil",()=>getDoc(userRef));
 if(!p.exists()){const batch=writeBatch(db),email=(user.email||"").trim().toLowerCase();batch.set(userRef,{email,displayName:email.split("@")[0].slice(0,40)||"Worker",role:"user",status:"active",createdAt:serverTimestamp()});batch.set(walletRef,{ownerUid:user.uid,balance:0,updatedAt:serverTimestamp()});await attempt("crear perfil y billetera",()=>batch.commit());p=await attempt("recargar perfil",()=>getDoc(userRef))}
 if(!p.exists()||p.data().status!=="active")throw new Error("Cuenta no habilitada. Contacta al administrador.");
 let w=await attempt("leer billetera",()=>getDoc(walletRef));if(!w.exists()){await attempt("crear billetera",()=>setDoc(walletRef,{ownerUid:user.uid,balance:0,updatedAt:serverTimestamp()}));w=await attempt("verificar billetera",()=>getDoc(walletRef))}
 if(!w.exists()||w.data().ownerUid!==user.uid)throw new Error("No se pudo preparar la billetera.");const accountNumber=await attempt("preparar número de cuenta",()=>ensureAccountNumber(user));return {...p.data(),accountNumber}
}
async function refreshBalanceAndHistory(){
 const user=auth.currentUser;if(!user)return;
 const wallet=await attempt("leer saldo",()=>getDoc(doc(db,"wallets",user.uid)));let result;try{const pages=await Promise.all([getDocs(query(collection(db,"transactions"),where("toUid","==",user.uid),limit(100))),getDocs(query(collection(db,"transactions"),where("fromUid","==",user.uid),limit(100)))]);const entries=new Map();pages.forEach(page=>page.forEach(item=>entries.set(item.id,item)));result={empty:entries.size===0,docs:[...entries.values()]}}catch(e){const body=$("history");body.replaceChildren();const row=el("tr"),cell=el("td","empty","No se pudieron cargar los movimientos.");cell.colSpan=4;row.append(cell);body.append(row);return}
 currentWalletBalance=wallet.exists()?Number(wallet.data().balance||0):0;$("balance").textContent=isOwnerAccount(user)?"∞":moneyText(currentWalletBalance);
 const body=$("history");body.replaceChildren();if(result.empty){body.append(el("tr","",undefined));const row=body.lastChild,cell=el("td","empty","Todavía no hay movimientos.");cell.colSpan=4;row.append(cell);return}
 result.docs.sort((a,b)=>(b.data().createdAt?.toMillis?.()||0)-(a.data().createdAt?.toMillis?.()||0)).slice(0,30).forEach(s=>{const t=s.data(),incoming=t.toUid===user.uid,positive=incoming,tr=el("tr");const label=t.type==="activity_reward"?(incoming?"Recompensa recibida":"Recompensa pagada"):t.type==="admin_withdrawal"?(incoming?"Descuento recibido":"Descuento de saldo"):t.type==="admin_issuance"?"Crédito del admin":incoming?"Recibido":t.type==="issuance"?"Emisión":"Enviado";[label,t.concept||"—",dateText(t.createdAt),(positive?"+":"−")+moneyText(t.amount)+" pts"].forEach((v,i)=>{const td=el("td",i===3?(positive?"positive":"negative")+" right":"",v);tr.append(td)});body.append(tr)})
}
async function sendPoints(event){
 event.preventDefault();const form=event.currentTarget,submit=form.querySelector("button[type=submit]"),notice=$("transfer-message"),user=auth.currentUser;
 const recipientNumber=$("recipient-number").value.trim(),amount=Number($("transfer-amount").value),concept=$("transfer-concept").value.trim()||"Transferencia entre usuarios";
 notice.textContent="";notice.classList.remove("error");
 if(!/^[0-9]{15}$/.test(recipientNumber)){msg("transfer-message","Escribe el número de cuenta de 15 dígitos.",true);return}
 if(!Number.isSafeInteger(amount)||amount<1||amount>transferLimit()||(!isOwnerAccount(user)&&amount>currentWalletBalance)){msg("transfer-message",isOwnerAccount(user)?"La cantidad debe estar entre 1 y el máximo seguro de WorkerBank.":amount>currentWalletBalance?"No tienes saldo suficiente.":"El máximo por envío es $1.000.000.",true);return}
 submit.disabled=true;
 try{
  const account=await attempt("buscar cuenta destinataria",()=>getDoc(doc(db,"accountNumbers",recipientNumber)));if(!account.exists())throw new Error("No se encontró una cuenta con ese número.");const recipientUid=account.data().uid;if(recipientUid===user.uid)throw new Error("No puedes enviarte puntos a tu propia cuenta.");
  const transferRef=doc(collection(db,"transactions")),fromRef=doc(db,"wallets",user.uid),toRef=doc(db,"wallets",recipientUid);
  const batch=writeBatch(db);
  if(isOwnerAccount(user))batch.update(fromRef,{updatedAt:serverTimestamp(),lastTransferId:transferRef.id});else batch.update(fromRef,{balance:increment(-amount),updatedAt:serverTimestamp(),lastTransferId:transferRef.id});
  batch.update(toRef,{balance:increment(amount),updatedAt:serverTimestamp(),lastTransferId:transferRef.id});
  batch.set(transferRef,{type:"transfer",fromUid:user.uid,toUid:recipientUid,participants:[user.uid,recipientUid],amount,concept,status:"completed",createdAt:serverTimestamp()});\n  if(hasAdminAccess())batch.set(doc(db,"users",recipientUid,"withdrawableCredits",transferRef.id),{ownerUid:recipientUid,sourceUid:user.uid,amount,reversedAmount:0,transactionId:transferRef.id,createdAt:serverTimestamp(),lastWithdrawalId:null});
  await attempt("enviar puntos",()=>batch.commit());
  form.reset();msg("transfer-message","Transferencia completada.");await refreshBalanceAndHistory()
 }catch(e){msg("transfer-message",errorText(e),true)}finally{submit.disabled=false}
}
async function loadActivities(){
 const uid=auth.currentUser.uid,list=$("activities-list");list.replaceChildren();
 try{
  const queries=[query(collection(db,"activities"),where("active","==",true),where("assigneeUid","==",null),limit(50)),query(collection(db,"activities"),where("active","==",true),where("assigneeUid","==",uid),limit(50))];
  const results=await Promise.all(queries.map(getDocs)),all=new Map();results.forEach(s=>s.forEach(d=>all.set(d.id,{id:d.id,...d.data()})));
  if(!all.size){list.append(el("p","empty","Todavía no tienes actividades asignadas."));return}
  const submissions=await Promise.all([...all.values()].map(async task=>{const snap=await getDoc(doc(db,"activities",task.id,"submissions",uid));return [task.id,snap.exists()?snap.data():null]}));
  const byTask=new Map(submissions);[...all.values()].sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0)).forEach(task=>list.append(renderWorkerActivity(task,byTask.get(task.id))))
 }catch(e){list.append(el("p","message error",errorText(e)))}
}
function renderWorkerActivity(task,submission){
 const card=el("article","activity-card"),top=el("div","activity-top"),main=el("div"),title=el("h3","",task.title),desc=el("p","",task.description),reward=el("span","reward",moneyText(task.reward)+" pts");
 main.append(title,desc);top.append(main,reward);card.append(top);
 if(submission){
  const statusName={pending:"En revisión",approved:"Aprobada · pagada",rejected:"Requiere cambios"}[submission.status]||submission.status;
  card.append(el("span","status "+submission.status,statusName));
  if(submission.reviewNote)card.append(el("p","", "Nota del revisor: "+submission.reviewNote));
 }
 if(!submission||submission.status==="rejected"){
  const form=el("form"),label1=el("label","","Cuéntanos qué completaste"),evidence=document.createElement("textarea");evidence.required=true;evidence.maxLength=2000;evidence.rows=3;evidence.placeholder="Describe brevemente el trabajo realizado";
  const label2=el("label","","Enlace de evidencia (opcional)"),url=document.createElement("input");url.type="url";url.maxLength=500;url.placeholder="https://…";
  const submit=el("button","button primary full","Enviar entrega");submit.type="submit";const message=el("p","message");
  form.append(label1,evidence,label2,url,submit,message);form.addEventListener("submit",async event=>{event.preventDefault();submit.disabled=true;try{
   const user=auth.currentUser,submissionRef=doc(db,"activities",task.id,"submissions",user.uid),activityRef=doc(db,"activities",task.id);
   await runTransaction(db,async transaction=>{
    const [activitySnap,previous]=await Promise.all([transaction.get(activityRef),transaction.get(submissionRef)]);
    if(!activitySnap.exists()||activitySnap.data().active!==true)throw new Error("Esta actividad ya no está disponible.");
    const current=activitySnap.data();if(current.assigneeUid&&current.assigneeUid!==user.uid)throw new Error("La actividad no está asignada a tu cuenta.");
    if(previous.exists()&&["pending","approved"].includes(previous.data().status))throw new Error("Ya enviaste esta actividad.");
    const submission={uid:user.uid,email:(user.email||"").toLowerCase(),activityId:task.id,evidence:evidence.value.trim(),evidenceUrl:url.value.trim(),status:"pending",submittedAt:serverTimestamp(),reviewedAt:null,reviewedBy:null,reviewNote:""};
    if(previous.exists())transaction.update(submissionRef,submission);else transaction.set(submissionRef,submission);
   });
   message.textContent="Entrega enviada para revisión.";await refresh()
  }catch(e){message.textContent=errorText(e);message.classList.add("error")}finally{submit.disabled=false}});card.append(form)
 }
 return card
}
async function loadAdmin(){
 if(!hasAdminAccess())return;
 await Promise.all([loadAdminUsers(),loadAdminActivities()])
}
async function loadAdminUsers(){
 try{
  const result=await getDocs(query(collection(db,"users"),orderBy("email"),limit(200)));
  usersCache=result.docs.map(d=>({uid:d.id,...d.data()}));const assignee=$("activity-assignee"),roleUser=$("role-user"),issuanceUser=$("issuance-user"),withdrawalUser=$("withdrawal-user"),directory=$("user-directory");
  assignee.replaceChildren(new Option("Todo el equipo",""));roleUser.replaceChildren(new Option("Selecciona una cuenta",""));issuanceUser.replaceChildren(new Option("Selecciona una cuenta",""));withdrawalUser.replaceChildren(new Option("Selecciona una cuenta",""));
  directory.replaceChildren();
  usersCache.filter(u=>u.status==="active").forEach(u=>{
   const label=u.email||u.displayName||u.uid;
   assignee.add(new Option(label,u.email||""));if(!isOwnerAccount({email:u.email}))roleUser.add(new Option(label+" · "+(u.role==="admin"?"admin":"usuario"),u.email||""));issuanceUser.add(new Option(label+" · "+(isOwnerAccount({email:u.email})?"owner":u.role==="admin"?"admin":"usuario"),u.email||""));if(u.uid!==auth.currentUser.uid)withdrawalUser.add(new Option(label+" · "+(isOwnerAccount({email:u.email})?"owner":u.role==="admin"?"admin":"usuario"),u.email||""));
   const row=el("div","user-row"),labelNode=el("span","",label),roleNode=el("span","status "+(isOwnerAccount({email:u.email})||u.role==="admin"?"active":""),isOwnerAccount({email:u.email})?"OWNER":u.role==="admin"?"ADMIN":"USUARIO"),reset=button("Enviar enlace de restablecimiento","quiet");reset.title="Enviar a esta cuenta un correo para que su titular cambie la contraseña.";reset.addEventListener("click",async()=>{if(!hasAdminAccess()||!u.email)return;reset.disabled=true;try{auth.languageCode="es";await sendPasswordResetEmail(auth,u.email);reset.disabled=true;reset.textContent="Correo solicitado";reset.title="Si la cuenta admite restablecimiento, Firebase enviará instrucciones a su correo."}catch(e){reset.textContent="No se pudo enviar";reset.disabled=false}});row.append(labelNode,roleNode,reset);directory.append(row)
  });
  if(!usersCache.length)directory.append(el("p","empty","No hay cuentas disponibles."));
 }catch(e){$("user-directory").replaceChildren(el("p","message error",errorText(e)))}
}
async function loadAdminActivities(){
 const activitiesBox=$("admin-activities"),reviewBox=$("review-list");activitiesBox.replaceChildren();reviewBox.replaceChildren();
 try{
  const result=await getDocs(query(collection(db,"activities"),orderBy("createdAt","desc"),limit(50)));
  if(result.empty)activitiesBox.append(el("p","empty","Aún no hay actividades publicadas."));
  for(const snap of result.docs){
   const task={id:snap.id,...snap.data()};activitiesBox.append(renderAdminActivity(task));
   const submissions=await getDocs(query(collection(db,"activities",task.id,"submissions"),where("status","==","pending"),limit(30)));
   submissions.docs.sort((a,b)=>(b.data().submittedAt?.toMillis?.()||0)-(a.data().submittedAt?.toMillis?.()||0)).forEach(s=>reviewBox.append(renderReview(task,s.id,s.data())))
  }
  if(!reviewBox.children.length)reviewBox.append(el("p","empty","No hay entregas pendientes de revisión."));
 }catch(e){activitiesBox.append(el("p","message error",errorText(e)));reviewBox.append(el("p","message error",errorText(e)))}
}
function renderAdminActivity(task){
 const card=el("article","activity-card"),top=el("div","activity-top"),body=el("div"),h=el("h3","",task.title),p=el("p","",task.description),reward=el("span","reward",moneyText(task.reward)+" pts");
 body.append(h,p,el("span","status "+(task.active?"active":"inactive"),task.active?"Activa":"Cerrada"));
 const assignee=usersCache.find(u=>u.uid===task.assigneeUid);body.append(el("p","small muted",task.assigneeUid?"Asignada a "+(assignee?.email||"una cuenta"):"Asignada a todo el equipo"));
 top.append(body,reward);card.append(top);
 const toggle=button(task.active?"Cerrar actividad":"Reabrir actividad",task.active?"quiet":"primary");toggle.addEventListener("click",async()=>{toggle.disabled=true;try{await updateDoc(doc(db,"activities",task.id),{active:!task.active,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});await loadAdminActivities()}catch(e){alert(errorText(e));toggle.disabled=false}});card.append(toggle);return card
}
function renderReview(task,uid,data){
 const card=el("article","review-card"),top=el("div","activity-top"),summary=el("div"),name=el("h3","",data.email||uid);
 summary.append(name,el("p","",task.title+" · recompensa: "+moneyText(task.reward)+" pts"),el("p","",data.evidence));
 if(data.evidenceUrl){const link=document.createElement("a");link.href=data.evidenceUrl;link.target="_blank";link.rel="noopener noreferrer";link.className="evidence-url";link.textContent="Abrir evidencia";summary.append(link)}
 top.append(summary,el("span","status pending","Pendiente"));card.append(top);
 const note=document.createElement("input");note.maxLength=500;note.placeholder="Nota para la persona (opcional)";card.append(note);
 const actions=el("div","review-actions"),approve=button("Aprobar y pagar","primary"),reject=button("Pedir cambios","danger");actions.append(approve,reject);card.append(actions);
 async function review(decision,control){control.disabled=true;approve.disabled=true;reject.disabled=true;try{
  const activityRef=doc(db,"activities",task.id),submissionRef=doc(db,"activities",task.id,"submissions",uid);
  await runTransaction(db,async transaction=>{
   const ownerApprover=isOwnerAccount(auth.currentUser),payerRef=doc(db,"wallets",auth.currentUser.uid),reads=[transaction.get(activityRef),transaction.get(submissionRef)];
   if(decision==="approved"&&!ownerApprover)reads.push(transaction.get(payerRef));
   const [activitySnap,submissionSnap,payerSnap]=await Promise.all(reads);
   if(!activitySnap.exists()||!submissionSnap.exists()||submissionSnap.data().status!=="pending")throw new Error("La entrega ya fue revisada o no existe.");
   const activity=activitySnap.data(),reward=activity.reward,payoutId=task.id+"_"+uid;
   if(decision==="approved"){
    if(!Number.isSafeInteger(reward)||reward<1||reward>Number.MAX_SAFE_INTEGER)throw new Error("La recompensa de la actividad no es válida.");
    if(!ownerApprover&&(!payerSnap?.exists()||Number(payerSnap.data().balance||0)<reward))throw new Error("Saldo insuficiente. La recompensa se descuenta de tu saldo de admin.");
    if(!ownerApprover)transaction.update(payerRef,{balance:increment(-reward),updatedAt:serverTimestamp(),lastPayoutId:payoutId});
    transaction.update(doc(db,"wallets",uid),{balance:increment(reward),updatedAt:serverTimestamp(),lastPayoutId:payoutId});
    transaction.set(doc(db,"transactions",payoutId),{type:"activity_reward",fromUid:auth.currentUser.uid,toUid:uid,participants:[auth.currentUser.uid,uid],amount:reward,concept:activity.title,status:"completed",activityId:task.id,issuedBy:auth.currentUser.uid,createdAt:serverTimestamp()});\n    transaction.set(doc(db,"users",uid,"withdrawableCredits",payoutId),{ownerUid:uid,sourceUid:auth.currentUser.uid,amount:reward,reversedAmount:0,transactionId:payoutId,createdAt:serverTimestamp(),lastWithdrawalId:null});
   }
   transaction.update(submissionRef,{status:decision,reviewedAt:serverTimestamp(),reviewedBy:auth.currentUser.uid,reviewNote:note.value.trim()});
  });
  await refresh()
 }catch(e){card.append(el("p","message error",errorText(e)));control.disabled=false;approve.disabled=false;reject.disabled=false}}
 approve.addEventListener("click",()=>review("approved",approve));reject.addEventListener("click",()=>review("rejected",reject));return card
}
async function refresh(){
 await Promise.all([refreshBalanceAndHistory(),loadActivities()]);
 if(hasAdminAccess())await loadAdmin()
}
async function handleSignedInUser(user){
 profile=await ensureProfileAndWallet(user);if(isOwnerAccount(user)&&profile.role!=="owner"){await updateDoc(doc(db,"users",user.uid),{role:"owner",roleUpdatedAt:serverTimestamp(),roleUpdatedBy:user.uid});profile={...profile,role:"owner"}}$("account-id").value=profile.accountNumber||"";$("user-email").textContent=user.email||"";$("welcome-name").textContent=profile.displayName||user.email.split("@")[0];
 const admin=hasAdminAccess(),owner=isOwnerAccount(user);$("transfer-amount").max=String(transferLimit());$("transfer-limit-label").textContent=owner?"Cantidad ($ virtuales; saldo ∞)":admin?"Cantidad ($ virtuales; hasta tu saldo)":"Cantidad ($ virtuales; máximo $1.000.000 por envío)";$("role-pill").textContent=owner?"OWNER":admin?"ADMINISTRADOR":"USUARIO";$("issuance-amount").max=String(Number.MAX_SAFE_INTEGER);$("issuance-limit-label").textContent=owner?"Cantidad para crear puntos ($ virtuales)":"Solo el owner puede crear puntos";$("issuance-panel").classList.toggle("hidden",!owner);$("activity-reward").max=String(Number.MAX_SAFE_INTEGER);$("activity-reward-limit-label").textContent="Recompensa ($ virtuales; paga el admin que aprueba)";$("admin-panel").classList.toggle("hidden",!admin);hideVerification();showDashboard();await refresh()
}
async function handleAuthState(user){
 if(!user){profile=null;usersCache=[];hideVerification();showLogin();return}
 if(registrationTask){try{await registrationTask}catch{return}}
 try{await user.reload();await user.getIdToken(true)}catch(e){msg("auth-message",errorText(e),true);return}
 if(!user.emailVerified){profile=null;showVerification();msg("auth-message","Verifica tu correo para habilitar la cuenta.");return}
 try{hideVerification();await handleSignedInUser(user)}catch(e){profile=null;showLogin();msg("auth-message",errorText(e),true)}
}
$("create-activity-form").addEventListener("submit",async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{
 const assigneeEmail=$("activity-assignee").value,assignee=assigneeEmail?usersCache.find(u=>u.email===assigneeEmail):null;
 if(assigneeEmail&&!assignee)throw new Error("No se encontró la cuenta seleccionada.");
 await addDoc(collection(db,"activities"),{title:$("activity-title").value.trim(),description:$("activity-description").value.trim(),reward:Number($("activity-reward").value),assigneeUid:assignee?.uid||null,active:true,createdBy:auth.currentUser.uid,createdAt:serverTimestamp()});
 e.target.reset();msg("activity-message","Actividad publicada.");await loadAdminActivities();await loadActivities()
 }catch(err){msg("activity-message",errorText(err),true)}finally{submit.disabled=false}});
$("issue-points-form").addEventListener("submit",async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{
 if(!isOwnerAccount(auth.currentUser))throw new Error("Solo el owner puede acreditar puntos sin actividad.");
 const target=usersCache.find(u=>u.email===$("issuance-user").value);if(!target||target.status!=="active")throw new Error("Selecciona una cuenta activa.");
 if(target.uid===auth.currentUser.uid&&!isOwnerAccount(auth.currentUser))throw new Error("Solo el owner puede acreditarse puntos a sí mismo.");
 const amount=Number($("issuance-amount").value);if(!Number.isSafeInteger(amount)||amount<1||amount>Number.MAX_SAFE_INTEGER)throw new Error("La cantidad debe estar entre 1 y el máximo seguro.");
 const concept=$("issuance-concept").value.trim()||(isOwnerAccount(auth.currentUser)?"Emisión del owner":"Emisión administrativa");
 const entryRef=doc(collection(db,"transactions")),walletRef=doc(db,"wallets",target.uid),batch=writeBatch(db);
 batch.update(walletRef,{balance:increment(amount),updatedAt:serverTimestamp(),lastAdminIssuanceId:entryRef.id});
 batch.set(entryRef,{type:"admin_issuance",fromUid:null,toUid:target.uid,participants:[target.uid],amount,concept,status:"completed",issuedBy:auth.currentUser.uid,createdAt:serverTimestamp()});\n batch.set(doc(db,"users",target.uid,"withdrawableCredits",entryRef.id),{ownerUid:target.uid,sourceUid:auth.currentUser.uid,amount,reversedAmount:0,transactionId:entryRef.id,createdAt:serverTimestamp(),lastWithdrawalId:null});
 await attempt("acreditar puntos sin actividad",()=>batch.commit());
 e.target.reset();msg("issue-points-message","Puntos acreditados y registrados en el historial.");await refreshBalanceAndHistory()
 }catch(err){msg("issue-points-message",errorText(err),true)}finally{submit.disabled=false}});
async function loadWithdrawableCredits(){
 const target=usersCache.find(u=>u.email===$("withdrawal-user").value),select=$("withdrawal-credit"),amountInput=$("withdrawal-amount");
 select.replaceChildren(new Option("Selecciona un abono reciente",""));withdrawalCreditsCache=[];amountInput.value="";amountInput.max="0";
 if(!target)return;
 try{
  const result=await getDocs(query(collection(db,"users",target.uid,"withdrawableCredits"),where("sourceUid","==",auth.currentUser.uid),limit(200))),cutoff=Date.now()-24*60*60*1000;
  withdrawalCreditsCache=result.docs.map(d=>({id:d.id,...d.data()})).filter(c=>c.createdAt?.toMillis?.()>=cutoff&&Number.isSafeInteger(c.amount)&&Number.isSafeInteger(c.reversedAmount)&&c.amount>c.reversedAmount);
  withdrawalCreditsCache.forEach(c=>select.add(new Option(moneyText(c.amount-c.reversedAmount)+" disponibles · "+dateText(c.createdAt),c.id)));
  if(!withdrawalCreditsCache.length)select.replaceChildren(new Option("No hay abonos tuyos en las últimas 24 horas",""));
 }catch(err){select.replaceChildren(new Option("No se pudieron cargar los abonos",""));msg("withdrawal-message",errorText(err),true)}
}
$("withdrawal-user").addEventListener("change",loadWithdrawableCredits);
$("withdrawal-credit").addEventListener("change",()=>{const credit=withdrawalCreditsCache.find(c=>c.id===$("withdrawal-credit").value);$("withdrawal-amount").max=credit?String(credit.amount-credit.reversedAmount):"0";$("withdrawal-amount").value=""});
$("withdraw-points-form").addEventListener("submit",async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{
 if(!hasAdminAccess())throw new Error("Solo un admin o el owner puede retirar puntos.");
 const target=usersCache.find(u=>u.email===$("withdrawal-user").value);if(!target||target.status!=="active")throw new Error("Selecciona una cuenta activa.");
 if(target.uid===auth.currentUser.uid)throw new Error("No puedes retirar puntos de tu propia cuenta.");
 const creditId=$("withdrawal-credit").value,credit=withdrawalCreditsCache.find(c=>c.id===creditId);if(!credit)throw new Error("Elige un abono reciente hecho por tu cuenta.");
 const amount=Number($("withdrawal-amount").value),available=credit.amount-credit.reversedAmount;if(!Number.isSafeInteger(amount)||amount<1||amount>available)throw new Error("El importe supera el saldo de ese abono disponible para retirar.");
 const concept=$("withdrawal-concept").value.trim()||"Retiro administrativo";
 const actorUid=auth.currentUser.uid,targetUserRef=doc(db,"users",target.uid),sourceRef=doc(db,"wallets",target.uid),destinationRef=doc(db,"wallets",actorUid),creditRef=doc(db,"users",target.uid,"withdrawableCredits",creditId),entryRef=doc(collection(db,"transactions"));
 await runTransaction(db,async transaction=>{
  const [targetSnap,sourceSnap,destinationSnap,creditSnap]=await Promise.all([transaction.get(targetUserRef),transaction.get(sourceRef),transaction.get(destinationRef),transaction.get(creditRef)]);
  if(!targetSnap.exists()||targetSnap.data().status!=="active"||!sourceSnap.exists()||!destinationSnap.exists()||!creditSnap.exists())throw new Error("La cuenta o el abono seleccionado ya no está disponible.");
  const source=sourceSnap.data(),destination=destinationSnap.data(),creditData=creditSnap.data(),sourceIsOwner=(targetSnap.data().email||"").trim().toLowerCase()==="panamafalso@gmail.com"||targetSnap.data().role==="owner";
  const freshAvailable=creditData.amount-creditData.reversedAmount;
  if(creditData.ownerUid!==target.uid||creditData.sourceUid!==actorUid||creditData.createdAt?.toMillis?.()<Date.now()-24*60*60*1000||amount>freshAvailable)throw new Error("Este abono ya no se puede retirar: debe ser tuyo, reciente y tener saldo disponible.");
  if(!sourceIsOwner&&(!Number.isSafeInteger(source.balance)||source.balance<amount))throw new Error("La cuenta ya no conserva suficientes puntos para este retiro.");
  if(!Number.isSafeInteger(destination.balance)||destination.balance>Number.MAX_SAFE_INTEGER-amount)throw new Error("El saldo que recibes superaría el máximo seguro.");
  transaction.update(creditRef,{reversedAmount:increment(amount),lastWithdrawalId:entryRef.id});
  if(sourceIsOwner)transaction.update(sourceRef,{updatedAt:serverTimestamp(),lastAdminWithdrawalId:entryRef.id});
  else transaction.update(sourceRef,{balance:increment(-amount),updatedAt:serverTimestamp(),lastAdminWithdrawalId:entryRef.id});
  transaction.update(destinationRef,{balance:increment(amount),updatedAt:serverTimestamp(),lastAdminWithdrawalId:entryRef.id});
  transaction.set(entryRef,{type:"admin_withdrawal",fromUid:target.uid,toUid:actorUid,participants:[target.uid,actorUid],amount,concept,sourceCreditId:creditId,status:"completed",issuedBy:actorUid,createdAt:serverTimestamp()});
 });
 e.target.reset();$("withdrawal-credit").replaceChildren(new Option("Selecciona un abono reciente",""));withdrawalCreditsCache=[];msg("withdrawal-message","Puntos retirados y acreditados a tu saldo.");await refreshBalanceAndHistory()
 }catch(err){msg("withdrawal-message",errorText(err),true)}finally{submit.disabled=false}});
$("role-form").addEventListener("submit",async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{
 const target=usersCache.find(u=>u.email===$("role-user").value);if(!target)throw new Error("Selecciona una cuenta válida.");
 await updateDoc(doc(db,"users",target.uid),{role:$("account-role").value,roleUpdatedAt:serverTimestamp(),roleUpdatedBy:auth.currentUser.uid});
 msg("role-message","Acceso actualizado.");await loadAdminUsers();if(auth.currentUser)await handleSignedInUser(auth.currentUser)
 }catch(err){msg("role-message",errorText(err),true)}finally{submit.disabled=false}});
$("transfer-form").addEventListener("submit",sendPoints);
$("copy-account-id").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("account-id").value);msg("transfer-message","Número de cuenta copiado. Compártelo con quien te enviará puntos.")}catch(e){$("account-id").select();msg("transfer-message","Selecciona y copia el número manualmente.")}});
$("refresh").addEventListener("click",()=>refresh().catch(e=>msg("auth-message",errorText(e),true)));
$("admin-refresh").addEventListener("click",()=>loadAdmin().catch(e=>msg("activity-message",errorText(e),true)));
if(ready){authReady.then(()=>onAuthStateChanged(auth,user=>{void handleAuthState(user)})).catch(e=>msg("auth-message",errorText(e),true))}else{showLogin();msg("auth-message","Configura Firebase para activar el registro y el inicio de sesión.",true)}
