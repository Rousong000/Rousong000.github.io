const themeRoot = document.documentElement;
const themeButton = document.querySelector(".theme-toggle");
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
const themeKey = "rousong-theme";

function updateThemeButton() {
  const isDark = themeRoot.dataset.theme
    ? themeRoot.dataset.theme === "dark"
    : systemTheme.matches;
  themeButton.setAttribute("aria-pressed", String(isDark));
}

try {
  const savedTheme = localStorage.getItem(themeKey);
  if (savedTheme === "light" || savedTheme === "dark") {
    themeRoot.dataset.theme = savedTheme;
  }
} catch {
  // 部分瀏覽器會限制本機 HTML 檔案存取儲存空間。
}

updateThemeButton();
themeButton.hidden = false;
systemTheme.addEventListener("change", updateThemeButton);

themeButton.addEventListener("click", () => {
  const nextTheme = themeButton.getAttribute("aria-pressed") === "true" ? "light" : "dark";
  themeRoot.dataset.theme = nextTheme;
  updateThemeButton();

  try {
    localStorage.setItem(themeKey, nextTheme);
  } catch {
    // 無法儲存時，仍可切換目前這一頁的外觀。
  }
});
