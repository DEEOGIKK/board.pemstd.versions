/* ################################################################
   >>> BAGIAN: WM  (Window Manager ala Windows)
   - Klik 2x header  : maximize <-> restore
   - Drag header ke tepi kiri/kanan : snap setengah layar
   - Drag header ke pojok            : snap seperempat layar
   - Drag header ke tepi atas        : maximize
   - Drag window yang maximize/snap  : otomatis lepas ke ukuran semula
   Berlaku untuk semua .std-win (Documents, Flowchart, File Container, Detached .dw)
   ################################################################ */
const WM = (function () {
    'use strict';
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const narrow = () => window.matchMedia('(max-width:700px)').matches;
    const GAP = 8, G = 6, EDGE = 6, DBL_MS = 350;
    const IGNORE = 'button,input,select,textarea,a,[contenteditable="true"]';
    const ICO_MAX = '<rect x="5" y="5" width="14" height="14" rx="2"/>';
    const ICO_RES = '<path d="M8 8V5.5A.5.5 0 0 1 8.5 5H18.5a.5.5 0 0 1 .5.5V15.5a.5.5 0 0 1-.5.5H16"/><rect x="5" y="8" width="11" height="11" rx="1.5"/>';
    const topSafe = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 0;

    function area() { const t = GAP + topSafe(); return { l: GAP, t: t, w: window.innerWidth - GAP * 2, h: window.innerHeight - t - GAP }; }
    const R = { x: 0.5, yl: 0.5, yr: 0.5 };
    function zoneRect(z) {
        const a = area();
        if (z === 'max') return a;
        const lw = Math.round((a.w - G) * R.x), rw = a.w - G - lw;
        const L = a.l, Rx = a.l + lw + G, T = a.t;
        const thl = Math.round((a.h - G) * R.yl), thr = Math.round((a.h - G) * R.yr);
        switch (z) {
            case 'l': return { l: L, t: T, w: lw, h: a.h };
            case 'r': return { l: Rx, t: T, w: rw, h: a.h };
            case 'tl': return { l: L, t: T, w: lw, h: thl };
            case 'bl': return { l: L, t: T + thl + G, w: lw, h: a.h - thl - G };
            case 'tr': return { l: Rx, t: T, w: rw, h: thr };
            case 'br': return { l: Rx, t: T + thr + G, w: rw, h: a.h - thr - G };
        }
        return a;
    }
    function zoneAt(x, y) {
        const a = area(), vw = window.innerWidth, vh = window.innerHeight;
        const edgeX = x <= EDGE ? 'l' : (x >= vw - 1 - EDGE ? 'r' : null);
        const band = clamp(a.h * 0.2, 60, 150);
        if (edgeX) {
            if (y <= a.t + band) return 't' + edgeX;
            if (y >= a.t + a.h - band) return 'b' + edgeX;
            return edgeX;
        }
        if (y <= topSafe() + EDGE) { if (x <= 60) return 'tl'; if (x >= vw - 60) return 'tr'; return 'max'; }
        if (y >= vh - 1 - EDGE) { if (x <= 60) return 'bl'; if (x >= vw - 60) return 'br'; }
        return null;
    }

    const st = (el) => el._wm || (el._wm = { mode: el.classList.contains('maxed') ? 'max' : 'normal', rest: null, zone: null });
    const curRect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
    const setRect = (el, r) => { el.style.left = r.l + 'px'; el.style.top = r.t + 'px'; el.style.width = r.w + 'px'; el.style.height = r.h + 'px'; };
    function fit(r) {
        const w = Math.min(r.w, window.innerWidth - 16), h = Math.min(r.h, window.innerHeight - topSafe() - 16);
        return { l: clamp(r.l, 0, Math.max(0, window.innerWidth - w)), t: clamp(r.t, topSafe(), Math.max(topSafe(), window.innerHeight - 44)), w: w, h: h };
    }
    function unmin(el) {
        if (!el.classList.contains('minimized')) return;
        el.classList.remove('minimized');
        el.querySelectorAll('.std-bar button[title^="Minimize"]').forEach(b => b.classList.remove('on'));
    }
    function sync(el) {
        const on = st(el).mode === 'max';
        el.querySelectorAll('.std-bar button[title^="Perbesar"]').forEach(b => {
            b.classList.toggle('on', on);
            const svg = b.querySelector('svg'); if (svg) svg.innerHTML = on ? ICO_RES : ICO_MAX;
        });
    }
    function changed(el) {
        sync(el); updateDividers();
        el.dispatchEvent(new CustomEvent('wm:change'));
        setTimeout(() => window.dispatchEvent(new Event('resize')), 30);
    }
    function leaveNormal(el) { const s = st(el); if (s.mode === 'normal') { unmin(el); s.rest = curRect(el); } }

    function maximize(el) {
        const s = st(el); leaveNormal(el); unmin(el);
        s.mode = 'max'; s.zone = null;
        el.classList.remove('snapped'); el.classList.add('maxed');
        changed(el);
    }
    function restore(el, rect) {
        const s = st(el);
        el.classList.remove('maxed', 'snapped');
        const r = rect || s.rest;
        if (r) setRect(el, fit(r));
        s.mode = 'normal'; s.zone = null;
        changed(el);
    }
    function snap(el, z) {
        if (z === 'max') return maximize(el);
        resetIfAlone(z, el);
        const s = st(el); leaveNormal(el); unmin(el);
        el.classList.remove('maxed'); el.classList.add('snapped');
        s.mode = 'snap'; s.zone = z;
        setRect(el, zoneRect(z));
        changed(el);
    }
    function toggleMax(el) { if (st(el).mode === 'max') restore(el); else maximize(el); }

    /* preview area snap */
    let pv = null, pvOn = false;
    const put = (r) => { pv.style.left = r.l + 'px'; pv.style.top = r.t + 'px'; pv.style.width = r.w + 'px'; pv.style.height = r.h + 'px'; };
    function showPreview(z, el) {
        if (!z) return hidePreview();
        if (!pv) { pv = document.createElement('div'); pv.id = 'wmSnapPreview'; document.body.appendChild(pv); }
        if (!pvOn) {
            const W = window.WinZ;
            if (W) { if (W.z + 2 > W.MAX) W.norm(); el.style.zIndex = String(W.z += 2); }
            pv.style.zIndex = String((+el.style.zIndex || 201) - 1);
            put(curRect(el)); void pv.offsetWidth; pvOn = true; pv.classList.add('on');
        }
        resetIfAlone(z, el); put(zoneRect(z));
    }
    function hidePreview() { if (pv) pv.classList.remove('on'); pvOn = false; }

    /* drag header + klik 2x */
    let drag = null, tap = { el: null, t: 0, x: 0, y: 0 };
    function barOf(e) {
        const t = e.target; if (!t || !t.closest) return null;
        const bar = t.closest('.std-bar'); if (!bar || t.closest(IGNORE)) return null;
        const el = bar.closest('.std-win'); return el ? { bar: bar, el: el } : null;
    }
    document.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const h = barOf(e); if (!h || narrow()) return;
        e.stopImmediatePropagation();
        const el = h.el;
        if (window.WinZ) window.WinZ.raise(el);
        const now = performance.now();
        if (tap.el === el && now - tap.t < DBL_MS && Math.abs(e.clientX - tap.x) < 8 && Math.abs(e.clientY - tap.y) < 8) {
            tap.el = null; drag = null; toggleMax(el); return;
        }
        tap = { el: el, t: now, x: e.clientX, y: e.clientY };
        drag = { el: el, bar: h.bar, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, started: false, zone: null };
        try { h.bar.setPointerCapture(e.pointerId); } catch (_) { }
    }, true);
    document.addEventListener('dblclick', (e) => { if (barOf(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

    document.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const el = drag.el, s = st(el);
        if (!drag.started) {
            if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
            drag.started = true;
            const r0 = el.getBoundingClientRect();
            let oy = Math.min(Math.max(drag.sy - r0.top, 8), 36), ox = drag.sx - r0.left;
            if (s.mode !== 'normal') {
                const rest = s.rest || curRect(el), w = Math.min(rest.w, window.innerWidth - 16);
                const ratio = clamp((drag.sx - r0.left) / Math.max(1, r0.width), 0, 1);
                restore(el, { l: drag.sx - ratio * w, t: drag.sy - oy, w: w, h: rest.h });
                ox = drag.sx - (parseFloat(el.style.left) || 0);
            }
            drag.ox = ox; drag.oy = oy;
            el.classList.add('wm-dragging');
        }
        const w = el.offsetWidth;
        el.style.left = clamp(e.clientX - drag.ox, 0, Math.max(0, window.innerWidth - w)) + 'px';
        el.style.top = clamp(e.clientY - drag.oy, topSafe(), Math.max(topSafe(), window.innerHeight - 44)) + 'px';
        drag.zone = zoneAt(e.clientX, e.clientY);
        showPreview(drag.zone, el);
    }, true);
    const end = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag; drag = null;
        try { d.bar.releasePointerCapture(d.id); } catch (_) { }
        d.el.classList.remove('wm-dragging');
        hidePreview();
        if (d.started && e.type === 'pointerup' && d.zone) snap(d.el, d.zone);
    };
    document.addEventListener('pointerup', end, true);
    document.addEventListener('pointercancel', end, true);

    /* tombol Perbesar/Kecilkan di header */
    document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.std-bar button[title^="Perbesar"]'); if (!b) return;
        const el = b.closest('.std-win'); if (!el) return;
        e.stopImmediatePropagation(); e.preventDefault(); toggleMax(el);
    }, true);

    /* ---- pembatas tengah (resize dua window yang side by side) ---- */
    const LEFT = ['l', 'tl', 'bl'], RIGHT = ['r', 'tr', 'br'], OPP = { tl: 'bl', bl: 'tl', tr: 'br', br: 'tr' };
    const divs = {};
    let rafP = 0, rafO = 0;
    function isVis(el) {
        if (!el.isConnected || el.classList.contains('minimized')) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.pointerEvents !== 'none' && +cs.opacity > 0.05;
    }
    function visSnapped(ex) {
        const out = [];
        document.querySelectorAll('.std-win.snapped').forEach(el => { if (el === ex) return; const s = st(el); if (s.zone && isVis(el)) out.push(s.zone); });
        return out;
    }
    function resetIfAlone(z, el) {
        const o = visSnapped(el);
        const col = LEFT.indexOf(z) >= 0 ? RIGHT : LEFT;
        if (!o.some(k => col.indexOf(k) >= 0)) R.x = 0.5;
        if (OPP[z] && o.indexOf(OPP[z]) < 0) { if (z === 'tl' || z === 'bl') R.yl = 0.5; else R.yr = 0.5; }
    }
    function bindDiv(d, key) {
        let on = false;
        d.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); on = true; d.classList.add('active'); try { d.setPointerCapture(e.pointerId); } catch (_) { } });
        d.addEventListener('pointermove', (e) => {
            if (!on) return;
            const a = area();
            if (key === 'v') { const m = clamp(320 / (a.w - G), 0.15, 0.5); R.x = clamp((e.clientX - a.l - G / 2) / (a.w - G), m, 1 - m); }
            else { const m = clamp(200 / (a.h - G), 0.15, 0.5), r = clamp((e.clientY - a.t - G / 2) / (a.h - G), m, 1 - m); if (key === 'hl') R.yl = r; else R.yr = r; }
            reapply();
        });
        const up = () => { if (!on) return; on = false; d.classList.remove('active'); window.dispatchEvent(new Event('resize')); };
        d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
        d.addEventListener('dblclick', () => { if (key === 'v') R.x = 0.5; else if (key === 'hl') R.yl = 0.5; else R.yr = 0.5; reapply(); window.dispatchEvent(new Event('resize')); });
    }
    function showDiv(key, on, r) {
        let d = divs[key];
        if (!d) {
            if (!on) return;
            d = divs[key] = document.createElement('div');
            d.id = 'wmDiv_' + key; d.className = 'wm-div ' + (key === 'v' ? 'v' : 'h');
            document.body.appendChild(d); bindDiv(d, key);
        }
        d.style.display = on ? 'block' : 'none';
        if (on) { d.style.left = r.l + 'px'; d.style.top = r.t + 'px'; d.style.width = r.w + 'px'; d.style.height = r.h + 'px'; }
    }
    function updateDividers() {
        const z = visSnapped(null), a = area();
        const has = (arr) => z.some(k => arr.indexOf(k) >= 0);
        const lw = Math.round((a.w - G) * R.x), rw = a.w - G - lw;
        const thl = Math.round((a.h - G) * R.yl), thr = Math.round((a.h - G) * R.yr);
        showDiv('v', has(LEFT) && has(RIGHT), { l: a.l + lw - 3, t: a.t, w: G + 6, h: a.h });
        showDiv('hl', z.indexOf('tl') >= 0 && z.indexOf('bl') >= 0, { l: a.l, t: a.t + thl - 3, w: lw, h: G + 6 });
        showDiv('hr', z.indexOf('tr') >= 0 && z.indexOf('br') >= 0, { l: a.l + lw + G, t: a.t + thr - 3, w: rw, h: G + 6 });
    }
    function layout() {
        document.querySelectorAll('.std-win.snapped').forEach(el => { const s = st(el); if (s.zone) setRect(el, zoneRect(s.zone)); });
        updateDividers();
    }
    function reapply() {
        layout();
        if (!rafP) { rafP = 1; requestAnimationFrame(() => { rafP = 0; window.dispatchEvent(new Event('resize')); }); }
    }
    window.addEventListener('resize', layout);
    const sched = () => { if (rafO) return; rafO = requestAnimationFrame(() => { rafO = 0; updateDividers(); }); };
    new MutationObserver(sched).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    new MutationObserver(sched).observe(document.body, { childList: true });

    return { toggleMax, maximize, restore, snap, state: (el) => st(el).mode };
})();
window.WM = WM;

/* ################################################################
   >>> BAGIAN: detach.js  (digabung dari file terpisah)
   ################################################################ */
const DW = (function () {
    'use strict';
    const all = new Set();
    let seq = 0;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const narrow = () => window.matchMedia('(max-width:700px)').matches;

    function create(o) {
        o = o || {};
        const el = document.createElement('div');
        el.className = 'dw std-win ' + (o.cls || '');
        el.setAttribute('role', 'dialog');
        const k = seq++ % 8, W = Math.min(o.width || 680, window.innerWidth - 16), H = Math.min(o.height || 520, window.innerHeight - 90);
        el.style.left = clamp(110 + k * 30, 0, Math.max(0, window.innerWidth - W - 8)) + 'px';
        el.style.top = clamp(96 + k * 30, 0, Math.max(0, window.innerHeight - 120)) + 'px';
        el.style.width = W + 'px'; el.style.height = H + 'px';
        el.innerHTML = '<div class="dw-rw std-rz-w" title="Drag untuk ubah lebar"></div>' +
            '<div class="dw-bar std-bar"><div class="std-title-wrap"><span class="std-ico" aria-hidden="true">' + (o.ico || '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>') + '</span><span class="dw-title std-title-text"></span></div><div class="dw-acts std-acts">' +
            '<button type="button" class="dw-max" title="Perbesar / Kecilkan"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="14" height="14" rx="2"/></svg></button>' +
            '<button type="button" class="dw-min" title="Minimize / Pulihkan"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg></button>' +
            '<button type="button" class="dw-close std-close" title="Tutup"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>' +
            '<div class="dw-body std-body"></div><div class="dw-rh std-rz-h" title="Drag untuk ubah tinggi"></div>' +
            '<div class="dw-rc std-rz-c" title="Drag untuk ubah ukuran"><svg viewBox="0 0 12 12" width="11" height="11"><path d="M11 2L2 11M11 6.5L6.5 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>';
        document.body.appendChild(el);

        const bar = el.querySelector('.dw-bar'), rw = el.querySelector('.dw-rw'), rh = el.querySelector('.dw-rh'), rc = el.querySelector('.dw-rc');
        const w = {
            el, body: el.querySelector('.dw-body'), minimized: false, maximized: false, dead: false,
            setTitle(t) { el.querySelector('.dw-title').textContent = t || ''; },
            raise() { if (window.WinZ) window.WinZ.raise(el); else el.style.zIndex = '205'; },
            close() { if (w.dead) return; try { if (o.onClose) o.onClose(w); } finally { w.destroy(); } },
            destroy() { if (w.dead) return; w.dead = true; all.delete(w); el.remove(); }
        };
        w.setTitle(o.title);
        all.add(w);
        el.addEventListener('pointerdown', () => w.raise(), true);
        w.raise();

        el.querySelector('.dw-close').addEventListener('click', () => w.close());
        el.querySelector('.dw-min').addEventListener('click', () => {
            w.minimized = el.classList.toggle('minimized');
            el.querySelector('.dw-min').classList.toggle('on', w.minimized);
            if (o.onMin) o.onMin(w.minimized);
            if (!w.minimized && o.onResize) setTimeout(o.onResize, 30);
        });
        el.addEventListener('wm:change', () => {
            w.maximized = el.classList.contains('maxed');
            if (w.minimized && !el.classList.contains('minimized')) { w.minimized = false; el.querySelector('.dw-min').classList.remove('on'); }
            if (o.onMax) o.onMax(w.maximized);
            if (o.onResize) setTimeout(o.onResize, 30);
        });
        /* drag header, klik 2x maximize/restore, dan snap kiri/kanan/pojok ditangani WM (di atas file ini) */

        const bind = (h, onStart, onMove) => {
            if (!h) return;
            let s = null;
            h.addEventListener('pointerdown', (e) => { e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('active'); s = onStart(e); });
            h.addEventListener('pointermove', (e) => { if (s) onMove(e, s); });
            const end = () => { if (!s) return; s = null; h.classList.remove('active'); if (o.onResize) o.onResize(); };
            h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
        };
        bind(rw, (e) => ({ x: e.clientX, w: el.offsetWidth }), (e, s) => {
            const maxW = window.innerWidth - el.getBoundingClientRect().left - 8;
            el.style.width = clamp(s.w + e.clientX - s.x, 360, Math.max(360, maxW)) + 'px';
        });
        bind(rh, (e) => ({ y: e.clientY, h: el.offsetHeight }), (e, s) => {
            const maxH = window.innerHeight - el.getBoundingClientRect().top - 8;
            el.style.height = clamp(s.h + e.clientY - s.y, 260, Math.max(260, maxH)) + 'px';
        });
        bind(rc, (e) => ({ x: e.clientX, y: e.clientY, w: el.offsetWidth, h: el.offsetHeight }), (e, s) => {
            const r = el.getBoundingClientRect();
            const maxW = window.innerWidth - r.left - 8;
            const maxH = window.innerHeight - r.top - 8;
            el.style.width = clamp(s.w + e.clientX - s.x, 360, Math.max(360, maxW)) + 'px';
            el.style.height = clamp(s.h + e.clientY - s.y, 260, Math.max(260, maxH)) + 'px';
        });
        return w;
    }
    function closeAll() { Array.from(all).forEach(w => w.destroy()); }
    return { create, closeAll };
})();

/* ################################################################
   >>> BAGIAN: app.js (Tauri + Rust backend)
   ################################################################ */
const WS_MARKER = 'pemstd-workspace.json';
const PROJECT_DB = 'project.json';
const WS_PATH_KEY = 'pemstd.workspacePath';

const TAURI = () => window.__TAURI__ || null;
const invoke = (cmd, args) => {
    const t = TAURI();
    if (!t || !t.core || !t.core.invoke) return Promise.reject(new Error('Tauri API tidak tersedia.'));
    return t.core.invoke(cmd, args);
};
const listenEv = (ev, cb) => {
    const t = TAURI();
    if (!t || !t.event || !t.event.listen) return Promise.resolve(() => {});
    return t.event.listen(ev, cb);
};
async function pickDirectory(title) {
    const t = TAURI();
    if (!t || !t.dialog || !t.dialog.open) return null;
    const res = await t.dialog.open({ directory: true, multiple: false, title: title || 'Pilih folder' });
    return (typeof res === 'string' && res) ? res : null;
}
function bytesToBase64(u8) {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < u8.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

/**
 * ==========================================================
 * [CORE STATE MANAGEMENT]
 * ==========================================================
 */
let wsHandle = null;         // { name, path } workspace aktif
let wsGranted = false;       // izin readwrite workspace aktif
let projects = [];           // [{ id, name, dir, createdAt, pinned, pinAt, archived }]

let activeDir = null;        // path folder project yang sedang dibuka
let activeFileName = null;   // nama file .json project yang sedang dibuka
const LAST_SEEN_KEY = 'pemstd.lastProject';
const LAST_SEEN_ID = (() => { try { return localStorage.getItem(LAST_SEEN_KEY); } catch (_) { return null; } })();
let activeProjectId = null;  // id (nama folder) project aktif
let projectMeta = {};        // metadata project aktif (semua isi json kecuali tasks)

let tasks = [];
let undoStack = [];
let redoStack = [];

let animateSidebar = true;
let animateAll = false;
const animateIds = new Set();

const workspace = document.getElementById('workspace');
const emptyState = document.getElementById('emptyState');
const projectList = document.getElementById('projectList');
const taskInput = document.getElementById('taskInput');
const availableList = document.getElementById('availableList');
const todayList = document.getElementById('todayList');
const archiveList = document.getElementById('archiveList');
const completedList = document.getElementById('completedList');
const currentFileName = document.getElementById('currentFileName');

function updateStatus(msg) {
    const s = document.getElementById('status');
    s.innerText = msg;
    s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash');
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const cleanName = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim()
    .replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 60) || 'Tanpa nama';
const newProjectMeta = (name, createdAt = Date.now()) =>
    ({ app: 'PEMSTD BOARD', type: 'pemstd-project', version: 2, id: uid(), name, createdAt });

const MAX_PINS = 5;
function sortProjects(arr) {
    return arr.sort((a, b) => (b.pinned - a.pinned) || (a.pinned ? (a.pinAt - b.pinAt) : 0) || (b.createdAt - a.createdAt) || a.name.localeCompare(b.name));
}

async function scanProjects() {
    if (!wsHandle || !wsHandle.path) return [];
    const out = await invoke('scan_projects', { wsDir: wsHandle.path });
    return sortProjects(Array.isArray(out) ? out : []);
}

/**
 * ==========================================================
 * [PROJECT LOCK] Multi-window project lock via Rust
 * ==========================================================
 */
const PL = (() => {
    /* Lock project antar-window.
       - Jalur web  : BroadcastChannel (window/instance se-origin saling lapor project yang dipegang; heartbeat + TTL
                      supaya lock window yang crash hilang sendiri; fokus window lewat Tauri window API).
       - Jalur Rust : command proj_claim / proj_release / proj_list / proj_focus + event proj:locks (opsional, kalau ada).
       Project dianggap terkunci kalau salah satu jalur melaporkannya dipegang window lain. */
    const CH = 'pemstd.proj-lock.v1', HB_MS = 3000, TTL_MS = 10000, ME = uid();
    let rustOther = new Set(), mine = null, shown = '', onChange = () => {};
    const peers = new Map();
    let bc = null;
    try { if (typeof BroadcastChannel === 'function') bc = new BroadcastChannel(CH); } catch (_) { bc = null; }
    const key = (id) => (wsHandle ? (wsHandle.path || wsHandle.name) : '') + '/' + id;
    const send = (m) => { if (!bc) return; try { bc.postMessage(Object.assign({ from: ME }, m)); } catch (_) { /* abaikan */ } };
    const announce = () => send({ t: 'state', key: mine });
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const prune = () => { const now = Date.now(); peers.forEach((v, id) => { if (now - v.seen > TTL_MS) peers.delete(id); }); };
    const others = () => { prune(); const s = new Set(rustOther); peers.forEach(v => { if (v.key) s.add(v.key); }); return s; };
    const holders = (k) => { prune(); const h = []; peers.forEach((v, id) => { if (v.key === k) h.push(id); }); return h; };
    const fire = () => { const sig = [...others()].sort().join('\n'); if (sig === shown) return; shown = sig; onChange(); };
    const bringToFront = () => {
        try {
            const T = TAURI(), w = (T && T.window && T.window.getCurrentWindow) ? T.window.getCurrentWindow() : null;
            if (w) Promise.resolve(w.unminimize ? w.unminimize() : null).catch(() => {}).then(() => (w.setFocus ? w.setFocus() : null)).catch(() => {});
        } catch (_) { /* abaikan */ }
        try { window.focus(); } catch (_) { /* abaikan */ }
    };
    if (bc) bc.onmessage = (ev) => {
        const m = ev.data;
        if (!m || m.from === ME) return;
        if (m.t === 'bye') peers.delete(m.from);
        else if (m.t === 'ping') { announce(); return; }
        else if (m.t === 'focus') { if (mine && m.key === mine) bringToFront(); return; }
        else if (m.t === 'state' || m.t === 'hello') {
            peers.set(m.from, { key: m.key || null, seen: Date.now() });
            if (m.t === 'hello') announce();
        }
        fire();
    };
    const ready = (async () => { send({ t: 'hello', key: null }); await sleep(250); })();
    const setRust = (arr) => { rustOther = new Set(Array.isArray(arr) ? arr : []); fire(); };
    listenEv('proj:locks', (ev) => setRust(ev.payload)).catch(() => {});
    invoke('proj_list').then(setRust).catch(() => {});
    setInterval(() => { send({ t: 'ping' }); if (mine) announce(); fire(); }, HB_MS);
    window.addEventListener('pagehide', () => { send({ t: 'bye' }); invoke('proj_release').catch(() => {}); });
    return {
        onChange(fn) { onChange = fn; },
        isLocked: (id) => others().has(key(id)),
        async claim(id) {
            const k = key(id), prev = mine;
            await ready;
            send({ t: 'ping' }); await sleep(80);
            if (holders(k).length) { fire(); return false; }
            let ok = true;
            try { ok = await invoke('proj_claim', { key: k }); } catch (_) { ok = true; }
            if (!ok) return false;
            mine = k; announce();
            await sleep(80);
            if (holders(k).some(h => h < ME)) {   /* dua window klaim bersamaan: id lebih kecil menang */
                mine = prev; announce();
                if (prev) invoke('proj_claim', { key: prev }).catch(() => {}); else invoke('proj_release').catch(() => {});
                return false;
            }
            return true;
        },
        release() {
            mine = null; announce();
            invoke('proj_release').catch(() => {});
        },
        focus(id) {
            const k = key(id);
            send({ t: 'focus', key: k });
            invoke('proj_focus', { key: k }).catch(() => {});
        }
    };
})();

/**
 * ==========================================================
 * [UI RENDERERS: SIDEBAR, EMPTY STATE, WORKSPACE]
 * ==========================================================
 */
function mk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}
function closeWsMenus() {
    document.querySelectorAll('.ws-menu.open').forEach(m => m.classList.remove('open'));
    document.querySelectorAll('.ws-pill.menu-open').forEach(p => p.classList.remove('menu-open'));
}

function renderSidebar() {
    const top = document.getElementById('sidebarTop');
    top.innerHTML = ''; projectList.innerHTML = '';

    if (!wsHandle) {
        top.append(mk('p', 'ws-hint', 'Workspace = folder induk berisi semua project kamu. Pilih folder induk lalu buat atau buka workspace.'));
        const b = mk('button', 'btn-full btn-primary', '+ Buat Workspace'); b.onclick = createWorkspace;
        const l = mk('button', 'ws-link', 'Buka workspace yang sudah ada'); l.onclick = openExistingWorkspace;
        const rf = mk('button', 'ws-link', 'Refresh aplikasi'); rf.onclick = refreshApp;
        top.append(b, l, rf);
        return;
    }

    const pill = mk('div', 'ws-pill');
    const nm = mk('span', 'ws-name', wsHandle.name); nm.title = wsHandle.path || wsHandle.name;
    const more = mk('button', 'ws-more', '⋯'); more.title = 'Workspace lain';
    const menu = mk('div', 'ws-menu');
    const m1 = mk('button', null, 'Buka workspace lain…'); m1.onclick = () => { closeWsMenus(); openExistingWorkspace(); };
    const m2 = mk('button', null, 'Buat workspace baru…'); m2.onclick = () => { closeWsMenus(); createWorkspace(); };
    const m3 = mk('button', null, '↻ Refresh daftar project'); m3.onclick = () => { closeWsMenus(); refreshProjectList(); };
    const m4 = mk('button', null, '⟳ Refresh aplikasi'); m4.onclick = () => { closeWsMenus(); refreshApp(); };
    const m5 = mk('button', null, 'Tutup workspace'); m5.style.color = 'var(--danger)'; m5.onclick = () => { closeWsMenus(); closeWorkspace(); };
    menu.append(m3, m4, m1, m2, m5);
    more.onclick = (e) => { e.stopPropagation(); const o = !menu.classList.contains('open'); closeWsMenus(); menu.classList.toggle('open', o); pill.classList.toggle('menu-open', o); };
    pill.append(mk('span', 'ws-ico', '▣'), nm, more, menu);
    top.append(pill);

    if (!wsGranted) {
        top.append(mk('div', 'ws-hint', 'Engine masih mati. Tekan Start Engine untuk membuka project-mu.'));
        return;
    }

    const np = mk('button', 'btn-full btn-primary', '+ New Project'); np.onclick = createProject;
    top.append(np);

    projects.filter(p => !p.archived).forEach((p, i) => {
        const div = mk('div', 'project-item' + (p.id === activeProjectId ? ' active' : '') + (p.pinned ? ' pinned' : ''));
        const locked = PL.isLocked(p.id);
        if (locked) div.classList.add('locked');
        const label = mk('span', null, p.name); label.title = locked ? I18N.t('Klik untuk pindah ke jendela yang membukanya') : p.name; label.setAttribute('translate', 'no'); label.onclick = () => loadProject(p.id);
        if (locked) { const lk = mk('span', 'pi-lock'); lk.innerHTML = ICO.svg('lock', true); label.prepend(lk); label.append(mk('small', 'pi-note', I18N.t('Dibuka di jendela lain'))); }
        if (p.id === LAST_SEEN_ID && p.id !== activeProjectId) label.append(mk('small', 'pi-last', I18N.t('Terakhir dilihat')));
        const ed = mk('button', 'edit-btn'); ed.innerHTML = ICO.svg('pen'); ed.title = 'Ganti nama project'; ed.onclick = (e) => renameProject(p.id, e);
        const pin = mk('button', 'pin-btn'); pin.innerHTML = ICO.svg('pin'); pin.title = p.pinned ? 'Lepas pin' : 'Pin ke atas'; pin.onclick = (e) => togglePin(p, e);
        if (locked) { ed.disabled = true; pin.disabled = true; }
        div.append(label, pin, ed);
        div.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); showProjectCtx(e.clientX, e.clientY, p); };
        if (p.pinned && !locked) {
            div.draggable = true;
            div.addEventListener('dragstart', (e) => { pinDragId = p.id; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); } catch (_) { /* abaikan */ } setTimeout(() => div.classList.add('dragging'), 0); });
            div.addEventListener('dragend', () => { pinDragId = null; div.classList.remove('dragging'); clearPinDropUI(); });
        }
        if (p.pinned) {
            div.addEventListener('dragover', (e) => {
                if (pinDragId === null || pinDragId === p.id) return;
                e.preventDefault(); e.dataTransfer.dropEffect = 'move';
                const r = div.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
                clearPinDropUI(); div.style.boxShadow = after ? 'inset 0 -2px 0 var(--accent)' : 'inset 0 2px 0 var(--accent)';
            });
            div.addEventListener('dragleave', () => { div.style.boxShadow = ''; });
            div.addEventListener('drop', (e) => {
                if (pinDragId === null || pinDragId === p.id) return;
                e.preventDefault();
                const r = div.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2, id = pinDragId;
                pinDragId = null; clearPinDropUI(); reorderPins(id, p.id, after);
            });
        }
        if (animateSidebar) { div.classList.add('enter'); div.style.setProperty('--d', `${i * 50}ms`); setTimeout(() => animateSidebar = false, 0); }
        projectList.appendChild(div);
    });
}

PL.onChange(() => { if (wsHandle && wsGranted && !renaming) renderSidebar(); });

/* ---------- Klik kanan project -> "Tampilkan di folder" ---------- */
let projectCtxEl = null;
function closeProjectCtx() { if (projectCtxEl) { projectCtxEl.remove(); projectCtxEl = null; } }
['click', 'blur', 'resize', 'scroll'].forEach(ev => window.addEventListener(ev, closeProjectCtx, true));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeProjectCtx(); }, true);

function showProjectCtx(x, y, p) {
    closeProjectCtx();
    const m = mk('div', 'ctx-menu');
    m.style.cssText = 'position:fixed;z-index:99999;min-width:180px;padding:4px;border-radius:8px;background:var(--bg-panel,#1e1e24);border:1px solid var(--border,rgba(255,255,255,.14));box-shadow:0 8px 24px rgba(0,0,0,.45);font-size:13px;';
    const it = mk('button', 'ctx-item'); it.innerHTML = ICO.lbl('folder', 'Tampilkan di folder');
    it.style.cssText = 'display:block;width:100%;text-align:left;padding:8px 12px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer;';
    it.onmouseenter = () => { it.style.background = 'rgba(255,255,255,.1)'; };
    it.onmouseleave = () => { it.style.background = 'transparent'; };
    it.onclick = (e) => { e.stopPropagation(); closeProjectCtx(); showProjectInFolder(p); };
    const pn = mk('button', 'ctx-item'); pn.innerHTML = ICO.lbl('pin', p.pinned ? 'Lepas pin' : 'Pin ke atas');
    pn.style.cssText = it.style.cssText;
    pn.onmouseenter = () => { pn.style.background = 'rgba(255,255,255,.1)'; };
    pn.onmouseleave = () => { pn.style.background = 'transparent'; };
    pn.onclick = (e) => { e.stopPropagation(); closeProjectCtx(); togglePin(p); };
    const ar = mk('button', 'ctx-item'); ar.textContent = 'Arsipkan project';
    ar.style.cssText = it.style.cssText;
    ar.onmouseenter = () => { ar.style.background = 'rgba(255,255,255,.1)'; };
    ar.onmouseleave = () => { ar.style.background = 'transparent'; };
    ar.onclick = (e) => { e.stopPropagation(); closeProjectCtx(); archiveProject(p); };
    m.append(pn, ar, it);
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    projectCtxEl = m;
}

async function resolveWsPath() {
    return (wsHandle && wsHandle.path) ? wsHandle.path : '';
}

async function showProjectInFolder(p) {
    try {
        const ok = await invoke('show_folder', { path: p.dir });
        if (!ok) throw new Error('folder tidak ditemukan');
    } catch (err) { updateStatus('Gagal membuka folder project: ' + ((err && err.message) || err)); }
}

let pinDragId = null;
function clearPinDropUI() { document.querySelectorAll('#projectList .project-item').forEach(el => { el.style.boxShadow = ''; }); }

async function patchProjectMeta(p, fn, noBackup) {
    if (p.id === activeProjectId) { fn(projectMeta); await autoSaveFile(); return; }
    const res = await invoke('read_project_raw', { projectDir: p.dir });
    if (!noBackup) await invoke('backup_project', { projectDir: p.dir, fileName: res.fileName });
    const obj = Array.isArray(res.data) ? { ...newProjectMeta(p.id, res.modifiedMs), tasks: res.data } : res.data;
    fn(obj);
    await invoke('save_project', { projectDir: p.dir, fileName: res.fileName, data: obj });
}

async function reorderPins(dragId, targetId, after) {
    if (renaming) return;
    const pins = projects.filter(x => x.pinned && !x.archived);
    const from = pins.findIndex(x => x.id === dragId); if (from < 0) return;
    const order = pins.slice(), m = order.splice(from, 1)[0];
    let to = order.findIndex(x => x.id === targetId); if (to < 0) return;
    order.splice(after ? to + 1 : to, 0, m);
    let prev = 0; const vals = pins.map(x => x.pinAt).sort((a, b) => a - b).map(v => { v = Math.max(v, prev + 1); prev = v; return v; });
    const ch = []; order.forEach((x, i) => { if (x.pinAt !== vals[i]) ch.push([x, vals[i]]); });
    if (!ch.length) return;
    if (ch.some(([x]) => PL.isLocked(x.id))) { updateStatus(I18N.t('Project ini sedang dibuka di jendela lain.')); return; }
    try {
        for (const [x, v] of ch) await patchProjectMeta(x, (mt) => { mt.pinned = true; mt.pinAt = v; });
        ch.forEach(([x, v]) => { x.pinAt = v; });
        sortProjects(projects); renderSidebar();
        updateStatus('Urutan project ter-pin diubah.');
    } catch (err) { console.error(err); updateStatus(`Gagal mengubah urutan pin: ${err.message || err}`); }
}

async function archiveProject(p) {
    if (renaming) return;
    if (PL.isLocked(p.id)) { updateStatus(I18N.t('Project ini sedang dibuka di jendela lain.')); return; }
    try {
        const wasActive = p.id === activeProjectId;
        if (wasActive) {
            projectMeta.archived = true; projectMeta.status = 'diarsipkan'; projectMeta.archivedAt = Date.now(); delete projectMeta.pinned; delete projectMeta.pinAt;
            await forceSave();
            _saveBlocked = true;
            try { closeAllWindows(); closeActiveProject(); } finally { _saveBlocked = false; }
        } else {
            await patchProjectMeta(p, (mt) => { mt.archived = true; mt.status = 'diarsipkan'; mt.archivedAt = Date.now(); delete mt.pinned; delete mt.pinAt; }, true);
        }
        p.archived = true; p.pinned = false; p.pinAt = 0;
        sortProjects(projects); renderSidebar(); renderEmpty(); renderArchivedProjects();
        updateStatus(`Project “${p.name}” ditandai Diarsipkan (folder tidak diubah). Pulihkan lewat Pengaturan > Arsip Projek.`);
    } catch (err) { console.error(err); updateStatus(`Gagal mengarsipkan project: ${err.message || err}`); }
}
async function restoreProject(p) {
    try {
        await patchProjectMeta(p, (mt) => { delete mt.archived; delete mt.archivedAt; if (mt.status === 'diarsipkan') delete mt.status; }, true);
        p.archived = false; sortProjects(projects); renderSidebar(); renderArchivedProjects();
        updateStatus(`Project “${p.name}” dipulihkan.`);
    } catch (err) { console.error(err); updateStatus(`Gagal memulihkan project: ${err.message || err}`); }
}
function renderArchivedProjects() {
    const box = document.getElementById('archProjList'); if (!box) return;
    box.innerHTML = '';
    const rf = mk('button', null, '↻ Refresh daftar'); rf.type = 'button';
    rf.style.cssText = 'margin:0 0 10px;padding:6px 12px;border-radius:8px;border:1px solid var(--border);background:rgba(var(--fg-rgb),.05);color:var(--text-main);font:inherit;font-size:12px;font-weight:600;cursor:pointer';
    rf.onclick = refreshProjectList; box.append(rf);
    const list = projects.filter(p => p.archived);
    if (!list.length) { box.append(mk('p', 'set-hint', 'Belum ada project yang diarsipkan. Klik kanan project di sidebar > Arsipkan project.')); return; }
    list.forEach(p => {
        const row = mk('div', null);
        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;margin-bottom:6px;border:1px solid var(--border);border-radius:10px;background:rgba(var(--fg-rgb),.04)';
        const nm = mk('span', null, p.name); nm.setAttribute('translate', 'no'); nm.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        const bd = mk('small', null, 'Diarsipkan'); bd.style.cssText = 'flex:none;padding:1px 8px;border-radius:999px;font-size:10px;font-weight:700;color:var(--text-muted);border:1px solid var(--border)';
        const b = mk('button', null, 'Pulihkan'); b.type = 'button';
        b.style.cssText = 'padding:6px 12px;border-radius:8px;border:1px solid rgba(var(--accent-rgb),.4);background:rgba(var(--accent-rgb),.12);color:var(--text-main);font:inherit;font-size:12px;font-weight:600;cursor:pointer';
        b.onclick = () => restoreProject(p);
        row.append(nm, bd, b); box.append(row);
    });
}
{ const st = document.getElementById('setTabs'); if (st) st.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.p === 'archive') { renderArchivedProjects(); silentRescan(); } }); }

async function togglePin(p, ev) {
    if (ev) ev.stopPropagation();
    if (renaming) return;
    if (PL.isLocked(p.id)) { updateStatus(I18N.t('Project ini sedang dibuka di jendela lain.')); return; }
    const on = !p.pinned;
    if (on && projects.filter(x => x.pinned && !x.archived).length >= MAX_PINS) { updateStatus(I18N.t('Maksimal {0} project yang bisa di-pin.', MAX_PINS)); return; }
    try {
        const pinAt = on ? Date.now() : 0;
        await patchProjectMeta(p, (mt) => {
            if (on) { mt.pinned = true; mt.pinAt = pinAt; } else { delete mt.pinned; delete mt.pinAt; }
        });
        p.pinned = on; p.pinAt = pinAt; sortProjects(projects); renderSidebar();
        updateStatus(on ? 'Project di-pin ke atas.' : 'Pin project dilepas.');
    } catch (err) { console.error(err); updateStatus(`Gagal mengubah pin: ${err.message || err}`); }
}

function renderEmpty() {
    if (activeProjectId) return;
    emptyState.style.display = 'block'; workspace.style.display = 'none';
    const t = document.getElementById('emptyTitle'), p = document.getElementById('emptyText');
    if (!wsHandle) {
        t.innerText = 'Mulai dari sini';
        p.innerText = 'Pilih satu folder sebagai workspace — semua project-mu hidup di dalamnya.';
    } else if (!wsGranted) {
        t.innerText = `Halo lagi! Workspace “${wsHandle.name}” siap`;
        p.innerText = 'Nyalakan engine, dan semua project-mu kembali hidup.';
    } else if (!projects.length) {
        t.innerText = 'Masih kosong, nih';
        p.innerText = "Buat project pertamamu lewat '+ New Project' di sidebar.";
    } else {
        t.innerText = 'Selamat datang!';
        p.innerText = 'Pilih project di sidebar untuk lanjut, atau mulai yang baru.';
    }
    syncEngine();
}

let engineOff = false;
function placeEngineBtn() {
    const g = document.getElementById('engineGate'), m = document.getElementById('main'), p = document.getElementById('emptyText');
    if (!g || !m || !p) return;
    const mr = m.getBoundingClientRect(), pr = p.getBoundingClientRect();
    g.style.left = mr.left + 'px'; g.style.width = mr.width + 'px'; g.style.top = Math.max(pr.bottom, 0) + 26 + 'px';
}
function syncEngine() {
    const off = !!wsHandle && !wsGranted && !activeProjectId;
    if (off !== engineOff) {
        engineOff = off;
        document.body.classList.toggle('engine-off', off);
        if (!off && wsGranted) shake();
    }
    if (off) { placeEngineBtn(); requestAnimationFrame(placeEngineBtn); }
}
window.addEventListener('resize', () => { if (engineOff) placeEngineBtn(); });
document.getElementById('engineBtn').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await regrantWorkspace(); } finally { b.disabled = false; }
});

function showWorkspace(fileName) {
    emptyState.style.display = 'none';
    workspace.style.display = 'flex';
    workspace.classList.remove('reveal'); void workspace.offsetWidth; workspace.classList.add('reveal');
    animateAll = true;
    setArchive(false);
    currentFileName.innerText = fileName;
    closeRangePop(); renderRange();
    renderTasks();
}

function closeActiveProject() {
    if (_asT) { try { autoSaveFile(); } catch (_) { /* abaikan */ } }
    activeDir = null; activeFileName = null; activeProjectId = null;
    projectMeta = {}; tasks = []; undoStack = []; redoStack = [];
    titleImgCache.forEach(u => { try { URL.revokeObjectURL(u); } catch (_) { /* abaikan */ } });
    titleImgCache.clear();
    workspace.style.display = 'none';
    closeRangePop();
    tagFilter = new Set(); tagExclude = new Set(); closeTagPops(); try { closeTagWin(); } catch (_) { /* abaikan */ } paintTagFilter();
    if (typeof FCN !== 'undefined') FCN.reset();
    PL.release();
}

/**
 * ==========================================================
 * [WORKSPACE LOGIC] buat / buka / rescan (Rust)
 * ==========================================================
 */
async function enterWorkspace(info) {
    closeActiveProject();
    wsHandle = info; wsGranted = true;
    try { localStorage.setItem(WS_PATH_KEY, info.path); } catch (_) { /* abaikan */ }
    projects = await scanProjects();
    animateSidebar = true;
    renderSidebar(); renderEmpty();
}

async function createWorkspace() {
    try {
        const parent = await pickDirectory('Pilih folder lokasi workspace');
        if (!parent) return;
        const parentName = parent.split(/[/\\]/).filter(Boolean).pop() || parent;
        const typed = await askName({
            title: 'Buat workspace',
            text: `Folder workspace baru akan dibuat di dalam “${parentName}”.`,
            value: 'PEMSTD Workspace', ok: 'Buat'
        });
        if (typed === null) return;
        const info = await invoke('create_workspace', { parentDir: parent, name: typed });
        await enterWorkspace(info);
        updateStatus(`Workspace “${info.name}” dibuat. Sekarang bisa buat project pertama.`);
    } catch (err) {
        console.error(err);
        updateStatus(`Gagal membuat workspace: ${err.message || err}`);
    }
}

async function openExistingWorkspace() {
    try {
        const dir = await pickDirectory('Pilih folder workspace PEMSTD');
        if (!dir) return;
        const info = await invoke('open_workspace', { dir });
        await enterWorkspace(info);
        updateStatus(`Workspace “${info.name}” dibuka — ${projects.length} project ditemukan.`);
    } catch (err) {
        console.error(err);
        updateStatus(String(err.message || err));
    }
}

async function regrantWorkspace() {
    if (!wsHandle || !wsHandle.path) return;
    try {
        const info = await invoke('verify_workspace', { dir: wsHandle.path });
        if (!info) throw new Error('file penanda hilang');
        wsHandle = info; wsGranted = true;
        projects = await scanProjects();
        animateSidebar = true;
        renderSidebar(); renderEmpty(); syncEngine();
        updateStatus(`Workspace “${wsHandle.name}” siap — ${projects.length} project.`);
    } catch (err) {
        console.error(err);
        wsHandle = null; wsGranted = false; projects = [];
        try { localStorage.removeItem(WS_PATH_KEY); } catch (_) { /* abaikan */ }
        renderSidebar(); renderEmpty();
        updateStatus('Workspace tidak ditemukan / file penandanya hilang. Pilih atau buat workspace lagi.');
    }
}

async function refreshProjects() {
    projects = await scanProjects();
    renderSidebar(); renderArchivedProjects();
}

let refreshingList = false;
async function refreshProjectList() {
    if (!wsHandle || renaming || refreshingList) return;
    refreshingList = true;
    try {
        if (!wsGranted) { await regrantWorkspace(); renderArchivedProjects(); return; }
        projects = await scanProjects();
        if (activeProjectId && !projects.some(p => p.id === activeProjectId)) {
            closeActiveProject();
            updateStatus('Project yang sedang dibuka sudah tidak ada di workspace (folder dihapus/dipindah).');
        }
        animateSidebar = false;
        renderSidebar(); renderEmpty(); renderArchivedProjects();
        const n = projects.filter(p => p.archived).length;
        updateStatus(`Daftar diperbarui — ${projects.length - n} project, ${n} diarsipkan.`);
    } catch (err) { console.error(err); updateStatus(`Gagal refresh daftar: ${err.message || err}`); }
    finally { refreshingList = false; }
}

async function refreshApp() {
    if (renaming) return;
    try {
        if (activeFileName && (await forceSave()) === false) { updateStatus('Gagal menyimpan project — refresh dibatalkan supaya data aman.'); return; }
        updateStatus('Menyegarkan aplikasi…');
        reloadApp(activeProjectId ? [activeProjectId] : [], 'Aplikasi disegarkan.');
    } catch (err) { console.error(err); updateStatus(`Gagal refresh aplikasi: ${err.message || err}`); }
}

async function closeWorkspace() {
    if (!wsHandle || renaming) return;
    try {
        if (activeFileName && (await forceSave()) === false) { updateStatus('Gagal menyimpan project — workspace tidak ditutup supaya data aman.'); return; }
        _saveBlocked = true;
        try { closeAllWindows(); closeActiveProject(); } finally { _saveBlocked = false; }
        const name = wsHandle.name;
        wsHandle = null; wsGranted = false; projects = [];
        try { localStorage.removeItem(WS_PATH_KEY); } catch (_) { /* abaikan */ }
        renderSidebar(); renderEmpty(); renderArchivedProjects();
        updateStatus(`Workspace “${name}” ditutup. Isi folder tidak diubah — buka lagi lewat “Buka workspace yang sudah ada”.`);
    } catch (err) { console.error(err); updateStatus(`Gagal menutup workspace: ${err.message || err}`); }
}

let lastScan = 0;
async function silentRescan() {
    if (renaming || !wsHandle || !wsGranted || Date.now() - lastScan < 2000) return;
    lastScan = Date.now();
    try {
        const next = await scanProjects();
        const sig = (a) => JSON.stringify(a.map(p => [p.id, p.name, p.pinned, p.pinAt, p.archived]));
        if (sig(next) === sig(projects)) return;
        projects = next;
        if (activeProjectId && !projects.some(p => p.id === activeProjectId)) {
            closeActiveProject();
            updateStatus('Project yang sedang dibuka sudah tidak ada di workspace (folder dihapus/dipindah).');
        }
        renderSidebar(); renderEmpty(); renderArchivedProjects();
    } catch (e) { /* abaikan */ }
}
window.addEventListener('focus', silentRescan);

/**
 * ==========================================================
 * [PROJECT LOGIC] buat / buka / rename / auto-save
 * ==========================================================
 */
async function createProject() {
    if (!wsHandle || !wsGranted) return;
    try {
        const typed = await askName({
            title: 'Project baru',
            text: `Folder project dibuat di dalam workspace “${wsHandle.name}”.`,
            value: 'Project Baru', ok: 'Buat'
        });
        if (typed === null) return;
        const created = await invoke('create_project', { wsDir: wsHandle.path, name: typed });
        await refreshProjects();
        await loadProject(created.id);
    } catch (err) {
        console.error(err);
        updateStatus(`Gagal membuat project: ${err.message || err}`);
    }
}

function closeAllWindows() {
    let guard = 100;
    while (TW.wins.size && guard--) {
        if (!TW.active) twActivate(TW.wins.values().next().value);
        closeNode();
    }
    if (_asT) { try { autoSaveFile(); } catch (_) { /* abaikan */ } }
    try { if (typeof NW !== 'undefined') NW.reset(); } catch (e) { console.error(e); }
    try { if (typeof FC !== 'undefined') FC.reset(); } catch (e) { console.error(e); }
    try { if (typeof FCN !== 'undefined') FCN.reset(); } catch (e) { console.error(e); }
    try { if (typeof DW !== 'undefined') DW.closeAll(); } catch (e) { console.error(e); }
    try { closeNodeTagMenu(); } catch (_) { /* abaikan */ }
    try { closeTagWin(); } catch (_) { /* abaikan */ }
}

async function loadProject(id, opts) {
    const p = projects.find(x => x.id === id);
    if (!p) return;
    if (!(await PL.claim(id))) {
        if (opts && opts.quiet) { updateStatus(I18N.t('Project ini sedang dibuka di jendela lain.')); return; }
        PL.focus(id);
        updateStatus(I18N.t('Project “{0}” sedang dibuka di jendela lain — jendela itu difokuskan.', p.name));
        return;
    }
    try {
        const res = await invoke('load_project', { wsDir: wsHandle.path, projectId: id });
        const raw = res.data;
        const legacy = Array.isArray(raw);

        const meta = legacy ? newProjectMeta(res.folderName, res.modifiedMs) : { ...newProjectMeta(res.folderName, res.modifiedMs), ...raw };
        const rawNotes = (!legacy && Array.isArray(raw && raw.notes)) ? raw.notes : [];
        const legacyFlows = (!legacy && Array.isArray(raw && raw.flowcharts)) ? raw.flowcharts : null;
        delete meta.tasks;
        delete meta.notes;
        delete meta.flowcharts;
        const loaded = normalizeTasks(legacy ? raw : (raw.tasks || []));

        closeAllWindows();
        projectMeta = meta; tasks = loaded;
        activeDir = res.dirPath; activeFileName = res.fileName; activeProjectId = id;
        if (typeof NW !== 'undefined') NW.loadNotes(rawNotes);
        if (typeof FC !== 'undefined') await FC.loadFromDir(res.dirPath, legacyFlows);
        if (typeof FCN !== 'undefined') await FCN.loadFromDir(res.dirPath);
        undoStack = []; redoStack = [];
        try { localStorage.setItem(LAST_SEEN_KEY, id); } catch (_) { /* abaikan */ }

        renderSidebar();
        showWorkspace(meta.name || res.folderName);
        updateStatus(`Berhasil pindah ke: ${meta.name || res.folderName}`);
    } catch (err) {
        console.error(err);
        if (activeProjectId) PL.claim(activeProjectId); else PL.release();
        updateStatus(`Gagal membuka project “${p.name}”: ${err.message || err}`);
    }
}

let renaming = false;
function reloadApp(openCandidates, msg) {
    try {
        sessionStorage.setItem('pemstd.reopen', JSON.stringify((openCandidates || []).filter(Boolean)));
        if (msg) sessionStorage.setItem('pemstd.msg', msg);
    } catch (_) { /* abaikan */ }
    location.reload();
}
const withTimeout = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise(r => setTimeout(r, ms))]);

async function renameProject(id, event) {
    if (event) event.stopPropagation();
    if (renaming) return;
    const p = projects.find(x => x.id === id);
    if (!p) return;
    if (PL.isLocked(id)) { updateStatus(I18N.t('Project ini sedang dibuka di jendela lain.')); return; }
    const typed = await askName({
        title: 'Ganti nama project',
        text: `Nama folder di disk ikut berubah dari “${p.id}”.`,
        value: p.name, ok: 'Simpan'
    });
    if (typed === null || typed === p.name) return;
    const wasActive = id === activeProjectId;
    let newName = p.id;
    renaming = true;
    try {
        if (wasActive) {
            projectMeta.name = typed;
            currentFileName.innerText = typed;
            await withTimeout(autoSaveFile(), 4000);
            closeActiveProject();
        }
        updateStatus('Mengganti nama folder project…');
        const res = await invoke('rename_project', { wsDir: wsHandle.path, oldId: id, newName: typed });
        newName = res.newId || id;
        renaming = false;
        reloadApp(wasActive ? [newName] : [], I18N.t('Project diganti nama: {0}', typed));
        return;
    } catch (err) {
        console.error(err);
        renaming = false;
        reloadApp(wasActive ? [id, newName] : [], I18N.t('Gagal mengganti nama: {0}', err.message || err));
    } finally { renaming = false; }
}

let _asT = 0;
let _saveBlocked = false;
function scheduleAutoSave() { clearTimeout(_asT); _asT = setTimeout(autoSaveFile, 350); }
async function autoSaveFile() {
    clearTimeout(_asT); _asT = 0;
    if (!activeDir || !activeFileName || _saveBlocked) return;
    const dir = activeDir, fn = activeFileName;
    const leg = (typeof FC !== 'undefined' && FC.pendingLegacy) ? FC.pendingLegacy() : null;
    const notesData = (typeof NW !== 'undefined' && NW.getNotes) ? NW.getNotes() : [];
    const data = { ...projectMeta, tasks, notes: notesData, ...(leg ? { flowcharts: leg } : {}) };
    try {
        await invoke('save_project', { projectDir: dir, fileName: fn, data });
        updateStatus(`Tersimpan (Auto-save) ✓`);
    } catch (err) { console.log("Gagal auto-save:", err); }
}

let forceSaving = false;
async function forceSave() {
    if (forceSaving || _saveBlocked) return;
    if (!activeDir || !activeFileName) { updateStatus('Tidak ada project aktif untuk disimpan.'); return; }
    forceSaving = true;
    const dir = activeDir, fn = activeFileName;
    try {
        if (typeof NW !== 'undefined' && NW.flush) await NW.flush();
        if (typeof FC !== 'undefined' && FC.flush) await FC.flush();
        const leg = (typeof FC !== 'undefined' && FC.pendingLegacy) ? FC.pendingLegacy() : null;
        const notesData = (typeof NW !== 'undefined' && NW.getNotes) ? NW.getNotes() : [];
        const data = { ...projectMeta, tasks, notes: notesData, ...(leg ? { flowcharts: leg } : {}) };
        await invoke('save_project', { projectDir: dir, fileName: fn, data });
        updateStatus('Tersimpan (Ctrl+S) ✓');
        return true;
    } catch (err) {
        console.error('Gagal force save:', err);
        updateStatus('Gagal menyimpan project.');
        return false;
    } finally { forceSaving = false; }
}

/**
 * ==========================================================
 * [TASK CRUD LOGIC & HISTORY (UNDO/REDO)]
 * ==========================================================
 */
function saveHistory() {
    undoStack.push(JSON.stringify(tasks));
    redoStack = [];
}

const $ = (id) => (typeof TW !== 'undefined' && TW.active && TW_IDS.indexOf(id) >= 0) ? (TW.active.el.querySelector('[data-nid="' + id + '"]') || document.getElementById(id)) : document.getElementById(id);
const baseName = (n) => n.replace(/\.json$/i, '');
let showArchive = false;

function normalizeTasks(arr) {
    const out = arr.map(mergeNoteIntoTitle).map(t => {
        const status = t.status || (t.completed ? 'completed' : 'available');
        return { ...t, status, completed: status === 'completed', note: t.note || '', subtasks: t.subtasks || [], archived: !!t.archived, tags: Array.isArray(t.tags) ? t.tags : [], parentId: t.parentId == null ? null : t.parentId };
    });
    const byId = new Map(out.map(t => [t.id, t]));
    out.forEach(t => {
        let p = t.parentId != null ? byId.get(t.parentId) : null, g = 0;
        while (p && p.parentId != null && byId.get(p.parentId) && g++ < 50) p = byId.get(p.parentId);
        t.parentId = (p && p !== t) ? p.id : null;
    });
    return out;
}

let kidMap = new Map();
function subtreeIds(id) {
    const out = [id];
    for (let i = 0; i < out.length; i++) tasks.forEach(t => { if (t.parentId === out[i] && out.indexOf(t.id) < 0) out.push(t.id); });
    return out;
}
function nodeCard(task, depth = 0) {
    const d = document.createElement('div');
    d.className = 'task-item' + (task.status === 'completed' ? ' is-done' : '') + (depth ? ' is-child' : '');
    if (depth) { d.dataset.depth = depth; d.style.setProperty('--depth', Math.min(depth, 6)); }
    d.dataset.id = task.id;
    d.draggable = !task.archived;
    const subs = task.subtasks, done = subs.filter(s => s.done).length;
    const hasNote = /\S/.test(task.note.replace(/<[^>]*>|&nbsp;/g, ''));
    d.innerHTML = `<span class="grip" title="Drag node">⋮⋮</span><span class="t-title"></span>` +
        (hasNote ? `<span class="meta">${ICO.svg('pen')}</span>` : '') +
        (subs.length ? `<span class="meta">${done}/${subs.length}</span>` : '');
    { const tt = d.querySelector('.t-title'); if (task.html) { tt.classList.add('rich'); tt.innerHTML = safeTitleHtml(task.html); resolveTitleImgs(tt); } else tt.textContent = task.text; }
    if (selIds.has(task.id)) d.classList.add('selected');
    const kids = kidMap.get(task.id) || [];
    if (kids.length) { const km = mk('span', 'meta meta-kids', `↳ ${kids.filter(k => k.status === 'completed').length}/${kids.length}`); km.title = 'Node anak selesai / total'; d.insertBefore(km, d.querySelector('.meta') && d.querySelector('.meta').nextSibling ? d.querySelector('.meta').nextSibling : null); }
    const nextSt = task.archived ? null : (depth ? (task.status === 'completed' ? null : 'completed') : ({ available: 'today', today: 'completed' })[task.status === 'completed' || task.status === 'today' ? task.status : 'available']);
    if (nextSt) {
        const ab = mk('button', 't-adv'); ab.type = 'button'; ab.draggable = false;
        ab.title = nextSt === 'today' ? 'Pindah ke On Progress' : 'Tandai selesai (Completed)';
        ab.setAttribute('aria-label', ab.title);
        ab.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
        ab.onclick = (e) => { e.stopPropagation(); const r = ab.getBoundingClientRect(); if (depth) setChildStatus(task.id, nextSt, r.left + r.width / 2, r.top + r.height / 2); else moveTask(task.id, nextSt, null, r.left + r.width / 2, r.top + r.height / 2, null, true); };
        d.classList.add('has-adv'); d.appendChild(ab);
    }
    if (task.range && validRange(task.range)) {
        const info = rangeInfo(task.range), dl = mk('div', 't-dl st-' + info.state);
        dl.title = `${withTime(fmtLong(task.range.start), task.range.startTime)} – ${withTime(fmtLong(task.range.end), task.range.endTime)} · ${window.I18N.t(info.text)}`;
        dl.innerHTML = `<i style="width:${info.pct}%"></i>`; d.appendChild(dl);
    }
    const tg = (task.tags || []).map(tagById).filter(Boolean);
    if (tg.length) {
        const row = mk('div', 't-tags'); row.setAttribute('translate', 'no');
        tg.forEach(t => { const s = mk('span', 'tag-pill', t.name); s.style.setProperty('--tc', t.color); s.title = 'Klik kanan untuk hapus tag';
            s.oncontextmenu = (e) => {
                e.preventDefault(); e.stopPropagation();
                undoStack.push(JSON.stringify(tasks)); redoStack = [];
                task.tags = (task.tags || []).filter(x => x !== t.id);
                scheduleSave(); renderTasks();
                if (openId === task.id && typeof renderNodeTags === 'function') renderNodeTags();
            };
            row.appendChild(s); });
        d.appendChild(row);
    }
    if (window.rmHat) window.rmHat(d, task);
    if (kids.length) {
        const fb = mk('button', 't-fold', (task.collapsed ? '▸ Tampilkan ' : '▾ Sembunyikan ') + kids.length + ' anak'); fb.type = 'button'; fb.draggable = false;
        fb.onclick = (e) => { e.stopPropagation(); task.collapsed = !task.collapsed; scheduleSave(); renderTasks(); };
        d.appendChild(fb);
    }
    d.onmousedown = (e) => { if (e.shiftKey) e.preventDefault(); };
    d.onclick = (e) => {
        if (e.shiftKey) { e.preventDefault(); if (selIds.has(task.id)) selIds.delete(task.id); else selIds.add(task.id); d.classList.toggle('selected', selIds.has(task.id)); return; }
        if (selIds.size) { selIds.clear(); document.querySelectorAll('.task-item.selected').forEach(x => x.classList.remove('selected')); }
        openNode(task.id);
    };
    d.tabIndex = -1;
    d.onkeydown = (e) => {
        if (e.target !== d || e.isComposing) return;
        if (e.key === 'Enter') { e.preventDefault(); openNode(task.id, true); }
        else if (e.key === 'Escape') { e.preventDefault(); taskInput.blur(); taskInput.focus(); }
    };
    return d;
}

const selIds = new Set();
function safeTitleHtml(h) {
    const tpl = document.createElement('template'); tpl.innerHTML = h || '';
    const OK = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br', DIV: 'div', P: 'div' };
    const walk = (n) => {
        let out = '';
        n.childNodes.forEach(c => {
            if (c.nodeType === 3) out += c.data.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            else if (c.nodeType === 1) {
                if (c.nodeName === 'IMG') { const n = c.getAttribute('data-img') || ''; if (/^[\w.\-]+$/.test(n)) out += '<img data-img="' + n + '">'; return; }
                const tg = OK[c.nodeName];
                if (!tg) { out += walk(c); return; }
                if (tg === 'br') { out += '<br>'; return; }
                out += '<' + tg + (tg === 'ul' && c.classList.contains('dash') ? ' class="dash"' : '') + '>' + walk(c) + '</' + tg + '>';
            }
        });
        return out;
    };
    return walk(tpl.content);
}
function titleFromEl(el) {
    const html = safeTitleHtml(el.innerHTML);
    const plain = el.innerText.replace(/\u00a0/g, ' ').replace(/\n{2,}/g, '\n').trim();
    return { text: plain || (/<img\b/.test(html) ? 'Gambar' : ''), html: /<(b|i|u|s|ul|ol|br|img)\b/.test(html) ? html : '' };
}
function setTitleEl(el, t) {
    if (t.html) { el.innerHTML = safeTitleHtml(t.html); resolveTitleImgs(el); return; }
    el.textContent = '';
    String(t.text || '').split('\n').forEach((ln, i) => { if (i) el.appendChild(document.createElement('br')); el.appendChild(document.createTextNode(ln)); });
}
function titleAutoList(e, el) {
    if (e.inputType !== 'insertText' || !/^[ \u00a0]$/.test(e.data || '')) return false;
    const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return false;
    const nd = sel.anchorNode, off = sel.anchorOffset;
    if (!nd || nd.nodeType !== 3 || !titleBox(el, nd)) return false;
    const m = nd.data.slice(0, off).match(/^(-|\*|•|\d{1,3}[.)])[ \u00a0]$/); if (!m) return false;
    nd.data = nd.data.slice(off);
    titleList(el, nd, /^\d/.test(m[1]) ? 'ol' : (m[1] === '-' ? 'dash' : 'ul'));
    return true;
}
function titleBox(el, nd) {
    let c = nd.parentNode; while (c && c !== el && c.nodeName !== 'DIV') c = c.parentNode;
    if (!c || !el.contains(c) || (c !== el && c.parentNode !== el)) return null;
    let p = nd; while (p.parentNode !== c) p = p.parentNode;
    if (/^(UL|OL)$/.test(p.nodeName)) return null;
    for (let q = nd; q !== p; q = q.parentNode) if (q.previousSibling) return null;
    const ps = p.previousSibling; if (ps && ps.nodeName !== 'BR') return null;
    return c;
}

const titleImgCache = new Map();
async function titleImgUrl(name) {
    const key = activeProjectId + '/' + name;
    if (titleImgCache.has(key)) return titleImgCache.get(key);
    try {
        const buf = await invoke('read_title_image', { projectDir: activeDir, fileName: name });
        const u = URL.createObjectURL(new Blob([buf]));
        titleImgCache.set(key, u);
        return u;
    } catch (_) { return null; }
}
async function resolveTitleImgs(root) {
    if (!activeDir) return;
    for (const im of root.querySelectorAll('img[data-img]:not([src])')) { const u = await titleImgUrl(im.getAttribute('data-img')); if (u) im.src = u; }
}
async function titleInsertImage(el, file, rng) {
    if (!activeDir) { updateStatus(I18N.t('Buka project dulu untuk menempel gambar.')); return; }
    try {
        const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' })[file.type] || 'png';
        const dataBase64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
        const name = await invoke('save_title_image', { projectDir: activeDir, ext, dataBase64 });
        const url = URL.createObjectURL(file); titleImgCache.set(activeProjectId + '/' + name, url);
        el.focus(); const sel = getSelection(); sel.removeAllRanges();
        if (rng) sel.addRange(rng); else { const r0 = document.createRange(); r0.selectNodeContents(el); r0.collapse(false); sel.addRange(r0); }
        const r = sel.getRangeAt(0); r.deleteContents();
        const img = document.createElement('img'); img.setAttribute('data-img', name); img.src = url; img.alt = '';
        img.onload = () => { if (el === taskInput) tiGrow(); };
        const br = document.createElement('br');
        r.insertNode(br); r.insertNode(img);
        if (!br.nextSibling) br.parentNode.appendChild(document.createElement('br'));
        const nr = document.createRange(); nr.setStartAfter(br); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (_) { updateStatus(I18N.t('Gagal menyimpan gambar.')); }
}
function titlePaste(e, el) {
    e.preventDefault();
    const cd = e.clipboardData, it = cd && Array.from(cd.items || []).find(i => i.kind === 'file' && /^image\//.test(i.type));
    if (!it) { document.execCommand('insertText', false, ((cd && cd.getData('text/plain')) || '').replace(/\r?\n+/g, ' ')); return; }
    const sel = getSelection(), rng = (sel.rangeCount && el.contains(sel.anchorNode)) ? sel.getRangeAt(0).cloneRange() : null;
    titleInsertImage(el, it.getAsFile(), rng);
}
function htmlToPlain(h) {
    const t = String(h).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|li|p)>/gi, '\n').replace(/<li>/gi, '• ').replace(/<img[^>]*>/gi, '').replace(/<[^>]+>/g, '');
    const ta = document.createElement('textarea'); ta.innerHTML = t;
    return ta.value.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
}
function mergeNoteIntoTitle(t) {
    if (!t.note || !/\S/.test(t.note.replace(/<[^>]*>|&nbsp;/g, ''))) return t.note ? { ...t, note: '' } : t;
    const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const base = t.html ? safeTitleHtml(t.html) : esc(String(t.text || '')).replace(/\n/g, '<br>');
    const note = safeTitleHtml(t.note).replace(/^(\s|<br>)+/, '').replace(/(\s|<br>)+$/, '');
    const html = base + '<br><br><br><br>' + note;
    return { ...t, html, text: htmlToPlain(html) || t.text, note: '' };
}
function imgToPngBlob(img) {
    return (async () => {
        if (!img.complete || !img.naturalWidth) await img.decode().catch(() => {});
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        return await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('png')), 'image/png'));
    })();
}
function imgDataUrl(img) {
    return (async () => {
        if (!img.complete || !img.naturalWidth) await img.decode().catch(() => {});
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png');
    })();
}
function domToPlain(root) {
    const walk = (n) => {
        if (n.nodeType === 3) return n.data.replace(/\u00a0/g, ' ');
        if (n.nodeType !== 1) return '';
        const tg = n.nodeName;
        if (tg === 'BR') return '\n';
        if (tg === 'IMG') return '';
        if (tg === 'UL' || tg === 'OL') {
            let out = '', k = 0;
            n.childNodes.forEach(li => { if (li.nodeName !== 'LI') { out += walk(li); return; } k++; const pre = tg === 'OL' ? k + '. ' : (n.classList.contains('dash') ? '- ' : '• '); out += pre + inner(li).replace(/\n+$/, '') + '\n'; });
            return out;
        }
        const t = inner(n);
        return tg === 'DIV' && t && !t.endsWith('\n') ? t + '\n' : t;
    };
    const inner = (n) => Array.from(n.childNodes).map(walk).join('');
    return inner(root).replace(/\n{4,}/g, '\n\n\n').trim();
}
async function titleCopy(el, opt) {
    opt = opt || {};
    const sel = getSelection(), useSel = !!opt.selectionOnly && sel.rangeCount && !sel.isCollapsed && el.contains(sel.anchorNode);
    let box, real;
    if (useSel) { const rg = sel.getRangeAt(0); box = document.createElement('div'); box.appendChild(rg.cloneContents()); real = Array.from(el.querySelectorAll('img')).filter(im => rg.intersectsNode(im)); }
    else { box = el.cloneNode(true); real = Array.from(el.querySelectorAll('img')); }
    if (opt.image) {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': imgToPngBlob(opt.image) })]); return { ok: true, img: true, n: real.length }; }
        catch (_) { return { ok: false }; }
    }
    const txt = domToPlain(box);
    if (!txt && !real.length) return { ok: false };
    const htmlP = (async () => {
        const byName = new Map();
        if (!opt.noImg) for (const im of real) { const n = im.getAttribute('data-img'); if (n && !byName.has(n)) byName.set(n, await imgDataUrl(im)); }
        box.querySelectorAll('img').forEach(im => { const n = im.getAttribute('data-img'); im.removeAttribute('data-img'); im.removeAttribute('class'); if (byName.has(n)) im.src = byName.get(n); else im.remove(); });
        box.querySelectorAll('ul.dash').forEach(u => { u.removeAttribute('class'); u.setAttribute('style', 'list-style:none;padding-left:0'); u.querySelectorAll(':scope > li').forEach(li => li.insertAdjacentText('afterbegin', '- ')); });
        box.querySelectorAll('[class],[contenteditable]').forEach(x => { x.removeAttribute('class'); x.removeAttribute('contenteditable'); });
        return new Blob(['<html><body><!--StartFragment-->' + box.innerHTML + '<!--EndFragment--></body></html>'], { type: 'text/html' });
    })();
    let ok = false;
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([txt || ' '], { type: 'text/plain' }), 'text/html': htmlP })]); ok = true; } catch (_) { ok = false; }
    }
    if (!ok && txt) { try { await navigator.clipboard.writeText(txt); ok = true; } catch (_) { ok = false; } }
    return { ok, img: false, n: real.length };
}
function titleInLi() {
    const sel = getSelection(); if (!sel.rangeCount) return false;
    const n = sel.anchorNode, e = n && (n.nodeType === 3 ? n.parentNode : n);
    return !!(e && e.closest && e.closest('li'));
}
function titleList(el, nd, kind) {
    el = titleBox(el, nd) || el;
    let p = nd; while (p.parentNode !== el) p = p.parentNode;
    const blk = (n) => n && /^(BR|UL|OL|DIV)$/.test(n.nodeName);
    let a = p; while (a.previousSibling && !blk(a.previousSibling)) a = a.previousSibling;
    const line = []; let n = a; while (n && !blk(n)) { line.push(n); n = n.nextSibling; }
    let before = n;
    if (n && n.nodeName === 'BR') { before = n.nextSibling; n.remove(); }
    let pv = a.previousSibling;
    if (pv && pv.nodeName === 'BR') { const b = pv; pv = pv.previousSibling; b.remove(); }
    const tag = kind === 'ol' ? 'OL' : 'UL', li = document.createElement('li');
    line.forEach(x => li.appendChild(x));
    if (!li.firstChild || (li.childNodes.length === 1 && li.firstChild.nodeType === 3 && !li.firstChild.data)) { li.textContent = ''; li.appendChild(document.createElement('br')); }
    if (pv && pv.nodeName === tag && pv.classList.contains('dash') === (kind === 'dash')) pv.appendChild(li);
    else { const l = document.createElement(tag.toLowerCase()); if (kind === 'dash') l.className = 'dash'; l.appendChild(li); el.insertBefore(l, before); }
    const r = document.createRange();
    if (li.lastChild && li.lastChild.nodeName === 'BR') r.setStart(li, 0); else r.setStart(li, li.childNodes.length);
    r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
function titleKey(e, el) {
    if (e.isComposing) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    const fire = () => el.dispatchEvent(new Event('input', { bubbles: true }));
    if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); e.stopPropagation(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[k]); fire(); return; }
    if (mod && e.shiftKey && !e.altKey && k === 's') { e.preventDefault(); e.stopPropagation(); document.execCommand('strikeThrough'); fire(); return; }
    if (e.key === 'Enter') {
        if (e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); fire(); return; }
        if (!titleInLi()) e.preventDefault();
        return;
    }
    if (e.key !== ' ' || mod || e.altKey) return;
    const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return;
    const nd = sel.anchorNode, off = sel.anchorOffset;
    if (!nd || nd.nodeType !== 3 || !titleBox(el, nd)) return;
    const before = nd.data.slice(0, off), dash = before === '-', bul = before === '*' || before === '•', ol = /^\d{1,3}[.)]$/.test(before);
    if (!dash && !bul && !ol) return;
    e.preventDefault();
    nd.data = nd.data.slice(off);
    titleList(el, nd, ol ? 'ol' : (dash ? 'dash' : 'ul'));
    fire();
}

function renderTasks() {
    const lists = { available: availableList, today: todayList, completed: completedList };
    Object.values(lists).forEach(l => l.innerHTML = '');
    archiveList.innerHTML = '';
    const idx = { available: 0, today: 0, completed: 0, arch: 0 };

    const byId = new Map(tasks.map(t => [t.id, t]));
    const vis = tasks.filter(t => { const tg = t.tags || []; if (tagFilter.size && !tg.some(id => tagFilter.has(id))) return false; if (tagExclude.size && tg.some(id => tagExclude.has(id))) return false; return true; });
    const visIds = new Set(vis.map(t => t.id));
    const parentOf = (t) => { const p = t.parentId != null ? byId.get(t.parentId) : null; return (p && p !== t && visIds.has(p.id) && !!p.archived === !!t.archived) ? p : null; };
    kidMap = new Map();
    vis.forEach(t => { const p = parentOf(t); if (p) { if (!kidMap.has(p.id)) kidMap.set(p.id, []); kidMap.get(p.id).push(t); } });
    const done = new Set();
    const emit = (task, depth, st) => {
        if (done.has(task.id)) return; done.add(task.id);
        const card = nodeCard(task, st === 'arch' ? 0 : depth);
        if (animateAll) {
            if (idx[st] < 24) { card.classList.add('enter'); card.style.setProperty('--d', `${idx[st] * 45}ms`); }
            idx[st]++;
        } else if (animateIds.has(task.id)) card.classList.add('enter');
        (st === 'arch' ? archiveList : lists[st]).appendChild(card);
        if (task.collapsed) { const hide = (t) => (kidMap.get(t.id) || []).forEach(k => { done.add(k.id); hide(k); }); hide(task); }
        else (kidMap.get(task.id) || []).forEach(k => emit(k, depth + 1, st));
    };
    const rootSt = (t) => t.archived ? 'arch' : (lists[t.status] ? t.status : 'available');
    vis.filter(t => !parentOf(t)).forEach(t => emit(t, 0, rootSt(t)));
    vis.forEach(t => emit(t, 0, rootSt(t)));

    for (const k in lists) $(k + 'Count').innerText = lists[k].children.length;
    $('archiveCount').innerText = archiveList.children.length;
    animateAll = false; animateIds.clear();
    paintTagFilter();

    if (undoStack.length > 30) undoStack.splice(0, undoStack.length - 30);
    if (redoStack.length > 30) redoStack.splice(0, redoStack.length - 30);

    scheduleAutoSave();
    if (typeof FC !== 'undefined' && FC.refreshTaskRefs) FC.refreshTaskRefs();
    if (typeof TW !== 'undefined' && TW.active) { twAdvPaint(TW.active); if (window.TR) TR.sync(); }
}

document.addEventListener('keydown', (e) => {
    if (!selIds.size) return;
    const a = document.activeElement, typing = a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    if (e.key === 'Escape' && !typing) { selIds.clear(); document.querySelectorAll('.task-item.selected').forEach(x => x.classList.remove('selected')); }
    else if (e.key === 'Delete' && !typing) {
        e.preventDefault();
        if (!confirm('Hapus ' + selIds.size + ' task terpilih?')) return;
        saveHistory();
        for (const id of Array.from(selIds)) {
            const w = TW.wins.get(id); if (!w) continue;
            if (TW.active === w) TW.active = null;
            w.el.remove(); TW.wins.delete(id);
        }
        if (!TW.active) { let nxt = null; TW.wins.forEach(x => { if (!nxt || (+x.el.style.zIndex || 0) > (+nxt.el.style.zIndex || 0)) nxt = x; }); if (nxt) { twActivate(nxt); openId = null; } else { openId = null; $('nodeOverlay').classList.remove('open'); } }
        tasks = tasks.filter(t => !selIds.has(t.id)); selIds.clear(); renderTasks();
    }
});

function addTaskFromInput() {
    const tr = titleFromEl(taskInput), v = tr.text;
    if (!v) return;
    saveHistory();
    const id = Date.now(); animateIds.add(id);
    tasks.push({ id, text: v, ...(tr.html ? { html: tr.html } : {}), status: 'available', completed: false, note: '', subtasks: [], archived: false, tags: Array.from(tagFilter) });
    taskInput.innerHTML = ''; tiGrow();
    renderTasks();
    const card = availableList.querySelector('.task-item[data-id="' + id + '"]');
    if (card) card.focus();
}
function tiGrow() {
    const h0 = taskInput.offsetHeight;
    taskInput.style.transition = 'none'; taskInput.style.height = 'auto';
    const h1 = Math.min(taskInput.scrollHeight + 2, Math.round(innerHeight * 0.5));
    taskInput.style.height = h0 + 'px'; void taskInput.offsetHeight; taskInput.style.transition = '';
    taskInput.style.height = h1 + 'px';
    taskInput.style.overflowY = taskInput.scrollHeight + 2 > h1 ? 'auto' : 'hidden';
}
taskInput.addEventListener('input', tiGrow);
taskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
        if (e.ctrlKey || e.metaKey) { e.preventDefault(); addTaskFromInput(); return; }
        if (!e.shiftKey && !titleInLi()) { e.preventDefault(); document.execCommand('insertLineBreak'); taskInput.dispatchEvent(new Event('input', { bubbles: true })); return; }
    }
    titleKey(e, taskInput);
});
taskInput.addEventListener('input', (e) => { titleAutoList(e, taskInput); if (taskInput.innerHTML === '<br>') taskInput.innerHTML = ''; tiGrow(); });
taskInput.addEventListener('paste', (e) => titlePaste(e, taskInput));
document.getElementById('taskAddBtn').addEventListener('click', () => { addTaskFromInput(); taskInput.focus(); });

function setArchive(v) {
    showArchive = v;
    $('taskBar').style.display = v ? 'none' : '';
    $('boards').style.display = v ? 'none' : '';
    $('archiveView').style.display = v ? 'block' : 'none';
    $('archiveLbl').innerText = v ? '← Kembali' : 'Arsip';
    const el = v ? $('archiveView') : $('boards');
    el.classList.remove('rise'); void el.offsetWidth; el.classList.add('rise');
}
window.toggleArchive = () => setArchive(!showArchive);

/**
 * ==========================================================
 * [TASK NODE MODAL / WINDOWS]
 * ==========================================================
 */
let openId = null, modalSnap = null, saveTimer = null, pending = null, lastSub = null, kbdOpen = false, ntOpen = false;
window.WinZ = {
    z: 200, MAX: 270,
    raise(el) {
        if (!el) return;
        document.querySelectorAll('.std-win.active').forEach(w => { if (w !== el) w.classList.remove('active'); });
        if (el.classList && el.classList.contains('std-win')) el.classList.add('active');
        if (+el.style.zIndex === this.z) return;
        if (this.z >= this.MAX) this.norm();
        el.style.zIndex = String(++this.z);
    },
    norm() {
        const l = [].slice.call(document.querySelectorAll('#notesWindow,#flowWindow,#fileWindow,.task-win,.dw,.std-win')).sort((a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0));
        this.z = 200; l.forEach(e => { e.style.zIndex = String(++this.z); });
    }
};
const TW = { wins: new Map(), active: null, z: 10, n: 0, tpl: null, conf: null };
const TW_IDS = ['nTitle', 'nTitleCopy', 'nTitleDoc', 'nTags', 'noteWrap', 'nNote', 'noteCopy', 'noteGrip', 'nwLinkedNotes', 'nwLinkOverlay', 'nwLinkList', 'nwLinkClose', 'nwLinkBtn', 'fcLinkedFlows', 'fcLinkOverlay', 'fcLinkList', 'fcLinkClose', 'fcLinkBtn', 'nProgTxt', 'nProgBar', 'nSubInput', 'nSubs', 'nArchive', 'nodeConfirm', 'cTitle', 'cText', 'cOk'];
const curTask = () => { const id = TW.active ? TW.active.taskId : openId; return tasks.find(t => t.id === id); };
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(autoSaveFile, 400); if (typeof FC !== 'undefined' && FC.refreshTaskRefs) FC.refreshTaskRefs(); };
const fmt = (cmd) => { document.execCommand(cmd); $('nNote').focus(); };
const twClamp = (v, a, b) => Math.max(a, Math.min(b, v));

const TW_SWAP = ['nwLinkedNotes', 'nwLinkOverlay', 'nwLinkList', 'nwLinkClose', 'fcLinkedFlows', 'fcLinkOverlay', 'fcLinkList', 'fcLinkClose'];
function twMark(root) { root.querySelectorAll('[id]').forEach(e => { if (TW_IDS.indexOf(e.id) >= 0) { e.dataset.nid = e.id; if (TW_SWAP.indexOf(e.id) >= 0) e.removeAttribute('id'); } else e.removeAttribute('id'); }); if (TW_IDS.indexOf(root.id) >= 0) root.dataset.nid = root.id; }
function twIds(w, on) { w.el.querySelectorAll('[data-nid]').forEach(e => { if (TW_SWAP.indexOf(e.dataset.nid) < 0) return; if (on) e.id = e.dataset.nid; else e.removeAttribute('id'); }); }
function twInit() {
    if (TW.tpl) return;
    TW.conf = $('nodeConfirm');
    if (TW.conf) TW.conf.remove();
    TW.tpl = $('nodeModal'); TW.tpl.remove();
    twMark(TW.tpl); twMark(TW.conf);
    TW.tpl.removeAttribute('id'); TW.tpl.classList.add('tw-body');
    document.addEventListener('pointerdown', (e) => { if (TW.active && !e.target.closest('.task-win')) openId = null; }, true);
}
const isChildTask = (t) => t.parentId != null && tasks.some(p => p.id === t.parentId && !!p.archived === !!t.archived);
function twAdvPaint(w) {
    const b = w.el.querySelector('.tw-adv'); if (!b) return;
    const t = tasks.find(x => x.id === w.taskId);
    const nx = (!t || t.archived) ? null : (isChildTask(t) ? (t.status === 'completed' ? null : 'completed') : ({ available: 'today', today: 'completed' })[t.status === 'completed' || t.status === 'today' ? t.status : 'available']);
    b.style.display = nx ? '' : 'none'; b.dataset.next = nx || '';
    b.title = nx === 'today' ? 'Pindah ke On Progress' : 'Tandai selesai (Completed)'; b.setAttribute('aria-label', b.title);
}
function twGrow(el) { if (!el || el.isContentEditable) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
function twRaise(w) { WinZ.raise(w.el); }
function twActivate(w) {
    if (!w) return;
    if (TW.active !== w) {
        const a = TW.active;
        if (a) {
            if (ntOpen) closeNodeTagMenu();
            a.st = { snap: modalSnap, kbd: kbdOpen, pend: pending, sub: lastSub };
            twIds(a, false); a.el.classList.remove('active');
        }
        TW.active = w; twIds(w, true); w.el.classList.add('active');
        const s = w.st; modalSnap = s.snap; kbdOpen = s.kbd; pending = s.pend; lastSub = s.sub; ntOpen = false;
    }
    openId = w.taskId;
    twRaise(w);
}
function twCreate(taskId) {
    const root = document.createElement('div'); root.className = 'task-win'; root.setAttribute('role', 'dialog');
    const bar = document.createElement('div'); bar.className = 'tw-bar'; bar.innerHTML = '<span class="tw-dots"></span>';
    const body = TW.tpl.cloneNode(true), cf = TW.conf.cloneNode(true);
    root.append(bar, body, cf);
    ['b'].forEach(k => { const h = document.createElement('div'); h.className = 'tw-rz ' + k; h.dataset.k = k; h.title = 'Drag untuk ubah tinggi'; root.appendChild(h); });
    const W = Math.min(480, innerWidth - 24), H = Math.min(640, innerHeight - 80), off = (TW.n++ % 8) * 28;
    root.style.width = W + 'px'; root.style.height = H + 'px';
    root.style.left = twClamp(40 + off, 6, Math.max(6, innerWidth - W - 6)) + 'px'; root.style.top = twClamp(56 + off, 6, Math.max(6, innerHeight - H - 6)) + 'px';
    const w = { taskId, el: root, z: 0, st: { snap: null, kbd: false, pend: null, sub: null } };
    $('nodeOverlay').appendChild(root);
    twWire(w, bar, body);
    return w;
}
function twWire(w, bar, body) {
    const root = w.el, q = (k) => root.querySelector('[data-nid="' + k + '"]');
    root.addEventListener('pointerdown', () => twActivate(w), true);
    root.addEventListener('focusin', () => { if (TW.active !== w || openId === null) twActivate(w); });
    const drag = (e, h) => {
        if (e.button !== 0) return;
        const r = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
        h.setPointerCapture(e.pointerId); root.classList.add('moving');
        const mv = (ev) => { root.style.left = twClamp(r.left + ev.clientX - sx, 80 - r.width, innerWidth - 80) + 'px'; root.style.top = twClamp(r.top + ev.clientY - sy, 0, innerHeight - 40) + 'px'; };
        const up = () => { root.classList.remove('moving'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
        h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    };
    bar.addEventListener('pointerdown', (e) => drag(e, bar));
    const head = body.querySelector('.m-head');
    if (head) {
        const ab = document.createElement('button'); ab.type = 'button'; ab.className = 'x-btn tw-adv';
        ab.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
        ab.addEventListener('click', (e) => {
            e.stopPropagation(); const nx = ab.dataset.next, t = tasks.find(x => x.id === w.taskId); if (!nx || !t) return;
            const r = ab.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            if (isChildTask(t)) setChildStatus(t.id, nx, cx, cy); else moveTask(t.id, nx, null, cx, cy, null, true);
            twAdvPaint(w);
        });
        const xb = head.querySelector('.x-btn'); head.insertBefore(ab, xb);
    }
    if (head) head.addEventListener('pointerdown', (e) => { if (e.target === head) drag(e, head); });
    root.querySelectorAll('.tw-rz').forEach(h => h.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return; e.preventDefault();
        e.stopPropagation();
        const r = root.getBoundingClientRect(), sy = e.clientY, k = h.dataset.k;
        try { h.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
        root.classList.add('moving');
        const mv = (ev) => {
            if (k !== 'r') root.style.height = twClamp(r.height + ev.clientY - sy, 280, Math.max(280, innerHeight - r.top)) + 'px';
            twGrow(q('nTitle'));
        };
        const up = () => { root.classList.remove('moving'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    }));
    {
        const tt = q('nTitle'), tc = q('nTitleCopy');
        tt.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) {
                if (e.ctrlKey || e.metaKey) { e.preventDefault(); tt.dispatchEvent(new Event('input', { bubbles: true })); tt.blur(); return; }
                if (!e.shiftKey && !titleInLi()) { e.preventDefault(); document.execCommand('insertLineBreak'); tt.dispatchEvent(new Event('input', { bubbles: true })); return; }
            }
            titleKey(e, tt);
        });
        tt.addEventListener('paste', (e) => titlePaste(e, tt));
        tt.addEventListener('input', (e) => {
            titleAutoList(e, tt);
            if (tt.innerHTML === '<br>') tt.innerHTML = '';
            const t = tasks.find(x => x.id === w.taskId); if (!t) return;
            const r = titleFromEl(tt); t.text = r.text; if (r.html) t.html = r.html; else delete t.html;
            scheduleSave();
        });
        tc.innerHTML = ICO.svg('copy');
        tt.addEventListener('click', (e) => {
            if (e.target.tagName !== 'IMG') return;
            const was = e.target.classList.contains('sel');
            tt.querySelectorAll('img.sel').forEach(x => x.classList.remove('sel'));
            if (!was) e.target.classList.add('sel');
        });
        const td = q('nTitleDoc');
        td.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
        td.addEventListener('click', async () => {
            const r = await titleCopy(tt, {});
            if (r.ok) { td.classList.add('done'); clearTimeout(td._t); td._t = setTimeout(() => td.classList.remove('done'), 1400); }
            updateStatus(I18N.t(r.ok ? 'Teks + gambar disalin untuk dokumen.' : 'Gagal menyalin judul.'));
        });
        tt.addEventListener('copy', (e) => { e.preventDefault(); titleCopy(tt, { selectionOnly: true }); });
        tt.addEventListener('input', () => { tc._step = 0; });
        tc.addEventListener('click', async (e) => {
            const imgs = Array.from(tt.querySelectorAll('img')), chosen = tt.querySelector('img.sel');
            let step = tc._step || 0;
            const image = chosen || (step > 0 ? imgs[step - 1] : null);
            const docMode = e.shiftKey && !image;
            const r = await titleCopy(tt, { image, noImg: !docMode });
            if (r.ok) { tc.classList.add('done'); tc.innerHTML = ICO.svg('check'); clearTimeout(tc._t); tc._t = setTimeout(() => { tc.classList.remove('done'); tc.innerHTML = ICO.svg('copy'); }, 1400); }
            if (!chosen && !docMode) tc._step = step >= imgs.length ? 0 : step + 1;
            const nxt = !chosen && tc._step > 0 ? ' Klik lagi untuk salin gambar ' + tc._step + '/' + imgs.length + '.' : '';
            updateStatus(I18N.t(!r.ok ? 'Gagal menyalin judul.' : r.img ? ('Gambar ' + (imgs.indexOf(image) + 1) + '/' + imgs.length + ' disalin.' + nxt) : (docMode ? 'Teks + gambar tertanam disalin (untuk dokumen).' : 'Teks disalin (tanpa gambar, aman untuk prompt AI).' + nxt)));
        });
    }
    q('nSubInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.value.trim()) {
            const s = { id: Date.now() + Math.random(), text: e.target.value.trim(), done: false };
            curTask().subtasks.push(s); lastSub = s.id;
            e.target.value = ''; renderSubs(); scheduleSave();
        }
    });
    const cp = q('noteCopy'), nn = q('nNote');
    cp.innerHTML = ICO.svg('copy');
    cp.addEventListener('click', async () => {
        const txt = nn.innerText.replace(/\u00a0/g, ' ').replace(/\s+$/, '');
        if (!txt) { updateStatus(I18N.t('Catatan masih kosong.')); return; }
        let ok = false;
        try { await navigator.clipboard.writeText(txt); ok = true; }
        catch (_) { try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (__) { ok = false; } }
        if (ok) { cp.classList.add('done'); cp.innerHTML = ICO.svg('check'); clearTimeout(cp._t); cp._t = setTimeout(() => { cp.classList.remove('done'); cp.innerHTML = ICO.svg('copy'); }, 1400); }
        updateStatus(I18N.t(ok ? 'Catatan disalin ke clipboard.' : 'Gagal menyalin catatan.'));
    });
    nn.addEventListener('input', () => { const t = tasks.find(x => x.id === w.taskId); if (t) { t.note = nn.innerHTML; scheduleSave(); } });
    nn.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    nn.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
        if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); e.stopPropagation(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[k]); nn.dispatchEvent(new Event('input')); return; }
        if (mod && e.shiftKey && !e.altKey && k === 's') { e.preventDefault(); e.stopPropagation(); document.execCommand('strikeThrough'); nn.dispatchEvent(new Event('input')); return; }
        if (e.key !== ' ' || mod || e.altKey) return;
        const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return;
        const nd = sel.anchorNode, off = sel.anchorOffset;
        if (!nd || nd.nodeType !== 3 || !nn.contains(nd) || (nd.parentNode.closest && nd.parentNode.closest('li'))) return;
        const before = nd.data.slice(0, off), ul = /^[*\-•]$/.test(before), ol = /^\d{1,3}[.)]$/.test(before);
        if (!ul && !ol) return;
        let p = nd; while (p.parentNode && p.parentNode !== nn && !/^(DIV|P)$/.test(p.parentNode.nodeName)) p = p.parentNode;
        const ps = p.previousSibling; if (ps && !(ps.nodeName === 'BR' || /^(DIV|P|UL|OL)$/.test(ps.nodeName))) return;
        e.preventDefault();
        nd.data = nd.data.slice(off);
        const r = document.createRange(); r.setStart(nd, 0); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
        document.execCommand(ul ? 'insertUnorderedList' : 'insertOrderedList');
        nn.dispatchEvent(new Event('input'));
    });
    const grip = q('noteGrip'); let st = null;
    grip.addEventListener('pointerdown', (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('active'); st = { y: e.clientY, h: nn.offsetHeight }; });
    grip.addEventListener('pointermove', (e) => { if (st) nn.style.height = Math.min(640, Math.max(90, st.h + e.clientY - st.y)) + 'px'; });
    const end = () => { st = null; grip.classList.remove('active'); };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}

function openNode(id, viaKbd) {
    const t = tasks.find(x => x.id === id);
    if (!t) return;
    const ex = TW.wins.get(id);
    if (ex) { twActivate(ex); if (viaKbd === true) setTimeout(() => { const n = $('nNote'); if (n && TW.active === ex) n.focus(); }, 40); return; }
    twInit();
    const w = twCreate(id); TW.wins.set(id, w);
    twActivate(w); twAdvPaint(w);
    modalSnap = JSON.stringify(tasks); kbdOpen = viaKbd === true; ntOpen = false; pending = null; lastSub = null;
    setTitleEl($('nTitle'), t);
    $('nNote').innerHTML = t.note;
    $('nArchive').innerHTML = t.archived ? ICO.lbl('restore', 'Pulihkan') : 'Arsipkan';
    renderSubs();
    renderNodeTags();
    if (typeof NW !== 'undefined' && NW.renderLinkedChips) NW.renderLinkedChips(t);
    if (typeof FC !== 'undefined' && FC.renderLinkedChips) FC.renderLinkedChips(t);
    if (window.TR) TR.sync();
    requestAnimationFrame(() => requestAnimationFrame(() => { const bd = w.el.querySelector('.tw-body'), bar = w.el.querySelector('.tw-bar'); if (!bd) return; const need = bd.scrollHeight + (bar ? bar.offsetHeight : 0) + 6, top = parseFloat(w.el.style.top) || 0; w.el.style.height = Math.max(280, Math.min(need, innerHeight - 24)) + 'px'; w.el.style.top = twClamp(top, 6, Math.max(6, innerHeight - parseFloat(w.el.style.height) - 6)) + 'px'; }));
    $('nodeOverlay').classList.add('open');
    if (kbdOpen) setTimeout(() => {
        const n = $('nNote'); if (TW.active !== w) return;
        n.focus();
        try { const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch (_) { /* abaikan */ }
    }, 60);
}

function closeNode() {
    const w = TW.active; if (!w) return;
    openId = w.taskId;
    const t = curTask();
    if (t && !t.text.trim()) { t.text = 'Tanpa judul'; delete t.html; }
    if (JSON.stringify(tasks) !== modalSnap) { undoStack.push(modalSnap); redoStack = []; }
    const reId = kbdOpen ? w.taskId : null; kbdOpen = false; ntOpen = false; pending = null;
    clearTimeout(saveTimer);
    w.el.remove(); TW.wins.delete(w.taskId); TW.active = null; openId = null;
    let nxt = null; TW.wins.forEach(x => { if (!nxt || (+x.el.style.zIndex || 0) > (+nxt.el.style.zIndex || 0)) nxt = x; });
    if (nxt) { twActivate(nxt); openId = null; } else $('nodeOverlay').classList.remove('open');
    renderTasks();
    if (reId !== null) { const c = document.querySelector('.task-item[data-id="' + reId + '"]'); if (c) c.focus(); }
}

function updateProg() {
    const s = curTask().subtasks, d = s.filter(x => x.done).length;
    $('nProgBar').style.width = (s.length ? d / s.length * 100 : 0) + '%';
    $('nProgTxt').innerText = s.length ? `${d}/${s.length}` : '';
}

function renderSubs() {
    const t = curTask(), box = $('nSubs');
    box.innerHTML = '';
    t.subtasks.forEach(s => {
        const row = document.createElement('div');
        row.className = 'sub' + (s.id === lastSub ? ' enter' : '');
        row.innerHTML = `<input type="checkbox" ${s.done ? 'checked' : ''}><input class="sub-text" type="text"><button class="sub-del" title="Hapus subtask">✕</button>`;
        const [chk, txt, del] = row.children;
        txt.value = s.text; txt.classList.toggle('done', !!s.done);
        chk.onchange = () => { s.done = chk.checked; txt.classList.toggle('done', s.done); updateProg(); scheduleSave(); };
        txt.oninput = () => { s.text = txt.value; scheduleSave(); };
        del.onclick = () => { t.subtasks = t.subtasks.filter(x => x !== s); renderSubs(); scheduleSave(); };
        box.appendChild(row);
    });
    lastSub = null;
    updateProg();
}

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || openId === null) return;
    if ($('nodeConfirm').classList.contains('open')) cancelConfirm(); else closeNode();
});

function askConfirm(kind) {
    pending = kind;
    const del = kind === 'delete';
    $('cTitle').innerText = del ? 'Hapus task ini?' : 'Arsipkan task ini?';
    $('cText').innerText = del ? 'Task akan dihapus permanen dan tidak bisa dikembalikan.' : 'Task dipindah ke menu Arsip dan bisa dipulihkan kapan saja.';
    $('cOk').innerText = del ? 'Ya, hapus' : 'Ya, arsipkan';
    $('cOk').className = 'btn-full ' + (del ? 'btn-danger' : 'btn-primary');
    $('nodeConfirm').classList.add('open');
}
function cancelConfirm() { pending = null; $('nodeConfirm').classList.remove('open'); }
function doConfirm() {
    if (pending === 'delete') {
        const dead = tasks.find(t => t.id === openId), up = dead && dead.parentId != null ? dead.parentId : null;
        tasks.forEach(t => { if (t.parentId === openId) t.parentId = up; });
        tasks = tasks.filter(t => t.id !== openId);
    } else if (pending === 'archive') { const sub = new Set(subtreeIds(openId)); tasks.forEach(t => { if (sub.has(t.id)) t.archived = true; }); }
    pending = null; closeNode();
}
function onArchive() {
    if (curTask().archived) { const sub = new Set(subtreeIds(curTask().id)); tasks.forEach(t => { if (sub.has(t.id)) t.archived = false; }); closeNode(); }
    else askConfirm('archive');
}

function party(x, y) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || (window.PERF && !window.PERF.fun) || document.documentElement.dataset.style === 'focus' || (window.ACT && !window.ACT.party)) return;
    const cv = document.createElement('canvas');
    cv.className = 'party'; cv.width = innerWidth; cv.height = innerHeight;
    document.body.appendChild(cv);
    const c = cv.getContext('2d'), cols = ['--accent', '--accent-hover', '--accent-dark', '--accent-light'].map(v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#d3202e').concat(['#ffd166', '#ffffff']);
    const ps = Array.from({ length: (window.ACT && window.ACT.partyN) || 90 }, () => {
        const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
        return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4,
                 r: Math.random() * 6, vr: (Math.random() - .5) * .4, col: cols[Math.random() * cols.length | 0], life: 1 };
    });
    (function tick() {
        c.clearRect(0, 0, cv.width, cv.height);
        let alive = false;
        ps.forEach(p => {
            p.vy += .28; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= .012;
            if (p.life <= 0 || p.y > cv.height + 20) return;
            alive = true;
            c.save(); c.globalAlpha = p.life; c.translate(p.x, p.y); c.rotate(p.r);
            c.fillStyle = p.col; c.shadowColor = p.col; c.shadowBlur = 8; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); c.restore();
        });
        alive ? requestAnimationFrame(tick) : cv.remove();
    })();
}

let shakeAnims = [];
function shake() {
    const A = window.ACT;
    if (!A || !A.shake || matchMedia('(prefers-reduced-motion: reduce)').matches || (window.PERF && !window.PERF.fun) || document.documentElement.dataset.style === 'focus') return;
    const els = ['sidebar', 'main'].map(id => document.getElementById(id)).filter(Boolean);
    if (!els.length || !els[0].animate) return;
    shakeAnims.forEach(a => { try { a.cancel(); } catch (_) { /* abaikan */ } }); shakeAnims = [];
    const amp = A.shakePow * 1.5, n = Math.max(8, Math.round(A.shakeMs / 40)), fr = [], r = () => Math.random() * 2 - 1;
    for (let i = 0; i <= n; i++) {
        const d = i === n ? 0 : Math.pow(1 - i / n, 1.5);
        fr.push({ transform: `translate(${(r() * amp * d).toFixed(2)}px, ${(r() * amp * d).toFixed(2)}px) rotate(${(r() * amp * .03 * d).toFixed(3)}deg)` });
    }
    shakeAnims = els.map(el => el.animate(fr, { duration: A.shakeMs, easing: 'linear' }));
}
function completeFx(x, y) { party(x, y); shake(); }

window.addEventListener('keydown', async (e) => {
    const isCtrl = e.ctrlKey || e.metaKey;
    if (nameResolve) { if (isCtrl && e.key.toLowerCase() === 's') e.preventDefault(); return; }
    if (openId !== null && isCtrl && ['z', 'y'].includes(e.key.toLowerCase())) return;

    if (isCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        forceSave();
    }
    if (isCtrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (undoStack.length > 0) {
            redoStack.push(JSON.stringify(tasks));
            tasks = JSON.parse(undoStack.pop());
            renderTasks();
        }
    }
    if (isCtrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (redoStack.length > 0) {
            undoStack.push(JSON.stringify(tasks));
            tasks = JSON.parse(redoStack.pop());
            renderTasks();
        }
    }
});

/**
 * ==========================================================
 * [DRAG & DROP: TASK NODES]
 * ==========================================================
 */
const dropLine = document.createElement('div');
dropLine.className = 'drop-line';
let draggedId = null;

function clearDropUI() {
    dropLine.remove();
    document.querySelectorAll('.board.drop-target').forEach(b => b.classList.remove('drop-target'));
    document.querySelectorAll('.task-item.nest-target').forEach(c => c.classList.remove('nest-target'));
}
function nestTarget(e) {
    if (draggedId === null) return null;
    const el = e.target.closest && e.target.closest('.task-item');
    if (!el || el.classList.contains('dragging') || el.closest('#archiveList')) return null;
    if (subtreeIds(draggedId).indexOf(Number(el.dataset.id)) >= 0) return null;
    if (el.classList.contains('is-child') || subtreeIds(draggedId).length > 1) return null;
    const r = el.getBoundingClientRect(), p = (e.clientY - r.top) / (r.height || 1);
    return (p > 0.28 && p < 0.72) ? el : null;
}

document.addEventListener('dragstart', (e) => {
    const el = e.target.closest && e.target.closest('.task-item');
    if (!el) return;
    draggedId = Number(el.dataset.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(draggedId));
    const sub = new Set(subtreeIds(draggedId));
    setTimeout(() => { el.classList.remove('enter'); document.querySelectorAll('.task-item').forEach(c => { if (sub.has(Number(c.dataset.id))) c.classList.add('dragging'); }); }, 0);
});
document.addEventListener('dragend', () => {
    draggedId = null;
    document.querySelectorAll('.task-item.dragging').forEach(el => el.classList.remove('dragging'));
    clearDropUI();
});

[[availableList, 'available'], [todayList, 'today'], [completedList, 'completed']].forEach(([list, status]) => {
    const board = list.closest('.board');
    const refFor = (y) => [...list.querySelectorAll('.task-item:not(.dragging)')]
        .find(el => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;

    board.addEventListener('dragover', (e) => {
        if (draggedId === null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        board.classList.add('drop-target');
        { const r = list.getBoundingClientRect(); if (e.clientY < r.top + 40) list.scrollTop -= 14; else if (e.clientY > r.bottom - 40) list.scrollTop += 14; }
        const nt = nestTarget(e);
        document.querySelectorAll('.task-item.nest-target').forEach(c => { if (c !== nt) c.classList.remove('nest-target'); });
        if (nt) { nt.classList.add('nest-target'); dropLine.remove(); return; }
        const ref = refFor(e.clientY);
        if (dropLine.parentNode !== list || dropLine.nextElementSibling !== ref) list.insertBefore(dropLine, ref);
    });
    board.addEventListener('dragleave', (e) => {
        if (!board.contains(e.relatedTarget)) {
            board.classList.remove('drop-target');
            document.querySelectorAll('.task-item.nest-target').forEach(c => c.classList.remove('nest-target'));
            if (dropLine.parentNode === list) dropLine.remove();
        }
    });
    board.addEventListener('drop', (e) => {
        if (draggedId === null) return;
        e.preventDefault();
        const ref = refFor(e.clientY);
        const id = draggedId, nt = nestTarget(e);
        draggedId = null; clearDropUI();
        moveTask(id, status, ref ? Number(ref.dataset.id) : null, e.clientX, e.clientY, nt ? Number(nt.dataset.id) : null);
    });
});

function setChildStatus(id, st, x, y) {
    const t = tasks.find(k => k.id === id); if (!t) return;
    undoStack.push(JSON.stringify(tasks)); redoStack = [];
    t.status = st; t.completed = st === 'completed'; animateIds.add(id);
    renderTasks();
    if (st === 'completed') completeFx(x, y);
}

const TODAY_LIMIT = 5;
function moveTask(id, status, refId, x, y, nestId, toTop) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    const before = JSON.stringify(tasks);
    const subSet = new Set(subtreeIds(id));
    const hasKids = subSet.size > 1;
    let parent = (nestId != null && !subSet.has(nestId)) ? (tasks.find(t => t.id === nestId) || null) : null;
    if (parent && (parent.parentId != null || hasKids)) parent = null;
    const rest = tasks.filter(t => !subSet.has(t.id));
    let newParent = null, st = status, idx;
    if (parent) {
        newParent = parent.id;
        st = task.status === 'completed' ? 'completed' : parent.status;
        const fam = new Set(subtreeIds(parent.id)); let last = rest.findIndex(t => t.id === parent.id);
        rest.forEach((t, i) => { if (fam.has(t.id)) last = i; });
        idx = last + 1;
    } else {
        const ref = refId === null ? null : (rest.find(t => t.id === refId) || null);
        idx = ref ? rest.indexOf(ref) : rest.length;
        if (toTop && !ref) { const first = rest.find(t => t.status === status && t.parentId == null && !!t.archived === !!task.archived); if (first) idx = rest.indexOf(first); }
        newParent = ref && ref.parentId != null ? ref.parentId : null;
        if (hasKids && newParent !== null) {
            const fp = rest.find(t => t.id === newParent); idx = fp ? rest.indexOf(fp) : rest.length; newParent = null;
        }
        if (newParent !== null) st = task.status;
    }
    const follow = hasKids && st !== task.status;
    const moved = tasks.filter(t => subSet.has(t.id)).map(t => t.id === id ? { ...t, status: st, completed: st === 'completed', parentId: newParent } : (follow ? { ...t, status: st, completed: st === 'completed' } : t));
    if (st === 'today' && (task.status !== 'today' || follow)) {
        const cnt = rest.filter(t => t.status === 'today' && !t.archived && t.parentId == null).length + moved.filter(t => t.status === 'today' && !t.archived && t.parentId == null).length;
        if (cnt > TODAY_LIMIT) { updateStatus(I18N.t('On Progress maksimal {0} node task.', TODAY_LIMIT)); return; }
    }
    const next = [...rest];
    next.splice(idx, 0, ...moved);
    if (JSON.stringify(next) === before) return;
    undoStack.push(before); redoStack = [];
    tasks = next;
    animateIds.add(id);
    renderTasks();
    if (st === 'completed' && task.status !== 'completed' && newParent === null) {
        completeFx(x, y);
        const b = completedList.closest('.board');
        b.classList.add('celebrate'); setTimeout(() => b.classList.remove('celebrate'), 900);
    }
}

window.addEventListener('DOMContentLoaded', initApp);

/**
 * ==========================================================
 * [DIALOG NAMA]
 * ==========================================================
 */
let nameResolve = null;
let nameStrict = null;
function askName({ title, text = '', value = '', ok = 'OK', strict = null }) {
    return new Promise((resolve) => {
        nameResolve = resolve; nameStrict = strict;
        $('nmInput').maxLength = strict ? Math.max(strict.length + 8, 20) : 60; $('nmOk').disabled = !!strict;
        $('nmTitle').innerText = title; $('nmText').innerText = text;
        $('nmOk').innerText = ok; $('nmInput').value = value;
        $('nameOverlay').classList.add('open');
        setTimeout(() => { $('nmInput').focus(); $('nmInput').select(); }, 60);
    });
}
function closeName(val) {
    if (!nameResolve) return;
    const r = nameResolve; nameResolve = null; nameStrict = null; $('nmInput').maxLength = 60; $('nmOk').disabled = false;
    $('nameOverlay').classList.remove('open');
    r(val);
}
$('nmOk').addEventListener('click', () => {
    const v = $('nmInput').value.trim();
    if (nameStrict !== null && v !== nameStrict) { const c = $('nmCard'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); return; }
    if (!v) { const c = $('nmCard'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); $('nmInput').focus(); return; }
    closeName(v);
});
$('nmCancel').addEventListener('click', () => closeName(null));
$('nmInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('nmOk').click(); } });
$('nameOverlay').addEventListener('mousedown', (e) => { if (e.target === $('nameOverlay') && nameStrict === null) closeName(null); });
{
    const ni = $('nmInput'), blk = (e) => { if (nameStrict !== null) e.preventDefault(); };
    ['paste', 'drop', 'cut', 'copy', 'contextmenu', 'dragover', 'dragenter'].forEach(ev => ni.addEventListener(ev, blk));
    ni.addEventListener('beforeinput', (e) => { if (nameStrict !== null && /^(insertFromPaste|insertFromDrop|insertFromYank|insertReplacementText|historyUndo|historyRedo)/.test(e.inputType)) e.preventDefault(); });
    ni.addEventListener('keydown', (e) => { if (nameStrict !== null && (((e.ctrlKey || e.metaKey) && /^[vxcy]$/i.test(e.key)) || (e.shiftKey && e.key === 'Insert'))) e.preventDefault(); });
    ni.addEventListener('input', () => { if (nameStrict !== null) $('nmOk').disabled = ni.value.trim() !== nameStrict; });
}
$('clearDoneBtn').addEventListener('click', async () => {
    const pr = projects.find(x => x.id === activeProjectId); if (!pr) return;
    const nm = pr.name, n0 = tasks.filter(t => t.status === 'completed' && !t.archived).length;
    if (!n0) { updateStatus(I18N.t('Tidak ada task Completed.')); return; }
    const v = await askName({ title: I18N.t('Hapus semua task Completed'), text: I18N.t('Ini menghapus {0} task di Completed. Ketik nama project “{1}” untuk konfirmasi (copy-paste dinonaktifkan).', n0, nm), ok: I18N.t('Hapus'), strict: nm });
    if (v !== nm) return;
    const ids = new Set(tasks.filter(t => t.status === 'completed' && !t.archived).map(t => t.id));
    if (!ids.size) return;
    undoStack.push(JSON.stringify(tasks)); redoStack = [];
    for (const id of ids) { const w = TW.wins.get(id); if (!w) continue; if (TW.active === w) TW.active = null; w.el.remove(); TW.wins.delete(id); }
    if (!TW.active) { let nxt = null; TW.wins.forEach(x => { if (!nxt || (+x.el.style.zIndex || 0) > (+nxt.el.style.zIndex || 0)) nxt = x; }); if (nxt) { twActivate(nxt); } else { openId = null; $('nodeOverlay').classList.remove('open'); } }
    tasks = tasks.filter(t => !ids.has(t.id)).map(t => ids.has(t.parentId) ? { ...t, parentId: null } : t);
    ids.forEach(id => selIds.delete(id));
    renderTasks();
    updateStatus(I18N.t('{0} task Completed dihapus.', ids.size));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nameResolve) closeName(null); });
document.addEventListener('click', closeWsMenus);

/**
 * ==========================================================
 * [RANGE TIMELINE]
 * ==========================================================
 */
const i18nArr = (arr) => new Proxy(arr, { get: (o, k) => (typeof k === 'string' && /^\d+$/.test(k) && window.I18N) ? window.I18N.t(o[k]) : o[k] });
const MONTHS = i18nArr(['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']);
const MON_S = i18nArr(['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']);
const pad2 = (n) => String(n).padStart(2, '0');
const toStr = (y, m0, d) => `${y}-${pad2(m0 + 1)}-${pad2(d)}`;
const dayNum = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const strFromNum = (n) => { const t = new Date(n * 864e5); return toStr(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };
const todayStr = () => { const t = new Date(); return toStr(t.getFullYear(), t.getMonth(), t.getDate()); };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const okTime = (t) => t == null || t === '' || TIME_RE.test(t);
function rangeMs(r) {
    const at = (d, t, end) => {
        const [y, m, dd] = d.split('-').map(Number);
        if (t) { const [hh, mm] = t.split(':').map(Number); return new Date(y, m - 1, dd, hh, mm, 0, 0).getTime(); }
        return end ? new Date(y, m - 1, dd, 23, 59, 59, 999).getTime() : new Date(y, m - 1, dd, 0, 0, 0, 0).getTime();
    };
    return { s: at(r.start, r.startTime, false), e: at(r.end, r.endTime, true) };
}
const hasTime = (r) => !!(r && (r.startTime || r.endTime));
const validRange = (r) => !!r && DATE_RE.test(r.start) && DATE_RE.test(r.end) && dayNum(r.start) <= dayNum(r.end)
    && okTime(r.startTime) && okTime(r.endTime) && (() => { const m = rangeMs(r); return m.s <= m.e; })();
function fmtDur(ms) {
    const mins = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(mins / 1440), h = Math.floor(mins % 1440 / 60), m = mins % 60;
    if (d) return `${d} hari` + (h ? ` ${h} jam` : '');
    if (h) return `${h} jam` + (m ? ` ${m} mnt` : '');
    return `${m} mnt`;
}
const curRange = () => (activeProjectId && validRange(projectMeta.range)) ? projectMeta.range : null;

function fmtShort(s) {
    const [y, m, d] = s.split('-').map(Number);
    return `${d} ${MON_S[m - 1]}` + (y !== new Date().getFullYear() ? ` ’${String(y).slice(2)}` : '');
}
const fmtLong = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MON_S[m - 1]} ${y}`; };
const withTime = (txt, t) => t ? `${txt} ${t}` : txt;

function rangeInfo(r) {
    if (hasTime(r)) {
        const { s, e } = rangeMs(r), now = Date.now(), total = e - s;
        if (now < s) return { state: 'before', pct: 0, total, text: `Mulai ${fmtDur(s - now)} lagi · durasi ${fmtDur(total)}` };
        if (now > e) return { state: 'over', pct: 100, total, text: `Lewat ${fmtDur(now - e)} dari target · durasi ${fmtDur(total)}` };
        return { state: 'run', pct: (now - s) / (total || 1) * 100, total, text: `Sisa ${fmtDur(e - now)} · durasi ${fmtDur(total)}` };
    }
    const s = dayNum(r.start), e = dayNum(r.end), t = dayNum(todayStr()), total = e - s + 1;
    if (t < s) return { state: 'before', pct: 0, total, text: `Mulai ${s - t} hari lagi · ${total} hari` };
    if (t > e) return { state: 'over', pct: 100, total, text: `Lewat ${t - e} hari dari target · ${total} hari` };
    const left = e - t;
    return { state: 'run', pct: (t - s + 0.5) / total * 100, total, text: `Hari ke-${t - s + 1} dari ${total} · ${left ? `sisa ${left} hari` : 'hari terakhir'}` };
}

function renderRange() {
    renderRangeBase();
    try { paintNotchRange(); } catch (_) { /* notch belum siap */ }
}
function renderRangeBase() {
    const btn = $('rangeBtn'), r = curRange();
    btn.classList.remove('st-before', 'st-run', 'st-over');
    btn.classList.toggle('empty', !r);
    if (!r) {
        $('rgL').innerText = 'Mulai'; $('rgR').innerText = 'Selesai';
        $('rgFill').style.width = '0%'; $('rgNow').style.left = '0%';
        btn.title = 'Atur rentang waktu project';
        return;
    }
    const info = rangeInfo(r);
    btn.classList.add('st-' + info.state);
    $('rgL').innerText = withTime(fmtShort(r.start), r.startTime); $('rgR').innerText = withTime(fmtShort(r.end), r.endTime);
    $('rgFill').style.width = info.pct + '%'; $('rgNow').style.left = info.pct + '%';
    btn.title = `${withTime(fmtLong(r.start), r.startTime)} – ${withTime(fmtLong(r.end), r.endTime)} · ${window.I18N.t(info.text)}`;
}

function setRange(a, b) {
    if (!activeProjectId) return;
    const old = projectMeta.range || {};
    const nr = { start: a, end: b };
    if (old.startTime) nr.startTime = old.startTime;
    if (old.endTime) nr.endTime = old.endTime;
    if (!validRange(nr)) { delete nr.startTime; delete nr.endTime; }
    projectMeta.range = nr;
    renderRange(); autoSaveFile();
}
function setRangeTime(which, val) {
    const r = curRange(); if (!r) return;
    const nr = { ...r };
    if (val) nr[which] = val; else delete nr[which];
    if (!validRange(nr)) { updateStatus('Jam selesai tidak boleh lebih awal dari jam mulai.'); paintCal(); return; }
    projectMeta.range = nr; renderRange(); autoSaveFile(); paintCal();
}
function clearRange() {
    if (!activeProjectId) return;
    delete projectMeta.range; pendStart = null; hoverD = null;
    renderRange(); autoSaveFile(); paintCal();
}

let calY = 0, calM = 0, pendStart = null, hoverD = null;
let calWin = null;
const popOpen = () => !!calWin && calWin.style.display !== 'none';

/* [KALENDER WINDOW] kalender deadline sebagai window mengambang (gaya window Tag), tidak boleh berada di bawah notch */
function buildCalWin() {
    const root = document.createElement('div'); root.className = 'task-win cal-win'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Deadline');
    const bar = document.createElement('div'); bar.className = 'tw-bar'; bar.innerHTML = '<span class="tw-dots"></span>';
    const body = document.createElement('div'); body.className = 'tw-body modal';
    const head = document.createElement('div'); head.className = 'm-head';
    head.innerHTML = '<div class="tag-win-title">Deadline</div><button class="x-btn" type="button" title="Tutup" aria-label="Tutup">✕</button>';
    const pop = $('rangePop'); pop.classList.add('open');
    body.append(head, pop);
    root.append(bar, body);
    const W = Math.min(344, innerWidth - 24), H = Math.min(640, innerHeight - 80);
    root.style.width = W + 'px'; root.style.height = H + 'px';
    root.style.left = Math.max(6, Math.round((innerWidth - W) / 2) - 60) + 'px'; root.style.top = '90px';
    document.body.appendChild(root);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const drag = (e, h) => {
        if (e.button !== 0) return;
        const r = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
        h.setPointerCapture(e.pointerId); root.classList.add('moving');
        const mv = (ev) => { root.style.left = clamp(r.left + ev.clientX - sx, 80 - r.width, innerWidth - 80) + 'px'; root.style.top = clamp(r.top + ev.clientY - sy, 0, innerHeight - 40) + 'px'; winAvoidNotch(root); };
        const up = () => { root.classList.remove('moving'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
        h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    };
    bar.addEventListener('pointerdown', (e) => drag(e, bar));
    head.addEventListener('pointerdown', (e) => { if (e.target === head || e.target.classList.contains('tag-win-title')) drag(e, head); });
    head.querySelector('.x-btn').addEventListener('click', closeRangePop);
    root.addEventListener('pointerdown', () => { try { WinZ.raise(root); } catch (_) { /* abaikan */ } }, true);
    root.addEventListener('click', (e) => e.stopPropagation());
    return root;
}

function openRangePop() {
    closeTagPops();
    const base = (curRange() || {}).start || todayStr();
    calY = +base.slice(0, 4); calM = +base.slice(5, 7) - 1; pendStart = null; hoverD = null;
    if (!calWin) calWin = buildCalWin();
    buildCal();
    calWin.style.display = ''; winAvoidNotch(calWin);
    try { WinZ.raise(calWin); } catch (_) { /* abaikan */ }
    $('rangeBtn').classList.add('active');
}
function closeRangePop() {
    if (calWin) calWin.style.display = 'none';
    $('rangeBtn').classList.remove('active');
    pendStart = null; hoverD = null; try { closeTP(); } catch (_) { /* abaikan */ }
}
function calStep(n) {
    calM += n;
    if (calM < 0) { calM = 11; calY--; } else if (calM > 11) { calM = 0; calY++; }
    buildCal();
}

function buildCal() {
    $('calTitle').innerText = `${MONTHS[calM]} ${calY}`;
    const grid = $('calGrid'); grid.innerHTML = '';
    const first = Date.UTC(calY, calM, 1) / 864e5;
    const off = (new Date(Date.UTC(calY, calM, 1)).getUTCDay() + 6) % 7;
    for (let i = 0; i < 42; i++) {
        const ds = strFromNum(first - off + i);
        const b = mk('button', 'cal-d'); b.type = 'button'; b.dataset.d = ds;
        b.append(mk('span', null, String(+ds.slice(8))));
        if (+ds.slice(5, 7) - 1 !== calM) b.classList.add('out');
        b.onclick = () => pickDay(ds);
        b.onmouseenter = () => { if (pendStart && hoverD !== ds) { hoverD = ds; paintCal(); } };
        grid.appendChild(b);
    }
    paintCal();
}

function pickDay(ds) {
    if (!pendStart) { pendStart = ds; hoverD = ds; paintCal(); return; }
    let a = pendStart, b = ds;
    if (dayNum(b) < dayNum(a)) [a, b] = [b, a];
    pendStart = null; hoverD = null;
    setRange(a, b);
    paintCal();
}

function paintCal() {
    const saved = curRange();
    let a = null, b = null;
    if (pendStart) { a = pendStart; b = hoverD || pendStart; if (dayNum(b) < dayNum(a)) [a, b] = [b, a]; }
    else if (saved) { a = saved.start; b = saved.end; }
    const today = todayStr(), na = a && dayNum(a), nb = b && dayNum(b);
    $('calGrid').querySelectorAll('.cal-d').forEach((c) => {
        const d = c.dataset.d, n = dayNum(d);
        c.classList.toggle('today', d === today);
        c.classList.toggle('s', !!a && d === a);
        c.classList.toggle('e', !!a && d === b);
        c.classList.toggle('in', !!a && n > na && n < nb);
    });
    const sum = $('calSum'); sum.innerHTML = '';
    if (pendStart) sum.append(mk('b', 'hint', 'Pilih tanggal berakhir'), mk('span', null, window.I18N.t('Mulai {0}', fmtLong(pendStart))));
    else if (saved) sum.append(mk('b', null, `${withTime(fmtLong(saved.start), saved.startTime)} → ${withTime(fmtLong(saved.end), saved.endTime)}`), mk('span', null, rangeInfo(saved).text));
    else sum.append(mk('b', 'hint', 'Pilih tanggal mulai'), mk('span', null, 'Lalu pilih tanggal berakhir.'));
    $('calClear').style.display = saved ? '' : 'none';
    paintTimeChips(saved);
}

const TP_ITEM = 34, TP_PRESETS = ['08:00', '09:00', '12:00', '17:00', '21:00', '23:59'];
let tpKey = null, tpH = 9, tpM = 0;
const tpOpen = () => $('tpPanel').classList.contains('open');
const hhmm = (h, m) => `${pad2(h)}:${pad2(m)}`;
function tpGo(col, i, smooth) { col.scrollTo({ top: i * TP_ITEM, behavior: smooth ? 'smooth' : 'instant' }); }
function tpMark(col, i) {
    if (col._on === i) return;
    if (col._on != null && col.children[col._on]) col.children[col._on].classList.remove('on');
    if (col.children[i]) col.children[i].classList.add('on');
    col._on = i;
}
function tpOnScroll(col, isH) {
    const i = Math.max(0, Math.min(col.children.length - 1, Math.round(col.scrollTop / TP_ITEM)));
    if (isH) tpH = i; else tpM = i;
    tpMark(col, i); tpUpdate();
}
function tpUpdate() {
    if (!tpKey) return;
    const v = hhmm(tpH, tpM), saved = curRange();
    document.querySelector(`.tp-chip[data-k="${tpKey}"] .tp-val`).textContent = v;
    const ok = !!saved && validRange({ ...saved, [tpKey]: v });
    $('tpOk').disabled = !ok;
    $('tpHint').textContent = ok ? '' : (tpKey === 'endTime' ? 'Jam selesai harus setelah jam mulai.' : 'Jam mulai harus sebelum jam selesai.');
    $('tpPresets').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === v));
}
function tpBuild() {
    [['tpH', 24, true], ['tpM', 60, false]].forEach(([id, n, isH]) => {
        const col = $(id);
        for (let i = 0; i < n; i++) { const d = mk('div', 'tp-it', pad2(i)); d.dataset.i = i; col.appendChild(d); }
        col.addEventListener('click', (e) => { const it = e.target.closest('.tp-it'); if (it) tpGo(col, +it.dataset.i, true); });
        col.addEventListener('scroll', () => { if (!col._raf) col._raf = requestAnimationFrame(() => { col._raf = 0; tpOnScroll(col, isH); }); }, { passive: true });
    });
    TP_PRESETS.forEach(t => {
        const b = mk('button', null, t); b.type = 'button'; b.dataset.t = t;
        b.onclick = () => { const [h, m] = t.split(':').map(Number); tpGo($('tpH'), h, true); tpGo($('tpM'), m, true); };
        $('tpPresets').appendChild(b);
    });
}
function openTP(key) {
    const saved = curRange(); if (!saved) return;
    if (tpOpen() && tpKey === key) { closeTP(); return; }
    const prev = tpKey; tpKey = key;
    if (prev && prev !== key) paintTimeChips(saved);
    const [h, m] = (saved[key] || (key === 'startTime' ? '09:00' : '17:00')).split(':').map(Number);
    tpH = h; tpM = m;
    document.querySelectorAll('.tp-chip').forEach(c => c.classList.toggle('active', c.dataset.k === key));
    $('tpPanel').classList.add('open');
    requestAnimationFrame(() => {
        const H = $('tpH'), M = $('tpM'); H._on = M._on = null;
        tpGo(H, h, false); tpGo(M, m, false); tpMark(H, h); tpMark(M, m); tpUpdate();
    });
}
function closeTP() {
    const was = tpOpen();
    $('tpPanel').classList.remove('open'); tpKey = null;
    document.querySelectorAll('.tp-chip').forEach(c => c.classList.remove('active'));
    if (was) paintTimeChips(curRange());
}
function paintTimeChips(saved) {
    if (!saved && tpOpen()) closeTP();
    [['rgTimeS', 'startTime'], ['rgTimeE', 'endTime']].forEach(([id, k]) => {
        const b = $(id); b.disabled = !saved;
        if (tpOpen() && tpKey === k) return;
        const v = saved && saved[k];
        b.classList.toggle('set', !!v); b.querySelector('.tp-val').textContent = v || '--:--';
    });
    $('rgTimeClr').style.display = hasTime(saved) ? '' : 'none';
}
tpBuild();
$('rgTimeS').addEventListener('click', () => openTP('startTime'));
$('rgTimeE').addEventListener('click', () => openTP('endTime'));
$('tpCancel').addEventListener('click', closeTP);
$('tpClear').addEventListener('click', () => { const k = tpKey; closeTP(); if (k) setRangeTime(k, ''); });
$('tpOk').addEventListener('click', () => { if ($('tpOk').disabled || !tpKey) return; const k = tpKey, v = hhmm(tpH, tpM); closeTP(); setRangeTime(k, v); });
$('tpPanel').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('tpOk').click(); } });

$('rangeBtn').addEventListener('click', (e) => { e.stopPropagation(); if (!activeProjectId) return; popOpen() ? closeRangePop() : openRangePop(); });
$('rangePop').addEventListener('click', (e) => e.stopPropagation());
$('calPrev').addEventListener('click', () => calStep(-1));
$('calNext').addEventListener('click', () => calStep(1));
$('calToday').addEventListener('click', () => { const t = todayStr(); calY = +t.slice(0, 4); calM = +t.slice(5, 7) - 1; buildCal(); });
$('calClear').addEventListener('click', clearRange);
$('rgTimeClr').addEventListener('click', () => { const r = curRange(); if (!r) return; projectMeta.range = { start: r.start, end: r.end }; renderRange(); autoSaveFile(); paintCal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popOpen()) { if (tpOpen()) closeTP(); else closeRangePop(); } });
setInterval(renderRange, 60000);
window.addEventListener('focus', renderRange);

/**
 * ==========================================================
 * [INIT]
 * ==========================================================
 */
async function initApp() {
    let notice = '';
    try {
        const savedPath = localStorage.getItem(WS_PATH_KEY);
        if (savedPath) {
            const info = await invoke('verify_workspace', { dir: savedPath });
            if (info) {
                wsHandle = info;
                wsGranted = true;
                projects = await scanProjects();
            } else {
                localStorage.removeItem(WS_PATH_KEY);
                wsHandle = null;
                notice = 'Workspace sebelumnya tidak ditemukan atau file penandanya hilang.';
            }
        }
    } catch (err) { console.warn('Init gagal:', err); wsHandle = null; wsGranted = false; }
    renderSidebar(); renderEmpty();
    if (notice) updateStatus(notice);
    try {
        const cands = JSON.parse(sessionStorage.getItem('pemstd.reopen') || 'null'), msg = sessionStorage.getItem('pemstd.msg');
        sessionStorage.removeItem('pemstd.reopen'); sessionStorage.removeItem('pemstd.msg');
        if (cands && wsGranted) { const pick = cands.find(c => projects.some(p => p.id === c)); if (pick) await loadProject(pick, { quiet: true }); }
        if (msg) updateStatus(msg);
    } catch (_) { /* abaikan */ }
}

/**
 * ==========================================================
 * [TAGS]
 * ==========================================================
 */
const projTags = () => (activeProjectId && Array.isArray(projectMeta.tags)) ? projectMeta.tags : [];
const tagById = (id) => projTags().find(t => t.id === id) || null;
let tagFilter = new Set();
let tagExclude = new Set();   /* tag yang dicoret sementara (klik kanan): task ber-tag ini disembunyikan; tidak disimpan */

const TAG_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4',
                    '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e', '#78716c', '#94a3b8'];
let cpEl = null, cpAnchor = null, cpCommit = null;
function closeColorPop() { if (cpCommit) { try { cpCommit(); } catch (_) { /* abaikan */ } cpCommit = null; } if (cpEl) { cpEl.remove(); cpEl = null; cpAnchor = null; } }
const hsv2hex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
const hex2hsv = (hex) => {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
    if (d) { h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, mx ? d / mx : 0, mx];
};
function openColorPop(anchor, current, onPick) {
    if (typeof draggedTag !== 'undefined' && draggedTag !== null) return;
    if (cpEl && cpAnchor === anchor) { closeColorPop(); return; }
    closeColorPop();
    const hexOk = /^#[0-9a-f]{6}$/i;
    let cur = hexOk.test(current) ? current.toLowerCase() : TAG_COLORS[8], last = cur;
    let [h, sat, val] = hex2hsv(cur);
    const pop = mk('div', 'cp-pop'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', I18N.t('Pilih warna'));
    const grid = mk('div', 'cp-grid');
    const sv = mk('div', 'cp-sv'), svT = mk('i', 'cp-thumb'); sv.appendChild(svT);
    const hue = mk('div', 'cp-hue'), hueT = mk('i', 'cp-thumb'); hue.appendChild(hueT);
    const row = mk('div', 'cp-row'), prev = mk('i', 'cp-prev');
    const hex = document.createElement('input'); hex.type = 'text'; hex.className = 'cp-hexin'; hex.maxLength = 7; hex.spellcheck = false; hex.setAttribute('translate', 'no'); hex.setAttribute('aria-label', 'Hex');
    row.append(prev, hex);
    const paint = (override, skipHex) => {
        cur = override || hsv2hex(h, sat, val);
        sv.style.setProperty('--h', Math.round(h));
        svT.style.left = (sat * 100) + '%'; svT.style.top = ((1 - val) * 100) + '%'; svT.style.background = cur;
        hueT.style.left = (h / 360 * 100) + '%'; hueT.style.background = hsv2hex(h, 1, 1);
        prev.style.background = cur; if (!skipHex) hex.value = cur.toUpperCase();
        grid.querySelectorAll('.cp-sw').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
        anchor.style.setProperty('--tc', cur);
    };
    const commit = () => { if (cur !== last) { last = cur; onPick(cur); } };
    const setHex = (v, skipHex) => { [h, sat, val] = hex2hsv(v); paint(v, skipHex); };
    const drag = (el, fn) => el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); el.setPointerCapture(e.pointerId);
        const mv = (ev) => { const r = el.getBoundingClientRect(); fn(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))); };
        const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); commit(); };
        mv(e); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
    drag(sv, (x, y) => { sat = x; val = 1 - y; paint(); });
    drag(hue, (x) => { h = x * 359.99; paint(); });
    TAG_COLORS.forEach(c => {
        const b = mk('button', 'cp-sw'); b.type = 'button'; b.dataset.c = c; b.style.background = c; b.title = c.toUpperCase();
        b.onclick = () => { setHex(c); commit(); };
        grid.appendChild(b);
    });
    const norm = (v) => { v = v.trim().toLowerCase(); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]; return hexOk.test(v) ? v : null; };
    hex.oninput = () => { const v = norm(hex.value); if (v && hex.value.replace('#', '').length >= 3) setHex(v, true); };
    hex.onchange = () => { const v = norm(hex.value); if (v) { setHex(v); commit(); } else paint(cur); };
    hex.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); hex.onchange(); hex.blur(); } };
    if (window.EyeDropper) {
        const ey = mk('button', 'cp-eye'); ey.type = 'button'; ey.title = I18N.t('Ambil warna dari layar');
        ey.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 22l1-1h3l9-9M3 21v-3l9-9M14.5 6.5l3-3a2.1 2.1 0 0 1 3 3l-3 3M13 5l6 6"/></svg>';
        ey.onclick = () => { new window.EyeDropper().open().then(r => { setHex(String(r.sRGBHex).toLowerCase()); commit(); }).catch(() => {}); };
        row.appendChild(ey);
    }
    pop.append(grid, sv, hue, row);
    pop.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(pop); paint(cur);
    cpCommit = commit;
    const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - pw / 2, innerWidth - pw - 8));
    let y = r.bottom + 8; if (y + ph > innerHeight - 8) y = Math.max(8, r.top - ph - 8);
    pop.style.left = x + 'px'; pop.style.top = y + 'px';
    cpEl = pop; cpAnchor = anchor;
}
document.addEventListener('mousedown', (e) => { if (cpEl && !cpEl.contains(e.target) && !(cpAnchor && cpAnchor.contains(e.target))) closeColorPop(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cpEl) { e.preventDefault(); e.stopPropagation(); closeColorPop(); } }, true);
window.addEventListener('resize', closeColorPop);

function closeTagPops() {
    closeColorPop();
    ['tagPop', 'tagFilterPop'].forEach(i => $(i).classList.remove('open'));
    $('tagBtn').classList.remove('active'); $('tagFilterBtn').classList.remove('active');
}
const afterTagChange = () => { renderTasks(); paintTagFilter(); if (TW.active) renderNodeTags(); };

function deleteTag(id) {
    projectMeta.tags = projTags().filter(t => t.id !== id);
    tasks.forEach(t => { if (t.tags) t.tags = t.tags.filter(x => x !== id); });
    tagFilter.delete(id); tagExclude.delete(id);
    paintTagPop(); afterTagChange();
}

function createTagFromUi() {
    const nm = $('tagName'), name = nm.value.trim().slice(0, 24);
    if (!name) { updateStatus('Isi nama tag dulu, lalu pilih warna.'); nm.focus(); return; }
    if (projTags().some(t => t.name.toLowerCase() === name.toLowerCase())) { updateStatus('Tag dengan nama itu sudah ada.'); nm.focus(); return; }
    projectMeta.tags = projTags().concat({ id: uid(), name, color: $('tagColor').value.toLowerCase() });
    nm.value = '';
    const nc = TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)];
    $('tagColor').value = nc; $('tagColorBtn').style.setProperty('--tc', nc);
    autoSaveFile(); paintTagPop(); paintTagFilter(); if (TW.active) renderNodeTags();
    updateStatus(`Tag “${name}” dibuat.`);
}

function paintTagPop() {
    const box = $('tagList'); box.innerHTML = '';
    const tags = projTags();
    if (!tags.length) { box.append(mk('div', 'tg-empty', 'Belum ada tag. Ketik nama di bawah, lalu pilih warna.')); return; }
    tags.forEach(t => {
        const row = mk('div', 'tg-row');
        const col = mk('button', 'cp-btn'); col.type = 'button'; col.title = 'Ubah warna'; col.style.setProperty('--tc', t.color);
        col.onclick = (e) => { e.stopPropagation(); openColorPop(col, t.color, (c) => { t.color = c; autoSaveFile(); afterTagChange(); }); };
        const nm = document.createElement('input'); nm.type = 'text'; nm.value = t.name; nm.maxLength = 24; nm.setAttribute('translate', 'no'); nm.spellcheck = false;
        nm.onchange = () => { const v = nm.value.trim().slice(0, 24); if (!v) { nm.value = t.name; return; } t.name = v; autoSaveFile(); afterTagChange(); };
        nm.onkeydown = (e) => { if (e.key === 'Enter') nm.blur(); };
        const del = mk('button', 'tg-del', '✕'); del.type = 'button'; del.title = 'Hapus tag';
        let armed = false;
        del.onclick = () => {
            if (armed) { deleteTag(t.id); return; }
            armed = true; del.textContent = 'Hapus?'; del.classList.add('armed');
            setTimeout(() => { armed = false; del.textContent = '✕'; del.classList.remove('armed'); }, 2600);
        };
        const gr = mk('span', 'tg-grip', '⋮⋮'); gr.title = 'Drag ke node task untuk memberi tag';
        row.draggable = true; row.classList.add('tg-drag');
        row.ondragstart = (e) => { if (e.target !== row) return; tagDragStart(e, t.id); };
        nm.addEventListener('pointerdown', () => { row.draggable = false; });
        nm.addEventListener('blur', () => { row.draggable = true; });
        row.append(gr, col, nm, del); box.appendChild(row);
    });
}

let draggedTag = null;
function tagDragStart(e, id) {
    draggedTag = id; e.stopPropagation();
    e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('application/x-pemstd-tag', String(id));
    closeColorPop(); document.body.classList.add('tag-dragging');
}
function tagTargetTask(e) {
    const c = e.target.closest && e.target.closest('.task-item, .task-win'); if (!c) return null;
    if (c.classList.contains('task-item')) return { el: c, id: Number(c.dataset.id) };
    let id = null; TW.wins.forEach((w) => { if (w.el === c) id = w.taskId; });
    return id === null ? null : { el: c, id };
}
document.addEventListener('drop', (e) => {
    if (draggedTag !== null && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) e.preventDefault();
}, true);
document.addEventListener('dragover', (e) => {
    if (draggedTag === null) return;
    const tg = tagTargetTask(e);
    document.querySelectorAll('.tag-target').forEach(x => { if (!tg || x !== tg.el) x.classList.remove('tag-target'); });
    if (!tg) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; tg.el.classList.add('tag-target');
});
document.addEventListener('drop', (e) => {
    if (draggedTag === null) return;
    const tg = tagTargetTask(e), tid = draggedTag; draggedTag = null;
    document.querySelectorAll('.tag-target').forEach(x => x.classList.remove('tag-target')); document.body.classList.remove('tag-dragging');
    if (!tg) return;
    e.preventDefault();
    const t = tasks.find(x => x.id === tg.id); if (!t) return;
    if (!Array.isArray(t.tags)) t.tags = [];
    if (t.tags.includes(tid)) { updateStatus(I18N.t('Node ini sudah punya tag tersebut.')); return; }
    undoStack.push(JSON.stringify(tasks)); redoStack = [];
    t.tags.push(tid);
    renderTasks();
    if (TW.active && TW.active.taskId === t.id) renderNodeTags();
    else TW.wins.forEach((w) => { if (w.taskId === t.id) { const keep = TW.active; twActivate(w); renderNodeTags(); if (keep) twActivate(keep); } });
});
document.addEventListener('dragend', () => {
    draggedTag = null; document.body.classList.remove('tag-dragging');
    document.querySelectorAll('.tag-target').forEach(x => x.classList.remove('tag-target'));
});

function paintTagFilter() {
    const tags = projTags();
    tagFilter.forEach(id => { if (!tags.some(t => t.id === id)) tagFilter.delete(id); });
    tagExclude.forEach(id => { if (!tags.some(t => t.id === id)) tagExclude.delete(id); });
    const box = $('tagFilterList'); box.innerHTML = '';
    if (!tags.length) box.append(mk('div', 'tg-empty', 'Belum ada tag. Buat lewat tombol tag di pojok kanan atas.'));
    tags.forEach(t => {
        const b = mk('button', 'tag-chip' + (tagFilter.has(t.id) ? ' on' : '') + (tagExclude.has(t.id) ? ' off' : ''), t.name); b.type = 'button';
        b.style.setProperty('--tc', t.color); b.setAttribute('translate', 'no');
        b.draggable = true; b.title = I18N.t('Drag ke node task untuk memberi tag · Klik kanan untuk mengecualikan sementara');
        b.ondragstart = (e) => tagDragStart(e, t.id);
        /* klik kiri: tampilkan hanya tag ini (atau batalkan coretan); klik kanan: coret / batalkan coret */
        b.onclick = () => { if (tagExclude.has(t.id)) tagExclude.delete(t.id); else if (tagFilter.has(t.id)) tagFilter.delete(t.id); else tagFilter.add(t.id); renderTasks(); };
        b.oncontextmenu = (e) => {
            e.preventDefault(); e.stopPropagation();
            if (tagExclude.has(t.id)) tagExclude.delete(t.id); else { tagFilter.delete(t.id); tagExclude.add(t.id); }
            renderTasks();
        };
        box.appendChild(b);
    });
    const n = tagFilter.size + tagExclude.size;
    $('tagFilterClear').style.display = n ? '' : 'none';
    $('tagFilterBtn').classList.toggle('filtering', n > 0);
    $('tagFilterBadge').textContent = n || '';
}

function closeNodeTagMenu() {
    ntOpen = false;
    const box = $('nTags'), m = box && box.querySelector('.nt-menu'), b = box && box.querySelector('.nt-btn');
    if (m) m.classList.remove('open'); if (b) { b.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); }
}
function renderNodeTags() {
    const box = $('nTags'), t = curTask(); box.innerHTML = '';
    if (!t) return;
    if (!Array.isArray(t.tags)) t.tags = [];
    const all = projTags();
    const btn = mk('button', 'nt-btn'); btn.type = 'button'; btn.setAttribute('aria-haspopup', 'listbox');
    btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg><span class="nt-lbl"></span><svg class="nt-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const lbl = btn.querySelector('.nt-lbl');
    const sel = mk('div', 'nt-sel'); sel.setAttribute('translate', 'no');
    const menu = mk('div', 'nt-menu'); menu.setAttribute('role', 'listbox'); menu.setAttribute('aria-multiselectable', 'true');
    const paintSel = () => {
        sel.innerHTML = '';
        const on = all.filter(g => t.tags.includes(g.id));
        on.forEach(g => { const p = mk('span', 'tag-pill', g.name); p.style.setProperty('--tc', g.color); sel.appendChild(p); });
        lbl.textContent = on.length ? I18N.t('{0} tag dipilih', on.length) : I18N.t('Pilih tag');
    };
    if (!all.length) menu.append(mk('div', 'tg-empty', 'Belum ada tag. Buat lewat tombol tag di pojok kanan atas.'));
    all.forEach(g => {
        const row = mk('label', 'nt-row'); row.style.setProperty('--tc', g.color); row.setAttribute('translate', 'no');
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.tags.includes(g.id);
        cb.onchange = () => {
            const i = t.tags.indexOf(g.id);
            if (cb.checked) { if (i < 0) t.tags.push(g.id); } else if (i >= 0) t.tags.splice(i, 1);
            paintSel(); scheduleSave();
        };
        row.append(cb, mk('i', 'nt-dot'), mk('span', 'nt-name', g.name)); menu.appendChild(row);
    });
    const setOpen = (o) => { ntOpen = o; menu.classList.toggle('open', o); btn.classList.toggle('open', o); btn.setAttribute('aria-expanded', o ? 'true' : 'false'); };
    btn.onclick = (e) => { e.stopPropagation(); setOpen(!ntOpen); };
    paintSel(); setOpen(ntOpen);
    box.append(btn, sel, menu);
}
document.addEventListener('mousedown', (e) => { if (ntOpen && !e.target.closest('#nTags')) closeNodeTagMenu(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ntOpen && openId !== null) { e.preventDefault(); e.stopPropagation(); closeNodeTagMenu(); } }, true);

$('tagBtn').addEventListener('click', (e) => {
    e.stopPropagation(); if (!activeProjectId) return;
    const o = !$('tagPop').classList.contains('open');
    closeTagPops(); closeRangePop();
    toggleTagWin();
});
$('tagFilterBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const o = !$('tagFilterPop').classList.contains('open');
    closeTagPops(); closeRangePop();
    if (o) { paintTagFilter(); $('tagFilterPop').classList.add('open'); $('tagFilterBtn').classList.add('active'); }
});
['tagPop', 'tagFilterPop'].forEach(i => $(i).addEventListener('click', (e) => e.stopPropagation()));
document.addEventListener('click', closeTagPops);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openId === null && ($('tagPop').classList.contains('open') || $('tagFilterPop').classList.contains('open'))) { e.stopPropagation(); closeTagPops(); }
}, true);
$('tagColorBtn').addEventListener('click', (e) => { e.stopPropagation(); openColorPop($('tagColorBtn'), $('tagColor').value, (c) => { $('tagColor').value = c; }); });
$('tagAddBtn').addEventListener('click', createTagFromUi);
$('tagName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); createTagFromUi(); } });
$('tagFilterClear').addEventListener('click', () => { tagFilter.clear(); tagExclude.clear(); renderTasks(); });

document.addEventListener('i18n:changed', () => {
    try { renderRange(); if (typeof popOpen === 'function' && popOpen()) buildCal(); } catch (_) { /* belum siap */ }
});
;

/* ################################################################
   >>> BAGIAN: window-controls.js (Tauri + Rust)
   ################################################################ */
(function () {
    const SITE = 'https://pemstd.my.id';
    const brand = document.getElementById('brandLink');
    const hasTauri = !!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
    if (brand) {
        const go = () => {
            if (hasTauri) invoke('open_external', { url: SITE }).catch(() => {});
            else window.open(SITE, '_blank', 'noopener');
        };
        brand.addEventListener('click', go);
        brand.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    }

    if (!hasTauri) return;

    document.documentElement.classList.add('is-electron');
    const $ = (id) => document.getElementById(id);
    const ov = $('winConfirm'), noBtn = $('winConfirmNo'), yesBtn = $('winConfirmYes');
    let isOpen = false, closing = false;

    invoke('app_version').then((v) => {
        const el = $('appVersion'); if (!el || !v) return;
        el.textContent = 'v' + v; el.hidden = false;
    }).catch(() => {});

    function applyFsState(on, real) {
        const c = document.documentElement.classList;
        c.toggle('is-fullscreen', !!on);
        c.toggle('is-real-fs', real === undefined ? !!on : !!real);
        $('winFs').title = on ? 'Keluar fullscreen (F11)' : 'Fullscreen (F11)';
    }

    invoke('win_fullscreen_state').then((st) => {
        if (Array.isArray(st)) applyFsState(st[0], st[1]);
    }).catch(() => {});

    listenEv('win:fullscreen-changed', (ev) => {
        if (Array.isArray(ev.payload)) applyFsState(ev.payload[0], ev.payload[1]);
    }).catch(() => {});

    function openConfirm() {
        if (isOpen || closing) return;
        isOpen = true; ov.classList.add('open'); noBtn.focus();
    }
    function closeConfirm() { isOpen = false; ov.classList.remove('open'); }

    async function confirmClose() {
        if (closing) return;
        closing = true; yesBtn.disabled = noBtn.disabled = true;
        try {
            const p = [];
            if (typeof NW !== 'undefined' && NW.flush) p.push(Promise.resolve(NW.flush()));
            if (typeof FC !== 'undefined' && FC.flush) p.push(Promise.resolve(FC.flush()));
            if (typeof autoSaveFile === 'function') p.push(Promise.resolve(autoSaveFile()));
            if (p.length) await Promise.race([Promise.all(p), new Promise((r) => setTimeout(r, 1500))]);
        } catch (_) { /* abaikan */ }
        invoke('win_close_confirmed').catch(() => {});
    }

    const dragBar = $('dragBar');
    if (dragBar) {
        dragBar.addEventListener('mousedown', (e) => {
            if (e.button === 0 && e.detail === 1) invoke('win_start_dragging').catch(() => {});
        });
        dragBar.addEventListener('dblclick', () => invoke('win_toggle_fullscreen').catch(() => {}));
    }

    $('winMin').addEventListener('click', () => invoke('win_minimize').catch(() => {}));
    $('winFs').addEventListener('click', () => invoke('win_toggle_fullscreen').catch(() => {}));
    $('winClose').addEventListener('click', openConfirm);
    noBtn.addEventListener('click', closeConfirm);
    yesBtn.addEventListener('click', confirmClose);
    ov.addEventListener('click', (e) => { if (e.target === ov) closeConfirm(); });
    listenEv('win:close-request', openConfirm).catch(() => {});

    window.addEventListener('keydown', (e) => {
        if (e.key === 'F11') { e.preventDefault(); invoke('win_toggle_fullscreen').catch(() => {}); }
        if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '_', '0'].includes(e.key)) e.preventDefault();
    });

    document.addEventListener('keydown', (e) => {
        if (!isOpen) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeConfirm(); }
        else if (e.key === 'Tab') {
            e.preventDefault();
            (document.activeElement === noBtn ? yesBtn : noBtn).focus();
        }
    }, true);
})();

;

/* ################################################################
   >>> BAGIAN: taskrange.js  (digabung dari file terpisah)
   ################################################################ */
const TR = (function () {
    'use strict';
    const pop = document.createElement('div');
    pop.id = 'trPop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Pilih deadline task');
    pop.innerHTML =
        '<div class="cal-head"><button class="cal-nav" data-a="prev" type="button" aria-label="Bulan sebelumnya">‹</button><div class="cal-title" data-r="title"></div><button class="cal-nav" data-a="next" type="button" aria-label="Bulan berikutnya">›</button></div>' +
        '<div class="cal-dow"><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span><span>Min</span></div>' +
        '<div class="cal-grid" data-r="grid"></div>' +
        '<div class="cal-time"><button type="button" class="tp-chip" data-k="startTime" disabled><span class="tp-lbl">Jam mulai</span><span class="tp-val">--:--</span></button><span class="tp-arrow">→</span>' +
        '<button type="button" class="tp-chip" data-k="endTime" disabled><span class="tp-lbl">Jam selesai</span><span class="tp-val">--:--</span></button>' +
        '<button class="cal-link" data-a="timeclr" type="button" title="Kembali ke hari penuh">Reset</button></div>' +
        '<div class="tp-panel" data-r="tp"><div class="tp-inner"><div class="tp-presets" data-r="presets"></div>' +
        '<div class="tp-wheels"><div class="tp-band"></div><div class="tp-col" data-r="h" tabindex="0" aria-label="Jam"></div><div class="tp-colon">:</div><div class="tp-col" data-r="m" tabindex="0" aria-label="Menit"></div></div>' +
        '<div class="tp-hint" data-r="hint"></div>' +
        '<div class="tp-acts"><button class="cal-link" data-a="tpcancel" type="button">Batal</button><button class="cal-link danger" data-a="tpclear" type="button">Kosongkan</button><button class="tp-ok" data-a="tpok" type="button">Terapkan</button></div></div></div>' +
        '<div class="cal-foot"><div class="cal-sum" data-r="sum"></div><div class="cal-acts"><button class="cal-link" data-a="today" type="button">Hari ini</button><button class="cal-link danger" data-a="clear" type="button">Hapus</button></div></div>';
    document.body.appendChild(pop);
    const R = (k) => pop.querySelector('[data-r="' + k + '"]');
    const A = (k) => pop.querySelector('[data-a="' + k + '"]');
    const chips = () => pop.querySelectorAll('.tp-chip');

    let taskId = null, anchor = null, calY = 0, calM = 0, pend = null, hover = null, tpKey = null, tpH = 9, tpM = 0;
    const task = () => tasks.find(t => t.id === taskId) || null;
    const lim = () => window.rmLimit ? window.rmLimit(task()) : curRange();
    const isOpen = () => pop.classList.contains('open');
    const tpOpen = () => R('tp').classList.contains('open');

    function inBounds(r) {
        const P = lim(); if (!P || !validRange(r)) return false;
        if (dayNum(r.start) < dayNum(P.start) || dayNum(r.end) > dayNum(P.end)) return false;
        const m = rangeMs(r), pm = rangeMs(P);
        if (r.startTime && m.s < pm.s) return false;
        if (r.endTime && m.e > pm.e) return false;
        return true;
    }
    const dayOk = (d) => { const P = lim(); return !!P && dayNum(d) >= dayNum(P.start) && dayNum(d) <= dayNum(P.end); };

    function ensureUI(w) {
        if (w.el.querySelector('.tr-wrap')) return w.el.querySelector('.tr-btn');
        const host = w.el.querySelector('[data-nid="nTags"]'); if (!host) return null;
        const wrap = document.createElement('div'); wrap.className = 'tr-wrap';
        wrap.innerHTML = '<div class="m-label"><span>Deadline</span></div>' +
            '<button type="button" class="tr-btn empty" aria-haspopup="dialog"><span class="rg-labels"><span class="tr-l">Mulai</span><span class="tr-r">Selesai</span></span>' +
            '<span class="rg-line"><i class="rg-fill"></i><i class="rg-dot s"></i><i class="rg-dot e"></i><i class="rg-now"></i></span></button>';
        const tagLbl = host.previousElementSibling, meta = document.createElement('div'), c1 = document.createElement('div'), c2 = document.createElement('div');
        meta.className = 'tw-meta'; c1.className = 'tw-col tg'; c2.className = 'tw-col dl';
        host.parentNode.insertBefore(meta, tagLbl || host);
        if (tagLbl) c1.append(tagLbl); c1.append(host); c2.append(wrap); meta.append(c1, c2);
        const head = w.el.querySelector('.m-head');
        if (head && !w.el.querySelector('.tw-sub')) { const sub = document.createElement('div'); sub.className = 'tw-sub'; head.after(sub); }
        const foot = w.el.querySelector('.m-foot');
        if (foot && !w.el.querySelector('.tw-kids')) { const k = document.createElement('div'); k.className = 'tw-kids'; foot.before(k); }
        const btn = wrap.querySelector('.tr-btn');
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(w, btn); });
        return btn;
    }
    function paintBtn(w) {
        const btn = ensureUI(w); if (!btn) return;
        const t = tasks.find(x => x.id === w.taskId), r = t && t.range && validRange(t.range) ? t.range : null;
        if (t && window.rmTask) rmTask(w, btn, t);
        btn.classList.remove('st-before', 'st-run', 'st-over');
        btn.classList.toggle('empty', !r);
        btn.classList.toggle('no-proj', !curRange());
        const fill = btn.querySelector('.rg-fill'), now = btn.querySelector('.rg-now');
        if (!r) {
            btn.querySelector('.tr-l').textContent = 'Mulai'; btn.querySelector('.tr-r').textContent = 'Selesai';
            fill.style.width = '0%'; now.style.left = '0%';
            btn.title = curRange() ? 'Atur deadline task (di dalam rentang project)' : 'Atur deadline project dulu';
            return;
        }
        const info = rangeInfo(r);
        btn.classList.add('st-' + info.state);
        btn.querySelector('.tr-l').textContent = withTime(fmtShort(r.start), r.startTime);
        btn.querySelector('.tr-r').textContent = withTime(fmtShort(r.end), r.endTime);
        fill.style.width = info.pct + '%'; now.style.left = info.pct + '%';
        btn.title = `${withTime(fmtLong(r.start), r.startTime)} – ${withTime(fmtLong(r.end), r.endTime)} · ${window.I18N.t(info.text)}`;
    }
    const ST_LBL = { available: 'Available', today: 'On Progress', completed: 'Completed' };
    function paintExtras(w) {
        const t = tasks.find(x => x.id === w.taskId); if (!t) return;
        const sub = w.el.querySelector('.tw-sub'), kids = w.el.querySelector('.tw-kids');
        if (sub) {
            sub.innerHTML = '';
            const st = t.archived ? 'archived' : (t.status || 'available');
            const pill = mk('span', 'tw-st st-' + st); pill.append(mk('i'), mk('span', null, t.archived ? 'Arsip' : (ST_LBL[st] || st)));
            sub.appendChild(pill);
            const p = isChildTask(t) ? tasks.find(x => x.id === t.parentId) : null;
            if (p) {
                const c = mk('button', 'tw-crumb', '↳ ' + (p.text || 'Tanpa judul')); c.type = 'button'; c.title = 'Buka node induk';
                c.onclick = () => openNode(p.id); sub.appendChild(c);
            }
        }
        if (kids) {
            const list = (typeof kidMap !== 'undefined' && kidMap.get(t.id)) || tasks.filter(x => x.parentId === t.id);
            kids.innerHTML = ''; kids.style.display = list.length ? '' : 'none';
            if (!list.length) return;
            const done = list.filter(k => k.status === 'completed').length;
            kids.appendChild(mk('div', 'm-label', 'Node anak')).appendChild(mk('span', null, `${done}/${list.length}`));
            const box = mk('div', 'tw-kid-list');
            list.forEach(k => {
                const b = mk('button', 'tw-kid st-' + (k.status || 'available') + (k.status === 'completed' ? ' is-done' : ''), k.text || 'Tanpa judul');
                b.type = 'button'; b.prepend(mk('i')); b.onclick = () => openNode(k.id); box.appendChild(b);
            });
            kids.appendChild(box);
        }
    }
    function sync() { if (typeof TW !== 'undefined' && TW.active) { paintBtn(TW.active); paintExtras(TW.active); } }

    function toggle(w, btn) {
        if (!curRange()) { updateStatus(window.I18N.t('Atur deadline project dulu (tombol garis di header project).')); return; }
        if (isOpen() && taskId === w.taskId) { close(); return; }
        taskId = w.taskId; anchor = btn;
        const t = task(), P = lim();
        const base = (t && t.range && validRange(t.range) ? t.range.start : null) || (dayOk(todayStr()) ? todayStr() : P.start);
        calY = +base.slice(0, 4); calM = +base.slice(5, 7) - 1; pend = null; hover = null;
        build(); place(); pop.classList.add('open'); btn.classList.add('active');
    }
    function place() {
        const r = anchor.getBoundingClientRect(), W = 304;
        pop.style.left = Math.max(8, Math.min(innerWidth - W - 8, r.left)) + 'px';
        let top = r.bottom + 8;
        pop.style.top = top + 'px';
        const h = pop.offsetHeight || 420;
        if (top + h > innerHeight - 8) pop.style.top = Math.max(8, innerHeight - h - 8) + 'px';
    }
    function close() {
        pop.classList.remove('open'); if (anchor) anchor.classList.remove('active');
        pend = null; hover = null; closeTP(); anchor = null;
    }
    function step(n) { calM += n; if (calM < 0) { calM = 11; calY--; } else if (calM > 11) { calM = 0; calY++; } build(); }
    function build() {
        R('title').textContent = `${MONTHS[calM]} ${calY}`;
        const grid = R('grid'); grid.innerHTML = '';
        const first = Date.UTC(calY, calM, 1) / 864e5, off = (new Date(Date.UTC(calY, calM, 1)).getUTCDay() + 6) % 7;
        for (let i = 0; i < 42; i++) {
            const ds = strFromNum(first - off + i), b = mk('button', 'cal-d'); b.type = 'button'; b.dataset.d = ds;
            b.append(mk('span', null, String(+ds.slice(8))));
            if (+ds.slice(5, 7) - 1 !== calM) b.classList.add('out');
            if (!dayOk(ds)) { b.classList.add('off'); b.disabled = true; }
            b.onclick = () => pick(ds);
            b.onmouseenter = () => { if (pend && hover !== ds && dayOk(ds)) { hover = ds; paint(); } };
            grid.appendChild(b);
        }
        paint();
    }
    function pick(ds) {
        if (!dayOk(ds)) return;
        if (!pend) { pend = ds; hover = ds; paint(); return; }
        let a = pend, b = ds; if (dayNum(b) < dayNum(a)) [a, b] = [b, a];
        pend = null; hover = null; setRange(a, b); paint();
    }
    function setRange(a, b) {
        const t = task(); if (!t) return;
        const old = t.range || {}, nr = { start: a, end: b };
        if (old.startTime) nr.startTime = old.startTime;
        if (old.endTime) nr.endTime = old.endTime;
        if (!inBounds(nr)) { delete nr.startTime; delete nr.endTime; }
        t.range = nr; commit();
    }
    function setTime(k, v) {
        const t = task(); if (!t || !t.range) return;
        const nr = { ...t.range }; if (v) nr[k] = v; else delete nr[k];
        if (!inBounds(nr)) { updateStatus(window.I18N.t('Jam di luar batas rentang project atau jam selesai lebih awal dari jam mulai.')); paint(); return; }
        t.range = nr; commit();
    }
    function clearRange() { const t = task(); if (!t) return; delete t.range; pend = null; hover = null; commit(); }
    function commit() { renderTasks(); sync(); paint(); }

    function paint() {
        const t = task(), saved = t && t.range && validRange(t.range) ? t.range : null, P = lim();
        let a = null, b = null;
        if (pend) { a = pend; b = hover || pend; if (dayNum(b) < dayNum(a)) [a, b] = [b, a]; }
        else if (saved) { a = saved.start; b = saved.end; }
        const today = todayStr(), na = a && dayNum(a), nb = b && dayNum(b);
        R('grid').querySelectorAll('.cal-d').forEach((c) => {
            const d = c.dataset.d, n = dayNum(d);
            c.classList.toggle('today', d === today);
            c.classList.toggle('s', !!a && d === a); c.classList.toggle('e', !!a && d === b); c.classList.toggle('in', !!a && n > na && n < nb);
        });
        const sum = R('sum'); sum.innerHTML = '';
        if (pend) sum.append(mk('b', 'hint', 'Pilih tanggal berakhir'), mk('span', null, window.I18N.t('Mulai {0}', fmtLong(pend))));
        else if (saved) sum.append(mk('b', null, `${withTime(fmtLong(saved.start), saved.startTime)} → ${withTime(fmtLong(saved.end), saved.endTime)}`), mk('span', null, rangeInfo(saved).text));
        else sum.append(mk('b', 'hint', 'Pilih tanggal mulai'), mk('span', null, P ? `Batas project: ${fmtLong(P.start)} → ${fmtLong(P.end)}` : ''));
        A('clear').style.display = saved ? '' : 'none';
        paintChips(saved);
    }

    const colH = R('h'), colM = R('m');
    function go(col, i, smooth) { col.scrollTo({ top: i * TP_ITEM, behavior: smooth ? 'smooth' : 'instant' }); }
    function mark(col, i) {
        if (col._on === i) return;
        if (col._on != null && col.children[col._on]) col.children[col._on].classList.remove('on');
        if (col.children[i]) col.children[i].classList.add('on');
        col._on = i;
    }
    function onScroll(col, isH) {
        const i = Math.max(0, Math.min(col.children.length - 1, Math.round(col.scrollTop / TP_ITEM)));
        if (isH) tpH = i; else tpM = i;
        mark(col, i); tpUpdate();
    }
    function tpUpdate() {
        if (!tpKey) return;
        const v = hhmm(tpH, tpM), t = task(), saved = t && t.range;
        pop.querySelector('.tp-chip[data-k="' + tpKey + '"] .tp-val').textContent = v;
        const ok = !!saved && inBounds({ ...saved, [tpKey]: v });
        A('tpok').disabled = !ok;
        const P = lim();
        R('hint').textContent = ok ? '' : (saved && validRange({ ...saved, [tpKey]: v }) ? `Jam di luar batas project (${P.startTime || '00:00'} – ${P.endTime || '23:59'} di hari batas).` : (tpKey === 'endTime' ? 'Jam selesai harus setelah jam mulai.' : 'Jam mulai harus sebelum jam selesai.'));
        R('presets').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === v));
    }
    [[colH, 24, true], [colM, 60, false]].forEach(([col, n, isH]) => {
        for (let i = 0; i < n; i++) { const d = mk('div', 'tp-it', pad2(i)); d.dataset.i = i; col.appendChild(d); }
        col.addEventListener('click', (e) => { const it = e.target.closest('.tp-it'); if (it) go(col, +it.dataset.i, true); });
        col.addEventListener('scroll', () => { if (!col._raf) col._raf = requestAnimationFrame(() => { col._raf = 0; onScroll(col, isH); }); }, { passive: true });
    });
    TP_PRESETS.forEach(t => {
        const b = mk('button', null, t); b.type = 'button'; b.dataset.t = t;
        b.onclick = () => { const [h, m] = t.split(':').map(Number); go(colH, h, true); go(colM, m, true); };
        R('presets').appendChild(b);
    });
    function openTP(key) {
        const t = task(), saved = t && t.range; if (!saved) return;
        if (tpOpen() && tpKey === key) { closeTP(); return; }
        const prev = tpKey; tpKey = key;
        if (prev && prev !== key) paintChips(saved);
        const [h, m] = (saved[key] || (key === 'startTime' ? (curRange().startTime || '09:00') : (curRange().endTime || '17:00'))).split(':').map(Number);
        tpH = h; tpM = m;
        chips().forEach(c => c.classList.toggle('active', c.dataset.k === key));
        R('tp').classList.add('open');
        requestAnimationFrame(() => { colH._on = colM._on = null; go(colH, h, false); go(colM, m, false); mark(colH, h); mark(colM, m); tpUpdate(); place(); });
    }
    function closeTP() {
        const was = tpOpen(); R('tp').classList.remove('open'); tpKey = null;
        chips().forEach(c => c.classList.remove('active'));
        if (was) { const t = task(); paintChips(t && t.range); }
    }
    function paintChips(saved) {
        if (!saved && tpOpen()) closeTP();
        chips().forEach(b => {
            const k = b.dataset.k; b.disabled = !saved;
            if (tpOpen() && tpKey === k) return;
            const v = saved && saved[k]; b.classList.toggle('set', !!v); b.querySelector('.tp-val').textContent = v || '--:--';
        });
        A('timeclr').style.display = hasTime(saved) ? '' : 'none';
    }
    chips().forEach(c => c.addEventListener('click', () => openTP(c.dataset.k)));

    A('prev').onclick = () => step(-1); A('next').onclick = () => step(1);
    A('today').onclick = () => { const t = todayStr(), P = lim(), d = dayOk(t) ? t : (P ? P.start : t); calY = +d.slice(0, 4); calM = +d.slice(5, 7) - 1; build(); };
    A('clear').onclick = clearRange;
    A('timeclr').onclick = () => { const t = task(); if (!t || !t.range) return; t.range = { start: t.range.start, end: t.range.end }; commit(); };
    A('tpcancel').onclick = closeTP;
    A('tpclear').onclick = () => { const k = tpKey; closeTP(); if (k) setTime(k, ''); };
    A('tpok').onclick = () => { if (A('tpok').disabled || !tpKey) return; const k = tpKey, v = hhmm(tpH, tpM); closeTP(); setTime(k, v); };
    R('tp').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); A('tpok').click(); } });

    document.addEventListener('pointerdown', (e) => { if (isOpen() && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.tr-btn'))) close(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); if (tpOpen()) closeTP(); else close(); } }, true);
    window.addEventListener('resize', () => { if (isOpen() && anchor) place(); });
    setInterval(sync, 60000);
    window.addEventListener('focus', sync);
    return { sync, close };
})();
window.TR = TR;


/**
 * ==========================================================
 * [TAGS MANAGER WINDOW] panel kelola tag sebagai window (gaya window detail task)
 * ==========================================================
 */
let tagWin = null;
/* Window Tag & Kalender tidak boleh masuk ke bawah notch: bila bertumpuk secara horizontal, window ditahan di bawah tepi notch (tabrakan). */
function winAvoidNotch(root) {
    const nt = document.getElementById('notch'); if (!root || !nt) return;
    const sh = nt.querySelector('.nt-shell'), ln = nt.querySelector('.nt-line');
    const a = (sh || nt).getBoundingClientRect(), b = ln ? ln.getBoundingClientRect() : a;
    const nl = a.left, nr = a.right, nb = Math.max(a.bottom, b.bottom) + 6;
    const r = root.getBoundingClientRect();
    if (r.right > nl && r.left < nr && r.top < nb) root.style.top = Math.round(nb) + 'px';
}
window.winAvoidNotch = winAvoidNotch;
const tagWinOpen = () => !!tagWin && tagWin.style.display !== 'none';
function buildTagWin() {
    const root = document.createElement('div'); root.className = 'task-win tag-win'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Tag');
    const bar = document.createElement('div'); bar.className = 'tw-bar'; bar.innerHTML = '<span class="tw-dots"></span>';
    const body = document.createElement('div'); body.className = 'tw-body modal';
    const head = document.createElement('div'); head.className = 'm-head';
    head.innerHTML = '<div class="tag-win-title">Tag</div><button class="x-btn" type="button" title="Tutup" aria-label="Tutup">✕</button>';
    body.append(head, $('tagList'), $('tagPop').querySelector('.tg-new'), $('tagPop').querySelector('.tg-hint'));
    root.append(bar, body);
    const W = Math.min(340, innerWidth - 24), H = Math.min(460, innerHeight - 80);
    root.style.width = W + 'px'; root.style.height = H + 'px';
    root.style.left = Math.max(6, Math.round((innerWidth - W) / 2) + 60) + 'px'; root.style.top = '90px';
    document.body.appendChild(root);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const drag = (e, h) => {
        if (e.button !== 0) return;
        const r = root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
        h.setPointerCapture(e.pointerId); root.classList.add('moving');
        const mv = (ev) => { root.style.left = clamp(r.left + ev.clientX - sx, 80 - r.width, innerWidth - 80) + 'px'; root.style.top = clamp(r.top + ev.clientY - sy, 0, innerHeight - 40) + 'px'; winAvoidNotch(root); };
        const up = () => { root.classList.remove('moving'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
        h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    };
    bar.addEventListener('pointerdown', (e) => drag(e, bar));
    head.addEventListener('pointerdown', (e) => { if (e.target === head || e.target.classList.contains('tag-win-title')) drag(e, head); });
    head.querySelector('.x-btn').addEventListener('click', closeTagWin);
    root.addEventListener('pointerdown', () => { try { WinZ.raise(root); } catch (_) { /* abaikan */ } }, true);
    root.addEventListener('click', (e) => e.stopPropagation());
    return root;
}
function openTagWin() {
    if (!activeProjectId) return;
    if (!tagWin) tagWin = buildTagWin();
    tagWin.style.display = '';
    winAvoidNotch(tagWin);
    try { WinZ.raise(tagWin); } catch (_) { /* abaikan */ }
    paintTagPop();
    setTimeout(() => { const i = $('tagName'); if (i) i.focus(); }, 30);
}
function closeTagWin() {
    if (!tagWin) return;
    try { closeColorPop(); } catch (_) { /* abaikan */ }
    tagWin.style.display = 'none';
}
function toggleTagWin() { if (tagWinOpen()) closeTagWin(); else openTagWin(); }

/**
 * ==========================================================
 * [NOTCH] hari / tanggal / jam + garis deadline; hover = tombol Documents, Flowchart, File Container, Deadline, Tag, Arsip
 * ==========================================================
 */
(function () {
    const sv = (p) => '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
    const BTNS = [
        { id: 'notesBtn', label: 'Documents', ico: sv('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>'), cnt: () => (document.querySelector('#notesBtn .nb-count') || {}).textContent },
        { id: 'flowBtn', label: 'Flowchart', ico: sv('<path d="M4 3h6v6H4zM14 15h6v6h-6zM7 9v3a3 3 0 0 0 3 3h4"/>'), cnt: () => (document.querySelector('#flowBtn .fb-count') || {}).textContent },
        { id: 'fileBtn', label: 'File Container', ico: sv('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'), cnt: () => (document.querySelector('#fileBtn .fcn-btn-count') || {}).textContent },
        { id: 'rangeBtn', label: 'Deadline', ico: sv('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>') },
        { id: 'tagBtn', label: 'Tag', ico: sv('<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/>'), cnt: () => (typeof projTags === 'function' && activeProjectId) ? String(projTags().length) : '' },
        { id: 'archiveBtn', label: 'Arsip', ico: sv('<path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4"/>'), cnt: () => (document.getElementById('archiveCount') || {}).textContent, lbl: () => (document.getElementById('archiveLbl') || {}).textContent }
    ];
    const nt = document.createElement('div'); nt.id = 'notch';
    nt.innerHTML = '<div class="nt-shell"><div class="nt-main" translate="no"><span class="nt-day"></span><span class="nt-date"></span><span class="nt-time"></span></div>' +
        '<div class="nt-expand"><div><div class="nt-info" translate="no"></div><div class="nt-btns"></div></div></div></div>' +
        '<div class="nt-line empty"><i class="nt-fill"></i><i class="nt-now"></i></div>';
    document.body.appendChild(nt);
    const boxB = nt.querySelector('.nt-btns'), els = {};
    BTNS.forEach((d) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'nt-b';
        b.innerHTML = d.ico + '<span class="nt-l">' + d.label + '</span><span class="nt-c" translate="no"></span>';
        b.addEventListener('click', (e) => { e.stopPropagation(); const t = document.getElementById(d.id); if (t) t.click(); });
        boxB.appendChild(b); els[d.id] = b;
    });
    const live = () => !!activeProjectId && workspace.style.display !== 'none';
    function sync() {
        const on = live();
        BTNS.forEach((d) => {
            const b = els[d.id]; b.disabled = !on;
            const c = d.cnt ? d.cnt() : ''; b.querySelector('.nt-c').textContent = (on && c && c !== '0') ? c : '';
            if (d.lbl && d.lbl()) b.querySelector('.nt-l').textContent = d.lbl();
        });
    }
    nt.addEventListener('mouseenter', sync);
    setInterval(() => { if (nt.matches(':hover')) sync(); }, 700);
    const day = nt.querySelector('.nt-day'), dat = nt.querySelector('.nt-date'), tim = nt.querySelector('.nt-time');
    function clock() {
        const d = new Date(), loc = (window.I18N && window.I18N.lang === 'en') ? 'en-US' : 'id-ID';
        const a = d.toLocaleDateString(loc, { weekday: 'long' }), b = d.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }), c = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
        if (day.textContent !== a) day.textContent = a;
        if (dat.textContent !== b) dat.textContent = b;
        if (tim.textContent !== c) tim.textContent = c;
    }
    clock(); setInterval(clock, 1000);
    document.addEventListener('i18n:changed', clock);
    window.addEventListener('focus', () => { clock(); sync(); try { paintNotchRange(); } catch (_) { /* abaikan */ } });
    window.paintNotchRange = function () {
        const line = nt.querySelector('.nt-line'), info = nt.querySelector('.nt-info'), fill = line.querySelector('.nt-fill'), now = line.querySelector('.nt-now');
        line.classList.remove('st-before', 'st-run', 'st-over', 'empty');
        const r = activeProjectId ? curRange() : null;
        if (!r) { line.classList.add('empty'); fill.style.width = '0%'; now.style.left = '0%'; info.textContent = I18N.t('Belum ada deadline'); line.title = ''; return; }
        const inf = rangeInfo(r);
        line.classList.add('st-' + inf.state);
        fill.style.width = inf.pct + '%'; now.style.left = inf.pct + '%';
        info.textContent = withTime(fmtShort(r.start), r.startTime) + ' – ' + withTime(fmtShort(r.end), r.endTime) + ' · ' + I18N.t(inf.text);
        line.title = info.textContent;
    };
    sync(); paintNotchRange();
})();


/**
 * ==========================================================
 * [FOKUS TIMER] Timer Kerja & Timer Istirahat di notch
 * - Label di kanan jam: "- Mode Fokus" / "- Mode Kerja" / "- Istirahat"
 * - Klik biasa = mulai (verifikasi ketik nama mode + jam berakhir), klik kanan = edit durasi
 * - Mode Kerja tidak bisa dihentikan; Istirahat maks 1 jam, bisa dihentikan (verifikasi mode + jam sekarang)
 * - Saat Istirahat: Documents, Flowchart, File Container, dan task = read only
 * ==========================================================
 */
(function () {
    const nt = document.getElementById('notch'); if (!nt) return;
    const T = (s) => (window.I18N && typeof I18N.t === 'function') ? I18N.t(s) : s;
    const LS = 'pmFokusTimer.v1';
    const MODE = {
        work: { name: 'mode kerja', label: 'Mode Kerja', btn: 'Kerja', title: 'Timer Kerja', max: 720 },
        rest: { name: 'istirahat', label: 'Istirahat', btn: 'Istirahat', title: 'Timer Istirahat', max: 60 }
    };
    const DEF = { work: { kind: 'dur', min: 60, until: '17:00' }, rest: { kind: 'dur', min: 30, until: '' } };
    let S = { mode: null, end: 0, cfg: { work: Object.assign({}, DEF.work), rest: Object.assign({}, DEF.rest) } };
    try {
        const raw = JSON.parse(localStorage.getItem(LS) || 'null');
        if (raw && typeof raw === 'object') {
            S.mode = (raw.mode === 'work' || raw.mode === 'rest') ? raw.mode : null;
            S.end = +raw.end || 0;
            if (raw.cfg) { Object.assign(S.cfg.work, raw.cfg.work || {}); Object.assign(S.cfg.rest, raw.cfg.rest || {}); }
        }
    } catch (_) { /* abaikan */ }
    if (S.mode && S.end <= Date.now()) { S.mode = null; S.end = 0; }
    const save = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (_) { /* abaikan */ } };
    const hhmm = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
    const toast = (m) => { try { if (typeof updateStatus === 'function') updateStatus(m); } catch (_) { /* abaikan */ } };
    const fmtLeft = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(x); };
    const cfgText = (k) => { const c = S.cfg[k]; if (c.kind === 'until') return '→' + (c.until || '--:--'); const m = +c.min || 0; return (m % 60 === 0 && m >= 60) ? (m / 60) + 'j' : m + 'm'; };

    /* ---------- tombol di notch (section paling kanan) ---------- */
    const sv = (p) => '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
    const ICO = {
        work: sv('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>'),
        rest: sv('<path d="M17 8h1a3 3 0 0 1 0 6h-1M3 8h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM7 2v3M11 2v3"/>')
    };
    const boxB = nt.querySelector('.nt-btns');
    const sep = document.createElement('i'); sep.className = 'nt-sep'; boxB.appendChild(sep);
    const fb = {};
    ['work', 'rest'].forEach((k) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'nt-b fm-b'; b.dataset.fm = k;
        b.innerHTML = ICO[k] + '<span class="nt-l">' + T(MODE[k].btn) + '</span><span class="nt-c" translate="no"></span>';
        b.addEventListener('click', (e) => { e.stopPropagation(); onBtn(k, false); });
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); onBtn(k, true); });
        boxB.appendChild(b); fb[k] = b;
    });
    const main = nt.querySelector('.nt-main');
    const lab = document.createElement('span'); lab.className = 'nt-mode'; lab.setAttribute('translate', 'no'); main.appendChild(lab);

    function paint() {
        const m = S.mode, left = m ? S.end - Date.now() : 0;
        const txt = !m ? '- ' + T('Mode Fokus') : '- ' + T(MODE[m].label) + ' ' + fmtLeft(left);
        if (lab.textContent !== txt) lab.textContent = txt;
        lab.dataset.m = m || '';
        lab.title = m ? T('Berakhir pukul') + ' ' + hhmm(S.end) : '';
        ['work', 'rest'].forEach((k) => {
            const b = fb[k], on = !m || m === k;
            b.classList.toggle('fm-off', !on); b.classList.toggle('fm-run', m === k);
            b.querySelector('.nt-c').textContent = m === k ? hhmm(S.end) : cfgText(k);
            b.title = m === k ? T('Klik untuk menghentikan (perlu verifikasi)') : (on ? T('Klik: mulai · Klik kanan: atur') : T('Terkunci selama timer berjalan'));
        });
    }
    function tick() {
        if (S.mode && Date.now() >= S.end) {
            const was = S.mode; S.mode = null; S.end = 0; save(); applyRO(false); closeWin();
            toast(T(MODE[was].label) + ' ' + T('selesai'));
            notifyEnd(was);
        }
        paint();
        if (win && win.dataset.kind === 'stop') refreshTarget();
    }
    setInterval(tick, 1000);

    /* ---------- notifikasi saat timer selesai ---------- */
    let alertEl = null;
    function beep() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext, c = new AC();
            [0, 0.3, 0.6].forEach((t) => {
                const o = c.createOscillator(), g = c.createGain(), a = c.currentTime + t;
                o.frequency.value = 880; g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(0.2, a + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, a + 0.24);
                o.connect(g); g.connect(c.destination); o.start(a); o.stop(a + 0.26);
            });
            setTimeout(() => { try { c.close(); } catch (_) { /* abaikan */ } }, 1500);
        } catch (_) { /* abaikan */ }
    }
    async function nativeNotify(title, body) {
        try {
            const N = window.__TAURI__ && window.__TAURI__.notification;
            if (N) {
                let ok = await N.isPermissionGranted();
                if (!ok) ok = (await N.requestPermission()) === 'granted';
                if (ok) { N.sendNotification({ title: title, body: body }); return; }
            }
            if ('Notification' in window) {
                if (Notification.permission === 'default') await Notification.requestPermission();
                if (Notification.permission === 'granted') new Notification(title, { body: body });
            }
        } catch (_) { /* abaikan */ }
    }
    function notifyEnd(was) {
        const title = was === 'work' ? T('Mode Kerja selesai') : T('Istirahat selesai');
        const body = was === 'work' ? T('Waktu kerja habis. Saatnya istirahat sebentar.') : T('Waktu istirahat habis. Ayo kembali bekerja.');
        beep(); nativeNotify(title, body);
        if (alertEl) alertEl.remove();
        const w = document.createElement('div'); w.className = 'fm-ov fm-alert';
        w.innerHTML = '<div class="fm-win fm-alertbox" role="alertdialog" aria-modal="true"><div class="fm-bell">🔔</div><b class="fm-at"></b><p class="fm-p fm-ab"></p><div class="fm-foot"><button type="button" class="fm-btn fm-ok"></button></div></div>';
        w.querySelector('.fm-at').textContent = title; w.querySelector('.fm-ab').textContent = body; w.querySelector('.fm-ok').textContent = 'OK';
        const close = () => { w.remove(); if (alertEl === w) alertEl = null; };
        w.querySelector('.fm-ok').addEventListener('click', close);
        document.body.appendChild(w); alertEl = w;
        setTimeout(() => { const b = w.querySelector('.fm-ok'); if (b) b.focus(); }, 30);
    }

    /* ---------- hitung waktu berakhir ---------- */
    function calcEnd(k) {
        const c = S.cfg[k], now = Date.now(); let end;
        if (c.kind === 'until') {
            const m = /^(\d{1,2}):(\d{2})$/.exec(c.until || ''); if (!m) return { err: 'Isi jam berakhir dulu.' };
            const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); end = d.getTime();
            if (end <= now + 30000) return { err: 'Jam berakhir sudah lewat.' };
        } else {
            const mn = Math.round(+c.min); if (!(mn >= 1)) return { err: 'Durasi minimal 1 menit.' };
            end = now + mn * 60000;
        }
        if (end - now > MODE[k].max * 60000 + 1000) return { err: k === 'rest' ? 'Istirahat maksimal 1 jam.' : 'Durasi kerja terlalu panjang.' };
        return { end: end };
    }

    /* ---------- window standar ---------- */
    let win = null, winCtx = null;
    function closeWin() { if (win) { win.remove(); win = null; winCtx = null; } }
    function mkWin(kind, k, bodyHtml, okLabel) {
        closeWin();
        const w = document.createElement('div'); w.className = 'fm-ov'; w.dataset.kind = kind;
        w.innerHTML = '<div class="fm-win" role="dialog" aria-modal="true"><div class="fm-head"><b></b><button type="button" class="fm-x" aria-label="Tutup">✕</button></div><div class="fm-body"></div><div class="fm-foot"><button type="button" class="fm-btn fm-cancel"></button><button type="button" class="fm-btn fm-ok"></button></div></div>';
        w.querySelector('.fm-head b').textContent = T(MODE[k].title) + (kind === 'edit' ? ' · ' + T('Atur') : '');
        w.querySelector('.fm-body').innerHTML = bodyHtml;
        w.querySelector('.fm-cancel').textContent = T('Batal');
        w.querySelector('.fm-ok').textContent = okLabel;
        w.addEventListener('mousedown', (e) => { if (e.target === w) closeWin(); });
        w.querySelector('.fm-x').addEventListener('click', closeWin);
        w.querySelector('.fm-cancel').addEventListener('click', closeWin);
        document.body.appendChild(w); win = w; winCtx = { kind: kind, k: k };
        return w;
    }
    document.addEventListener('keydown', (e) => { if (win && e.key === 'Escape') { e.stopPropagation(); closeWin(); } }, true);

    function onBtn(k, edit) {
        const m = S.mode;
        if (m === k) { if (!edit) openStop(k); return; }
        if (m) { toast(m === 'work' ? T('Mode Kerja sedang berjalan — hentikan dulu untuk pindah mode.') : T('Sedang istirahat — hentikan istirahat dulu.')); return; }
        if (edit) openEdit(k); else openStart(k);
    }

    /* ----- mulai: ketik nama mode + jam berakhir ----- */
    function openStart(k) {
        const r = calcEnd(k);
        if (r.err) { toast(T(r.err)); openEdit(k); return; }
        const w = mkWin('start', k,
            '<p class="fm-p">' + T('Timer berakhir pukul') + ' <b>' + hhmm(r.end) + '</b>. ' + T('Menghentikannya di tengah jalan perlu verifikasi.') + '</p>' +
            '<p class="fm-p">' + T('Ketik teks berikut untuk memulai:') + '</p><div class="fm-target" id="fmTarget"></div>' +
            '<input class="fm-in" id="fmVerify" type="text" autocomplete="off" spellcheck="false"><div class="fm-err" id="fmErr"></div>', T('Mulai'));
        const tg = w.querySelector('#fmTarget'), inp = w.querySelector('#fmVerify'), err = w.querySelector('#fmErr');
        const want = (e) => MODE[k].name + ' ' + hhmm(e);
        tg.textContent = want(r.end); inp.placeholder = want(r.end);
        const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
        const go = () => {
            const rr = calcEnd(k);
            if (rr.err) { err.textContent = T(rr.err); return; }
            if (norm(inp.value) !== want(rr.end)) {
                err.textContent = T('Teks tidak cocok.'); tg.textContent = want(rr.end); inp.placeholder = want(rr.end); return;
            }
            S.mode = k; S.end = rr.end; save(); closeWin(); applyRO(k === 'rest'); paint();
            toast(T(MODE[k].label) + ' ' + T('dimulai, berakhir pukul') + ' ' + hhmm(rr.end));
        };
        w.querySelector('.fm-ok').addEventListener('click', go);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        inp.addEventListener('paste', (e) => e.preventDefault());
        setTimeout(() => inp.focus(), 30);
    }

    /* ----- stop istirahat: ketik mode + jam sekarang ----- */
    function nowWant(k, off) { return MODE[k].name + ' ' + hhmm(Date.now() - (off || 0) * 60000); }
    function refreshTarget() { const tg = win && win.querySelector('#fmTarget'); if (tg && winCtx) { tg.textContent = nowWant(winCtx.k, 0); const i = win.querySelector('#fmVerify'); if (i) i.placeholder = nowWant(winCtx.k, 0); } }
    function openStop(k) {
        const w = mkWin('stop', k,
            '<p class="fm-p">' + T('Hentikan') + ' ' + T(MODE[k].label) + ' ' + T('sekarang?') + (k === 'rest' ? ' ' + T('Mode edit akan kembali terbuka.') : '') + '</p>' +
            '<p class="fm-p">' + T('Ketik nama mode + jam sekarang:') + '</p><div class="fm-target" id="fmTarget"></div>' +
            '<input class="fm-in" id="fmVerify" type="text" autocomplete="off" spellcheck="false"><div class="fm-err" id="fmErr"></div>', T('Hentikan'));
        const inp = w.querySelector('#fmVerify'), err = w.querySelector('#fmErr');
        refreshTarget();
        const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
        const go = () => {
            const v = norm(inp.value);
            if (v !== nowWant(k, 0) && v !== nowWant(k, 1)) { err.textContent = T('Teks tidak cocok dengan jam sekarang.'); refreshTarget(); return; }
            S.mode = null; S.end = 0; save(); closeWin(); applyRO(false); paint(); toast(T(MODE[k].label) + ' ' + T('dihentikan.'));
        };
        w.querySelector('.fm-ok').addEventListener('click', go);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        inp.addEventListener('paste', (e) => e.preventDefault());
        setTimeout(() => inp.focus(), 30);
    }

    /* ----- edit: 1 jam / 2 jam / custom / sampai jam ----- */
    function openEdit(k) {
        const c = Object.assign({}, S.cfg[k]), mx = MODE[k].max;
        const chips = k === 'rest' ? [['30', '30 menit'], ['60', '1 jam']] : [['60', '1 jam'], ['120', '2 jam']];
        const w = mkWin('edit', k,
            '<div class="fm-chips">' + chips.map((x) => '<button type="button" class="fm-chip" data-v="' + x[0] + '">' + T(x[1]) + '</button>').join('') +
            '<button type="button" class="fm-chip" data-v="custom">Custom</button><button type="button" class="fm-chip" data-v="until">' + T('Sampai jam') + '</button></div>' +
            '<div class="fm-row" id="fmRowCustom"><label>' + T('Durasi (menit)') + '</label><input class="fm-in" id="fmMin" type="number" min="1" max="' + mx + '" step="1"></div>' +
            '<div class="fm-row" id="fmRowUntil"><label>' + T('Berakhir pukul') + ' <b id="fmUntilVal"></b></label><div class="fm-tp"><div class="fm-col" id="fmColH"></div><i class="fm-colon">:</i><div class="fm-col" id="fmColM"></div></div></div>' +
            (k === 'rest' ? '<p class="fm-p fm-note">' + T('Istirahat maksimal 1 jam.') + '</p>' : '') + '<div class="fm-err" id="fmErr"></div>', T('Simpan'));
        const rc = w.querySelector('#fmRowCustom'), ru = w.querySelector('#fmRowUntil'), inMin = w.querySelector('#fmMin'), err = w.querySelector('#fmErr');
        inMin.value = c.min || '';
        const um = /^(\d{1,2}):(\d{2})$/.exec(c.until || ''), d0 = new Date(Date.now() + 3600000);
        let uh = um ? Math.min(23, +um[1]) : d0.getHours(), uk = um ? Math.min(59, +um[2]) : d0.getMinutes();
        const colH = w.querySelector('#fmColH'), colM = w.querySelector('#fmColM'), uv = w.querySelector('#fmUntilVal');
        const mkCol = (col, n, get, set) => {
            for (let i = 0; i < n; i++) { const b = document.createElement('button'); b.type = 'button'; b.className = 'fm-cell'; b.textContent = pad2(i); b.addEventListener('click', () => { set(i); paintTp(false); }); col.appendChild(b); }
        };
        const paintTp = (center) => {
            uv.textContent = pad2(uh) + ':' + pad2(uk);
            [[colH, uh], [colM, uk]].forEach((x) => {
                Array.from(x[0].children).forEach((b, i) => b.classList.toggle('on', i === x[1]));
                if (center) { const b = x[0].children[x[1]]; if (b) x[0].scrollTop = b.offsetTop - x[0].clientHeight / 2 + b.offsetHeight / 2; }
            });
        };
        mkCol(colH, 24, null, (v) => { uh = v; }); mkCol(colM, 60, null, (v) => { uk = v; });
        let sel = c.kind === 'until' ? 'until' : (chips.some((x) => +x[0] === +c.min) ? String(c.min) : 'custom');
        const draw = () => {
            w.querySelectorAll('.fm-chip').forEach((b) => b.classList.toggle('on', b.dataset.v === sel));
            rc.style.display = sel === 'custom' ? '' : 'none'; ru.style.display = sel === 'until' ? '' : 'none'; err.textContent = '';
            if (sel === 'until') paintTp(true);
        };
        w.querySelectorAll('.fm-chip').forEach((b) => b.addEventListener('click', () => { sel = b.dataset.v; draw(); }));
        draw();
        w.querySelector('.fm-ok').addEventListener('click', () => {
            const n = Object.assign({}, c);
            if (sel === 'until') {
                n.kind = 'until'; n.until = pad2(uh) + ':' + pad2(uk);
            } else {
                const mn = sel === 'custom' ? Math.round(+inMin.value) : +sel;
                if (!(mn >= 1)) { err.textContent = T('Durasi minimal 1 menit.'); return; }
                if (mn > mx) { err.textContent = k === 'rest' ? T('Istirahat maksimal 1 jam.') : T('Durasi kerja terlalu panjang.'); return; }
                n.kind = 'dur'; n.min = mn;
            }
            S.cfg[k] = n; save(); closeWin(); paint();
        });
    }

    /* ==========================================================
     * READ-ONLY saat Istirahat: Documents, Flowchart, File Container, task
     * ========================================================== */
    const SCOPE = '#boards,#taskInput,#clearDoneBtn,#nodeOverlay,.task-win,.std-win,#nwLinkOverlay,#fcLinkOverlay,#fcTaskImport,.fcn-overlay';
    const RO = { on: false, obs: null, last: 0 };
    const ALLOW = /salin|copy|tutup|close|minimize|perbesar|kecilkan|sembunyikan|tampilkan|zoom|esc\)/;
    const BLOCK = /hapus|delete|remove|baru|\bnew\b|tambah|\badd\b|import|export|rename|ubah|edit|simpan|save|archive|arsip|link|tautkan|detach|upload|undo|redo|duplic|pindah|move|clear|fmt\(|task|node|connect|layout|rapikan|align|warna|color|bold|italic|underline|paste|tempel|restore|selesai|done|complete|t-adv|doconfirm|askconfirm|🗑|^\s*\+/;
    const NEVER = 'input[type=checkbox],input[type=radio],input[type=file],select,[data-act],[data-q],.t-adv';
    const inScope = (t) => !!(t && t.closest && t.closest(SCOPE));
    function hint() { const n = Date.now(); if (n - RO.last < 1800) return; RO.last = n; toast(T('Mode istirahat: hanya bisa dilihat, tidak bisa diubah.')); }
    function kill(e) { e.preventDefault(); e.stopImmediatePropagation(); hint(); }
    function sigOf(el) {
        return ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('onclick') || '') + ' ' + (el.textContent || '').slice(0, 40)).toLowerCase();
    }
    function blocked(el) {
        if (el.matches(NEVER)) return true;
        if (el.tagName === 'LABEL') return !!(el.htmlFor || el.querySelector(NEVER));
        const s = sigOf(el);
        if (ALLOW.test(s) && !/detach|hapus|delete|export/.test(s)) return false;
        return BLOCK.test(s);
    }
    function lockNode(root) {
        if (!root || root.nodeType !== 1) return;
        const sel = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]),textarea';
        const list = Array.from(root.querySelectorAll(sel + ',[contenteditable="true"],[contenteditable=""]'));
        if (root.matches && root.matches(sel + ',[contenteditable="true"],[contenteditable=""]')) list.push(root);
        list.forEach((x) => {
            if (x.hasAttribute('contenteditable') && x.getAttribute('contenteditable') !== 'false') { x.setAttribute('data-fm-ce', x.getAttribute('contenteditable') || ''); x.setAttribute('contenteditable', 'false'); }
            else if (x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') { if (!x.readOnly) { x.readOnly = true; x.setAttribute('data-fm-ro', '1'); } }
        });
    }
    function applyRO(on) {
        RO.on = !!on; document.documentElement.classList.toggle('fm-rest', RO.on);
        if (RO.obs) { RO.obs.disconnect(); RO.obs = null; }
        if (RO.on) {
            document.querySelectorAll(SCOPE).forEach(lockNode);
            RO.obs = new MutationObserver((muts) => {
                muts.forEach((m) => {
                    if (m.type === 'attributes') { const t = m.target; if (t.getAttribute('contenteditable') === 'true' && inScope(t)) lockNode(t); return; }
                    m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (inScope(n) || (n.querySelector && n.querySelector(SCOPE))) { if (inScope(n)) lockNode(n); else n.querySelectorAll(SCOPE).forEach(lockNode); } });
                });
            });
            RO.obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['contenteditable'] });
        } else {
            document.querySelectorAll('[data-fm-ce]').forEach((x) => { const v = x.getAttribute('data-fm-ce'); x.setAttribute('contenteditable', v === '' ? 'true' : v); x.removeAttribute('data-fm-ce'); });
            document.querySelectorAll('[data-fm-ro]').forEach((x) => { x.readOnly = false; x.removeAttribute('data-fm-ro'); });
        }
    }
    const G = (type, fn) => window.addEventListener(type, (e) => { if (RO.on) fn(e); }, true);
    G('click', (e) => {
        const t = e.target; if (!inScope(t)) return;
        const b = t.closest('button,[role=button],label,[data-act],[data-q],select,.t-adv,input[type=checkbox],input[type=radio],input[type=file]');
        if (b && inScope(b) && blocked(b)) kill(e);
    });
    ['dblclick', 'contextmenu', 'drop', 'dragstart', 'paste', 'cut'].forEach((tp) => G(tp, (e) => { if (inScope(e.target)) kill(e); }));
    G('beforeinput', (e) => { if (inScope(e.target)) { e.preventDefault(); hint(); } });
    ['pointerdown', 'mousedown'].forEach((tp) => G(tp, (e) => {
        const t = e.target; if (!inScope(t) || !t.closest) return;
        if (t.closest('.fc-node,.fc-pt,.fc-seg-hit,.fc-label,.fc-node-ed,.fc-node-zoom') && !t.closest('.fc-ui')) { e.stopImmediatePropagation(); }
    }));
    const NAV = /^(Escape|Tab|Arrow(Up|Down|Left|Right)|Page(Up|Down)|Home|End|Shift|Control|Alt|Meta|F\d+)$/;
    G('keydown', (e) => {
        const t = e.target, ed = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if (ed && !inScope(t)) return;
        if (win && win.contains(t)) return;
        if (NAV.test(e.key)) return;
        if ((e.ctrlKey || e.metaKey) && /^[acf]$/i.test(e.key)) return;
        if (inScope(t) || /^(Delete|Backspace)$/.test(e.key) || ((e.ctrlKey || e.metaKey) && /^[xvzydg]$/i.test(e.key))) kill(e);
    });

    if (S.mode === 'rest') applyRO(true);
    paint();
})();
