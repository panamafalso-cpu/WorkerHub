const LOGIN_WINDOW_MS = 60_000;
const MAX_LOGIN_ATTEMPTS = 7;
const STORAGE_KEY = "workerhub:login-attempts";
let attemptsInMemory = [];

function reserveAttempt() {
  const now = Date.now();
  let attempts = attemptsInMemory;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(stored)) attempts = stored;
  } catch {
    // Keep the limit for this open page when local storage is unavailable.
  }
  attempts = attempts.filter(time => Number.isFinite(time) && time > now - LOGIN_WINDOW_MS && time <= now);
  if (attempts.length >= MAX_LOGIN_ATTEMPTS) {
    const wait = Math.ceil((Math.min(...attempts) + LOGIN_WINDOW_MS - now) / 1000);
    throw Object.assign(new Error(`Se alcanzó el límite de 7 intentos por minuto. Espera ${wait} s y vuelve a intentar.`), {
      code: "app/login-rate-limit"
    });
  }
  attempts.push(now);
  attemptsInMemory = attempts;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(attempts));
  } catch {
    // The in-memory list still protects this page.
  }
}

export async function reserveLoginAttempt() {
  if (navigator.locks) return navigator.locks.request(STORAGE_KEY, reserveAttempt);
  reserveAttempt();
}
