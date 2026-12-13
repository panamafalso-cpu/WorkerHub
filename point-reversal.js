import {
  collection, doc, getDoc, getDocs, increment, limit, query, serverTimestamp, where, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const eligibleTypes = new Set(["transfer", "activity_reward", "admin_issuance"]);
const $ = id => document.getElementById(id);
const labels = { transfer: "Envío", activity_reward: "Recompensa", admin_issuance: "Acreditación" };

export function createPointReversal({ db, auth, isAdmin, isOwner, accountLabel, moneyText, refreshBalance }) {
  const records = collection(db, "transactions");
  const counters = collection(db, "pointReversalTotals");
  const form = $("point-reversal-form");
  const selection = $("point-reversal-credit");
  const amountInput = $("point-reversal-amount");
  const submit = $("point-reversal-submit");
  const status = $("point-reversal-status");
  const ownerPanel = $("owner-removal-panel");
  const ownerForm = $("owner-removal-form");
  const ownerStatus = $("owner-removal-status");
  const balanceForm = $("staff-balance-form");
  const balanceStatus = $("staff-balance-status");
  let credits = new Map();
  let revision = 0;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle("error", error);
  }

  function clear() {
    revision++;
    credits = new Map();
    selection.replaceChildren(new Option("Selecciona un abono", ""));
    amountInput.value = "";
    amountInput.removeAttribute("max");
    submit.disabled = true;
  }

  async function load(preserveMessage = false) {
    clear();
    if (!preserveMessage) message("");
    const generation = revision;
    const uid = auth.currentUser?.uid;
    if (!uid || !isAdmin()) return;
    try {
      const [sent, issued] = await Promise.all([
        getDocs(query(records, where("fromUid", "==", uid))),
        getDocs(query(records, where("type", "==", "admin_issuance"), where("issuedBy", "==", uid)))
      ]);
      if (generation !== revision) return;
      const cutoff = Date.now() - WINDOW_MS;
      const recent = [...sent.docs, ...issued.docs]
        .map(entry => ({ id: entry.id, ...entry.data() }))
        .filter(entry => eligibleTypes.has(entry.type) && entry.toUid !== uid && entry.createdAt?.toMillis() > cutoff)
        .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
      for (const entry of recent) {
        credits.set(entry.id, entry);
        const when = entry.createdAt.toDate().toLocaleString("es-CO", { timeZone: "America/Bogota" });
        selection.add(new Option(`${labels[entry.type]} · ${moneyText(entry.amount)} · ${accountLabel(entry.toUid)} · ${when}`, entry.id));
      }
      if (!recent.length && !preserveMessage) message("No tienes abonos elegibles en las últimas 24 horas.");
    } catch {
      if (revision === generation) message("No se pudieron cargar tus abonos. Vuelve a intentarlo.", true);
    }
  }

  $("point-reversal-load").addEventListener("click", () => load());
  selection.addEventListener("change", async () => {
    const id = selection.value;
    const generation = revision;
    const credit = credits.get(id);
    submit.disabled = true;
    amountInput.value = "";
    message("");
    if (!credit) return;
    try {
      const recovered = (await getDoc(doc(counters, id))).data()?.recovered ?? 0;
      if (generation !== revision || selection.value !== id) return;
      const remaining = credit.amount - recovered;
      amountInput.max = String(remaining);
      submit.disabled = remaining <= 0;
      message(remaining > 0 ? `Quedan hasta ${moneyText(remaining)} de este abono, sujeto al saldo actual de la cuenta.` : "Este abono ya fue revertido por completo.");
    } catch {
      if (generation === revision && selection.value === id) message("No se pudo consultar el importe recuperable.", true);
    }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const uid = auth.currentUser?.uid;
    const credit = credits.get(selection.value);
    const amount = Number(amountInput.value);
    const concept = $("point-reversal-reason").value.trim();
    if (!uid || !isAdmin() || !credit || !concept || !Number.isSafeInteger(amount) || amount < 1 || amount > Number(amountInput.max)) {
      message("Selecciona un abono e indica un importe válido y el motivo.", true);
      return;
    }
    submit.disabled = true;
    try {
      const entry = doc(records);
      const batch = writeBatch(db);
      for (const [walletUid, change] of [[credit.toUid, -amount], [uid, amount]]) {
        batch.update(doc(db, "wallets", walletUid), {
          balance: increment(change), lastPointReversalId: entry.id, updatedAt: serverTimestamp()
        });
      }
      batch.set(doc(counters, credit.id), { recovered: increment(amount), lastEntryId: entry.id }, { merge: true });
      batch.set(entry, {
        type: "point_reversal", fromUid: credit.toUid, toUid: uid, participants: [credit.toUid, uid],
        sourceId: credit.id, amount, concept, status: "completed", createdAt: serverTimestamp()
      });
      await batch.commit();
      form.reset();
      message("Puntos recuperados. El movimiento quedó registrado en ambas cuentas.");
      await Promise.allSettled([load(true), refreshBalance()]);
    } catch (error) {
      message(error.code === "permission-denied"
        ? "No se pudo revertir. Comprueba que el abono siga dentro de las 24 horas y que quede saldo suficiente."
        : "No se pudo guardar la reversión. Actualiza los abonos antes de volver a intentar.", true);
      submit.disabled = false;
    }
  });

  ownerForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("owner-removal-submit");
    if (button.disabled) return;
    const uid = auth.currentUser?.uid;
    const email = $("owner-removal-email").value.trim().toLowerCase();
    const amount = Number($("owner-removal-amount").value);
    const concept = $("owner-removal-reason").value.trim();
    ownerStatus.classList.remove("error");
    ownerStatus.textContent = "";
    if (!uid || !isOwner() || !email || !concept || !Number.isSafeInteger(amount) || amount < 1) {
      ownerStatus.classList.add("error");
      ownerStatus.textContent = "Indica el correo de la otra cuenta, un importe válido y el motivo.";
      return;
    }
    if (!window.confirm(`¿Quitar ${moneyText(amount)} puntos a ${email} y acreditarlos a tu cuenta?`)) return;
    button.disabled = true;
    try {
      const matches = await getDocs(query(collection(db, "users"), where("email", "==", email), limit(2)));
      if (matches.size !== 1 || matches.docs[0].id === uid) {
        ownerStatus.classList.add("error");
        ownerStatus.textContent = "Escribe el correo de otra cuenta de WorkerHub.";
        return;
      }
      const targetUid = matches.docs[0].id;
      const entry = doc(records);
      const batch = writeBatch(db);
      for (const [walletUid, change] of [[targetUid, -amount], [uid, amount]]) {
        batch.update(doc(db, "wallets", walletUid), {
          balance: increment(change), lastPointReversalId: entry.id, updatedAt: serverTimestamp()
        });
      }
      batch.set(entry, {
        type: "owner_point_removal", fromUid: targetUid, toUid: uid, participants: [targetUid, uid],
        amount, concept, status: "completed", createdAt: serverTimestamp()
      });
      await batch.commit();
      ownerForm.reset();
      ownerStatus.textContent = "Puntos retirados y registrados en ambas cuentas.";
      await Promise.allSettled([refreshBalance()]);
    } catch (error) {
      ownerStatus.classList.add("error");
      ownerStatus.textContent = error.code === "permission-denied"
        ? "El retiro fue rechazado. Comprueba que la otra cuenta tenga saldo suficiente."
        : "No se pudo guardar el retiro. Consulta tus movimientos antes de volver a intentar.";
    } finally {
      button.disabled = false;
    }
  });

  balanceForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("staff-balance-submit");
    const email = $("staff-balance-email").value.trim().toLowerCase();
    const actorUid = auth.currentUser?.uid;
    if (!actorUid || !isAdmin() || button.disabled) return;
    button.disabled = true;
    balanceStatus.classList.remove("error");
    balanceStatus.textContent = "Consultando saldo…";
    try {
      const matches = await getDocs(query(collection(db, "users"), where("email", "==", email), limit(2)));
      if (matches.size !== 1) throw new Error("Cuenta no encontrada.");
      const account = matches.docs[0];
      const wallet = await getDoc(doc(db, "wallets", account.id));
      if (actorUid !== auth.currentUser?.uid) return;
      if (!wallet.exists()) throw new Error("La cuenta todavía no tiene billetera.");
      const owner = account.data().role === "owner" || account.data().email === "panamafalso@gmail.com";
      balanceStatus.textContent = email + " · " + (owner ? "∞" : moneyText(wallet.data().balance)) + " puntos";
    } catch (error) {
      if (actorUid !== auth.currentUser?.uid) return;
      balanceStatus.classList.add("error");
      balanceStatus.textContent = error.code ? "No se pudo consultar el saldo. Inténtalo de nuevo." : error.message;
    } finally {
      button.disabled = false;
    }
  });

  return {
    showOwner() {
      ownerPanel.classList.toggle("hidden", !isOwner());
    },
    clear() {
      clear();
      form.reset();
      message("");
      ownerPanel.classList.add("hidden");
      ownerForm.reset();
      ownerStatus.textContent = "";
      balanceForm.reset();
      balanceStatus.textContent = "";
    }
  };
}
