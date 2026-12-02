/* Change portal preferences v6: Light / Dark mode, عربي / English, and the neon month picker.
   Loaded by the portal page. Each person's choice is remembered on their own phone/computer. */
(function () {
  if (window.__ptPrefs) return; window.__ptPrefs = 1;
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  var theme = LS.get('pt_theme') === 'dark' ? 'dark' : 'light';
  var lang = LS.get('pt_lang') === 'ar' ? 'ar' : 'en';

  /* ---------------- fixed styles: neon month picker + the two switches ---------------- */
  var base = document.createElement('style'); base.id = 'pt-base';
  base.textContent =
    'select.pt-neon{background:#a8f6ff!important;color:#00323d!important;border:2px solid #00d9ff!important;font-weight:600!important;' +
    'box-shadow:0 0 0 3px rgba(0,217,255,.25),0 0 14px rgba(0,217,255,.75)!important;border-radius:10px!important;color-scheme:light!important}' +
    'select.pt-neon option{background:#fff!important;color:#00323d!important}' +
    'select.pt-neon:focus{outline:none!important;box-shadow:0 0 0 3px rgba(0,217,255,.45),0 0 20px rgba(0,217,255,.95)!important}' +
    '.ptsw{display:inline-flex;gap:6px;align-items:center}' +
    '.ptsw button{min-width:38px;font-weight:700}' +
    /* the portal hides everything in the top bar except the menu button, so the two switches need a stronger rule */
    '#app .topr>span.ptsw{display:inline-flex!important;flex:0 0 auto}' +
    '#app .topr>span.ptsw>button{width:42px;height:38px;padding:0;display:grid;place-items:center;font-size:17px;line-height:1;border:1px solid var(--line);border-radius:8px;background:none;color:var(--ink);cursor:pointer}' +
    '#ptfix{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));inset-inline-end:max(12px,env(safe-area-inset-right,0px));z-index:9995}' +
    '#ptfix button{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:7px 12px;font:600 14px var(--f);cursor:pointer}' +
    'html.pt-dark .logo{filter:invert(1) hue-rotate(180deg)}' +
    'html.pt-dark img:not(.logo){filter:none}' +
    'html[dir=rtl] .att td,html[dir=rtl] .att th{text-align:right}' +
    /* the top bar (menu, back, sign out) stays on screen while scrolling */
    '#app>.top{position:sticky;top:0;z-index:40;background:var(--bg);padding-top:calc(8px + env(safe-area-inset-top,0px));padding-bottom:8px;transition:border-color .2s}' +
    '#app>.top::before{content:"";position:absolute;top:0;bottom:0;left:-24px;right:-24px;background:var(--bg);z-index:-1;pointer-events:none}' +
    '#app>.top.pt-stuck{border-bottom:1px solid var(--line)}#ptfix[hidden]{display:none!important}';
  (document.head || document.documentElement).appendChild(base);

  /* ---------------- dark mode: every color on the page is re-mapped (same hue, flipped lightness) ---------------- */
  function hex2rgb(h) {
    h = h.slice(1); if (h.length === 3 || h.length === 4) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  function flip(r, g, b, a) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = 0, h = 0, d = mx - mn;
    if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    var L = 0.08 + (1 - l) * 0.86;              // white -> #141414, black -> #ededed, mid tones stay readable
    if (s > 0.35 && l > 0.25 && l < 0.6) L = Math.max(L, 0.58);   // strong accent colors (green/red text) stay bright on dark
    var q = L < .5 ? L * (1 + s) : L + s - L * s, p = 2 * L - q;
    var f = function (t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    var R = s ? f(h + 1 / 3) : L, G = s ? f(h) : L, B = s ? f(h - 1 / 3) : L;
    return 'rgba(' + Math.round(R * 255) + ',' + Math.round(G * 255) + ',' + Math.round(B * 255) + ',' + (Math.round(a * 1000) / 1000) + ')';
  }
  var COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/g;
  function mapVal(v) {
    if (!v || v.indexOf('url(') >= 0) return null;
    var changed = false;
    var out = v.replace(COLOR, function (c) {
      var rgb;
      if (c[0] === '#') { if (!/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c; rgb = hex2rgb(c); }
      else if (c === 'white') rgb = [255, 255, 255, 1];
      else if (c === 'black') rgb = [0, 0, 0, 1];
      else { var n = c.match(/[\d.]+%?/g) || []; if (n.length < 3) return c; rgb = [+n[0], +n[1], +n[2], n[3] != null ? (/%/.test(n[3]) ? parseFloat(n[3]) / 100 : +n[3]) : 1]; }
      if (rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0 && rgb[3] < 0.5) { changed = true; return 'rgba(0,0,0,' + Math.min(0.6, rgb[3] * 2.2) + ')'; }   // shadows stay shadows
      changed = true; return flip(rgb[0], rgb[1], rgb[2], rgb[3]);
    });
    return changed ? out : null;
  }
  function ruleText(rule) {
    var st = rule.style, parts = [];
    for (var i = 0; i < st.length; i++) {
      var p = st[i]; var v = st.getPropertyValue(p); var m = mapVal(v);
      if (m) parts.push(p + ':' + m + (st.getPropertyPriority(p) ? '!important' : ''));
    }
    if (rule.selectorText && /(^|,)\s*:root\b/.test(rule.selectorText)) parts.push('color-scheme:dark');
    return parts.length ? rule.selectorText + '{' + parts.join(';') + '}' : '';
  }
  function walk(rules, out) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.type === 1) { if (!/select\.pt-neon|#ptfix/.test(r.selectorText)) { var t = ruleText(r); if (t) out.push(t); } }
      else if (r.type === 4 && r.cssRules) { var inner = []; walk(r.cssRules, inner); if (inner.length) out.push('@media ' + r.media.mediaText + '{' + inner.join('') + '}'); }
      else if (r.cssRules && r.type === 12) { var inn2 = []; walk(r.cssRules, inn2); if (inn2.length) out.push('@supports ' + r.conditionText + '{' + inn2.join('') + '}'); }
    }
  }
  var darkEl = null, inlineMarked = [];
  function buildDark() {
    var out = [];
    [].slice.call(document.styleSheets).forEach(function (sh) {
      if (sh.ownerNode && (sh.ownerNode.id === 'pt-dark' || sh.ownerNode.id === 'pt-base')) return;
      var rules; try { rules = sh.cssRules; } catch (e) { return; }      // other sites' sheets (fonts) can't be read and have no colors anyway
      if (rules) walk(rules, out);
    });
    out.push('html,body{background:#141414}');
    if (!darkEl) { darkEl = document.createElement('style'); darkEl.id = 'pt-dark'; }
    darkEl.textContent = out.join('\n');
    document.body.appendChild(darkEl);   // last on the page, so it wins
  }
  function darkInline(root) {
    var els = (root.querySelectorAll ? [].slice.call(root.querySelectorAll('[style]')) : []);
    if (root.getAttribute && root.getAttribute('style')) els.unshift(root);
    els.forEach(function (e) {
      if (e.closest && e.closest('#mc,#mcb,#mq,select.pt-neon')) return;
      if (e.hasAttribute('data-pt-s')) return;
      var s = e.getAttribute('style'); var m = mapVal(s);
      if (m) { e.setAttribute('data-pt-s', s); e.setAttribute('style', m); inlineMarked.push(e); }
    });
  }
  function undoInline() {
    [].slice.call(document.querySelectorAll('[data-pt-s]')).forEach(function (e) { e.setAttribute('style', e.getAttribute('data-pt-s')); e.removeAttribute('data-pt-s'); });
  }
  var darkTimer = 0;
  function applyTheme() {
    var html = document.documentElement;
    if (theme === 'dark') { html.classList.add('pt-dark'); buildDark(); darkInline(document.body); }
    else { html.classList.remove('pt-dark'); if (darkEl && darkEl.parentNode) darkEl.parentNode.removeChild(darkEl); undoInline(); }
    paintSwitches();
  }

  /* ---------------- عربي / English ---------------- */
  var AR = {
    'Check your attendance, permissions, overtime and pay': 'تابع حضورك وأذوناتك والأوفر تايم والمرتب',
    'Sign in': 'تسجيل الدخول', 'First time here': 'أول مرة هنا', 'Your fingerprint ID': 'كود البصمة بتاعك', 'Password': 'كلمة السر',
    'Code from HR': 'الكود من HR', 'Choose a password': 'اختار كلمة سر', 'Repeat your password': 'اكتب كلمة السر تاني', 'Create password': 'إنشاء كلمة السر',
    'Forgot your password? Ask HR to reset it for you.': 'نسيت كلمة السر؟ اطلب من HR يعملها Reset.',
    'Install the portal on your phone': 'نزّل البورتال على موبايلك', 'Install on your phone': 'نزّل على موبايلك', 'Open the portal app': 'افتح أبلكيشن البورتال',
    'iPhone:': 'آيفون:', 'Android:': 'أندرويد:',
    'open the portal app in Safari, tap Share, then Add to Home Screen.': 'افتح البورتال من Safari، دوس Share وبعدين Add to Home Screen.',
    'open the portal app in Chrome, tap ⋮, then Install app or Add to Home screen.': 'افتح البورتال من Chrome، دوس ⋮ وبعدين Install app أو Add to Home screen.',
    'Allow location when asked, so Clock in and Clock out work at the office.': 'وافق على اللوكيشن لما يطلبه، عشان تسجيل الحضور والانصراف يشتغل في الشركة.',
    'My requests': 'طلباتي', 'Employees leaves': 'أجازات الموظفين', 'Requests': 'الطلبات', 'Sign out': 'تسجيل الخروج',
    '← Back to my page': '← رجوع لصفحتي', 'Back to my page': 'رجوع لصفحتي', '← My page': '← صفحتي', 'My page': 'صفحتي', 'Back to employee list': 'رجوع لقايمة الموظفين',
    'Employees': 'الموظفين', 'Loading…': 'جاري التحميل…', 'Welcome': 'أهلاً بيك', 'Choose where you want to go.': 'اختار عايز تروح فين.',
    'Today’s attendance': 'حضور النهارده', "Today's attendance": 'حضور النهارده', 'Clock in': 'تسجيل حضور', 'Clock out': 'تسجيل انصراف', 'Update clock out': 'تعديل الانصراف',
    '🏠 Overtime from home': '🏠 أوفر تايم من البيت', '⏹ Stop overtime': '⏹ إنهاء الأوفر تايم',
    'Working late from home? Start here and stop when you finish. It counts as overtime.': 'بتكمل شغل من البيت؟ ابدأ من هنا ووقّف لما تخلص، وهيتحسب أوفر تايم.',
    'Working late from home? From 7:00 PM, start here and stop when you finish. It counts as overtime.': 'بتكمل شغل من البيت؟ ابدأ من هنا ووقّف لما تخلص، وده بيتحسب أوفر تايم.',
    'Working extra from home? Start here and stop when you finish. It counts as overtime.': 'بتكمل شغل من البيت؟ ابدأ من هنا ووقّف لما تخلص، وده بيتحسب أوفر تايم.',
    'Overtime from home opens at 7:00 PM. Before that, use Clock in / Clock out.': 'الأوفر تايم من البيت بيفتح من الساعة 7 بالليل. قبلها استخدم Clock in / Clock out.',
    'Leave': 'أجازة', 'Remote': 'ريموت', 'Permission': 'إذن', 'Work mission': 'مأمورية', 'Team requests': 'طلبات التيم',
    'Show': 'عرض', 'All': 'الكل', 'Pending': 'مستني الموافقة', 'Approved': 'اتوافق عليه', 'Rejected': 'مرفوض', 'Cancelled': 'اتلغى', 'Canceled': 'اتلغى', 'Sent': 'اتبعت',
    'Employee': 'الموظف', 'Type': 'النوع', 'Date': 'التاريخ', 'Days': 'الأيام', 'Status': 'الحالة', 'Decision / reason': 'القرار / السبب',
    'Pay details': 'تفاصيل المرتب', 'Month': 'الشهر', 'Permissions': 'الأذونات', 'Day': 'اليوم', 'Notes': 'ملاحظات',
    'Attendance Statement': 'كشف الحضور', 'Loading your attendance…': 'جاري تحميل الحضور…', 'Day type': 'نوع اليوم', 'Leave / permission': 'أجازة / إذن',
    'Hours': 'الساعات', 'Fingerprint OT': 'أوفر تايم البصمة', 'Jibble OT': 'أوفر تايم Jibble', 'Clockify OT': 'أوفر تايم Jibble', 'Fri/Sat OT': 'أوفر تايم جمعة/سبت',
    'Late (min)': 'تأخير (دقيقة)', 'Early leave (min)': 'انصراف بدري (دقيقة)', 'Grace left (min)': 'السماح الباقي (دقيقة)', 'Deduction (days)': 'خصم (أيام)',
    'Management Deductions': 'خصومات الإدارة', 'Complaints to HR': 'شكاوى لـ HR', '+ New complaint': '+ شكوى جديدة',
    'Your complaint was sent to HR. You will see their reply here.': 'شكوتك وصلت لـ HR، وهتلاقي ردهم هنا.',
    'Only HR and the CEO can read what you send here.': 'محدش هيقرا اللي هتبعته هنا غير HR والمدير التنفيذي.',
    'Subject': 'الموضوع', 'Details': 'التفاصيل', 'Send to HR': 'ابعت لـ HR', 'Cancel': 'إلغاء', 'Employee complaints': 'شكاوى الموظفين',
    'Open': 'مفتوحة', 'New': 'جديدة', 'In review': 'تحت المراجعة', 'Resolved': 'اتحلت', 'Closed': 'مقفولة',
    '+ New request': '+ طلب جديد', 'Request for': 'الطلب لـ', 'Myself': 'ليا أنا', 'Request type': 'نوع الطلب',
    'Annual Leave': 'أجازة اعتيادي', 'Half Annual Leave': 'نص يوم اعتيادي', 'Casual Leave': 'أجازة عارضة', 'Regular Permission': 'إذن', 'Work Mission': 'مأمورية', 'Remotely': 'ريموت', 'Sick Leave': 'أجازة مرضي',
    'From': 'من', 'To': 'إلى', 'From time': 'من الساعة', 'To time': 'للساعة', 'Send request': 'ابعت الطلب', 'Send anyway': 'ابعت برضه',
    'Loading your requests…': 'جاري تحميل طلباتك…', 'Leave type': 'نوع الأجازة', 'Back': 'رجوع', 'Menu': 'القايمة',
    'Search by name or ID': 'دوّر بالاسم أو الكود', 'for example 27': 'مثلاً 27', 'Tap any day to see everyone who is off that day.': 'دوس على أي يوم تشوف كل اللي واخدين فيه أجازة أو إذن أو ريموت.', 'Permissions this month': 'أذونات الشهر ده', 'Manual deduction': 'خصم يدوي', 'Leave balance': 'رصيد الأجازات', 'Overtime': 'أوفر تايم', 'Deduction': 'خصم', 'Raise': 'زيادة', 'Payroll month': 'شهر المرتب', 'Filter': 'فلتر',
    'Your first-time code comes from HR. You use it once.': 'كود أول مرة بتاخده من HR وبتستخدمه مرة واحدة.',
    'The two passwords do not match.': 'كلمتين السر مش زي بعض.', 'Signing in…': 'جاري الدخول…',
    'Base salary': 'المرتب الأساسي', 'Raise this month': 'زيادة الشهر ده', 'Raise reason': 'سبب الزيادة', 'Salary including raises': 'المرتب شامل الزيادات',
    'Payable salary': 'المرتب المستحق', 'Overtime hours': 'ساعات الأوفر تايم', 'Overtime amount': 'قيمة الأوفر تايم', 'Deduction amount': 'قيمة الخصم',
    'CEO waived days': 'أيام سامح فيها المدير', 'CEO waiver': 'سماح المدير', 'Net salary': 'صافي المرتب', 'CEO exception': 'استثناء المدير', 'Final payout': 'اللي هتقبضه',
    'Remote days': 'أيام الريموت', 'Deduction days': 'أيام الخصم', 'Deductions for this month are shown in Pay details above.': 'خصومات الشهر ده موجودة في تفاصيل المرتب فوق.',
    'No closed payroll months yet.': 'لسه مفيش شهور مرتبات مقفولة.', 'Your days for this year': 'أيامك السنة دي', 'Added so far': 'اللي اتضاف لحد دلوقتي',
    'Annual leave': 'اعتيادي', 'Casual leave': 'عارضة', 'Total leave': 'إجمالي الأجازات',
    'No requests yet. Use “New request” to ask for leave or a permission.': 'لسه مفيش طلبات. دوس "طلب جديد" عشان تطلب أجازة أو إذن.',
    'Delete this request?': 'تمسح الطلب ده؟', 'Delete this approved request? The days come off your attendance.': 'تمسح الطلب ده؟ الأيام هتتشال من حضورك.',
    'All employee requests': 'كل طلبات الموظفين', 'Requests for your approval': 'طلبات مستنية موافقتك', 'My team requests': 'طلبات التيم بتاعي', 'No requests yet.': 'لسه مفيش طلبات.',
    'Send rejection': 'ابعت الرفض', 'Choose another day': 'اختار يوم تاني', 'Choose the day you want instead.': 'اختار اليوم اللي عايزه بداله.',
    'No approved leaves, remote days or permissions this month.': 'مفيش أجازات أو ريموت أو أذونات متوافق عليها الشهر ده.',
    'Today is already recorded on the fingerprint machine.': 'النهارده متسجل على جهاز البصمة خلاص.',
    'This phone cannot share its location.': 'الموبايل ده مش بيقدر يبعت اللوكيشن.',
    'You already clocked out today. Replace it with the time now?': 'إنت سجلت انصراف النهارده. نغيره بالوقت دلوقتي؟',
    'Could not get your location. Try again in a moment.': 'مقدرناش نجيب اللوكيشن. جرب تاني بعد شوية.', 'Clock in first.': 'سجل حضور الأول.',
    'Zoom out': 'تصغير', 'Zoom in': 'تكبير', 'Fit to screen': 'على قد الشاشة', 'No employee matches that search.': 'مفيش موظف بالبحث ده.',
    'Loading your page…': 'جاري تحميل صفحتك…', 'Refresh data': 'تحديث البيانات', 'No data': 'مفيش بيانات',
    'My details': 'بياناتي', 'Employee page': 'صفحة الموظف', 'Hiring date': 'تاريخ التعيين', 'Time with us': 'مدة الشغل معانا', 'Next contract renewal': 'تجديد العقد الجاي',
    'Current salary': 'المرتب الحالي', 'Show all my details': 'اعرض كل بياناتي', 'If anything here is wrong, tell HR so it can be corrected.': 'لو فيه حاجة غلط بلّغ HR يصلحها.',
    'Salary history': 'تاريخ المرتب', 'Starting salary': 'مرتب البداية', 'Warnings & investigations': 'الإنذارات والتحقيقات', 'No warnings or investigations on record.': 'مفيش إنذارات أو تحقيقات.',
    'My documents': 'مستنداتي', 'Not uploaded yet': 'لسه مترفعش', 'You have not sent any complaints.': 'مبعتش أي شكاوى.', 'HR reply': 'رد HR', 'No complaints here.': 'مفيش شكاوى هنا.',
    'Complaints sent by employees to HR.': 'الشكاوى اللي الموظفين بعتوها لـ HR.', 'Leave over balance this month': 'أجازات فوق الرصيد الشهر ده',
    'Something went wrong. Try again.': 'حصلت مشكلة، جرب تاني.', 'Less than 5 minutes, so nothing was saved.': 'أقل من 5 دقايق، فمتسجلش حاجة.',
    'Job title': 'المسمى الوظيفي', 'Work mode': 'نظام الشغل', 'Last day': 'آخر يوم', 'Job code': 'كود الوظيفة', 'Salary now': 'المرتب دلوقتي', 'Salary then': 'المرتب ساعتها',
    'Active employees': 'الموظفين الحاليين', 'Open roles': 'وظايف مفتوحة', 'Current salaries': 'المرتبات الحالية', 'HR Dashboard': 'داشبورد HR', 'HR Portal': 'بورتال HR',
    'Attendance, clock in and out, pay, leave balance and requests.': 'الحضور والانصراف والمرتب ورصيد الأجازات والطلبات.',
    'Daily Attendance': 'الحضور اليومي', 'Daily Attendance Calculations': 'حسابات الحضور اليومي', 'Payroll · CEO Adjustments': 'المرتبات · تعديلات المدير',
    'Freeze month': 'قفل الشهر', 'Unfreeze month': 'فتح الشهر', 'Start next month': 'ابدأ الشهر الجاي', 'All employees': 'كل الموظفين', 'No rows for this month yet.': 'لسه مفيش بيانات للشهر ده.',
    'Payroll frozen': 'المرتبات مقفولة', 'Payroll open': 'المرتبات مفتوحة', 'Tap again to confirm': 'دوس تاني للتأكيد', 'Working… this can take up to a minute.': 'شغال… ممكن ياخد لحد دقيقة.',
    'Growth Clients': 'عملاء Growth', 'Growth Clients is coming soon.': 'عملاء Growth قريب.',
    'Working': 'يوم شغل', 'Working day': 'يوم شغل', 'Weekend': 'أجازة أسبوعية', 'Holiday': 'أجازة رسمية', 'Absent': 'غياب', 'Off': 'أجازة',
    'Date of request': 'تاريخ الطلب', 'Reason': 'السبب', 'Total': 'الإجمالي', 'Balance': 'الرصيد', 'Used': 'المستخدم', 'Remaining': 'الباقي', 'Earned': 'المستحق'
  };
  var PRE = [
    ['Final payout · ', 'اللي هتقبضه · '], ['Welcome, ', 'أهلاً، '], ['Leave balance ', 'رصيد الأجازات '], ['Your leave balance is frozen until ', 'رصيد أجازاتك متجمد لحد '],
    ['Your contract is due for renewal on ', 'عقدك هيتجدد يوم '], ['Today is marked as ', 'النهارده متسجل '], ['Attendance period ', 'فترة الحضور '],
    ['Suggested day: ', 'اليوم المقترح: '], ['Saved ', 'اتسجل '], ['Office day closed at ', 'يوم المكتب اتقفل الساعة '], ['Viewing ', 'بتشوف '], ['Loading ', 'جاري تحميل '],
    ['Salaries in ', 'المرتبات في '], ['You have already used your ', 'إنت استخدمت ']
  ].sort(function (a, b) { return b[0].length - a[0].length; });
  var MON = { January: 'يناير', February: 'فبراير', March: 'مارس', April: 'أبريل', May: 'مايو', June: 'يونيو', July: 'يوليو', August: 'أغسطس', September: 'سبتمبر', October: 'أكتوبر', November: 'نوفمبر', December: 'ديسمبر',
    Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', Jun: 'يونيو', Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Sept: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
  var DAYS = { Sunday: 'الأحد', Monday: 'الاتنين', Tuesday: 'التلات', Wednesday: 'الأربع', Thursday: 'الخميس', Friday: 'الجمعة', Saturday: 'السبت',
    Sun: 'الأحد', Mon: 'الاتنين', Tue: 'التلات', Wed: 'الأربع', Thu: 'الخميس', Fri: 'الجمعة', Sat: 'السبت' };
  var WORDRE = new RegExp('\\b(' + Object.keys(MON).concat(Object.keys(DAYS)).sort(function (a, b) { return b.length - a.length; }).join('|') + ')\\b', 'g');
  function words(t) { return t.length > 60 ? t : t.replace(WORDRE, function (w) { return MON[w] || DAYS[w] || w; }); }
  function tr(raw) {
    var t = raw.replace(/\s+/g, ' ').trim(); if (!t || !/[A-Za-z]/.test(t)) return null;
    if (AR[t]) return AR[t];
    for (var i = 0; i < PRE.length; i++) if (t.indexOf(PRE[i][0]) === 0) return PRE[i][1] + (AR[t.slice(PRE[i][0].length)] || words(t.slice(PRE[i][0].length)));
    if (/’s page — read only$/.test(t)) return 'صفحة ' + t.replace(/’s page — read only$/, '') + ' — للعرض بس';
    var w = words(t); return w !== t ? w : null;
  }
  var orig = new WeakMap(), touched = [];
  var SKIP = 'script,style,textarea,#mc,#mcb,#mq,#ptfix,.ptsw,#ptday,code,pre';
  function arText(root) {
    if (!root) return;
    if (root.nodeType === 3) { arNode(root); return; }
    if (root.nodeType !== 1 || (root.closest && root.closest(SKIP))) return;
    /* hidden parts of the page are skipped now and translated the moment they are shown (much faster switching) */
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: function (x) {
      if (x.nodeType === 1) return (x !== root && (x.hidden || /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(x.tagName))) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT; } }), n, L = [];
    while ((n = w.nextNode())) L.push(n);
    L.forEach(arNode);
    var els = [].slice.call(root.querySelectorAll ? root.querySelectorAll('[placeholder],[aria-label],[title]') : []);
    if (root.hasAttribute) els.unshift(root);
    els.forEach(function (e) {
      if (e.closest && e.closest(SKIP)) return;
      ['placeholder', 'aria-label', 'title'].forEach(function (a) {
        var v = e.getAttribute && e.getAttribute(a); if (!v) return; var x = tr(v);
        if (x && x !== v) { if (!e.hasAttribute('data-pt-' + a)) e.setAttribute('data-pt-' + a, v); e.setAttribute(a, x); }
      });
    });
  }
  function arNode(n) {
    var p = n.parentNode; if (!p || (p.closest && p.closest(SKIP))) return;
    var v = n.nodeValue, x = tr(v); if (!x) return;
    /* a choice in a list keeps its English value, so what is sent to the server never changes with the language */
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', v.trim());
    if (!orig.has(n)) { orig.set(n, v); touched.push(n); }
    var lead = v.match(/^\s*/)[0], tail = v.match(/\s*$/)[0];
    var nv = lead + x + tail; if (nv !== v) { busy = true; n.nodeValue = nv; busy = false; }
  }
  function enBack() {
    busy = true;
    touched.forEach(function (n) { if (n.isConnected && orig.has(n)) n.nodeValue = orig.get(n); });
    touched = []; orig = new WeakMap();
    ['placeholder', 'aria-label', 'title'].forEach(function (a) {
      [].slice.call(document.querySelectorAll('[data-pt-' + a + ']')).forEach(function (e) { e.setAttribute(a, e.getAttribute('data-pt-' + a)); e.removeAttribute('data-pt-' + a); });
    });
    busy = false;
  }
  function applyLang() {
    var html = document.documentElement;
    if (lang === 'ar') { html.setAttribute('lang', 'ar'); html.setAttribute('dir', 'rtl'); arText(document.body); }
    else { html.setAttribute('lang', 'en'); html.removeAttribute('dir'); enBack(); }
    paintSwitches();
  }

  /* ---------------- neon month pickers ---------------- */
  var MONTHRE = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر|\d{4}-\d{2})/i;
  function neon(root) {
    [].slice.call((root || document).querySelectorAll ? (root || document).querySelectorAll('select') : []).forEach(function (s) {
      if (s.classList.contains('pt-neon')) return;
      var lab = (s.getAttribute('aria-label') || '') + ' ' + (s.getAttribute('data-pt-aria-label') || '') + ' ' + s.id;
      var opt = s.options && s.options.length ? (s.options[0].text + ' ' + (s.options[s.options.length - 1].text || '')) : '';
      if (/month|^mon$|\b(mon|ceom|dlm|tlm)\b/i.test(lab) || MONTHRE.test(opt)) s.classList.add('pt-neon');
    });
  }

  /* ---------------- the two switches ---------------- */
  function mk(id, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'out'; b.id = id; b.addEventListener('click', fn); return b; }
  function toggleTheme() { theme = theme === 'dark' ? 'light' : 'dark'; LS.set('pt_theme', theme); applyTheme(); }
  /* the server remembers each person's language, so reminders (clock in / out) arrive in the same language */
  var langSent = '';
  function syncLang() {
    try {
      var r = window.__chgLast, t = r && r.token; if (!t || !(window.google && google.script && google.script.run)) return;
      var key = t + '|' + lang; if (langSent === key) return; langSent = key;
      google.script.run.withFailureHandler(function () { langSent = ''; }).portalSetLang(t, lang);
    } catch (e) {}
  }
  setInterval(syncLang, 4000);
  function toggleLang() { lang = lang === 'ar' ? 'en' : 'ar'; LS.set('pt_lang', lang); paintSwitches(); setTimeout(function () { applyLang(); syncLang(); }, 0); }
  var fix = null;
  function paintSwitches() {
    [].slice.call(document.querySelectorAll('.pt-th')).forEach(function (b) { b.textContent = theme === 'dark' ? '☀️' : '🌙'; b.title = theme === 'dark' ? 'Light mode' : 'Dark mode'; b.setAttribute('aria-label', b.title); });
    [].slice.call(document.querySelectorAll('.pt-lg')).forEach(function (b) { b.textContent = lang === 'ar' ? 'EN' : 'ع'; b.title = lang === 'ar' ? 'English' : 'عربي'; b.setAttribute('aria-label', b.title); });
  }
  function placeSwitches() {
    var top = document.querySelector('#app .topr'), app = document.getElementById('app');
    if (top && !top.querySelector('.ptsw')) {
      var g = document.createElement('span'); g.className = 'ptsw';
      var a = mk('ptTheme', toggleTheme); a.classList.add('pt-th'); var b = mk('ptLang', toggleLang); b.classList.add('pt-lg');
      g.appendChild(a); g.appendChild(b);
      var mb = document.getElementById('menubtn'); top.insertBefore(g, mb || top.firstChild);
    }
    if (!fix) {
      fix = document.createElement('div'); fix.id = 'ptfix'; fix.className = 'ptsw';
      var c = document.createElement('button'); c.type = 'button'; c.className = 'pt-th'; c.addEventListener('click', toggleTheme);
      var d = document.createElement('button'); d.type = 'button'; d.className = 'pt-lg'; d.addEventListener('click', toggleLang);
      fix.appendChild(c); fix.appendChild(d); document.body.appendChild(fix);
    }
    fix.hidden = !!(app && !app.hidden);      // floating switches only on the sign-in screen; inside the portal they sit in the top bar
    paintSwitches();
  }

  /* ---------------- keep everything applied as the page changes ---------------- */
  var busy = false, pend = [], qTimer = 0, cssDirty = false;
  function flush() {
    qTimer = 0; var L = pend; pend = [];
    if (touched.length > 4000) touched = touched.filter(function (n) { return n.isConnected; });
    placeSwitches();
    L.forEach(function (n) { if (lang === 'ar') arText(n); if (theme === 'dark' && n.nodeType === 1) darkInline(n); neon(n.nodeType === 1 ? n : n.parentNode); });
    neon(document); markTl();
    if (cssDirty && theme === 'dark') { cssDirty = false; buildDark(); }
  }
  new MutationObserver(function (ms) {
    if (busy) return;
    ms.forEach(function (m) {
      if (m.type === 'childList') [].forEach.call(m.addedNodes, function (n) {
        if (n.nodeType === 1 && n.tagName === 'STYLE' && n.id !== 'pt-dark' && n.id !== 'pt-base') cssDirty = true;
        if (n.nodeType === 1 && (n.id === 'pt-dark' || n.id === 'ptfix')) return;
        pend.push(n);
      });
      else if (m.type === 'characterData') pend.push(m.target);
      else if (m.type === 'attributes' && m.attributeName === 'style' && theme === 'dark' && !m.target.hasAttribute('data-pt-s')) pend.push(m.target);
      else if (m.type === 'attributes' && m.attributeName === 'hidden') pend.push(m.target);
    });
    if (pend.length && !qTimer) qTimer = setTimeout(flush, 60);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'hidden'] });

  /* ---------------- timeline: tap a day to see everyone who is off that day ---------------- */
  var dayCss = document.createElement('style');
  dayCss.textContent =
    '#tlg .tlc.pt-has,#tlg .tld{cursor:pointer}#tlg .tlc.pt-has:hover{outline:2px solid #00d9ff;outline-offset:-2px}' +
    '#tlg .tlc .pt-more{display:block;font-size:11px;font-weight:700;color:#007f99;margin-top:2px}' +
    '#ptday{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '#ptday[hidden]{display:none!important}' +
    '#ptday .bx{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:16px;max-width:420px;width:100%;max-height:80vh;overflow:auto;padding:18px 18px 14px;box-shadow:0 12px 40px rgba(0,0,0,.25);font-family:var(--f)}' +
    '#ptday .hd{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}#ptday h3{margin:0;font-size:18px}' +
    '#ptday .x{border:0;background:none;color:var(--mute);font-size:24px;line-height:1;cursor:pointer;padding:0 4px}' +
    '#ptday .ct{color:var(--mute);font-size:13px;margin-bottom:10px}#ptday h4{margin:12px 0 6px;font-size:14px}' +
    '#ptday ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}#ptday li{display:flex;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;font-size:14px}' +
    '#ptday li small{color:var(--mute);white-space:nowrap}.pt-tlhint{font-size:13px;color:var(--mute);margin:6px 0 0}';
  (document.head || document.documentElement).appendChild(dayCss);
  function tlData() { try { return typeof TLD !== 'undefined' ? TLD : window.TLD; } catch (e) { return window.TLD; } }
  function tlMonth() {
    try { if (typeof TLM !== 'undefined' && TLM) return TLM; } catch (e) {}
    var d = tlData(), it = d && d.items && d.items[0]; return it ? String(it.d).slice(0, 7) : '';
  }
  function L(en, ar) { return lang === 'ar' ? ar : en; }
  var dayBox = null;
  function showDay(key) {
    var d = tlData(); if (!d || !key) return;
    var list = (d.items || []).filter(function (i) { return i.d === key; }).sort(function (a, b) { return String(a.n).localeCompare(String(b.n)); });
    if (!list.length) return;
    var p = key.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
    var title = dt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    var groups = [
      [L('Leave', 'أجازات'), function (i) { return !/Permission|Remote|Mission/.test(i.t); }],
      [L('Permissions', 'أذونات'), function (i) { return /Permission/.test(i.t); }],
      [L('Remote', 'ريموت'), function (i) { return /Remote/.test(i.t); }],
      [L('Work mission', 'مأموريات'), function (i) { return /Mission/.test(i.t); }]
    ];
    var kind = function (i) {
      if (/Half/.test(i.t)) return L('Half day', 'نص يوم');
      if (/Casual/.test(i.t)) return L('Casual', 'عارضة');
      if (/Sick/.test(i.t)) return L('Sick', 'مرضي');
      if (/Permission/.test(i.t)) return i.t1 ? i.t1 + (i.t2 ? '–' + i.t2 : '') : '';
      if (/Annual/.test(i.t)) return L('Annual', 'اعتيادي');
      return '';
    };
    if (!dayBox) {
      dayBox = document.createElement('div'); dayBox.id = 'ptday'; dayBox.hidden = true;
      dayBox.addEventListener('click', function (e) { if (e.target === dayBox || (e.target.closest && e.target.closest('.x'))) dayBox.hidden = true; });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dayBox) dayBox.hidden = true; });
      document.body.appendChild(dayBox);
    }
    var bx = document.createElement('div'); bx.className = 'bx';
    var hd = document.createElement('div'); hd.className = 'hd';
    var h3 = document.createElement('h3'); h3.textContent = title;
    var x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', L('Close', 'إغلاق'));
    hd.appendChild(h3); hd.appendChild(x); bx.appendChild(hd);
    var ct = document.createElement('div'); ct.className = 'ct'; ct.textContent = L(list.length + (list.length === 1 ? ' person' : ' people'), list.length + (list.length === 1 ? ' شخص' : list.length <= 10 ? ' أشخاص' : ' شخص')); bx.appendChild(ct);
    groups.forEach(function (gp) {
      var G = list.filter(gp[1]); if (!G.length) return;
      var h4 = document.createElement('h4'); h4.textContent = gp[0] + ' (' + G.length + ')'; bx.appendChild(h4);
      var ul = document.createElement('ul');
      G.forEach(function (i) {
        var li = document.createElement('li'); var nm = document.createElement('span'); nm.textContent = i.n;
        li.appendChild(nm); var k = kind(i); if (k) { var sm = document.createElement('small'); sm.textContent = k; li.appendChild(sm); }
        ul.appendChild(li);
      });
      bx.appendChild(ul);
    });
    dayBox.replaceChildren(bx); dayBox.hidden = false;
  }
  function cellKey(c) {
    if (c.classList.contains('tld')) {   // phone list view: the heading holds the date
      var d = tlData(); var idx = [].indexOf.call(c.parentNode.querySelectorAll('.tld'), c);
      var keys = Object.keys(((d && d.items) || []).reduce(function (o, i) { o[i.d] = 1; return o; }, {})).sort();
      return keys[idx] || '';
    }
    var b = c.querySelector('b'), m = tlMonth(); if (!b || !m) return '';
    var n = parseInt(String(b.textContent).replace(/[٠-٩]/g, function (x) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(x); }), 10);
    return n ? m + '-' + (n < 10 ? '0' : '') + n : '';
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('#tlg .tlc, #tlg .tld'); if (!c || c.classList.contains('x')) return;
    var k = cellKey(c); if (k) showDay(k);
  });
  function markTl() {
    var g = document.getElementById('tlg'); if (!g) return;
    [].slice.call(g.querySelectorAll('.tlc')).forEach(function (c) {
      var n = c.querySelectorAll('.tlx').length;
      c.classList.toggle('pt-has', n > 0);
    });
    var box = document.getElementById('tlbox');
    if (box && !box.querySelector('.pt-tlhint')) {
      var hint = document.createElement('p'); hint.className = 'pt-tlhint'; hint.textContent = 'Tap any day to see everyone who is off that day.';
      g.parentNode.insertBefore(hint, g);
    }
  }
  var stuck = false;
  window.addEventListener('scroll', function () {
    var t = document.querySelector('#app>.top'); if (!t) return;
    var on = (window.scrollY || document.documentElement.scrollTop) > 30;
    if (on !== stuck) { stuck = on; t.classList.toggle('pt-stuck', on); }
  }, { passive: true });
  function start() { placeSwitches(); neon(document); applyTheme(); applyLang(); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
