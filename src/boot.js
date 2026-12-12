/* ################################################################
   >>> BAGIAN: ico.js  (digabung dari file terpisah)
   ################################################################ */
/* ==========================================================
   PEMSTD BOARD — Ikon SVG (pengganti emoji / glyph teks)
   Dimuat di <head> sebelum skrip lain. Ikon memakai currentColor + ukuran em, jadi otomatis mengikuti warna & ukuran teks/tema.
   API: ICO.svg(nama [, gap])  -> string <svg> (gap = true menambah jarak kanan untuk ikon + teks)
        ICO.lbl(nama, teks)    -> ikon + teks (teks di-escape), untuk innerHTML tombol
        ICO.has(nama)
   ========================================================== */
(function () {
    'use strict';
    const D = {"gear": ["<path d=\"M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", 0], "pen": ["<path d=\"M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z\"/>", 0], "flow": ["<path d=\"M4 3h6v6H4zM14 15h6v6h-6zM7 9v3a3 3 0 0 0 3 3h4\"/>", 0], "trash": ["<path d=\"M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6\"/>", 0], "lock": ["<path d=\"M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4\"/>", 0], "unlock": ["<path d=\"M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-1.9\"/>", 0], "pin": ["<path d=\"M12 17v5M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z\"/>", 0], "folder": ["<path d=\"M6 14l1.5-2.9A2 2 0 0 1 9.3 10H20a2 2 0 0 1 1.9 2.6l-1.6 5.2A2 2 0 0 1 18.4 19H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H18a2 2 0 0 1 2 2v2\"/>", 0], "clip": ["<path d=\"m21.4 11-9.2 9.2a6 6 0 0 1-8.5-8.5l8.6-8.6A4 4 0 1 1 18 8.8l-8.6 8.6a2 2 0 0 1-2.8-2.8l8.5-8.5\"/>", 0], "image": ["<path d=\"M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M21 15l-5-5L5 21\"/>", 0], "video": ["<path d=\"M3 5h18v14H3zM10 9l5 3-5 3z\"/>", 0], "audio": ["<path d=\"M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14\"/>", 0], "mute": ["<path d=\"M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6\"/>", 0], "warn": ["<path d=\"M12 3 2 20h20zM12 10v4M12 17.5v.01\"/>", 0], "restore": ["<path d=\"M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5\"/>", 0], "task": ["<path d=\"M4 5h16v14H4zM8 12l3 3 5-6\"/>", 0], "point": ["<path d=\"M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2v3M12 19v3M2 12h3M19 12h3\"/>", 0], "play": ["<path d=\"M7 4.5v15l12.5-7.5z\"/>", 1], "pause": ["<path d=\"M7 5h3.5v14H7zM13.5 5H17v14h-3.5z\"/>", 1], "stop": ["<path d=\"M6 6h12v12H6z\"/>", 1], "refresh": ["<path d=\"M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5\"/>", 0], "full": ["<path d=\"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5\"/>", 0], "copy": ["<path d=\"M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1\"/>", 0], "check": ["<path d=\"M4 12.5l5 5L20 6.5\"/>", 0], "download": ["<path d=\"M12 3v12M7 10l5 5 5-5M4 21h16\"/>", 0]};
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    function svg(n, gap) {
        const d = D[n]; if (!d) return '';
        const at = d[1] ? 'fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
        return '<svg class="ico" viewBox="0 0 24 24" width="1.15em" height="1.15em" ' + at + ' style="vertical-align:-.22em;flex-shrink:0;pointer-events:none' + (gap ? ';margin-right:.4em' : '') + '" aria-hidden="true">' + d[0] + '</svg>';
    }
    window.ICO = { svg, lbl: (n, t) => svg(n, true) + esc(t), has: (n) => !!D[n] };
})();

;

/* ################################################################
   >>> BAGIAN: i18n.js  (digabung dari file terpisah)
   ################################################################ */
(function () {
    'use strict';
    const BASE = 'id', LS_LANG = 'pemstd.lang', MIN_TPL = 12;
    const SKIP = '.t-title,.fc-node-title:not(.empty),.fc-node-text,.fc-node-body,.fc-node-ed,.fc-mini-bar,.fc-label,#nwNoteList,#fcFlowList,#fcTiList,.nw-li-title,.fc-li-title,.nw-linked-chip,.fc-linked-chip,.fc-node-task,.fc-tk-name,#fcTaskList .fc-tk-title,[translate="no"],[contenteditable],textarea,input,script,style';
    const SKIP_ATTR = '.t-title,.fc-label,#nwNoteList,#fcFlowList,#fcTiList,.nw-li-title,.fc-li-title,[translate="no"]';
    const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
    const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

    function readCsv() {
        try {
            const x = new XMLHttpRequest(); x.open('GET', 'locales.csv', false); x.send();
            if (x.status === 200 || (x.status === 0 && x.responseText)) return x.responseText;
        } catch (_) { /* tanpa terjemahan */ }
        return '';
    }
    function parseCsv(txt) {
        const rows = []; let row = [], f = '', q = false;
        if (txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
        for (let i = 0; i < txt.length; i++) {
            const c = txt[i];
            if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
            else if (c === '"') q = true;
            else if (c === ',') { row.push(f); f = ''; }
            else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
            else f += c;
        }
        row.push(f); if (row.some(x => x !== '')) rows.push(row);
        return rows;
    }

    const data = parseCsv(readCsv());
    const header = data.shift() || ['key', BASE];
    const langs = header.slice(1).filter(Boolean);
    const names = {}, exact = new Map(), tplText = new Map(), tpls = [], cssRows = [];
    langs.forEach(l => names[l] = l);
    data.forEach(r => {
        const key = r[0]; if (!key) return;
        if (key === 'lang.name') { langs.forEach((l, i) => { if (r[i + 1]) names[l] = r[i + 1]; }); return; }
        const rec = { key, t: {} }; langs.forEach((l, i) => rec.t[l] = r[i + 1] || '');
        const src = norm(rec.t[BASE] || ''); if (!src) return;
        if (key.indexOf('css.') === 0) cssRows.push(rec);
        if (/\{\d+\}/.test(src)) {
            const parts = src.split(/\{(\d+)\}/), idx = []; let re = '^', lit = 0;
            parts.forEach((p, i) => { if (i % 2) { idx.push(+p); re += '(.+?)'; } else { lit += p.length; re += p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); } });
            tpls.push({ rec, re: new RegExp(re + '$'), idx, lit, short: lit < MIN_TPL });
            tplText.set(src, rec);
        } else exact.set(src, rec);
    });
    tpls.sort((a, b) => b.lit - a.lit);

    let lang = BASE;
    try { const s = localStorage.getItem(LS_LANG); if (s && langs.indexOf(s) >= 0) lang = s; } catch (_) { /* abaikan */ }
    const pick = (rec) => rec.t[lang] || rec.t[BASE];

    function viaTpl(n, depth, wantShort) {
        for (const tp of tpls) {
            if (tp.short !== wantShort) continue;
            const m = tp.re.exec(n); if (!m) continue;
            const map = {};
            tp.idx.forEach((num, i) => { const g = m[i + 1], tg = depth < 3 ? lookup(norm(g), depth + 1) : null; map[num] = tg == null ? g : tg; });
            return pick(tp.rec).replace(/\{(\d+)\}/g, (_, k) => map[k] == null ? '' : map[k]);
        }
        return null;
    }
    function lookup(n, depth) {
        const rec = exact.get(n); if (rec) return pick(rec);
        if (n.length > 220) return null;
        let out = viaTpl(n, depth, false); if (out != null) return out;
        for (const sep of [' · ', ', ']) {
            if (n.indexOf(sep) < 0) continue;
            const pcs = n.split(sep).map(p => lookup(p, 1));
            if (pcs.every(p => p != null)) return pcs.join(sep);
        }
        return depth > 0 ? viaTpl(n, depth, true) : null;
    }

    const trT = new Set(), trA = new Set();
    function doText(node) {
        if (node.__out !== undefined && node.data === node.__out) return;
        const raw = node.data; if (raw.length < 2 || raw.length > 240) return;
        const p = node.parentElement; if (!p || (p.closest && p.closest(SKIP))) return;
        const n = norm(raw); if (n.length < 2) return;
        const out = lookup(n, 0); if (out == null) return;
        const val = raw.match(/^\s*/)[0] + out + raw.match(/\s*$/)[0];
        node.__src = raw; node.__out = val; trT.add(node);
        if (val !== raw) node.data = val;
    }
    function doAttrs(el) {
        if ((el.closest && el.closest(SKIP_ATTR)) || (el.classList && el.classList.contains('fc-node'))) return;
        ATTRS.forEach(a => {
            const v = el.getAttribute(a); if (v == null) return;
            const rec = el.__a && el.__a[a]; if (rec && rec.out === v) return;
            const n = norm(v); if (n.length < 2 || n.length > 240) return;
            const out = lookup(n, 0); if (out == null) return;
            (el.__a || (el.__a = {}))[a] = { src: v, out }; trA.add(el);
            if (out !== v) el.setAttribute(a, out);
        });
    }
    function walk(root) {
        if (!root) return;
        { const e0 = root.nodeType === 3 ? root.parentElement : root; if (e0 && e0.closest && e0.closest(SKIP)) return; }
        if (root.nodeType === 3) { doText(root); return; }
        if (root.nodeType !== 1) return;
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
        while (tw.nextNode()) list.push(tw.currentNode);
        list.forEach(doText);
        const SEL = '[title],[placeholder],[aria-label],[alt]';
        if (root.matches && root.matches(SEL)) doAttrs(root);
        root.querySelectorAll(SEL).forEach(doAttrs);
    }
    const mo = new MutationObserver((muts) => {
        for (const m of muts) {
            if (m.type === 'childList') m.addedNodes.forEach(walk);
            else if (m.type === 'characterData') doText(m.target);
            else if (m.type === 'attributes') doAttrs(m.target);
        }
        if (trT.size > 4000) { trT.forEach(n => { if (!n.isConnected) trT.delete(n); }); }
    });
    const startObs = () => mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    function restoreAll() {
        mo.takeRecords();
        trT.forEach(n => { if (n.__out !== undefined) { if (n.data === n.__out) n.data = n.__src; n.__out = undefined; } });
        trA.forEach(el => { if (el.__a) { Object.keys(el.__a).forEach(a => { const r = el.__a[a]; if (el.getAttribute(a) === r.out) el.setAttribute(a, r.src); }); el.__a = {}; } });
        trT.clear(); trA.clear();
    }
    function applyCss() {
        const st = document.documentElement.style;
        cssRows.forEach(rec => st.setProperty('--' + rec.key.replace(/[._]/g, '-'), JSON.stringify(pick(rec))));
    }
    function setLang(l) {
        if (langs.indexOf(l) < 0) l = BASE;
        mo.disconnect(); restoreAll(); lang = l;
        try { localStorage.setItem(LS_LANG, l); } catch (_) { /* abaikan */ }
        document.documentElement.lang = l; applyCss();
        if (lang !== BASE) { walk(document.body || document.documentElement); startObs(); }
        document.dispatchEvent(new CustomEvent('i18n:changed', { detail: l }));
    }

    window.I18N = {
        BASE, langs, names,
        get lang() { return lang; },
        setLang,
        t(str, ...args) {
            const n = norm(str), rec = exact.get(n) || tplText.get(n);
            let out = rec ? pick(rec) : lookup(n, 1);
            if (out == null) out = String(str);
            return args.length ? out.replace(/\{(\d+)\}/g, (_, k) => args[k] == null ? '' : args[k]) : out;
        }
    };

    document.documentElement.lang = lang; applyCss();
    if (lang !== BASE) {
        startObs();
        document.addEventListener('DOMContentLoaded', () => walk(document.body));
    }
})();

;

/* ################################################################
   >>> BAGIAN: settings.js  (digabung dari file terpisah)
   ################################################################ */
(function () {
    'use strict';
    const root = document.documentElement;
    const LS_THEME = 'pemstd.theme', LS_BLUR = 'pemstd.bgBlur';
    const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } },
                 set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* abaikan */ } } };
    const t = (s, ...a) => (window.I18N ? window.I18N.t(s, ...a) : s);
    const hasTauri = () => !!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);

    window.__appIdle = false;
    let idleTimer = 0;
    (function () {
        const st = document.createElement('style');
        st.textContent = 'html.app-idle *, html.app-idle *::before, html.app-idle *::after { animation-play-state: paused !important; transition: none !important; }';
        document.head.appendChild(st);
    })();
    (function () {
        const st = document.createElement('style');
        st.textContent = '.task-item{content-visibility:auto;contain-intrinsic-size:auto 44px}' +
            '.fc-node.fc-cv{content-visibility:auto}' +
            'html.lite *,html.lite *::before,html.lite *::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;box-shadow:none!important;text-shadow:none!important;will-change:auto!important;mix-blend-mode:normal!important}' +
            'html.lite #bgLayer{display:none!important}';
        document.head.appendChild(st);
    })();
    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey && e.shiftKey && String(e.key).toLowerCase() === 'l')) return;
        e.preventDefault();
        const on = root.classList.toggle('lite');
        try { if (typeof updateStatus === 'function') updateStatus('Mode ringan (tes performa): ' + (on ? 'AKTIF' : 'mati')); } catch (_) { /* abaikan */ }
    }, true);
    function setIdle(v) {
        if (window.__appIdle === v) return;
        window.__appIdle = v;
        root.classList.toggle('app-idle', v);
        try { document.dispatchEvent(new CustomEvent('app:idle', { detail: v })); } catch (_) { /* abaikan */ }
    }
    const checkIdle = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => setIdle(document.hidden || !document.hasFocus()), 120); };
    window.addEventListener('blur', checkIdle);
    window.addEventListener('focus', checkIdle);
    document.addEventListener('visibilitychange', checkIdle);

    /* ---------- tema ---------- */
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
    let themePref = ls.get(LS_THEME, 'dark');
    if (['dark', 'light', 'auto'].indexOf(themePref) < 0) themePref = 'dark';
    function applyTheme(pref) {
        themePref = pref;
        root.dataset.theme = pref === 'auto' ? (mq && mq.matches ? 'light' : 'dark') : pref;
        root.dataset.themePref = pref;
    }
    applyTheme(themePref);
    if (mq) (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => { if (themePref === 'auto') applyTheme('auto'); });

    /* ---------- gaya tampilan: glass (default) | focus ---------- */
    const LS_STYLE = 'pemstd.style';
    let styleSel = 'glass'; ls.set(LS_STYLE, 'glass');   /* pilihan gaya tampilan dihapus dari pengaturan: selalu glass */
    /* Liquid: lapisan gelembung + riak klik (dibuat hanya saat gaya aktif) */
    const lqBubbles = (on) => {
        let box = document.getElementById('lqBubbles');
        if (!on) { if (box) box.remove(); return; }
        if (box || !document.body) return;
        box = document.createElement('div'); box.id = 'lqBubbles';
        for (let i = 0; i < 22; i++) {
            const b = document.createElement('i'), sz = 10 + Math.random() * 46;
            b.style.cssText = 'left:' + (Math.random() * 100).toFixed(1) + '%;width:' + sz.toFixed(0) + 'px;height:' + sz.toFixed(0) + 'px;' +
                '--d:' + (11 + Math.random() * 14).toFixed(1) + 's;--dl:-' + (Math.random() * 20).toFixed(1) + 's;--sw:' + (3 + Math.random() * 4).toFixed(1) + 's';
            box.appendChild(b);
        }
        document.body.appendChild(box);
    };
    document.addEventListener('pointerdown', (e) => {
        if (root.dataset.style !== 'liquid') return;
        ['', 'b'].forEach((c) => {
            const r = document.createElement('div'); r.className = 'lq-ripple ' + c;
            r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
            document.body.appendChild(r); setTimeout(() => r.remove(), 1200);
        });
    }, true);
    const applyStyle = (v) => {
        styleSel = v; root.dataset.style = v;
        if (document.body) lqBubbles(v === 'liquid'); else document.addEventListener('DOMContentLoaded', () => lqBubbles(styleSel === 'liquid'), { once: true });
    };
    applyStyle(styleSel);

    /* ---------- blur latar ---------- */
    let blur = Math.max(0, Math.min(40, parseInt(ls.get(LS_BLUR, '8'), 10) || 0));
    const applyBlur = (n) => { blur = n; root.style.setProperty('--bg-blur-n', String(n)); };
    applyBlur(blur);

    /* ---------- kegelapan gambar latar (0–100%) ---------- */
    const LS_DIM = 'pemstd.bgDim';
    let dim = parseInt(ls.get(LS_DIM, '42'), 10); if (isNaN(dim)) dim = 42; dim = Math.max(0, Math.min(100, dim));
    const applyDim = (n) => { dim = n; root.style.setProperty('--bg-dim', String(n / 100)); };
    applyDim(dim);

    /* ---------- performance ---------- */
    const PERF_KEYS = { glass: 'pemstd.glass', fun: 'pemstd.fun', autoplay: 'pemstd.autoplayVideo', bgm: 'pemstd.bgMusic', spectrum: 'pemstd.spectrum' };
    window.PERF = {}; Object.keys(PERF_KEYS).forEach(k => { window.PERF[k] = ls.get(PERF_KEYS[k], '1') !== '0'; });
    window.PERF.autoplay = true; window.PERF.bgm = true; window.PERF.spectrum = true;   /* pengaturannya dihapus dari UI: selalu aktif */
    function applyPerf() {
        root.classList.toggle('no-glass', !window.PERF.glass);
        root.classList.toggle('no-fun', !window.PERF.fun);
        try { document.dispatchEvent(new CustomEvent('perf:changed', { detail: window.PERF })); } catch (_) { /* abaikan */ }
    }
    applyPerf();

    /* ---------- aksi saat task diselesaikan ---------- */
    const numLs = (k, d, lo, hi) => { const v = parseInt(ls.get(k, String(d)), 10); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
    window.ACT = {
        party: ls.get('pemstd.actParty', '1') !== '0', shake: ls.get('pemstd.actShake', '1') !== '0',
        partyN: numLs('pemstd.actPartyN', 90, 20, 200), shakePow: numLs('pemstd.actShakePow', 5, 1, 10), shakeMs: numLs('pemstd.actShakeMs', 500, 200, 1500)
    };

    /* ---------- splash 3 dtk ---------- */
    document.addEventListener('DOMContentLoaded', () => {
        const sp = document.getElementById('splash'); if (!sp) return;
        setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 600); }, 3000);
    });

    /* ---------- zoom UI (Tauri WebviewWindow.set_zoom; 50–150%, snap ke 100%) ---------- */
    const LS_ZOOM = 'pemstd.zoom';
    let zoom = Math.max(50, Math.min(150, parseInt(ls.get(LS_ZOOM, '100'), 10) || 100));
    function applyZoom(pct) {
        zoom = pct;
        if (hasTauri()) {
            window.__TAURI__.core.invoke('set_zoom', { factor: pct / 100 }).catch(() => {});
            root.style.setProperty('--ui-zoom', String(pct / 100));
        }
    }
    applyZoom(zoom);

    /* ---------- warna aksen ---------- */
    const LS_ACCENT = 'pemstd.accent', ACC_VARS = ['--accent', '--accent-rgb', '--accent-hover', '--accent-hover-rgb', '--accent-dark', '--accent-dark-rgb', '--accent-light'];
    const hexRe = /^#[0-9a-f]{6}$/i;
    function hex2rgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
    function rgb2hsl(r, g, b) {
        r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
        if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
        return [h, s, l];
    }
    function hsl2rgb(h, s, l) {
        const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
        if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
        const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(v => Math.round(v * 255));
    }
    const rgb2hex = (c) => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
    let accent = ls.get(LS_ACCENT, '');
    if (!hexRe.test(accent)) accent = '';
    function applyAccent(hex) {
        accent = hex || '';
        const st = root.style;
        if (!hex) { ACC_VARS.forEach(v => st.removeProperty(v)); return; }
        const rgb = hex2rgb(hex), [h, s, l] = rgb2hsl(rgb[0], rgb[1], rgb[2]);
        const hov = hsl2rgb(h, s, Math.min(.72, l + .13)), drk = hsl2rgb(h, s, l * .55), lgt = hsl2rgb(h, s, Math.min(.85, l + .28));
        st.setProperty('--accent', hex); st.setProperty('--accent-rgb', rgb.join(','));
        st.setProperty('--accent-hover', rgb2hex(hov)); st.setProperty('--accent-hover-rgb', hov.join(','));
        st.setProperty('--accent-dark', rgb2hex(drk)); st.setProperty('--accent-dark-rgb', drk.join(','));
        st.setProperty('--accent-light', rgb2hex(lgt));
    }
    applyAccent(accent);

    /* ---------- IndexedDB (gambar latar sebagai Blob) ---------- */
    const idb = () => new Promise((res, rej) => {
        const r = indexedDB.open('pemstd-settings', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const kv = (mode, fn) => idb().then(db => new Promise((res, rej) => {
        const q = fn(db.transaction('kv', mode).objectStore('kv'));
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    }));
    const kvGet = (k) => kv('readonly', s => s.get(k));
    const kvSet = (k, v) => kv('readwrite', s => s.put(v, k));
    const kvDel = (k) => kv('readwrite', s => s.delete(k));

    async function shrink(file) {
        try {
            const bmp = await createImageBitmap(file), s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
            const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
            c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
            const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
            if (blob) return blob;
        } catch (_) { /* fallback di bawah */ }
        if (file.size <= 12 * 1024 * 1024) return file;
        throw new Error('too large');
    }

    document.addEventListener('DOMContentLoaded', () => {
        const $ = (id) => document.getElementById(id);
        const layer = $('bgLayer'), thumb = $('bgThumb'), ov = $('settingsOverlay'), file = $('bgFile');
        let url = null;
        const status = (m) => { try { if (typeof updateStatus === 'function') updateStatus(t(m)); } catch (_) { /* abaikan */ } };

        function showBg(blob) {
            if (url) URL.revokeObjectURL(url);
            url = blob ? URL.createObjectURL(blob) : null;
            const css = url ? `url("${url}")` : 'none';
            layer.style.backgroundImage = css; thumb.style.backgroundImage = css;
            root.classList.toggle('has-bg', !!url); thumb.classList.toggle('has-img', !!url);
            $('bgClear').disabled = !url;
        }
        kvGet('bg').then(b => { if (b) showBg(b); }).catch(() => {});

        const mark = (box, v) => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
        const langBox = $('setLang'), themeBox = $('setTheme');
        window.I18N.langs.forEach(l => {
            const b = document.createElement('button'); b.type = 'button'; b.dataset.v = l; b.setAttribute('translate', 'no');
            b.textContent = window.I18N.names[l] || l; langBox.appendChild(b);
        });
        mark(langBox, window.I18N.lang); mark(themeBox, themePref);
        langBox.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; window.I18N.setLang(b.dataset.v); mark(langBox, window.I18N.lang); });
        themeBox.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; ls.set(LS_THEME, b.dataset.v); applyTheme(b.dataset.v); mark(themeBox, b.dataset.v); });

        const tabs = $('setTabs');
        tabs.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
            ov.querySelectorAll('.set-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === b.dataset.p));
        });
        [['optGlass', 'glass'], ['optFun', 'fun'], ['optAutoplay', 'autoplay'], ['optBgm', 'bgm'], ['optSpectrum', 'spectrum']].forEach(([id, k]) => {
            const cb = $(id); if (!cb) return;
            cb.checked = window.PERF[k];
            cb.addEventListener('change', () => { window.PERF[k] = cb.checked; ls.set(PERF_KEYS[k], cb.checked ? '1' : '0'); applyPerf(); });
        });

        const A = window.ACT, syncAct = () => {
            [['actPartyN', A.party], ['actShakePow', A.shake], ['actShakeMs', A.shake]].forEach(([id, on]) => { const el = $(id); if (el) { el.disabled = !on; el.closest('.act-sub').style.opacity = on ? '' : '.4'; } });
        };
        [['optActParty', 'party', 'pemstd.actParty'], ['optActShake', 'shake', 'pemstd.actShake']].forEach(([id, k, key]) => {
            const cb = $(id); if (!cb) return;
            cb.checked = A[k];
            cb.addEventListener('change', () => { A[k] = cb.checked; ls.set(key, cb.checked ? '1' : '0'); syncAct(); });
        });
        [['actPartyN', 'actPartyNVal', 'partyN', 'pemstd.actPartyN', ''], ['actShakePow', 'actShakePowVal', 'shakePow', 'pemstd.actShakePow', ''], ['actShakeMs', 'actShakeMsVal', 'shakeMs', 'pemstd.actShakeMs', ' ms']].forEach(([id, vid, k, key, unit]) => {
            const s = $(id), v = $(vid); if (!s) return;
            s.value = A[k]; v.textContent = A[k] + unit;
            s.addEventListener('input', () => { A[k] = +s.value; v.textContent = s.value + unit; });
            s.addEventListener('change', () => ls.set(key, String(A[k])));
        });
        syncAct();
        const tb = $('actTest'); if (tb) tb.addEventListener('click', () => { if (typeof completeFx === 'function') completeFx(innerWidth / 2, innerHeight / 2); });

        const ap = $('accentPick'), ah = $('accentHex'), ar = $('accentReset'), PRESETS = ['#d3202e', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'];
        const curHex = () => { const v = getComputedStyle(root).getPropertyValue('--accent').trim(); return hexRe.test(v) ? v.toLowerCase() : '#d3202e'; };
        const syncAcc = () => {
            const v = curHex(); ap.value = v; ah.textContent = v.toUpperCase(); ar.disabled = !accent;
            $('accentPresets').querySelectorAll('button').forEach(b => b.classList.toggle('on', !!accent && b.dataset.c === v));
        };
        PRESETS.forEach(c => {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'acc-dot'; b.dataset.c = c; b.style.background = c; b.title = c.toUpperCase();
            b.addEventListener('click', () => { ls.set(LS_ACCENT, c); applyAccent(c); syncAcc(); });
            $('accentPresets').appendChild(b);
        });
        ap.addEventListener('input', () => { applyAccent(ap.value); ah.textContent = ap.value.toUpperCase(); ar.disabled = false; });
        ap.addEventListener('change', () => { ls.set(LS_ACCENT, ap.value); syncAcc(); });
        ar.addEventListener('click', () => { try { localStorage.removeItem(LS_ACCENT); } catch (_) { /* abaikan */ } applyAccent(''); syncAcc(); });
        syncAcc();
        document.addEventListener('i18n:changed', syncAcc);
        new MutationObserver(syncAcc).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

        const zs = $('uiZoom'), zv = $('zoomVal'), SNAP = 4;
        if (!hasTauri()) $('zoomSection').hidden = true;
        else applyZoom(zoom);
        zs.value = zoom; zv.textContent = zoom + '%';
        const snap = (v) => (Math.abs(v - 100) <= SNAP ? 100 : v);
        zs.addEventListener('input', () => { const v = snap(+zs.value); zs.value = v; zv.textContent = v + '%'; });
        zs.addEventListener('change', () => { const v = snap(+zs.value); zs.value = v; zv.textContent = v + '%'; ls.set(LS_ZOOM, String(v)); applyZoom(v); });
        $('zoomReset').addEventListener('click', () => { zs.value = 100; zv.textContent = '100%'; ls.set(LS_ZOOM, '100'); applyZoom(100); });

        const sl = $('bgBlur'), val = $('bgBlurVal');
        sl.value = blur; val.textContent = blur + 'px';
        sl.addEventListener('input', () => { applyBlur(+sl.value); val.textContent = sl.value + 'px'; });
        sl.addEventListener('change', () => ls.set(LS_BLUR, String(blur)));
        const ds = $('bgDim'), dv = $('bgDimVal');
        ds.value = dim; dv.textContent = dim + '%';
        ds.addEventListener('input', () => { applyDim(+ds.value); dv.textContent = ds.value + '%'; });
        ds.addEventListener('change', () => ls.set(LS_DIM, String(dim)));
        $('bgPick').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
            const f = file.files && file.files[0]; file.value = ''; if (!f) return;
            if (!/^image\//.test(f.type)) { status('File itu bukan gambar.'); return; }
            try { const blob = await shrink(f); await kvSet('bg', blob); showBg(blob); status('Latar belakang diganti.'); }
            catch (_) { status('Gagal menyimpan latar belakang.'); }
        });
        $('bgClear').addEventListener('click', async () => { try { await kvDel('bg'); } catch (_) { /* abaikan */ } showBg(null); status('Latar belakang dihapus.'); });

        const open = () => { ov.classList.add('open'); };
        const close = () => ov.classList.remove('open');
        $('settingsBtn').addEventListener('click', open);
        $('setClose').addEventListener('click', close);
        ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
    });
})();
;

/* ################################################################
   >>> BAGIAN: instance-guard.js  (digabung dari file terpisah)
   ################################################################ */
window.__appDuplicate = false;
;
