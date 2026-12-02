/* Change portal — runs the portal page directly on this site (no Google frame).
   Every portal action goes straight to the portal server; screens that only show data open instantly
   from this phone's last copy and refresh themselves a moment later. */
(function () {
  var EXEC = 'https://script.google.com/macros/s/AKfycby3-ug73lkNZkuNkZeN8d8oUTe8WWQv8DrIWhFOjG-N5yMU92zmqoNzv463bK0PYJ4Piw/exec';
  /* Some iPhones block any call to Google from this site. Those phones talk to the portal through the
     company's go-between address instead; the choice is remembered on the phone. */
  var PX = 'https://change-portal-api.vercel.app/api/p';
  function via() { try { return localStorage.getItem('p_via') === 'px' ? PX : EXEC; } catch (e) { return EXEC; } }
  function tfetch(u, o, ms) {
    return new Promise(function (ok, no) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; no(new Error('timeout')); } }, ms);
      fetch(u, o).then(function (r) { if (!done) { done = true; clearTimeout(t); ok(r); } }, function (e) { if (!done) { done = true; clearTimeout(t); no(e); } });
    });
  }
  /* reads may switch to the go-between if Google does not answer; saves never retry, so nothing is sent twice */
  function call(body, safe) {
    var u = via(), o = { method: 'POST', body: body };
    /* clocking always goes through the go-between, which tells the server whether this device is on the office network */
    if (/"fn":"portalClock(Status)?"/.test(body)) return tfetch(PX, o, 45000).catch(function () { return tfetch(EXEC, o, 45000); });
    if (u === PX || !safe) return tfetch(u, o, 45000);
    return tfetch(u, o, 8000).catch(function () { try { localStorage.setItem('p_via', 'px'); } catch (e) {} return tfetch(PX, o, 45000); });
  }
  window.chgVia = { exec: EXEC, px: PX, via: via, tfetch: tfetch };
  var READ = /^portal(MyRequests|Inbox|Timeline|ClockStatus|Employees|Me|CanView|HRData|HRPage|CanHR|ReqTargets|Apps|PayMonths|PayBlock|Daily|Profile|ComplaintsMine|ComplaintsAll|Attendance|Resume|ViewAtt|ViewAs|DayTypes)$/;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function clearCache() { try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('gc_') === 0) localStorage.removeItem(k); }); } catch (e) {} }
  /* Requests, cancelling and approvals show on screen the moment the button is pressed; the server
     confirms a second or two later. If the server refuses, the screen goes back and the message shows. */
  var LAST = {}, FAST = { portalRequest: 1, portalDecide: 1, portalCancel: 1 };
  function dmy(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function post(name, args) {
    return call(JSON.stringify({ act: 'call', fn: name, args: args }), false)
      .then(function (r) { return r.json(); }, function () { throw new Error('No connection. Check your internet and try again.'); })
      .then(function (d) { if (!d.ok) throw new Error(d.err || 'Something went wrong.'); return d.r === undefined ? null : d.r; });
  }
  function fast(name, args, ok, fail) {
    var src = name === 'portalDecide' ? 'portalInbox' : 'portalMyRequests', before = LAST[src], guess = null, q = args[1];
    if (name === 'portalCancel' && /^tmp/.test(String(args[1]))) { if (fail) setTimeout(function () { fail(new Error('Still sending this request, try again in a second.')); }, 0); return; }
    if (name === 'portalRequest' && Array.isArray(before) && q && !q.for) {
      var t = new Date(), today = ('0' + t.getDate()).slice(-2) + '/' + ('0' + (t.getMonth() + 1)).slice(-2) + '/' + t.getFullYear();
      guess = [{ id: 'tmp' + Date.now(), sub: today, type: q.type, from: dmy(q.from), to: dmy(q.to || q.from), t1: q.t1 || '', t2: q.t2 || '', days: '', st: 'Sending…', waiting: '', note: '', alt: '', linked: '', flag: '', log: '' }].concat(before);
    }
    if (name === 'portalCancel' && Array.isArray(before)) guess = clone(before).map(function (r) { if (r.id === args[1]) { r.st = 'Cancelled'; r.alt = ''; } return r; });
    if (name === 'portalDecide' && before && before.rows) { guess = clone(before); guess.rows.forEach(function (r) { if (r.id === args[1]) { r.st = args[2] ? 'Approved' : 'Rejected'; r.canAct = false; r.waiting = ''; } }); }
    var shown = false;
    if (guess && ok) { shown = true; LAST[src] = guess; try { ok(guess); } catch (e) {} }
    post(name, args).then(function (r) {
      if (name === 'portalDecide') LAST.portalInbox = r; else if (!(name === 'portalRequest' && q && q.for)) LAST.portalMyRequests = r;
      if (!shown) { ok && ok(r); return; }
      /* refresh the list quietly so a form the person already started is not cleared */
      try { if (name === 'portalDecide' && window.renderInbox) renderInbox(r); else if (name !== 'portalDecide' && window.renderReq) renderReq(r); else ok && ok(r); } catch (e) {}
    }, function (e) {
      if (shown) {
        LAST[src] = before;
        try { if (name === 'portalDecide' && window.renderInbox) renderInbox(before); else if (window.renderReq) renderReq(before); } catch (x) {}
        if (name === 'portalRequest' && q) { try { window.rqOpen && rqOpen(true); var set = function (id, v) { var el = document.getElementById(id); if (el && v != null) el.value = v; }; set('rqt', q.type); window.rqMode && rqMode(); set('rqa', q.from); set('rqb', q.to); set('rq1', q.t1); set('rq2', q.t2); } catch (x) {} }
        if (name === 'portalDecide') { var m = document.getElementById('ibmsg'); if (m) { m.hidden = false; m.textContent = e.message; } }
      }
      if (fail) try { fail(e); } catch (x) {}
    });
  }
  function runner(ok, fail) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        if (name === 'withUserObject') return function () { return runner(ok, fail); };
        return function () {
          var args = [].slice.call(arguments), read = READ.test(String(name)), key = 'gc_' + String(name) + '_' + JSON.stringify(args), sent = null;
          if (FAST[name]) return fast(String(name), args, ok, fail);
          if (read) { var c = ls(key); if (c !== null) { sent = c; try { if ((name === 'portalMyRequests' || name === 'portalInbox') && !LAST[name]) LAST[name] = JSON.parse(c); } catch (e) {} setTimeout(function () { try { ok && ok(JSON.parse(c)); } catch (e) {} }, 0); } }
          call(JSON.stringify({ act: 'call', fn: String(name), args: args }), read)
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (!d.ok) { if (read) ls(key, null); if (fail && (sent === null || /session|sign in/i.test(d.err || ''))) fail(new Error(d.err || 'Something went wrong.')); return; }
              var s = JSON.stringify(d.r === undefined ? null : d.r);
              if (read) { if (s.length < 900000) ls(key, s); if (name === 'portalMyRequests' || name === 'portalInbox') LAST[name] = d.r; }
              if (s !== sent && ok) ok(d.r);
            })
            .catch(function (e) { if (sent === null && fail) fail(new Error('No connection. Check your internet and try again.')); });
        };
      }
    });
  }
  window.google = { script: { run: runner(null, null), host: { close: function () {} } } };

  /* sign-in key and phone notifications (the portal page sends these as messages) */
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  OneSignalDeferred.push(async function (OS) {
    await OS.init({ appId: 'c42c835b-0cae-4106-a00c-19e0771f779e', safari_web_id: 'web.onesignal.auto.162dc776-ab2c-42c2-8206-1135116280d4', serviceWorkerPath: 'sw.js', serviceWorkerParam: { scope: '/' } });
  });
  var linked = null;
  /* What this phone can do with notifications:
     ok      – can ask for permission now (Android, desktop, iPhone app from the Home Screen)
     ios_add – iPhone 16.4+ opened in Safari: must be added to the Home Screen first
     ios_old – iPhone older than 16.4: Apple does not allow web notifications
     inapp   – opened inside WhatsApp / Facebook / Instagram: must open in the phone's browser
     denied  – the person blocked notifications before
     on      – already on */
  function iosVer() { var m = /OS (\d+)_(\d+)/.exec(navigator.userAgent); return m ? Number(m[1]) + Number(m[2]) / 100 : 0; }
  function nState() {
    var ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|TikTok|; wv\)/.test(ua)) return 'inapp';
    if (ios) { var v = iosVer(); if (v && v < 16.04) return 'ios_old'; if (!standalone) return 'ios_add'; }
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return ios ? 'ios_add' : 'ios_old';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission === 'granted') return 'on';
    return 'ok';
  }
  var MSG = {
    ok: 'فعّل الإشعارات عشان يوصلك كل جديد في طلباتك وأجازات التيم',
    ios_add: 'عشان توصلك الإشعارات على الآيفون: دوس زرار المشاركة ⬆️ تحت، وبعدين «إضافة إلى الشاشة الرئيسية»، وافتح البورتال من الأيقونة الجديدة.',
    ios_old: 'الإشعارات محتاجة تحديث الآيفون لـ iOS 16.4 أو أحدث (الإعدادات ← عام ← تحديث البرنامج).',
    inapp: 'إنت فاتح البورتال من جوه تطبيق تاني. افتحه من Chrome أو Safari عشان الإشعارات تشتغل.',
    denied: 'الإشعارات مقفولة عندك. افتحها من إعدادات المتصفح: علامة القفل 🔒 جنب اللينك ← الإشعارات ← سماح. (على الآيفون: الإعدادات ← الإشعارات ← Change)'
  };
  function subscribe(OS) {
    try { if (OS && OS.User && OS.User.PushSubscription && !OS.User.PushSubscription.optedIn) OS.User.PushSubscription.optIn(); } catch (e) {}
  }
  /* must run straight inside the tap, or iPhones refuse to show the permission question */
  function askNow() {
    var OS = window.OneSignal;
    var p = (OS && OS.Notifications && OS.Notifications.requestPermission) ? OS.Notifications.requestPermission() : (window.Notification ? Notification.requestPermission() : null);
    Promise.resolve(p).then(function () {
      OneSignalDeferred.push(function (O) { subscribe(O); if (linked) { try { O.login(linked); } catch (e) {} } });
      setTimeout(function () { var st = nState(); if (st !== 'on') bar(true, st); }, 800);
    }).catch(function () {});
  }
  function bar(on, st) {
    st = st || 'ok';
    var b = document.getElementById('chg-nb');
    if (!b && on && document.body) {
      b = document.createElement('div'); b.id = 'chg-nb';
      b.setAttribute('style', 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));background:#0a0a0a;color:#fff;border-radius:14px;padding:12px 14px;display:none;gap:10px;align-items:center;z-index:99999;direction:rtl;font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif');
      b.innerHTML = '<span style="flex:1"></span><button style="border:0;border-radius:10px;padding:8px 12px;font-weight:700;background:#fff;color:#000;white-space:nowrap">تفعيل</button><button style="border:0;border-radius:10px;padding:8px 12px;background:transparent;color:#bbb;white-space:nowrap">بعدين</button>';
      b.children[1].onclick = function () { bar(false); askNow(); };
      b.children[2].onclick = function () { bar(false); ls('nbSkip', String(Date.now())); };
      document.body.appendChild(b);
    }
    if (!b) return;
    if (on) { b.children[0].textContent = MSG[st] || MSG.ok; b.children[1].style.display = st === 'ok' ? '' : 'none'; b.children[2].textContent = st === 'ok' ? 'بعدين' : 'تمام'; }
    b.style.display = on ? 'flex' : 'none';
  }
  /* "later" hides the bar for 3 days, then it asks again */
  function skipped() { var t = Number(ls('nbSkip') || 0); return t > 1 && Date.now() - t < 3 * 864e5; }
  function pushLink(pid) {
    if (linked === pid) return; linked = pid;
    OneSignalDeferred.push(async function (OS) {
      try {
        if (pid) {
          await OS.login(pid);
          var st = nState();
          if (st === 'on') subscribe(OS);
          else if (!skipped()) bar(true, st);
        } else { await OS.logout(); bar(false); }
      } catch (e) {}
    });
    /* if the notification service could not load (blocked network or old phone) still explain what to do */
    setTimeout(function () { if (pid && !window.OneSignal) { var st = nState(); if (st !== 'on' && st !== 'ok' && !skipped()) bar(true, st); } }, 8000);
  }
  window.chgPush = function () { return { state: nState(), ios: iosVer(), linked: !!linked, os: !!window.OneSignal, id: (window.OneSignal && OneSignal.User && OneSignal.User.PushSubscription && OneSignal.User.PushSubscription.id) || '' }; };
  window.addEventListener('message', function (e) {
    var o = String(e.origin || '');
    if (o !== location.origin && !/^https:\/\/([a-z0-9-]+\.)*(googleusercontent\.com|script\.google\.com)$/.test(o)) return;
    var d = e.data || {};
    if (d.change === 'rem') { if (d.k) ls('chg_rem', d.k); else { if (o !== location.origin) ls('chg_rem', null); clearCache(); } }
    if (d.change === 'getrem' && e.source && o !== location.origin) { try { e.source.postMessage({ change: 'rem', k: ls('chg_rem') || '' }, o); } catch (x) {} }
    if (d.change === 'push') pushLink(d.pid || '');
  });
})();
