# YouTube Advanced Features

A modern, lightweight, and high-performance browser extension that enhances your YouTube watching experience—featuring one-click high-resolution frame capture, precision playback speed controls (0.25x up to 5.0x), dynamic hardware-accelerated Ambient Mode Pro, and a multi-layered on-device ad & tracker blocker.

Compatible with all major Chromium-based browsers: **Google Chrome, Brave, Microsoft Edge, Opera, Vivaldi**.



### <a name="Features"></a> ⭐ Features

- **High-Resolution Video Frame Capture:**
  - Instantly capture exact video frames in full original resolution (`videoWidth` × `videoHeight`) as lossless PNG with a single click.
  - Quick hotkey support: Press `S` to instantly download the current frame, or `Shift + S` (or `Shift + Click` on the camera icon) to copy the frame directly to your system clipboard via the modern Clipboard API.
  - Automatically avoids capturing when typing in comment boxes, live chat, or search bars.
- **Precision Playback Speed Control (0.25x – 5.0x):**
  - Continuous precision speed slider with fine 0.05x micro-stepping and dedicated `-` / `+` incremental adjustment buttons.
  - 7 quick-access preset pills (`1.0x`, `1.25x`, `1.5x`, `2.0x`, `3.0x`, `4.0x`, `5.0x`) injected seamlessly into YouTube's native player settings menu.
  - Automatically persists your preferred playback speed across videos, page navigations, and browsing sessions via `chrome.storage.local`.
- **Vivid Ambient Mode PRO (Ambilight Glow):**
  - Supercharges YouTube's default ambient lighting with rich, dynamic color glow projected around the player container.
  - Powered by a hardware-accelerated 25 FPS HTML5 Canvas render loop optimized for near 0% CPU overhead.
  - Conveniently toggled via a custom "Ambient Mode PRO" switch inside the native YouTube player settings menu.
- **Multi-Layered On-Device Ad & Tracker Blocker:**
  - **Layer 1 (Declarative Net Request Engine):** High-speed, network-level blocking of video pre-rolls, mid-rolls, and analytics beacons (`rules/ads.json` and `rules/tracking.json`) without reading user data.
  - **Layer 2 (Cosmetic Hiding CSS):** Dynamic element-hiding CSS injected at `document_start` to cleanly eliminate ad banners, promos, and sponsored video units (`cosmetic.css`).
  - **Layer 3 (Main-World Player Response Sanitization):** Injected directly into the `MAIN` execution context (`main_world.js`) to intercept and sanitize initial player responses (`ytInitialPlayerResponse`) and Innertube API payloads before playback begins, neutralizing anti-adblock detection prompts.
  - **Layer 4 (Fast-Skip & Auto-Mute Safety Net):** Content-script watchdog that immediately mutes, fast-forwards, and automatically clicks "Skip Ad" if an ad stream ever slips through.
  - **One-Click Player Toggle:** Integrated skip/shield icon directly on the YouTube player control bar to toggle ad blocking ON or OFF at any moment.
- **Automated Daily Filter List Updates:**
  - Service worker background alarm automatically fetches and compiles public open-source filter lists (EasyList, AdGuard, GitHub) every 24 hours.
  - Intelligently extracts YouTube-specific rules, handles HTTP 304 caching, and safely integrates up to 20,000 dynamic network rules and cosmetic selectors.
- **Native-Look YouTube Tooltips & Shortcuts:**
  - Injected controls strictly adhere to YouTube's native player design system, displaying authentic dark tooltips, dynamic positions, and styled keyboard shortcut badges.
- **Toolbar Status Popup & Manual Update:**
  - Dedicated browser action popup displaying last filter update timestamp and an on-demand "Update now" button.
- **Picture-in-Picture Quick Access:**
  - Integrated Picture-in-Picture trigger seamlessly added to the player context menu.
- **100% Local & Zero External Telemetry:**
  - Operates completely client-side in browser memory with zero analytics, tracking beacons, or personal data collection.



### <a name="RepositoryStructure"></a> 📁 Repository Structure

```text
├── icons/             # Extension toolbar and player action icons (16px, 48px, 128px)
│   ├── icon16.png     # Active toolbar icon (16x16)
│   ├── icon16_gray.png# Inactive/disabled toolbar icon (16x16)
│   ├── icon48.png     # Medium display icon (48x48)
│   ├── icon48_gray.png# Inactive medium display icon (48x48)
│   ├── icon128.png    # High-resolution store and management icon (128x128)
│   └── icon128_gray.png# Inactive high-resolution icon (128x128)
│
├── rules/             # Bundled Declarative Net Request baseline rulesets
│   ├── ads.json       # YouTube network ad-blocking rules
│   └── tracking.json  # YouTube analytics and tracking-blocking rules
│
├── background.js      # Manifest V3 service worker (alarms, filter updater, DNR manager)
├── content.css        # Styles for player buttons, speed sliders, tooltips & toasts
├── content.js         # Core content script (frame capture, speed slider, Ambient Pro, player UI)
├── cosmetic.css       # Baseline cosmetic element-hiding CSS for YouTube ad elements
├── filter_engine.js   # Standalone ABP/AdGuard filter list parser & DNR converter engine
├── lists.json         # Open-source filter list subscriptions (EasyList, AdGuard, GitHub)
├── main_world.js      # MAIN world script (pre-render player response sanitization & anti-adblock bypass)
├── manifest.json      # Chromium Manifest V3 configuration & permission declarations
├── popup.css          # Styling for toolbar action popup
├── popup.html         # Toolbar action popup interface
├── popup.js           # Logic for filter status display and manual "Update now"
│
├── .gitignore         # Prevents tracking of build artifacts and OS temporary files
├── LICENSE            # Apache License 2.0
├── CHROMEWEBSTORE.md  # Chrome Developer Dashboard metadata, justifications & store descriptions
├── PRIVACY_POLICY.md  # Comprehensive bilingual privacy policy & on-device data handling rules
├── README.md          # Project documentation, architecture overview, and setup guide
└── SECURITY.md        # Security policy, multi-layered architecture disclosures & reporting
```



### <a name="InstallationUsage"></a> ⚙️ Installation & Usage

### <a name="ForChromiumBasedBrowsers"></a> 🌐 For Chromium-Based Browsers (Chrome, Brave, Edge, Opera, Vivaldi)

1. Open your Chromium-based browser and navigate to:
   - **Google Chrome / Brave / Opera / Vivaldi:** `chrome://extensions/`
   - **Microsoft Edge:** `edge://extensions/`

2. Enable **Developer mode** (toggle switch located in the top-right corner).

3. Click **Load unpacked**.

4. Select the project root directory containing `manifest.json`:

```text
Youtube Advanced Features/
├── icons/
├── rules/
├── background.js
├── content.css
├── content.js
├── cosmetic.css
├── filter_engine.js
├── lists.json
├── main_world.js
├── manifest.json
├── popup.css
├── popup.html
└── popup.js
```

5. The extension will be installed immediately and visible in your browser extensions toolbar.



### <a name="HowToUse"></a> 🖱️ How to Use

1. Navigate to any video on [youtube.com](https://www.youtube.com).
2. **Capture Video Frames:**
   - Click the **Camera** icon located in the player control bar (next to the volume control), or press `S` on your keyboard.
   - The current frame will download immediately as a high-resolution PNG file (`YouTube_[Title]_[Timestamp].png`).
   - Hold `Shift` while clicking the camera icon (or press `Shift + S`) to copy the frame directly to your clipboard.
3. **Control Playback Speed:**
   - Click the YouTube player **Settings** (gear icon) and select **Playback speed**.
   - Use the precision speed slider or the `-` / `+` step buttons to adjust speed between 0.25x and 5.0x in 0.05x increments.
   - Alternatively, click any of the preset pills (`1.0x`, `1.25x`, `1.5x`, `2.0x`, `3.0x`, `4.0x`, `5.0x`) for instant adjustment.
4. **Activate Ambient Mode PRO:**
   - Open player **Settings** (gear icon) and toggle **Ambient Mode PRO**.
   - Enjoy vibrant, dynamically updating ambilight glow around the video container.
5. **Toggle Ad Blocker:**
   - Click the **Skip/Shield** button on the bottom control bar to toggle ad blocking on or off at any time.
   - A player toast will confirm the new status ("Ad blocker is on" / "Ad blocker is off").
6. **Check or Trigger Filter Updates:**
   - Click the **YouTube Advanced Features** icon in your browser toolbar to open the popup.
   - View when filter rules were last updated, or click **Update now** to fetch the freshest rules immediately.



### <a name="Privacy & Safety"></a> 🛡️ Privacy & Safety

- **100% Local Processing:** All frame capturing, canvas rendering, speed management, and ad filtering operations occur strictly within your browser's local memory. No screenshot data, video history, or personal browsing metrics are ever transmitted to external servers.
- **No Remote Code Execution:** Complies strictly with Manifest V3 policies. Filter list updates download declarative text rules only—no executable scripts or remote code are ever fetched or evaluated.
- **Zero Third-Party Telemetry:** Contains zero analytics beacons, tracking cookies, or commercial user monitoring scripts.

> [!NOTE]
> Filter list updates only download public text rule definitions from trusted open-source repositories (EasyList, AdGuard, GitHub). These rules are parsed locally by `filter_engine.js` into standard declarative net request rules and CSS selectors.

> [!WARNING]
> Frame capture resolution is determined by the active playback stream resolution (e.g., 1080p, 1440p, 4K). For the highest quality screenshot, make sure video playback quality is set to maximum before capturing.



### <a name="Copyright©2026"></a> Copyright © 2026

Thank you for engaging with us. For inquiries or collaboration, please contact:  
hamzabellouchcontact@gmail.com

Stay connected and follow us on:  
[WhatsApp](https://whatsapp.com/channel/0029Vb7MArw0LKZMpjjqOk2P) | [Facebook](https://facebook.com/hamzabellouch1) | [Instagram](https://instagram.com/hamzabellouch0) | [Twitter](https://twitter.com/hamzabellouch0) | [Telegram](https://t.me/hammzabellouch) | [LinkedIn](https://www.linkedin.com/in/hamzabellouch)
