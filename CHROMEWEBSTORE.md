# Chrome Web Store Listing & Submission Guide

This document contains all metadata, permissions justifications, privacy disclosures, and submission details required by the Chrome Developer Dashboard for **YouTube Advanced Features**.

---

## 1. Store Metadata

- **Extension Name**: YouTube Advanced Features
- **Version**: 1.5.0
- **Manifest Version**: 3
- **Category**: Productivity / Accessibility
- **Primary Language**: English (United States)
- **Supported Hosts**: `*.youtube.com`

### Short Description (Max 132 characters)
> Enhance YouTube with one-click frame capture, playback speed up to 5x, vivid Ambient Mode Pro, and built-in ad blocking.

### Detailed Description

```markdown
YouTube Advanced Features enhances your YouTube watching experience with powerful player controls and a built-in on-device ad blocker.

KEY FEATURES:

📸 High-Resolution Frame Capture
- Save exact video frames instantly in full original resolution with a single click.
- Use keyboard shortcut `S` to Save Frame as PNG, or `Shift + S` to Copy Frame directly to your clipboard.

⚡ Precision Playback Speed (up to 5x)
- Smooth speed slider supporting 0.25x up to 5.0x with fine 0.05x increments.
- Quick preset buttons (1.0x, 1.25x, 1.5x, 2x, 3x, 4x, 5x) directly inside the native YouTube settings menu.
- Remembers your chosen speed across videos and sessions automatically.

✨ Ambient Mode PRO (Vivid Ambilight Glow for Videos & Shorts)
- Supercharges YouTube's ambient lighting with vibrant, rich colors that dynamically illuminate the area around the video player and Shorts feed.
- Optimized 25 FPS hardware-accelerated render loop that maintains near 0% CPU impact and adapts dynamically to vertical 9:16 Shorts and landscape videos.
- Integrated seamlessly as a toggle in both the player settings menu and the YouTube Shorts action menu.

🛡️ Clean On-Device Ad & Tracker Blocker
- Blocks intrusive video pre-rolls, mid-rolls, banners, and tracking scripts.
- Pure on-device declarative network rules with zero data sent to external servers.
- Automatically receives hourly open-source filter updates to stay ahead of new ad formats.
- Convenient one-click toggle in the player bar to enable or disable ad blocking whenever you wish.

🎨 Optional Cosmetic Customization
- Optional toggle in the extension popup to display a clean Premium-styled badge on YouTube's logo (off by default).

🔒 Privacy First:
- No tracking.
- No analytics.
- No user accounts.
- Zero data collection. Everything processes locally on your computer.
```

---

## 2. Permissions Justifications (Required for Review Team)

Chrome Web Store reviewers require a clear, specific, plain-English justification for each declared permission.

| Permission / Host | Specific Justification for Chrome Web Store Reviewers |
| :--- | :--- |
| `declarativeNetRequest` | Used exclusively to block known YouTube ad streams, video mid-rolls, and analytics tracking endpoints at the network level on `youtube.com` without reading user data. |
| `storage` | Used to store the user's local preferences: preferred playback speed, ad blocker on/off toggle state, and Ambient Mode Pro setting. |
| `unlimitedStorage` | Used to cache downloaded open-source ad-blocking filter lists locally on the device so rule updates persist offline without encountering quota errors. |
| `alarms` | Used to schedule a low-frequency background check once every 24 hours to download updated open-source filter lists. |
| `tabs` | Used to detect when the active tab is `youtube.com` to dynamically reflect the extension icon state (Active vs Inactive) and inject player controls only when visiting YouTube. |
| `scripting` | Used to ensure content scripts and cosmetic ad-hiding CSS are cleanly injected and maintained across YouTube single-page-app (SPA) navigations. |
| `*://*.youtube.com/*` | Required to inject player controls (frame capture button, ad blocker switch, speed slider) and display Ambient Mode Pro on YouTube video pages. |
| `https://easylist-downloads.adblockplus.org/*` | Used solely by the background worker to fetch public EasyList ad-filtering rules. |
| `https://raw.githubusercontent.com/AdguardTeam/*` | Used solely by the background worker to fetch public open-source AdGuard ad-blocking and tracking filter updates. |
| `https://filters.adtidy.org/*` | Used solely by the background worker to fetch public AdGuard filter rules for YouTube cosmetic filtering. |

---

## 3. Privacy & Data Handling Disclosures

Fill in the **Privacy Practices** tab in the Developer Dashboard as follows:

- **Single Purpose Statement**:
  > Enhance the YouTube video player with extra player controls (frame capture, speed control, ambient glow) and local ad filtering.
- **Does this extension collect or transmit user data?**: **NO**
- **Data Usage Checkboxes**: Uncheck all data types (No Personally Identifiable Information, No Health Information, No Financial Information, No Authentication Information, No Personal Communications, No Location, No Web History except YouTube domain detection).
- **Certification Statements**:
  - [x] I do not sell user data to third parties.
  - [x] I do not use or transfer user data for purposes unrelated to the item's single purpose.
  - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 4. Packaging & Publishing Checklist

- [x] Manifest V3 compliance verified.
- [x] Clean circular icons prepared in 16×16, 48×48, and 128×128 dimensions.
- [x] All temporary and development files (`tools/`, `FILTERS_REPORT.md`) removed.
- [x] `.gitignore` created to prevent any credential or internal file leakage.
- [x] `_metadata` directory excluded from release package.
- [x] Ready-to-upload ZIP package generated in `dist/`.
