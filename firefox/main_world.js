/*
 * Main world script - Comprehensive YouTube In-Stream Video Ad Neutralization
 * Replicates the network & data-stream interception engine of AdGuard MV3.
 * Runs in the MAIN world at document_start.
 */
(() => {
  'use strict';
  if (window.__ytafMainWorld) return;
  window.__ytafMainWorld = true;

  // Helper: check if user toggled adblock OFF
  function isAdblockDisabled() {
    try {
      return document.documentElement && document.documentElement.getAttribute('data-ytaf-adblock') === 'off';
    } catch (_) {
      return false;
    }
  }

  // Helper: sanitize player response object in-place
  function sanitizePlayerResponse(resp) {
    if (!resp || typeof resp !== 'object' || isAdblockDisabled()) return resp;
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
    } catch (_) {}
  }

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

  // 2. Prevent YouTube from creating unhooked about:blank iframes to bypass fetch/Request
  try {
    const origAppendChild = Node.prototype.appendChild;
    Node.prototype.appendChild = new Proxy(origAppendChild, {
      apply(target, thisArg, args) {
        const el = Reflect.apply(target, thisArg, args);
        try {
          if (!isAdblockDisabled() && el instanceof HTMLIFrameElement && el.src === 'about:blank' && el.contentWindow) {
            el.contentWindow.fetch = window.fetch;
            el.contentWindow.Request = window.Request;
          }
        } catch (_) {}
        return el;
      },
    });
  } catch (_) {}

  // 3. Hook TextEncoder.prototype.encode (for modern fetch bodies encoded into Uint8Array)
  try {
    const origEncode = window.TextEncoder.prototype.encode;
    window.TextEncoder.prototype.encode = new Proxy(origEncode, {
      apply(target, thisArg, args) {
        if (isAdblockDisabled() || location.href.includes('/shorts/') || location.href.includes('youtube.com/tv')) {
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

  // 4. Hook XMLHttpRequest.prototype.send
  try {
    const origXhrSend = window.XMLHttpRequest.prototype.send;
    window.XMLHttpRequest.prototype.send = new Proxy(origXhrSend, {
      apply(target, thisArg, args) {
        if (isAdblockDisabled()) return Reflect.apply(target, thisArg, args);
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

  // 5. Hook window.fetch (both Request params & Response JSON/text)
  try {
    const origFetch = window.fetch;
    window.fetch = new Proxy(origFetch, {
      async apply(target, thisArg, args) {
        if (isAdblockDisabled()) {
          return Reflect.apply(target, thisArg, args);
        }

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
              return isAdblockDisabled() ? data : sanitizePlayerResponse(data);
            };

            const origText = response.text.bind(response);
            response.text = async function () {
              const rawText = await origText();
              if (isAdblockDisabled()) return rawText;
              try {
                if (rawText.includes('"adPlacements"') || rawText.includes('"playerAds"') || rawText.includes('"adSlots"')) {
                  const parsed = JSON.parse(rawText);
                  sanitizePlayerResponse(parsed);
                  return JSON.stringify(parsed);
                }
              } catch (_) {}
              return rawText;
            };
          }
        } catch (_) {}
        return response;
      },
    });
  } catch (_) {}

  // 6. Hook window.JSON.parse to catch any deserialized ad structures
  try {
    const origParse = window.JSON.parse;
    window.JSON.parse = new Proxy(origParse, {
      apply(target, thisArg, args) {
        const res = Reflect.apply(target, thisArg, args);
        if (isAdblockDisabled()) return res;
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
})();
