'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('../src/core.js');

function createHarness() {
  const observers = new Map();
  const tab = { hidden: true, isConnected: true, label: 'Hidden tab' };
  const fakeWindow = {
    document: { documentURI: 'about:blank' },
    gBrowser: {
      tabs: [tab],
      showTab(target) {
        target.hidden = false;
      },
    },
    clearTimeout() {},
  };
  const services = {
    appinfo: { version: 'test' },
    console: { logStringMessage() {} },
    wm: {
      getEnumerator() {
        let returned = false;
        return {
          hasMoreElements: () => !returned,
          getNext: () => {
            returned = true;
            return fakeWindow;
          },
        };
      },
    },
    obs: {
      addObserver(observer, topic) {
        if (!observers.has(topic)) observers.set(topic, []);
        observers.get(topic).push(observer);
      },
      removeObserver() {},
    },
    prefs: {
      getBoolPref(name, fallback) {
        return fallback;
      },
    },
  };
  const context = {
    Services: services,
    FirefoxNativeTabSearchCore: core,
    console: { info() {}, warn() {} },
  };
  vm.createContext(context);
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'native-tab-search.js'),
    'utf8'
  );
  vm.runInContext(source, context);
  context.FirefoxNativeTabSearch.init();

  const instance = {
    win: fakeWindow,
    doc: { querySelectorAll: () => [] },
    input: { value: 'hidden' },
    clear: { hidden: false },
    status: {
      textContent: '',
      title: '',
      removeAttribute() {},
    },
    dot: { hidden: false },
    expand: { title: '' },
    session: {
      active: true,
      query: 'hidden',
      ownedHidden: new Set([tab]),
      protectedActive: new Set(),
      newTabs: new Set(),
      exempt: new Set(),
      recentlyChanged: new Map(),
      applying: false,
      inputTimer: null,
      applyTimer: null,
      state: { active: true, total: 1 },
    },
    disposed: false,
  };
  fakeWindow.__firefoxNativeTabSearchInstance = instance;

  // SessionStore initialization is what makes the deferred lifecycle observer
  // registration happen in the real browser.
  const sessionObserver = observers.get('sessionstore-windows-restored')[0];
  sessionObserver.observe(null, 'sessionstore-windows-restored');

  return { context, observers, fakeWindow, instance, tab };
}

test('native-tab-search - restores a hidden tab on domwindowclosed', () => {
  const { observers, fakeWindow, instance, tab } = createHarness();
  const lifecycleObserver = observers.get('domwindowclosed')[0];
  assert.ok(lifecycleObserver, 'domwindowclosed observer was not registered');

  lifecycleObserver.observe(fakeWindow, 'domwindowclosed');

  assert.equal(tab.hidden, false);
  assert.equal(instance.session.active, false);
  assert.equal(instance.input.value, '');
});

test('native-tab-search - restores all active filters on quit', () => {
  const { observers, fakeWindow, instance, tab } = createHarness();
  const lifecycleObserver = observers.get('quit-application-granted')[0];
  assert.ok(lifecycleObserver, 'quit observer was not registered');

  lifecycleObserver.observe(fakeWindow, 'quit-application-granted');

  assert.equal(tab.hidden, false);
  assert.equal(instance.session.active, false);
  assert.equal(instance.input.value, '');
});
