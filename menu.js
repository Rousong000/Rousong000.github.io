const siteMenu = document.querySelector(".site-menu");
const menuContext = new URLSearchParams(window.location.search).get("menu");

for (const item of document.querySelectorAll("[data-menu-context]")) {
  item.hidden = item.dataset.menuContext !== menuContext;
}

if (siteMenu) {
  const menuToggle = siteMenu.querySelector("summary");

  document.addEventListener("click", (event) => {
    if (siteMenu.open && !siteMenu.contains(event.target)) {
      siteMenu.open = false;
    }
  });

  siteMenu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && siteMenu.open) {
      event.preventDefault();
      siteMenu.open = false;
      menuToggle.focus();
    }
  });
}
