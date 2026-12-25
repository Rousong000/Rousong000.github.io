const siteMenu = document.querySelector(".site-menu");

if (siteMenu) {
  const menuContext = siteMenu.dataset.menuContext;
  if (menuContext) {
    siteMenu.hidden = new URLSearchParams(window.location.search).get("menu") !== menuContext;
  }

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
