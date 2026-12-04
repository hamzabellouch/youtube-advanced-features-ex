/*
 * Service worker
 *  - switch ON/OFF  -> enables/disables the bundled rulesets and the downloaded (dynamic) rules
 *  - hourly update  -> downloads the filter lists in lists.json, keeps only the YouTube-related
 *                      rules, and applies them (network rules + hiding CSS). Rules are DATA only.
 */
if (typeof importScripts === 'function') {
  importScripts('filter_engine.js');
}
const E = (typeof self !== 'undefined' && self.YTAFFilters) || (typeof globalThis !== 'undefined' && globalThis.YTAFFilters);

const SWITCH_KEY = 'ytaf_skipAds';
const RULESETS = ['yt_ads', 'yt_tracking'];
const ALARM = 'ytaf-hourly-update';
const PERIOD_MIN = 60;
const STALE_MS = 50 * 60 * 1000;

const STATUS_KEY = 'ytaf_update_status';
const META_KEY = 'ytaf_list_meta';
const DATA_PREFIX = 'ytaf_list_data_';
const RULES_KEY = 'ytaf_dyn_rules';
const APPLIED_META_KEY = 'ytaf_dyn_applied_meta';
const CSS_KEY = 'ytaf_dyn_css';

const MAX_DYNAMIC = 20000; // Chrome allows 30,000
const MAX_REGEX = 900;     // Chrome allows 1,000
const FETCH_TIMEOUT_MS = 30000;

const store = chrome.storage.local;
let updating = null;
let dnrQueue = Promise.resolve();
const injectingTabs = new Set();

function withDnrLock(fn) {
  const next = dnrQueue.then(fn, fn);
  dnrQueue = next.catch(() => {});
  return next;
}

function getDnrLimits() {
  const dnr = chrome.declarativeNetRequest || (typeof browser !== 'undefined' && browser.declarativeNetRequest) || {};
  const browserMaxDynamic = dnr.MAX_NUMBER_OF_DYNAMIC_RULES || dnr.MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES || 5000;
  const browserMaxRegex = dnr.MAX_NUMBER_OF_REGEX_RULES || 900;
  return {
    maxDynamic: Math.min(MAX_DYNAMIC, browserMaxDynamic),
    maxRegex: Math.min(MAX_REGEX, browserMaxRegex),
  };
}

function hashRules(rules, enabled) {
  let h = enabled ? 2166136261 : 2166136262;
  const s = JSON.stringify(rules);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${enabled ? 1 : 0}:${rules.length}:${h >>> 0}`;
}

// ------------------------------------------------------------------ helpers
async function readExtension(path) {
  const res = await fetch(chrome.runtime.getURL(path));
  if (!res.ok) throw new Error('HTTP ' + res.status);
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

function applyDynamicRules(force = false) {
  return withDnrLock(async () => {
    const { maxDynamic, maxRegex } = getDnrLimits();
    const res = await store.get([RULES_KEY, APPLIED_META_KEY]);
    const enabled = await isEnabled();
    const stored = enabled && Array.isArray(res[RULES_KEY]) ? res[RULES_KEY] : [];

    // Ensure no dangerous or playback-breaking rules can ever enter Chrome's dynamic rules
    let regexCount = 0;
    const safeStored = stored
      .filter((r) => E.sanitizeRule(r))
      .filter((r) => {
        if (r.condition.regexFilter) {
          if (++regexCount > maxRegex) return false;
        }
        return true;
      })
      .slice(0, maxDynamic);
    const rules = safeStored.map((r, i) => ({ ...r, id: i + 1 }));

    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const fingerprint = hashRules(rules, enabled);
    const appliedMeta = res[APPLIED_META_KEY];

    if (
      !force &&
      appliedMeta &&
      appliedMeta.hash === fingerprint &&
      existing.length === appliedMeta.count
    ) {
      return { ok: appliedMeta.count, bad: Math.max(0, rules.length - appliedMeta.count) };
    }

    const existingIds = existing.map((r) => r.id);
    let out;
    if (rules.length === 0) {
      if (existingIds.length) {
        await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existingIds });
      }
      out = { ok: 0, bad: 0 };
    } else {
      try {
        await chrome.declarativeNetRequest.updateDynamicRules({
          removeRuleIds: existingIds,
          addRules: rules,
        });
        out = { ok: rules.length, bad: 0 };
      } catch (_) {
        if (existingIds.length) {
          await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existingIds });
        }
        out = await addRulesIsolatingBad(rules);
      }
    }

    await store.set({ [APPLIED_META_KEY]: { hash: fingerprint, count: out.ok } });
    return out;
  });
}

function syncStaticRulesets() {
  return withDnrLock(async () => {
    const enabled = await isEnabled();
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      enabled ? { enableRulesetIds: RULESETS } : { disableRulesetIds: RULESETS }
    );
  });
}

// ------------------------------------------------------------------ merge stored list data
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

  // respect browser limits
  const { maxDynamic, maxRegex } = getDnrLimits();
  let rules = [...merged.values()];
  let regexCount = 0;
  rules = rules.filter((r) => {
    if (r.condition.regexFilter) { if (++regexCount > maxRegex) return false; }
    return true;
  }).slice(0, maxDynamic);

  await store.set({ [RULES_KEY]: rules, [CSS_KEY]: E.buildCss(selectors, exceptions) });
  const applied = await applyDynamicRules(true);
  return { rules: rules.length, applied: applied.ok, rejected: applied.bad, cosmetic: selectors.size };
}

// ------------------------------------------------------------------ download one list (streaming)
async function downloadList(list) {
  // Use plain GET without custom conditional headers to prevent CORS preflight OPTIONS requests,
  // which external hosts (GitHub raw, AdblockPlus) reject with 403/501.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(list.url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    const acc = E.newAccumulator();
    if (res.body && typeof res.body.getReader === 'function') {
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
    } else {
      const text = await res.text();
      for (const line of text.split('\n')) E.feedLine(acc, line);
    }

    return {
      data: E.serialize(acc),
      meta: { etag: res.headers.get('etag') || '', lastModified: res.headers.get('last-modified') || '' },
    };
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------ the daily update
function runUpdate() {
  if (updating) return updating;
  updating = (async () => {
    try {
      const lists = await getLists();
      const stored = await store.get([META_KEY, STATUS_KEY]);
      const metaAll = stored[META_KEY] || {};
      const prev = (stored[STATUS_KEY] && stored[STATUS_KEY].lists) || {};
      const statuses = {};
      let anyOk = false;

      const downloads = await Promise.allSettled(
        lists.map(async (list) => {
          const r = await downloadList(list);
          await store.set({ [DATA_PREFIX + list.name]: r.data });
          return { name: list.name, meta: r.meta, data: r.data };
        })
      );

      for (let i = 0; i < lists.length; i++) {
        const list = lists[i];
        const res = downloads[i];
        if (res.status === 'fulfilled') {
          const r = res.value;
          metaAll[list.name] = r.meta;
          statuses[list.name] = {
            ok: true, notModified: false, checkedAt: Date.now(), updatedAt: Date.now(),
            network: r.data.network.length, cosmetic: r.data.cosmetic.length, scriptlets: r.data.scriptlets,
          };
          anyOk = true;
        } else {
          const err = res.reason;
          statuses[list.name] = { ...(prev[list.name] || {}), ok: false, error: String((err && err.message) || err), checkedAt: Date.now() };
        }
      }

      await store.set({ [META_KEY]: metaAll });
      const built = await rebuild();
      const old = stored[STATUS_KEY] || {};
      const now = Date.now();
      const status = {
        lastRun: now,
        lastSuccess: anyOk ? now : old.lastSuccess || 0,
        lists: statuses,
        rules: built.rules, applied: built.applied, rejected: built.rejected, cosmetic: built.cosmetic,
      };
      await store.set({ [STATUS_KEY]: status });
      return status;
    } finally {
      updating = null;
    }
  })();
  return updating;
}

async function ensureAlarm(delayInMinutes = PERIOD_MIN) {
  try {
    chrome.alarms.clear('ytaf-daily-update');
  } catch (_) {}
  const a = await chrome.alarms.get(ALARM);
  if (!a || a.periodInMinutes !== PERIOD_MIN) {
    chrome.alarms.create(ALARM, { periodInMinutes: PERIOD_MIN, delayInMinutes });
  }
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
    await applyDynamicRules(false);
    await ensureAlarm();
    await updateAllTabs();
    await updateIfStale();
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

function isYouTubeUrl(url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtube-nocookie.com' ||
      host.endsWith('.youtube-nocookie.com') ||
      host === 'youtubekids.com' ||
      host.endsWith('.youtubekids.com')
    );
  } catch (_) {
    return false;
  }
}

function safeActionCall(promise) {
  if (promise && typeof promise.catch === 'function') promise.catch(() => {});
}

function updateTabState(tabId, url) {
  if (!tabId) return;
  try {
    const isYT = isYouTubeUrl(url);
    safeActionCall(chrome.action.setIcon({ tabId, path: isYT ? ICONS_ACTIVE : ICONS_INACTIVE }));
    safeActionCall(chrome.action.setBadgeText({ tabId, text: '' }));
    safeActionCall(chrome.action.setTitle({
      tabId,
      title: isYT ? 'YouTube Advanced Features (Active)' : 'YouTube Advanced Features (Inactive)',
    }));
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

async function ensureInjectInTab(tabId) {
  if (!tabId || injectingTabs.has(tabId)) return;
  injectingTabs.add(tabId);
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => Boolean(window.__ytafInjected || window.__ytafReady || window.__ytafContentInjected || document.documentElement?.hasAttribute('data-ytaf-injected')),
    });
    const check = results && results[0];
    if (check && !check.result) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['main_world.js'],
        world: 'MAIN',
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ['cosmetic.css', 'content.css'],
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
    }
  } catch (_) {
  } finally {
    injectingTabs.delete(tabId);
  }
}

async function ensureInjectedInExistingTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab && tab.id && isYouTubeUrl(tab.url)) {
        await ensureInjectInTab(tab.id);
      }
    }
  } catch (_) {}
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const currentUrl = changeInfo.url || (tab && tab.url);
  if (currentUrl) updateTabState(tabId, currentUrl);
  if (changeInfo.status === 'complete' && tab && isYouTubeUrl(tab.url)) {
    ensureInjectInTab(tabId);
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
    await ensureAlarm(PERIOD_MIN);
    await updateAllTabs();
    await ensureInjectedInExistingTabs();
    await runUpdate().catch((e) => console.warn('[YTAF] update failed', e));
  } catch (e) { console.warn('[YTAF] install failed', e); }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await ensureAlarm(PERIOD_MIN);
    await updateIfStale();
    await updateAllTabs();
    await ensureInjectedInExistingTabs();
  } catch (e) { console.warn('[YTAF] startup failed', e); }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) {
    return runUpdate().catch((e) => console.warn('[YTAF] update failed', e));
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[SWITCH_KEY]) {
    const prev = changes[SWITCH_KEY].oldValue !== false;
    const next = changes[SWITCH_KEY].newValue !== false;
    if (prev === next) return;
    syncStaticRulesets().catch(() => {});
    applyDynamicRules(true).catch(() => {});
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
    runUpdate().then((s) => {
      const anySuccess = Boolean(s && s.lastSuccess && s.lastSuccess === s.lastRun);
      sendResponse({ ok: anySuccess, status: s });
    }).catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true; // async response
  }
  return false;
});
