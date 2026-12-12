import {
  collection, doc, getDocs, increment, limit, orderBy, query, runTransaction,
  serverTimestamp, setDoc, startAfter, updateDoc, where
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
const PAGE_SIZE = 30;
const states = {
  purchased: "Comprado", refund_requested: "Reembolso pendiente",
  refunded: "Reembolsado", refund_rejected: "Reembolso rechazado"
};

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function field(form, label, control) {
  const wrapper = element("label", label);
  wrapper.append(control);
  form.append(wrapper);
}

function submit(form, label, action) {
  const button = element("button", label, "button primary");
  button.type = "submit";
  const status = element("p", "", "message error");
  status.setAttribute("role", "status");
  form.append(button, status);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = "";
    try {
      await action();
    } catch (error) {
      status.textContent = error.code === "permission-denied"
        ? "No se pudo guardar. Actualiza la tienda y verifica el saldo y el estado del pedido."
        : error.message;
    } finally {
      button.disabled = false;
    }
  });
}

export function createShop({ db, auth, isOwner, isAdmin, moneyText, refreshBalance }) {
  const products = collection(db, "shopProducts");
  const orders = collection(db, "shopOrders");
  const wallet = uid => doc(db, "wallets", uid);
  let revision = 0;

  async function buy(product, details) {
    const user = auth.currentUser;
    const orderRef = doc(orders);
    await runTransaction(db, async tx => {
      const productSnap = await tx.get(doc(products, product.id));
      const current = productSnap.data();
      if (!current?.active) throw new Error("Este producto ya no está disponible.");
      if (current.price !== product.price || current.name !== product.name
        || current.description !== product.description || current.instructions !== product.instructions) {
        throw new Error("El producto cambió. Actualiza la tienda para revisar las nuevas condiciones.");
      }
      const charge = isOwner() ? 0 : current.price;
      if (charge) {
        const balance = (await tx.get(wallet(user.uid))).data()?.balance;
        if (!Number.isSafeInteger(balance) || balance < charge) throw new Error("No tienes saldo suficiente.");
        tx.update(wallet(user.uid), {
          balance: increment(-charge), updatedAt: serverTimestamp(),
          lastShopAction: { orderId: orderRef.id, kind: "purchase" }
        });
      }
      tx.set(orderRef, {
        buyerUid: user.uid, buyerEmail: user.email, productId: product.id,
        productName: current.name, description: current.description, instructions: current.instructions,
        price: current.price, charge, details, status: "purchased", createdAt: serverTimestamp()
      });
    });
    await Promise.allSettled([refresh(), refreshBalance()]);
  }

  async function resolveRefund(order, approve, note) {
    await runTransaction(db, async tx => {
      const ref = doc(orders, order.id);
      const current = (await tx.get(ref)).data();
      if (current?.status !== "refund_requested") throw new Error("Esta solicitud ya fue procesada.");
      if (approve && current.charge > 0) {
        tx.update(wallet(current.buyerUid), {
          balance: increment(current.charge), updatedAt: serverTimestamp(),
          lastShopAction: { orderId: order.id, kind: "refund" }
        });
      }
      tx.update(ref, {
        status: approve ? "refunded" : "refund_rejected", reviewNote: note,
        reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp()
      });
    });
    await Promise.allSettled([refresh(), refreshBalance()]);
  }

  function productCard(product) {
    const card = element("article", "", "activity-card");
    card.append(element("h3", product.name), element("p", product.description),
      element("p", moneyText(product.price) + " virtuales"));
    const form = document.createElement("form");
    const details = document.createElement("textarea");
    details.required = true;
    details.maxLength = 2000;
    details.rows = 3;
    field(form, product.instructions, details);
    submit(form, "Comprar", async () => {
      const value = details.value.trim();
      if (!value) throw new Error("Indica cómo quieres el servicio.");
      await buy(product, value);
    });
    card.append(form);
    return card;
  }

  function orderCard(order, staff, canReview = false) {
    const card = element("article", "", "activity-card");
    card.append(element("h3", order.productName),
      element("p", moneyText(order.charge) + " cobrados · " + states[order.status]));
    if (order.createdAt) card.append(element("p", order.createdAt.toDate().toLocaleString("es-CO")));
    if (staff) card.append(element("p", "Compró " + order.buyerEmail));
    card.append(element("h4", order.instructions), element("p", order.details, "shop-details"));
    if (order.refundReason) card.append(element("p", "Motivo del reembolso: " + order.refundReason, "shop-details"));
    if (order.reviewNote) card.append(element("p", "Respuesta: " + order.reviewNote, "shop-details"));
    if (!staff && order.status === "purchased") {
      const form = document.createElement("form");
      const reason = document.createElement("textarea");
      reason.required = true;
      reason.maxLength = 1000;
      field(form, "Motivo del reembolso", reason);
      submit(form, "Solicitar reembolso", async () => {
        const value = reason.value.trim();
        if (!value) throw new Error("Escribe el motivo del reembolso.");
        await updateDoc(doc(orders, order.id), {
          status: "refund_requested", refundReason: value, requestedAt: serverTimestamp()
        });
        await refresh();
      });
      card.append(form);
    }
    if (canReview && order.status === "refund_requested") {
      const form = document.createElement("form");
      const decision = document.createElement("select");
      decision.add(new Option("Aprobar y devolver puntos", "approve"));
      decision.add(new Option("Rechazar", "reject"));
      const note = document.createElement("textarea");
      note.maxLength = 1000;
      field(form, "Decisión", decision);
      field(form, "Respuesta para el comprador (opcional)", note);
      submit(form, "Guardar decisión", () => resolveRefund(order, decision.value === "approve", note.value.trim()));
      card.append(form);
    }
    return card;
  }

  function productEditor(product) {
    const form = document.createElement("form");
    form.className = "activity-card";
    const name = document.createElement("input");
    const description = document.createElement("textarea");
    const instructions = document.createElement("input");
    const price = document.createElement("input");
    const visibility = document.createElement("select");
    for (const [control, max, value] of [
      [name, 100, product?.name], [description, 1000, product?.description],
      [instructions, 180, product?.instructions]
    ]) {
      control.required = true;
      control.maxLength = max;
      control.value = value || "";
    }
    price.type = "number";
    price.required = true;
    price.min = "1";
    price.step = "1";
    price.max = String(Number.MAX_SAFE_INTEGER);
    price.value = product?.price ?? "";
    visibility.add(new Option("Visible", "active"));
    visibility.add(new Option("Oculto", "hidden"));
    visibility.value = product?.active === false ? "hidden" : "active";
    form.append(element("h3", product ? "Editar " + product.name : "Nuevo producto"));
    field(form, "Nombre", name);
    field(form, "Descripción", description);
    field(form, "Instrucción para los detalles obligatorios", instructions);
    field(form, "Precio en puntos", price);
    field(form, "Visibilidad", visibility);
    submit(form, product ? "Guardar producto" : "Crear producto", async () => {
      const data = {
        name: name.value.trim(), description: description.value.trim(), instructions: instructions.value.trim(),
        price: Number(price.value), active: visibility.value === "active", updatedAt: serverTimestamp()
      };
      if (!data.name || !data.description || !data.instructions || !Number.isSafeInteger(data.price) || data.price < 1) {
        throw new Error("Completa todos los campos con un precio entero positivo.");
      }
      await setDoc(product ? doc(products, product.id) : doc(products), data);
      await refresh();
    });
    return form;
  }

  async function populate(id, baseQuery, render, empty, generation, sortInPage = false) {
    const target = $(id);
    target.replaceChildren(element("p", "Cargando…"));
    async function page(cursor) {
      try {
        const snapshot = await getDocs(query(baseQuery, ...(cursor ? [startAfter(cursor)] : []), limit(PAGE_SIZE)));
        if (generation !== revision) return;
        if (!cursor) target.replaceChildren();
        if (!cursor && snapshot.empty) target.append(element("p", empty, "empty"));
        const entries = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
        if (sortInPage) entries.sort((first, second) => second.createdAt.toMillis() - first.createdAt.toMillis());
        target.append(...entries.map(render));
        if (snapshot.size === PAGE_SIZE) {
          const more = element("button", "Cargar más", "button quiet");
          more.type = "button";
          more.addEventListener("click", () => {
            more.remove();
            void page(snapshot.docs.at(-1));
          });
          target.append(more);
        }
      } catch {
        if (generation === revision) target.append(element("p", "No se pudo cargar. Pulsa Actualizar tienda.", "message error"));
      }
    }
    await page();
  }

  async function refresh() {
    const generation = ++revision;
    const user = auth.currentUser;
    if (!user) return;
    const owner = isOwner();
    const staff = isAdmin();
    $("shop-owner").classList.toggle("hidden", !owner);
    $("shop-staff").classList.toggle("hidden", !staff);
    $("shop-owner-editor").replaceChildren(...(owner ? [productEditor()] : []));
    for (const id of ["shop-owner-products", "shop-refunds", "shop-staff-orders"]) $(id).replaceChildren();
    const panels = [
      populate("shop-catalog", query(products, where("active", "==", true)), productCard, "Sin productos disponibles.", generation),
      populate("shop-my-orders", query(orders, where("buyerUid", "==", user.uid)), order => orderCard(order, false), "Aún no tienes compras.", generation, true)
    ];
    if (owner) panels.push(populate("shop-owner-products", products, productEditor, "Aún no hay productos.", generation));
    if (staff) {
      panels.push(populate("shop-refunds", query(orders, where("status", "==", "refund_requested")),
        order => orderCard(order, true, true), "No hay solicitudes pendientes.", generation, true));
      panels.push(populate("shop-staff-orders", query(orders, orderBy("createdAt", "desc")),
        order => orderCard(order, true), "Aún no hay pedidos.", generation));
    }
    await Promise.all(panels);
  }

  $("shop-refresh").addEventListener("click", refresh);
  function clear() {
    revision++;
    for (const id of ["shop-catalog", "shop-my-orders", "shop-owner-editor", "shop-owner-products", "shop-refunds", "shop-staff-orders"]) {
      $(id).replaceChildren();
    }
    $("shop-owner").classList.add("hidden");
    $("shop-staff").classList.add("hidden");
  }
  return { refresh, clear };
}
