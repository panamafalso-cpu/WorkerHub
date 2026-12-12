const nav = document.getElementById("dashboard-nav");
const buttons = Array.from(nav.querySelectorAll("button[data-section]"));
const panels = buttons.map(button => document.getElementById(button.getAttribute("aria-controls")));
const management = nav.querySelector('[data-section="gestion"]');
const adminTabs = document.getElementById("management-nav");
const adminButtons = Array.from(adminTabs.querySelectorAll("button[data-management]"));
const adminPanels = adminButtons.map(button => document.getElementById(button.getAttribute("aria-controls")));

function select(button, group, views) {
  group.forEach((candidate, index) => {
    const active = candidate === button;
    candidate.setAttribute("aria-pressed", String(active));
    views[index].hidden = !active;
  });
}

buttons.forEach(button => button.addEventListener("click", () => {
  select(button, buttons, panels);
  if (nav.getBoundingClientRect().top < 1) nav.scrollIntoView({ block: "start" });
}));
adminButtons.forEach(button => button.addEventListener("click", () => {
  select(button, adminButtons, adminPanels);
  if (adminTabs.getBoundingClientRect().top < nav.getBoundingClientRect().bottom) {
    adminTabs.scrollIntoView({ block: "start" });
  }
}));

export function resetDashboardNavigation({ admin, owner }) {
  management.hidden = !admin;
  adminTabs.querySelector('[data-management="products"]').hidden = !owner;
  select(buttons[0], buttons, panels);
  select(adminButtons[0], adminButtons, adminPanels);
}

const month = new Intl.DateTimeFormat("es-CO", { month: "numeric", timeZone: "America/Bogota" }).format(new Date());
document.documentElement.classList.toggle("holiday-season", month === "12");
