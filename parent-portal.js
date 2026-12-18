/* ═══════════════════════════════════════════════════════════════════════
   👨‍👩‍👧 بوابة ولي الأمر — parent-portal.js
   ───────────────────────────────────────────────────────────────────────
   - زر «أنا ولي أمر» في شاشة الدخول (الويب وتطبيق الجوال؛ لا يظهر في نسخة الويندوز).
   - يدخل ولي الأمر بالرابط الذي أرسلته المدرسة (…?parent=رمز) أو بلصق الرابط/الرمز أو بمسح QR.
   - يُحفظ الرمز في الجهاز فيفتح التطبيق مباشرة على البوابة في المرات التالية، و«خروج» يمسحه.
   - البيانات من خدمة parent-portal في السحابة دائماً (حتى لو كان الجهاز في الوضع المحلي)،
     وهي قراءة فقط لأبناء هذا الولي وحدهم. قاعدة البيانات نفسها مغلقة أمام الزائر.
   - آخر نسخة تُحفظ في الجهاز وتُعرض عند ضعف الإنترنت أو انقطاعه مع تنبيه بتاريخها.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    if (window.RahafParentPortal) return;

    var CLOUD_URL = 'https://xxilikquifgvewemglfu.supabase.co';
    var CLOUD_KEY = 'sb_publishable_aytzkTv9biooxSeKuu0Cgg_fij1E-he';
    var ENDPOINT = CLOUD_URL + '/functions/v1/parent-portal';
    var K_TOKEN = 'rahaf_parent_token', K_CACHE = 'rahaf_parent_cache';
    var TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;

    var S = { data: null, child: 0, tab: 'grades', fromCache: false, fromLogin: false, busy: false, scanStop: null };

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function ls(k, v) {
        try {
            if (v === undefined) return localStorage.getItem(k);
            if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
        } catch (e) { return null; }
    }
    function money(n) {
        var v = Number(n) || 0;
        return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }
    function cur() { return (S.data && S.data.school && S.data.school.currency) || ''; }
    function fmtDate(d) {
        if (!d) return '';
        try { return new Date(d).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }); } catch (e) { return d; }
    }
    function fmtWhen(d) {
        try { return new Date(d).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
    }
    function levelColor(p) {
        if (p == null) return '#94A3B8';
        return p >= 90 ? '#059669' : p >= 80 ? '#0284C7' : p >= 65 ? '#7C3AED' : p >= 50 ? '#D97706' : '#DC2626';
    }
    function method(m) {
        return { cash: 'نقداً', bank: 'تحويل بنكي', transfer: 'تحويل', bank_transfer: 'تحويل بنكي', card: 'بطاقة', check: 'شيك', cheque: 'شيك', wallet: 'محفظة' }[m] || (m || '');
    }

    /* ── استخراج الرمز من رابط أو نص ── */
    function extractToken(text) {
        var t = String(text || '').trim();
        if (!t) return '';
        var m = t.match(/[?&#]parent=([^&#\s]+)/);
        if (m) { try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; } }
        t = t.replace(/[\s"'<>]/g, '');
        return TOKEN_RE.test(t) ? t : '';
    }

    /* ── الاتصال بالخدمة (قراءة فقط، فتُعاد المحاولة عند ضعف الشبكة) ── */
    function callPortal(token) {
        var attempt = 0;
        function once() {
            attempt++;
            var ctl = window.AbortController ? new AbortController() : null;
            var timer = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : null;
            return fetch(ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: CLOUD_KEY },
                body: JSON.stringify({ token: token }),
                signal: ctl ? ctl.signal : undefined,
                cache: 'no-store'
            }).then(function (r) {
                if (timer) clearTimeout(timer);
                return r.json().catch(function () { return {}; }).then(function (j) {
                    if (r.ok) return j;
                    var err = new Error(j && j.error || ('http_' + r.status));
                    err.code = (j && j.error) || 'http';
                    err.final = r.status === 401 || r.status === 403;
                    throw err;
                });
            }).catch(function (e) {
                if (timer) clearTimeout(timer);
                if (e.final || attempt >= 3) { if (!e.code) e.code = 'network'; throw e; }
                return new Promise(function (res) { setTimeout(res, 1000 * Math.pow(2, attempt - 1)); }).then(once);
            });
        }
        return once();
    }

    /* ═══════════════ الواجهة ═══════════════ */
    function injectCss() {
        if (document.getElementById('pp-css')) return;
        var c = '';
        c += '#pp-root{position:fixed;inset:0;z-index:2147483600;background:#F1F5F9;overflow:auto;-webkit-overflow-scrolling:touch;direction:rtl;font-family:Cairo,system-ui,sans-serif;color:#0F172A;}';
        c += '#pp-root *{box-sizing:border-box;}#pp-root button{font-family:inherit;cursor:pointer;}';
        c += '.pp-wrap{max-width:760px;margin:0 auto;padding:0 14px 40px;}';
        c += '.pp-hero{background:linear-gradient(135deg,#0ea5e9,#0369a1);color:#FFF;padding:calc(18px + env(safe-area-inset-top)) 16px 54px;border-radius:0 0 26px 26px;}';
        c += '.pp-hero-in{max-width:760px;margin:0 auto;display:flex;align-items:center;gap:12px;}';
        c += '.pp-logo{width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;font-size:24px;overflow:hidden;flex-shrink:0;}.pp-logo img{width:100%;height:100%;object-fit:contain;background:#FFF;}';
        c += '.pp-hero h1{margin:0;font-size:17px;font-weight:900;line-height:1.4;color:#FFF!important;}.pp-hero p{margin:2px 0 0;font-size:12.5px;opacity:.92;font-weight:700;color:#FFF!important;}';
        c += '.pp-hbtn{border:0;background:rgba(255,255,255,.18);color:#FFF;border-radius:12px;padding:8px 11px;font-size:12.5px;font-weight:800;white-space:nowrap;}.pp-hbtn:active{background:rgba(255,255,255,.3);}';
        c += '.pp-sp{flex:1;}';
        c += '.pp-card{background:#FFF;border-radius:18px;box-shadow:0 4px 18px rgba(15,23,42,.07);border:1px solid #E2E8F0;padding:16px;margin-top:12px;}';
        c += '.pp-kids{display:flex;gap:8px;overflow-x:auto;margin-top:-38px;padding:4px 2px 6px;scrollbar-width:none;}.pp-kids::-webkit-scrollbar{display:none;}';
        c += '.pp-kid{flex:0 0 auto;display:flex;align-items:center;gap:8px;background:#FFF;border:2px solid transparent;border-radius:16px;padding:9px 14px;box-shadow:0 4px 14px rgba(15,23,42,.1);font-weight:900;font-size:13.5px;color:#334155;}';
        c += '.pp-kid.on{border-color:#0ea5e9;color:#0369a1;}.pp-av{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#E0F2FE;font-size:16px;}';
        c += '.pp-sum{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;}.pp-stat{background:#F8FAFC;border-radius:14px;padding:12px;border:1px solid #EEF2F7;}.pp-stat b{display:block;font-size:18px;font-weight:900;}.pp-stat>span{font-size:11.5px;color:#64748B;font-weight:800;}';
        c += '.pp-tabs{display:flex;gap:6px;margin-top:12px;background:#E2E8F0;border-radius:14px;padding:4px;}.pp-tab{flex:1;border:0;background:transparent;border-radius:11px;padding:9px 4px;font-size:12.5px;font-weight:900;color:#475569;}.pp-tab.on{background:#FFF;color:#0369a1;box-shadow:0 1px 4px rgba(15,23,42,.12);}';
        c += '.pp-h{font-size:14.5px;font-weight:900;margin:0 0 10px;display:flex;align-items:center;gap:8px;}.pp-muted{color:#64748B;font-size:12.5px;font-weight:700;line-height:1.8;}';
        c += '.pp-period{border:1px solid #E2E8F0;border-radius:14px;margin-top:10px;overflow:hidden;}.pp-period>summary{list-style:none;padding:12px 14px;font-weight:900;font-size:14px;display:flex;align-items:center;gap:8px;background:#F8FAFC;cursor:pointer;}.pp-period>summary::-webkit-details-marker{display:none;}.pp-period[open]>summary{border-bottom:1px solid #E2E8F0;}';
        c += '.pp-subj{padding:10px 14px;border-bottom:1px solid #F1F5F9;}.pp-subj:last-child{border-bottom:0;}.pp-subj-top{display:flex;align-items:center;gap:8px;font-weight:900;font-size:13.5px;}.pp-bar{height:7px;border-radius:99px;background:#EEF2F7;overflow:hidden;margin-top:7px;}.pp-bar i{display:block;height:100%;border-radius:99px;}';
        c += '.pp-parts{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;}.pp-part{font-size:11.5px;font-weight:800;color:#475569;background:#F1F5F9;border-radius:8px;padding:3px 8px;}';
        c += '.pp-tbl{width:100%;border-collapse:collapse;font-size:13px;}.pp-tbl th{text-align:right;font-size:11.5px;color:#64748B;font-weight:900;padding:8px 6px;border-bottom:2px solid #E2E8F0;}.pp-tbl td{padding:9px 6px;border-bottom:1px solid #F1F5F9;font-weight:800;}.pp-tbl td.n{white-space:nowrap;}';
        c += '.pp-pay{display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid #F1F5F9;}.pp-pay:last-child{border-bottom:0;}.pp-pay-ic{width:38px;height:38px;border-radius:12px;background:#DCFCE7;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;}';
        c += '.pp-ann{display:flex;gap:10px;padding:11px 0;border-bottom:1px solid #F1F5F9;font-weight:800;font-size:13.5px;line-height:1.8;}.pp-ann:last-child{border-bottom:0;}';
        c += '.pp-banner{margin-top:10px;background:#FEF3C7;color:#92400E;border:1px solid #FCD34D;border-radius:12px;padding:9px 12px;font-size:12.5px;font-weight:800;}';
        c += '.pp-empty{text-align:center;padding:22px 10px;color:#64748B;font-weight:800;font-size:13px;}.pp-empty i{display:block;font-style:normal;font-size:34px;margin-bottom:6px;}';
        c += '.pp-entry{max-width:440px;margin:0 auto;padding:calc(28px + env(safe-area-inset-top)) 18px 30px;}';
        c += '.pp-entry .pp-big{width:74px;height:74px;border-radius:22px;background:linear-gradient(135deg,#0ea5e9,#0369a1);display:flex;align-items:center;justify-content:center;font-size:36px;margin:10px auto 12px;box-shadow:0 12px 30px rgba(2,132,199,.35);}';
        c += '.pp-entry h2{text-align:center;margin:0;font-size:20px;font-weight:900;}.pp-entry .pp-muted{text-align:center;margin:6px 0 16px;}';
        c += '.pp-in{width:100%;border:2px solid #E2E8F0;border-radius:14px;padding:13px 14px;font-family:inherit;font-size:14px;font-weight:700;background:#FFF;direction:ltr;text-align:left;}.pp-in:focus{outline:none;border-color:#0ea5e9;box-shadow:0 0 0 4px rgba(14,165,233,.15);}';
        c += '.pp-btn{width:100%;border:0;border-radius:14px;padding:13px;font-size:15px;font-weight:900;color:#FFF;background:linear-gradient(135deg,#0ea5e9,#0284c7);margin-top:10px;box-shadow:0 8px 20px rgba(2,132,199,.3);}.pp-btn:disabled{opacity:.6;}';
        c += '.pp-btn2{width:100%;border:2px solid #BAE6FD;border-radius:14px;padding:11px;font-size:14px;font-weight:900;color:#0369a1;background:#FFF;margin-top:10px;}';
        c += '.pp-link{display:block;margin:16px auto 0;border:0;background:none;color:#64748B;font-weight:800;font-size:13px;text-decoration:underline;}';
        c += '.pp-err{margin-top:10px;color:#B91C1C;background:#FEF2F2;border:1px solid #FECACA;border-radius:12px;padding:10px 12px;font-size:13px;font-weight:800;display:none;}';
        c += '.pp-help{margin-top:18px;background:#FFF;border:1px dashed #CBD5E1;border-radius:14px;padding:12px 14px;font-size:12.5px;color:#475569;font-weight:700;line-height:1.9;}';
        c += '.pp-load{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:60vh;gap:12px;font-weight:900;color:#475569;}.pp-spin{width:40px;height:40px;border:4px solid #E2E8F0;border-top-color:#0ea5e9;border-radius:50%;animation:pp-r .8s linear infinite;}@keyframes pp-r{to{transform:rotate(360deg)}}';
        c += '.pp-scan{position:fixed;inset:0;z-index:2147483601;background:#000;display:flex;flex-direction:column;}.pp-scan video{flex:1;width:100%;object-fit:cover;}.pp-scan-bar{padding:14px;padding-bottom:calc(14px + env(safe-area-inset-bottom));display:flex;gap:10px;align-items:center;color:#FFF;font-weight:800;font-size:13px;}';
        c += '.pp-scan-frame{position:absolute;top:50%;left:50%;width:min(64vw,280px);height:min(64vw,280px);transform:translate(-50%,-60%);border:3px solid rgba(255,255,255,.9);border-radius:22px;box-shadow:0 0 0 2000px rgba(0,0,0,.35);pointer-events:none;}';
        c += '.pp-foot{text-align:center;color:#94A3B8;font-size:11.5px;font-weight:700;margin-top:18px;}';
        c += '@media (min-width:640px){.pp-sum{grid-template-columns:repeat(4,1fr);}}';
        var st = document.createElement('style');
        st.id = 'pp-css';
        st.textContent = c;
        document.head.appendChild(st);
    }

    function root() {
        var r = document.getElementById('pp-root');
        if (!r) {
            injectCss();
            r = document.createElement('div');
            r.id = 'pp-root';
            r.setAttribute('role', 'main');
            document.body.appendChild(r);
            document.documentElement.classList.add('rahaf-parent-mode');
        }
        return r;
    }

    /* ── شاشة الدخول ── */
    function showEntry(msg) {
        stopScan();
        var canScan = !!(window.BarcodeDetector && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
        root().innerHTML =
            '<div class="pp-entry">' +
                '<div class="pp-big">👨‍👩‍👧</div>' +
                '<h2>بوابة ولي الأمر</h2>' +
                '<div class="pp-muted">تابع درجات أبنائك ورسومهم ودفعاتهم وإعلانات المدرسة</div>' +
                '<input class="pp-in" id="pp-code" placeholder="الصق الرابط أو الرمز هنا" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url">' +
                '<button class="pp-btn" id="pp-go">دخول ←</button>' +
                (navigator.clipboard && navigator.clipboard.readText ? '<button class="pp-btn2" id="pp-paste">📋 لصق الرابط المنسوخ</button>' : '') +
                (canScan ? '<button class="pp-btn2" id="pp-scan">📷 مسح رمز QR من المدرسة</button>' : '') +
                '<div class="pp-err" id="pp-err"></div>' +
                '<div class="pp-help">💡 <b>من أين أحصل على الرابط؟</b><br>تُرسله لك المدرسة عبر واتساب، أو تعرض لك رمز QR. انسخ الرابط من الرسالة والصقه هنا مرة واحدة فقط — بعدها يفتح التطبيق مباشرة على حساب أبنائك.</div>' +
                (S.fromLogin ? '<button class="pp-link" id="pp-back">↩ رجوع إلى دخول المدرسة</button>' : '') +
            '</div>';
        var inp = document.getElementById('pp-code');
        var go = document.getElementById('pp-go');
        function submit() {
            var t = extractToken(inp.value);
            if (!t) return showErr('الرابط أو الرمز غير صحيح. انسخ الرابط كاملاً من رسالة المدرسة.');
            ls(K_TOKEN, t);
            ls(K_CACHE, null);
            load(true);
        }
        go.onclick = submit;
        inp.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
        var p = document.getElementById('pp-paste');
        if (p) p.onclick = function () {
            navigator.clipboard.readText().then(function (txt) {
                inp.value = txt || '';
                if (extractToken(txt)) submit(); else showErr('لم نجد رابطاً صالحاً في المنسوخ. الصقه يدوياً في الخانة.');
            }).catch(function () { inp.focus(); showErr('اضغط مطولاً على الخانة واختر «لصق».'); });
        };
        var sc = document.getElementById('pp-scan');
        if (sc) sc.onclick = startScan;
        var b = document.getElementById('pp-back');
        if (b) b.onclick = close;
        if (msg) showErr(msg);
    }
    function showErr(m) {
        var e = document.getElementById('pp-err');
        if (e) { e.textContent = m; e.style.display = 'block'; }
    }

    /* ── مسح QR بالكاميرا (BarcodeDetector) ── */
    function startScan() {
        var det;
        try { det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { return showErr('مسح QR غير مدعوم في هذا الجهاز — الصق الرابط بدلاً منه.'); }
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (stream) {
            var ov = document.createElement('div');
            ov.className = 'pp-scan';
            ov.innerHTML = '<video playsinline muted autoplay></video><div class="pp-scan-frame"></div><div class="pp-scan-bar"><span class="pp-sp">وجّه الكاميرا نحو رمز QR</span><button class="pp-hbtn" id="pp-scan-x">إلغاء</button></div>';
            document.body.appendChild(ov);
            var v = ov.querySelector('video');
            v.srcObject = stream;
            var alive = true, timer = null;
            S.scanStop = function () {
                alive = false;
                if (timer) clearTimeout(timer);
                stream.getTracks().forEach(function (t) { t.stop(); });
                ov.remove();
                S.scanStop = null;
            };
            ov.querySelector('#pp-scan-x').onclick = stopScan;
            (function tick() {
                if (!alive) return;
                det.detect(v).then(function (codes) {
                    var hit = null;
                    (codes || []).some(function (c) { var t = extractToken(c.rawValue); if (t) { hit = t; return true; } return false; });
                    if (hit) { stopScan(); ls(K_TOKEN, hit); ls(K_CACHE, null); load(true); }
                    else timer = setTimeout(tick, 350);
                }).catch(function () { timer = setTimeout(tick, 600); });
            })();
        }).catch(function () { showErr('لم نتمكن من فتح الكاميرا. اسمح للتطبيق باستخدامها أو الصق الرابط.'); });
    }
    function stopScan() { if (S.scanStop) S.scanStop(); }

    /* ── تحميل البيانات ── */
    function load(fresh) {
        var token = ls(K_TOKEN);
        if (!token) return showEntry();
        if (S.busy) return;
        S.busy = true;
        var cached = null;
        try { cached = JSON.parse(ls(K_CACHE) || 'null'); } catch (e) {}
        if (cached && cached.data && !S.data) { S.data = cached.data; S.fromCache = cached.at; render(); }
        else if (!S.data || fresh) root().innerHTML = '<div class="pp-load"><div class="pp-spin"></div>جاري تحميل بيانات أبنائك…</div>';
        callPortal(token).then(function (d) {
            S.busy = false;
            S.data = d;
            S.fromCache = false;
            if (S.child >= (d.children || []).length) S.child = 0;
            ls(K_CACHE, JSON.stringify({ at: new Date().toISOString(), data: d }));
            render();
        }).catch(function (e) {
            S.busy = false;
            if (e.code === 'invalid_token' || e.code === 'expired' || e.code === 'school_inactive') {
                ls(K_TOKEN, null); ls(K_CACHE, null); S.data = null;
                showEntry(e.code === 'expired' ? 'انتهت صلاحية الرابط. اطلب من المدرسة رابطاً جديداً.' :
                    e.code === 'school_inactive' ? 'حساب المدرسة غير مفعّل حالياً. تواصل مع المدرسة.' :
                    'الرابط غير صالح أو أُلغي. اطلب من المدرسة رابطاً جديداً.');
                return;
            }
            if (S.data) { S.fromCache = S.fromCache || (cached && cached.at) || true; render(); }
            else root().innerHTML = '<div class="pp-entry"><div class="pp-empty"><i>📶</i>تعذّر الاتصال بالإنترنت.<br>تحقق من الشبكة ثم حاول مرة أخرى.</div><button class="pp-btn" id="pp-retry">إعادة المحاولة</button><button class="pp-link" id="pp-out">تسجيل الخروج من البوابة</button></div>';
            var r = document.getElementById('pp-retry'); if (r) r.onclick = function () { load(true); };
            var o = document.getElementById('pp-out'); if (o) o.onclick = logout;
        });
    }

    /* ── لوحة ولي الأمر ── */
    function render() {
        var d = S.data;
        if (!d) return;
        var kids = d.children || [];
        var k = kids[S.child];
        var sc = d.school || {};
        var html = '<div class="pp-hero"><div class="pp-hero-in">' +
            '<div class="pp-logo">' + (sc.logo_url ? '<img src="' + esc(sc.logo_url) + '" alt="" onerror="this.remove()">' : '🏫') + '</div>' +
            '<div class="pp-sp"><h1>' + esc(sc.name || 'المدرسة') + '</h1><p>👋 ' + esc((d.guardian && d.guardian.name) || 'ولي الأمر') + (d.year ? ' · العام ' + esc(d.year.name) : '') + '</p></div>' +
            '<button class="pp-hbtn" id="pp-ref" title="تحديث">⟳</button><button class="pp-hbtn" id="pp-out" title="خروج">خروج</button>' +
            '</div></div><div class="pp-wrap">';

        if (!kids.length) {
            html += '<div class="pp-card" style="margin-top:-30px"><div class="pp-empty"><i>👨‍👩‍👧</i>لم يُربط أي طالب بحسابك بعد.<br>تواصل مع المدرسة لربط أبنائك.</div></div>';
        } else {
            html += '<div class="pp-kids">' + kids.map(function (c, i) {
                return '<button class="pp-kid' + (i === S.child ? ' on' : '') + '" data-kid="' + i + '"><span class="pp-av">' + (c.gender === 'female' ? '👧' : '👦') + '</span>' + esc(String(c.name).split(' ').slice(0, 2).join(' ')) + '</button>';
            }).join('') + '</div>';
            if (S.fromCache) html += '<div class="pp-banner">📴 لا يوجد اتصال — تعرض آخر بيانات محفوظة' + (typeof S.fromCache === 'string' ? ' (' + esc(fmtWhen(S.fromCache)) + ')' : '') + '</div>';

            var t = (k.fees && k.fees.totals) || {};
            html += '<div class="pp-card"><div class="pp-h">' + (k.gender === 'female' ? '👧' : '👦') + ' ' + esc(k.name) + '</div>' +
                '<div class="pp-muted" style="margin:-6px 0 12px">' + (k.class_name ? '🏫 ' + esc(k.class_name) : '') + (k.status && k.status !== 'active' ? ' · <b style="color:#B45309">' + (k.status === 'withdrawn' ? 'منسحب' : esc(k.status)) + '</b>' : '') + '</div>' +
                '<div class="pp-sum">' +
                    '<div class="pp-stat"><span>المطلوب</span><b>' + money(t.amount) + '</b></div>' +
                    '<div class="pp-stat"><span>المدفوع</span><b style="color:#059669">' + money(t.paid) + '</b></div>' +
                    '<div class="pp-stat"><span>المتبقي</span><b style="color:' + ((t.remaining || 0) > 0 ? '#DC2626' : '#059669') + '">' + money(t.remaining) + '</b></div>' +
                    '<div class="pp-stat"><span>' + (d.results_approved ? 'المعدل الأخير' : 'النتائج') + '</span><b>' + lastAvg(k, d) + '</b></div>' +
                '</div><div class="pp-muted" style="margin-top:6px;font-size:11.5px">المبالغ بـ' + esc(cur() || 'العملة المحلية') + '</div></div>';

            var annN = (d.announcements || []).length;
            html += '<div class="pp-tabs">' +
                tabBtn('grades', '📊 الدرجات') + tabBtn('fees', '💰 الرسوم') + tabBtn('pays', '🧾 الدفعات') + tabBtn('ann', '📢 الإعلانات' + (annN ? ' (' + annN + ')' : '')) +
                '</div><div class="pp-card">' + tabBody(k, d) + '</div>';
        }
        html += '<div class="pp-foot">' + (d.generated_at && !S.fromCache ? 'آخر تحديث: ' + esc(fmtWhen(d.generated_at)) + ' · ' : '') + 'نظام رهف لإدارة المدارس — للعرض فقط</div></div>';
        var r = root();
        r.innerHTML = html;
        r.querySelector('#pp-ref').onclick = function () { load(false); };
        r.querySelector('#pp-out').onclick = logout;
        Array.prototype.forEach.call(r.querySelectorAll('[data-kid]'), function (b) {
            b.onclick = function () { S.child = +b.getAttribute('data-kid'); render(); };
        });
        Array.prototype.forEach.call(r.querySelectorAll('[data-tab]'), function (b) {
            b.onclick = function () { S.tab = b.getAttribute('data-tab'); render(); };
        });
    }
    function tabBtn(id, label) { return '<button class="pp-tab' + (S.tab === id ? ' on' : '') + '" data-tab="' + id + '">' + label + '</button>'; }
    function lastAvg(k, d) {
        if (!d.results_approved) return '<span style="font-size:13px;color:#94A3B8">لم تُعتمد</span>';
        var g = (k.grades || []).filter(function (p) { return p.subjects && p.subjects.length; });
        if (!g.length) return '—';
        var last = g[g.length - 1], T = 0, M = 0;
        last.subjects.forEach(function (s) { T += s.total || 0; M += s.max || 0; });
        var p = M ? Math.round(T / M * 1000) / 10 : null;
        return p == null ? '—' : '<span style="color:' + levelColor(p) + '">' + p + '%</span>';
    }
    function tabBody(k, d) {
        if (S.tab === 'grades') {
            if (!d.results_approved) return '<div class="pp-empty"><i>⏳</i>لم تعتمد المدرسة النتائج بعد.<br>ستظهر الدرجات هنا فور اعتمادها.</div>';
            var g = k.grades || [];
            if (!g.length) return '<div class="pp-empty"><i>📭</i>لا توجد درجات مرصودة لهذا الطالب.</div>';
            return g.map(function (p, i) {
                var T = 0, M = 0;
                p.subjects.forEach(function (s) { T += s.total || 0; M += s.max || 0; });
                var pp = M ? Math.round(T / M * 1000) / 10 : null;
                return '<details class="pp-period"' + (i === g.length - 1 ? ' open' : '') + '><summary>📅 ' + esc(p.period) + (p.term && p.term < 9 ? ' <span class="pp-muted">· الفصل ' + (p.term === 1 ? 'الأول' : p.term === 2 ? 'الثاني' : p.term) + '</span>' : '') +
                    '<span class="pp-sp"></span><b style="color:' + levelColor(pp) + '">' + (pp == null ? '—' : pp + '%') + '</b></summary>' +
                    p.subjects.map(function (s) {
                        var c = levelColor(s.pct);
                        return '<div class="pp-subj"><div class="pp-subj-top"><span class="pp-sp">' + esc(s.subject) + '</span><span class="pp-muted">' + money(s.total) + ' / ' + money(s.max) + '</span><b style="color:' + c + ';min-width:48px;text-align:left">' + (s.pct == null ? '—' : s.pct + '%') + '</b></div>' +
                            '<div class="pp-bar"><i style="width:' + Math.max(0, Math.min(100, s.pct || 0)) + '%;background:' + c + '"></i></div>' +
                            (s.parts && s.parts.length > 1 ? '<div class="pp-parts">' + s.parts.map(function (x) {
                                return '<span class="pp-part">' + esc(x.name) + ': ' + (x.state === 'absent' ? '🚫 غائب' : x.state === 'excused' ? '📝 بعذر' : x.score == null ? '—' : money(x.score) + '/' + money(x.max)) + '</span>';
                            }).join('') + '</div>' : '') + '</div>';
                    }).join('') + '</details>';
            }).join('');
        }
        if (S.tab === 'fees') {
            var it = (k.fees && k.fees.items) || [], t = (k.fees && k.fees.totals) || {};
            if (!it.length) return '<div class="pp-empty"><i>💰</i>لا توجد رسوم مسجلة لهذا العام.</div>';
            return '<div class="pp-h">💰 تفاصيل الرسوم</div><div style="overflow-x:auto"><table class="pp-tbl"><thead><tr><th>البند</th><th>المبلغ</th>' + (t.discount ? '<th>الخصم</th>' : '') + '<th>المدفوع</th><th>المتبقي</th></tr></thead><tbody>' +
                it.map(function (f) {
                    return '<tr><td>' + esc(f.item) + '</td><td class="n">' + money(f.amount) + '</td>' + (t.discount ? '<td class="n">' + money(f.discount) + '</td>' : '') +
                        '<td class="n" style="color:#059669">' + money(f.paid) + '</td><td class="n" style="color:' + (f.remaining > 0 ? '#DC2626' : '#059669') + '">' + (f.remaining > 0 ? money(f.remaining) : '✓') + '</td></tr>';
                }).join('') +
                '<tr style="background:#F8FAFC"><td><b>الإجمالي</b></td><td class="n"><b>' + money(t.amount) + '</b></td>' + (t.discount ? '<td class="n"><b>' + money(t.discount) + '</b></td>' : '') +
                '<td class="n"><b style="color:#059669">' + money(t.paid) + '</b></td><td class="n"><b style="color:' + (t.remaining > 0 ? '#DC2626' : '#059669') + '">' + money(t.remaining) + '</b></td></tr></tbody></table></div>';
        }
        if (S.tab === 'pays') {
            var ps = k.payments || [];
            if (!ps.length) return '<div class="pp-empty"><i>🧾</i>لا توجد دفعات مسجلة لهذا العام.</div>';
            return '<div class="pp-h">🧾 الدفعات والسندات</div>' + ps.map(function (p) {
                return '<div class="pp-pay"><div class="pp-pay-ic">✅</div><div class="pp-sp"><div style="font-weight:900">' + money(p.amount) + ' <span class="pp-muted">' + esc(cur()) + '</span></div>' +
                    '<div class="pp-muted">' + esc(fmtDate(p.date)) + (p.method ? ' · ' + esc(method(p.method)) : '') + '</div></div>' +
                    (p.receipt_no ? '<div class="pp-muted" style="direction:ltr">' + esc(p.receipt_no) + '</div>' : '') + '</div>';
            }).join('');
        }
        var an = d.announcements || [];
        if (!an.length) return '<div class="pp-empty"><i>📢</i>لا توجد إعلانات حالياً.</div>';
        return '<div class="pp-h">📢 إعلانات المدرسة</div>' + an.map(function (a) {
            return '<div class="pp-ann"><span style="font-size:20px">' + esc(a.icon || '📢') + '</span><div class="pp-sp">' + esc(a.text) + '<div class="pp-muted">' + esc(fmtDate(a.date)) + '</div></div></div>';
        }).join('');
    }

    function logout() {
        if (!confirm('الخروج من بوابة ولي الأمر؟ ستحتاج الرابط مرة أخرى للدخول.')) return;
        ls(K_TOKEN, null); ls(K_CACHE, null); S.data = null; S.child = 0;
        close();
        if (window.RAHAF_PARENT_ONLY) showEntry();   /* صفحة ولي الأمر المستقلة: لا شاشة مدرسة خلفها */
    }
    function close() {
        stopScan();
        var r = document.getElementById('pp-root');
        if (r) r.remove();
        document.documentElement.classList.remove('rahaf-parent-mode');
        S.fromLogin = false;
    }
    function open(fromLogin) {
        S.fromLogin = !!fromLogin;
        if (ls(K_TOKEN)) load(false); else showEntry();
    }

    /* ── زر «أنا ولي أمر» في شاشة الدخول ── */
    function addLoginButton() {
        if (window.RahafDesktop) return; // نسخة الويندوز للمدرسة فقط
        var box = document.querySelector('#login-screen .login-box');
        if (!box || document.getElementById('pp-login-btn')) return;
        var w = document.createElement('div');
        w.style.cssText = 'margin-top:14px;text-align:center;';
        w.innerHTML = '<div style="display:flex;align-items:center;gap:10px;color:#94A3B8;font-size:12px;font-weight:800;margin-bottom:10px;"><span style="flex:1;height:1px;background:#E2E8F0"></span>أو<span style="flex:1;height:1px;background:#E2E8F0"></span></div>' +
            '<button type="button" id="pp-login-btn" style="width:100%;padding:12px;border-radius:14px;border:2px solid #BAE6FD;background:#F0F9FF;color:#0369a1;font-family:inherit;font-weight:900;font-size:14.5px;cursor:pointer;">👨‍👩‍👧 أنا ولي أمر</button>';
        box.appendChild(w);
        w.querySelector('#pp-login-btn').onclick = function () { open(true); };
    }

    /* ── البدء ── */
    function boot() {
        var t = '';
        try { t = new URLSearchParams(location.search).get('parent') || ''; } catch (e) {}
        if (t) {
            var tok = extractToken('?parent=' + t);
            try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
            if (tok) {
                if (ls(K_TOKEN) !== tok) { ls(K_TOKEN, tok); ls(K_CACHE, null); }
                open(false);
            } else { S.fromLogin = false; showEntry('الرابط غير مكتمل. انسخ الرابط كاملاً من رسالة المدرسة.'); }
        } else if (ls(K_TOKEN)) {
            open(false);
        } else if (window.RAHAF_PARENT_ONLY) {
            showEntry();
        }
        addLoginButton();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

    window.RahafParentPortal = { open: open, close: close, extractToken: extractToken };
})();
