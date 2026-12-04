/*
 * Main world script - YouTube Network & Data-Stream Ad Neutralization Engine
 * Intercepts both outgoing Innertube player requests and incoming player responses
 * (ytInitialPlayerResponse, /youtubei/v1/player, Response.prototype.json/text, JSON.parse)
 * to prevent YouTube from requesting or receiving in-stream video ads at the network level.
 * Runs in the MAIN world at document_start.
 */
(() => {
  'use strict';
  if (window.__ytafMainWorld) return;
  window.__ytafMainWorld = true;

  // Defuse client-side ad detector checks
  try {
    window.google_ad_status = 1;
    const exp = window.ytcfg?.get?.('EXPERIMENT_FLAGS') || window.ytcfg?.data_?.EXPERIMENT_FLAGS;
    if (exp && typeof exp === 'object') {
      exp.html5_enforcement_message_playback_start = false;
      exp.web_enable_ab_reg_app = false;
      exp.web_ad_playback_enforcement = false;
    }
  } catch (_) {}

  // Helper: Canary URL detector and synthetic mock generator
  const CANARY_URL_RE = /(?:googleads\.g\.doubleclick\.net|static\.doubleclick\.net\/instream\/ad_status\.js|pagead2\.googlesyndication\.com|googleadservices\.com|googletagservices\.com|adservice\.google|fcmatch\.youtube\.com|youtube\.com\/api\/stats\/ads|\/pagead\/|ad_status\.js)/i;

  function mockCanaryResponse(url) {
    const isJs = String(url).includes('.js') || String(url).includes('/pagead/');
    const body = isJs ? '/* YTAF Canary Mock */ window.google_ad_status = 1;' : '{}';
    const contentType = isJs ? 'application/javascript' : 'application/json';
    return new Response(body, {
      status: 200,
      statusText: 'OK',
      headers: { 'Content-Type': contentType }
    });
  }

  // Helper: Anti-Strike Storage Sweeper
  function sweepAntiAdblockStorage() {
    try {
      const strikePattern = /(?:enforce|adblock|ab_|strike|ad_playback|ad_unit|yt-player-ad|interstitial)/i;
      if (window.localStorage) {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && strikePattern.test(key)) toRemove.push(key);
        }
        toRemove.forEach((k) => {
          try { localStorage.removeItem(k); } catch (_) {}
        });
      }
      if (window.sessionStorage) {
        const toRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          if (key && strikePattern.test(key)) toRemove.push(key);
        }
        toRemove.forEach((k) => {
          try { sessionStorage.removeItem(k); } catch (_) {}
        });
      }
    } catch (_) {}
  }
  sweepAntiAdblockStorage();

  // Prevent YouTube from writing anti-adblock strike counters to Storage
  try {
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (!isAdblockDisabled() && typeof key === 'string' && /(?:enforce|adblock|ab_strike|ad_playback_enforce)/i.test(key)) {
        return; // Silently drop strike flags
      }
      return origSetItem.apply(this, arguments);
    };
  } catch (_) {}

  let adblockDisabled = false;
  window.addEventListener('message', (e) => {
    try {
      if (e.source === window && e.data && e.data.type === 'ytaf-set-adblock-state') {
        adblockDisabled = e.data.enabled === false;
      }
    } catch (_) {}
  });

  // Helper: check if user toggled adblock OFF
  function isAdblockDisabled() {
    try {
      if (adblockDisabled) return true;
      return document.documentElement && document.documentElement.getAttribute('data-ytaf-adblock') === 'off';
    } catch (_) {
      return false;
    }
  }

  // Helper: Clean outgoing Innertube player request payload
  function cleanAdPayload(req, ctx) {
    try {
      if (isAdblockDisabled() || !req || !ctx || typeof ctx !== 'object') return;
      const adCtx = ctx.adPlaybackContext;
      if (adCtx) {
        if (adCtx.pyv) delete adCtx.pyv;
        if (adCtx.adType === 'AD_TYPE_INSTREAM') delete adCtx.adType;
        if (Object.keys(adCtx).length === 0) delete ctx.adPlaybackContext;
      }
      if (ctx.contentPlaybackContext && typeof ctx.contentPlaybackContext === 'object') {
        ctx.contentPlaybackContext.lactMilliseconds = String(Date.now());
      }
      if (req.playbackContext || req.playerRequest) {
        delete req.context?.client?.configInfo?.appInstallData;
      }
      if (req.adSignalsInfo) delete req.adSignalsInfo;
      if (req.adPlaybackContext) delete req.adPlaybackContext;
    } catch (_) {}
  }

  function cleanPayloadString(str) {
    if (typeof str !== 'string' || isAdblockDisabled()) return str;
    if (
      !str.includes('"contentPlaybackContext"') &&
      !str.includes('"adSignalsInfo"') &&
      !str.includes('"adPlaybackContext"')
    ) {
      return str;
    }
    try {
      const json = JSON.parse(str);
      if (json && typeof json === 'object') {
        if (json.playbackContext) cleanAdPayload(json, json.playbackContext);
        if (json.playerRequest?.playbackContext) cleanAdPayload(json, json.playerRequest.playbackContext);
        if (json.adSignalsInfo) delete json.adSignalsInfo;
        if (json.adPlaybackContext) delete json.adPlaybackContext;
        return JSON.stringify(json);
      }
    } catch (_) {}
    return str;
  }

  const hasOwn = (obj, prop) => Object.prototype.hasOwnProperty.call(obj, prop);

  // Helper: sanitize player response object in-place (incoming)
  function sanitizePlayerResponse(resp) {
    if (!resp || typeof resp !== 'object' || isAdblockDisabled()) return resp;
    try {
      if (hasOwn(resp, 'adPlacements')) resp.adPlacements = [];
      if (hasOwn(resp, 'playerAds')) resp.playerAds = [];
      if (hasOwn(resp, 'adSlots')) resp.adSlots = [];
      if (hasOwn(resp, 'adBreakHeartbeatParams')) delete resp.adBreakHeartbeatParams;
      if (hasOwn(resp, 'adBreakParams')) delete resp.adBreakParams;
      if (hasOwn(resp, 'adSignalsInfo')) delete resp.adSignalsInfo;
      if (resp.messages && Array.isArray(resp.messages)) {
        for (let i = resp.messages.length - 1; i >= 0; i--) {
          if (resp.messages[i]?.youThereRenderer) {
            resp.messages.splice(i, 1);
          }
        }
      }
      if (resp.playabilityStatus) {
        const ps = resp.playabilityStatus;
        if (
          ps.errorScreen?.ytdEnforcementMessageViewModel ||
          ps.errorScreen?.playerErrorMessageRenderer?.subreason?.runs?.some(
            (r) => /ad blocker|adblock|terms of service|حظر الإعلانات/i.test(r.text || '')
          ) ||
          (typeof ps.reason === 'string' && /ad blocker|adblock|terms of service|حظر الإعلانات/i.test(ps.reason))
        ) {
          delete ps.errorScreen;
          ps.status = 'OK';
          delete ps.reason;
        }
      }
      if (resp.auxiliaryUi?.messageRenderers?.enforcementMessageViewModel) {
        delete resp.auxiliaryUi;
      }
      if (resp.playerResponse && typeof resp.playerResponse === 'object') {
        sanitizePlayerResponse(resp.playerResponse);
      }
      if (resp.response && typeof resp.response === 'object') {
        sanitizePlayerResponse(resp.response);
      }
    } catch (_) {}
    return resp;
  }

  // Defuse enforcement flags when ytcfg.set is called
  try {
    if (window.ytcfg && typeof window.ytcfg.set === 'function') {
      const origSet = window.ytcfg.set;
      window.ytcfg.set = function (obj) {
        const res = origSet.apply(this, arguments);
        try {
          const exp = obj?.EXPERIMENT_FLAGS || obj?.data_?.EXPERIMENT_FLAGS;
          if (exp && typeof exp === 'object') {
            exp.html5_enforcement_message_playback_start = false;
            exp.web_enable_ab_reg_app = false;
            exp.web_ad_playback_enforcement = false;
          }
        } catch (_) {}
        return res;
      };
    }
  } catch (_) {}

  // Helper: Patch YouTube logo to Premium in layout data
  function patchLogoData(data) {
    if (!data || typeof data !== 'object') return data;
    try {
      const topbar = data.topbar?.desktopTopbarRenderer;
      if (topbar?.logo?.topbarLogoRenderer) {
        const lr = topbar.logo.topbarLogoRenderer;
        if (lr.iconImage) lr.iconImage.iconType = 'YOUTUBE_PREMIUM_LOGO';
        if (lr.tooltipText?.runs?.[0]) lr.tooltipText.runs[0].text = 'YouTube Premium';
      }
    } catch (_) {}
    return data;
  }

  // Patch window.ytInitialData to set YouTube Premium logo
  try {
    let initialData = window.ytInitialData ? patchLogoData(window.ytInitialData) : undefined;
    Object.defineProperty(window, 'ytInitialData', {
      get() {
        return initialData;
      },
      set(val) {
        initialData = patchLogoData(val);
      },
      configurable: true,
      enumerable: true,
    });
  } catch (_) {}

  // 1. Sanitize initial page load player response (window.ytInitialPlayerResponse)
  try {
    let initialPlayerResponse = window.ytInitialPlayerResponse
      ? sanitizePlayerResponse(window.ytInitialPlayerResponse)
      : undefined;

    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      get() {
        return isAdblockDisabled() ? initialPlayerResponse : sanitizePlayerResponse(initialPlayerResponse);
      },
      set(val) {
        initialPlayerResponse = isAdblockDisabled() ? val : sanitizePlayerResponse(val);
      },
      configurable: true,
      enumerable: true,
    });
  } catch (_) {}

  // 2. Intercept window.ytplayer configuration
  try {
    let ytplayerObj = window.ytplayer;
    Object.defineProperty(window, 'ytplayer', {
      get() {
        return ytplayerObj;
      },
      set(val) {
        ytplayerObj = val;
        try {
          if (val && val.config && val.config.args) {
            const a = val.config.args;
            if (typeof a.raw_player_response === 'string') {
              try {
                const parsed = JSON.parse(a.raw_player_response);
                sanitizePlayerResponse(parsed);
                a.raw_player_response = JSON.stringify(parsed);
              } catch (_) {}
            } else if (typeof a.raw_player_response === 'object') {
              sanitizePlayerResponse(a.raw_player_response);
            }
          }
        } catch (_) {}
      },
      configurable: true,
      enumerable: true,
    });
  } catch (_) {}

  // 3. Hook TextEncoder.prototype.encode (for modern fetch bodies encoded into Uint8Array)
  try {
    const origEncode = window.TextEncoder.prototype.encode;
    window.TextEncoder.prototype.encode = new Proxy(origEncode, {
      apply(target, thisArg, args) {
        if (!isAdblockDisabled() && args[0] && typeof args[0] === 'string') {
          try {
            args[0] = cleanPayloadString(args[0]);
          } catch (_) {}
        }
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 4. Hook XMLHttpRequest for canary mocking & payload cleaning
  try {
    const origXhrOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = new Proxy(origXhrOpen, {
      apply(target, thisArg, args) {
        try {
          thisArg.__ytafUrl = typeof args[1] === 'string' ? args[1] : (args[1]?.href || '');
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });

    const origXhrSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.send = new Proxy(origXhrSend, {
      apply(target, thisArg, args) {
        if (!isAdblockDisabled()) {
          if (thisArg.__ytafUrl && CANARY_URL_RE.test(thisArg.__ytafUrl)) {
            try {
              Object.defineProperty(thisArg, 'readyState', { value: 4, configurable: true });
              Object.defineProperty(thisArg, 'status', { value: 200, configurable: true });
              Object.defineProperty(thisArg, 'statusText', { value: 'OK', configurable: true });
              Object.defineProperty(thisArg, 'responseText', { value: '{}', configurable: true });
              Object.defineProperty(thisArg, 'response', { value: '{}', configurable: true });
              setTimeout(() => {
                try {
                  thisArg.dispatchEvent(new Event('readystatechange'));
                  thisArg.dispatchEvent(new Event('load'));
                  thisArg.dispatchEvent(new Event('loadend'));
                } catch (_) {}
              }, 0);
              return;
            } catch (_) {}
          }
          if (typeof args[0] === 'string') {
            try {
              args[0] = cleanPayloadString(args[0]);
            } catch (_) {}
          }
        }
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 5. Hook Response.prototype.json and Response.prototype.text directly on Response.prototype
  try {
    const origJson = Response.prototype.json;
    Response.prototype.json = async function () {
      const data = await origJson.apply(this, arguments);
      if (isAdblockDisabled()) return data;
      try {
        sanitizePlayerResponse(data);
      } catch (_) {}
      return data;
    };
  } catch (_) {}

  try {
    const origText = Response.prototype.text;
    Response.prototype.text = async function () {
      const rawText = await origText.apply(this, arguments);
      if (isAdblockDisabled() || typeof rawText !== 'string') return rawText;
      try {
        if (
          rawText.includes('"adPlacements"') ||
          rawText.includes('"playerAds"') ||
          rawText.includes('"adSlots"') ||
          rawText.includes('"adBreakParams"') ||
          rawText.includes('"adBreakHeartbeatParams"') ||
          rawText.includes('"enforcementMessageViewModel"') ||
          rawText.includes('"youThereRenderer"')
        ) {
          const parsed = JSON.parse(rawText);
          sanitizePlayerResponse(parsed);
          return JSON.stringify(parsed);
        }
      } catch (_) {}
      return rawText;
    };
  } catch (_) {}

  // 6. Hook window.fetch for canary mocking, outgoing payload cleaning and fallback instance patching
  try {
    const origFetch = window.fetch;
    window.fetch = new Proxy(origFetch, {
      async apply(target, thisArg, args) {
        const targetThis = (thisArg === undefined || thisArg === null || thisArg === window) ? thisArg : window;
        if (!isAdblockDisabled()) {
          const urlStr = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
          if (CANARY_URL_RE.test(urlStr)) {
            return mockCanaryResponse(urlStr);
          }
          try {
            if (args[1] && typeof args[1].body === 'string') {
              args[1].body = cleanPayloadString(args[1].body);
            }
          } catch (_) {}
        }
        const response = await Reflect.apply(target, targetThis, args);
        return response;
      },
    });
  } catch (_) {}

  // 7. Hook window.JSON.parse to sanitize any deserialized ad structures
  try {
    const origParse = window.JSON.parse;
    window.JSON.parse = new Proxy(origParse, {
      apply(target, thisArg, args) {
        const res = Reflect.apply(target, thisArg, args);
        if (res && typeof res === 'object') {
          patchLogoData(res);
          if (!isAdblockDisabled()) {
            sanitizePlayerResponse(res);
          }
        }
        return res;
      },
    });
  } catch (_) {}

  // 8. Hook Promise.prototype.then for Protobuf / RxJS deserialization
  try {
    const origThen = window.Promise.prototype.then;
    const jspbHandler = {
      apply(target, thisArg, args) {
        const n = Reflect.apply(target, thisArg, args);
        if (n && typeof n === 'object' && n.responseContext && !isAdblockDisabled()) {
          sanitizePlayerResponse(n);
        }
        return n;
      },
    };
    const fnCache = new WeakMap();
    window.Promise.prototype.then = new Proxy(origThen, {
      apply(target, thisArg, args) {
        const fn = args[0];
        if (typeof fn === 'function' && !isAdblockDisabled()) {
          let wrapped = fnCache.get(fn);
          if (wrapped === undefined) {
            try {
              const fnStr = Function.prototype.toString.call(fn);
              if (fnStr.includes('onAbnormalityDetected')) {
                wrapped = function () {};
              } else if (fnStr.includes('jspbResponseCtor') || fnStr.includes('.adPlacements') || fnStr.includes('.playerResponse')) {
                wrapped = new Proxy(fn, jspbHandler);
              } else {
                wrapped = null;
              }
            } catch (_) {
              wrapped = null;
            }
            fnCache.set(fn, wrapped);
          }
          if (wrapped) {
            args[0] = wrapped;
          }
        }
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 9. Prevent YouTube from creating unhooked about:blank iframes to bypass fetch/Request
  try {
    const origAppendChild = Node.prototype.appendChild;
    Node.prototype.appendChild = new Proxy(origAppendChild, {
      apply(target, thisArg, args) {
        const el = Reflect.apply(target, thisArg, args);
        try {
          if (!isAdblockDisabled() && el instanceof HTMLIFrameElement && el.src === 'about:blank' && el.contentWindow) {
            el.contentWindow.fetch = window.fetch;
            el.contentWindow.Request = window.Request;
            el.contentWindow.Response = window.Response;
          }
        } catch (_) {}
        return el;
      },
    });
  } catch (_) {}

  // 10. Prevent anti-adblock managers from locking wheel scroll on the watch page
  try {
    const origPreventDefault = Event.prototype.preventDefault;
    Event.prototype.preventDefault = function () {
      if (this.type === 'wheel' && !isAdblockDisabled()) {
        const target = this.target;
        if (target && typeof target.closest === 'function') {
          const inLegitModal = target.closest(
            'tp-yt-paper-dialog:not([hidden]), ytd-popup-container tp-yt-paper-dialog:not([hidden])'
          );
          const isEnforcementModal =
            inLegitModal && inLegitModal.querySelector('ytd-enforcement-message-view-model');
          const inVolumeOrMenu = target.closest(
            '.ytp-volume-area, .ytp-volume-panel, .ytp-mute-button, .ytp-settings-menu'
          );
          // If the wheel target is on the page or player and not inside a real user modal dialog,
          // never allow rogue scripts or iron-scroll-manager to cancel/freeze the native scroll!
          if ((!inLegitModal || isEnforcementModal) && !inVolumeOrMenu) {
            return;
          }
        }
      }
      return origPreventDefault.apply(this, arguments);
    };
  } catch (_) {}

  // 11. Instantly defuse anti-adblock modals in MAIN world before Polymer locks scroll
  try {
    const dismissEnforcementInMainWorld = () => {
      if (isAdblockDisabled()) return;
      const enforcementElements = document.querySelectorAll(
        'ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model), ytd-popup-container:has(ytd-enforcement-message-view-model)'
      );
      if (enforcementElements.length > 0) {
        enforcementElements.forEach((el) => {
          try {
            if (typeof el.close === 'function') el.close();
            if (typeof el.cancel === 'function') el.cancel();
            el.remove();
          } catch (_) {}
        });
        document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach((b) => {
          try {
            b.removeAttribute('opened');
            b.remove();
          } catch (_) {}
        });
        if (document.body) {
          document.body.classList.remove('opened', 'no-scroll', 'no-y-scroll');
          if (document.body.style.overflow === 'hidden') document.body.style.overflow = '';
          if (document.body.style.overflowY === 'hidden') document.body.style.overflowY = '';
        }
        if (document.documentElement) {
          document.documentElement.classList.remove('opened', 'no-scroll', 'no-y-scroll');
          if (document.documentElement.style.overflow === 'hidden') document.documentElement.style.overflow = '';
          if (document.documentElement.style.overflowY === 'hidden') document.documentElement.style.overflowY = '';
        }
      }
    };

    const mainWorldObserver = new MutationObserver(dismissEnforcementInMainWorld);
    if (document.documentElement) {
      mainWorldObserver.observe(document.documentElement, { childList: true, subtree: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.documentElement) {
          mainWorldObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
      });
    }
  } catch (_) {}
})();
