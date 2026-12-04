/*
 * Filter engine: turns ABP / AdGuard / uBlock filter-list lines into
 *   - Chrome declarativeNetRequest rules
 *   - CSS element-hiding selectors
 * Only rules that target YouTube are kept. Used by background.js (daily update). Works in a service worker and in Node.
 */
(function (root) {
  'use strict';

  const YT_DOMAINS = new Set(['youtube.com', 'www.youtube.com', 'youtube-nocookie.com',
    'www.youtube-nocookie.com', 'youtubekids.com', 'www.youtubekids.com']);
  const YT_INITIATORS = ['youtube.com', 'youtube-nocookie.com', 'youtubekids.com'];
  const YT_HOST_RE = /(?:^|[|/.:@])(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtubekids\.com|ytimg\.com|youtubeintro\.online)(?![a-z0-9-])/i;
  const PREFILTER_RE = /youtube|ytimg|youtubeintro/i;

  // Rules deliberately NOT imported - safety guard to prevent breaking YouTube video playback
  const NETWORK_SKIP = [
    ['ctier=L', 'blocking ad video streams can leave the player stuck loading; ads are removed before they are requested'],
    ['s2.youtube.com', 'not sure it is safe to block'],
    ['youtube.com/gen_204', 'blocking gen_204 breaks YouTube watch history and resume playback'],
    ['gen_204', 'blocking gen_204 breaks YouTube watch history and playback'],
    ['player_204', 'blocking player_204 breaks video player initialization'],
    ['csi_204', 'blocking csi_204 breaks YouTube video page performance loading'],
    ['/get_video?', 'can break video playback streams'],
    ['/ptracking', 'can break video player initialization'],
    ['/api/stats/qoe', 'can break video player initialization'],
    ['/api/stats/playback', 'can break playback reporting and video stream'],
    ['/api/stats/watchtime', 'can break playback session tracking'],
    ['/youtubei/v1/player', 'can break core video player response and streaming data'],
    ['videoplayback', 'core video/audio stream URL'],
    ['googlevideo.com', 'core video media hosting domain'],
    ['doubleclick.net', 'canary: network-blocking doubleclick triggers YouTube anti-adblock detection strikes'],
    ['googleads', 'canary: ad network tripwire'],
    ['googlesyndication.com', 'canary: pagead2 tripwire'],
    ['googleadservices.com', 'canary: tripwire endpoint'],
    ['adservice.google', 'canary: tripwire endpoint'],
    ['googletagservices.com', 'canary: tripwire endpoint'],
    ['fcmatch.youtube.com', 'canary: funding choices tripwire'],
    ['/pagead/', 'canary: ad script tripwire'],
    ['/api/stats/ads', 'canary: telemetry tripwire'],
    ['ad_status.js', 'canary: anti-adblock detection file'],
  ];

  const TYPE_MAP = {
    script: 'script', image: 'image', stylesheet: 'stylesheet', css: 'stylesheet', object: 'object',
    xmlhttprequest: 'xmlhttprequest', xhr: 'xmlhttprequest', subdocument: 'sub_frame', frame: 'sub_frame',
    media: 'media', font: 'font', ping: 'ping', other: 'other', document: 'main_frame',
  };

  const EXT_PSEUDO = [':-abp-', ':contains(', ':has-text(', ':xpath(', ':upward(', ':matches-css',
    ':matches-attr(', ':matches-property(', ':matches-path(', ':matches-media(',
    ':nth-ancestor(', ':remove(', ':remove-attr(', ':remove-class(', ':style(',
    ':min-text-length(', ':watch-attr(', ':if(', ':if-not(', ':others(', '[-ext-', '+js('];

  const COSMETIC_PREFIX = 'html:not([data-ytaf-adblock="off"]) ';
  const COSMETIC_RE = /^([^#\s]*)(#@#|#\?#|##)(.+)$/;

  // Escape regex metacharacters safely for both Google RE2 (Chrome DNR) and JS RegExp
  const RE_META = new Set('()[]{}?*+|^$.\\');
  const escapeRe = (ch) => (RE_META.has(ch) ? '\\' + ch : ch);

  function abpToRegex(pattern, param) {
    let out = '';
    let i = 0;
    if (pattern.startsWith('||')) { out = '^https?://([^/?#]*\\.)?'; i = 2; }
    else if (pattern.startsWith('|')) { out = '^'; i = 1; }
    const tail = pattern.endsWith('|');
    let body = tail ? pattern.slice(i, -1) : pattern.slice(i);
    if (body.endsWith('^')) {
      body = body.slice(0, -1);
    }
    for (const ch of body) {
      if (ch === '*') out += '.*';
      else if (ch === '^') out += '([/?&:#]|$)';
      else out += escapeRe(ch);
    }
    if (!pattern.includes(param + '=')) {
      if (tail) return null;
      out += '([/?#].*)?[?&]' + [...param].map(escapeRe).join('') + '=';
    } else if (tail) {
      out += '$';
    }
    return out;
  }

  // ------------------------------------------------------------- network rules
  function parseNetwork(input) {
    let line = input;
    const allow = line.startsWith('@@');
    if (allow) line = line.slice(2);
    if (line.startsWith('/') && line.endsWith('/')) return { why: 'regex pattern' };
    if (line.includes('$$') || (line.split('$', 1)[0].includes('#') && /#[@?$%^]*#/.test(line))) {
      return { why: 'HTML/script filtering rule' };
    }

    let pattern = line;
    let options = '';
    const idx = line.lastIndexOf('$');
    if (idx !== -1) {
      const cand = line.slice(idx + 1);
      if (cand && cand.split(',').every((t) => /^~?[a-z0-9_-]+(=[^\\\s]*)?$/.test(t))) {
        pattern = line.slice(0, idx);
        options = cand;
      } else {
        return { why: 'unparsable options' };
      }
    }
    if (/[\s\\,]/.test(pattern)) return { why: 'unsupported pattern characters' };

    const types = [], exclTypes = [];
    let domainType = null, matchCase = false, domains = null, removeparam = null;
    for (const tok of options.split(',').filter(Boolean)) {
      const eq = tok.indexOf('=');
      const name = eq === -1 ? tok : tok.slice(0, eq);
      const val = eq === -1 ? '' : tok.slice(eq + 1);
      const neg = name.startsWith('~');
      const base = name.replace(/^~+/, '');
      if (base === 'important' || base === 'all') continue;
      if (base === 'third-party' || base === '3p') domainType = neg ? 'firstParty' : 'thirdParty';
      else if (base === 'first-party' || base === '1p') domainType = neg ? 'thirdParty' : 'firstParty';
      else if (TYPE_MAP[base]) (neg ? exclTypes : types).push(TYPE_MAP[base]);
      else if (base === 'match-case' && !neg) matchCase = true;
      else if (base === 'domain' && !neg) domains = val.split('|');
      else if (base === 'removeparam' && !neg && /^[A-Za-z0-9_]+$/.test(val)) removeparam = val;
      else return { why: 'unsupported option $' + (neg ? '~' : '') + base };
    }

    if (!pattern) return { why: 'empty pattern' };
    if (!YT_HOST_RE.test(pattern) && !(domains && domains.some((d) => YT_DOMAINS.has(d)))) {
      return { why: 'not YouTube-related' };
    }
    const lowerLine = line.toLowerCase();
    for (const [needle, why] of NETWORK_SKIP) {
      if (lowerLine.includes(needle.toLowerCase())) return { why: 'skipped: ' + why };
    }
    if (/[^\x00-\x7F]/.test(pattern)) return { why: 'non-ascii pattern' };

    let initiators = YT_INITIATORS.slice();
    let excludedInitiators = null;
    if (domains !== null) {
      const pos = domains.filter((d) => d && !d.startsWith('~'));
      const negs = domains.filter((d) => d.startsWith('~')).map((d) => d.slice(1)).filter(Boolean);
      const negSet = new Set(negs);
      if (pos.length) {
        initiators = pos.filter((d) => YT_DOMAINS.has(d) && !negSet.has(d));
        if (!initiators.length) return { why: 'targets other sites' };
      } else if (negs.length) {
        initiators = initiators.filter((d) => !negSet.has(d));
        if (!initiators.length) return { why: 'excluded on YouTube' };
      }
      const ytExcluded = negs.filter(
        (d) => !YT_INITIATORS.includes(d) && /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtubekids\.com)$/i.test(d)
      );
      if (ytExcluded.length) excludedInitiators = ytExcluded;
    }

    if (allow && removeparam) {
      return { why: 'unsupported removeparam exception' };
    }

    const cond = { urlFilter: pattern };
    if (matchCase) cond.isCaseSensitive = true;
    const posTypes = [...new Set(types)].sort();
    const negTypeSet = new Set(exclTypes);
    if (posTypes.length) {
      const finalTypes = posTypes.filter((t) => !negTypeSet.has(t));
      if (!finalTypes.length) return { why: 'conflicting resourceTypes' };
      cond.resourceTypes = finalTypes;
    } else if (exclTypes.length) {
      cond.excludedResourceTypes = [...negTypeSet].sort();
    }
    if (domainType) cond.domainType = domainType;

    if (removeparam) {
      const rx = abpToRegex(pattern, removeparam);
      if (!rx) return { why: 'unreachable removeparam pattern' };
      delete cond.urlFilter;
      delete cond.excludedResourceTypes;
      cond.regexFilter = rx;
      cond.resourceTypes = ['main_frame', 'sub_frame'];
      delete cond.initiatorDomains;
      cond.requestDomains = ['youtube.com', 'youtube-nocookie.com', 'youtubekids.com'];
      if (excludedInitiators) cond.excludedInitiatorDomains = excludedInitiators;
      return {
        rule: {
          priority: 1,
          action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [removeparam] } } } },
          condition: cond,
        },
      };
    }
    cond.initiatorDomains = initiators;
    if (excludedInitiators) cond.excludedInitiatorDomains = excludedInitiators;
    if (allow) return { rule: { priority: 2, action: { type: 'allow' }, condition: cond } };
    return { rule: { priority: 1, action: { type: 'block' }, condition: cond } };
  }

  // Lines written by hand in extra rules: patterns without a YouTube host
  // (e.g. ||doubleclick.net^) are still accepted and scoped to YouTube initiators.
  function parseExtraLine(line) {
    const r = parseNetwork(line);
    if (r.rule) return r;
    if (r.why === 'not YouTube-related' && !line.startsWith('@@')) {
      return {
        rule: {
          priority: 1, action: { type: 'block' },
          condition: { urlFilter: line.split('$')[0], initiatorDomains: YT_INITIATORS.slice() },
        },
      };
    }
    return r;
  }

  // ------------------------------------------------------------- cosmetic rules
  function splitTopLevelCommas(sel) {
    const parts = [];
    const stack = [];
    let cur = '', quote = null, escaped = false;
    for (const ch of sel) {
      if (escaped) { cur += ch; escaped = false; continue; }
      if (ch === '\\') { cur += ch; escaped = true; continue; }
      if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(' || ch === '[') stack.push(ch);
      else if (ch === ')' || ch === ']') {
        if (stack.length) stack.pop();
      } else if (ch === ',' && stack.length === 0) {
        const trimmed = cur.trim();
        if (trimmed) parts.push(trimmed);
        cur = '';
        continue;
      }
      cur += ch;
    }
    const tail = cur.trim();
    if (tail) parts.push(tail);
    return parts;
  }

  function balanced(sel) {
    const stack = [];
    let quote = null, escaped = false;
    for (const ch of sel) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') stack.push(')');
      else if (ch === '[') stack.push(']');
      else if (ch === ')' || ch === ']') {
        if (!stack.length || stack.pop() !== ch) return false;
      }
    }
    return !escaped && quote === null && stack.length === 0;
  }

  function parseCosmetic(line) {
    const m = COSMETIC_RE.exec(line);
    if (!m) return null;
    const [, doms, kind, sel] = m;
    const trimmedSel = sel.trim();
    if (!trimmedSel) return null;

    if (!doms) {
      // Allow generic rules if they explicitly target YouTube-specific custom element or class prefixes
      const isYtSpecific = /^(ytd-|ytp-|\.ytd-|\.ytp-)/i.test(trimmedSel);
      if (!isYtSpecific) return null;
      return [kind, trimmedSel];
    }

    const parts = doms.split(',').filter(Boolean);
    const negSet = new Set(parts.filter((d) => d.startsWith('~')).map((d) => d.slice(1)));
    const pos = parts.filter((d) => !d.startsWith('~'));
    if (!pos.some((d) => YT_DOMAINS.has(d) && !negSet.has(d))) return null;
    return [kind, trimmedSel];
  }

  const UNSAFE_COSMETIC = new Set([
    'iron-overlay-backdrop', 'tp-yt-iron-overlay-backdrop',
    'html', 'body', '*', 'ytd-app', '#content', '#movie_player', '.html5-video-player', 'video',
    '#player', '#player-container', '#player-container-outer', '#player-container-inner',
    'ytd-player', 'ytd-watch-flexy', 'ytd-watch-grid', 'ytd-page-manager',
    '#columns', '#primary', '#secondary', '#masthead', 'ytd-masthead',
    'ytd-browse', 'ytd-search', '#primary-inner', '#header',
  ]);

  const selectorIsSafe = (sel) => {
    const s = typeof sel === 'string' ? sel.trim() : '';
    if (!s) return false;
    if (EXT_PSEUDO.some((p) => s.includes(p))) return false;
    if (!balanced(s)) return false;
    if (/[{};\r\n]/.test(s) || s.startsWith('@')) return false;
    if (s.includes('/*') || s.includes('*/')) return false;
    if (/^[>+~]|[>+~]$/.test(s)) return false;
    return !UNSAFE_COSMETIC.has(s.toLowerCase());
  };

  // ------------------------------------------------------------- accumulator
  function newAccumulator() {
    return { network: new Map(), cosmetic: new Set(), cosmeticEx: new Set(), scriptlets: 0, skipped: {} };
  }

  function stable(o) {
    if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
    if (o && typeof o === 'object') {
      return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
    }
    return JSON.stringify(o);
  }

  function feedLine(acc, raw) {
    const line = raw.trim();
    if (!line) return;
    const c0 = line[0];
    if (c0 === '!' || c0 === '[') return;
    if (c0 === '#' && !line.startsWith('##') && !line.startsWith('#@#')) return;
    if (!PREFILTER_RE.test(line)) return; // fast path: ignore every non-YouTube line

    if (
      line.includes('#%#') || line.includes('#@%#') || line.includes('#$#') ||
      line.includes('#@$#') || line.includes('#@?#') || line.includes('##^') || line.includes('#@^')
    ) {
      const head = line.split('#', 1)[0];
      if (head.split(',').some((d) => YT_DOMAINS.has(d))) acc.scriptlets++;
      return;
    }

    if (COSMETIC_RE.test(line)) {
      const parsed = parseCosmetic(line);
      if (parsed) {
        const [kind, sel] = parsed;
        if (kind === '#@#') acc.cosmeticEx.add(sel);
        else if (!selectorIsSafe(sel)) acc.skipped['extended cosmetic selector'] = (acc.skipped['extended cosmetic selector'] || 0) + 1;
        else acc.cosmetic.add(sel);
      }
      return;
    }
    if (line.split('$', 1)[0].includes('#') && /#[@?$%^]*#/.test(line)) return;

    const r = parseNetwork(line);
    if (r.rule) acc.network.set(stable(r.rule), r.rule);
    else if (r.why !== 'not YouTube-related') acc.skipped[r.why] = (acc.skipped[r.why] || 0) + 1;
  }

  const serialize = (acc) => ({
    network: [...acc.network.values()],
    cosmetic: [...acc.cosmetic],
    cosmeticEx: [...acc.cosmeticEx],
    scriptlets: acc.scriptlets,
    skipped: acc.skipped,
  });

  function buildCss(selectors, exceptions) {
    const ex = new Set();
    for (const e of exceptions) {
      if (!e) continue;
      ex.add(e);
      for (const part of splitTopLevelCommas(e)) ex.add(part);
    }
    const seen = new Set();
    const out = [];
    for (const sel of selectors) {
      if (!sel || ex.has(sel)) continue;
      for (const part of splitTopLevelCommas(sel)) {
        if (!part || ex.has(part) || seen.has(part) || !selectorIsSafe(part)) continue;
        seen.add(part);
        out.push(COSMETIC_PREFIX + part + '{display:none!important}');
      }
    }
    return out.join('\n');
  }

  // Strict structural check before a rule from the network is handed to Chrome.
  const RULE_KEYS = ['id', 'priority', 'action', 'condition'];
  const COND_KEYS = ['urlFilter', 'regexFilter', 'isCaseSensitive', 'resourceTypes', 'excludedResourceTypes',
    'domainType', 'initiatorDomains', 'excludedInitiatorDomains', 'requestDomains'];
  const DANGEROUS_PATTERNS = [
    'gen_204', 'player_204', 'csi_204', 'ptracking', 'qoe', 'videoplayback',
    'googlevideo.com', 'youtubei/v1/player', 'api/stats/playback', 'api/stats/watchtime'
  ];

  function sanitizeRule(r) {
    try {
      if (!r || typeof r !== 'object' || Object.keys(r).some((k) => !RULE_KEYS.includes(k))) return false;
      if (![1, 2].includes(r.priority)) return false;
      const a = r.action;
      if (!a || !['block', 'allow', 'redirect'].includes(a.type)) return false;
      if (a.type === 'redirect') {
        const rp = a.redirect && a.redirect.transform && a.redirect.transform.queryTransform;
        if (Object.keys(a).length !== 2 || Object.keys(a.redirect).length !== 1
          || Object.keys(a.redirect.transform).length !== 1 || !rp || Object.keys(rp).length !== 1
          || !Array.isArray(rp.removeParams) || !rp.removeParams.length
          || !rp.removeParams.every((p) => /^[A-Za-z0-9_]{1,40}$/.test(p))) return false;
      } else if (Object.keys(a).length !== 1) return false;
      const c = r.condition;
      if (!c || Object.keys(c).some((k) => !COND_KEYS.includes(k))) return false;
      if (c.resourceTypes && c.excludedResourceTypes) return false;
      if (!!c.urlFilter === !!c.regexFilter) return false;
      const key = c.urlFilter || c.regexFilter;
      if (typeof key !== 'string' || key.length > 600 || /[^\x20-\x7E]/.test(key)) return false;
      if (DANGEROUS_PATTERNS.some((pat) => key.toLowerCase().includes(pat))) return false;
      return true;
    } catch (_) { return false; }
  }

  const api = {
    YT_DOMAINS, YT_INITIATORS, COSMETIC_PREFIX,
    parseNetwork, parseExtraLine, parseCosmetic, abpToRegex, splitTopLevelCommas, selectorIsSafe,
    newAccumulator, feedLine, serialize, buildCss, sanitizeRule, stable,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.YTAFFilters = api;
})(typeof self !== 'undefined' ? self : globalThis);
