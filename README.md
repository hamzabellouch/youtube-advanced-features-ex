# YouTube Advanced Features

A modern, lightweight, and high-performance browser extension that enhances your YouTube watching experience—featuring one-click high-resolution frame capture, precision playback speed controls (0.25x up to 5.0x), dynamic hardware-accelerated Ambient Mode Pro, and a multi-layered on-device ad & tracker blocker.

<img width="2752" height="1536" alt="youtube-advanced-features" src="https://github.com/user-attachments/assets/9ed2517e-d3b6-4dbe-9437-3bf99c1323ba" />


Compatible with all major Chromium-based browsers (**Google Chrome, Brave, Microsoft Edge, Opera, Vivaldi**) and **Mozilla Firefox** (and Gecko-based browsers).



### <a name="Features"></a> ⭐ Features

- **High-Resolution Video Frame Capture:**
  - Instantly capture exact video frames in full original resolution (`videoWidth` × `videoHeight`) as lossless PNG with a single click.
  - Quick hotkey support: Press `S` to instantly download the current frame, or `Shift + S` (or `Shift + Click` on the camera icon) to copy the frame directly to your system clipboard via the modern Clipboard API.
  - Automatically avoids capturing when typing in comment boxes, live chat, or search bars.
- **Precision Playback Speed Control (0.25x – 5.0x):**
  - Continuous precision speed slider with fine 0.05x micro-stepping and dedicated `-` / `+` incremental adjustment buttons.
  - 7 quick-access preset pills (`1.0x`, `1.25x`, `1.5x`, `2.0x`, `3.0x`, `4.0x`, `5.0x`) injected seamlessly into YouTube's native player settings menu.
- **Vivid Ambient Mode PRO (Ambilight Glow) for Videos & Shorts:**
  - Supercharges YouTube's default ambient lighting with rich, dynamic color glow projected around both standard videos and vertical YouTube Shorts feeds.
  - Powered by a hardware-accelerated 25 FPS HTML5 Canvas render loop dynamically adapting aspect ratio (16:9 for videos, 9:16 for Shorts) with near 0% CPU overhead.
  - Seamlessly toggled via an "Ambient Mode PRO" switch directly inside the native YouTube player settings menu and the YouTube Shorts 3-dots action menu.
- **Multi-Layered On-Device Ad & Tracker Blocker:**
  - **Layer 1 (Declarative Net Request Engine):** High-speed, network-level blocking of video pre-rolls, mid-rolls, and analytics beacons (`rules/ads.json` and `rules/tracking.json`) without reading user data.
  - **Layer 2 (Cosmetic Hiding CSS):** Pure CSS injected at `document_start` (`cosmetic.css`) and daily-updated compiled dynamic rules to cleanly eliminate ad banners, promos, and sponsored video units.
  - **Layer 3 (Main-World Player Response Sanitization):** Injected directly into the `MAIN` execution context (`main_world.js`) to intercept and sanitize initial player responses (`ytInitialPlayerResponse`) and Innertube API payloads before playback begins, neutralizing anti-adblock detection prompts.
  - **One-Click Player Toggle:** Integrated skip/shield icon directly on the YouTube player control bar to toggle ad blocking ON or OFF at any moment.
- **Automated Hourly Filter List Updates:**
  - Service worker background alarm automatically fetches and compiles public open-source filter lists (EasyList, AdGuard, GitHub) every hour.
  - Intelligently extracts YouTube-specific rules, handles HTTP 304 caching, and safely integrates up to 20,000 dynamic network rules and cosmetic selectors.
- **Native-Look YouTube Tooltips & Shortcuts:**
  - Injected controls strictly adhere to YouTube's native player design system, displaying authentic dark tooltips, dynamic positions, and styled keyboard shortcut badges.
- **Toolbar Status Popup & Manual Update:**
  - Dedicated browser action popup displaying last filter update timestamp and an on-demand "Update now" button.
- **Picture-in-Picture Quick Access:**
  - Integrated Picture-in-Picture trigger seamlessly added to the player context menu.
- **Optional Premium Logo (Cosmetic):**
  - An optional cosmetic toggle in the extension popup allowing users to customize YouTube's topbar logo with a clean Premium-styled badge (disabled by default).
- **100% Local & Zero External Telemetry:**
  - Operates completely client-side in browser memory with zero analytics, tracking beacons, or personal data collection.



### <a name="RepositoryStructure"></a> 📁 Repository Structure

```text
├── chromium/          # Extension package for Chromium browsers (Chrome, Brave, Edge, Opera, Vivaldi)
│   ├── icons/         # Extension toolbar and player action icons (16px, 48px, 128px)
│   ├── rules/         # Declarative Net Request baseline rulesets (ads.json, tracking.json)
│   ├── background.js  # Service worker (alarms, filter updater, DNR manager)
│   ├── content.css    # Styles for player buttons, speed sliders, tooltips & toasts
│   ├── content.js     # Core content script (frame capture, speed slider, Ambient Pro, player UI)
│   ├── cosmetic.css   # Baseline cosmetic element-hiding CSS for YouTube ad elements
│   ├── filter_engine.js # Filter list parser & DNR converter engine
│   ├── lists.json     # Filter list subscriptions (EasyList, AdGuard, GitHub)
│   ├── main_world.js  # MAIN world script (pre-render player response sanitization)
│   ├── manifest.json  # Chromium Manifest V3 configuration (Service Worker)
│   ├── popup.css      # Styling for toolbar action popup
│   ├── popup.html     # Toolbar action popup interface
│   └── popup.js       # Filter status display and manual "Update now"
│
├── firefox/           # Extension package for Mozilla Firefox & Gecko-based browsers
│   ├── icons/         # Extension toolbar and player action icons (16px, 48px, 128px)
│   ├── rules/         # Declarative Net Request baseline rulesets (ads.json, tracking.json)
│   ├── background.js  # Background script (alarms, filter updater, DNR manager)
│   ├── content.css    # Styles for player buttons, speed sliders, tooltips & toasts
│   ├── content.js     # Core content script (frame capture, speed slider, Ambient Pro, player UI)
│   ├── cosmetic.css   # Baseline cosmetic element-hiding CSS for YouTube ad elements
│   ├── filter_engine.js # Filter list parser & DNR converter engine
│   ├── lists.json     # Filter list subscriptions (EasyList, AdGuard, GitHub)
│   ├── main_world.js  # MAIN world script (pre-render player response sanitization)
│   ├── manifest.json  # Firefox Manifest V3 configuration (gecko ID & Background scripts)
│   ├── popup.css      # Styling for toolbar action popup
│   ├── popup.html     # Toolbar action popup interface
│   └── popup.js       # Filter status display and manual "Update now"
│
├── .gitignore         # Prevents tracking of build artifacts and OS temporary files
├── LICENSE            # Apache License 2.0
├── CHROMEWEBSTORE.md  # Store listings, justifications & metadata descriptions
├── PRIVACY_POLICY.md  # Comprehensive bilingual privacy policy & on-device data handling rules
├── README.md          # Project documentation, architecture overview, and setup guide
└── SECURITY.md        # Security policy, multi-layered architecture disclosures & reporting
```



### <a name="InstallationUsage"></a> ⚙️ Installation & Usage

#### 🌐 For Chromium-Based Browsers (Chrome, Brave, Edge, Opera, Vivaldi)

1. Open your browser and navigate to the extensions page:
   - **Google Chrome / Brave / Opera / Vivaldi:** `chrome://extensions/`
   - **Microsoft Edge:** `edge://extensions/`
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select the **`chromium`** directory from this repository.
5. The extension is installed and ready to use!

#### 🦊 For Mozilla Firefox

1. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Navigate to the **`firefox`** folder in this repository and select `manifest.json`.
4. The extension will be loaded and active on YouTube!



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
