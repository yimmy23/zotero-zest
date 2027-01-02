/**
 * A small DOM for unit tests: tree, attributes, selectors, focus and event
 * paths behave as they do in Zotero's XHTML windows (lower-case tag names, no
 * HTML parsing). There is no layout: a node has a box when it is in the
 * document and nothing around it is hidden.
 */

const BUBBLING =
  /^(click|dblclick|contextmenu|mouse(down|up|move|over|out)|pointer(down|up|move)|key(down|up)|input|change|focus(in|out)|command|popup(showing|shown|hiding|hidden)|wheel|drag\w*|drop|paste|copy)$/;
const BOOLEAN = ["hidden", "disabled", "open", "multiple", "readOnly"];
const REFLECTED = {
  id: "id",
  className: "class",
  title: "title",
  type: "type",
  name: "name",
  placeholder: "placeholder",
  href: "href",
  src: "src",
  htmlFor: "for",
  min: "min",
  max: "max",
  step: "step",
  dir: "dir",
  lang: "lang",
  alt: "alt",
  rel: "rel",
  target: "target",
};

class Event {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = BUBBLING.test(type);
    this.cancelable = true;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    if (/^(click|dblclick|mouse|pointer|contextmenu)/.test(type))
      Object.assign(this, { button: 0, detail: 1, screenX: 0, screenY: 0 });
    for (const [key, value] of Object.entries(init)) this[key] = value;
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() {
    this.stopped = true;
  }
  stopImmediatePropagation() {
    this.stopped = this.stoppedHere = true;
  }
}

/** Listener bookkeeping for an element, a window or any plain object. */
function events(target) {
  const listeners = new Map();
  target.listeners = listeners;
  target.addEventListener = (type, callback, options = {}) => {
    const entries = listeners.get(type) || new Map();
    entries.set(callback, options);
    listeners.set(type, entries);
  };
  target.removeEventListener = (type, callback) => {
    listeners.get(type)?.delete(callback);
  };
  target.dispatchEvent = (event) => {
    event.target = target;
    const path = [];
    for (let from = target; from;) {
      for (let node = from.parentNode; node; node = node.parentNode)
        path.push(node);
      const view = from.nodeType && from.ownerDocument?.defaultView;
      if (!view?.listeners || !from.isConnected) break;
      path.push(view);
      // Gecko hands what happens in a frame of a chrome window on to the
      // frame element, and so to the document around it.
      from = view.frameElement;
      if (from) path.push(from);
    }
    const run = (node, capture) => {
      event.currentTarget = node;
      for (const [callback, options] of [
        ...(node.listeners?.get(event.type) || []),
      ]) {
        const captures = options === true || !!options?.capture;
        if (capture !== undefined && captures !== capture) continue;
        if (options?.once) node.listeners.get(event.type).delete(callback);
        if (typeof callback === "function") callback.call(node, event);
        else callback.handleEvent(event);
        if (event.stoppedHere) return;
      }
    };
    for (const node of [...path].reverse()) {
      if (event.stopped) break;
      run(node, true);
    }
    if (!event.stopped) run(target);
    if (event.bubbles)
      for (const node of path) {
        if (event.stopped) break;
        run(node, false);
      }
    event.currentTarget = target;
    return !event.defaultPrevented;
  };
  target.dispatch = (type, payload = {}) => {
    const event = new Event(type, payload);
    target.dispatchEvent(event);
    return event;
  };
}

/* ------------------------------------------------------------------ */
/* selectors                                                           */

const parsed = new Map();

function splitTop(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let part = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\") {
      part += char + (text[++i] ?? "");
      continue;
    }
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    if (!quote && !depth && char === separator) {
      parts.push(part);
      part = "";
    } else part += char;
  }
  return [...parts, part].map((p) => p.trim()).filter(Boolean);
}

const NAME = /^(?:\\.|[\w\u00a0-\uffff-])+/;
const plain = (name) => name.replace(/\\(.)/g, "$1");

function balanced(text) {
  let depth = 0;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")" && !--depth) return i;
  }
  throw new Error(`Unbalanced selector ${text}`);
}

const PSEUDO = {
  not: (list) => (node, scope) => !list.some((one) => one(node, scope)),
  is: (list) => (node, scope) => list.some((one) => one(node, scope)),
  checked: () => (node) => !!node.checked || !!node.selected,
  disabled: () => (node) => !!node.disabled,
  enabled: () => (node) => !node.disabled,
  "first-child": () => (node) => node.parentNode?.children[0] === node,
  "last-child": () => (node) => node.parentNode?.children.at(-1) === node,
  "only-child": () => (node) => node.parentNode?.children.length === 1,
  empty: () => (node) => !node.childNodes.length,
  focus: () => (node) => node.ownerDocument.activeElement === node,
  "focus-visible": () => (node) => node.ownerDocument.activeElement === node,
  scope: () => (node, scope) => node === scope,
  hover: () => () => false,
};
PSEUDO.where = PSEUDO.is;

function compound(text) {
  const tests = [];
  let rest = text;
  while (rest) {
    if (rest[0] === "*") rest = rest.slice(1);
    else if (rest[0] === "#" || rest[0] === ".") {
      const name = NAME.exec(rest.slice(1))[0];
      const value = plain(name);
      tests.push(
        rest[0] === "#"
          ? (node) => node.id === value
          : (node) => node.classList.contains(value),
      );
      rest = rest.slice(1 + name.length);
    } else if (rest[0] === "[") {
      const m =
        /^\[\s*([\w:|-]+)\s*(?:([~|^$*]?=)\s*(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^\]\s]+))\s*)?\]/.exec(
          rest,
        );
      if (!m) throw new Error(`Unsupported selector ${text}`);
      const [whole, name, operator] = m;
      const value = plain(m[3] ?? m[4] ?? m[5] ?? "");
      tests.push((node) => {
        const own = node.getAttribute(name);
        if (own === null) return false;
        switch (operator) {
          case undefined:
            return true;
          case "=":
            return own === value;
          case "^=":
            return own.startsWith(value);
          case "$=":
            return own.endsWith(value);
          case "*=":
            return own.includes(value);
          case "~=":
            return own.split(/\s+/).includes(value);
          default:
            return own === value || own.startsWith(`${value}-`);
        }
      });
      rest = rest.slice(whole.length);
    } else if (rest[0] === ":") {
      const name = NAME.exec(rest.slice(1))[0];
      rest = rest.slice(1 + name.length);
      let inside = "";
      if (rest[0] === "(") {
        const end = balanced(rest);
        inside = rest.slice(1, end);
        rest = rest.slice(end + 1);
      }
      if (name === "has") {
        const inner = splitTop(inside, ",").map((one) =>
          /^[>+~]/.test(one) ? `:scope ${one}` : one,
        );
        tests.push((node) =>
          inner.some((one) => {
            const root = /^:scope\s*[+~]/.test(one) ? node.parentNode : node;
            return !!root && select(root, one, node).length > 0;
          }),
        );
      } else if (name === "nth-child") {
        const at = Number(inside);
        tests.push((node) => node.parentNode?.children[at - 1] === node);
      } else {
        const make = PSEUDO[name];
        if (!make) throw new Error(`Unsupported selector :${name}`);
        tests.push(make(inside ? compile(inside) : []));
      }
    } else {
      const name = NAME.exec(rest)?.[0];
      if (!name) throw new Error(`Unsupported selector ${text}`);
      const tag = plain(name);
      tests.push((node) => node.localName === tag);
      rest = rest.slice(name.length);
    }
  }
  return (node, scope) => tests.every((one) => one(node, scope));
}

/** One predicate per selector of the list. */
function compile(selector) {
  if (parsed.has(selector)) return parsed.get(selector);
  const list = splitTop(selector, ",").map((one) => {
    const steps = [];
    let combinator = " ";
    for (const token of splitTop(
      one.replace(/\s*([>+~])\s*(?![=])/g, " $1 "),
      " ",
    )) {
      if (/^[>+~]$/.test(token)) combinator = token;
      else {
        steps.push({ combinator, test: compound(token) });
        combinator = " ";
      }
    }
    const from = (node, scope, at) => {
      if (!steps[at].test(node, scope)) return false;
      if (!at) return true;
      switch (steps[at].combinator) {
        case ">":
          return (
            !!node.parentElement && from(node.parentElement, scope, at - 1)
          );
        case "+":
          return (
            !!node.previousElementSibling &&
            from(node.previousElementSibling, scope, at - 1)
          );
        case "~":
          for (
            let other = node.previousElementSibling;
            other;
            other = other.previousElementSibling
          )
            if (from(other, scope, at - 1)) return true;
          return false;
        default:
          for (let up = node.parentElement; up; up = up.parentElement)
            if (from(up, scope, at - 1)) return true;
          return false;
      }
    };
    return (node, scope) => from(node, scope, steps.length - 1);
  });
  parsed.set(selector, list);
  return list;
}

function select(root, selector, scope = root) {
  const list = compile(selector);
  const found = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (list.some((one) => one(child, scope))) found.push(child);
      walk(child);
    }
  };
  walk(root);
  return found;
}

/* ------------------------------------------------------------------ */
/* nodes                                                               */

class Node {
  constructor(doc, name, type) {
    // left out when a failed comparison is printed: else the message holds
    // everything around the node, and takes all the memory there is
    Object.defineProperties(this, {
      ownerDocument: { value: doc, writable: true },
      parentNode: { value: null, writable: true },
    });
    this.nodeType = type;
    this.nodeName = name;
    this.childNodes = [];
    events(this);
  }
  get parentElement() {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  get children() {
    return this.childNodes.filter((node) => node.nodeType === 1);
  }
  get childElementCount() {
    return this.children.length;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null;
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  sibling(step, list = this.parentNode?.childNodes) {
    return list?.[list.indexOf(this) + step] ?? null;
  }
  get nextSibling() {
    return this.sibling(1);
  }
  get previousSibling() {
    return this.sibling(-1);
  }
  get nextElementSibling() {
    return this.sibling(1, this.parentNode?.children);
  }
  get previousElementSibling() {
    return this.sibling(-1, this.parentNode?.children);
  }
  get isConnected() {
    for (let node = this; node; node = node.parentNode)
      if (node === this.ownerDocument) return true;
    return false;
  }
  get textContent() {
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    // a box that has been emptied is back at its top
    if (this.scrollTop) this.scrollTop = 0;
    this.replaceChildren(
      ...(value === null || value === "" ? [] : [String(value)]),
    );
  }
  set innerHTML(_value) {
    throw new Error("Dialog content must not inject untrusted HTML");
  }
  contains(node) {
    for (let up = node; up; up = up.parentNode) if (up === this) return true;
    return false;
  }
  isEqualNode(node) {
    const said = ({ attributes }) =>
      JSON.stringify([...(attributes ?? [])].sort());
    return (
      !!node &&
      node.nodeName === this.nodeName &&
      node.childNodes.length === this.childNodes.length &&
      said(node) === said(this) &&
      (this.childNodes.length
        ? this.childNodes.every((one, at) =>
            one.isEqualNode(node.childNodes[at]),
          )
        : node.textContent === this.textContent)
    );
  }
  hasChildNodes() {
    return !!this.childNodes.length;
  }
  insertBefore(node, before = null) {
    this.ownerDocument.writes++;
    if (typeof node === "string")
      node = this.ownerDocument.createTextNode(node);
    if (node.contains(this)) throw new Error("A node can't contain itself");
    if (node.nodeType === 11) {
      for (const child of [...node.childNodes])
        this.insertBefore(child, before);
      return node;
    }
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : -1;
    if (before && at < 0) throw new Error("NotFoundError: not a child");
    this.childNodes.splice(at < 0 ? this.childNodes.length : at, 0, node);
    node.parentNode = this;
    return node;
  }
  appendChild(node) {
    return this.insertBefore(node);
  }
  append(...nodes) {
    for (const node of nodes) this.insertBefore(asNode(node));
  }
  prepend(...nodes) {
    const first = this.firstChild;
    for (const node of nodes) this.insertBefore(asNode(node), first);
  }
  before(...nodes) {
    for (const node of nodes) this.parentNode?.insertBefore(asNode(node), this);
  }
  after(...nodes) {
    const next = this.nextSibling;
    for (const node of nodes) this.parentNode?.insertBefore(asNode(node), next);
  }
  replaceWith(...nodes) {
    this.before(...nodes);
    this.remove();
  }
  replaceChildren(...nodes) {
    this.ownerDocument.writes++;
    for (const child of [...this.childNodes]) child.remove();
    this.append(...nodes);
  }
  replaceChild(node, old) {
    old.replaceWith(node);
    return old;
  }
  removeChild(node) {
    node.remove();
    return node;
  }
  remove() {
    const siblings = this.parentNode?.childNodes;
    if (!siblings) return;
    const doc = this.ownerDocument;
    // the browser gives the focus back to the page without a blur event
    if (this.isConnected && this.contains(doc.activeElement))
      doc.activeElement = doc.body;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  querySelectorAll(selector) {
    return select(this, selector);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

const asNode = (node) => (typeof node === "object" ? node : String(node));

class Text extends Node {
  constructor(doc, text) {
    super(doc, "#text", 3);
    this.data = String(text);
  }
  get textContent() {
    return this.data;
  }
  set textContent(value) {
    this.data = String(value);
  }
}

class ClassList {
  constructor(node) {
    this.node = node;
  }
  get names() {
    return this.node.className.split(/\s+/).filter(Boolean);
  }
  get length() {
    return this.names.length;
  }
  [Symbol.iterator]() {
    return this.names[Symbol.iterator]();
  }
  contains(name) {
    return this.names.includes(name);
  }
  add(...names) {
    if (names.some((name) => !name || /\s/.test(name)))
      throw new Error(`Not a class name: ${JSON.stringify(names)}`);
    this.node.className = [...new Set([...this.names, ...names])].join(" ");
  }
  remove(...names) {
    this.node.className = this.names
      .filter((name) => !names.includes(name))
      .join(" ");
  }
  toggle(name, on = !this.contains(name)) {
    if (on) this.add(name);
    else this.remove(name);
    return on;
  }
  replace(old, name) {
    if (!this.contains(old)) return false;
    this.remove(old);
    this.add(name);
    return true;
  }
}

/** `style.maxWidth` and `getPropertyValue("max-width")` are the same value. */
function inlineStyle() {
  const values = new Map();
  const important = new Set();
  const key = (name) =>
    name.startsWith("--")
      ? name
      : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  const api = {
    setProperty(name, value, priority) {
      values.set(key(name), String(value));
      if (priority) important.add(key(name));
      else important.delete(key(name));
    },
    getPropertyValue: (name) => values.get(key(name)) ?? "",
    getPropertyPriority: (name) =>
      important.has(key(name)) ? "important" : "",
    removeProperty(name) {
      values.delete(key(name));
      important.delete(key(name));
    },
  };
  return new Proxy(api, {
    get: (_target, name) =>
      typeof name !== "string" || Object.hasOwn(api, name)
        ? api[name]
        : api.getPropertyValue(name),
    set(_target, name, value) {
      if (value === "" || value === null) api.removeProperty(name);
      else api.setProperty(name, value);
      return true;
    },
  });
}

const dashed = (key) =>
  `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

class Element extends Node {
  constructor(doc, tag) {
    super(doc, tag, 1);
    this.localName = this.tagName = tag;
    this.attributes = new Map();
    this.style = inlineStyle();
    this.classList = new ClassList(this);
    this.dataset = new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === "string"
            ? (this.getAttribute(dashed(key)) ?? undefined)
            : undefined,
        set: (_target, key, value) => {
          this.setAttribute(dashed(key), value);
          return true;
        },
        has: (_target, key) => this.hasAttribute(dashed(key)),
        deleteProperty: (_target, key) => {
          this.removeAttribute(dashed(key));
          return true;
        },
      },
    );
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.scrollWidth = this.scrollHeight = 0;
    this.offsetWidth = this.offsetHeight = 0;
    this.clientWidth = this.clientHeight = 0;
  }
  setAttribute(name, value) {
    this.ownerDocument.writes++;
    this.attributes.set(name, String(value));
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  getAttributeNames() {
    return [...this.attributes.keys()];
  }
  toggleAttribute(name, on = !this.hasAttribute(name)) {
    if (on) {
      if (!this.hasAttribute(name)) this.setAttribute(name, "");
    } else this.removeAttribute(name);
    return on;
  }
  get tabIndex() {
    const own = this.getAttribute("tabindex");
    if (own !== null) return Number(own);
    return /^(button|input|select|textarea|summary)$/.test(this.localName) ||
      (this.localName === "a" && this.hasAttribute("href"))
      ? 0
      : -1;
  }
  set tabIndex(value) {
    this.setAttribute("tabindex", value);
  }
  get options() {
    return this.querySelectorAll("option");
  }
  get selectedIndex() {
    return this.options.findIndex((option) => option.value === this.value);
  }
  get value() {
    switch (this.localName) {
      case "progress":
        return this._value ?? 0;
      case "option":
      case "button":
        return this.getAttribute("value") ?? this.textContent;
      case "select": {
        const chosen =
          this._value === undefined
            ? (this.options.find((option) => option.selected) ??
              this.options[0])
            : this.options.find((option) => option.value === this._value);
        return chosen?.value ?? "";
      }
      default:
        return this._value ?? this.getAttribute("value") ?? "";
    }
  }
  set value(value) {
    if (this.localName === "progress") this._value = Number(value);
    else if (/^(option|button)$/.test(this.localName))
      this.setAttribute("value", value);
    else this._value = String(value);
  }
  get valueAsNumber() {
    return this.value.trim() ? Number(this.value) : NaN;
  }
  get checked() {
    return this._checked ?? this.hasAttribute("checked");
  }
  set checked(on) {
    this._checked = !!on;
    if (on && this.type === "radio" && this.name)
      for (const other of root(this).querySelectorAll(
        `input[type="radio"][name="${this.name}"]`,
      ))
        if (other !== this) other._checked = false;
  }
  cloneNode(deep) {
    const copy = new Element(this.ownerDocument, this.localName);
    for (const [name, value] of this.attributes) copy.setAttribute(name, value);
    if (deep)
      for (const child of this.childNodes)
        copy.append(child.cloneNode?.(true) ?? child.textContent);
    return copy;
  }
  matches(selector) {
    return compile(selector).some((one) => one(this, this));
  }
  closest(selector) {
    for (let node = this; node?.nodeType === 1; node = node.parentNode)
      if (node.matches(selector)) return node;
    return null;
  }
  get shown() {
    if (!this.isConnected) return false;
    for (let node = this; node?.nodeType === 1; node = node.parentNode)
      if (node.hidden) return false;
    return true;
  }
  getClientRects() {
    return this.shown ? [this.getBoundingClientRect()] : [];
  }
  getBoundingClientRect() {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
    };
  }
  scrollIntoView() {
    this.scrolledTo = (this.scrolledTo ?? 0) + 1;
  }
  scrollTo(...args) {
    this.scrollTop = args[0]?.top ?? args[1] ?? 0;
  }
  focus() {
    const doc = this.ownerDocument;
    if (this.disabled || !this.shown || doc.activeElement === this) return;
    const before = doc.activeElement;
    doc.activeElement = this;
    before?.dispatch?.("blur", { relatedTarget: this });
    before?.dispatch?.("focusout", { relatedTarget: this });
    this.dispatch("focus", { relatedTarget: before });
    this.dispatch("focusin", { relatedTarget: before });
  }
  blur() {
    const doc = this.ownerDocument;
    if (doc.activeElement !== this) return;
    doc.activeElement = doc.body;
    this.dispatch("blur");
    this.dispatch("focusout");
  }
  select() {
    this.selectionStart = 0;
    this.selectionEnd = this.value.length;
  }
  setSelectionRange(from, to, direction = "none") {
    this.selectionStart = from;
    this.selectionEnd = to;
    this.selectionDirection = direction;
  }
  /** A press and what the browser does by itself afterwards. */
  click(payload) {
    if (this.disabled) return;
    const box =
      this.localName === "input" && /^(checkbox|radio)$/.test(this.type);
    const was = this.checked;
    if (box) this.checked = this.type === "radio" || !was;
    const event = this.dispatch("click", payload);
    if (event.defaultPrevented) {
      if (box) this.checked = was;
      return;
    }
    if (box && this.checked !== was) {
      this.dispatch("input");
      this.dispatch("change");
    }
    const summary = this.closest("summary");
    if (summary?.parentNode?.localName === "details") {
      summary.parentNode.open = !summary.parentNode.open;
      summary.parentNode.dispatch("toggle");
    }
    const label = !box && this.closest("label");
    if (label && !this.closest("button, input, select, textarea, a"))
      (label.htmlFor
        ? this.ownerDocument.getElementById(label.htmlFor)
        : label.querySelector("input, select, textarea, button")
      )?.click();
  }
  /** What a reader does with a field: type into it, and leave it. */
  enter(text, { leave = true } = {}) {
    this.value = text;
    this.dispatch("input");
    if (leave) this.leave();
  }
  /** The keyboard goes elsewhere. */
  leave() {
    this.dispatch("change");
    if (this.ownerDocument.activeElement === this) this.blur();
    else this.dispatch("blur");
  }
}
const root = (node) => {
  while (node.parentNode) node = node.parentNode;
  return node;
};

for (const [key, name] of Object.entries(REFLECTED))
  Object.defineProperty(Element.prototype, key, {
    configurable: true,
    get() {
      return this.getAttribute(name) ?? "";
    },
    set(value) {
      this.setAttribute(name, value);
    },
  });
for (const name of BOOLEAN)
  Object.defineProperty(Element.prototype, name, {
    configurable: true,
    get() {
      return this.hasAttribute(name.toLowerCase());
    },
    set(on) {
      this.toggleAttribute(name.toLowerCase(), !!on);
    },
  });

/** XUL popups: opened, chosen from and closed as Gecko does it. */
class Popup extends Element {
  constructor(doc, tag) {
    super(doc, tag);
    this.state = "closed";
  }
  openPopup(anchor, options) {
    this.openedAt = { anchor, options };
    return this.openNow();
  }
  openPopupAtScreen(x, y, contextMenu) {
    this.openedAt = { x, y, contextMenu };
    return this.openNow();
  }
  openNow() {
    if (this.dispatch("popupshowing").defaultPrevented) return;
    this.state = "open";
    this.dispatch("popupshown");
  }
  hidePopup() {
    if (this.state === "closed") return;
    this.state = "closed";
    this.dispatch("popuphiding");
    this.dispatch("popuphidden");
  }
  /** Press the line with this label. */
  choose(label) {
    const line = [...this.querySelectorAll("menuitem")].find((node) =>
      label instanceof RegExp
        ? label.test(node.getAttribute("label"))
        : node.getAttribute("label") === label,
    );
    if (!line) throw new Error(`No line ${label}`);
    if (line.hasAttribute("disabled")) throw new Error(`${label} is disabled`);
    line.dispatch("command");
    this.hidePopup();
  }
}

class Document extends Node {
  constructor() {
    super(null, "#document", 9);
    this.ownerDocument = this;
    this.writes = 0;
    this.activeElement = null;
    this.hidden = false;
    this.visibilityState = "visible";
    this.documentElement = this.appendChild(this.createElement("html"));
  }
  createElement(tag) {
    return new Element(this, tag);
  }
  createElementNS(_namespace, tag) {
    return new Element(this, tag);
  }
  createXULElement(tag) {
    return new (/^(menupopup|panel|tooltip)$/.test(tag) ? Popup : Element)(
      this,
      tag,
    );
  }
  createTextNode(text) {
    return new Text(this, text);
  }
  createDocumentFragment() {
    return new Node(this, "#fragment", 11);
  }
  getElementById(id) {
    return this.querySelectorAll("*").find((node) => node.id === id) ?? null;
  }
  hasFocus() {
    return true;
  }
}

module.exports = { Document, Element, Event, Node, events };
