/*
 * Filter engine: turns ABP / AdGuard / uBlock filter-list lines into
 *   - Chrome declarativeNetRequest rules
 *   - CSS element-hiding selectors
 * Only rules that target YouTube are kept. Used by background.js (daily update) and by
 * tools/build_baseline.js (offline baseline). Works in a service worker and in Node.
 */
(function (root) {
  'use strict';

  const YT_DOMAINS = new Set(['youtube.com', 'www.youtube.com', 'youtube-nocookie.com',
    'www.youtube-nocookie.com', 'youtubekids.com', 'www.youtubekids.com']);
  const YT_INITIATORS = ['youtube.com', 'youtube-nocookie.com', 'youtubekids.com'];
  const YT_HOST_RE = /(?:^|[|/.:@])(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtubekids\.com|ytimg\.com|youtubeintro\.online)(?![a-z0-9-])/i;
  const AD_NETWORK_RE = /(?:^|[|/.:@])(?:[a-z0-9-]+\.)*(?:doubleclick\.net|googleads|googlesyndication\.com|googleadservices\.com|adservice\.google\.)(?![a-z0-9-])/i;
  const PREFILTER_RE = /youtube|ytimg|doubleclick|googleads|googlesyndication|googleadservices|adservice\.google/i;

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
  ];

  const TYPE_MAP = {
    script: 'script', image: 'image', stylesheet: 'stylesheet', css: 'stylesheet', object: 'object',
    xmlhttprequest: 'xmlhttprequest', xhr: 'xmlhttprequest', subdocument: 'sub_frame', frame: 'sub_frame',
    media: 'media', font: 'font', ping: 'ping', other: 'other', document: 'main_frame',
  };

  const EXT_PSEUDO = [':-abp-', ':contains(', ':has-text(', ':xpath(', ':upward(', ':matches-css',
    ':nth-ancestor(', ':remove(', ':style(', ':min-text-length(', ':watch-attr(', ':if(', ':if-not(', '+js('];

  const COSMETIC_PREFIX = 'html:not([data-ytaf-adblock="off"]) ';
  const COSMETIC_RE = /^([^#\s]*)(#@#|#\?#|##)(.+)$/;

  // Python's re.escape() character set (kept identical so both implementations agree)
  const escapeRe = (ch) => ('()[]{}?*+-|^$\\.&~# \t\n\r\v\f'.includes(ch) ? '\\' + ch : ch);

  function abpToRegex(pattern, param) {
    let out = '';
    let i = 0;
    if (pattern.startsWith('||')) { out = '^https?://([^/?#]*\\.)?'; i = 2; }
    else if (pattern.startsWith('|')) { out = '^'; i = 1; }
    const tail = pattern.endsWith('|');
    const body = tail ? pattern.slice(i, -1) : pattern.slice(i);
    for (const ch of body) {
      if (ch === '*') out += '.*';
      else if (ch === '^') out += '([/?&:#]|$)';
      else out += escapeRe(ch);
    }
    if (tail) out += '$';
    if (!pattern.includes(param + '=')) out += '.*[?&]' + [...param].map(escapeRe).join('') + '=';
    return out;
  }

  // ------------------------------------------------------------- network rules
  function parseNetwork(input) {
    let line = input;
    const allow = line.startsWith('@@');
    if (allow) line = line.slice(2);
    if (line.startsWith('/') && line.endsWith('/')) return { why: 'regex pattern' };
    if (line.includes('$$') || (line.split('$', 1)[0].includes('#') && /#[@?$%]*#/.test(line))) {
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
      else if (base === 'match-case') matchCase = true;
      else if (base === 'domain') domains = val.split('|');
      else if (base === 'removeparam' && /^[A-Za-z0-9_]+$/.test(val)) removeparam = val;
      else return { why: 'unsupported option $' + base };
    }

    if (!pattern) return { why: 'empty pattern' };
    if (!YT_HOST_RE.test(pattern) && !AD_NETWORK_RE.test(pattern) && !(domains && domains.some((d) => YT_DOMAINS.has(d)))) {
      return { why: 'not YouTube-related' };
    }
    for (const [needle, why] of NETWORK_SKIP) if (line.includes(needle)) return { why: 'skipped: ' + why };
    if (/[^\x00-\x7F]/.test(pattern)) return { why: 'non-ascii pattern' };

    let initiators = YT_INITIATORS.slice();
    if (domains !== null) {
      const pos = domains.filter((d) => !d.startsWith('~'));
      if (pos.length) {
        initiators = pos.filter((d) => YT_DOMAINS.has(d));
        if (!initiators.length) return { why: 'targets other sites' };
      }
    }

    const cond = { urlFilter: pattern };
    if (matchCase) cond.isCaseSensitive = true;
    if (types.length) cond.resourceTypes = [...new Set(types)].sort();
    if (exclTypes.length) cond.excludedResourceTypes = [...new Set(exclTypes)].sort();
    if (domainType) cond.domainType = domainType;

    if (removeparam) {
      delete cond.urlFilter;
      cond.regexFilter = abpToRegex(pattern, removeparam);
      cond.resourceTypes = ['main_frame', 'sub_frame'];
      cond.initiatorDomains = initiators;
      return {
        rule: {
          priority: 1,
          action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [removeparam] } } } },
          condition: cond,
        },
      };
    }
    cond.initiatorDomains = initiators;
    if (allow) return { rule: { priority: 2, action: { type: 'allow' }, condition: cond } };
    return { rule: { priority: 1, action: { type: 'block' }, condition: cond } };
  }

  // Lines written by hand in tools/extra_*.txt: patterns without a YouTube host
  // (e.g. ||doubleclick.net^) are still accepted and scoped to YouTube initiators.
  function parseExtraLine(line) {
    const r = parseNetwork(line);
    if (r.rule) return r;
    if (r.why === 'not YouTube-related') {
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
    let depth = 0, cur = '', quote = null;
    for (const ch of sel) {
      if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  const count = (s, ch) => s.split(ch).length - 1;
  const balanced = (sel) => count(sel, '(') === count(sel, ')') && count(sel, '[') === count(sel, ']')
    && count(sel, '"') % 2 === 0 && count(sel, "'") % 2 === 0;

  function parseCosmetic(line) {
    const m = COSMETIC_RE.exec(line);
    if (!m) return null;
    const [, doms, kind, sel] = m;
    if (!doms) return null;
    const pos = doms.split(',').filter((d) => d && !d.startsWith('~'));
    if (!pos.some((d) => YT_DOMAINS.has(d))) return null;
    return [kind, sel.trim()];
  }

  const UNSAFE_COSMETIC = new Set(['iron-overlay-backdrop', 'tp-yt-iron-overlay-backdrop']);

  const selectorIsSafe = (sel) => !EXT_PSEUDO.some((p) => sel.includes(p)) && balanced(sel)
    && !/[{};]/.test(sel) && !sel.startsWith('@') && !sel.includes('\n')
    && !UNSAFE_COSMETIC.has(sel.trim());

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
    if (line.includes('#%#') || line.includes('#@%#') || line.includes('#$#') || line.includes('#@$#')) {
      const head = line.split('#', 1)[0];
      if (head.split(',').some((d) => YT_DOMAINS.has(d))) acc.scriptlets++;
      return;
    }
    if (line.split('$', 1)[0].includes('#') && /#[@?$%]*#/.test(line)) return;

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
    const ex = new Set(exceptions);
    const seen = new Set();
    const out = [];
    for (const sel of selectors) {
      if (ex.has(sel)) continue;
      for (const part of splitTopLevelCommas(sel)) {
        if (ex.has(part) || seen.has(part)) continue;
        seen.add(part);
        out.push(COSMETIC_PREFIX + part + '{display:none!important}');
      }
    }
    return out.join('\n');
  }

  // Strict structural check before a rule from the network is handed to Chrome.
  const RULE_KEYS = ['id', 'priority', 'action', 'condition'];
  const COND_KEYS = ['urlFilter', 'regexFilter', 'isCaseSensitive', 'resourceTypes', 'excludedResourceTypes',
    'domainType', 'initiatorDomains'];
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
