# Privacy Policy - YouTube Advanced Features

Last Updated: October 2026


### 0. Rule 0: Disclaimer on Modified Builds, External Packages & Unofficial Forks:

- **Original Source Integrity:** This privacy policy, safety guarantees, and security features apply strictly and exclusively to the official, unmodified extension binaries and source code distributed directly through this official repository ([hamzabellouch/youtube-advanced-features-ex](https://github.com/hamzabellouch/youtube-advanced-features-ex)) and its verified official releases.
- **Zero Liability for Modified / External Builds:** We (the publisher and maintainer) assume **no responsibility or liability whatsoever** for any modified extensions, third-party forks, repackaged `.crx` / `.zip` archives, unofficial distribution channels, or altered projects not originating directly from this official repository. Any installation or use of modified, tampered, or third-party builds is entirely at your own risk, and the publisher assumes no responsibility for any consequences, damages, security compromises, or data breaches that may occur.


### 1. Executive Summary & Overview:

YouTube Advanced Features is a high-performance browser extension designed to enhance the YouTube video watching experience—featuring one-click high-resolution frame capture, fine-grained playback speed controls (up to 5.0x), dynamic hardware-accelerated Ambient Mode PRO, and a built-in on-device ad and tracker blocker.

#### Core Privacy Commitment:
YouTube Advanced Features operates **100% locally on your device**. We do **not** collect, store, transmit, share, or sell any personal data, video watch history, search queries, screenshots, account information, browsing history, device identifiers, or IP addresses to external servers, analytics providers, or third parties.


### 2. Information Processed On-Device:

To deliver its core video player controls and ad-filtering features, YouTube Advanced Features processes operations **strictly locally within your browser**:

- **On-Demand Video Frame Capture:** When you click the camera icon or press the `S` / `Shift+S` shortcut, the extension draws the current frame directly from the HTML5 `<video>` element onto an internal canvas in local memory. Captured frames are downloaded directly to your local file system or copied to your system clipboard via the standard Clipboard API. Zero image data is ever uploaded or cached remotely.
- **Local Playback & Feature Preferences:** Your user preferences—such as preferred playback speed (`ytaf_speed`), ad blocker toggle state (`ytaf_skipAds`), and Ambient Mode PRO toggle (`ytaf_ambientPro`)—are persisted strictly within your browser's local storage (`chrome.storage.local`). No account data or watch habits are recorded.
- **On-Device Ad & Tracker Neutralization:** Blocking operations occur entirely on your device via Chrome's native `declarativeNetRequest` engine, local cosmetic CSS stylesheets, and in-memory pre-render player response sanitization (`main_world.js`). No network inspection or user data logging is performed.
- **Open-Source Filter List Downloads:** The extension periodically fetches public, open-source ad-blocking rulesets (from EasyList, AdGuard, and GitHub) directly to your local browser storage. These requests are anonymous, carry no user identifiers or cookies, and utilize HTTP 304 conditional caching to minimize network usage.
- **Ambient Mode PRO Rendering:** The ambilight glow effect is generated dynamically by sampling the active video element onto an off-screen HTML5 canvas at 25 FPS purely in GPU/CPU memory, with zero data recorded or transmitted.
- **No Browsing Tracking:** The extension never monitors, records, logs, or analyzes your YouTube viewing activity, watch history, subscriptions, or playlists.


### 3. Permissions Used & Their Purposes:

YouTube Advanced Features adheres strictly to the principle of least privilege and requests only the minimal permissions necessary for its functionality:

**A. Declarative Net Request (`declarativeNetRequest`)**
- **Purpose:** Used exclusively to block known YouTube ad streams, video mid-rolls, and analytics tracking endpoints at the network level on `youtube.com` without reading or modifying user personal data.

**B. Storage (`storage` & `unlimitedStorage`)**
- **Purpose:** Stores user preferences (playback speed, ad blocker state, Ambient Mode toggle) and caches downloaded open-source filter lists locally on the device so rule updates persist offline without encountering quota errors.

**C. Alarms (`alarms`)**
- **Purpose:** Schedules a low-frequency background check once every 24 hours to check for updated open-source ad-blocking filter lists.

**D. Tabs (`tabs`)**
- **Purpose:** Detects when the active tab is `youtube.com` to dynamically reflect the extension toolbar icon state (Active vs Inactive) and inject player controls.

**E. Scripting (`scripting`)**
- **Purpose:** Ensures content scripts and dynamic cosmetic ad-hiding CSS are cleanly injected and maintained across YouTube single-page-app (SPA) navigations.

**F. Host Permissions (`*://*.youtube.com/*`, `*://youtube.com/*`, `https://*.youtube-nocookie.com/*`, `https://*.youtubekids.com/*`)**
- **Purpose:** Required to inject player controls (frame capture button, speed slider, Ambient Mode PRO canvas, and ad blocker toggle) directly onto YouTube video pages.

**G. Filter Subscription Hosts (`easylist-downloads.adblockplus.org`, `raw.githubusercontent.com`, `filters.adtidy.org`)**
- **Purpose:** Used solely by the background service worker to fetch public, open-source filter definitions.


### 4. Safety & Content Handling Policy:

YouTube Advanced Features complies strictly with modern browser extension security standards:

- **Strict Local Isolation:** The extension executes exclusively within the local browser runtime. No remote scripts (`eval`, remote script injection, or third-party executable CDNs) are ever loaded or executed.
- **Isolated Execution Contexts:** Content script logic runs in isolated extension worlds, while in-stream ad neutralization in the MAIN world (`main_world.js`) is strictly scoped to sanitizing player initialization responses without reading user credentials or private tokens.
- **Zero Data Exfiltration:** The extension possesses no analytics servers, tracking beacons, telemetry collectors, or unauthorized outbound network channels.
- **Native Player UI Integration:** All injected player elements (buttons, sliders, tooltips) integrate smoothly into YouTube's DOM without breaking player accessibility, keyboard navigation, or layout integrity.


### 5. Data Sharing, Analytics & Advertising:

- **No Data Sharing:** Zero user data, screenshots, playback settings, or browsing activity ever leaves your device.
- **No Third-Party Analytics / Telemetry:** YouTube Advanced Features contains no tracking SDKs, Google Analytics, telemetry beacons, or behavioral monitoring tools.
- **No Advertisements:** YouTube Advanced Features does not inject, display, or monetize advertisements of any kind; rather, its purpose is to remove intrusive ads for the user.


### 6. Data Retention & Lifecycle:

- **Zero Remote Data Retention:** Because YouTube Advanced Features does not collect or log personal data, video history, or captured frames, no user data exists on any external server or database.
- **Immediate In-Memory Cleanup:** Video frame canvas buffers and image object URLs are revoked and released from memory immediately after download or clipboard copy.
- **Complete Removal:** Uninstalling or removing YouTube Advanced Features instantly stops all script execution and permanently deletes all locally stored preferences and cached filter lists from your browser.


### 7. Managing Permissions & User Rights:

You retain full control over YouTube Advanced Features. You can adjust settings or remove the extension at any time via your browser settings:

- **Chromium Browsers (Google Chrome, Microsoft Edge, Brave, Opera, Vivaldi):** Navigate to `chrome://extensions/` (or `edge://extensions/`), locate **YouTube Advanced Features**, and toggle it off or click **Remove**.
- **Mozilla Firefox:** Navigate to `about:addons` > **Extensions**, locate **YouTube Advanced Features**, and choose **Disable** or **Remove**.


### 8. Contact & Support:

If you have any questions, suggestions, or concerns regarding this Privacy Policy or the security of YouTube Advanced Features, please contact:  
**Email:** hamzabellouchcontact@gmail.com  
**GitHub:** [https://github.com/hamzabellouch/youtube-advanced-features-ex](https://github.com/hamzabellouch/youtube-advanced-features-ex)


-------------------------------------------



# سياسة الخصوصية - YouTube Advanced Features

آخر تحديث: أكتوبر ٢٠٢٦


### ٠. القاعدة رقم ٠: إخلاء المسؤولية عن الإضافات المعدلة والحزم الخارجية والمشاريع المشتقة:

- **سلامة المصدر الأصلي:** تنطبق سياسة الخصوصية، وضمانات الأمان، والميزات المذكورة في هذه الوثيقة حصرياً وصراحةً على الإصدارات الرسمية غير المعدلة من الإضافة والشفرة المصدرية المنشورة مباشرة عبر هذا المستودع الأصلي المعتمد ([hamzabellouch/youtube-advanced-features-ex](https://github.com/hamzabellouch/youtube-advanced-features-ex)) وصفحة إصداراته الرسمية فقط.
- **عدم تحمل المسؤولية عن النسخ المعدلة أو الخارجية:** نحن (الناشر والمطور) **لا نتحمل أي مسؤولية قانونية أو أمنية أو تقنية** عن تثبيت أو استخدام أي إضافات معدلة، أو حزم خارجية (`.crx` / `.zip`)، أو نسخ مُعاد تجميعها، أو مشاريع مشتقة ومعدلة لا تنتمي لهذا المستودع الأصلي. كل ما ينتج عن استخدام أو تثبيت نسخ خارجية أو معدلة (من فقدان بيانات، أو ثغرات أمنية، أو برمجيات خبيثة، أو أي أضرار ناجمة) يقع بالكامل على عاتق المستخدم وحده دون أدنى مسؤولية على الناشر.


### ١. الملخص التنفيذي والنظرة العامة:

إضافة **YouTube Advanced Features** هي إضافة متصفح عالية الأداء، صُممت خصيصاً لتحسين تجربة مشاهدة الفيديو على منصة YouTube—من خلال ميزة التقاط إطارات الفيديو عالية الدقة بنقرة واحدة، والتحكم الفائق في سرعة التشغيل (حتى 5.0x)، ووضع الإضاءة المحيطية المتطور (Ambient Mode PRO)، ونظام حظر الإعلانات وأدوات التتبع المدمج محلياً داخل المتصفح.

#### الالتزام الأساسي بالخصوصية:
تعمل إضافة YouTube Advanced Features **بنسبة ١٠٠٪ محلياً داخل متصفحك**. نحن **لا نجمع**، ولا نخزن، ولا ننقل، ولا نشارك، ولا نبيع أي بيانات شخصية، أو سجل مشاهدة الفيديوهات، أو استعلامات البحث، أو لقطات الشاشة، أو بيانات الحسابات، أو سجل التصفح، أو معرفات الأجهزة، أو عناوين IP إلى أي خوادم تحليلات خارجية أو أطراف ثالثة.


### ٢. المعلومات والعمليات التي تتم معالجتها محلياً:

لأداء وظائفها المتقدمة في التحكم بمشغل الفيديو وحظر الإعلانات، تقوم الإضافة بالعمليات التالية **محلياً وحصرياً داخل متصفحك**:

- **التقاط إطارات الفيديو عند الطلب:** عند النقر على أيقونة الكاميرا أو استخدام الاختصار `S` / `Shift+S`، تقوم الإضافة برسم الإطار الحالي مباشرة من عنصر الفيديو HTML5 `<video>` داخل عنصر canvas في الذاكرة العشوائية للجهاز وبدقة الفيديو الأصلية الكاملة. يتم تنزيل الصورة محلياً على جهازك بصيغة PNG أو نسخها إلى الحافظة عبر واجهة Clipboard API دون إرسال أو تخزين أي لقطة على خوادم سحابية.
- **تخزين تفضيلات التشغيل محلياً:** يتم حفظ تفضيلات المستخدم—مثل السرعة المفضلة (`ytaf_speed`)، وحالة تفعيل مانع الإعلانات (`ytaf_skipAds`)، وحالة تفعيل الإضاءة المحيطية (`ytaf_ambientPro`)—محلياً فقط عبر التخزين المحلي للمتصفح `chrome.storage.local`. لا يتم تسجيل أي بيانات حول حسابك أو عادات المشاهدة.
- **حظر الإعلانات وأدوات التتبع على الجهاز:** تجري عمليات الحظر محلياً بالكامل عبر محرك قواعد الشبكة الصريح `declarativeNetRequest`، وملفات أنماط CSS التجميلية لإخفاء عناصر الإعلانات، وتطهير استجابات مشغل الفيديو الأولية في الذاكرة (`main_world.js`)، دون فحص أي بيانات خاصة أو تسجيل أي حركة مرور.
- **تنزيل قوائم الفلاتر مفتوحة المصدر:** تقوم الإضافة دورياً بجلب قواعد حظر الإعلانات العامة والمفتوحة المصدر (من EasyList و AdGuard و GitHub) وحفظها محلياً في متصفحك. هذه الطلبات مجهولة الهوية تماماً ولا تحمل أي معرفات للمستخدم أو ملفات تعريف ارتباط (cookies)، وتعتمد نظام التخزين المؤقت المشروط (HTTP 304).
- **معالجة الإضاءة المحيطية (Ambient Mode PRO):** يتم إنشاء تأثير التوهج المحيطي الحركي عبر مسح ألوان حواف الفيديو على عنصر canvas بمعدل ٢٥ إطاراً بالثانية اعتماداً على تسريع العتاد (GPU) في ذاكرة المتصفح دون حفظ أو إرسال أي بيانات.
- **عدم تتبع نشاط المشاهدة:** الإضافة لا ترصد، ولا تسجل، ولا تحلل الفيديوهات التي تشاهدها، أو سجل بحثك، أو القنوات المشترك بها.


### ٣. الأذونات المستخدمة وأغراضها:

تلتزم YouTube Advanced Features بمبدأ الحد الأدنى من الصلاحيات وتطلب فقط الأذونات الضرورية لعملها:

**أ. قواعد الشبكة التقريرية (`declarativeNetRequest`)**
- **الغرض:** حظر خوادم إعلانات يوتيوب ونقاط تتبع التحليلات على مستوى الشبكة مباشرة لموقع `youtube.com` دون الحاجة لقراءة بيانات المستخدم الخاصة.

**ب. التخزين المحلي والتخزين غير المحدود (`storage` & `unlimitedStorage`)**
- **الغرض:** حفظ تفضيلات المستخدم (سرعة التشغيل، تفعيل الحظر، المظهر المحيطي) وتخزين قوائم الفلاتر المحدثة محلياً دون التعرض لمشاكل نفاد مساحة التخزين.

**ج. المنبهات والجدولة (`alarms`)**
- **الغرض:** جدولة فحص تلقائي منخفض التردد مرة كل ٢٤ ساعة للتحقق من وجود تحديثات لقوائم الفلاتر المفتوحة المصدر وتحديثها.

**د. التبويبات (`tabs`)**
- **الغرض:** التحقق من كون التبويب النشط هو موقع `youtube.com` لعرض حالة أيقونة الإضافة (نشطة / غير نشطة) وتفعيل أزرار التحكم بالمشغل.

**هـ. السكربتات البرمجية (`scripting`)**
- **الغرض:** ضمان حقن سكربتات المحتوى وأنماط CSS التجميلية بشكل سليم ومستمر عبر تنقلات صفحات يوتيوب الأحادية (SPA).

**و. أذونات النطاقات المضيفة (`*://*.youtube.com/*` وغيرها)**
- **الغرض:** حقن أزرار التحكم بمشغل الفيديو (زر حفظ الإطارات، شريط السرعة، الإضاءة المحيطية، زر تبديل حظر الإعلانات) في صفحات يوتيوب.

**ز. نطاقات قوائم الفلاتر (`easylist-downloads.adblockplus.org`, `raw.githubusercontent.com`, `filters.adtidy.org`)**
- **الغرض:** استخدامها حصراً من قِبل عامل الخلفية (Service Worker) لتنزيل ملفات نصوص قواعد حظر الإعلانات مفتوحة المصدر.


### ٤. سياسة الأمان والتعامل مع المحتوى:

تلتزم إضافة YouTube Advanced Features بالمعايير الصارمة لأمان إضافات المتصفح الحديثة:

- **العزل المحلي التام:** تعمل الإضافة بالكامل داخل بيئة المتصفح المحلية وفق مواصفات Manifest V3. لا يتم تنزيل أو تنفيذ أي أكواد برمجية تنفيذية خارجية (`eval` أو روابط CDN خارجية).
- **عزل بيئات التنفيذ البرمجية:** تعمل سكربتات الإضافة في بيئة معزولة، بينما يقتصر عمل سكربت البيئة الرئيسية (`main_world.js`) على تطهير كائنات استجابة المشغل لمنع ظهور الإعلانات قبل بدء العرض دون المساس بحساب المستخدم أو مفاتيحه السرية.
- **انعدام تسريب البيانات:** لا تحتوي الإضافة على أي خوادم تحليلات، أو أدوات تتبع، أو قنوات اتصال خارجية سرية.
- **التكامل السلس مع واجهة المشغل:** تُحقن عناصر التحكم وأزرار المشغل وفق المعايير البصرية لموقع يوتيوب دون الإخلال بإمكانية الوصول (Accessibility) أو اختصارات لوحة المفاتيح.


### ٥. مشاركة البيانات والتحليلات والإعلانات:

- **عدم مشاركة البيانات:** لا تغادر أي إطارات مصورة، أو تفضيلات تشغيل، أو بيانات تصفح جهازك على الإطلاق.
- **عدم وجود تحليلات أو تتبع من جهات خارجية:** لا تحتوي الإضافة على أي حزم تتبع، أو Google Analytics، أو خدمات Telemetry، أو أدوات مراقبة سلوكية.
- **خالية تماماً من الإعلانات:** لا تروج الإضافة ولا تعرض أي إعلانات تجارية؛ بل صُممت بالأساس لإزالة الإعلانات المزعجة وتوفير تجربة مشاهدة نقية.


### ٦. الاحتفاظ بالبيانات ودورة حياتها:

- **عدم الاحتفاظ بالبيانات عن بُعد:** نظراً لعدم جمع أي بيانات شخصية أو سجلات مشاهدة، فإنه لا توجد أي بيانات للمستخدم محفوظة على أي خوادم خارجية أو قواعد بيانات.
- **تفريغ الذاكرة الفوري:** يتم إفراغ بيانات Canvas وروابط كائنات الصور المؤقتة فور تنزيل الإطار أو نسخه إلى الحافظة.
- **الحذف الكامل:** يؤدي تعطيل أو إلغاء تثبيت إضافة YouTube Advanced Features إلى إيقاف كافة السكربتات ومسح جميع التفضيلات والقواعد المخزنة محلياً في متصفحك بشكل دائم وفوري.


### ٧. إدارة الأذونات وحقوق المستخدم:

تحتفظ بالتحكم الكامل في إضافة YouTube Advanced Features، ويمكنك تعديل إعداداتها أو إزالتها في أي وقت عبر إعدادات المتصفح:

- **متصفحات كروميوم (Google Chrome، Microsoft Edge، Brave، Opera، Vivaldi):** توجه إلى `chrome://extensions/` (أو `edge://extensions/`)، ثم ابحث عن **YouTube Advanced Features** وقم بإيقاف تفعيلها أو الضغط على **إزالة (Remove)**.
- **متصفح موزيلا فايرفوكس (Firefox):** توجه إلى `about:addons` ثم قسم **الملحقات (Extensions)**، وابحث عن **YouTube Advanced Features** واختر **تعطيل (Disable)** أو **إزالة (Remove)**.


### ٨. التواصل والدعم:

إذا كانت لديك أي أسئلة أو استفسارات أو ملاحظات بخصوص سياسة الخصوصية هذه أو أمان إضافة YouTube Advanced Features، يُرجى التواصل معنا عبر:  
**البريد الإلكتروني:** hamzabellouchcontact@gmail.com  
**مستودع GitHub:** [https://github.com/hamzabellouch/youtube-advanced-features-ex](https://github.com/hamzabellouch/youtube-advanced-features-ex)
