# 🛡️ AI Prevention System — نسخة الويب الثابتة (PWA)

مفيش Python ولا Streamlit ولا سيرفر. المشروع كله **HTML + CSS + JavaScript + JSON**:
موديل الذكاء الاصطناعي (شجرة القرار بتاعتك) متحوّل لملف `web/data/model.json` وبيشتغل جوه المتصفح،
والبيانات (الحوادث/التنبيهات/الحظر) بتتخزن على جهاز المستخدم (IndexedDB). يعني تشتغل **أونلاين وأوفلاين**.

```
web/        ← الموقع كله (ده اللي بتنشره)          desktop/  ← غلاف Electron → ملف EXE
  index.html · css/ · js/ · data/ · icons/            android/  ← غلاف Capacitor → ملف APK
  sw.js + manifest.webmanifest  ← الـ PWA             tools/    ← سيرفر تجربة + اختبارات
.github/workflows/  ← نشر الموقع + بناء APK/EXE أوتوماتيك
```

## 1) تجربة محلية (لازم Node.js)
```bash
node tools/serve.mjs 8080      # افتح http://localhost:8080
```
> ⚠️ لازم يتفتح من سيرفر (http://localhost أو https)، مش بدبل كليك على index.html.

## 2) نشر الموقع (مجاني) — أسهل طريقة GitHub Pages
1. ارفع المجلد كله على GitHub (branch اسمه `main`).
2. Settings → Pages → Source = **GitHub Actions**. أي push بينشر الموقع لوحده.
3. بدائل: **Netlify / Cloudflare Pages / Vercel** — اسحب مجلد `web/` بس (من غير build command).

الـ PWA بيحتاج HTTPS، وكل المنصات دي بتديهولك.

## 3) صفحة التحميل
جوه الموقع: القائمة الجانبية ← **Install / Download App** (`#/get`). فيها:
- **Install app (PWA)** — بيثبّت الموقع كتطبيق على الموبايل والكمبيوتر (iPhone: Share ← Add to Home Screen).
- **Download APK** و **Download for Windows** — بتشتغل تلقائياً بعد ما تعمل الخطوة 4.

## 4) بناء APK و EXE (من غير ما تنزّل Android Studio)
1. على GitHub: تاب **Actions** ← **Build apps (Android APK + Windows EXE)** ← **Run workflow** (حوالي 10–15 دقيقة).
2. بيطلع **Release** فيه `AIPS.apk` و `AIPS-Setup.exe` و `AIPS-Portable.exe`.
3. الموقع (بعد ما `pages.yml` يشتغل) بيربط أزرار التحميل بآخر Release تلقائي. ولو بتستضيف في مكان تاني:
   `node tools/set-repo.mjs اسمك/اسم-الريبو` أو حط الملفين في `web/downloads/` بنفس الأسماء.

**تثبيت على جهازك:** APK ← افتحه على الموبايل واسمح بـ "install unknown apps". EXE ← شغّل `AIPS-Setup.exe`
(ويندوز ممكن يحذّر SmartScreen لأن الملف مش موقّع: *More info → Run anyway*).

بديل بدون GitHub: **pwabuilder.com** ← الصق رابط موقعك ← بيطلعلك APK وحزمة ويندوز.

## 5) اللي اتنقل من النسخة القديمة (لوحة SOC والصفحات)
كل الصفحات: لوحة SOC، الدفاع النشط وجدار الحماية (6 صيغ)، البث المباشر، الفحص العميق + XAI، تحليل CSV (تصدير CSV/Excel/PDF)،
MITRE/CVE، المساعد (عربي/إنجليزي)، سجل الحوادث، مركز التنبيهات، الإعدادات (5 ثيمات + RTL).
- **اتشال:** رفع موديل `.joblib` (كان ثغرة تنفيذ كود).
- **اتغيّر:** تصدير PDF بقى عن طريق الطباعة ← "Save as PDF"؛ وفي تطبيق الأندرويد بيتشارك كملف HTML.
- **ملحوظة:** متوسط الـ Confidence بيطلع 100% لأن الشجرة الأصلية أوراقها نقية. ده نفس سلوك النسخة القديمة، مش خطأ.

## 6) مراقبة الجهاز الحقيقية + الحظر (تطبيق سطح المكتب فقط)
- صفحة **مراقبة الجهاز المباشرة**: الوكيل جوا تطبيق الـ EXE بيقرا جدول اتصالات الجهاز الفعلي كل 2–10 ثواني (ويندوز / لينكس / ماك)،
  وفي ويندوز بيقرا كمان سجل جدار الحماية (زر "Enable Windows firewall logging") عشان يشوف محاولات الفحص اللي بتتسقط.
- **الإنذارات بتيجي من قواعد واضحة**: SYN flood، connection flood، port scan، brute force على RDP/SSH/SMB، منافذ الأبواب الخلفية (4444…)،
  ومسح صادر من الجهاز نفسه. موديل الذكاء الاصطناعي بيدّي **رأي تاني** بس، لأنه متدرّب على بيانات معمل 1999 وجدول الاتصالات مفيهوش عدّادات بايتات؛
  جربنا وطلّع إنذارات غلط على تصفح عادي لو اتعامل معاه كحكم نهائي.
- **الحظر الفعلي**: عنوان المهاجم **العام** بيتحظر في جدار حماية النظام (`netsh` ويندوز / `iptables` لينكس) ويتفك تلقائياً بعد المدة اللي تحددها (افتراضي ساعة).
  لازم صلاحيات مسؤول (الـ EXE بيطلب UAC). عناوين الشبكة المحلية والـ loopback **مبتتحظرش أبداً**. الإعدادات: Settings ← Device monitoring.
- **مفيش مراقبة في الموقع ولا في الأندرويد**: المتصفح مبيشوفش اتصالات الجهاز، والأندرويد محتاج تطبيق VPN-service مخصوص (مش موجود في النسخة دي).
- تجربة التطبيق محلياً: `cd desktop && npm install && npm start`.

## 7) شاشة "لا يوجد إنترنت" وتاب التنزيل
- لو الإنترنت قطع (بنختبر وصول حقيقي مش بس حالة الواي فاي) بتظهر شاشة كاملة **"لا يوجد اتصال بالإنترنت"** مع زر إعادة المحاولة، وبتختفي لوحدها لما يرجع.
  لو عايز التطبيق يشتغل من غير نت: Settings ← Network ← أوقف "Require an internet connection" (بيظهر شريط أحمر صغير بدل الشاشة).
- تاب **Install / Download App** بيتشال تلقائياً لما التطبيق يكون متثبّت (EXE / APK / PWA)، وبيظهر بس في المتصفح.

## 8) اختبارات
```bash
node tools/test/engine.test.mjs    # JS مقابل نتائج sklearn الأصلية (600 صف) ← لازم 0 اختلاف
node tools/test/monitor.test.mjs   # سيناريوهات الهجوم (SYN flood / scan / brute force) وعدم وجود إنذارات غلط
node tools/test/desktop.test.mjs   # محللات netstat/proc/firewall-log + قراءة حية لجدول اتصالات الجهاز
```
لو غيّرت ملفات في `web/` شغّل `node tools/build-sw.mjs` عشان الكاش الأوفلاين يتحدّث (الـ workflow بيعملها لوحده).
`tools/optional/export_model.py` اختياري: بس لو أعدت تدريب الموديل في Python وعايز تحدّث `model.json`.
