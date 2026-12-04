# Security Policy

## Supported Versions

The following versions of **YouTube Advanced Features** are currently supported with security and stability updates.

| Version | Supported |
| -------- | --------- |
| 1.5.x (latest release) | ✅ |
| < 1.5.0 | ❌ |

---

## Reporting a Vulnerability

If you discover a security vulnerability, privacy issue, or unexpected behavior that could impact users or the extension, please report it responsibly.

### Before Reporting

Please ensure that:

- The issue is reproducible on standard YouTube video pages.
- You are using the latest supported version of **YouTube Advanced Features** (v1.5.0 or newer).
- The issue is not caused by unofficial modified builds, conflicting third-party extensions, or altered filter rules.

### How to Report

You can report vulnerabilities through:

- **GitHub Issues:** [hamzabellouch/youtube-advanced-features-ex/issues](https://github.com/hamzabellouch/youtube-advanced-features-ex/issues) (for general non-sensitive bugs or security queries)
- **Email Contact:** `hamzabellouchcontact@gmail.com` (for sensitive vulnerabilities, security disclosures, or exploit details)

When submitting a report, please include:

- Browser name and version (e.g., Chrome 130, Edge 130, Brave 1.71)
- Operating system and version (e.g., Windows 11, macOS Sequoia, Ubuntu 24.04)
- **YouTube Advanced Features** version (e.g., v1.5.0)
- Steps to reproduce the issue
- Target YouTube video URL where the issue occurred (if applicable)
- Screenshots, logs, or console error messages (if available)
- A clear description of the potential security or privacy impact

### Response Policy

Security reports are reviewed as quickly as possible.

If a report is confirmed:

- The vulnerability will be investigated and patched promptly.
- A fix will be included in the next update release.
- Credit will be gladly given to the reporter upon request.

If a report cannot be reproduced, lacks sufficient information, or is determined not to be a security issue, it will be closed with a clear explanation.

---

## Security & Architecture Notes

**YouTube Advanced Features** executes locally within your browser and is designed with strict security principles:

- **Local Client-Side Execution:** All script logic runs locally using Manifest V3 service workers and isolated content scripts. No remote code execution (`eval`, external script injection, or remote executable CDN loading) is used, fully complying with modern browser extension store security standards.
- **Multi-Tiered On-Device Ad Neutralization Architecture:**
  - **Tier 1 (Declarative Net Request Engine):** Chrome's native `declarativeNetRequest` API executes ad URL pattern-matching inside the browser's high-speed core without passing web request contents to JavaScript.
  - **Tier 2 (Cosmetic Element Hiding):** Pure CSS stylesheets injected at `document_start` suppress ad containers without JavaScript runtime overhead or DOM tampering.
  - **Tier 3 (MAIN World Sanitizer):** The script running in YouTube's main JavaScript context (`main_world.js`) is strictly scoped to intercepting player response payloads (`ytInitialPlayerResponse`) to remove ad slots prior to player initialization. It also normalizes heartbeat activity timestamps (`lactMilliseconds`) and strips diagnostic telemetry fields (`appInstallData`, `adSignalsInfo`, `adPlaybackContext`) from playback contexts to prevent anti-adblock tracking scripts from falsely flagging user activity. It neither inspects, stores, nor transmits user authentication tokens, cookies, or personal account data.
  - **Tier 4 (Fast-Skip Fallback):** Content script watchdog safely handles skipping and muting ad video elements without modifying external player code.
- **Memory-Safe Video Frame Capture:** Frame extraction uses standard HTML5 Canvas rendering in volatile browser memory. Blobs are transferred to the system clipboard via standard `ClipboardItem` or downloaded via ephemeral `blob:` URLs that are revoked immediately after use. No image data is saved to persistent storage or transmitted over the network.
- **Hardened Open-Source Filter Compilation:** Background filter updates fetch only plain-text rule definitions from verified public repositories (EasyList, AdGuard, GitHub). `filter_engine.js` validates, sanitizes, and parses rules locally into deterministic declarative network rules and CSS selectors. No remote scripts or executable code can be introduced via filter lists.
- **Zero Background Telemetry:** The extension contains zero tracking SDKs, analytics beacons, telemetry collectors, or unauthorized outbound network calls.

Users are encouraged to:

- Keep **YouTube Advanced Features** updated to the latest release.
- Install the extension only from the official repository ([hamzabellouch/youtube-advanced-features-ex](https://github.com/hamzabellouch/youtube-advanced-features-ex)) or verified Web Store listings.
- Avoid installing modified, repackaged, or unofficial third-party builds.
- Report any unexpected behavior that could affect security or user privacy.

Security and user privacy are foundational priorities for this project.
