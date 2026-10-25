const $ = (id) => document.getElementById(id);

function isYouTubeUrl(url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname;
    return host === 'youtube.com' || host.endsWith('.youtube.com');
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
        updateBtn.disabled = true;
        updateBtn.title = 'Inactive on this site';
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
  await checkSiteStatus();
  const r = await chrome.storage.local.get(['ytaf_update_status']);
  const s = r.ytaf_update_status;
  const lastEl = $('last');
  if (lastEl) lastEl.textContent = s ? ago(s.lastSuccess) : 'never';
}

const updateBtn = $('update');
if (updateBtn) {
  updateBtn.addEventListener('click', async () => {
    updateBtn.disabled = true;
    updateBtn.textContent = 'Updating...';
    try {
      await chrome.runtime.sendMessage({ type: 'update-now' });
    } catch (_) { /* ignore */ }
    updateBtn.disabled = false;
    updateBtn.textContent = 'Update now';
    render();
  });
}

render();
