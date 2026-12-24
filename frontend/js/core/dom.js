/** Build elements without innerHTML, so stored or typed text can never run as markup. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null) continue;
    if (key.startsWith("aria-")) { node.setAttribute(key, String(value)); continue; }
    if (value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else if (key === "style") node.style.cssText = value;
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const button = (label, onclick, extra = {}) => h("button", { type: "button", class: "btn", onclick, ...extra }, label);
export const pageHead = (title, subtitle) => h("div", { class: "head" }, h("h1", {}, title), subtitle && h("p", { class: "muted" }, subtitle));
export const bar = (value, total) => h("div", { class: "bar", role: "progressbar", "aria-valuenow": value, "aria-valuemax": total },
  h("span", { style: `width:${total ? Math.min(100, (100 * value) / total) : 0}%` }));
export const list = (items) => h("ul", {}, items.map((item) => h("li", {}, item)));
export const minutes = (seconds) => (seconds < 3600 ? `${Math.floor(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`);

/** Every view registers its timers and workers here; the router runs them on navigation. */
const cleanups = [];
export const onLeave = (fn) => cleanups.push(fn);
export const runCleanups = () => cleanups.splice(0).forEach((fn) => fn());
