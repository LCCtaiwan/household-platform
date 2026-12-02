// 小型 DOM 替身：測試實際前端腳本、事件與假 GAS，不連線 Google。
const fs = require('node:fs');
const vm = require('node:vm');
const {ROOT} = require('./gas-env');

function createClientEnv(gas, options = {}) {
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.listeners = {};
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this._text = '';
      this.className = '';
      this.classList = {
        add: (...names) => { this.className = [...new Set([...this.className.split(' '), ...names])].join(' ').trim(); },
        remove: (...names) => { this.className = this.className.split(' ').filter(x => !names.includes(x)).join(' '); },
        contains: name => this.className.split(' ').includes(name),
        toggle: (name, force) => {
          const yes = force ?? !this.classList.contains(name);
          this.classList[yes ? 'add' : 'remove'](name);
          return yes;
        }
      };
    }
    set textContent(value) { this._text = String(value); this.replaceChildren(); }
    get textContent() { return this._text + this.children.map(x => x.textContent).join(''); }
    get childNodes() { return this.children; }
    get parentNode() { return this.parentElement; }
    append(...nodes) {
      for (const node of nodes) {
        if (node.parentElement) node.remove();
        this.children.push(node);
        node.parentElement = this;
      }
    }
    replaceChildren(...nodes) {
      for (const node of this.children) node.parentElement = null;
      this.children = [];
      this.append(...nodes);
    }
    setAttribute(key, value) { this.attributes[key] = String(value); if (key === 'class') this.className = value; }
    getAttribute(key) { return this.attributes[key]; }
    removeAttribute(key) { delete this.attributes[key]; }
    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
    async fire(type) {
      const event = {target: this, preventDefault() {}};
      let node = this;
      while (node) {
        for (const listener of node.listeners[type] || []) await listener.call(node, event);
        node = node.parentElement;
      }
    }
    matches(selector) {
      selector = selector.trim();
      if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
      const match = selector.match(/^(\w+)?(?:\[([\w-]+)(?:="?([^\]"]+)"?)?\])?$/);
      if (!match) return false;
      const [, tag, attr, value] = match;
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      if (!attr) return true;
      const actual = attr.startsWith('data-') ? this.dataset[attr.slice(5)] : this[attr] || this.attributes[attr];
      return value == null ? actual != null && actual !== '' : String(actual) === value;
    }
    querySelectorAll(selector) {
      const selectors = selector.split(',');
      const result = [];
      for (const child of this.children) {
        if (selectors.some(s => child.matches(s))) result.push(child);
        result.push(...child.querySelectorAll(selector));
      }
      return result;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { return selector.split(',').some(s => this.matches(s)) ? this : this.parentElement?.closest(selector) || null; }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    remove() {
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter(child => child !== this);
        this.parentElement = null;
      }
    }
    focus() { document.activeElement = this; }
    select() { this.selected = true; }
  }
  const elements = {};
  const document = {
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    getElementById: id => elements[id] ||= new Element('div'),
    activeElement: null,
    body: new Element('body')
  };
  const storage = options.storage || new Map();
  const session = options.session || new Map();
  const calls = [];
  const overrides = {};
  const window = {addEventListener() {}, confirm: () => options.confirm !== false, getSelection: () => ({toString: () => ''})};
  const scriptHistory = {push() {}, replace() {}, setChangeHandler() {}};
  if (options.gasLocation) {
    scriptHistory.push = scriptHistory.replace = function(state, parameter, hash) {
      options.gasLocation.parameter = parameter;
      options.gasLocation.hash = hash;
    };
  }
  document.body.setAttribute('data-initial-page', options.initialPage || '');
  function runner(success, failure) {
    return new Proxy({
      withSuccessHandler(fn) { return runner(fn, failure); },
      withFailureHandler(fn) { return runner(success, fn); }
    }, {
      get(target, key) {
        if (key in target) return target[key];
        return request => {
          calls.push({fn: key, request: JSON.parse(JSON.stringify(request))});
          Promise.resolve().then(async () => {
            try {
              const response = overrides[key] ? await overrides[key](request) : gas.call(key, request);
              success(response);
            } catch (error) { failure(error); }
          });
        };
      }
    });
  }
  const context = vm.createContext({
    console, document, window, Intl, Date, JSON, crypto: require('node:crypto').webcrypto,
    location: {hash: '#' + (options.page || 'home')}, history: {replaceState() {}, pushState() {}},
    google: {script: {run: runner(), history: scriptHistory,
      ...(options.gasLocation ? {url: {getLocation: callback => callback(options.gasLocation)}} : {})}},
    sessionStorage: {getItem: key => session.get(key) || null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key)},
    localStorage: {getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value)},
    FormData: class { constructor(form) { this.form = form; } forEach(fn) { for (const node of this.form.querySelectorAll('[name]')) if (!node.disabled) fn(node.value, node.name); } },
    setTimeout(fn, ms) { const timer = setTimeout(fn, ms); timer.unref(); return timer; }, clearTimeout
  });
  for (const name of ['ClientCore', 'ApiClient', 'App', 'ViewHome', 'ViewInventory', 'ViewIntake', 'ViewShopping', 'ViewTasks', 'ViewAssets', 'ViewAdmin']) {
    new vm.Script(fs.readFileSync(ROOT + '/src/' + name + '.html', 'utf8').match(/<script>([\s\S]*)<\/script>/)[1], {filename: name}).runInContext(context);
  }
  return {context, app: context.App, api: context.api, elements, document, calls, overrides, storage, session,
    main: () => elements.main,
    buttons: (host = elements.main) => host.querySelectorAll('button'),
    button: (text, host = elements.main) => host.querySelectorAll('button').find(node => node.textContent === text),
    field: (name, host = elements.main) => host.querySelectorAll('[name]').find(node => node.name === name)
  };
}
const flush = () => new Promise(resolve => setTimeout(resolve, 15));
module.exports = {createClientEnv, flush};
