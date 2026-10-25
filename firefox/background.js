/*
 * Background script
 *  - switch ON/OFF  -> enables/disables the bundled rulesets and the downloaded (dynamic) rules
 *  - daily update   -> downloads the filter lists in lists.json, keeps only the YouTube-related
 *                      rules, and applies them (network rules + hiding CSS). Rules are DATA only.
 */
if (typeof importScripts === 'function') {
  importScripts('filter_engine.js');
}
const E = (typeof self !== 'undefined' && self.YTAFFilters) || (typeof globalThis !== 'undefined' && globalThis.YTAFFilters);

const SWITCH_KEY = 'ytaf_skipAds';
const RULESETS = ['yt_ads', 'yt_tracking'];
const ALARM = 'ytaf-daily-update';
const PERIOD_MIN = 24 * 60;
const STALE_MS = 20 * 60 * 60 * 1000;

const STATUS_KEY = 'ytaf_update_status';
const META_KEY = 'ytaf_list_meta';
const DATA_PREFIX = 'ytaf_list_data_';
const RULES_KEY = 'ytaf_dyn_rules';
const CSS_KEY = 'ytaf_dyn_css';

const MAX_DYNAMIC = 20000; // Chrome allows 30,000
const MAX_REGEX = 900;     // Chrome allows 1,000

const store = chrome.storage.local;
let updating = null;

// ------------------------------------------------------------------ helpers
async function readExtension(path) {
  const res = await fetch(chrome.runtime.getURL(path));
  return res.text();
}

async function getLists() {
  const lists = JSON.parse(await readExtension('lists.json'));
  return lists.filter((l) => l && l.name && l.url && l.enabled !== false);
}

async function isEnabled() {
  const r = await store.get(SWITCH_KEY);
  return r[SWITCH_KEY] !== false; // default ON
}

// ------------------------------------------------------------------ apply rules to Chrome
async function addRulesIsolatingBad(rules) {
  // updateDynamicRules is atomic: one invalid rule rejects the whole batch.
  // Bisect so a single bad rule never blocks the rest.
  if (!rules.length) return { ok: 0, bad: 0 };
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({ addRules: rules });
    return { ok: rules.length, bad: 0 };
  } catch (err) {
    if (rules.length === 1) return { ok: 0, bad: 1 };
    const mid = rules.length >> 1;
    const a = await addRulesIsolatingBad(rules.slice(0, mid));
    const b = await addRulesIsolatingBad(rules.slice(mid));
    return { ok: a.ok + b.ok, bad: a.bad + b.bad };
  }
}

async function applyDynamicRules() {
  const res = await store.get(RULES_KEY);
  const enabled = await isEnabled();
  const stored = enabled && Array.isArray(res[RULES_KEY]) ? res[RULES_KEY] : [];
  // Ensure no dangerous or playback-breaking rules can ever enter Chrome's dynamic rules
  const safeStored = stored.filter((r) => E.sanitizeRule(r));
  const rules = safeStored.map((r, i) => ({ id: i + 1, ...r }));

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map((r) => r.id) });
  const out = await addRulesIsolatingBad(rules);
  return out;
}

async function syncStaticRulesets() {
  const enabled = await isEnabled();
  await chrome.declarativeNetRequest.updateEnabledRulesets(
    enabled ? { enableRulesetIds: RULESETS } : { disableRulesetIds: RULESETS }
  );
}

// ------------------------------------------------------------------ merge stored list data + extras
async function rebuild() {
  // Purge any obsolete keys from removed lists
  const staleKeys = [
    'ytaf_list_data_adg-3-spyware',
    'ytaf_list_data_abp-antiadblock',
    'ytaf_list_data_adg-mv3-24',
    'ytaf_list_data_adg-5-experimental',
    'ytaf_list_data_adg-trackparam-general'
  ];
  try { await store.remove(staleKeys); } catch (_) {}

  const lists = await getLists();
  const keys = lists.map((l) => DATA_PREFIX + l.name);
  const data = await store.get(keys);

  const merged = new Map();
  const selectors = new Set();
  const exceptions = new Set();
  const addRule = (rule) => {
    if (E.sanitizeRule(rule)) merged.set(E.stable(rule), rule);
  };

  for (const list of lists) {
    const d = data[DATA_PREFIX + list.name];
    if (!d) continue;
    (d.network || []).forEach(addRule);
    (d.cosmetic || []).forEach((s) => selectors.add(s));
    (d.cosmeticEx || []).forEach((s) => exceptions.add(s));
  }

  // hand-written extras shipped with the extension
  for (const file of ['tools/extra_ads.txt', 'tools/extra_tracking.txt']) {
    try {
      for (const raw of (await readExtension(file)).split('\n')) {
        const line = raw.trim();
        if (!line || line.startsWith('!')) continue;
        const r = E.parseExtraLine(line);
        if (r.rule) addRule(r.rule);
      }
    } catch (_) { /* file missing: ignore */ }
  }
  try {
    for (const raw of (await readExtension('tools/extra_cosmetic.txt')).split('\n')) {
      const line = raw.trim();
      if (line && !line.startsWith('!') && E.selectorIsSafe(line)) selectors.add(line);
    }
  } catch (_) { /* ignore */ }

  // respect Chrome's limits
  let rules = [...merged.values()];
  let regexCount = 0;
  rules = rules.filter((r) => {
    if (r.condition.regexFilter) { if (++regexCount > MAX_REGEX) return false; }
    return true;
  }).slice(0, MAX_DYNAMIC);

  await store.set({ [RULES_KEY]: rules, [CSS_KEY]: E.buildCss(selectors, exceptions) });
  const applied = await applyDynamicRules();
  return { rules: rules.length, applied: applied.ok, rejected: applied.bad, cosmetic: selectors.size };
}

// ------------------------------------------------------------------ download one list (streaming)
async function downloadList(list) {
  // Use plain GET without custom conditional headers to prevent CORS preflight OPTIONS requests,
  // which external hosts (GitHub raw, AdblockPlus) reject with 403/501.
  const res = await fetch(list.url);
  if (!res.ok) throw new Error('HTTP ' + res.status);

  const acc = E.newAccumulator();
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let start = 0, nl;
    while ((nl = buf.indexOf('\n', start)) !== -1) {
      E.feedLine(acc, buf.slice(start, nl));
      start = nl + 1;
    }
    buf = buf.slice(start);
  }
  buf += decoder.decode();
  if (buf) E.feedLine(acc, buf);

  return {
    data: E.serialize(acc),
    meta: { etag: res.headers.get('etag') || '', lastModified: res.headers.get('last-modified') || '' },
  };
}

// ------------------------------------------------------------------ the daily update
function runUpdate() {
  if (updating) return updating;
  updating = (async () => {
    const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
    try {
      const lists = await getLists();
      const stored = await store.get([META_KEY, STATUS_KEY]);
      const metaAll = stored[META_KEY] || {};
      const prev = (stored[STATUS_KEY] && stored[STATUS_KEY].lists) || {};
      const statuses = {};
      let anyOk = false;

      for (const list of lists) {
        try {
          const r = await downloadList(list);
          await store.set({ [DATA_PREFIX + list.name]: r.data });
          metaAll[list.name] = r.meta;
          statuses[list.name] = {
            ok: true, notModified: false, checkedAt: Date.now(), updatedAt: Date.now(),
            network: r.data.network.length, cosmetic: r.data.cosmetic.length, scriptlets: r.data.scriptlets,
          };
          anyOk = true;
        } catch (err) {
          statuses[list.name] = { ...(prev[list.name] || {}), ok: false, error: String((err && err.message) || err), checkedAt: Date.now() };
        }
      }

      await store.set({ [META_KEY]: metaAll });
      const built = await rebuild();
      const old = stored[STATUS_KEY] || {};
      const status = {
        lastRun: Date.now(),
        lastSuccess: anyOk ? Date.now() : old.lastSuccess || 0,
        lists: statuses,
        rules: built.rules, applied: built.applied, rejected: built.rejected, cosmetic: built.cosmetic,
      };
      await store.set({ [STATUS_KEY]: status });
      return status;
    } finally {
      clearInterval(keepAlive);
      updating = null;
    }
  })();
  return updating;
}

async function ensureAlarm() {
  const a = await chrome.alarms.get(ALARM);
  if (!a) chrome.alarms.create(ALARM, { periodInMinutes: PERIOD_MIN, delayInMinutes: 1 });
}

async function updateIfStale() {
  const r = await store.get(STATUS_KEY);
  const last = (r[STATUS_KEY] && r[STATUS_KEY].lastSuccess) || 0;
  if (Date.now() - last > STALE_MS) runUpdate().catch((e) => console.warn('[YTAF] update failed', e));
}

// ------------------------------------------------------------------ service worker boot
(async () => {
  try {
    await syncStaticRulesets();
    await applyDynamicRules();
    await ensureAlarm();
    await updateAllTabs();
    await ensureInjectedInExistingTabs();
  } catch (e) {
    console.warn('[YTAF] boot failed', e);
  }
})();

// ------------------------------------------------------------------ tab state (YouTube-only scope)
const ICONS_ACTIVE = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png'
};

const ICONS_INACTIVE = {
  16: 'icons/icon16_gray.png',
  48: 'icons/icon48_gray.png',
  128: 'icons/icon128_gray.png'
};

function updateTabState(tabId, url) {
  if (!tabId) return;
  try {
    let isYT = false;
    if (url) {
      try {
        const host = new URL(url).hostname;
        isYT = host === 'youtube.com' || host.endsWith('.youtube.com');
      } catch (_) {}
    }

    if (isYT) {
      chrome.action.setIcon({ tabId, path: ICONS_ACTIVE });
      chrome.action.setBadgeText({ tabId, text: '' });
      chrome.action.setTitle({ tabId, title: 'YouTube Advanced Features (Active)' });
    } else {
      chrome.action.setIcon({ tabId, path: ICONS_INACTIVE });
      chrome.action.setBadgeText({ tabId, text: '' });
      chrome.action.setTitle({ tabId, title: 'YouTube Advanced Features (Inactive)' });
    }
  } catch (_) {}
}

async function updateAllTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab && tab.id) updateTabState(tab.id, tab.url);
    }
  } catch (_) {}
}

async function ensureInjectedInExistingTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !tab.url) continue;
      let isYT = false;
      try {
        const host = new URL(tab.url).hostname;
        isYT = host === 'youtube.com' || host.endsWith('.youtube.com');
      } catch (_) {}
      if (!isYT) continue;

      try {
        const [check] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => Boolean(window.__ytafInjected || window.__ytafReady || window.__ytafContentInjected),
        });
        if (check && !check.result) {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['main_world.js'],
            world: 'MAIN',
          });
          await chrome.scripting.insertCSS({
            target: { tabId: tab.id },
            files: ['content.css', 'cosmetic.css'],
          });
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js'],
          });
        }
      } catch (_) {}
    }
  } catch (_) {}
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const currentUrl = changeInfo.url || (tab && tab.url);
  if (currentUrl) updateTabState(tabId, currentUrl);
  if ((changeInfo.status === 'complete' || Boolean(changeInfo.url)) && tab && tab.url) {
    try {
      const host = new URL(tab.url).hostname;
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        chrome.scripting.executeScript({
          target: { tabId },
          func: () => Boolean(window.__ytafInjected || window.__ytafReady || window.__ytafContentInjected),
        }).then(([check]) => {
          if (check && !check.result) {
            chrome.scripting.executeScript({ target: { tabId }, files: ['main_world.js'], world: 'MAIN' }).catch(() => {});
            chrome.scripting.insertCSS({ target: { tabId }, files: ['content.css', 'cosmetic.css'] }).catch(() => {});
            chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }).catch(() => {});
          }
        }).catch(() => {});
      }
    } catch (_) {}
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab) updateTabState(activeInfo.tabId, tab.url);
  } catch (_) {}
});

// ------------------------------------------------------------------ events
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await syncStaticRulesets();
    await rebuild();
    await ensureAlarm();
    await updateAllTabs();
    await ensureInjectedInExistingTabs();
    runUpdate().catch((e) => console.warn('[YTAF] update failed', e));
  } catch (e) { console.warn('[YTAF] install failed', e); }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await syncStaticRulesets();
    await applyDynamicRules();
    await ensureAlarm();
    await updateIfStale();
    await updateAllTabs();
    await ensureInjectedInExistingTabs();
  } catch (e) { console.warn('[YTAF] startup failed', e); }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) runUpdate().catch((e) => console.warn('[YTAF] update failed', e));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[SWITCH_KEY]) {
    syncStaticRulesets().catch(() => {});
    applyDynamicRules().catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;
  if (msg.type === 'ytaf-content-ready') {
    if (_sender.tab && _sender.tab.id) {
      updateTabState(_sender.tab.id, _sender.tab.url);
    }
    return false;
  }
  if (msg.type === 'update-now') {
    runUpdate().then((s) => sendResponse({ ok: true, status: s }))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true; // async response
  }
  return false;
});
