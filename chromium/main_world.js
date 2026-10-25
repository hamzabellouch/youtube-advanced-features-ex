/*
 * Main world script - Comprehensive YouTube In-Stream Video Ad Neutralization
 * Replicates the network & data-stream interception engine of AdGuard MV3.
 * Runs in the MAIN world at document_start.
 */
(() => {
  'use strict';
  if (window.__ytafMainWorld) return;
  window.__ytafMainWorld = true;

  // Helper: sanitize player response object in-place
  function sanitizePlayerResponse(resp) {
    if (!resp || typeof resp !== 'object') return resp;
    try {
      if ('adPlacements' in resp) resp.adPlacements = [];
      if ('playerAds' in resp) resp.playerAds = [];
      if ('adSlots' in resp) resp.adSlots = [];
      if (resp.playerConfig?.audioConfig) {
        resp.playerConfig.audioConfig.muteOnStart = false;
      }
      if (resp.messages?.[0]?.youThereRenderer) {
        delete resp.messages[0].youThereRenderer;
      }
    } catch (_) {}
    return resp;
  }

  // Helper: Clean outgoing Innertube player request payload
  function cleanAdPayload(req, ctx) {
    try {
      if (!req || !ctx || typeof ctx !== 'object') return;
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
    } catch (_) {}
  }

  // 1. Sanitize initial page load player response (window.ytInitialPlayerResponse)
  try {
    let initialPlayerResponse = window.ytInitialPlayerResponse
      ? sanitizePlayerResponse(window.ytInitialPlayerResponse)
      : undefined;

    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      get() {
        return initialPlayerResponse;
      },
      set(val) {
        initialPlayerResponse = sanitizePlayerResponse(val);
      },
      configurable: true,
      enumerable: true,
    });
  } catch (_) {}

  // 2. Prevent YouTube from creating unhooked about:blank iframes to bypass fetch/Request
  try {
    const origAppendChild = Node.prototype.appendChild;
    Node.prototype.appendChild = new Proxy(origAppendChild, {
      apply(target, thisArg, args) {
        const el = Reflect.apply(target, thisArg, args);
        try {
          if (el instanceof HTMLIFrameElement && el.src === 'about:blank' && el.contentWindow) {
            el.contentWindow.fetch = window.fetch;
            el.contentWindow.Request = window.Request;
          }
        } catch (_) {}
        return el;
      },
    });
  } catch (_) {}

  // 3. Neutralize YouTube anti-adblock detection & Protobuf/RxJS ad deserialization via Promise.prototype.then
  try {
    const nextProxyHandler = {
      apply(target, thisArg, args) {
        const n = args[0];
        if (typeof n?.value === 'string' && n.value.includes('playerResponse')) {
          try {
            let l = n.value;
            if (l.includes('"muteOnStart":true')) {
              l = l.replace(/"muteOnStart":true/g, '"muteOnStart":false');
            }
            if (l.includes('"youThereRenderer":')) {
              l = l.replace('"youThereRenderer":', '"no_youThereRenderer":');
            }
            l = l.replace(/"(adSlots|playerAds|adPlacements)":/g, '"no_ads":');
            n.value = l;
            args[0] = n;
          } catch (_) {}
        }
        return Reflect.apply(target, thisArg, args);
      },
    };

    const jspbProxyHandler = {
      apply(target, thisArg, args) {
        const n = Reflect.apply(target, thisArg, args);
        if (n?.responseContext) {
          try {
            if (n.adSlots) n.adSlots = [];
            if (n.playerAds) n.playerAds = [];
            if (n.adPlacements) n.adPlacements = [];
            if (n.playerConfig?.audioConfig) {
              n.playerConfig.audioConfig.muteOnStart = false;
            }
            if (n.messages?.[0]?.youThereRenderer) {
              delete n.messages[0].youThereRenderer;
            }
          } catch (_) {}
        }
        return n;
      },
    };

    const origThen = window.Promise.prototype.then;
    window.Promise.prototype.then = new Proxy(origThen, {
      apply(target, thisArg, args) {
        const fn = args[0];
        if (typeof fn === 'function') {
          const fnStr = fn.toString();
          // Neutralize anti-adblock detection callback
          if (fnStr.includes('onAbnormalityDetected')) {
            args[0] = function () {};
          } else if (fnStr.includes('.next(')) {
            args[0] = new Proxy(fn, nextProxyHandler);
          } else if (fnStr.includes('jspbResponseCtor')) {
            args[0] = new Proxy(fn, jspbProxyHandler);
          }
        }
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 4. Hook TextEncoder.prototype.encode (for modern fetch bodies encoded into Uint8Array)
  try {
    const origEncode = window.TextEncoder.prototype.encode;
    window.TextEncoder.prototype.encode = new Proxy(origEncode, {
      apply(target, thisArg, args) {
        if (location.href.includes('/shorts/') || location.href.includes('youtube.com/tv')) {
          return Reflect.apply(target, thisArg, args);
        }
        try {
          let str = args[0];
          if (str && typeof str === 'string' && (str.includes('"contentPlaybackContext"') || str.includes('"adSignalsInfo"'))) {
            const json = JSON.parse(str);
            if (json?.context?.client) {
              if (json.playbackContext) cleanAdPayload(json, json.playbackContext);
              if (json.playerRequest?.playbackContext) cleanAdPayload(json, json.playerRequest.playbackContext);
              args[0] = JSON.stringify(json);
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 5. Hook XMLHttpRequest.prototype.send
  try {
    const origXhrSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.send = new Proxy(origXhrSend, {
      apply(target, thisArg, args) {
        try {
          const payload = args[0];
          if (typeof payload === 'string' && (payload.includes('"contentPlaybackContext"') || payload.includes('"adSignalsInfo"'))) {
            const data = JSON.parse(payload);
            if (data?.context?.client) {
              if (data.playbackContext) cleanAdPayload(data, data.playbackContext);
              if (data.playerRequest?.playbackContext) cleanAdPayload(data, data.playerRequest.playbackContext);
              args[0] = JSON.stringify(data);
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });
  } catch (_) {}

  // 6. Hook window.fetch (both Request params & Response JSON)
  try {
    const origFetch = window.fetch;
    window.fetch = new Proxy(origFetch, {
      async apply(target, thisArg, args) {
        try {
          const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
          if (url.includes('/youtubei/v1/player') && args[1] && typeof args[1].body === 'string') {
            const bodyStr = args[1].body;
            if (bodyStr.includes('"contentPlaybackContext"') || bodyStr.includes('"adSignalsInfo"')) {
              const bodyJson = JSON.parse(bodyStr);
              if (bodyJson?.context?.client) {
                if (bodyJson.playbackContext) cleanAdPayload(bodyJson, bodyJson.playbackContext);
                if (bodyJson.playerRequest?.playbackContext) cleanAdPayload(bodyJson, bodyJson.playerRequest.playbackContext);
                args[1].body = JSON.stringify(bodyJson);
              }
            }
          }
        } catch (_) {}

        const response = await Reflect.apply(target, thisArg, args);
        try {
          const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
          if (url.includes('/youtubei/v1/player')) {
            const origJson = response.json.bind(response);
            response.json = async function () {
              const data = await origJson();
              return sanitizePlayerResponse(data);
            };
          }
        } catch (_) {}
        return response;
      },
    });
  } catch (_) {}

  // 7. Hook window.JSON.parse to catch any deserialized ad structures
  try {
    const origParse = window.JSON.parse;
    window.JSON.parse = new Proxy(origParse, {
      apply(target, thisArg, args) {
        const res = Reflect.apply(target, thisArg, args);
        if (res && typeof res === 'object') {
          if (Array.isArray(res.adPlacements) && res.adPlacements.length > 0) {
            res.adPlacements = [];
          }
          if (Array.isArray(res.playerAds) && res.playerAds.length > 0) {
            res.playerAds = [];
          }
          if (Array.isArray(res.adSlots) && res.adSlots.length > 0) {
            res.adSlots = [];
          }
        }
        return res;
      },
    });
  } catch (_) {}

  // 8. SSAP (Server-Side Ad Insertion) Stitched Segment Auto-Jump
  try {
    let currentHref = document.location.href;
    const ssapSegments = [];
    const seenSsapIds = [];
    let lastHandledKey = '';

    const origPush = Array.prototype.push;
    window.Array.prototype.push = new Proxy(origPush, {
      apply(target, thisArg, args) {
        try {
          const item = args[0];
          if (
            item &&
            item !== window &&
            typeof item.start === 'number' &&
            item.end &&
            item.namespace === 'ssap' &&
            item.id
          ) {
            if (!seenSsapIds.includes(item.id)) {
              origPush.call(ssapSegments, item);
              origPush.call(seenSsapIds, item.id);
            }
          }
        } catch (_) {}
        return Reflect.apply(target, thisArg, args);
      },
    });

    const checkSsapJump = () => {
      const video = document.querySelector('video');
      if (video && ssapSegments.length) {
        const dur = Math.round(video.duration);
        const lastSeg = ssapSegments[ssapSegments.length - 1];
        const segEnd = Math.round(lastSeg.end / 1000);
        const segStart = lastSeg.start / 1000;
        const key = seenSsapIds.join(',');

        if (dur && dur === segEnd && lastHandledKey !== key) {
          if (video.currentTime < segStart) {
            video.currentTime = segStart;
            lastHandledKey = key;
          }
        }
      }
    };

    const initSsap = () => {
      checkSsapJump();
      new MutationObserver(() => {
        if (currentHref !== document.location.href) {
          currentHref = document.location.href;
          ssapSegments.length = 0;
          seenSsapIds.length = 0;
          lastHandledKey = '';
        }
        checkSsapJump();
      }).observe(document.documentElement || document, { childList: true, subtree: true });
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSsap, { once: true });
    } else {
      initSsap();
    }
  } catch (_) {}
})();
