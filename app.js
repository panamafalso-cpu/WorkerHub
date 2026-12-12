const year = document.querySelector("#year");
if (year) year.textContent = new Date().getFullYear();

const form = document.querySelector("#login-form");
const message = document.querySelector("#login-message");

if (form && message) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    message.textContent = "El servicio de autenticación todavía no está conectado. No se enviaron ni almacenaron tus datos.";
  });
}
