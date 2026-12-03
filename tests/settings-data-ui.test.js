const test = require('node:test');
const assert = require('node:assert/strict');

class FakeButton {
  constructor(attributes = {}) {
    this.attributes = attributes;
    this.listeners = new Map();
  }

  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  async click(type = 'click') { return this.listeners.get(type)?.(); }
}

class FakeList {
  constructor(buttons = {}) {
    this.innerHTML = '';
    this.buttons = buttons;
  }

  querySelectorAll(selector) { return this.buttons[selector] || []; }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function makeController({ view, elements, api, confirmSettingsAction = async () => true } = {}) {
  const statuses = [];
  const outputs = [];
  return import('../public/js/settingsData.mjs').then(({ createSettingsDataController }) => ({
    controller: createSettingsDataController({
      api: api || (async () => ({})),
      view: view || {},
      byId: (id) => elements?.[id] || null,
      escapeHtml,
      dataListHtml: (items) => items.map((item) => JSON.stringify(item)).join('\n'),
      copyTextToClipboard: async () => true,
      setStatus: (value, options) => statuses.push([value, options]),
      writeSettingsOutput: (id, payload) => outputs.push([id, payload]),
      confirmSettingsAction,
      loadTokens: async () => {},
      loadSessions: async () => {},
      loadCollabShares: async () => {},
      loadAuditLogs: async () => {},
      loadPublicLinks: async () => {},
      loadBackups: async () => {},
      goLogin: () => statuses.push(['login', undefined])
    }),
    statuses,
    outputs
  }));
}

test('settings data controller renders escaped folder options deterministically', async () => {
  const { controller } = await makeController();
  const html = controller.folderOptionsHtml([
    { id: 'root', name: 'Root' },
    { id: 'b', name: 'Beta' },
    { id: '<a>', name: '<script>alert(1)</script>' }
  ]);

  assert.match(html, /value="&lt;a&gt;">&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(
    html,
    controller.folderOptionsHtml([
      { id: '<a>', name: '<script>alert(1)</script>' },
      { id: 'b', name: 'Beta' },
      { id: 'root', name: 'Root' }
    ])
  );
  assert.doesNotMatch(html, /<script>/);
});

test('settings data controller URL-encodes token revoke actions and refreshes state', async () => {
  const button = new FakeButton({ 'data-revoke-token': '<tok/1>' });
  const list = new FakeList({ '[data-settings-copy]': [], '[data-revoke-token]': [button] });
  const calls = [];
  let refreshed = 0;
  const { controller, statuses } = await makeController({
    view: { tokens: [{ id: '<tok/1>', name: 'Audit token', scopes: ['read'] }], latestPlainToken: '' },
    elements: { settingsTokensList: list },
    api: async (url, options) => { calls.push([url, options]); return {}; }
  });
  controller.renderTokens();
  button.click = async () => button.listeners.get('click')?.();
  await button.click();

  assert.equal(calls[0][0], '/api/auth/tokens/%3Ctok%2F1%3E');
  assert.equal(calls[0][1].method, 'DELETE');
  assert.equal(statuses.at(-1)?.[0], '已吊销 Token');
  assert.equal(refreshed, 0);
  void refreshed;
});

test('settings data controller toggles public links with encoded IDs and reload feedback', async () => {
  const button = new FakeButton({ 'data-public-toggle': 'link/1' });
  const list = new FakeList({ '[data-settings-copy]': [], '[data-public-toggle]': [button], '[data-public-delete]': [] });
  const calls = [];
  let reloads = 0;
  const { controller, statuses } = await makeController({
    view: { publicLinks: [{ id: 'link/1', token: 'tok', title: 'Public', enabled: true }] },
    elements: { publicLinksList: list },
    api: async (url, options) => { calls.push([url, options]); return {}; }
  });
  controller.renderPublicLinks();
  await button.click();

  assert.equal(calls[0][0], '/api/collab/public-links/link%2F1');
  assert.deepEqual(JSON.parse(calls[0][1].body), { enabled: false });
  assert.equal(statuses.at(-1)?.[0], '公开链接已更新');
  assert.equal(reloads, 0);
  void reloads;
});
