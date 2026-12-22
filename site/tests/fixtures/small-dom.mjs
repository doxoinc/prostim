// The part of a page's DOM that src/morph.js uses, small enough to read: elements, texts, attributes, and HTML
// written in plain well-formed tags. Not a browser: what a browser does with a page is checked in one.
const VOID = new Set(['img', 'input', 'br', 'hr', 'path', 'circle']);

class Node {
  parent = null;
  childNodes = [];
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { return this.parent?.childNodes[this.parent.childNodes.indexOf(this) + 1] || null; }
  remove() { if (this.parent) this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1); this.parent = null; }
  insertBefore(node, before) { node.remove(); this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node); node.parent = this; return node; }
  appendChild(node) { return this.insertBefore(node, null); }
  replaceWith(node) { this.parent.insertBefore(node, this); this.remove(); }
  isEqualNode(node) { return this.outerHTML === node.outerHTML; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
  get innerHTML() { return this.childNodes.map(node => node.outerHTML).join(''); }
  *all() { for (const node of this.childNodes) if (node.nodeType === 1) { yield node; yield* node.all(); } }
  querySelectorAll(selector) { return [...this.all()].filter(node => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

class Text extends Node {
  nodeType = 3;
  constructor(data) { super(); this.data = data; }
  get textContent() { return this.data; }
  get outerHTML() { return this.data; }
}

class Element extends Node {
  nodeType = 1;
  #attributes = new Map();
  constructor(name) { super(); this.localName = name; }
  get attributes() { return [...this.#attributes].map(([name, value]) => ({ name, value })); }
  getAttribute(name) { return this.#attributes.get(name) ?? null; }
  hasAttribute(name) { return this.#attributes.has(name); }
  setAttribute(name, value) { this.#attributes.set(name, String(value)); }
  removeAttribute(name) { this.#attributes.delete(name); }
  get id() { return this.getAttribute('id') || ''; }
  get type() { return this.getAttribute('type') || 'text'; }
  get dataset() { return Object.fromEntries(this.attributes.filter(({ name }) => name.startsWith('data-')).map(({ name, value }) => [name.slice(5), value])); }
  get classList() {
    const names = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    return { get length() { return names().length; }, contains: name => names().includes(name), add: name => { if (!names().includes(name)) this.setAttribute('class', [...names(), name].join(' ')); } };
  }
  get defaultValue() { return this.localName === 'textarea' ? this.textContent : this.getAttribute('value') || ''; }
  get value() { return this.typed ?? this.defaultValue; }
  set value(text) { this.typed = text; }
  matches(selector) { return selector.split(',').some(one => (one.trim() === '[id]' ? this.hasAttribute('id') : one.trim() === this.localName)); }
  get outerHTML() {
    const open = `<${this.localName}${this.attributes.map(({ name, value }) => ` ${name}="${value}"`).join('')}>`;
    return VOID.has(this.localName) ? open : `${open}${this.innerHTML}</${this.localName}>`;
  }
}

function parse(html) {
  const root = new Node();
  let at = root;
  for (const [, close, open, rest, text] of html.matchAll(/<\/([\w-]+)>|<([\w-]+)([^>]*)>|([^<]+)/g)) {
    if (close) { at = at.parent; continue; }
    if (text) { at.appendChild(new Text(text)); continue; }
    const element = new Element(open);
    for (const [, name, value = ''] of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) element.setAttribute(name, value);
    at.appendChild(element);
    if (!VOID.has(open)) at = element;
  }
  return root;
}

export const smallDocument = { createElement: () => ({ content: null, set innerHTML(html) { this.content = parse(html); } }) };
export function screen(html) {
  const root = new Element('main');
  for (const node of [...parse(html).childNodes]) root.appendChild(node);
  return root;
}
