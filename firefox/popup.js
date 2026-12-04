const $ = (id) => document.getElementById(id);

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

async function checkSiteStatus() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const isYT = tab && isYouTubeUrl(tab.url);
    const body = document.body;
    const logo = $('logo');
    const updateBtn = $('update');

    if (!isYT) {
      body.classList.add('inactive');
      if (logo) logo.src = 'icons/icon48_gray.png';
      if (updateBtn) {
        updateBtn.disabled = false;
        updateBtn.title = '';
      }
    } else {
      body.classList.remove('inactive');
      if (logo) logo.src = 'icons/icon48.png';
      if (updateBtn) {
        updateBtn.disabled = false;
        updateBtn.title = '';
      }
    }
  } catch (_) {}
}

function ago(ts) {
  if (!ts) return 'never';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

async function render() {
  try {
    await checkSiteStatus();
    const r = await chrome.storage.local.get(['ytaf_update_status']);
    const s = r && r.ytaf_update_status;
    const lastEl = $('last');
    if (lastEl) lastEl.textContent = s ? ago(s.lastSuccess) : 'never';
  } catch (_) {}
}

const adblockToggle = $('adblock-toggle');
if (adblockToggle) {
  chrome.storage.local.get(['ytaf_skipAds'], (res) => {
    adblockToggle.checked = res.ytaf_skipAds !== false;
  });
  adblockToggle.addEventListener('change', () => {
    chrome.storage.local.set({ ytaf_skipAds: adblockToggle.checked });
  });
}

function createStatusIcon(ok) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (ok) {
    const poly = document.createElementNS(ns, 'polyline');
    poly.setAttribute('points', '20 6 9 17 4 12');
    svg.appendChild(poly);
  } else {
    const l1 = document.createElementNS(ns, 'line');
    l1.setAttribute('x1', '18'); l1.setAttribute('y1', '6');
    l1.setAttribute('x2', '6');  l1.setAttribute('y2', '18');
    const l2 = document.createElementNS(ns, 'line');
    l2.setAttribute('x1', '6');  l2.setAttribute('y1', '6');
    l2.setAttribute('x2', '18'); l2.setAttribute('y2', '18');
    svg.appendChild(l1);
    svg.appendChild(l2);
  }
  return svg;
}

const updateBtn = $('update');
if (updateBtn) {
  updateBtn.addEventListener('click', async () => {
    if (updateBtn.disabled) return;
    updateBtn.disabled = true;
    updateBtn.textContent = 'Updating...';
    let ok = false;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'update-now' });
      ok = Boolean(res && res.ok);
    } catch (_) {
      ok = false;
    }
    updateBtn.replaceChildren(
      document.createTextNode(ok ? 'Updated' : 'Update failed'),
      createStatusIcon(ok)
    );
    await render();
    setTimeout(() => {
      updateBtn.textContent = 'Update now';
      updateBtn.disabled = false;
    }, 2000);
  });
}

render();
