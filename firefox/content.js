(() => {
  'use strict';
  if (window.__ytafInjected) return;
  window.__ytafInjected = true;
  window.__ytafReady = true;
  window.__ytafContentInjected = true;

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  const MIN_SPEED = 0.25;
  const MAX_SPEED = 5.0;
  const STEP_SPEED = 0.05;
  const PRESETS = [1.0, 1.25, 1.5, 2.0, 3.0, 4.0, 5.0];
  const STORAGE_KEY = 'ytaf_speed';
  const AD_STORAGE_KEY = 'ytaf_skipAds';
  const AMBIENT_PRO_KEY = 'ytaf_ambientPro';

  let savedSpeed = null;
  let boundVideo = null;
  let ambientProEnabled = false;
  let ambientCanvas = null;
  let ambientCtx = null;
  let ambientRaf = null;
  let lastAmbientDraw = 0;

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  const getPlayer = () => {
    if (location.pathname.startsWith('/shorts')) {
      const activeReel =
        document.querySelector('ytd-reel-video-renderer[is-active]') ||
        document.querySelector('ytd-reel-video-renderer');
      if (activeReel) {
        const p =
          activeReel.querySelector('#player-container') ||
          activeReel.querySelector('.player-container') ||
          activeReel.querySelector('#shorts-player') ||
          activeReel.querySelector('.html5-video-player');
        if (p) return p;
      }
    }
    return (
      document.getElementById('movie_player') ||
      document.querySelector('.html5-video-player')
    );
  };

  const getVideo = () => {
    if (location.pathname.startsWith('/shorts')) {
      const activeReel =
        document.querySelector('ytd-reel-video-renderer[is-active]') ||
        document.querySelector('ytd-reel-video-renderer');
      if (activeReel) {
        const v = activeReel.querySelector('video');
        if (v) return v;
      }
      const shortsVideos = Array.from(
        document.querySelectorAll('ytd-shorts video, ytd-reel-video-renderer video')
      );
      const playing = shortsVideos.find((v) => !v.paused && !v.ended);
      if (playing) return playing;
      if (shortsVideos.length > 0) return shortsVideos[0];
    }
    return (
      document.querySelector('video.html5-main-video') ||
      document.querySelector('video')
    );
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

  function svgIcon(pathData) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(path);
    return svg;
  }

  const CAMERA_PATH =
    'M20 5h-3.17L15 3H9L7.17 5H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 14H4V7h4.05l1.83-2h4.24l1.83 2H20v12zM12 9c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm0 6c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z';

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

  window.addEventListener('resize', () => {
    cachedNativeTooltipTop = null;
  });

  function observeTooltip(tooltip) {
    if (!tooltip || tooltip.__ytafObserved) return;
    tooltip.__ytafObserved = true;
    const mo = new MutationObserver(() => {
      if (!activeTooltipBtn && tooltip.style.top && tooltip.style.display !== 'none') {
        cachedNativeTooltipTop = tooltip.style.top;
      }
      // If YouTube scrubber preview is triggered, guarantee bg and edu are never suppressed
      if (tooltip.classList.contains('ytp-preview')) {
        const bg = tooltip.querySelector('.ytp-tooltip-bg');
        if (bg && bg.style.display === 'none') bg.style.display = '';
        const edu = tooltip.querySelector('.ytp-tooltip-edu');
        if (edu && edu.style.display === 'none') edu.style.display = '';
      }
    });
    mo.observe(tooltip, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  function getPlayerTooltip(player) {
    // Remove any leftover dedicated element from previous session
    player.querySelectorAll('.ytaf-tooltip').forEach((el) => el.remove());

    let tip = player.querySelector('.ytp-tooltip');
    if (!tip) {
      tip = el('div', 'ytp-tooltip ytp-bottom ytaf-tooltip');
      const wrap = el('div', 'ytp-tooltip-text-wrapper');
      const txt = el('span', 'ytp-tooltip-text');
      wrap.appendChild(txt);
      tip.appendChild(wrap);
      player.appendChild(tip);
    }
    observeTooltip(tip);
    return tip;
  }

  function showButtonTooltip(btn, getText) {
    const player = getPlayer();
    if (!player) return;
    const tooltip = getPlayerTooltip(player);
    if (!tooltip) return;

    activeTooltipBtn = btn;
    const data = typeof getText === 'function' ? getText() : getText;
    const textStr = typeof data === 'string' ? data : (data && data.text) || '';
    const shortcutStr = (data && data.shortcut) || '';

    // Reset preview / scrubber storyboard states
    tooltip.classList.remove('ytp-preview', 'ytp-has-duration');
    tooltip.classList.add('ytp-bottom');

    const bg = tooltip.querySelector('.ytp-tooltip-bg');
    if (bg) bg.style.display = 'none';
    const title = tooltip.querySelector('.ytp-tooltip-title');
    if (title) title.textContent = '';
    const edu = tooltip.querySelector('.ytp-tooltip-edu');
    if (edu) edu.style.display = 'none';

    let wrap = tooltip.querySelector('.ytp-tooltip-text-wrapper');
    if (!wrap) {
      wrap = el('div', 'ytp-tooltip-text-wrapper');
      tooltip.appendChild(wrap);
    }

    let textSpan = tooltip.querySelector('.ytp-tooltip-text');
    if (!textSpan) {
      textSpan = el('span', 'ytp-tooltip-text');
      wrap.appendChild(textSpan);
    }
    textSpan.textContent = textStr;

    // Temporarily hide native YouTube shortcut element if present
    const nativeShortcut = tooltip.querySelector('.ytp-tooltip-keyboard-shortcut');
    if (nativeShortcut) {
      nativeShortcut.style.display = 'none';
    }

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

    // Clear scrubber dimensions
    tooltip.style.width = 'auto';
    tooltip.style.height = 'auto';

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
    if (cachedNativeTooltipTop) {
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
    const tooltip = player.querySelector('.ytp-tooltip');
    if (!tooltip) return;
    tooltip.style.display = 'none';
    tooltip.setAttribute('aria-hidden', 'true');

    // Restore native preview and storyboard elements so timeline scrubber works 100%
    const bg = tooltip.querySelector('.ytp-tooltip-bg');
    if (bg) bg.style.display = '';
    const edu = tooltip.querySelector('.ytp-tooltip-edu');
    if (edu) edu.style.display = '';
    tooltip.style.width = '';
    tooltip.style.height = '';

    const ytafBadge = tooltip.querySelector('.ytaf-shortcut-badge');
    if (ytafBadge) {
      ytafBadge.remove();
    }
    const textSpan = tooltip.querySelector('.ytp-tooltip-text');
    if (textSpan) {
      textSpan.style.display = '';
      textSpan.style.alignItems = '';
      textSpan.style.whiteSpace = '';
    }
    const nativeShortcut = tooltip.querySelector('.ytp-tooltip-keyboard-shortcut');
    if (nativeShortcut) {
      nativeShortcut.style.display = '';
    }
  }

  function bindTooltip(btn, getText) {
    btn.addEventListener('mouseenter', () => showButtonTooltip(btn, getText));
    btn.addEventListener('mouseleave', () => hideButtonTooltip(btn));
    btn.addEventListener('focus', () => showButtonTooltip(btn, getText));
    btn.addEventListener('blur', () => hideButtonTooltip(btn));
  }

  // ------------------------------------------------------------------
  // Feature 1: save the current frame
  // ------------------------------------------------------------------
  function buildFileName(video) {
    const title =
      (document.title || 'youtube')
        .replace(/^\(\d+\)\s*/, '')
        .replace(/ - YouTube$/, '')
        .replace(/[\\/:*?"<>|]+/g, '')
        .trim()
        .slice(0, 80) || 'youtube';
    const t = Math.floor(video.currentTime || 0);
    const stamp = `${pad(Math.floor(t / 3600))}-${pad(Math.floor((t % 3600) / 60))}-${pad(t % 60)}`;
    return `${title} [${stamp}].png`;
  }

  function captureFrame(copyToClipboard) {
    const video = getVideo();
    if (!video || !video.videoWidth) {
      toast('No video frame available');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

      if (copyToClipboard) {
        const itemPromise = new Promise((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Canvas toBlob failed'));
          }, 'image/png');
        });
        navigator.clipboard.write([new ClipboardItem({ 'image/png': itemPromise })])
          .then(() => toast('Frame copied to clipboard'))
          .catch((err) => {
            console.warn('[YTAF] clipboard failed', err);
            toast('Copy failed');
          });
        return;
      }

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
        toast('Frame saved');
      }, 'image/png');
    } catch (err) {
      console.warn('[YTAF] capture failed', err);
      toast('Could not capture frame');
    }
  }

  const shotBtn = el('button', 'ytp-button ytaf-btn ytaf-shot-btn');
  shotBtn.type = 'button';
  shotBtn.setAttribute('aria-label', 'Save frame (shortcut S, Shift+click: copy to clipboard)');
  shotBtn.appendChild(svgIcon(CAMERA_PATH));

  function isTyping(e) {
    const target = e.target;
    if (!target) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    if (target.closest && target.closest('input, textarea, select, [contenteditable="true"], ytd-searchbox, ytd-commentbox, yt-live-chat-renderer')) {
      return true;
    }
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
      return true;
    }
    return false;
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

  // Global hotkey 'S' to capture frame (Shift+S copies to clipboard)
  window.addEventListener(
    'keydown',
    (e) => {
      if (isTyping(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 's' || e.key === 'S') {
        const video = getVideo();
        if (!video) return;
        e.preventDefault();
        e.stopPropagation();
        captureFrame(e.shiftKey);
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

  function setSpeed(value, persist = true) {
    const v = round2(clamp(value));
    savedSpeed = v;
    const video = getVideo();
    if (video) video.playbackRate = v;
    updateUI(v);
    if (persist) {
      try {
        chrome.storage.local.set({ [STORAGE_KEY]: v });
      } catch (_) {
        /* ignore */
      }
    }
  }

  function enhanceSpeedPanel(panel) {
    if (!panel) return;
    const titleEl = panel.querySelector('.ytp-panel-title');
    if (!titleEl || !isSpeedText(titleEl.textContent)) return;

    if (panel.querySelector('.ytaf-speed-panel-body')) {
      const video = getVideo();
      updateUI(video ? video.playbackRate : savedSpeed || 1);
      return;
    }

    Array.from(panel.children).forEach((child) => {
      if (!child.classList.contains('ytp-panel-header')) {
        child.style.display = 'none';
      }
    });

    const video = getVideo();
    const currentRate = round2(clamp(video ? video.playbackRate : savedSpeed || 1));

    const body = el('div', 'ytaf-speed-panel-body');

    ['click', 'dblclick', 'mousedown', 'pointerdown', 'keydown', 'wheel'].forEach((type) =>
      body.addEventListener(type, (e) => e.stopPropagation())
    );

    const readout = el('div', 'ytaf-speed-readout', `${currentRate.toFixed(2)}x`);

    const sliderRow = el('div', 'ytaf-speed-slider-row');
    const minusBtn = el('button', 'ytaf-speed-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', 'Decrease playback speed');
    minusBtn.addEventListener('click', () => {
      const v = getVideo();
      const base = v ? v.playbackRate : savedSpeed || 1;
      setSpeed(base - STEP_SPEED);
    });

    const range = el('input', 'ytaf-speed-range');
    range.type = 'range';
    range.min = String(MIN_SPEED);
    range.max = String(MAX_SPEED);
    range.step = String(STEP_SPEED);
    range.value = String(currentRate);
    range.addEventListener('input', () => setSpeed(parseFloat(range.value), false));
    range.addEventListener('change', () => setSpeed(parseFloat(range.value), true));

    const plusBtn = el('button', 'ytaf-speed-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', 'Increase playback speed');
    plusBtn.addEventListener('click', () => {
      const v = getVideo();
      const base = v ? v.playbackRate : savedSpeed || 1;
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

    const menu = panel.closest('.ytp-settings-menu');
    if (menu) {
      menu.style.minWidth = '348px';
      menu.style.minHeight = '216px';
    }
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

  function ensureAmbientCanvas() {
    const isShorts = location.pathname.startsWith('/shorts');
    let host = null;
    let isDedicatedCinematic = false;

    if (isShorts) {
      const video = getVideo();
      const activeReel =
        (video && video.closest('ytd-reel-video-renderer')) ||
        document.querySelector('ytd-reel-video-renderer[is-active]') ||
        document.querySelector('ytd-reel-video-renderer');

      if (activeReel) {
        const cinematic =
          activeReel.querySelector('#shorts-cinematic-container') ||
          activeReel.querySelector('#cinematic-container') ||
          activeReel.querySelector('#cinematics') ||
          document.getElementById('shorts-cinematic-container') ||
          document.getElementById('cinematic-container');

        if (cinematic) {
          host = cinematic;
          isDedicatedCinematic = true;
        } else {
          host = activeReel.querySelector('#container') || activeReel;
        }
      }
    }

    if (!host) {
      const player = getPlayer();
      if (!player) return null;
      const cinematic = document.getElementById('cinematic-container');
      const playerOuter = document.getElementById('player-container-outer');
      const playerInner = document.getElementById('player-container-inner');
      if (cinematic) {
        host = cinematic;
        isDedicatedCinematic = true;
      } else {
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

      mountAmbientCanvas(host, isShorts, isDedicatedCinematic);
    } else if (ambientCanvas.parentElement !== host) {
      mountAmbientCanvas(host, isShorts, isDedicatedCinematic);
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

    const video = getVideo();
    const canvas = ensureAmbientCanvas();
    if (!video || !canvas || !ambientCtx) {
      stopAmbientLoop();
      return;
    }

    if (video.paused || video.ended) {
      stopAmbientLoop();
      return;
    }

    // Schedule next frame while video is in playing state (even if temporarily buffering)
    ambientRaf = requestAnimationFrame(renderAmbientLoop);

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

    // ~25 FPS is smooth for ambient light while keeping CPU usage near 0%
    if (ts - lastAmbientDraw < 40) return;
    lastAmbientDraw = ts;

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
      const canvas = ensureAmbientCanvas();
      if (canvas) {
        canvas.classList.add('active');
        const video = getVideo();
        if (video && video.videoWidth && ambientCtx) {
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
    try {
      chrome.storage.local.set({ [AMBIENT_PRO_KEY]: ambientProEnabled });
    } catch (_) {
      /* ignore */
    }
  }

  function injectAmbientProMenuItem() {
    const menus = document.querySelectorAll('.ytp-settings-menu .ytp-panel-menu');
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

  function findShortsNativeAmbientRow() {
    // 1. Gather all listboxes or item containers inside open popup renderers
    const containers = Array.from(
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

    for (const container of containers) {
      const listbox =
        container.querySelector('tp-yt-paper-listbox, #items') ||
        (container.tagName && container.tagName.toLowerCase().includes('listbox') ? container : null);
      const targetParent = listbox || container;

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
      const cleanChildren = Array.from(targetParent.children || []).filter(
        (c) => !c.classList.contains('ytaf-ambient-pro-shorts-item')
      );
      for (const child of cleanChildren) {
        const txt = (child.innerText || child.textContent || '').trim();
        if (isAmbientText(txt)) {
          return child;
        }
      }

      // Strategy 4: Fallback to Row 3 (index 2) if first rows match standard Shorts menu
      if (cleanChildren.length >= 3) {
        const firstTwoText = (cleanChildren[0].textContent + ' ' + cleanChildren[1].textContent).toLowerCase();
        if (
          firstTwoText.includes('description') ||
          firstTwoText.includes('playlist') ||
          firstTwoText.includes('وصف') ||
          firstTwoText.includes('قائمة')
        ) {
          return cleanChildren[2];
        }
      }
    }

    return null;
  }

  function injectShortsAmbientProItem() {
    const nativeRow = findShortsNativeAmbientRow();
    if (!nativeRow) return;

    const parentList = nativeRow.parentElement;
    if (!parentList) return;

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
  }

  function scanSettingsPanels() {
    const menu = document.querySelector('.ytp-settings-menu');
    if (!menu || menu.style.display === 'none' || menu.offsetParent === null) return;
    menu.querySelectorAll('.ytp-panel').forEach(enhanceSpeedPanel);
    injectAmbientProMenuItem();
  }

  // ------------------------------------------------------------------
  // Feature 2.8: Picture-in-Picture right-click context menu
  // ------------------------------------------------------------------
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
    item.append(iconWrap, labelWrap);

    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();

      const menu = item.closest('.ytp-popup') || item.closest('.ytp-contextmenu');
      if (menu) menu.style.display = 'none';

      const video = getVideo();
      if (!video) return;

      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (document.pictureInPictureEnabled) {
          await video.requestPictureInPicture();
        }
      } catch (err) {
        console.warn('[YTAF] PiP failed', err);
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
    try {
      chrome.storage.local.set({ [AD_STORAGE_KEY]: adBlockEnabled });
    } catch (_) {
      /* ignore */
    }
  });

  // ------------------------------------------------------------------
  // Feature 2.2: Audio / Mute persistence and un-mute protection
  // ------------------------------------------------------------------
  function isUserPreferenceMuted() {
    try {
      const raw = localStorage.getItem('yt-player-volume');
      if (raw) {
        const parsed = JSON.parse(raw);
        const data = typeof parsed.data === 'string' ? JSON.parse(parsed.data) : parsed.data;
        if (data && typeof data.muted === 'boolean') {
          return data.muted;
        }
      }
    } catch (_) {}
    return false;
  }

  function restoreAudioIfNeeded() {
    if (isUserPreferenceMuted()) return;

    const v = getVideo();
    if (v && v.muted) {
      v.muted = false;
    }

    const player = getPlayer();
    if (player && typeof player.unMute === 'function') {
      try {
        if (typeof player.isMuted === 'function' && player.isMuted()) {
          player.unMute();
        }
      } catch (_) {}
    }
  }

  // ------------------------------------------------------------------
  // Video binding
  // ------------------------------------------------------------------
  function bindVideo() {
    const v = getVideo();
    if (!v) return;
    if (v === boundVideo) {
      if (ambientProEnabled && !v.paused && !v.ended && !ambientRaf) {
        startAmbientLoop();
      }
      return;
    }
    boundVideo = v;

    const apply = () => {
      if (savedSpeed !== null && Math.abs(v.playbackRate - savedSpeed) > 0.001) {
        v.playbackRate = savedSpeed;
      }
      updateAmbientProState();
    };
    v.addEventListener('loadedmetadata', () => {
      apply();
      restoreAudioIfNeeded();
      schedule();
    });
    v.addEventListener('loadeddata', () => {
      apply();
      restoreAudioIfNeeded();
      schedule();
    });
    v.addEventListener('canplay', () => {
      if (ambientProEnabled && !v.paused && !ambientRaf) {
        startAmbientLoop();
      }
    });
    v.addEventListener('play', () => {
      updateAmbientProState();
      startAmbientLoop();
      restoreAudioIfNeeded();
      schedule();
    });
    v.addEventListener('playing', () => {
      updateAmbientProState();
      startAmbientLoop();
      restoreAudioIfNeeded();
    });
    v.addEventListener('timeupdate', () => {
      if (ambientProEnabled && !ambientRaf && !v.paused && !v.ended) {
        startAmbientLoop();
      }
    });
    v.addEventListener('pause', stopAmbientLoop);
    v.addEventListener('ended', stopAmbientLoop);
    v.addEventListener('ratechange', () => {
      const rate = round2(clamp(v.playbackRate));
      if (savedSpeed === null || Math.abs(rate - savedSpeed) > 0.001) {
        savedSpeed = rate;
        try {
          chrome.storage.local.set({ [STORAGE_KEY]: savedSpeed });
        } catch (_) {}
      }
      updateUI(v.playbackRate);
    });

    apply();
    restoreAudioIfNeeded();
    updateUI(v.playbackRate);
  }

  // ------------------------------------------------------------------
  // Injection into the YouTube control bar
  // ------------------------------------------------------------------
  function inject() {
    const host =
      document.querySelector('.ytp-right-controls-left') ||
      document.querySelector('.ytp-right-controls');

    if (host) {
      // Remove any duplicate or stray buttons from previous injections
      host.querySelectorAll('.ytaf-shot-btn').forEach((btn) => {
        if (btn !== shotBtn) btn.remove();
      });
      host.querySelectorAll('.ytaf-ad-btn').forEach((btn) => {
        if (btn !== adBtn) btn.remove();
      });

      if (shotBtn.parentElement !== host || adBtn.parentElement !== host || host.firstElementChild !== shotBtn) {
        host.prepend(adBtn);
        host.prepend(shotBtn);
      }
    }
    bindVideo();
    scanSettingsPanels();
    injectShortsAmbientProItem();
    injectPipContextMenuItem();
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

  function scheduleMultiple() {
    schedule();
    restoreAudioIfNeeded();
    updateAmbientProState();
    [40, 120, 250, 500, 1000, 1800].forEach((delay) => setTimeout(() => {
      schedule();
      restoreAudioIfNeeded();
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
    chrome.storage.local.get([STORAGE_KEY, AD_STORAGE_KEY, AMBIENT_PRO_KEY, 'ytaf_dyn_css'], (res) => {
      if (!res) return;
      if (typeof res.ytaf_dyn_css === 'string') applyDynamicCss(res.ytaf_dyn_css);
      if (typeof res[STORAGE_KEY] === 'number') {
        savedSpeed = clamp(res[STORAGE_KEY]);
        const video = getVideo();
        if (video) video.playbackRate = savedSpeed;
        updateUI(savedSpeed);
      }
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
    /* ignore */
  }

  document.addEventListener('contextmenu', () => {
    requestAnimationFrame(injectPipContextMenuItem);
    setTimeout(injectPipContextMenuItem, 50);
    setTimeout(injectPipContextMenuItem, 150);
  }, { capture: true, passive: true });

  ['click', 'pointerdown', 'mousedown', 'keydown'].forEach((evType) => {
    document.addEventListener(evType, () => {
      requestAnimationFrame(injectShortsAmbientProItem);
      [15, 45, 90, 180, 320, 600, 1000].forEach((ms) => setTimeout(injectShortsAmbientProItem, ms));
    }, { capture: true, passive: true });
  });

  function setupObserver() {
    const target = document.documentElement || document.body;
    if (target) {
      try {
        new MutationObserver(schedule).observe(target, {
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

  const events = [
    'DOMContentLoaded',
    'load',
    'yt-navigate-start',
    'yt-navigate-finish',
    'yt-page-data-updated',
    'yt-player-updated',
    'spfdone',
    'transitionend',
  ];
  events.forEach((ev) => {
    window.addEventListener(ev, scheduleMultiple, { passive: true });
    document.addEventListener(ev, scheduleMultiple, { passive: true });
  });

  // Periodic safety check to ensure controls are attached, ambient mode is active, and audio is preserved
  setInterval(() => {
    const isWatch = location.pathname.startsWith('/watch') || location.pathname.startsWith('/shorts');
    const hasVideo = Boolean(document.querySelector('video'));
    if (isWatch || hasVideo) {
      const host =
        document.querySelector('.ytp-right-controls-left') ||
        document.querySelector('.ytp-right-controls');
      if (host && (shotBtn.parentElement !== host || adBtn.parentElement !== host || host.firstElementChild !== shotBtn)) {
        inject();
      }
      restoreAudioIfNeeded();

      // Check if video instance changed (e.g. user scrolled to next Short)
      const currentVideo = getVideo();
      if (currentVideo && currentVideo !== boundVideo) {
        bindVideo();
      }

      if (ambientProEnabled) {
        const v = getVideo();
        if (v && !v.paused && !v.ended && !ambientRaf) {
          startAmbientLoop();
        }
      }

      injectShortsAmbientProItem();
    }
  }, 500);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleMultiple, { once: true });
  } else {
    scheduleMultiple();
  }

  window.__ytafReady = true;
  try {
    chrome.runtime.sendMessage({ type: 'ytaf-content-ready' });
  } catch (_) {}
})();