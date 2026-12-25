function animateBrand(brand) {
  for (const animation of brand.getAnimations({ subtree: true })) {
    animation.cancel();
  }
  if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;

  const name = brand.querySelector(".brand-name");
  const cursor = brand.querySelector(".brand-cursor");
  const text = name.firstChild;
  const range = document.createRange();
  range.selectNodeContents(name);

  if (range.getClientRects().length !== 1) return;

  const segmentStart = name.hasAttribute("data-article-title")
    ? 0
    : text.data.replace(/\/$/, "").lastIndexOf("/") + 1;
  const width = name.getBoundingClientRect().width;
  let end = segmentStart;
  range.setEnd(text, end);
  const positions = [range.getBoundingClientRect().width];
  for (const character of text.data.slice(segmentStart)) {
    end += character.length;
    range.setEnd(text, end);
    positions.push(range.getBoundingClientRect().width);
  }

  if (positions.length < 2) return;

  const duration = (positions.length - 1) * 100;
  name.animate(positions.map(position => ({
    clipPath: `inset(-0.2em ${Math.max(0, width - position)}px -0.2em 0)`,
    easing: "step-end"
  })), duration);

  cursor.animate(positions.map(position => ({
    transform: `translateX(${position - width}px)`,
    easing: "step-end"
  })), duration);

  cursor.animate([
    { opacity: 1, easing: "step-end" },
    { opacity: 0, easing: "step-end" },
    { opacity: 1 }
  ], { delay: duration, duration: 800, iterations: 3 });
}

const brand = document.querySelector(".brand");
if (brand) {
  const articleName = brand.querySelector("[data-article-title]");
  const articleHeading = articleName && document.querySelector("main article h1");
  if (articleHeading) {
    const title = articleHeading.textContent.trim();
    const characters = [...title];
    articleName.textContent = characters.length > 3
      ? characters.slice(0, 3).join("") + "..."
      : title;
  }
  animateBrand(brand);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) animateBrand(brand);
  });
}
