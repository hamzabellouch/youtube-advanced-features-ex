(() => {
  'use strict';
  if (window.__ytafInjected) return;
  window.__ytafInjected = true;
  window.__ytafReady = true;
  window.__ytafContentInjected = true;
  try {
    document.documentElement?.setAttribute('data-ytaf-injected', 'true');
  } catch (_) {}

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  const MIN_SPEED = 0.25;
  const MAX_SPEED = 5.0;
  const STEP_SPEED = 0.05;
  const PRESETS = [1.0, 1.25, 1.5, 2.0, 3.0, 4.0, 5.0];
  const AD_STORAGE_KEY = 'ytaf_skipAds';
  const AMBIENT_PRO_KEY = 'ytaf_ambientPro';

  let storageLoaded = false;
  let cinemaModeActive = false;
  let cinemaBackdrop = null;
  let boundVideo = null;
  const boundVideos = new WeakSet();
  let lastVideoSrc = '';
  let lastSourceChangeAt = 0;
  let ambientProEnabled = false;
  let ambientCanvas = null;
  let ambientCtx = null;
  let ambientRaf = null;
  let ambientCanvasVideo = null;
  let ambientCanvasSrc = '';
  let lastAmbientDraw = 0;

  function safeStorageSet(obj) {
    try {
      const p = chrome.storage?.local?.set?.(obj);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  const isVisibleEl = (node) => Boolean(node && node.isConnected && !node.closest('[hidden]'));

  const getPlayer = () => {
    if (location.pathname.startsWith('/shorts')) {
      const reels = Array.from(document.querySelectorAll('ytd-reel-video-renderer'));
      let activeReel = reels.find((r) => r.hasAttribute('is-active') && isVisibleEl(r));
      if (!activeReel) {
        const playing = Array.from(
          document.querySelectorAll('ytd-shorts video, ytd-reel-video-renderer video')
        ).find((v) => isVisibleEl(v) && !v.paused && !v.ended);
        activeReel = playing ? playing.closest('ytd-reel-video-renderer') : reels.find(isVisibleEl);
      }
      if (activeReel) {
        const p =
          activeReel.querySelector('#player-container') ||
          activeReel.querySelector('.player-container') ||
          activeReel.querySelector('#shorts-player') ||
          activeReel.querySelector('.html5-video-player');
        if (p && isVisibleEl(p)) return p;
      }
    }
    const moviePlayer = document.getElementById('movie_player');
    if (isVisibleEl(moviePlayer)) return moviePlayer;
    const players = Array.from(document.querySelectorAll('.html5-video-player'));
    return players.find((p) => isVisibleEl(p) && p.id !== 'inline-preview-player') || players.find(isVisibleEl) || null;
  };

  const getVideo = () => {
    if (location.pathname.startsWith('/shorts')) {
      const activeReel = Array.from(document.querySelectorAll('ytd-reel-video-renderer'))
        .find((r) => r.hasAttribute('is-active') && isVisibleEl(r));
      if (activeReel) {
        const v = activeReel.querySelector('video');
        if (v && isVisibleEl(v)) return v;
      }
      const shortsVideos = Array.from(
        document.querySelectorAll('ytd-shorts video, ytd-reel-video-renderer video')
      ).filter(isVisibleEl);
      const playing = shortsVideos.find((v) => !v.paused && !v.ended);
      if (playing) return playing;
      if (shortsVideos.length > 0) return shortsVideos[0];
    }
    const moviePlayer = document.getElementById('movie_player');
    if (isVisibleEl(moviePlayer)) {
      const mv = moviePlayer.querySelector('video.html5-main-video') || moviePlayer.querySelector('video');
      if (mv) return mv;
    }
    const mainVideos = Array.from(document.querySelectorAll('video.html5-main-video')).filter(isVisibleEl);
    const nonPreview = mainVideos.find((v) => !v.closest('#inline-preview-player'));
    if (nonPreview) return nonPreview;
    if (mainVideos.length > 0) return mainVideos[0];
    return Array.from(document.querySelectorAll('video')).find(isVisibleEl) || null;
  };

  const clamp = (v) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, v));
  const round2 = (v) => Math.round(v * 100) / 100;
  const fmtMenu = (v) => {
    const r = round2(v);
    return Math.abs(r - 1) < 0.001 ? 'Normal' : `${r}x`;
  };
  const pad = (n) => String(n).padStart(2, '0');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgIcon(pathData, viewBox = '0 0 24 24') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(path);
    return svg;
  }

  const CINEMA_PATH =
    'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 11.1l-.85.6V16h-4v-2.3l-.85-.6A4.997 4.997 0 0 1 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.1z';

  const VIDEO_FRAME_SAVE_PATH =
    'M800-560v-160H640v-80h160q33 0 56.5 23.5T880-720v160h-80Zm-720 0v-160q0-33 23.5-56.5T160-800h160v80H160v160H80Zm80 400q-33 0-56.5-23.5T80-240v-160h80v160h160v80H160Zm220-140v-360l280 180-280 180ZM600-1v-80h320v80H600Zm160-119L600-280l56-56 64 62v-166h80v166l64-62 56 56-160 160Z';

  const AMBIENT_PRO_PATH =
    'M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 10H3V8h18v8zM7 2h2v2H7V2zm4 0h2v2h-2V2zm4 0h2v2h-2V2zM7 20h2v2H7v-2zm4 0h2v2h-2v-2zm4 0h2v2h-2v-2z';

  const PIP_PATH =
    'M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z';

  // ------------------------------------------------------------------
  // Toast
  // ------------------------------------------------------------------
  let toastTimer;
  function toast(message) {
    const player = getPlayer();
    if (!player) return;
    let t = player.querySelector('.ytaf-toast');
    if (!t) {
      t = el('div', 'ytaf-toast');
      player.appendChild(t);
    }
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ------------------------------------------------------------------
  // YouTube Native Player Tooltip integration
  // ------------------------------------------------------------------
  let activeTooltipBtn = null;
  let cachedNativeTooltipTop = null;
  let cachedTooltipPlayerHeight = null;

  function invalidateTooltipCache() {
    cachedNativeTooltipTop = null;
    cachedTooltipPlayerHeight = null;
  }

  window.addEventListener('resize', invalidateTooltipCache);
  document.addEventListener('fullscreenchange', invalidateTooltipCache);

  function observeTooltip(tooltip) {
    if (!tooltip || tooltip.__ytafObserved) return;
    tooltip.__ytafObserved = true;
    const mo = new MutationObserver(() => {
      if (activeTooltipBtn) {
        if (tooltip.style.display !== 'none') {
          tooltip.style.display = 'none';
          tooltip.setAttribute('aria-hidden', 'true');
        }
        return;
      }
      if (!tooltip.classList.contains('ytp-preview') && tooltip.style.top && tooltip.style.display !== 'none') {
        cachedNativeTooltipTop = tooltip.style.top;
        const owner = tooltip.closest('.html5-video-player') || getPlayer();
        cachedTooltipPlayerHeight = owner ? Math.round(owner.getBoundingClientRect().height) : null;
      }
    });
    mo.observe(tooltip, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  function getPlayerTooltip(player) {
    const nativeTip = player.querySelector('.ytp-tooltip:not(.ytaf-tooltip)');
    if (nativeTip) {
      observeTooltip(nativeTip);
      if (nativeTip.style.display !== 'none') {
        nativeTip.style.display = 'none';
        nativeTip.setAttribute('aria-hidden', 'true');
      }
    }

    let tip = player.querySelector('.ytaf-tooltip');
    if (!tip) {
      tip = el('div', 'ytp-tooltip ytp-bottom ytaf-tooltip');
      const wrap = el('div', 'ytp-tooltip-text-wrapper');
      const bottomText = el('div', 'ytp-tooltip-bottom-text');
      const txt = el('span', 'ytp-tooltip-text');
      bottomText.appendChild(txt);
      wrap.appendChild(bottomText);
      tip.appendChild(wrap);
      player.appendChild(tip);
    }
    return tip;
  }

  function showButtonTooltip(btn, getText) {
    const player = getPlayer();
    if (!player) return;
    activeTooltipBtn = btn;
    const tooltip = getPlayerTooltip(player);
    if (!tooltip) return;

    const data = typeof getText === 'function' ? getText() : getText;
    const textStr = typeof data === 'string' ? data : (data && data.text) || '';
    const shortcutStr = (data && data.shortcut) || '';

    let wrap = tooltip.querySelector('.ytp-tooltip-text-wrapper');
    if (!wrap) {
      wrap = el('div', 'ytp-tooltip-text-wrapper');
      tooltip.appendChild(wrap);
    }

    let bottomText = wrap.querySelector('.ytp-tooltip-bottom-text');
    if (!bottomText) {
      bottomText = el('div', 'ytp-tooltip-bottom-text');
      wrap.appendChild(bottomText);
    }

    let textSpan = bottomText.querySelector('.ytp-tooltip-text');
    if (!textSpan) {
      textSpan = el('span', 'ytp-tooltip-text');
      bottomText.appendChild(textSpan);
    }
    textSpan.textContent = textStr;

    // Handle shortcut badge strictly for YTAF (Frame button)
    let ytafBadge = tooltip.querySelector('.ytaf-shortcut-badge');
    if (shortcutStr) {
      if (!ytafBadge) {
        ytafBadge = el('span', 'ytaf-shortcut-badge');
      }
      ytafBadge.textContent = shortcutStr;
      ytafBadge.style.display = 'inline-flex';
      textSpan.style.display = 'inline-flex';
      textSpan.style.alignItems = 'center';
      textSpan.style.whiteSpace = 'nowrap';
      textSpan.appendChild(ytafBadge);
    } else {
      if (ytafBadge) ytafBadge.remove();
      textSpan.style.display = '';
      textSpan.style.alignItems = '';
      textSpan.style.whiteSpace = '';
    }

    // Show hidden temporarily to calculate offset dimensions
    tooltip.style.display = 'block';
    tooltip.style.visibility = 'hidden';

    const playerRect = player.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();

    const tipWidth = tooltip.offsetWidth || 70;
    const tipHeight = tooltip.offsetHeight || 26;

    // Center horizontally over the button
    const btnCenterX = (btnRect.left + btnRect.right) / 2;
    let left = btnCenterX - playerRect.left - tipWidth / 2;
    const minLeft = 12;
    const maxLeft = Math.max(minLeft, playerRect.width - tipWidth - 12);
    left = Math.max(minLeft, Math.min(left, maxLeft));

    // Vertical position matching native YouTube player tooltips
    let top;
    const curPlayerHeight = Math.round(playerRect.height);
    if (
      cachedNativeTooltipTop &&
      cachedTooltipPlayerHeight !== null &&
      Math.abs(curPlayerHeight - cachedTooltipPlayerHeight) < 2
    ) {
      top = cachedNativeTooltipTop;
    } else {
      const chrome = player.querySelector('.ytp-chrome-bottom');
      if (chrome) {
        const chromeRect = chrome.getBoundingClientRect();
        top = `${Math.round(chromeRect.top - playerRect.top - tipHeight - 14)}px`;
      } else {
        top = `${Math.round(btnRect.top - playerRect.top - tipHeight - 38)}px`;
      }
    }

    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.right = 'auto';
    tooltip.style.top = top;
    tooltip.style.visibility = '';
    tooltip.style.opacity = '1';
    tooltip.setAttribute('aria-hidden', 'false');
  }

  function hideButtonTooltip(btn) {
    if (btn && activeTooltipBtn !== btn) return;
    activeTooltipBtn = null;
    const player = getPlayer();
    if (!player) return;
    const tooltip = player.querySelector('.ytaf-tooltip');
    if (!tooltip) return;
    tooltip.style.display = 'none';
    tooltip.style.opacity = '';
    tooltip.setAttribute('aria-hidden', 'true');
  }

  function bindTooltip(btn, getText) {
    btn.addEventListener('mouseenter', (e) => {
      isShiftDown = Boolean(e.shiftKey);
      showButtonTooltip(btn, getText);
    });
    btn.addEventListener('mouseleave', () => hideButtonTooltip(btn));
    btn.addEventListener('focus', () => showButtonTooltip(btn, getText));
    btn.addEventListener('blur', () => hideButtonTooltip(btn));
  }

  // ------------------------------------------------------------------
  // Feature 1: save the current frame
  // ------------------------------------------------------------------
  function getQualityLabel(w, h) {
    if (w >= 3840 || h >= 2160) return '4K Ultra HD';
    if (w >= 2560 || h >= 1440) return '1440p 2K';
    if (w >= 1920 || h >= 1080) return '1080p Full HD';
    if (w >= 1280 || h >= 720) return '720p HD';
    return `${w}×${h}`;
  }

  function buildFileName(video) {
    const titleEl = document.querySelector('ytd-watch-metadata #title h1 yt-formatted-string, ytd-watch-metadata #title, #title h1 yt-formatted-string, h2.ytd-reel-player-header-renderer');
    const rawTitle = (titleEl && titleEl.textContent && titleEl.textContent.trim()) || document.title || 'youtube';
    const title =
      rawTitle
        .replace(/^\(\d+\)\s*/, '')
        .replace(/ - YouTube$/, '')
        .replace(/[\x00-\x1f\\/:*?"<>|]+/g, '')
        .trim()
        .slice(0, 80) || 'youtube';
    const t = Math.floor(video.currentTime || 0);
    const stamp = `${pad(Math.floor(t / 3600))}-${pad(Math.floor((t % 3600) / 60))}-${pad(t % 60)}`;
    const w = video.videoWidth || 0;
    const h = video.videoHeight || 0;
    const res = w && h ? ` [${w}x${h}]` : '';
    return `${title} [${stamp}]${res}.png`;
  }

  function saveBlobAsFile(canvas, video) {
    canvas.toBlob((blob) => {
      if (!blob) {
        toast('Could not capture frame');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildFileName(video);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      try { canvas.width = 0; canvas.height = 0; } catch (_) {}
    }, 'image/png');
  }

  function captureFrame(copyToClipboard) {
    const video = getVideo();
    if (!video || !video.videoWidth || video.readyState < 2) {
      toast('Video frame buffering, try again in a moment');
      return;
    }

    try {
      const w = video.videoWidth;
      const h = video.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', {
        alpha: false,
        willReadFrequently: false,
      });
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(video, 0, 0, w, h);

      const qLabel = getQualityLabel(w, h);

      if (copyToClipboard) {
        if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
          saveBlobAsFile(canvas, video);
          toast(`Saved: ${w}×${h} (${qLabel})`);
          return;
        }
        try { window.focus(); } catch (_) {}
        const itemPromise = new Promise((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Canvas toBlob failed'));
          }, 'image/png');
        });
        navigator.clipboard.write([new ClipboardItem({ 'image/png': itemPromise })])
          .then(() => {
            toast(`Copied to clipboard: ${w}×${h} (${qLabel})`);
            try { canvas.width = 0; canvas.height = 0; } catch (_) {}
          })
          .catch((err) => {
            console.warn('[YTAF] clipboard failed, falling back to download', err);
            saveBlobAsFile(canvas, video);
            toast(`Saved to downloads: ${w}×${h} (${qLabel})`);
          });
        return;
      }

      saveBlobAsFile(canvas, video);
      toast(`Frame saved: ${w}×${h} (${qLabel})`);
    } catch (err) {
      console.warn('[YTAF] capture failed', err);
      if (err && (err.name === 'SecurityError' || String(err).includes('Tainted'))) {
        toast('Protected video (DRM/CORS): Frame capture blocked');
      } else {
        toast('Could not capture frame');
      }
    }
  }

  const shotBtn = el('button', 'ytp-button ytaf-btn ytaf-shot-btn');
  shotBtn.type = 'button';
  shotBtn.setAttribute('aria-label', 'Save frame (shortcut S, Shift+click: copy to clipboard)');
  shotBtn.appendChild(svgIcon(VIDEO_FRAME_SAVE_PATH, '0 -960 960 960'));

  const cinemaBtn = el('button', 'ytp-button ytaf-btn ytaf-cinema-btn');
  cinemaBtn.type = 'button';
  cinemaBtn.setAttribute('aria-label', 'Lights off');
  cinemaBtn.appendChild(svgIcon(CINEMA_PATH));

  function getCinemaTooltipText() {
    return {
      text: cinemaModeActive ? 'Turn lights on' : 'Lights off',
      shortcut: 'Shift+L',
    };
  }
  bindTooltip(cinemaBtn, getCinemaTooltipText);

  let cinemaResizeObserver = null;
  let cinemaAnimFrame = null;

  function onCinemaPageClick(e) {
    if (!cinemaModeActive) return;
    const player = document.getElementById('movie_player') || getVideo();
    if (player && (player === e.target || player.contains(e.target))) {
      return;
    }
    if (cinemaBtn && (cinemaBtn === e.target || cinemaBtn.contains(e.target))) {
      return;
    }
    toggleCinemaMode(false);
  }

  function ensureCinemaBackdrop() {
    if (!cinemaBackdrop || !cinemaBackdrop.isConnected) {
      cinemaBackdrop = document.querySelector('.ytaf-cinema-backdrop');
      if (!cinemaBackdrop) {
        cinemaBackdrop = el('div', 'ytaf-cinema-backdrop');
        cinemaBackdrop.setAttribute('aria-hidden', 'true');
        document.body.appendChild(cinemaBackdrop);
      }
    }
  }

  function getPlayerBorderRadius(player) {
    let radius = 0;
    const candidates = [
      player,
      player.closest && player.closest('ytd-player'),
      player.closest && player.closest('#ytd-player'),
      player.closest && player.closest('#player-container-inner'),
    ];
    for (const node of candidates) {
      if (!node) continue;
      try {
        const val = parseFloat(getComputedStyle(node).borderTopLeftRadius);
        if (Number.isFinite(val) && val > radius) radius = val;
      } catch (_) {}
    }
    return radius;
  }

  function updateCinemaCutout() {
    if (!cinemaModeActive || !cinemaBackdrop) return;
    const player = document.getElementById('movie_player') || getVideo();
    if (!player) return;
    const r = player.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= window.innerHeight) {
      cinemaBackdrop.style.clipPath = 'none';
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x1 = r.left;
    const y1 = r.top;
    const x2 = r.right;
    const y2 = r.bottom;
    const rad = Math.max(0, Math.min(getPlayerBorderRadius(player), r.width / 2, r.height / 2));

    if (rad <= 0.5) {
      const cx1 = Math.max(0, Math.floor(x1));
      const cy1 = Math.max(0, Math.floor(y1));
      const cx2 = Math.min(vw, Math.ceil(x2));
      const cy2 = Math.min(vh, Math.ceil(y2));
      if (cx2 <= cx1 || cy2 <= cy1) {
        cinemaBackdrop.style.clipPath = 'none';
        return;
      }
      cinemaBackdrop.style.clipPath = `polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%, 0px 0px, ${cx1}px ${cy1}px, ${cx2}px ${cy1}px, ${cx2}px ${cy2}px, ${cx1}px ${cy2}px, ${cx1}px ${cy1}px, 0px 0px)`;
      return;
    }

    const d = `M 0 0 H ${vw} V ${vh} H 0 Z M ${x1 + rad} ${y1} H ${x2 - rad} A ${rad} ${rad} 0 0 1 ${x2} ${y1 + rad} V ${y2 - rad} A ${rad} ${rad} 0 0 1 ${x2 - rad} ${y2} H ${x1 + rad} A ${rad} ${rad} 0 0 1 ${x1} ${y2 - rad} V ${y1 + rad} A ${rad} ${rad} 0 0 1 ${x1 + rad} ${y1} Z`;
    cinemaBackdrop.style.clipPath = `path(evenodd, "${d}")`;
  }

  function trackCinemaTransition(durationMs = 400) {
    if (cinemaAnimFrame) cancelAnimationFrame(cinemaAnimFrame);
    const start = performance.now();
    const tick = (now) => {
      if (!cinemaModeActive) return;
      updateCinemaCutout();
      if (now - start < durationMs) {
        cinemaAnimFrame = requestAnimationFrame(tick);
      } else {
        cinemaAnimFrame = null;
      }
    };
    cinemaAnimFrame = requestAnimationFrame(tick);
  }

  function onCinemaScrollOrResize() {
    if (cinemaModeActive) {
      updateCinemaCutout();
    }
  }

  function toggleCinemaMode(force) {
    if (location.pathname.startsWith('/shorts')) return;
    ensureCinemaBackdrop();
    cinemaModeActive = typeof force === 'boolean' ? force : !cinemaModeActive;
    if (cinemaModeActive) {
      document.documentElement.setAttribute('data-ytaf-cinema', 'on');
      cinemaBtn.classList.add('on');
      updateCinemaCutout();
      trackCinemaTransition(400);

      window.addEventListener('resize', onCinemaScrollOrResize, { passive: true });
      window.addEventListener('scroll', onCinemaScrollOrResize, { passive: true });
      document.addEventListener('click', onCinemaPageClick, true);

      const player = document.getElementById('movie_player') || getVideo();
      if (player && typeof ResizeObserver !== 'undefined') {
        if (!cinemaResizeObserver) {
          cinemaResizeObserver = new ResizeObserver(() => {
            if (cinemaModeActive) updateCinemaCutout();
          });
        }
        try { cinemaResizeObserver.observe(player); } catch (_) {}
      }
    } else {
      document.documentElement.removeAttribute('data-ytaf-cinema');
      cinemaBtn.classList.remove('on');
      if (cinemaAnimFrame) {
        cancelAnimationFrame(cinemaAnimFrame);
        cinemaAnimFrame = null;
      }
      window.removeEventListener('resize', onCinemaScrollOrResize);
      window.removeEventListener('scroll', onCinemaScrollOrResize);
      document.removeEventListener('click', onCinemaPageClick, true);
      if (cinemaResizeObserver) {
        try { cinemaResizeObserver.disconnect(); } catch (_) {}
      }
      setTimeout(() => {
        if (!cinemaModeActive && cinemaBackdrop) {
          cinemaBackdrop.style.clipPath = '';
        }
      }, 320);
    }
    cinemaBtn.setAttribute('aria-label', cinemaModeActive ? 'Turn lights on' : 'Lights off');
    if (activeTooltipBtn === cinemaBtn) {
      showButtonTooltip(cinemaBtn, getCinemaTooltipText);
    }
  }

  cinemaBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideButtonTooltip(cinemaBtn);
    toggleCinemaMode();
  });

  function getDeepActiveElement() {
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active;
  }

  function isEditableEl(node) {
    if (!node) return false;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'IFRAME') return true;
    if (node.isContentEditable) return true;
    if (node.getAttribute && (node.getAttribute('role') === 'textbox' || node.getAttribute('role') === 'combobox' || node.getAttribute('role') === 'searchbox')) return true;
    if (typeof node.closest === 'function') {
      return Boolean(node.closest(
        'input, textarea, select, iframe, [contenteditable]:not([contenteditable="false"]), ' +
        '[role="textbox"], [role="combobox"], [role="searchbox"], ' +
        'ytd-searchbox, ytd-commentbox, yt-live-chat-renderer, ytd-live-chat-frame, #chatframe, ytd-backstage-post-dialog-renderer'
      ));
    }
    return false;
  }

  function isTyping(e) {
    if (e.isComposing || e.keyCode === 229) return true;
    const pathTarget = typeof e.composedPath === 'function' ? e.composedPath()[0] : null;
    if (isEditableEl(pathTarget) || isEditableEl(e.target)) return true;
    return isEditableEl(getDeepActiveElement());
  }

  let isShiftDown = false;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Shift' && !isShiftDown) {
      isShiftDown = true;
      if (activeTooltipBtn === shotBtn) {
        showButtonTooltip(shotBtn, getShotTooltipText);
      }
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Shift' && isShiftDown) {
      isShiftDown = false;
      if (activeTooltipBtn === shotBtn) {
        showButtonTooltip(shotBtn, getShotTooltipText);
      }
    }
  });
  window.addEventListener('blur', () => {
    if (isShiftDown) {
      isShiftDown = false;
      if (activeTooltipBtn === shotBtn) {
        showButtonTooltip(shotBtn, getShotTooltipText);
      }
    }
  });

  // Global hotkey 'S' to capture frame (Shift+S copies to clipboard)
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || isTyping(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const isKeyS = e.key === 's' || e.key === 'S' || e.code === 'KeyS';
      if (isKeyS) {
        const video = getVideo();
        if (!video) return;
        e.preventDefault();
        e.stopPropagation();
        captureFrame(e.shiftKey);
        return;
      }

      if (!e.ctrlKey && !e.altKey && !e.metaKey && e.shiftKey && (e.key === 'L' || e.key === 'l' || e.code === 'KeyL')) {
        e.preventDefault();
        e.stopPropagation();
        toggleCinemaMode();
        return;
      }

      if (e.key === 'Escape' && cinemaModeActive) {
        toggleCinemaMode(false);
        return;
      }

      if (cinemaModeActive && (e.key === 't' || e.key === 'T' || e.key === 'f' || e.key === 'F')) {
        trackCinemaTransition(450);
      }
    },
    true
  );

  function getShotTooltipText() {
    return isShiftDown
      ? { text: 'Copy frame', shortcut: 'Shift+S' }
      : { text: 'Save frame', shortcut: 'S' };
  }
  bindTooltip(shotBtn, getShotTooltipText);

  shotBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideButtonTooltip(shotBtn);
    captureFrame(e.shiftKey);
  });

  // ------------------------------------------------------------------
  // Feature 2: Native Playback speed integration (up to 5x)
  // ------------------------------------------------------------------
  function isSpeedText(text) {
    const t = (text || '').trim().toLowerCase();
    return (
      t.includes('playback speed') ||
      t.includes('سرعة التشغيل') ||
      t.includes('vitesse de lecture') ||
      t.includes('velocidad de reproducción') ||
      t.includes('wiedergabegeschwindigkeit') ||
      t.includes('velocidade de reprodução') ||
      t.includes('скорость воспроизведения') ||
      t.includes('再生速度') ||
      t.includes('播放速度') ||
      t.includes('oynatma hızı')
    );
  }

  const SPEED_ITEM_RE = /^(?:0[.,](?:25|50?|75)|1(?:[.,](?:00?|25|50?|75))?|2(?:[.,]00?)?)\s*[x×]?$/i;

  function isSpeedPanel(panel) {
    if (!panel || !panel.classList.contains('ytp-panel')) return false;

    // The root settings panel contains top-level categories and NEVER has a panel header.
    // Every sub-panel in YouTube has a .ytp-panel-header with a back button.
    const header = panel.querySelector('.ytp-panel-header');
    if (!header) return false;

    // 1. Check if the header title matches playback speed text
    const titleEl = header.querySelector('.ytp-panel-title');
    if (titleEl && isSpeedText(titleEl.textContent)) {
      return true;
    }

    // 2. Check if the menu items inside the panel are numeric speed options
    const items = panel.querySelectorAll('.ytp-menuitem');
    if (items.length >= 4) {
      let numericMatches = 0;
      items.forEach((it) => {
        const label = it.querySelector('.ytp-menuitem-label');
        const t = ((label ? label.textContent : it.textContent) || '').trim();
        if (SPEED_ITEM_RE.test(t)) {
          numericMatches++;
        }
      });
      if (numericMatches >= 3) return true;
    }

    return false;
  }

  function isAmbientText(text) {
    const t = (text || '').trim().toLowerCase();
    return (
      t.includes('ambient') ||
      t.includes('ambiant') ||
      t.includes('ambiance') ||
      t.includes('cinemat') ||
      t.includes('ambiente') ||
      t.includes('محيط') ||
      t.includes('المحيطي') ||
      t.includes('سينمائ') ||
      t.includes('kinobeleuchtung') ||
      t.includes('фоновая подсветка') ||
      t.includes('синема') ||
      t.includes('кино') ||
      t.includes('シネマティック') ||
      t.includes('微光') ||
      t.includes('ortam')
    );
  }

  function updateUI(rate) {
    const r = round2(clamp(rate || 1));
    const pct = ((r - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)) * 100;

    document.querySelectorAll('.ytaf-speed-panel-body').forEach((body) => {
      const readout = body.querySelector('.ytaf-speed-readout');
      if (readout) readout.textContent = `${r.toFixed(2)}x`;

      const range = body.querySelector('.ytaf-speed-range');
      if (range) {
        range.value = String(r);
        range.style.setProperty('--ytaf-progress', `${pct}%`);
      }

      body.querySelectorAll('.yt-adv-speed-pill').forEach((pill) => {
        const s = parseFloat(pill.dataset.speed);
        pill.classList.toggle('active', Math.abs(s - r) < 0.01);
      });
    });

    document.querySelectorAll('.ytp-settings-menu .ytp-menuitem').forEach((item) => {
      const label = item.querySelector('.ytp-menuitem-label');
      const content = item.querySelector('.ytp-menuitem-content');
      if (label && content && isSpeedText(label.textContent)) {
        content.textContent = fmtMenu(r);
      }
    });
  }

  let isInternalSpeedChange = false;

  function setSpeed(value) {
    const v = round2(clamp(value));
    const video = getVideo();
    if (video) {
      isInternalSpeedChange = true;
      video.playbackRate = v;
      setTimeout(() => { isInternalSpeedChange = false; }, 80);
    }
    updateUI(v);
  }

  function cleanupSpeedPanel(panel) {
    if (!panel) return;
    const body = panel.querySelector('.ytaf-speed-panel-body');
    if (body) body.remove();
    Array.from(panel.children).forEach((child) => {
      if (child.dataset && child.dataset.ytafHidden === '1') {
        child.style.display = '';
        delete child.dataset.ytafHidden;
      }
    });
    if (panel.dataset && panel.dataset.ytafSized === '1') {
      panel.style.minWidth = '';
      panel.style.minHeight = '';
      delete panel.dataset.ytafSized;
    }
  }

  function enhanceSpeedPanel(panel) {
    if (!panel) return;
    if (!isSpeedPanel(panel)) {
      cleanupSpeedPanel(panel);
      return;
    }

    Array.from(panel.children).forEach((child) => {
      if (!child.classList.contains('ytp-panel-header') && !child.classList.contains('ytaf-speed-panel-body')) {
        child.dataset.ytafHidden = '1';
        child.style.display = 'none';
      }
    });

    if (panel.querySelector('.ytaf-speed-panel-body')) {
      const video = getVideo();
      updateUI(video ? video.playbackRate : 1);
      return;
    }

    const video = getVideo();
    const currentRate = round2(clamp(video ? video.playbackRate : 1));

    const body = el('div', 'ytaf-speed-panel-body');

    ['click', 'dblclick', 'mousedown', 'pointerdown', 'wheel'].forEach((type) =>
      body.addEventListener(type, (e) => e.stopPropagation())
    );
    body.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return; // Allow Escape key to bubble up to YouTube's menu manager
      e.stopPropagation();
    });

    const readout = el('div', 'ytaf-speed-readout', `${currentRate.toFixed(2)}x`);

    const sliderRow = el('div', 'ytaf-speed-slider-row');
    const minusBtn = el('button', 'ytaf-speed-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', 'Decrease playback speed');
    minusBtn.addEventListener('click', () => {
      const v = getVideo();
      const base = v ? v.playbackRate : 1;
      setSpeed(base - STEP_SPEED);
    });

    const range = el('input', 'ytaf-speed-range');
    range.type = 'range';
    range.min = String(MIN_SPEED);
    range.max = String(MAX_SPEED);
    range.step = String(STEP_SPEED);
    range.value = String(currentRate);
    range.addEventListener('input', () => setSpeed(parseFloat(range.value)));
    range.addEventListener('change', () => setSpeed(parseFloat(range.value)));

    const plusBtn = el('button', 'ytaf-speed-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', 'Increase playback speed');
    plusBtn.addEventListener('click', () => {
      const v = getVideo();
      const base = v ? v.playbackRate : 1;
      setSpeed(base + STEP_SPEED);
    });

    sliderRow.append(minusBtn, range, plusBtn);

    const pillsRow = el('div', 'yt-adv-speed-pills-row');
    PRESETS.forEach((speed) => {
      const wrapper = el('div', 'yt-adv-speed-pill-wrapper');
      const pill = el(
        'button',
        'yt-adv-speed-pill',
        Number.isInteger(speed) ? `${speed}.0` : `${speed}`
      );
      pill.type = 'button';
      pill.dataset.speed = String(speed);
      pill.addEventListener('click', () => setSpeed(speed));
      wrapper.appendChild(pill);

      if (speed === 1.0) {
        wrapper.appendChild(el('span', 'yt-adv-speed-normal-label', 'Normal'));
      }
      pillsRow.appendChild(wrapper);
    });

    body.append(readout, sliderRow, pillsRow);
    panel.appendChild(body);

    panel.dataset.ytafSized = '1';
    panel.style.minWidth = '348px';
    panel.style.minHeight = '216px';

    updateUI(currentRate);
  }

  // ------------------------------------------------------------------
  // Feature 2.5: Ambient Mode Pro (Dynamic vivid Ambilight glow)
  // ------------------------------------------------------------------
  function mountAmbientCanvas(host, isShorts, isDedicatedCinematic) {
    if (!ambientCanvas || !host) return;
    if (isDedicatedCinematic) {
      host.appendChild(ambientCanvas);
    } else if (isShorts) {
      const playerContainer = host.querySelector(
        '#player-container, .player-container, #shorts-player, .html5-video-player'
      );
      if (playerContainer && playerContainer.parentElement === host) {
        host.insertBefore(ambientCanvas, playerContainer);
      } else {
        host.prepend(ambientCanvas);
      }
    } else if (host.parentElement) {
      host.parentElement.insertBefore(ambientCanvas, host);
    } else {
      host.prepend(ambientCanvas);
    }
  }

  function ensureAmbientCanvas(videoOverride) {
    const isShorts = location.pathname.startsWith('/shorts');
    const video = videoOverride || getVideo();

    if (ambientCanvas && ambientCanvas.isConnected && ambientCanvasVideo === video && video) {
      const curVideoSrc = video.currentSrc || video.src || '';
      if (!curVideoSrc || curVideoSrc === ambientCanvasSrc) {
        return ambientCanvas;
      }
    }

    let host = null;
    let isDedicatedCinematic = false;

    if (isShorts) {
      const activeReel =
        (video && video.closest('ytd-reel-video-renderer')) ||
        Array.from(document.querySelectorAll('ytd-reel-video-renderer')).find(
          (r) => r.hasAttribute('is-active') && isVisibleEl(r)
        ) ||
        Array.from(document.querySelectorAll('ytd-reel-video-renderer')).find(isVisibleEl);

      if (activeReel) {
        const shortsScope = activeReel.closest('ytd-shorts');
        const cinematic = [
          activeReel.querySelector('#shorts-cinematic-container'),
          activeReel.querySelector('#cinematic-container'),
          activeReel.querySelector('#cinematics'),
          shortsScope && shortsScope.querySelector('#shorts-cinematic-container'),
          shortsScope && shortsScope.querySelector('#cinematic-container'),
        ].find(isVisibleEl);

        if (cinematic) {
          host = cinematic;
          isDedicatedCinematic = true;
        } else {
          const inner = activeReel.querySelector('#container');
          host = isVisibleEl(inner) ? inner : activeReel;
        }
      }
    }

    if (!host) {
      const player = getPlayer();
      if (!player) return null;
      const watchRoot = player.closest('ytd-watch-flexy, ytd-watch-grid');
      const scope = (watchRoot && isVisibleEl(watchRoot)) ? watchRoot : document;
      const cinematic = [
        scope.querySelector('#cinematic-container'),
        document.getElementById('cinematic-container'),
      ].find(isVisibleEl);
      if (cinematic) {
        host = cinematic;
        isDedicatedCinematic = true;
      } else {
        const playerOuter = [
          scope.querySelector('#player-container-outer'),
          document.getElementById('player-container-outer'),
        ].find(isVisibleEl);
        const playerInner = [
          scope.querySelector('#player-container-inner'),
          document.getElementById('player-container-inner'),
        ].find(isVisibleEl);
        host = playerOuter || playerInner || player.parentElement;
      }
    }

    if (!host) return null;

    if (!ambientCanvas || !ambientCanvas.isConnected) {
      ambientCanvas = document.createElement('canvas');
      ambientCanvas.className = 'ytaf-ambient-pro-canvas';
      ambientCanvas.width = isShorts ? 36 : 64;
      ambientCanvas.height = isShorts ? 64 : 36;
      // Use alpha: true to avoid default opaque black canvas rendering
      ambientCtx = ambientCanvas.getContext('2d', { alpha: true });
      ambientCanvasVideo = video || null;
      ambientCanvasSrc = (video && (video.currentSrc || video.src)) || '';

      mountAmbientCanvas(host, isShorts, isDedicatedCinematic);
    } else if (ambientCanvas.parentElement !== host) {
      mountAmbientCanvas(host, isShorts, isDedicatedCinematic);
    }

    const curVideoSrc = (video && (video.currentSrc || video.src)) || '';
    if (video && (ambientCanvasVideo !== video || (curVideoSrc && ambientCanvasSrc !== curVideoSrc))) {
      ambientCanvasVideo = video;
      ambientCanvasSrc = curVideoSrc;
      if (ambientCtx) {
        ambientCtx.clearRect(0, 0, ambientCanvas.width, ambientCanvas.height);
      }
    }

    ambientCanvas.classList.toggle('ytaf-ambient-pro-shorts', isShorts);
    ambientCanvas.classList.toggle('active', Boolean(ambientProEnabled));
    return ambientCanvas;
  }

  function stopAmbientLoop() {
    if (ambientRaf) {
      cancelAnimationFrame(ambientRaf);
      ambientRaf = null;
    }
  }

  function renderAmbientLoop(ts) {
    if (!ambientProEnabled) {
      stopAmbientLoop();
      return;
    }

    // Throttle to ~25 FPS before querying DOM to keep CPU usage near 0%
    if (ts - lastAmbientDraw < 40) {
      ambientRaf = requestAnimationFrame(renderAmbientLoop);
      return;
    }
    lastAmbientDraw = ts;

    if (document.hidden) {
      stopAmbientLoop();
      return;
    }

    const video = getVideo();
    const canvas = ensureAmbientCanvas(video);
    if (!video || !canvas || !ambientCtx) {
      stopAmbientLoop();
      return;
    }

    if (video.paused || video.ended) {
      stopAmbientLoop();
      return;
    }

    // Schedule next frame while video is in playing state
    ambientRaf = requestAnimationFrame(renderAmbientLoop);

    // Skip drawing when fullscreen hides the ambient canvas behind the player
    if (document.fullscreenElement && !document.fullscreenElement.contains(canvas)) {
      return;
    }

    // If frames aren't decoded yet (buffering or readyState < 2 or zero dimensions), skip this draw
    if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
      return;
    }

    // Adapt canvas aspect ratio to video orientation (Shorts vertical vs Standard landscape)
    const isVertical = video.videoHeight > video.videoWidth;
    const targetW = isVertical ? 36 : 64;
    const targetH = isVertical ? 64 : 36;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    try {
      ambientCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
    } catch (_) {
      /* ignore cross-origin or unready frames */
    }
  }

  function startAmbientLoop() {
    if (!ambientProEnabled) return;
    const video = getVideo();
    if (!video || video.paused || video.ended) return;
    if (!ambientRaf) {
      ambientRaf = requestAnimationFrame(renderAmbientLoop);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ambientProEnabled) {
      startAmbientLoop();
    }
  });

  function updateAmbientProState() {
    if (document.documentElement) {
      document.documentElement.toggleAttribute('data-ytaf-ambient-pro', ambientProEnabled);
    }

    // Sync menu item toggle state if settings menu is open
    document.querySelectorAll('.ytaf-ambient-pro-item').forEach((item) => {
      item.setAttribute('aria-checked', ambientProEnabled ? 'true' : 'false');
    });

    // Sync Shorts popup menu item toggle state
    document.querySelectorAll('.ytaf-ambient-pro-shorts-item').forEach((item) => {
      item.setAttribute('aria-checked', ambientProEnabled ? 'true' : 'false');
      item.classList.toggle('active', Boolean(ambientProEnabled));
    });

    if (ambientProEnabled) {
      const video = getVideo();
      const canvas = ensureAmbientCanvas(video);
      if (canvas) {
        canvas.classList.add('active');
        if (video && video.videoWidth && video.readyState >= 2 && ambientCtx) {
          try {
            ambientCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
          } catch (_) {}
        }
      }
      startAmbientLoop();
    } else {
      stopAmbientLoop();
      if (ambientCanvas) {
        ambientCanvas.classList.remove('active');
      }
    }
  }

  function toggleAmbientPro() {
    ambientProEnabled = !ambientProEnabled;
    updateAmbientProState();
    safeStorageSet({ [AMBIENT_PRO_KEY]: ambientProEnabled });
  }

  function injectAmbientProMenuItem(menuScope) {
    const menus = (menuScope || document).querySelectorAll('.ytp-panel-menu');
    menus.forEach((panelMenu) => {
      const items = Array.from(panelMenu.querySelectorAll('.ytp-menuitem'));
      const nativeAmbientItem = items.find((item) => {
        const label = item.querySelector('.ytp-menuitem-label');
        return label && isAmbientText(label.textContent) && !item.classList.contains('ytaf-ambient-pro-item');
      });

      if (!nativeAmbientItem) return;

      let proItem = panelMenu.querySelector('.ytaf-ambient-pro-item');
      if (!proItem) {
        proItem = el('div', 'ytp-menuitem ytaf-ambient-pro-item');
        proItem.setAttribute('role', 'menuitemcheckbox');
        proItem.setAttribute('tabindex', '0');

        const iconWrap = el('div', 'ytp-menuitem-icon');
        iconWrap.appendChild(svgIcon(AMBIENT_PRO_PATH));

        const labelWrap = el('div', 'ytp-menuitem-label');
        const titleSpan = el('span', '', 'Ambient mode ');
        const badgeSpan = el('span', 'ytaf-pro-badge', 'PRO');
        labelWrap.append(titleSpan, badgeSpan);

        const contentWrap = el('div', 'ytp-menuitem-content');
        const toggleContainer = el('div', 'ytp-menuitem-toggle-checkbox');
        contentWrap.appendChild(toggleContainer);

        proItem.append(iconWrap, labelWrap, contentWrap);

        proItem.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleAmbientPro();
        });
        proItem.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            toggleAmbientPro();
          }
        });
      }

      proItem.setAttribute('aria-checked', ambientProEnabled ? 'true' : 'false');

      // Ensure it stays positioned directly below native "Ambient mode"
      if (nativeAmbientItem.nextElementSibling !== proItem) {
        nativeAmbientItem.insertAdjacentElement('afterend', proItem);
      }
    });
  }

  function getOpenMenuContainers() {
    return Array.from(
      document.querySelectorAll(
        'ytd-menu-popup-renderer tp-yt-paper-listbox, ' +
        'tp-yt-iron-dropdown tp-yt-paper-listbox, ' +
        'ytd-popup-container tp-yt-paper-listbox, ' +
        'tp-yt-paper-listbox#items, ' +
        'ytd-menu-popup-renderer #items, ' +
        'ytd-menu-popup-renderer'
      )
    ).filter((c) => {
      if (!c.isConnected) return false;
      const dropdown = c.closest('tp-yt-iron-dropdown');
      if (dropdown) {
        if (dropdown.hasAttribute('aria-hidden') && dropdown.getAttribute('aria-hidden') === 'true') {
          return false;
        }
        if (dropdown.style.display === 'none' || dropdown.style.visibility === 'hidden') {
          return false;
        }
      }
      return true;
    });
  }

  function findShortsNativeAmbientRowInContainer(container) {
    const listbox =
      container.querySelector('tp-yt-paper-listbox, #items') ||
      (container.tagName && container.tagName.toLowerCase().includes('listbox') ? container : null);
    const targetParent = listbox || container;

    const cleanChildren = Array.from(targetParent.children || []).filter(
      (c) => !c.classList.contains('ytaf-ambient-pro-shorts-item')
    );

    // Ignore non-player menus (e.g. comment moderation, playlists, queue)
    const fullText = cleanChildren.map((c) => (c.textContent || '').toLowerCase()).join(' ');
    if (
      fullText.includes('add to queue') ||
      fullText.includes('إضافة إلى قائمة الانتظار') ||
      fullText.includes('pin') ||
      fullText.includes('تثبيت') ||
      fullText.includes('remove from') ||
      fullText.includes('إزالة من')
    ) {
      return null;
    }

    // Helper to ensure we return a direct child of targetParent
    const toDirectChild = (el) => {
      if (!el) return null;
      let curr = el;
      while (curr && curr.parentElement && curr.parentElement !== targetParent) {
        curr = curr.parentElement;
      }
      return curr && curr.parentElement === targetParent ? curr : el;
    };

    // Strategy 1: Find by toggle button. In YouTube Shorts 3-dots popup, Ambient mode is the UNIQUE item with a toggle switch.
    const toggle = container.querySelector(
      'tp-yt-paper-toggle-button, paper-toggle-button, #toggle, [role="switch"]'
    );
    if (toggle) {
      const itemRow = toggle.closest(
        'ytd-menu-service-item-renderer, ytd-toggle-menu-service-item-renderer, tp-yt-paper-item'
      );
      const resolved = toDirectChild(itemRow || toggle);
      if (resolved && !resolved.classList.contains('ytaf-ambient-pro-shorts-item')) {
        return resolved;
      }
    }

    // Strategy 2: Look at yt-formatted-string label elements within individual items
    const labels = Array.from(
      container.querySelectorAll('yt-formatted-string, #label, .yt-formatted-string, span')
    );
    for (const lbl of labels) {
      const txt = (lbl.textContent || lbl.innerText || '').trim();
      if (isAmbientText(txt)) {
        const itemRow = lbl.closest(
          'ytd-menu-service-item-renderer, ytd-toggle-menu-service-item-renderer, tp-yt-paper-item'
        );
        const resolved = toDirectChild(itemRow || lbl);
        if (resolved && !resolved.classList.contains('ytaf-ambient-pro-shorts-item')) {
          return resolved;
        }
      }
    }

    // Strategy 3: Check direct children of the list container
    for (const child of cleanChildren) {
      const txt = (child.innerText || child.textContent || '').trim();
      if (isAmbientText(txt)) {
        return child;
      }
    }

    // Strategy 4: Fallback to Row 3 (index 2) if first rows match standard Shorts player menu
    if (cleanChildren.length >= 3) {
      const firstTwoText = (cleanChildren[0].textContent + ' ' + cleanChildren[1].textContent).toLowerCase();
      if (
        (firstTwoText.includes('description') || firstTwoText.includes('وصف')) &&
        (firstTwoText.includes('playlist') || firstTwoText.includes('قائمة') || firstTwoText.includes('captions') || firstTwoText.includes('الترجمة'))
      ) {
        return cleanChildren[2];
      }
    }

    return null;
  }

  function injectShortsAmbientProItem() {
    if (!location.pathname.startsWith('/shorts')) {
      document.querySelectorAll('.ytaf-ambient-pro-shorts-item').forEach((item) => item.remove());
      return;
    }

    const containers = getOpenMenuContainers();
    let matchedAny = false;
    for (const container of containers) {
      const nativeRow = findShortsNativeAmbientRowInContainer(container);
      if (!nativeRow) continue;

      const parentList = nativeRow.parentElement;
      if (!parentList) continue;

      matchedAny = true;
      let proItem = parentList.querySelector('.ytaf-ambient-pro-shorts-item');
      if (!proItem) {
        proItem = el('div', 'style-scope ytd-menu-popup-renderer ytaf-ambient-pro-shorts-item');
        proItem.setAttribute('role', 'menuitemcheckbox');
        proItem.setAttribute('tabindex', '0');

        const iconWrap = el('div', 'ytaf-shorts-icon');
        iconWrap.appendChild(svgIcon(AMBIENT_PRO_PATH));

        const labelWrap = el('div', 'ytaf-shorts-label');
        const isAr =
          document.documentElement.lang?.startsWith('ar') ||
          document.dir === 'rtl' ||
          /[\u0600-\u06FF]/.test(nativeRow.textContent || '');
        const labelText = isAr ? 'الوضع المحيطي ' : 'Ambient mode ';
        const titleSpan = el('span', '', labelText);
        const badgeSpan = el('span', 'ytaf-pro-badge', 'PRO');
        labelWrap.append(titleSpan, badgeSpan);

        const toggleWrap = el('div', 'ytaf-shorts-toggle');
        const track = el('div', 'ytaf-shorts-toggle-track');
        const knob = el('div', 'ytaf-shorts-toggle-knob');
        track.appendChild(knob);
        toggleWrap.appendChild(track);

        proItem.append(iconWrap, labelWrap, toggleWrap);

        const handleToggle = (e) => {
          e.preventDefault();
          e.stopPropagation();
          toggleAmbientPro();
        };

        proItem.addEventListener('click', handleToggle);
        proItem.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleToggle(e);
          }
        });
      }

      proItem.setAttribute('aria-checked', ambientProEnabled ? 'true' : 'false');
      proItem.classList.toggle('active', Boolean(ambientProEnabled));

      // Ensure it sits directly after the native ambient row
      if (nativeRow.nextElementSibling !== proItem) {
        nativeRow.insertAdjacentElement('afterend', proItem);
      }

      // Clean up any extraneous duplicate items in the list
      parentList.querySelectorAll('.ytaf-ambient-pro-shorts-item').forEach((item) => {
        if (item !== proItem) item.remove();
      });
      break;
    }

    if (!matchedAny) {
      document.querySelectorAll('.ytaf-ambient-pro-shorts-item').forEach((item) => item.remove());
    }
  }

  function scanSettingsPanels() {
    document.querySelectorAll('.ytp-settings-menu').forEach((menu) => {
      if (menu.style.display === 'none' || menu.offsetParent === null) return;
      menu.querySelectorAll('.ytp-panel').forEach(enhanceSpeedPanel);
      const activeSpeedBody = Array.from(menu.querySelectorAll('.ytaf-speed-panel-body')).find((body) => {
        const panel = body.closest('.ytp-panel');
        if (!panel || panel.style.display === 'none' || panel.offsetParent === null) return false;
        const menuRect = menu.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        return Math.abs(menuRect.left - panelRect.left) < 15;
      });
      if (activeSpeedBody) {
        menu.style.minWidth = '348px';
        menu.style.minHeight = '216px';
      } else if (menu.style.minWidth === '348px') {
        menu.style.minWidth = '';
        menu.style.minHeight = '';
      }
      injectAmbientProMenuItem(menu);
    });
  }

  // ------------------------------------------------------------------
  // Feature 2.8: Picture-in-Picture right-click context menu
  // ------------------------------------------------------------------
  const isPipSupported = () =>
    Boolean(
      document.pictureInPictureEnabled &&
      typeof HTMLVideoElement !== 'undefined' &&
      typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function'
    );

  function isMiniplayerText(text) {
    const t = (text || '').trim().toLowerCase();
    return (
      t.includes('miniplayer') ||
      t.includes('مشغل مصغّر') ||
      t.includes('mini-lecteur') ||
      t.includes('minireproductor') ||
      t.includes('mini-player') ||
      t.includes('мини-проигрыватель')
    );
  }

  function getPipLabelText() {
    const root = document.documentElement;
    const lang = ((root && root.lang) || navigator.language || '').toLowerCase();
    if (lang.startsWith('ar')) return 'Picture in picture';
    return 'Picture in picture';
  }

  function createPipContextMenuItem() {
    const item = el('div', 'ytp-menuitem ytaf-pip-item');
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '0');

    const iconWrap = el('div', 'ytp-menuitem-icon');
    iconWrap.appendChild(svgIcon(PIP_PATH));

    const labelWrap = el('div', 'ytp-menuitem-label', getPipLabelText());
    const contentWrap = el('div', 'ytp-menuitem-content');
    item.append(iconWrap, labelWrap, contentWrap);

    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();

      const menu = item.closest('.ytp-popup') || item.closest('.ytp-contextmenu');
      if (menu) {
        menu.style.display = 'none';
        menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      }

      const video = getVideo();
      if (!video) return;

      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (isPipSupported()) {
          await video.requestPictureInPicture();
        }
      } catch (err) {
        console.warn('[YTAF] PiP failed', err);
        toast('Picture-in-Picture unavailable');
      }
    });

    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        item.click();
      }
    });

    return item;
  }

  function injectPipContextMenuItem() {
    if (!isPipSupported()) return;
    const contextMenus = document.querySelectorAll('.ytp-contextmenu .ytp-panel-menu');
    contextMenus.forEach((menu) => {
      if (menu.querySelector('.ytaf-pip-item')) return;

      const pipItem = createPipContextMenuItem();
      const items = Array.from(menu.querySelectorAll('.ytp-menuitem'));

      // Find the "Miniplayer" item to insert right above it
      const targetItem =
        items.find((it) => {
          const label = it.querySelector('.ytp-menuitem-label');
          return label && isMiniplayerText(label.textContent);
        }) || (items.length > 1 ? items[1] : null);

      if (targetItem) {
        targetItem.insertAdjacentElement('beforebegin', pipItem);
      } else {
        menu.appendChild(pipItem);
      }
    });
  }

  // ------------------------------------------------------------------
  // Feature 3: Ad Blocker switch (DNR network rules + cosmetic CSS)
  // ------------------------------------------------------------------
  const SKIP_PATH = 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z';

  let adBlockEnabled = true;

  const adBtn = el('button', 'ytp-button ytaf-btn ytaf-ad-btn');
  adBtn.type = 'button';
  adBtn.setAttribute('aria-label', 'Ad blocker');
  adBtn.appendChild(svgIcon(SKIP_PATH));

  function getAdTooltipText() {
    return adBlockEnabled ? 'Ad blocker is on' : 'Ad blocker is off';
  }
  bindTooltip(adBtn, getAdTooltipText);

  function updateAdBtn() {
    adBtn.classList.toggle('on', adBlockEnabled);
    adBtn.setAttribute('aria-label', adBlockEnabled ? 'Ad blocker is on' : 'Ad blocker is off');
    if (activeTooltipBtn === adBtn) {
      showButtonTooltip(adBtn, getAdTooltipText);
    }
    const root = document.documentElement;
    if (root) {
      if (adBlockEnabled) root.removeAttribute('data-ytaf-adblock');
      else root.setAttribute('data-ytaf-adblock', 'off');
    }
  }
  updateAdBtn();

  adBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    adBlockEnabled = !adBlockEnabled;
    updateAdBtn();
    safeStorageSet({ [AD_STORAGE_KEY]: adBlockEnabled });
  });

  function sweepAntiAdblockStorage() {
    try {
      const strikePattern = /(?:enforce|adblock|ab_|strike|ad_playback|ad_unit|yt-player-ad|interstitial)/i;
      if (window.localStorage) {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && strikePattern.test(k)) toRemove.push(k);
        }
        toRemove.forEach((k) => {
          try { localStorage.removeItem(k); } catch (_) {}
        });
      }
      if (window.sessionStorage) {
        const toRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && strikePattern.test(k)) toRemove.push(k);
        }
        toRemove.forEach((k) => {
          try { sessionStorage.removeItem(k); } catch (_) {}
        });
      }
    } catch (_) {}
  }
  sweepAntiAdblockStorage();

  function dismissEnforcementModal() {
    if (!adBlockEnabled) return;
    try {
      const enforcementSelectors = [
        'ytd-enforcement-message-view-model',
        'tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)',
        'ytd-popup-container:has(ytd-enforcement-message-view-model)',
        'tp-yt-paper-dialog[role="dialog"]:has(ytd-enforcement-message-view-model)'
      ];
      let foundEnforcement = false;
      for (const sel of enforcementSelectors) {
        const nodes = document.querySelectorAll(sel);
        if (nodes.length > 0) {
          foundEnforcement = true;
          nodes.forEach((el) => {
            try {
              if (typeof el.close === 'function') el.close();
              if (typeof el.cancel === 'function') el.cancel();
              el.remove();
            } catch (_) {}
          });
        }
      }

      const dialogs = document.querySelectorAll('tp-yt-paper-dialog');
      dialogs.forEach((d) => {
        const txt = d.textContent || '';
        if (
          txt.includes('Ad blockers violate YouTube') ||
          txt.includes('Ad blockers are not allowed') ||
          txt.includes('حظر الإعلانات') ||
          txt.includes('يخالف حظر الإعلانات')
        ) {
          foundEnforcement = true;
          try {
            if (typeof d.close === 'function') d.close();
            if (typeof d.cancel === 'function') d.cancel();
            d.remove();
          } catch (_) {}
        }
      });

      const hasLegitModal = Boolean(
        document.querySelector(
          'tp-yt-paper-dialog:not([hidden]):not(:has(ytd-enforcement-message-view-model)), ytd-popup-container tp-yt-paper-dialog:not([hidden]):not(:has(ytd-enforcement-message-view-model))'
        )
      );

      if (foundEnforcement || !hasLegitModal) {
        if (document.body) {
          if (foundEnforcement) document.body.classList.remove('opened', 'no-scroll', 'no-y-scroll');
          if (document.body.style.overflow === 'hidden') document.body.style.overflow = '';
          if (document.body.style.overflowY === 'hidden') document.body.style.overflowY = '';
        }
        if (document.documentElement) {
          if (foundEnforcement) document.documentElement.classList.remove('opened', 'no-scroll', 'no-y-scroll');
          if (document.documentElement.style.overflow === 'hidden') document.documentElement.style.overflow = '';
          if (document.documentElement.style.overflowY === 'hidden') document.documentElement.style.overflowY = '';
        }
      }

      if (foundEnforcement) {
        sweepAntiAdblockStorage();
        document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach((b) => {
          try {
            b.removeAttribute('opened');
            b.remove();
          } catch (_) {}
        });
        const v = getVideo();
        if (v && v.paused) {
          v.play().catch(() => {});
        }
      }
    } catch (_) {}
  }

  // Ensure mouse wheel over YouTube settings menu smoothly scrolls the menu panel
  document.addEventListener(
    'wheel',
    (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const menu = target.closest('.ytp-settings-menu, .ytp-panel, .ytp-panel-menu');
      if (!menu) return;

      const panel = menu.closest('.ytp-panel') || menu;
      const panelMenu = panel.querySelector('.ytp-panel-menu') || menu.closest('.ytp-panel-menu');
      const targetScrollEl =
        panel && panel.scrollHeight > panel.clientHeight + 2
          ? panel
          : panelMenu && panelMenu.scrollHeight > panelMenu.clientHeight + 2
          ? panelMenu
          : null;

      if (targetScrollEl) {
        targetScrollEl.scrollTop += e.deltaY;
      }
    },
    { capture: true, passive: true }
  );

  // ------------------------------------------------------------------
  // Video binding
  // ------------------------------------------------------------------
  function bindVideo() {
    const v = getVideo();
    if (!v) return;

    const curSrc = v.currentSrc || v.src || '';
    const srcChanged = curSrc !== lastVideoSrc;
    if (srcChanged) {
      lastVideoSrc = curSrc;
      lastSourceChangeAt = Date.now();
      toggleCinemaMode(false);
    }

    const apply = () => {
      updateAmbientProState();
    };

    if (v === boundVideo && !srcChanged) {
      if (ambientProEnabled && !v.paused && !v.ended && !ambientRaf) {
        startAmbientLoop();
      }
      return;
    }
    boundVideo = v;

    if (!boundVideos.has(v)) {
      boundVideos.add(v);

      v.addEventListener('loadstart', () => {
        lastSourceChangeAt = Date.now();
        lastVideoSrc = v.currentSrc || v.src || '';
      });
      v.addEventListener('emptied', () => {
        lastSourceChangeAt = Date.now();
      });
      v.addEventListener('loadedmetadata', () => {
        apply();
        schedule();
      });
      v.addEventListener('loadeddata', () => {
        apply();
        schedule();
      });
      v.addEventListener('canplay', () => {
        if (ambientProEnabled && !v.paused && !ambientRaf) {
          startAmbientLoop();
        }
      });
      v.addEventListener('play', () => {
        apply();
        startAmbientLoop();
        schedule();
      });
      v.addEventListener('playing', () => {
        updateAmbientProState();
        startAmbientLoop();
        schedule();
      });
      v.addEventListener('timeupdate', () => {
        if (ambientProEnabled && !ambientRaf && !v.paused && !v.ended) {
          startAmbientLoop();
        }
      });
      v.addEventListener('pause', stopAmbientLoop);
      v.addEventListener('ended', stopAmbientLoop);
      v.addEventListener('ratechange', () => {
        if (isInternalSpeedChange) return;
        updateUI(v.playbackRate);
      });
    }

    apply();
    updateUI(v.playbackRate);
  }

  // ------------------------------------------------------------------
  // YouTube Premium Logo Replacement
  // ------------------------------------------------------------------
  const PREMIUM_SVG_PATHS = [
    'M32.1819 2.10016V18.9002H34.7619V12.9102H35.4519C38.8019 12.9102 40.5619 11.1102 40.5619 7.57016V6.88016C40.5619 3.31016 39.0019 2.10016 35.7219 2.10016H32.1819ZM37.8619 7.63016C37.8619 10.0002 37.1419 11.0802 35.4019 11.0802H34.7619V3.95016H35.4519C37.4219 3.95016 37.8619 4.76016 37.8619 7.13016V7.63016Z',
    'M41.982 18.9002H44.532V10.0902C44.952 9.37016 45.992 9.05016 47.302 9.32016L47.462 6.33016C47.292 6.31016 47.142 6.29016 47.002 6.29016C45.802 6.29016 44.832 7.20016 44.342 8.86016H44.162L43.952 6.54016H41.982V18.9002Z',
    'M55.7461 11.5002C55.7461 8.52016 55.4461 6.31016 52.0161 6.31016C48.7861 6.31016 48.0661 8.46016 48.0661 11.6202V13.7902C48.0661 16.8702 48.7261 19.1102 51.9361 19.1102C54.4761 19.1102 55.7861 17.8402 55.6361 15.3802L53.3861 15.2602C53.3561 16.7802 53.0061 17.4002 51.9961 17.4002C50.7261 17.4002 50.6661 16.1902 50.6661 14.3902V13.5502H55.7461V11.5002ZM51.9561 7.97016C53.1761 7.97016 53.2661 9.12016 53.2661 11.0702V12.0802H50.6661V11.0702C50.6661 9.14016 50.7461 7.97016 51.9561 7.97016Z',
    'M60.1945 18.9002V8.92016C60.5745 8.39016 61.1945 8.07016 61.7945 8.07016C62.5645 8.07016 62.8445 8.61016 62.8445 9.69016V18.9002H65.5045L65.4845 8.93016C65.8545 8.37016 66.4845 8.04016 67.1045 8.04016C67.7745 8.04016 68.1445 8.61016 68.1445 9.69016V18.9002H70.8045V9.49016C70.8045 7.28016 70.0145 6.27016 68.3445 6.27016C67.1845 6.27016 66.1945 6.69016 65.2845 7.67016C64.9045 6.76016 64.1545 6.27016 63.0845 6.27016C61.8745 6.27016 60.7345 6.79016 59.9345 7.76016H59.7845L59.5945 6.54016H57.5445V18.9002H60.1945Z',
    'M74.0858 4.97016C74.9858 4.97016 75.4058 4.67016 75.4058 3.43016C75.4058 2.27016 74.9558 1.91016 74.0858 1.91016C73.2058 1.91016 72.7758 2.23016 72.7758 3.43016C72.7758 4.67016 73.1858 4.97016 74.0858 4.97016ZM72.8658 18.9002H75.3958V6.54016H72.8658V18.9002Z',
    'M79.9516 19.0902C81.4116 19.0902 82.3216 18.4802 83.0716 17.3802H83.1816L83.2916 18.9002H85.2816V6.54016H82.6416V16.4702C82.3616 16.9602 81.7116 17.3202 81.1016 17.3202C80.3316 17.3202 80.0916 16.7102 80.0916 15.6902V6.54016H77.4616V15.8102C77.4616 17.8202 78.0416 19.0902 79.9516 19.0902Z',
    'M90.0031 18.9002V8.92016C90.3831 8.39016 91.0031 8.07016 91.6031 8.07016C92.3731 8.07016 92.6531 8.61016 92.6531 9.69016V18.9002H95.3131L95.2931 8.93016C95.6631 8.37016 96.2931 8.04016 96.9131 8.04016C97.5831 8.04016 97.9531 8.61016 97.9531 9.69016V18.9002H100.613V9.49016C100.613 7.28016 99.8231 6.27016 98.1531 6.27016C96.9931 6.27016 96.0031 6.69016 95.0931 7.67016C94.7131 6.76016 93.9631 6.27016 92.8931 6.27016C91.6831 6.27016 90.5431 6.79016 89.7431 7.76016H89.5931L89.4031 6.54016H87.3531V18.9002H90.0031Z'
  ];

  function createSvgPath(d, fill) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    if (fill) p.setAttribute('fill', fill);
    return p;
  }

  function renderPremiumLogoIntoSvg(svg) {
    if (!svg || svg.getAttribute('data-ytaf-premium') === 'true') return;
    svg.setAttribute('width', '101');
    svg.setAttribute('viewBox', '0 0 101 20');
    svg.setAttribute('data-ytaf-premium', 'true');

    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const gIcon = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    gIcon.appendChild(createSvgPath('M14.4848 20C14.4848 20 23.5695 20 25.8229 19.4C27.0917 19.06 28.0459 18.08 28.3808 16.87C29 14.65 29 9.98 29 9.98C29 9.98 29 5.34 28.3808 3.14C28.0459 1.9 27.0917 0.94 25.8229 0.61C23.5695 0 14.4848 0 14.4848 0C14.4848 0 5.42037 0 3.17711 0.61C1.9286 0.94 0.954148 1.9 0.59888 3.14C0 5.34 0 9.98 0 9.98C0 9.98 0 14.65 0.59888 16.87C0.954148 18.08 1.9286 19.06 3.17711 19.4C5.42037 20 14.4848 20 14.4848 20Z', '#FF0033'));
    gIcon.appendChild(createSvgPath('M19 10L11.5 5.75V14.25L19 10Z', 'white'));
    svg.appendChild(gIcon);

    const gText = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    gText.setAttribute('fill', 'currentColor');
    for (const d of PREMIUM_SVG_PATHS) {
      gText.appendChild(createSvgPath(d));
    }
    svg.appendChild(gText);

    const logoHost = svg.closest('ytd-logo');
    if (logoHost) logoHost.setAttribute('is-red-logo', '');
  }

  function applyPremiumLogo() {
    try {
      const logos = document.querySelectorAll(
        'ytd-topbar-logo-renderer #logo, ytd-guide-renderer #logo, ytd-logo'
      );
      for (const logo of logos) {
        const svg = logo.querySelector('svg');
        if (svg) renderPremiumLogoIntoSvg(svg);
        const a = logo.closest('a#logo') || logo.querySelector('a#logo') || (logo.tagName === 'A' ? logo : null);
        if (a) {
          a.setAttribute('title', 'YouTube Premium');
          a.setAttribute('aria-label', 'YouTube Premium');
        }
      }
    } catch (_) {}
  }

  // ------------------------------------------------------------------
  // Injection into the YouTube control bar
  // ------------------------------------------------------------------
  function inject() {
    const isShorts = location.pathname.startsWith('/shorts');
    const player = !isShorts ? getPlayer() : null;
    const host = player
      ? (player.querySelector('.ytp-right-controls-left') || player.querySelector('.ytp-right-controls'))
      : null;

    if (host) {
      // Remove any duplicate or stray buttons from previous injections globally
      document.querySelectorAll('.ytaf-shot-btn').forEach((btn) => {
        if (btn !== shotBtn) btn.remove();
      });
      document.querySelectorAll('.ytaf-cinema-btn').forEach((btn) => {
        if (btn !== cinemaBtn) btn.remove();
      });
      document.querySelectorAll('.ytaf-ad-btn').forEach((btn) => {
        if (btn !== adBtn) btn.remove();
      });

      if (
        shotBtn.parentElement !== host ||
        cinemaBtn.parentElement !== host ||
        adBtn.parentElement !== host ||
        host.firstElementChild !== shotBtn
      ) {
        host.prepend(adBtn);
        host.prepend(cinemaBtn);
        host.prepend(shotBtn);
      }
    }
    bindVideo();
    scanSettingsPanels();
    injectShortsAmbientProItem();
    injectPipContextMenuItem();
    applyPremiumLogo();
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      inject();
    });
  }

  let scheduleTimers = [];
  function scheduleMultiple() {
    if (activeTooltipBtn) {
      hideButtonTooltip(activeTooltipBtn);
      activeTooltipBtn = null;
    }
    schedule();
    updateAmbientProState();
    scheduleTimers.forEach((id) => clearTimeout(id));
    scheduleTimers = [40, 120, 250, 500, 1000, 1800].map((delay) => setTimeout(() => {
      schedule();
      updateAmbientProState();
    }, delay));
  }

  // Daily-updated hiding rules
  let dynSheet = null;
  let dynStyleEl = null;
  function applyDynamicCss(css) {
    try {
      if (!dynSheet) dynSheet = new CSSStyleSheet();
      dynSheet.replaceSync(css || '');
      if (document.adoptedStyleSheets && !document.adoptedStyleSheets.includes(dynSheet)) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, dynSheet];
      }
    } catch (_) {
      try {
        if (!dynStyleEl) {
          dynStyleEl = document.createElement('style');
          const target = document.head || document.documentElement || document.body;
          if (target) target.appendChild(dynStyleEl);
        }
        dynStyleEl.textContent = css || '';
      } catch (__) {
        /* ignore */
      }
    }
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.ytaf_dyn_css) applyDynamicCss(changes.ytaf_dyn_css.newValue);
      if (changes[AD_STORAGE_KEY]) {
        adBlockEnabled = changes[AD_STORAGE_KEY].newValue !== false;
        try { window.postMessage({ type: 'ytaf-set-adblock-state', enabled: adBlockEnabled }, '*'); } catch (_) {}
        updateAdBtn();
      }
      if (changes[AMBIENT_PRO_KEY]) {
        ambientProEnabled = Boolean(changes[AMBIENT_PRO_KEY].newValue);
        updateAmbientProState();
      }
    });
  } catch (_) {
    /* ignore */
  }

  // Restore saved states
  try {
    chrome.storage.local.get([AD_STORAGE_KEY, AMBIENT_PRO_KEY, 'ytaf_dyn_css'], (res) => {
      storageLoaded = true;
      try { chrome.storage?.local?.remove?.('ytaf_speed'); } catch (_) {}
      if (!res || chrome.runtime?.lastError) return;
      if (typeof res.ytaf_dyn_css === 'string') applyDynamicCss(res.ytaf_dyn_css);
      if (typeof res[AD_STORAGE_KEY] === 'boolean') {
        adBlockEnabled = res[AD_STORAGE_KEY];
        updateAdBtn();
      }
      if (typeof res[AMBIENT_PRO_KEY] === 'boolean') {
        ambientProEnabled = res[AMBIENT_PRO_KEY];
        updateAmbientProState();
      }
    });
  } catch (_) {
    storageLoaded = true;
  }

  let pipTimers = [];
  document.addEventListener('contextmenu', () => {
    if (!isPipSupported()) return;
    requestAnimationFrame(injectPipContextMenuItem);
    pipTimers.forEach((id) => clearTimeout(id));
    pipTimers = [50, 150].map((ms) => setTimeout(injectPipContextMenuItem, ms));
  }, { capture: true, passive: true });

  let shortsMenuTimers = [];
  function scheduleShortsMenuCheck() {
    if (!location.pathname.startsWith('/shorts')) return;
    requestAnimationFrame(injectShortsAmbientProItem);
    shortsMenuTimers.forEach((id) => clearTimeout(id));
    shortsMenuTimers = [50, 200].map((ms) => setTimeout(injectShortsAmbientProItem, ms));
  }
  document.addEventListener('click', scheduleShortsMenuCheck, { capture: true, passive: true });

  let settingsScanTimer = null;
  function resetSettingsToRoot() {
    const menu = document.querySelector('.ytp-settings-menu');
    if (!menu) return;
    const backBtn = menu.querySelector('.ytp-panel-back-button');
    if (backBtn && backBtn.offsetParent !== null) {
      try { backBtn.click(); } catch (_) {}
    }
  }

  document.addEventListener('click', (e) => {
    const target = e.target;
    const settingsBtn = target && typeof target.closest === 'function' ? target.closest('.ytp-settings-button') : null;
    if (settingsBtn) {
      // If user is clicking settings button to open settings, reset any lingering sub-panel back to root menu
      const isOpening = settingsBtn.getAttribute('aria-expanded') !== 'true';
      if (isOpening) {
        resetSettingsToRoot();
        setTimeout(resetSettingsToRoot, 20);
      }
      requestAnimationFrame(scanSettingsPanels);
      clearTimeout(settingsScanTimer);
      settingsScanTimer = setTimeout(scanSettingsPanels, 50);
    } else if (target && typeof target.closest === 'function' && target.closest('.ytp-settings-menu')) {
      requestAnimationFrame(scanSettingsPanels);
      clearTimeout(settingsScanTimer);
      settingsScanTimer = setTimeout(scanSettingsPanels, 50);
    }
  }, { capture: true, passive: true });

  const YTAF_NODE_CLASS_RE = /\bytaf-/;
  function getNodeClassStr(n) {
    if (!n || n.nodeType !== 1) return '';
    return typeof n.className === 'string' ? n.className : (n.getAttribute && n.getAttribute('class')) || '';
  }
  function isOwnMutation(m) {
    const targetEl = m.target && m.target.nodeType === 1 ? m.target : m.target?.parentElement;
    if (
      targetEl &&
      targetEl.closest &&
      targetEl.closest('.ytaf-toast, .ytaf-speed-panel-body, .ytaf-ambient-pro-item, .ytaf-ambient-pro-shorts-item, .ytaf-pip-item, .ytaf-shortcut-badge, .ytaf-cinema-backdrop')
    ) {
      return true;
    }
    const nodes = [...m.addedNodes, ...m.removedNodes];
    return nodes.length > 0 && nodes.every((n) => YTAF_NODE_CLASS_RE.test(getNodeClassStr(n)));
  }

  function isIgnoredMutation(m) {
    const targetEl = m.target && m.target.nodeType === 1 ? m.target : m.target?.parentElement;
    if (!targetEl || typeof targetEl.closest !== 'function') return false;
    return Boolean(targetEl.closest(
      'ytd-comments, #comments, yt-live-chat-renderer, ytd-live-chat-frame, #chatframe, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-live-chat"]'
    ));
  }

  function setupObserver() {
    const target = document.documentElement || document.body;
    if (target) {
      try {
        new MutationObserver((mutations) => {
          dismissEnforcementModal();
          if (mutations.every((m) => isOwnMutation(m) || isIgnoredMutation(m))) return;
          schedule();
        }).observe(target, {
          childList: true,
          subtree: true,
        });
      } catch (e) {
        console.warn('[YTAF] observer setup failed', e);
      }
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setupObserver, { once: true });
    }
  }
  setupObserver();

  document.addEventListener('DOMContentLoaded', scheduleMultiple, { passive: true });
  [
    'load',
    'popstate',
    'yt-navigate-start',
    'yt-navigate-finish',
    'yt-page-data-updated',
    'yt-player-updated',
    'spfdone',
  ].forEach((ev) => {
    window.addEventListener(ev, () => {
      toggleCinemaMode(false);
      scheduleMultiple();
    }, { passive: true });
    document.addEventListener(ev, scheduleMultiple, { passive: true });
  });

  // Periodic safety check to ensure controls are attached, ambient mode is active, and video is bound
  setInterval(() => {
    if (document.hidden) return;
    const isShorts = location.pathname.startsWith('/shorts');
    const isWatch = location.pathname.startsWith('/watch') || isShorts;
    const currentVideo = getVideo();
    if (isWatch || currentVideo) {
      if (!isShorts) {
        const player = getPlayer();
        const host = player
          ? (player.querySelector('.ytp-right-controls-left') || player.querySelector('.ytp-right-controls'))
          : null;
        if (host && (shotBtn.parentElement !== host || adBtn.parentElement !== host || host.firstElementChild !== shotBtn)) {
          inject();
        }
      }

      // Check if video instance changed (e.g. user scrolled to next Short)
      if (currentVideo && currentVideo !== boundVideo) {
        bindVideo();
      }

      if (ambientProEnabled && currentVideo && !currentVideo.paused && !currentVideo.ended && !ambientRaf) {
        startAmbientLoop();
      }

      if (isShorts) {
        injectShortsAmbientProItem();
      }
    }
  }, 500);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      scheduleMultiple();
    }
  }, { passive: true });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleMultiple, { once: true });
  } else {
    scheduleMultiple();
  }

  window.__ytafReady = true;
  try {
    const msgPromise = chrome.runtime.sendMessage({ type: 'ytaf-content-ready' });
    if (msgPromise && typeof msgPromise.catch === 'function') msgPromise.catch(() => {});
  } catch (_) {}
})();