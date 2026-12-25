type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k, v);
    else if (v !== false) el.setAttribute(k === 'testid' ? 'data-testid' : k, v === true ? '' : String(v));
  }
  el.append(...kids);
  return el;
}

export const button = (label: string, testid: string, onClick: () => void, cls = '') =>
  h('button', { type: 'button', testid, class: cls, click: onClick }, label);

// Writes only on change, so the periodic refresh never touches unchanged DOM.
export function setText(el: Element, s: string) { if (el.textContent !== s) el.textContent = s; }
export function setAttr(el: Element, name: string, v: string | boolean) {
  const s = String(v);
  if (el.getAttribute(name) !== s) el.setAttribute(name, s);
}
export const setPressed = (el: Element, v: boolean) => setAttr(el, 'aria-pressed', v);
export function setHidden(el: HTMLElement, v: boolean) { if (el.hidden !== v) el.hidden = v; }
export function setFill(el: HTMLElement, ratio: number) {
  const w = `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(1)}%`;
  if (el.style.width !== w) el.style.width = w;
}

export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
