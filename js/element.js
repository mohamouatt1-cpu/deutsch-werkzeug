// Baut ein HTML-Element. Texte werden nie als HTML gelesen.
export function element(name, eigenschaften = {}, ...kinder) {
  const e = Object.assign(document.createElement(name), eigenschaften);
  e.append(...kinder);
  return e;
}
