/* ==========================================================================
   PEMSTD BOARD — Flowchart Window (Tauri + Rust backend)
   - Node memakai editor rich-text + paste gambar langsung (seperti New Task),
     klik node = edit langsung di canvas tanpa panel detail.
   - Hanya mendukung asset Gambar (tanpa Video, Audio, Group, maupun Documents).
   - Export PNG otomatis tersimpan ke File Container › exports.
   ========================================================================== */
const FC = (() => {
    'use strict';

    const CFG = {
        NODE_W: 214,
        NODE_MIN_H: 48,
        HOLD_LINK_MS: 380,
        HOLD_POINT_DEL_MS: 550,
        HOLD_SELECT_MS: 520,
        SLOP_MOUSE: 5,
        SLOP_TOUCH: 10,
        DBL_MS: 330,
        DBL_DIST: 30,
        Z_MIN: 0.12,
        Z_MAX: 3,
        HIST_MAX: 60,
        FLOW_DIR: 'flowchart',
        CALM_ZOOM: 0.3,
        CALM_EDGES: 120,
        LABEL_MAX: 62,
        PASTE_OFFSET: 36
    };

    const SVGNS = 'http://www.w3.org/2000/svg';
    const TASK_ST = { today: 'On Progress', available: 'Tersedia', completed: 'Selesai', archived: 'Arsip' };
    const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

    const $ = (id) => document.getElementById(id);
    const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const f1 = (n) => Math.round(n * 10) / 10;
    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tr = (str) => (window.I18N ? window.I18N.t(str) : str);
    const status = (m) => { if (typeof updateStatus === 'function') updateStatus(m); };
    const hasProject = () => typeof activeDir !== 'undefined' && !!activeDir;
    const narrow = () => window.matchMedia('(max-width:700px)').matches;
    const isImageFile = (f) => !!f && ((f.type && /^image\//i.test(f.type)) || IMAGE_EXT_RE.test(f.name || ''));
    const sameId = (a, b) => a != null && b != null && String(a) === String(b);
    const svgEl = (tag, attrs = {}) => {
        const el = document.createElementNS(SVGNS, tag);
        for (const k in attrs) el.setAttribute(k, attrs[k]);
        return el;
    };

    /* --------------------------------------------------------
     * STATE INTERNAL
     * -------------------------------------------------------- */
    let flows = [];
    let activeId = null;
    let projectDir = null;
    let saveTimer = null;
    let legacyPending = null;
    const dirty = new Set();
    const gone = new Set();
    let saveChain = Promise.resolve();
    let projT = null;

    let nmap = new Map();
    let emap = new Map();
    const nodeEls = new Map();
    const edgeEls = new Map();
    const ptEls = new Map();
    const lblEls = new Map();
    const sizes = new Map();
    const relUrlCache = new Map(); // cache object URL untuk legacy image asset

    const emptySel = () => ({ nodes: new Set(), edges: new Set(), pts: new Map() });
    let sel = emptySel();
    let moveMode = false;
    let clip = null;
    let pasteN = 0;
    let hist = { undo: [], redo: [] };

    let editId = null;
    let editSnap = null;
    let quick = null;
    let labelEd = null;
    let tempLine = null;
    let pvDead = false;
    let pvUrl = null;
    let confirmResolve = null;
    let confirmName = '';
    let tiN = 0;

    let detId = null;
    let detWin = null;
    let detPh = null;
    let fcFocused = false;

    const ptrs = new Map();
    let pinchState = null;
    let lastTap = null;
    let selAnchor = null;
    let selPtrId = null;
    let selRect = null;
    let gestureOn = false;
    let wheelT = 0;
    const animDirty = new Set();
    let raf = 0;
    const rafJobs = new Set();
    let ro = null;

    let win, vp, world, gNodes, gEdges, gTemp, gPts, gLbls, miniBar, imgInput;

    /* --------------------------------------------------------
     * TEMPLATE & NORMALISASI (kompatibel data lama, tanpa group/video/audio)
     * -------------------------------------------------------- */
    const flowTemplate = (title = 'Flowchart Baru') => ({
        id: uid(), title, nodes: [], edges: [],
        view: { x: 0, y: 0, z: 1, fresh: true },
        linkedTasks: [], createdAt: Date.now(), updatedAt: Date.now()
    });
    const nodeTemplate = (x, y) => ({
        id: uid(), x, y, text: '', html: '', asset: null, locked: false, taskRef: null
    });
    const edgeTemplate = (from, to) => ({ id: uid(), from, to, points: [], labels: [''] });
    const num = (v, d = 0) => (typeof v === 'number' && isFinite(v)) ? v : d;

    function migrateLegacyNode(n) {
        let html = typeof safeTitleHtml === 'function' ? safeTitleHtml(n.html || '') : String(n.html || '');
        let text = String(n.text || '');
        const legacyTitle = String(n.title || '').trim();
        if (legacyTitle && !text) {
            const safeT = '<b>' + esc(legacyTitle) + '</b>';
            html = html ? (safeT + '<br>' + html) : safeT;
            text = typeof htmlToPlain === 'function' ? (htmlToPlain(html) || legacyTitle) : legacyTitle;
        } else if (!text && html && typeof htmlToPlain === 'function') {
            text = htmlToPlain(html) || (/<img\b/.test(html) ? 'Gambar' : '');
        }
        const asset = (n.asset && n.asset.type === 'image' && n.asset.file) ? n.asset : null;
        return {
            id: String(n.id),
            x: num(n.x),
            y: num(n.y),
            text,
            html,
            asset,
            locked: !!n.locked,
            taskRef: (n.taskRef != null && n.taskRef !== '') ? n.taskRef : null
        };
    }

    function normalizeFlow(raw) {
        const f = { ...flowTemplate(), ...raw };
        f.title = String(f.title || 'Tanpa judul');
        f.linkedTasks = Array.isArray(f.linkedTasks) ? f.linkedTasks : [];
        f.view = {
            x: num(f.view && f.view.x),
            y: num(f.view && f.view.y),
            z: clamp(num(f.view && f.view.z, 1), CFG.Z_MIN, CFG.Z_MAX),
            fresh: !!(f.view && f.view.fresh)
        };
        f.nodes = (Array.isArray(f.nodes) ? f.nodes : []).filter(n => n && n.id).map(migrateLegacyNode);
        const ids = new Set(f.nodes.map(n => n.id));
        f.edges = (Array.isArray(f.edges) ? f.edges : [])
            .filter(e => e && e.id && ids.has(e.from) && ids.has(e.to) && e.from !== e.to)
            .map(e => {
                const points = (Array.isArray(e.points) ? e.points : []).map(p => ({
                    id: String(p.id || uid()), x: num(p.x), y: num(p.y)
                }));
                const labels = Array.isArray(e.labels)
                    ? e.labels.map(l => String(l || '').slice(0, CFG.LABEL_MAX)) : [];
                while (labels.length < points.length + 1) labels.push('');
                labels.length = points.length + 1;
                return { id: String(e.id), from: e.from, to: e.to, points, labels };
            });
        delete f.groups;
        f.createdAt = num(f.createdAt, Date.now());
        f.updatedAt = num(f.updatedAt, f.createdAt);
        return f;
    }

    const cur = () => flows.find(f => f.id === activeId) || null;
    const hasSel = () => sel.nodes.size + sel.edges.size + sel.pts.size > 0;

    /* --------------------------------------------------------
     * PERSISTENCE (Rust commands: flow_load_dir / flow_save_files)
     * -------------------------------------------------------- */
    function revokeRelCache() {
        for (const p of relUrlCache.values()) {
            Promise.resolve(p).then(u => { try { URL.revokeObjectURL(u); } catch (_) { } }).catch(() => { });
        }
        relUrlCache.clear();
    }

    function loadRelAssetUrl(relPath) {
        const dir = projectDir || (typeof activeDir !== 'undefined' ? activeDir : null);
        if (!dir || !relPath) return Promise.reject(new Error('No project'));
        const key = dir + '\0' + relPath;
        let p = relUrlCache.get(key);
        if (!p) {
            p = (async () => {
                const buf = await invoke('flow_read_rel_file', { projectDir: dir, relPath });
                return URL.createObjectURL(new Blob([buf]));
            })();
            relUrlCache.set(key, p);
            p.catch(() => relUrlCache.delete(key));
        }
        return p;
    }

    function flushFiles() {
        const dir = projectDir;
        if (!dir) return saveChain;
        const ids = Array.from(dirty);
        const del = Array.from(gone);
        if (!ids.length && !del.length) return saveChain;
        const saves = ids.map(id => {
            const f = flows.find(x => x.id === id);
            return f ? { id: String(f.id), content: JSON.stringify(f) } : null;
        }).filter(Boolean);
        dirty.clear();
        gone.clear();
        saveChain = saveChain.then(async () => {
            try {
                await invoke('flow_save_files', { projectDir: dir, saves, deletes: del });
                if (legacyPending && projectDir === dir && !dirty.size) legacyPending = null;
            } catch (err) {
                console.error('[flowchart] gagal menyimpan:', err);
                if (projectDir === dir) {
                    saves.forEach(s => dirty.add(s.id));
                    del.forEach(id => gone.add(id));
                }
                status('Gagal menyimpan flowchart: ' + (err && err.message ? err.message : err));
            }
        });
        return saveChain;
    }

    function flushBefore() {
        if (editId != null) commitEdit(true);
        if (projectDir) flushFiles();
    }

    async function loadFromDir(dirPath, legacy) {
        flushBefore();
        resetRuntime();
        revokeRelCache();
        flows = []; activeId = null; projectDir = dirPath || null;
        dirty.clear(); gone.clear(); legacyPending = null;

        const seen = new Set();
        if (projectDir) {
            try {
                const list = await invoke('flow_load_dir', { projectDir });
                if (projectDir !== dirPath) return;
                (Array.isArray(list) ? list : []).forEach(raw => {
                    if (!raw || typeof raw !== 'object' || !raw.id) return;
                    const f = normalizeFlow(raw);
                    if (seen.has(f.id)) return;
                    seen.add(f.id);
                    flows.push(f);
                });
            } catch (err) {
                console.error(err);
                status('Gagal membaca folder flowchart.');
            }
            if (projectDir !== dirPath) return;
        }

        const old = Array.isArray(legacy) ? legacy.filter(x => x && x.id) : [];
        if (old.length && projectDir) {
            legacyPending = old;
            old.forEach(r => {
                const f = normalizeFlow(r);
                if (seen.has(f.id)) return;
                seen.add(f.id);
                flows.push(f);
                dirty.add(f.id);
            });
            await flushFiles();
            if (projectDir !== dirPath) return;
            if (!dirty.size) legacyPending = null;
        }

        renderList();
        showEmptyMain();
    }

    function reset() {
        if (detId) attachBack();
        flushBefore();
        resetRuntime();
        revokeRelCache();
        flows = []; activeId = null; projectDir = null;
        dirty.clear(); gone.clear(); legacyPending = null;
        renderList();
        showEmptyMain();
        closeWindow();
    }

    function flush() {
        clearTimeout(saveTimer);
        if (editId != null) commitEdit(true);
        return flushFiles();
    }

    const pendingLegacy = () => legacyPending;
    function projSave() {
        clearTimeout(projT);
        projT = setTimeout(() => { if (typeof autoSaveFile === 'function') autoSaveFile(); }, 400);
    }

    function scheduleSave() {
        const f = cur();
        if (f) {
            f.updatedAt = Date.now();
            syncLinkedTasks(f);
            dirty.add(f.id);
        }
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flushFiles, 400);
    }

    function resetRuntime() {
        clearTimeout(saveTimer);
        ptrs.forEach(p => clearTimeout(p.timer));
        ptrs.clear();
        pinchState = null; lastTap = null; selPtrId = null;
        sel = emptySel(); moveMode = false; quick = null; labelEd = null;
        editId = null; editSnap = null;
        hist = { undo: [], redo: [] };
        if (confirmResolve) { confirmResolve(false); confirmResolve = null; }
        if (miniBar) miniBar.classList.remove('open');
        if (win) {
            ['fcConfirmOverlay', 'fcQuick', 'fcLabelEdit', 'fcSelBar', 'fcMovePill', 'fcTaskImport']
                .forEach(id => { const el = $(id); if (el) el.classList.remove('open'); });
            closePreview();
        }
        clearCanvas();
    }

    /* --------------------------------------------------------
     * HISTORY (UNDO / REDO)
     * -------------------------------------------------------- */
    const snap = () => { const f = cur(); return f ? JSON.stringify({ nodes: f.nodes, edges: f.edges }) : ''; };
    function pushHistRaw(s) {
        if (!s) return;
        hist.undo.push(s);
        if (hist.undo.length > CFG.HIST_MAX) hist.undo.shift();
        hist.redo.length = 0;
        updateHistBtns();
    }
    const pushHist = () => pushHistRaw(snap());
    function restore(s) {
        const f = cur(); if (!f || !s) return;
        const o = JSON.parse(s);
        f.nodes = o.nodes || [];
        f.edges = o.edges || [];
        editId = null; editSnap = null;
        if (miniBar) miniBar.classList.remove('open');
        sel = emptySel(); moveMode = false;
        closeQuick(); closeLabelEdit(false);
        renderAll(); hideSelUI(); scheduleSave(); updateHistBtns();
    }
    function undo() { if (editId != null) commitEdit(true); if (!hist.undo.length) return; hist.redo.push(snap()); restore(hist.undo.pop()); }
    function redo() { if (editId != null) commitEdit(true); if (!hist.redo.length) return; hist.undo.push(snap()); restore(hist.redo.pop()); }
    function updateHistBtns() {
        const u = $('fcUndoBtn'), r = $('fcRedoBtn');
        if (u) u.disabled = !hist.undo.length;
        if (r) r.disabled = !hist.redo.length;
    }

    /* --------------------------------------------------------
     * KONFIRMASI DESTRUKTIF INTERNAL
     * -------------------------------------------------------- */
    function ensureConfirmType() {
        let w = $('fcConfirmType'); if (w) return w;
        const card = document.querySelector('#fcConfirmOverlay .fc-confirm-card');
        const acts = card && card.querySelector('.fc-confirm-actions');
        if (!acts) return null;
        w = document.createElement('div'); w.id = 'fcConfirmType'; w.hidden = true;
        w.innerHTML = '<div class="fc-confirm-ask">Ketik nama flowchart ini untuk melanjutkan:</div>' +
            '<div class="fc-confirm-name" id="fcConfirmName" translate="no"></div>' +
            '<input id="fcConfirmInput" type="text" autocomplete="off" spellcheck="false" placeholder="Ketik nama flowchart…" translate="no">';
        card.insertBefore(w, acts);
        const inp = w.querySelector('#fcConfirmInput');
        inp.addEventListener('input', () => { $('fcConfirmOk').disabled = !!confirmName && inp.value.trim() !== confirmName; });
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (inp.value.trim() === confirmName) resolveConfirm(true); }
        });
        return w;
    }

    function showConfirm({ title = 'Yakin?', text = '', okLabel = 'Ya', danger = true, typeName = '' } = {}) {
        return new Promise((resolve) => {
            if (confirmResolve) confirmResolve(false);
            confirmResolve = resolve;
            const ov = $('fcConfirmOverlay');
            if (!ov) { resolve(false); return; }
            $('fcConfirmTitle').textContent = title;
            $('fcConfirmText').textContent = text;
            const ok = $('fcConfirmOk'), tw = ensureConfirmType();
            ok.innerHTML = okLabel;
            ok.className = 'btn-full' + (danger ? ' fc-confirm-danger' : '');
            confirmName = typeName ? String(typeName).trim() : '';
            if (tw) {
                tw.hidden = !confirmName;
                const inp = $('fcConfirmInput');
                inp.value = '';
                $('fcConfirmName').textContent = confirmName;
            }
            ok.disabled = !!confirmName;
            ov.classList.add('open');
            if (confirmName) setTimeout(() => { const i = $('fcConfirmInput'); if (i && confirmResolve === resolve) i.focus(); }, 30);
        });
    }

    function resolveConfirm(v) {
        if (v && confirmName) {
            const i = $('fcConfirmInput');
            if (!i || i.value.trim() !== confirmName) return;
        }
        const ov = $('fcConfirmOverlay');
        if (ov) ov.classList.remove('open');
        confirmName = '';
        if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(v); }
    }

    /* --------------------------------------------------------
     * WINDOW CONTROLS
     * -------------------------------------------------------- */
    function isLive() {
        return (win && win.classList.contains('open') && !win.classList.contains('minimized')) ||
            !!(detWin && !detWin.minimized);
    }
    function raise(w) {
        if (window.WinZ) window.WinZ.raise(w);
        else if (w) w.style.zIndex = '202';
    }
    function syncSmil() {
        try {
            const svg = gEdges && gEdges.ownerSVGElement;
            if (!svg || !svg.pauseAnimations) return;
            if (win && isLive() && !window.__appIdle) svg.unpauseAnimations();
            else svg.pauseAnimations();
        } catch (_) { }
    }
    document.addEventListener('app:idle', syncSmil);

    function settleFresh() {
        const f = cur();
        if (!f || !f.view.fresh || !vp) return;
        const r = vp.getBoundingClientRect();
        if (r.width) {
            f.view = { x: r.width / 2, y: r.height / 2, z: 1 };
            applyView();
        }
    }

    function parkCanvas() { if (!detId) { try { flushFiles(); clearCanvas(); } catch (_) { } } }
    function unparkCanvas() { if (cur() && gNodes && !gNodes.firstChild) { renderAll(); settleFresh(); } }

    function openWindow(flowId) {
        if (!hasProject()) { status('Buka project dulu untuk menggunakan flowchart.'); return; }
        if (detId && flowId === detId) { if (detWin) detWin.raise(); return; }
        win.classList.add('open');
        win.classList.remove('minimized');
        fcFocused = true;
        const mb = $('fcMinBtn'); if (mb) mb.classList.remove('on');
        setTimeout(syncSmil, 0);
        raise(win);
        const b = $('flowBtn'); if (b) b.classList.add('active');
        updateFlowBtnCount();
        const target = flowId || activeId || (flows[0] && flows[0].id);
        if (target) openFlow(target);
        else { renderList(); showEmptyMain(); }
    }

    function closeWindow() {
        if (!win) return;
        if (detId) {
            win.classList.remove('open');
            const b0 = $('flowBtn'); if (b0) b0.classList.remove('active');
            syncSmil();
            return;
        }
        commitEdit(true); closePreview(); closeQuick(); closeLabelEdit(false);
        win.classList.remove('open');
        parkCanvas();
        const b = $('flowBtn'); if (b) b.classList.remove('active');
        syncSmil();
    }

    function toggleWindow() {
        if (!hasProject()) { status('Buka project dulu untuk menggunakan flowchart.'); return; }
        if (win.classList.contains('open') && !win.classList.contains('minimized')) closeWindow();
        else openWindow();
    }

    function toggleMinimize() {
        const m = win.classList.toggle('minimized');
        $('fcMinBtn').classList.toggle('on', m);
        if (m) { commitEdit(true); closePreview(); closeQuick(); closeLabelEdit(false); parkCanvas(); }
        else unparkCanvas();
        syncSmil();
        if (!m) setTimeout(settleFresh, 30);
    }

    function toggleMax() {
        const m = win.classList.toggle('maxed');
        $('fcMaxBtn').classList.toggle('on', m);
        win.classList.remove('minimized');
        $('fcMinBtn').classList.remove('on');
        if (m) { win.style.left = ''; win.style.top = ''; win.style.width = ''; }
        setTimeout(() => { const f = cur(); if (f) { applyView(); settleFresh(); } }, 30);
    }

    function toggleList() {
        const on = win.classList.toggle('list-collapsed');
        const lb = $('fcListBtn'); if (lb) lb.classList.toggle('on', on);
    }

    /* --------------------------------------------------------
     * DAFTAR FLOWCHART
     * -------------------------------------------------------- */
    function renderList() {
        const list = $('fcFlowList');
        if (!list) return;
        list.innerHTML = '';
        flows.slice().sort((a, b) => b.createdAt - a.createdAt).forEach(f => {
            const el = document.createElement('div');
            el.className = 'fc-flow-item' + (f.id === activeId ? ' active' : '') + (f.id === detId ? ' detached' : '');
            el.textContent = f.title || 'Tanpa judul';
            el.title = f.title || 'Tanpa judul';
            el.onclick = () => { openFlow(f.id); if (narrow()) win.classList.add('list-collapsed'); };
            list.appendChild(el);
        });
        if (detWin) {
            const df = flows.find(x => x.id === detId);
            if (df) detWin.setTitle(df.title || 'Tanpa judul');
        }
        updateFlowBtnCount();
    }

    function updateFlowBtnCount() {
        const el = document.querySelector('#flowBtn .fb-count');
        if (el) el.textContent = String(flows.length);
    }

    function showEmptyMain() {
        if (detId) attachBack();
        const m = $('fcMain');
        if (m) m.classList.add('no-flow');
        clearCanvas();
    }

    function createFlow() {
        if (!hasProject()) return;
        const f = flowTemplate();
        flows.push(f);
        renderList();
        openFlow(f.id);
        scheduleSave();
        const t = $('fcFlowTitle');
        if (t) { t.focus(); t.select(); }
    }

    function openFlow(id) {
        if (detId) {
            if (id === detId) { if (detWin) detWin.raise(); }
            else status('Flowchart lain sedang dibuka di window terpisah.');
            return;
        }
        commitEdit(true);
        const f = flows.find(x => x.id === id);
        if (!f) return;
        if (activeId !== id) {
            ptrs.forEach(p => clearTimeout(p.timer));
            ptrs.clear(); pinchState = null; selPtrId = null;
            sel = emptySel(); moveMode = false; hist = { undo: [], redo: [] };
            closeQuick(); closeLabelEdit(false); hideSelUI();
        }
        activeId = id;
        $('fcMain').classList.remove('no-flow');
        $('fcFlowTitle').value = f.title;
        renderList(); updateHistBtns(); updatePasteBtn();
        renderAll(); applyView(); settleFresh();
        const em = $('fcEmpty');
        if (em) em.style.display = f.nodes.length ? 'none' : 'flex';
    }

    async function deleteFlow() {
        const f = cur(); if (!f) return;
        const hasContent = !!(f.nodes.length || f.edges.length);
        const ok = hasContent
            ? await showConfirm({
                title: 'Hapus flowchart?',
                text: `"${f.title || 'Tanpa judul'}" berisi ${f.nodes.length} node dan ${f.edges.length} garis dan akan dihapus permanen.`,
                okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
                danger: true,
                typeName: (f.title || '').trim() || 'Tanpa judul'
            })
            : await showConfirm({
                title: 'Hapus flowchart?',
                text: `"${f.title || 'Tanpa judul'}" masih kosong dan akan dihapus.`,
                okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
                danger: true
            });
        if (!ok) return;
        const id = f.id;
        flows = flows.filter(x => x.id !== id);
        if (typeof tasks !== 'undefined') {
            tasks.forEach(t => { if (t.linkedFlows) t.linkedFlows = t.linkedFlows.filter(x => x !== id); });
        }
        dirty.delete(id); gone.add(id); projSave();
        activeId = null; hist = { undo: [], redo: [] };
        renderList(); showEmptyMain(); scheduleSave();
    }

    /* --------------------------------------------------------
     * CANVAS VIEW, KOORDINAT, ZOOM
     * -------------------------------------------------------- */
    function applyView() {
        const f = cur(); if (!f || !world || !vp) return;
        const v = f.view;
        const dpr = window.devicePixelRatio || 1;
        const tx = Math.round(v.x * dpr) / dpr, ty = Math.round(v.y * dpr) / dpr;
        world.style.transform = `translate(${tx}px,${ty}px) scale(${v.z})`;
        world.style.setProperty('--fc-inv', String(1 / v.z));
        const g = 24 * v.z;
        vp.style.backgroundSize = `${g}px ${g}px`;
        vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
        world.classList.toggle('fc-calm', v.z < CFG.CALM_ZOOM || f.edges.length > CFG.CALM_EDGES);
        const zl = $('fcZoomLbl'); if (zl) zl.textContent = Math.round(v.z * 100) + '%';
        if (selPtrId != null) sched(updateSelRect);
        if (editId != null) placeMiniBar();
    }

    function toWorld(cx, cy) {
        const v = cur().view, r = vp.getBoundingClientRect();
        return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z };
    }
    function worldToLocal(wx, wy) {
        const v = cur().view;
        return { x: wx * v.z + v.x, y: wy * v.z + v.y };
    }
    function zoomAt(cx, cy, k) {
        const f = cur(); if (!f) return;
        const v = f.view, r = vp.getBoundingClientRect();
        const px = cx - r.left, py = cy - r.top;
        const nz = clamp(v.z * k, CFG.Z_MIN, CFG.Z_MAX), kk = nz / v.z;
        v.x = px - (px - v.x) * kk;
        v.y = py - (py - v.y) * kk;
        v.z = nz;
        applyView();
    }
    function zoomCenter(k) {
        const r = vp.getBoundingClientRect();
        zoomAt(r.left + r.width / 2, r.top + r.height / 2, k);
    }
    function fitView() {
        const f = cur(); if (!f || !vp) return;
        const r = vp.getBoundingClientRect();
        if (!f.nodes.length) { f.view = { x: r.width / 2, y: r.height / 2, z: 1 }; applyView(); return; }
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        f.nodes.forEach(n => { const q = rectOf(n); x1 = Math.min(x1, q.x); y1 = Math.min(y1, q.y); x2 = Math.max(x2, q.x + q.w); y2 = Math.max(y2, q.y + q.h); });
        const pad = 48, bw = Math.max(1, x2 - x1), bh = Math.max(1, y2 - y1);
        const z = clamp(Math.min((r.width - pad * 2) / bw, (r.height - pad * 2) / bh), CFG.Z_MIN, 1.25);
        f.view = { x: r.width / 2 - (x1 + bw / 2) * z, y: r.height / 2 - (y1 + bh / 2) * z, z };
        applyView();
    }
    function beginGesture() { if (!gestureOn && world) { gestureOn = true; world.classList.add('fc-gesture'); } }
    function endGesture() {
        gestureOn = false;
        if (world) world.classList.remove('fc-gesture');
        if (animDirty.size) { animDirty.forEach(id => { const e = emap.get(id); if (e) drawEdge(e); }); animDirty.clear(); }
    }
    function sched(fn) {
        rafJobs.add(fn);
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; const jobs = Array.from(rafJobs); rafJobs.clear(); jobs.forEach(j => j()); });
    }

    /* --------------------------------------------------------
     * GEOMETRI NODE & GARIS
     * -------------------------------------------------------- */
    const sz = (n) => sizes.get(n.id) || { w: CFG.NODE_W, h: CFG.NODE_MIN_H };
    const rectOf = (n) => { const s = sz(n); return { x: n.x, y: n.y, w: s.w, h: s.h }; };
    const centerOf = (n) => { const r = rectOf(n); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

    function clipToRect(r, to, gap = 3) {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = to.x - cx, dy = to.y - cy;
        if (!dx && !dy) return { x: cx, y: cy };
        const hw = r.w / 2 + gap, hh = r.h / 2 + gap;
        const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
        return { x: cx + dx * t, y: cy + dy * t };
    }
    function bez(s, t) {
        const u = 1 - t;
        return {
            x: u * u * u * s.p0.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.p1.x,
            y: u * u * u * s.p0.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.p1.y
        };
    }
    function edgeGeom(e) {
        const a = nmap.get(e.from), b = nmap.get(e.to);
        if (!a || !b) return null;
        const ca = centerOf(a), cb = centerOf(b), pts = e.points;
        const P = [clipToRect(rectOf(a), pts.length ? pts[0] : cb)]
            .concat(pts.map(p => ({ x: p.x, y: p.y })))
            .concat([clipToRect(rectOf(b), pts.length ? pts[pts.length - 1] : ca)]);
        const K = 1 / 6, segs = []; let len = 0, d = `M${f1(P[0].x)} ${f1(P[0].y)}`;
        for (let i = 0; i < P.length - 1; i++) {
            const p0 = P[i], p1 = P[i + 1], pm = P[i - 1] || p0, pn = P[i + 2] || p1;
            const c1 = { x: p0.x + (p1.x - pm.x) * K, y: p0.y + (p1.y - pm.y) * K };
            const c2 = { x: p1.x - (pn.x - p0.x) * K, y: p1.y - (pn.y - p0.y) * K };
            const s = { i, p0, c1, c2, p1 };
            s.mid = bez(s, 0.5);
            s.d = `M${f1(p0.x)} ${f1(p0.y)} C${f1(c1.x)} ${f1(c1.y)} ${f1(c2.x)} ${f1(c2.y)} ${f1(p1.x)} ${f1(p1.y)}`;
            d += ` C${f1(c1.x)} ${f1(c1.y)} ${f1(c2.x)} ${f1(c2.y)} ${f1(p1.x)} ${f1(p1.y)}`;
            len += dist(p0, p1) * 1.05;
            segs.push(s);
        }
        return { P, segs, d, len };
    }
    function nodeAtWorld(w, exceptId) {
        const f = cur();
        for (let i = f.nodes.length - 1; i >= 0; i--) {
            const n = f.nodes[i];
            if (n.id === exceptId) continue;
            const r = rectOf(n), m = 4;
            if (w.x >= r.x - m && w.x <= r.x + r.w + m && w.y >= r.y - m && w.y <= r.y + r.h + m) return n;
        }
        return null;
    }

    /* --------------------------------------------------------
     * RENDER NODES, EDGES, POINTS, LABELS
     * -------------------------------------------------------- */
    function clearCanvas() {
        if (!gNodes) return;
        if (ro) ro.disconnect();
        gNodes.textContent = ''; gEdges.textContent = ''; gTemp.textContent = ''; gPts.textContent = ''; gLbls.textContent = '';
        nodeEls.clear(); edgeEls.clear(); ptEls.clear(); lblEls.clear(); sizes.clear(); nmap.clear(); emap.clear();
        tempLine = null; editId = null; editSnap = null;
        if (miniBar) miniBar.classList.remove('open');
    }

    function renderAll() {
        clearCanvas();
        const f = cur(); if (!f) return;
        f.nodes.forEach(n => nmap.set(n.id, n));
        f.edges.forEach(e => emap.set(e.id, e));
        f.nodes.forEach(renderNode);
        f.nodes.forEach(n => measure(n.id));
        f.edges.forEach(e => drawEdge(e));
        paintSelection();
        applyView();
        const em = $('fcEmpty'); if (em) em.style.display = f.nodes.length ? 'none' : 'flex';
    }

    function measure(id) {
        const el = nodeEls.get(id); if (!el) return false;
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!w || !h) return false;
        const o = sizes.get(id);
        if (o && o.w === w && o.h === h) return false;
        sizes.set(id, { w, h });
        return true;
    }

    const taskOf = (id) => (id != null && typeof tasks !== 'undefined') ? (tasks.find(t => sameId(t.id, id)) || null) : null;
    const taskTitle = (t) => (t && String(t.text || '').trim()) || 'Tanpa judul';

    function syncLinkedTasks(f) {
        const out = [];
        f.nodes.forEach(n => { if (n.taskRef != null && !out.some(y => sameId(y, n.taskRef))) out.push(n.taskRef); });
        f.linkedTasks = out;
    }

    function autoFlowsOf(taskId) {
        return flows.filter(f => f.nodes.some(n => sameId(n.taskRef, taskId)));
    }
    const flowsOfTask = (taskId) => autoFlowsOf(taskId);

    function renderNode(n) {
        let el = nodeEls.get(n.id);
        if (!el) {
            el = document.createElement('div');
            el.className = 'fc-node';
            el.dataset.nid = n.id;
            el.innerHTML =
                '<div class="fc-node-asset"></div>' +
                '<div class="fc-node-ed" spellcheck="false"></div>' +
                '<div class="fc-node-task"></div>' +
                '<button class="fc-node-zoom" type="button" title="Preview gambar layar penuh" tabindex="-1">' +
                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>' +
                '</button>';
            el.querySelector('.fc-node-zoom').addEventListener('click', (e) => {
                e.stopPropagation();
                openNodeImagePreview(n.id);
            });
            gNodes.appendChild(el);
            nodeEls.set(n.id, el);
            if (ro) ro.observe(el);
        }
        placeNode(n);
        renderNodeAsset(n);
        renderNodeContent(n);
        renderNodeTask(n);
        el.classList.toggle('sel', sel.nodes.has(n.id));
        el.classList.toggle('locked', !!n.locked);
        el.classList.toggle('editing', editId === n.id);
        return el;
    }

    function placeNode(n) {
        const el = nodeEls.get(n.id);
        if (el) el.style.transform = `translate(${n.x}px,${n.y}px)`;
    }

    function renderNodeAsset(n) {
        const el = nodeEls.get(n.id); if (!el) return;
        const slot = el.querySelector('.fc-node-asset');
        slot.textContent = '';
        if (!n.asset || n.asset.type !== 'image' || !n.asset.file) {
            el.classList.remove('has-asset');
            return;
        }
        el.classList.add('has-asset');
        const box = document.createElement('div');
        box.className = 'fci loading';
        box.style.aspectRatio = `${n.asset.w || 4} / ${n.asset.h || 3}`;
        const img = document.createElement('img');
        img.alt = n.asset.name || ''; img.draggable = false;
        box.appendChild(img); slot.appendChild(box);
        loadRelAssetUrl(n.asset.thumb || n.asset.file).then(url => {
            if (!box.isConnected) return;
            img.onload = () => { box.classList.remove('loading'); box.classList.add('ready'); measure(n.id); };
            img.src = url;
        }).catch(() => {
            if (box.isConnected) {
                box.classList.remove('loading');
                box.innerHTML = '<div class="fci-msg"><span>Gambar hilang</span></div>';
            }
        });
    }

    function renderNodeContent(n) {
        const el = nodeEls.get(n.id); if (!el) return;
        const ed = el.querySelector('.fc-node-ed');
        const zBtn = el.querySelector('.fc-node-zoom');
        if (n.taskRef != null) {
            const rt = taskOf(n.taskRef);
            ed.contentEditable = 'false';
            if (rt) {
                if (typeof setTitleEl === 'function') setTitleEl(ed, rt);
                else ed.textContent = taskTitle(rt);
            } else {
                ed.textContent = tr('Task tidak ditemukan');
            }
            if (zBtn) zBtn.style.display = 'none';
            return;
        }
        if (editId !== n.id) {
            ed.contentEditable = 'false';
            if (n.html && typeof setTitleEl === 'function') {
                setTitleEl(ed, { text: n.text || '', html: n.html });
            } else if (typeof setTitleEl === 'function') {
                setTitleEl(ed, { text: n.text || '' });
            } else {
                ed.textContent = n.text || '';
            }
        }
        const hasAnyImg = !!(n.asset || ed.querySelector('img'));
        if (zBtn) zBtn.style.display = hasAnyImg ? '' : 'none';
    }

    function renderNodeTask(n) {
        const el = nodeEls.get(n.id); if (!el) return;
        const b = el.querySelector('.fc-node-task'); if (!b) return;
        const isRef = n.taskRef != null;
        b.textContent = '';
        el.classList.toggle('task-node', isRef);
        if (!isRef) { b.style.display = 'none'; return; }
        b.style.display = '';
        const rt = taskOf(n.taskRef);
        const rs = document.createElement('span');
        rs.className = 'fc-tk-badge' + (rt ? '' : ' missing');
        if (rt) {
            const st = rt.archived ? 'archived' : (rt.status || 'available');
            const subs = rt.subtasks || [], dn = subs.filter(s => s.done).length;
            const lbl = tr(TASK_ST[st] || '') + (subs.length ? ` · ${dn}/${subs.length}` : '');
            rs.innerHTML = typeof ICO !== 'undefined' ? ICO.lbl('task', lbl) : lbl;
        } else {
            rs.textContent = tr('Task tidak ditemukan');
        }
        b.appendChild(rs);
    }

    function refreshTaskRefs() {
        const f = cur(); if (!f || !nodeEls.size) return;
        const changed = new Set();
        f.nodes.forEach(n => {
            if (n.taskRef != null) {
                renderNodeContent(n);
                renderNodeTask(n);
                if (measure(n.id)) changed.add(n.id);
            }
        });
        if (changed.size) edgesOfNodes(changed).forEach(e => drawEdge(e));
    }

    /* --------------------------------------------------------
     * GARIS (SVG), TITIK, LABEL
     * -------------------------------------------------------- */
    function drawEdge(e, live) {
        const g = edgeGeom(e);
        let rec = edgeEls.get(e.id);
        if (!g) { removeEdgeEls(e.id); return; }
        if (!rec) {
            rec = { g: svgEl('g', { class: 'fc-edge' }), segs: [], hits: [], flow: svgEl('g', { class: 'fc-flow' }) };
            rec.g.dataset.eid = e.id;
            rec.g.appendChild(rec.flow);
            gEdges.appendChild(rec.g);
            edgeEls.set(e.id, rec);
        }
        while (rec.segs.length < g.segs.length) {
            const hit = svgEl('path', { class: 'fc-seg-hit' });
            const vis = svgEl('path', { class: 'fc-seg' });
            rec.g.insertBefore(vis, rec.flow);
            rec.g.insertBefore(hit, rec.flow);
            rec.segs.push(vis); rec.hits.push(hit);
        }
        while (rec.segs.length > g.segs.length) { rec.segs.pop().remove(); rec.hits.pop().remove(); }
        g.segs.forEach((s, i) => {
            rec.segs[i].setAttribute('d', s.d);
            rec.hits[i].setAttribute('d', s.d);
            rec.hits[i].dataset.eid = e.id;
            rec.hits[i].dataset.seg = i;
            if (i === g.segs.length - 1) rec.segs[i].setAttribute('marker-end', 'url(#fcArrow)');
            else rec.segs[i].removeAttribute('marker-end');
        });
        rec.g.classList.toggle('sel', sel.edges.has(e.id));
        rec.g.classList.toggle('hot', !!quick && quick.eid === e.id);
        syncPoints(e, !live);
        syncLabels(e, g, !live);
        if (live) { animDirty.add(e.id); return; }
        buildFlow(rec, g);
    }

    function buildFlow(rec, g) {
        rec.flow.textContent = '';
        const n = Math.min(3, 1 + Math.floor(g.len / 220));
        const dur = clamp(g.len / 55, 1.6, 9);
        for (let i = 0; i < n; i++) {
            const c = svgEl('path', { class: 'fc-chev', d: 'M-3 -3.6 L2.2 0 L-3 3.6' });
            c.appendChild(svgEl('animateMotion', {
                dur: dur.toFixed(2) + 's', repeatCount: 'indefinite', rotate: 'auto',
                path: g.d, begin: (-(dur * i / n)).toFixed(2) + 's'
            }));
            rec.flow.appendChild(c);
        }
    }

    function removeEdgeEls(eid) {
        const rec = edgeEls.get(eid);
        if (rec) { rec.g.remove(); edgeEls.delete(eid); }
        for (const [k, el] of ptEls) if (el.dataset.eid === eid) { el.remove(); ptEls.delete(k); }
        const pre = eid + ':';
        for (const [k, el] of lblEls) if (k.startsWith(pre)) { el.remove(); lblEls.delete(k); }
    }

    function syncPoints(e, cleanup) {
        const keep = new Set();
        e.points.forEach(p => {
            keep.add(p.id);
            let el = ptEls.get(p.id);
            if (!el) {
                el = document.createElement('div');
                el.className = 'fc-pt';
                el.dataset.eid = e.id;
                el.dataset.pid = p.id;
                gPts.appendChild(el);
                ptEls.set(p.id, el);
            }
            el.style.transform = `translate(${p.x}px,${p.y}px) scale(var(--fc-inv)) translate(-50%,-50%)`;
            el.classList.toggle('sel', sel.pts.has(p.id));
        });
        if (cleanup) {
            for (const [k, el] of ptEls) if (el.dataset.eid === e.id && !keep.has(k)) { el.remove(); ptEls.delete(k); }
        }
    }

    function syncLabels(e, g, cleanup) {
        const keep = new Set();
        e.labels.forEach((t, i) => {
            if (!t || !g.segs[i]) return;
            const key = e.id + ':' + i; keep.add(key);
            let el = lblEls.get(key);
            if (!el) {
                el = document.createElement('div');
                el.className = 'fc-label';
                el.dataset.eid = e.id;
                gLbls.appendChild(el);
                lblEls.set(key, el);
            }
            el.dataset.seg = i;
            if (el._t !== t) { el.textContent = t; el.title = t; el._t = t; }
            const m = g.segs[i].mid;
            el.style.transform = `translate(${f1(m.x)}px,${f1(m.y)}px) scale(var(--fc-inv)) translate(-50%,-100%) translate(0,-8px)`;
        });
        if (cleanup) {
            const pre = e.id + ':';
            for (const [k, el] of lblEls) if (k.startsWith(pre) && !keep.has(k)) { el.remove(); lblEls.delete(k); }
        }
    }

    const edgesOfNodes = (ids) => cur().edges.filter(e => ids.has(e.from) || ids.has(e.to));

    /* --------------------------------------------------------
     * DIRECT INLINE RICH-TEXT + IMAGE EDIT (SEPERTI NEW TASK)
     * Klik node -> edit langsung di tempat tanpa detail modal!
     * -------------------------------------------------------- */
    function focusEnd(el) {
        el.focus();
        try {
            const r = document.createRange();
            r.selectNodeContents(el);
            r.collapse(false);
            const s = window.getSelection();
            s.removeAllRanges();
            s.addRange(r);
        } catch (_) { }
    }

    function placeMiniBar() {
        if (!miniBar || editId == null || !vp) return;
        const n = nmap.get(editId);
        const el = nodeEls.get(editId);
        if (!n || !el) return;
        const s = sz(n);
        const l = worldToLocal(n.x + s.w / 2, n.y);
        const bw = miniBar.offsetWidth || 280;
        const bh = miniBar.offsetHeight || 36;
        const x = clamp(l.x - bw / 2, 6, Math.max(6, vp.clientWidth - bw - 6));
        let y = l.y - bh - 10;
        if (y < 6) {
            const bot = worldToLocal(n.x + s.w / 2, n.y + s.h);
            y = clamp(bot.y + 10, 6, Math.max(6, vp.clientHeight - bh - 6));
        }
        miniBar.style.left = x + 'px';
        miniBar.style.top = y + 'px';
    }

    function startEdit(id) {
        const n = nmap.get(id), el = nodeEls.get(id);
        if (!n || !el) return;
        if (n.locked) { status('Node terkunci. Buka kunci dulu untuk mengedit.'); return; }
        if (n.taskRef != null) { openTaskModal(n.taskRef); return; }
        if (editId === id) return;
        if (editId != null) commitEdit(true);

        closeQuick(); closeLabelEdit(true);
        editId = id;
        editSnap = snap();
        el.classList.add('editing');
        const ed = el.querySelector('.fc-node-ed');
        ed.contentEditable = 'true';
        if (typeof setTitleEl === 'function') {
            setTitleEl(ed, { text: n.text || '', html: n.html || '' });
        }

        if (miniBar) {
            miniBar.classList.add('open');
            placeMiniBar();
        }
        setTimeout(() => {
            if (editId === id && ed.isConnected) {
                focusEnd(ed);
                placeMiniBar();
            }
        }, 20);
    }

    function commitEdit(save) {
        if (editId == null) return;
        const id = editId;
        const n = nmap.get(id), el = nodeEls.get(id);
        editId = null;
        if (miniBar) miniBar.classList.remove('open');
        if (el) {
            el.classList.remove('editing');
            const ed = el.querySelector('.fc-node-ed');
            if (ed) {
                if (save && n && typeof titleFromEl === 'function') {
                    const trRes = titleFromEl(ed);
                    n.text = trRes.text;
                    if (trRes.html) n.html = trRes.html;
                    else delete n.html;
                }
                ed.contentEditable = 'false';
                ed.querySelectorAll('img.sel').forEach(x => x.classList.remove('sel'));
            }
        }
        if (save && editSnap && snap() !== editSnap) {
            pushHistRaw(editSnap);
        }
        editSnap = null;
        if (n) {
            renderNodeContent(n);
            measure(id);
            edgesOfNodes(new Set([id])).forEach(e => drawEdge(e));
            scheduleSave();
        }
    }

    function syncEditingNode(ed) {
        if (editId == null) return;
        const n = nmap.get(editId); if (!n) return;
        if (typeof titleFromEl === 'function') {
            const trRes = titleFromEl(ed);
            n.text = trRes.text;
            if (trRes.html) n.html = trRes.html;
            else delete n.html;
        }
        const zBtn = nodeEls.get(editId)?.querySelector('.fc-node-zoom');
        if (zBtn) zBtn.style.display = (n.asset || ed.querySelector('img')) ? '' : 'none';
        if (measure(editId)) edgesOfNodes(new Set([editId])).forEach(e => drawEdge(e));
        placeMiniBar();
        scheduleSave();
    }

    async function insertImagePickerForEditNode() {
        if (editId == null) return;
        const el = nodeEls.get(editId);
        const ed = el && el.querySelector('.fc-node-ed');
        if (!ed || !hasProject()) return;
        const files = await pickLocalImageFiles();
        if (!files.length) return;
        const selObj = window.getSelection();
        const rng = (selObj && selObj.rangeCount && ed.contains(selObj.anchorNode))
            ? selObj.getRangeAt(0).cloneRange() : null;
        for (const f of files) {
            if (typeof titleInsertImage === 'function') {
                await titleInsertImage(ed, f, rng);
            }
        }
        syncEditingNode(ed);
    }

    async function pickLocalImageFiles() {
        const t = typeof TAURI === 'function' ? TAURI() : null;
        if (t && t.dialog && t.dialog.open) {
            try {
                const picked = await t.dialog.open({
                    multiple: true,
                    directory: false,
                    title: 'Pilih gambar untuk node',
                    filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }]
                });
                if (!picked) return [];
                const paths = Array.isArray(picked) ? picked : [picked];
                // Untuk gambar via dialog, baca ke Blob tidak perlu — bisa langsung simpan di Rust?
                // Agar konsisten dengan titleInsertImage, baca lewat hidden file picker bila WebView butuh File,
                // ATAU pakai input file langsung untuk dialog gambar!
            } catch (_) { }
        }
        return new Promise((resolve) => {
            if (!imgInput) { resolve([]); return; }
            imgInput.value = '';
            const done = () => {
                imgInput.removeEventListener('change', onCh);
                imgInput.removeEventListener('cancel', onCn);
                const fs = Array.from(imgInput.files || []).filter(isImageFile);
                imgInput.value = '';
                resolve(fs);
            };
            const onCh = () => done();
            const onCn = () => done();
            imgInput.addEventListener('change', onCh);
            imgInput.addEventListener('cancel', onCn);
            imgInput.click();
        });
    }

    /* --------------------------------------------------------
     * DRAG-DROP / PASTE GAMBAR KE CANVAS -> NODE BARU
     * -------------------------------------------------------- */
    async function insertImagesAsNodes(files, clientX, clientY) {
        const imgs = Array.from(files || []).filter(isImageFile);
        const skipped = (files ? files.length : 0) - imgs.length;
        if (!imgs.length) {
            if (skipped) status('Hanya file gambar yang didukung di Flowchart.');
            return false;
        }
        if (!hasProject()) { status('Buka project dulu.'); return false; }
        const f = cur(); if (!f) return false;

        const r = vp.getBoundingClientRect();
        const at = (clientX != null && clientY != null) ? toWorld(clientX, clientY) : toWorld(r.left + r.width / 2, r.top + r.height / 2);
        const cols = Math.ceil(Math.sqrt(imgs.length));
        const rows = Math.ceil(imgs.length / cols);
        const ox = at.x - (cols * (CFG.NODE_W + 24)) / 2;
        const oy = at.y - (rows * 140) / 2;

        pushHist();
        let added = 0;
        for (let i = 0; i < imgs.length; i++) {
            const file = imgs[i];
            try {
                const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' })[file.type] || 'png';
                const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
                const imgName = await invoke('save_title_image', { projectDir: activeDir, ext, dataBase64: base64 });
                const col = i % cols, row = Math.floor(i / cols);
                const n = nodeTemplate(f1(ox + col * (CFG.NODE_W + 24)), f1(oy + row * 170));
                n.html = '<img data-img="' + imgName + '">';
                n.text = 'Gambar';
                f.nodes.push(n);
                nmap.set(n.id, n);
                const el = renderNode(n);
                measure(n.id);
                el.classList.add('pop');
                setTimeout(() => el.classList.remove('pop'), 350);
                added++;
            } catch (err) {
                console.error('insertImagesAsNodes error:', err);
            }
        }
        if (added) {
            $('fcEmpty').style.display = 'none';
            scheduleSave();
            status(added === 1 ? 'Gambar ditambahkan ke canvas.' : `${added} gambar ditambahkan sebagai node.` + (skipped ? ` (${skipped} non-gambar dilewati)` : ''));
        }
        return added > 0;
    }

    /* --------------------------------------------------------
     * PREVIEW GAMBAR LAYAR PENUH
     * -------------------------------------------------------- */
    function openNodeImagePreview(nodeId, specificImg) {
        const n = nmap.get(nodeId), el = nodeEls.get(nodeId);
        if (!n || !el) return;
        const imgs = Array.from(el.querySelectorAll('.fc-node-ed img'));
        const targetImg = specificImg || imgs[0];
        if (targetImg && targetImg.src) {
            openPreviewSrc(targetImg.src, n.text || 'Preview Gambar');
            return;
        }
        if (n.asset && n.asset.type === 'image' && n.asset.file) {
            loadRelAssetUrl(n.asset.file).then(url => {
                openPreviewSrc(url, n.asset.name || 'Gambar');
            }).catch(() => status('Gagal memuat file gambar.'));
        }
    }

    function openPreviewSrc(srcUrl, titleText) {
        const pv = $('fcPreview'), stage = $('fcPvStage');
        if (!pv || !stage || !srcUrl) return;
        pvDead = false;
        pvUrl = srcUrl;
        stage.textContent = '';
        $('fcPvTitle').textContent = titleText || 'Gambar';

        const wrap = document.createElement('div');
        wrap.className = 'fcip';
        const img = document.createElement('img');
        img.alt = titleText || '';
        img.draggable = false;
        img.style.visibility = 'hidden';
        wrap.appendChild(img);
        stage.appendChild(wrap);

        const v = { x: 0, y: 0, z: 1, fit: 1, nw: 1, nh: 1, ready: false };
        const apply = () => { img.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`; };
        const fit = () => {
            const cw = wrap.clientWidth, ch = wrap.clientHeight;
            v.fit = Math.min(cw / v.nw, ch / v.nh, 3);
            v.z = v.fit;
            v.x = (cw - v.nw * v.z) / 2;
            v.y = (ch - v.nh * v.z) / 2;
            apply();
        };
        const zoomAtPv = (cx, cy, k) => {
            const r = wrap.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
            const nz = clamp(v.z * k, v.fit * 0.4, 24), kk = nz / v.z;
            v.x = px - (px - v.x) * kk; v.y = py - (py - v.y) * kk; v.z = nz;
            apply();
        };

        const P = new Map(); let last = null;
        const two = () => {
            const [p, q] = Array.from(P.values());
            return { d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
        };
        wrap.addEventListener('pointerdown', (e) => {
            try { wrap.setPointerCapture(e.pointerId); } catch (_) { }
            P.set(e.pointerId, { x: e.clientX, y: e.clientY });
            wrap.classList.add('drag');
            if (P.size === 2) last = two();
        });
        wrap.addEventListener('pointermove', (e) => {
            const p = P.get(e.pointerId); if (!p || !v.ready) return;
            const px = p.x, py = p.y; p.x = e.clientX; p.y = e.clientY;
            if (P.size === 1) { v.x += p.x - px; v.y += p.y - py; apply(); }
            else if (P.size === 2) {
                const t = two(); if (!last) last = t;
                v.x += t.mx - last.mx; v.y += t.my - last.my;
                zoomAtPv(t.mx, t.my, t.d / last.d);
                last = t;
            }
        });
        const up = (e) => { P.delete(e.pointerId); last = null; if (!P.size) wrap.classList.remove('drag'); };
        wrap.addEventListener('pointerup', up);
        wrap.addEventListener('pointercancel', up);
        wrap.addEventListener('wheel', (e) => {
            if (!v.ready) return;
            e.preventDefault();
            zoomAtPv(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
        }, { passive: false });
        wrap.addEventListener('dblclick', (e) => {
            if (!v.ready) return;
            if (Math.abs(v.z - 1) > 0.01) zoomAtPv(e.clientX, e.clientY, 1 / v.z);
            else fit();
        });

        img.onload = () => {
            if (pvDead) return;
            v.nw = img.naturalWidth || 512;
            v.nh = img.naturalHeight || 512;
            img.style.width = v.nw + 'px';
            img.style.height = v.nh + 'px';
            img.style.visibility = '';
            v.ready = true;
            fit();
        };
        img.src = srcUrl;
        pv.classList.add('open');
    }

    function closePreview() {
        const pv = $('fcPreview');
        if (!pv || !pv.classList.contains('open')) return;
        pvDead = true; pvUrl = null;
        pv.classList.remove('open');
        const st = $('fcPvStage'); if (st) st.textContent = '';
    }

    /* --------------------------------------------------------
     * CRUD NODE, EDGE, WAYPOINT, LABEL
     * -------------------------------------------------------- */
    function createNodeAt(cx, cy, immediateEdit = true) {
        const f = cur(); if (!f) return null;
        pushHist();
        const w = toWorld(cx, cy);
        const n = nodeTemplate(f1(w.x - CFG.NODE_W / 2), f1(w.y - CFG.NODE_MIN_H / 2));
        f.nodes.push(n); nmap.set(n.id, n);
        const el = renderNode(n);
        measure(n.id);
        el.classList.add('pop');
        setTimeout(() => el.classList.remove('pop'), 350);
        $('fcEmpty').style.display = 'none';
        scheduleSave();
        if (immediateEdit) startEdit(n.id);
        return n;
    }

    function addNodes(items) {
        const f = cur(); if (!f || !items || !items.length) return [];
        pushHist();
        const out = items.map(it => {
            const n = nodeTemplate(f1(it.x), f1(it.y));
            n.text = it.text || '';
            n.html = typeof safeTitleHtml === 'function' ? safeTitleHtml(it.html || '') : '';
            n.taskRef = it.taskRef != null ? it.taskRef : null;
            f.nodes.push(n); nmap.set(n.id, n);
            renderNode(n); measure(n.id);
            return n;
        });
        $('fcEmpty').style.display = 'none';
        scheduleSave();
        return out;
    }

    function createEdge(fromId, toId) {
        const f = cur(); if (!f || fromId === toId) return;
        if (f.edges.some(e => e.from === fromId && e.to === toId)) { status('Garis ke node itu sudah ada.'); return; }
        pushHist();
        const e = edgeTemplate(fromId, toId);
        f.edges.push(e); emap.set(e.id, e);
        drawEdge(e); scheduleSave();
        if (f.edges.length === CFG.CALM_EDGES + 1) applyView();
    }

    function addPoint(eid, seg, wx, wy) {
        const e = emap.get(eid); if (!e) return;
        pushHist();
        e.points.splice(seg, 0, { id: uid(), x: f1(wx), y: f1(wy) });
        e.labels.splice(seg + 1, 0, '');
        drawEdge(e); scheduleSave();
    }

    function removePointCore(e, pid) {
        const i = e.points.findIndex(p => p.id === pid); if (i < 0) return;
        e.points.splice(i, 1);
        e.labels[i] = e.labels[i] || e.labels[i + 1] || '';
        e.labels.splice(i + 1, 1);
        sel.pts.delete(pid);
    }

    function removePoint(eid, pid) {
        const e = emap.get(eid); if (!e) return;
        pushHist(); removePointCore(e, pid);
        drawEdge(e); scheduleSave();
    }

    function setLabel(eid, seg, v) {
        const e = emap.get(eid); if (!e || seg >= e.labels.length) return;
        if ((e.labels[seg] || '') === v) return;
        pushHist(); e.labels[seg] = v;
        drawEdge(e); scheduleSave();
    }

    function deleteNodeCore(id) {
        const f = cur();
        if (editId === id) { editId = null; editSnap = null; if (miniBar) miniBar.classList.remove('open'); }
        f.edges.filter(e => e.from === id || e.to === id).forEach(e => deleteEdgeCore(e.id));
        f.nodes = f.nodes.filter(n => n.id !== id);
        nmap.delete(id); sizes.delete(id);
        const el = nodeEls.get(id);
        if (el) { if (ro) ro.unobserve(el); el.remove(); nodeEls.delete(id); }
        sel.nodes.delete(id);
    }

    function deleteEdgeCore(id) {
        const f = cur(), e = emap.get(id);
        if (e) e.points.forEach(p => sel.pts.delete(p.id));
        f.edges = f.edges.filter(x => x.id !== id);
        emap.delete(id); removeEdgeEls(id); sel.edges.delete(id);
    }

    async function deleteNode(id) {
        const n = nmap.get(id); if (!n) return false;
        const preview = (n.text || 'Node kosong').slice(0, 40);
        const ok = await showConfirm({
            title: 'Hapus node?',
            text: `"${preview}" dan semua garis yang tersambung ke node ini akan dihapus.`,
            okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
            danger: true
        });
        if (!ok) return false;
        pushHist(); deleteNodeCore(id);
        if (!cur().nodes.length) $('fcEmpty').style.display = 'flex';
        scheduleSave();
        return true;
    }

    async function deleteEdge(id) {
        const ok = await showConfirm({
            title: 'Hapus garis?',
            text: 'Garis beserta titik dan catatannya akan dihapus.',
            okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
            danger: true
        });
        if (!ok) return;
        pushHist(); deleteEdgeCore(id); scheduleSave();
    }

    /* --------------------------------------------------------
     * POPUP QUICK ACTION GARIS + CATATAN GARIS
     * -------------------------------------------------------- */
    function placeBox(box, lx, ly, offY) {
        const w = box.offsetWidth, h = box.offsetHeight, W = vp.clientWidth, H = vp.clientHeight;
        const x = clamp(lx - w / 2, 4, Math.max(4, W - w - 4));
        let y = ly + offY;
        if (y + h > H - 4) y = ly - h - Math.abs(offY);
        box.style.left = x + 'px';
        box.style.top = clamp(y, 4, Math.max(4, H - h - 4)) + 'px';
    }
    function openQuick(p) {
        const e = emap.get(p.eid); if (!e) return;
        const w = toWorld(p.x, p.y);
        closeLabelEdit(true);
        quick = { eid: p.eid, seg: p.seg, wx: w.x, wy: w.y };
        const box = $('fcQuick'); box.classList.add('open');
        const l = worldToLocal(w.x, w.y);
        placeBox(box, l.x, l.y, 14);
        drawEdge(e);
    }
    function closeQuick() {
        if (!quick) return;
        const e = emap.get(quick.eid); quick = null;
        $('fcQuick').classList.remove('open');
        if (e) drawEdge(e);
    }
    function openLabelEdit(eid, seg) {
        const e = emap.get(eid); if (!e) return;
        const g = edgeGeom(e); if (!g || !g.segs[seg]) return;
        closeQuick();
        labelEd = { eid, seg, orig: e.labels[seg] || '', deleting: false };
        const box = $('fcLabelEdit'), inp = $('fcLabelInput');
        inp.value = labelEd.orig;
        box.classList.add('open');
        const l = worldToLocal(g.segs[seg].mid.x, g.segs[seg].mid.y);
        placeBox(box, l.x, l.y, -48);
        setTimeout(() => { inp.focus(); inp.select(); }, 20);
    }
    function closeLabelEdit(commit) {
        if (!labelEd) return;
        const { eid, seg, orig, deleting } = labelEd;
        const v = $('fcLabelInput').value.trim().slice(0, CFG.LABEL_MAX);
        labelEd = null;
        $('fcLabelEdit').classList.remove('open');
        if (commit && !deleting && v !== orig) setLabel(eid, seg, v);
    }

    /* --------------------------------------------------------
     * SELECTION, COPY, PASTE, LOCK, ANTI-OVERLAP
     * -------------------------------------------------------- */
    function computeSelection(r) {
        const f = cur(), s = emptySel();
        const inR = (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
        f.nodes.forEach(n => {
            const q = rectOf(n);
            if (q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y) s.nodes.add(n.id);
        });
        f.edges.forEach(e => {
            e.points.forEach(p => { if (inR(p.x, p.y)) s.pts.set(p.id, e.id); });
            if (s.nodes.has(e.from) && s.nodes.has(e.to)) {
                s.edges.add(e.id); e.points.forEach(p => s.pts.set(p.id, e.id));
                return;
            }
            const g = edgeGeom(e); if (!g) return;
            for (const sg of g.segs) {
                for (let i = 0; i <= 10; i++) { const q = bez(sg, i / 10); if (inR(q.x, q.y)) { s.edges.add(e.id); return; } }
            }
        });
        return s;
    }
    function paintSelection() {
        nodeEls.forEach((el, id) => el.classList.toggle('sel', sel.nodes.has(id)));
        ptEls.forEach((el, id) => el.classList.toggle('sel', sel.pts.has(id)));
        edgeEls.forEach((rec, id) => rec.g.classList.toggle('sel', sel.edges.has(id)));
    }
    function beginSelect(p) {
        p.role = 'sel';
        clearSel();
        selAnchor = toWorld(p.sx, p.sy); selPtrId = p.id;
        $('fcSelRect').classList.add('on');
        updateSelRect();
    }
    function updateSelRect() {
        const p = ptrs.get(selPtrId); if (!p || !cur()) return;
        const b = toWorld(p.x, p.y), a = selAnchor, v = cur().view;
        selRect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        const el = $('fcSelRect');
        el.style.left = (selRect.x * v.z + v.x) + 'px';
        el.style.top = (selRect.y * v.z + v.y) + 'px';
        el.style.width = (selRect.w * v.z) + 'px';
        el.style.height = (selRect.h * v.z) + 'px';
        sel = computeSelection(selRect);
        paintSelection();
    }
    function finishSelect(cancel) {
        selPtrId = null; $('fcSelRect').classList.remove('on');
        if (cancel || !hasSel()) { clearSel(); return; }
        showSelBar();
    }
    function clearSel() { sel = emptySel(); moveMode = false; paintSelection(); hideSelUI(); }
    function hideSelUI() {
        const a = $('fcSelBar'), b = $('fcMovePill'), c = $('fcSelRect');
        if (a) a.classList.remove('open'); if (b) b.classList.remove('open'); if (c) c.classList.remove('on');
        if (vp) vp.classList.remove('fc-movemode');
    }
    function showSelBar() {
        const parts = [];
        if (sel.nodes.size) parts.push(sel.nodes.size + ' node');
        if (sel.edges.size) parts.push(sel.edges.size + ' garis');
        if (sel.pts.size) parts.push(sel.pts.size + ' titik');
        $('fcSelCount').textContent = parts.join(' · ');
        const f = cur(), lb = $('fcSelLock');
        const selNodes = f ? f.nodes.filter(n => sel.nodes.has(n.id)) : [];
        const allLocked = selNodes.length > 0 && selNodes.every(n => n.locked);
        lb.disabled = !selNodes.length;
        lb.innerHTML = allLocked
            ? (typeof ICO !== 'undefined' ? ICO.lbl('unlock', 'Buka kunci') : 'Buka kunci')
            : (typeof ICO !== 'undefined' ? ICO.lbl('lock', 'Kunci') : 'Kunci');
        $('fcMovePill').classList.remove('open');
        $('fcSelBar').classList.add('open');
    }
    function enterMoveMode() { moveMode = true; $('fcSelBar').classList.remove('open'); $('fcMovePill').classList.add('open'); vp.classList.add('fc-movemode'); }
    function exitMoveMode() { moveMode = false; $('fcMovePill').classList.remove('open'); vp.classList.remove('fc-movemode'); if (hasSel()) showSelBar(); }

    const unlocked = (ids) => Array.from(ids).filter(id => { const n = nmap.get(id); return n && !n.locked; });
    function toggleNodeSel(id) {
        if (sel.nodes.has(id)) sel.nodes.delete(id); else sel.nodes.add(id);
        moveMode = false; paintSelection();
        if (hasSel()) showSelBar(); else hideSelUI();
    }
    function toggleLockSel() {
        const f = cur(); if (!f) return;
        const nodes = f.nodes.filter(n => sel.nodes.has(n.id));
        if (!nodes.length) return;
        const lock = !nodes.every(n => n.locked);
        pushHist();
        nodes.forEach(n => { n.locked = lock; renderNode(n); measure(n.id); });
        scheduleSave(); showSelBar();
        status(lock ? `${nodes.length} node dikunci.` : `Kunci ${nodes.length} node dilepas.`);
    }

    function selectAll() {
        const f = cur(); if (!f || !f.nodes.length) return;
        const s = emptySel();
        f.nodes.forEach(n => s.nodes.add(n.id));
        f.edges.forEach(e => { s.edges.add(e.id); e.points.forEach(p => s.pts.set(p.id, e.id)); });
        sel = s; paintSelection(); showSelBar();
    }

    function copySel() {
        const f = cur(); if (!f) return;
        const nodes = f.nodes.filter(n => sel.nodes.has(n.id));
        if (!nodes.length) { status('Pilih minimal 1 node untuk disalin.'); return; }
        const ids = new Set(nodes.map(n => n.id));
        const edges = f.edges.filter(e => ids.has(e.from) && ids.has(e.to) && sel.edges.has(e.id));
        clip = JSON.parse(JSON.stringify({ nodes, edges }));
        pasteN = 0; updatePasteBtn();
        status(`Disalin: ${nodes.length} node, ${edges.length} garis.`);
    }
    function updatePasteBtn() { const b = $('fcPasteBtn'); if (b) b.disabled = !clip; }

    function paste() {
        const f = cur(); if (!f || !clip || !clip.nodes.length) return;
        pushHist(); pasteN++;
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        clip.nodes.forEach(n => { const s = sz(n); x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y); x2 = Math.max(x2, n.x + s.w); y2 = Math.max(y2, n.y + s.h); });
        const r = vp.getBoundingClientRect(), t = toWorld(r.left + r.width / 2, r.top + r.height / 2);
        const dx = t.x - (x1 + x2) / 2 + pasteN * CFG.PASTE_OFFSET, dy = t.y - (y1 + y2) / 2 + pasteN * CFG.PASTE_OFFSET;
        const idMap = new Map(), ns = emptySel();
        clip.nodes.forEach(o => {
            const n = JSON.parse(JSON.stringify(o));
            n.id = uid(); n.x = f1(o.x + dx); n.y = f1(o.y + dy); n.locked = false;
            idMap.set(o.id, n.id); f.nodes.push(n); nmap.set(n.id, n); ns.nodes.add(n.id);
        });
        const newEdges = [];
        clip.edges.forEach(o => {
            const e = JSON.parse(JSON.stringify(o));
            e.id = uid(); e.from = idMap.get(o.from); e.to = idMap.get(o.to);
            e.points.forEach(p => { p.id = uid(); p.x = f1(p.x + dx); p.y = f1(p.y + dy); ns.pts.set(p.id, e.id); });
            f.edges.push(e); emap.set(e.id, e); ns.edges.add(e.id); newEdges.push(e);
        });
        sel = ns;
        f.nodes.forEach(n => { if (ns.nodes.has(n.id)) { renderNode(n); measure(n.id); } });
        newEdges.forEach(e => drawEdge(e));
        paintSelection(); showSelBar(); $('fcEmpty').style.display = 'none'; applyView(); scheduleSave();
    }

    async function deleteSel() {
        const f = cur(); if (!f || !hasSel()) return;
        if (f.nodes.some(n => sel.nodes.has(n.id) && n.locked)) {
            status('Ada node terkunci di pilihan. Buka kunci dulu sebelum menghapus.');
            return;
        }
        const parts = [];
        if (sel.nodes.size) parts.push(sel.nodes.size + ' node');
        if (sel.edges.size) parts.push(sel.edges.size + ' garis');
        if (sel.pts.size) parts.push(sel.pts.size + ' titik');
        const ok = await showConfirm({
            title: 'Hapus yang dipilih?',
            text: `${parts.join(', ')} akan dihapus permanen.`,
            okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
            danger: true
        });
        if (!ok) return;
        pushHist();
        Array.from(sel.nodes).forEach(id => deleteNodeCore(id));
        Array.from(sel.edges).forEach(id => { if (emap.has(id)) deleteEdgeCore(id); });
        Array.from(sel.pts).forEach(([pid, eid]) => { const e = emap.get(eid); if (e) removePointCore(e, pid); });
        f.edges.forEach(e => drawEdge(e));
        sel = emptySel(); hideSelUI(); paintSelection();
        $('fcEmpty').style.display = f.nodes.length ? 'none' : 'flex';
        scheduleSave();
    }

    function antiOverlap() {
        const f = cur(); if (!f || !f.nodes.length) return;
        const ns = f.nodes, GAP = 26, before = snap();
        const org = new Map(ns.map(n => [n.id, [n.x, n.y]]));
        for (let it = 0; it < 400; it++) {
            let any = false;
            for (let i = 0; i < ns.length; i++) {
                for (let j = i + 1; j < ns.length; j++) {
                    const a = ns[i], b = ns[j], la = !!a.locked, lb = !!b.locked;
                    if (la && lb) continue;
                    const sa = sz(a), sb = sz(b);
                    const dx = (b.x + sb.w / 2) - (a.x + sa.w / 2), dy = (b.y + sb.h / 2) - (a.y + sa.h / 2);
                    const ox = (sa.w + sb.w) / 2 + GAP - Math.abs(dx), oy = (sa.h + sb.h) / 2 + GAP - Math.abs(dy);
                    if (ox <= 0 || oy <= 0) continue;
                    const wa = la ? 0 : (lb ? 1 : .5), wb = lb ? 0 : (la ? 1 : .5);
                    if (ox < oy) { const d = dx >= 0 ? 1 : -1; a.x -= d * ox * wa; b.x += d * ox * wb; }
                    else { const d = dy >= 0 ? 1 : -1; a.y -= d * oy * wa; b.y += d * oy * wb; }
                    any = true;
                }
            }
            if (!any) break;
        }
        let moved = 0;
        ns.forEach(n => { n.x = f1(n.x); n.y = f1(n.y); const o = org.get(n.id); if (o[0] !== n.x || o[1] !== n.y) moved++; });
        if (!moved) { status('Tidak ada node yang bertumpuk.'); return; }
        pushHistRaw(before);
        ns.forEach(placeNode); f.edges.forEach(e => drawEdge(e));
        paintSelection(); scheduleSave();
        status(moved + ' node digeser agar tidak bertumpuk.');
    }

    /* --------------------------------------------------------
     * EXPORT PNG -> FILE CONTAINER (exports/)
     * -------------------------------------------------------- */
    function exportPng(selectedOnly) {
        const f = cur(); if (!f) return;
        commitEdit(true);
        const nodes = (selectedOnly && sel.nodes.size)
            ? f.nodes.filter(n => sel.nodes.has(n.id))
            : f.nodes.slice();
        if (!nodes.length) { status('Tidak ada node untuk diekspor.'); return; }
        const ids = new Set(nodes.map(n => n.id));
        const edges = f.edges.filter(e => ids.has(e.from) && ids.has(e.to));

        const cs = getComputedStyle($('flowWindow'));
        const cv = (name, fb) => (cs.getPropertyValue(name) || '').trim() || fb;
        const COL = {
            bg: cv('--fc-canvas', '#0b0a0e'),
            node: cv('--fc-node-bg', 'rgba(31,27,34,.98)'),
            line: cv('--fc-line', '#c8c1ce'),
            main: cv('--text-main', '#f2eef5'),
            muted: cv('--text-muted', '#a39aa9')
        };

        const geoms = edges.map(e => ({ e, g: edgeGeom(e) })).filter(o => o.g);
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        const grow = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
        nodes.forEach(n => { const s = sz(n); grow(n.x, n.y); grow(n.x + s.w, n.y + s.h); });
        geoms.forEach(({ e, g }) => {
            e.points.forEach(p => grow(p.x, p.y));
            g.segs.forEach((s, i) => {
                if (e.labels[i]) {
                    const hw = e.labels[i].length * 3.4 + 16;
                    grow(s.mid.x - hw, s.mid.y - 34); grow(s.mid.x + hw, s.mid.y);
                }
            });
        });

        const PAD = 42, W = x2 - x1 + PAD * 2, H = y2 - y1 + PAD * 2;
        const scale = Math.min(2, 8192 / Math.max(W, H), Math.sqrt(16e6 / (W * H)));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(W * scale));
        canvas.height = Math.max(1, Math.round(H * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = COL.bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.translate(PAD - x1, PAD - y1);

        const rr = (x, y, w, h, r) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
        };
        const wrap = (text, maxW, maxLines) => {
            const out = [];
            String(text || '').split('\n').forEach(par => {
                let line = '';
                const push = () => { out.push(line); line = ''; };
                par.split(/(\s+)/).forEach(tok => {
                    if (!tok) return;
                    if (ctx.measureText(line + tok).width <= maxW) { line += tok; return; }
                    if (line.trim()) push();
                    tok = tok.trimStart();
                    for (const ch of tok) { if (ctx.measureText(line + ch).width > maxW && line) push(); line += ch; }
                });
                out.push(line);
            });
            if (out.length > maxLines) {
                out.length = maxLines;
                let l = out[maxLines - 1].replace(/\s+$/, '');
                while (l && ctx.measureText(l + '…').width > maxW) l = l.slice(0, -1);
                out[maxLines - 1] = l + '…';
            }
            return out;
        };

        // Garis & panah
        const tmp = document.createElementNS(SVGNS, 'svg');
        tmp.setAttribute('width', '0'); tmp.setAttribute('height', '0');
        tmp.style.cssText = 'position:fixed;left:-9999px;top:0;';
        document.body.appendChild(tmp);
        try {
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            geoms.forEach(({ g }) => {
                ctx.strokeStyle = COL.line; ctx.globalAlpha = .85; ctx.lineWidth = 1.5;
                g.segs.forEach(s => ctx.stroke(new Path2D(s.d)));
                const last = g.segs[g.segs.length - 1];
                if (last) {
                    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', last.d); tmp.appendChild(p);
                    const L = p.getTotalLength(), a = p.getPointAtLength(L), b = p.getPointAtLength(Math.max(0, L - 2));
                    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(a.y - b.y, a.x - b.x)); ctx.translate(-8.5, -5);
                    ctx.beginPath(); ctx.moveTo(2, 1.5); ctx.lineTo(8.5, 5); ctx.lineTo(2, 8.5); ctx.stroke(); ctx.restore();
                }
                ctx.globalAlpha = 1;
            });
        } finally { tmp.remove(); }

        // Nodes
        nodes.forEach(n => {
            const s = sz(n), el = nodeEls.get(n.id);
            ctx.fillStyle = COL.node; rr(n.x, n.y, s.w, s.h, 13); ctx.fill();
            ctx.strokeStyle = n.taskRef != null ? `rgba(${cv('--accent-rgb', '211,32,46')},.48)` : `rgba(${cv('--fg-rgb', '255,255,255')},.15)`;
            ctx.lineWidth = 1; ctx.stroke();
            ctx.textBaseline = 'top'; ctx.textAlign = 'left';
            if (!el) {
                ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = COL.main;
                wrap(n.text || '', s.w - 24, 6).forEach((ln, i) => ctx.fillText(ln, n.x + 12, n.y + 10 + i * 19));
                return;
            }
            const nr = el.getBoundingClientRect(), k = (nr.width / s.w) || 1;
            const rel = (r) => ({ x: n.x + (r.left - nr.left) / k, y: n.y + (r.top - nr.top) / k, w: r.width / k, h: r.height / k });

            // Gambar legacy asset (n.asset) & gambar inline (<img data-img="...">)
            el.querySelectorAll('.fc-node-asset img, .fc-node-ed img').forEach(im => {
                const mr = im.getBoundingClientRect(); if (!mr.width || !mr.height) return;
                const r = rel(mr);
                ctx.save(); rr(r.x, r.y, r.w, r.h, 8); ctx.clip();
                try { ctx.drawImage(im, r.x, r.y, r.w, r.h); } catch (_) { }
                ctx.restore();
            });

            // Teks inline per baris (termasuk daftar bullet / number / bold)
            const ed = el.querySelector('.fc-node-ed');
            if (ed) {
                const c = getComputedStyle(ed), fs = parseFloat(c.fontSize) || 13;
                const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
                const drawnLi = new Set();
                let nd;
                ctx.fillStyle = COL.main;
                while ((nd = tw.nextNode())) {
                    if (!nd.data || !nd.data.trim()) continue;
                    const par = nd.parentElement;
                    const bold = !!(par && par.closest('b,strong'));
                    const ital = !!(par && par.closest('i,em'));
                    ctx.font = `${ital ? 'italic ' : ''}${bold ? '700' : '400'} ${fs}px ${c.fontFamily}`;
                    const range = document.createRange();
                    range.selectNodeContents(nd);
                    for (const rect of Array.from(range.getClientRects())) {
                        if (!rect.width || !rect.height) continue;
                        const lr = rel(rect);
                        const li = par && par.closest('li');
                        if (li && !drawnLi.has(li)) {
                            drawnLi.add(li);
                            const ul = li.parentElement;
                            if (ul) {
                                const mark = ul.nodeName === 'OL' ? (Array.from(ul.children).indexOf(li) + 1) + '.' : (ul.classList.contains('dash') ? '-' : '•');
                                ctx.fillText(mark, lr.x - 14, lr.y + (lr.h - fs) / 2);
                            }
                        }
                        const subText = extractLineTextForRect(nd, rect);
                        ctx.fillText(subText, lr.x, lr.y + (lr.h - fs) / 2);
                    }
                }
            }

            // Task badge
            el.querySelectorAll('.fc-node-task .fc-tk-badge').forEach(bd => {
                const txt = (bd.textContent || '').trim(), r0 = bd.getBoundingClientRect(), c = getComputedStyle(bd);
                if (!txt || !r0.width) return;
                const r = rel(r0), fs = parseFloat(c.fontSize) || 10.5;
                ctx.font = `600 ${fs}px ${c.fontFamily}`; ctx.fillStyle = COL.muted;
                ctx.fillText(txt, r.x + 8, r.y + (r.h - fs) / 2);
            });
        });

        // Catatan garis
        ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        geoms.forEach(({ e, g }) => e.labels.forEach((t, i) => {
            if (!t || !g.segs[i]) return;
            const m = g.segs[i].mid, w = ctx.measureText(t).width + 14, h = 20, bx = m.x - w / 2, by = m.y - 8 - h;
            ctx.fillStyle = `rgba(${cv('--surface-rgb', '12,10,13')},.92)`; rr(bx, by, w, h, 6); ctx.fill();
            ctx.strokeStyle = `rgba(${cv('--fg-rgb', '255,255,255')},.18)`; ctx.lineWidth = 1; ctx.stroke();
            ctx.fillStyle = COL.main; ctx.fillText(t, m.x, by + h / 2 + .5);
        }));

        // Watermark
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const wm = 'board.pemstd.my.id', fg = cv('--fg-rgb', '255,255,255');
        ctx.font = '500 8px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const wbh = 14, wbw = ctx.measureText(wm).width + 14, wbx = 10, wby = H - wbh - 8;
        ctx.globalAlpha = .32;
        ctx.fillStyle = `rgba(${fg},.06)`; rr(wbx, wby, wbw, wbh, wbh / 2); ctx.fill();
        ctx.strokeStyle = `rgba(${fg},.14)`; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = COL.muted; ctx.fillText(wm, wbx + 7, wby + wbh / 2 + .5);
        ctx.globalAlpha = 1;

        const name = ((f.title || 'flowchart').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'flowchart') + '.png';
        canvas.toBlob(async (blob) => {
            if (!blob) { status('Gagal membuat gambar PNG.'); return; }
            if (typeof FCN !== 'undefined' && FCN.saveExport) {
                try {
                    await FCN.saveExport(blob, name);
                    return;
                } catch (err) {
                    console.warn('FCN.saveExport gagal:', err);
                }
            }
            const url = URL.createObjectURL(blob), a = document.createElement('a');
            a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            status(`Diekspor: ${name}`);
        }, 'image/png');
    }

    function extractLineTextForRect(textNode, targetRect) {
        const s = textNode.data;
        if (!s || s.length <= 1) return s;
        const r = document.createRange();
        r.selectNodeContents(textNode);
        if (r.getClientRects().length <= 1) return s;
        let out = '';
        for (let i = 0; i < s.length; i++) {
            r.setStart(textNode, i);
            r.setEnd(textNode, i + 1);
            const cr = r.getBoundingClientRect();
            if (cr.top >= targetRect.top - 2 && cr.bottom <= targetRect.bottom + 2) out += s[i];
        }
        return out || s;
    }

    /* --------------------------------------------------------
     * DRAG & CONNECT & POINTER STATE MACHINE
     * -------------------------------------------------------- */
    function beginDrag(p, nodeIds, withSelPts) {
        pushHist(); beginGesture();
        const ids = new Set(nodeIds);
        const pts = [], seen = new Set();
        if (withSelPts) {
            sel.pts.forEach((eid, pid) => {
                const e = emap.get(eid), pt = e && e.points.find(q => q.id === pid);
                if (pt) { seen.add(pt.id); pts.push({ pt, e, x: pt.x, y: pt.y }); }
            });
        }
        const nodes = Array.from(ids).map(i => nmap.get(i)).filter(Boolean).map(n => ({ n, x: n.x, y: n.y }));
        const edges = new Set(edgesOfNodes(ids));
        pts.forEach(o => edges.add(o.e));
        p.drag = { nodes, pts, edges };
    }
    function dragMove(p) {
        const d = p.drag, z = cur().view.z;
        const dx = (p.x - p.sx) / z, dy = (p.y - p.sy) / z;
        d.nodes.forEach(o => { o.n.x = f1(o.x + dx); o.n.y = f1(o.y + dy); placeNode(o.n); });
        d.pts.forEach(o => { o.pt.x = f1(o.x + dx); o.pt.y = f1(o.y + dy); });
        sched(d.redraw || (d.redraw = () => d.edges.forEach(e => drawEdge(e, true))));
    }
    function endDrag(p) {
        if (!p.drag) return;
        p.drag.edges.forEach(e => drawEdge(e));
        animDirty.clear(); p.drag = null; scheduleSave();
    }

    function beginLink(p) {
        p.role = 'link'; beginGesture();
        const el = nodeEls.get(p.nid); if (el) el.classList.add('linking');
        tempLine = svgEl('path', { class: 'fc-temp' }); gTemp.appendChild(tempLine);
        updateLink(p);
    }
    function updateLink(p) {
        const n = nmap.get(p.nid); if (!n || !tempLine) return;
        const w = toWorld(p.x, p.y), s = clipToRect(rectOf(n), w);
        tempLine.setAttribute('d', `M${f1(s.x)} ${f1(s.y)} L${f1(w.x)} ${f1(w.y)}`);
        const t = nodeAtWorld(w, p.nid);
        nodeEls.forEach((el, id) => el.classList.toggle('drop', !!t && t.id === id));
    }
    function endLink(p, cancel) {
        const el = nodeEls.get(p.nid); if (el) el.classList.remove('linking');
        nodeEls.forEach(e => e.classList.remove('drop'));
        if (tempLine) { tempLine.remove(); tempLine = null; }
        if (cancel) return;
        const t = nodeAtWorld(toWorld(p.x, p.y), p.nid);
        if (t) createEdge(p.nid, t.id);
    }

    const moved = (p) => Math.hypot(p.x - p.sx, p.y - p.sy) > (p.touch ? CFG.SLOP_TOUCH : CFG.SLOP_MOUSE);
    const BUSY = ['sel', 'node-drag', 'link', 'pt-drag', 'sel-move'];

    function onDown(e) {
        if (!cur()) return;
        if (e.target.closest('.fc-ui')) return;
        if (e.pointerType === 'mouse' && e.button === 2) return;

        // Jika klik di dalam node yang sedang aktif diedit inline, biarkan native selection/caret jalan
        const editingNodeEl = editId != null ? nodeEls.get(editId) : null;
        if (editingNodeEl && editingNodeEl.contains(e.target) && !e.target.closest('.fc-node-zoom')) {
            return;
        }
        if (editId != null) commitEdit(true);

        closeQuick(); closeLabelEdit(true);
        fcFocused = true;
        try { vp.setPointerCapture(e.pointerId); } catch (_) { }
        const touch = e.pointerType !== 'mouse';
        const p = {
            id: e.pointerId, touch, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY,
            role: null, timer: 0, noHold: false, mod: !!(e.shiftKey || e.ctrlKey || e.metaKey)
        };
        ptrs.set(p.id, p);

        if (!touch && e.button === 1) { e.preventDefault(); p.role = 'pan'; beginGesture(); return; }
        if (!touch && e.button !== 0) return;

        if (touch) {
            const others = Array.from(ptrs.values()).filter(q => q !== p && q.touch);
            if (others.length) {
                if (others.some(q => BUSY.includes(q.role))) { p.role = 'empty'; p.noHold = true; return; }
                const q = others.find(o => o.role && o.role !== 'pinch');
                if (q) { startPinch(q, p); return; }
                p.role = null; return;
            }
        }

        const t = e.target;
        const ptEl = t.closest('.fc-pt'), nEl = t.closest('.fc-node'), hitEl = t.closest('.fc-seg-hit'), lbEl = t.closest('.fc-label');
        if (ptEl) {
            p.role = 'pt-pending'; p.eid = ptEl.dataset.eid; p.pid = ptEl.dataset.pid;
            if (touch) p.timer = setTimeout(() => { if (p.role === 'pt-pending') { p.role = null; removePoint(p.eid, p.pid); } }, CFG.HOLD_POINT_DEL_MS);
            return;
        }
        if (nEl) {
            p.role = 'node-pending'; p.nid = nEl.dataset.nid;
            p.zoomBtn = !!t.closest('.fc-node-zoom');
            if (!p.zoomBtn) p.timer = setTimeout(() => { if (p.role === 'node-pending') beginLink(p); }, CFG.HOLD_LINK_MS);
            return;
        }
        if (hitEl) { p.role = 'edge-pending'; p.eid = hitEl.dataset.eid; p.seg = +hitEl.dataset.seg; return; }
        if (lbEl) { p.role = 'label-pending'; p.eid = lbEl.dataset.eid; p.seg = +lbEl.dataset.seg; return; }

        if (moveMode && hasSel()) { p.role = 'move-pending'; return; }
        p.role = 'empty';
        if (touch && !p.noHold) p.timer = setTimeout(() => { if (p.role === 'empty') beginSelect(p); }, CFG.HOLD_SELECT_MS);
    }

    function startPinch(a, b) {
        clearTimeout(a.timer); clearTimeout(b.timer);
        a.role = 'pinch'; b.role = 'pinch';
        pinchState = { a: a.id, b: b.id, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        beginGesture();
    }

    function onMove(e) {
        const p = ptrs.get(e.pointerId); if (!p) return;
        const px = p.x, py = p.y;
        p.x = e.clientX; p.y = e.clientY;
        const dx = p.x - px, dy = p.y - py;
        switch (p.role) {
            case 'empty':
                if (!moved(p)) break;
                clearTimeout(p.timer);
                if (p.touch) { p.role = 'pan'; beginGesture(); panBy(dx, dy); } else { beginSelect(p); }
                break;
            case 'pan': panBy(dx, dy); break;
            case 'pinch': pinchMove(); break;
            case 'sel': sched(updateSelRect); break;
            case 'move-pending':
                if (moved(p)) { p.role = 'sel-move'; beginDrag(p, unlocked(sel.nodes), true); dragMove(p); }
                break;
            case 'sel-move': case 'node-drag': case 'pt-drag': dragMove(p); break;
            case 'node-pending': {
                if (!moved(p)) break;
                clearTimeout(p.timer);
                const nl = nmap.get(p.nid);
                if (sel.nodes.has(p.nid)) { p.role = 'node-drag'; beginDrag(p, unlocked(sel.nodes), true); }
                else if (nl && nl.locked) { p.role = 'empty'; break; }
                else { p.role = 'node-drag'; if (hasSel()) clearSel(); beginDrag(p, [p.nid], false); }
                dragMove(p);
                break;
            }
            case 'link': updateLink(p); break;
            case 'pt-pending':
                if (!moved(p)) break;
                clearTimeout(p.timer); p.role = 'pt-drag';
                {
                    const eo = emap.get(p.eid), pt = eo && eo.points.find(q => q.id === p.pid);
                    if (!pt) { p.role = null; break; }
                    pushHist(); beginGesture();
                    p.drag = { nodes: [], pts: [{ pt, e: eo, x: pt.x, y: pt.y }], edges: new Set([eo]) };
                }
                dragMove(p);
                break;
            case 'edge-pending': case 'label-pending':
                if (!moved(p)) break;
                if (p.touch) { p.role = 'pan'; beginGesture(); panBy(dx, dy); } else { beginSelect(p); }
                break;
            default: break;
        }
    }

    function panBy(dx, dy) { const v = cur().view; v.x += dx; v.y += dy; applyView(); }
    function pinchMove() {
        if (!pinchState) return;
        const a = ptrs.get(pinchState.a), b = ptrs.get(pinchState.b); if (!a || !b) return;
        const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const v = cur().view;
        v.x += mx - pinchState.mx; v.y += my - pinchState.my;
        zoomAt(mx, my, d / pinchState.d);
        pinchState.d = d; pinchState.mx = mx; pinchState.my = my;
    }

    function onUp(e) {
        const p = ptrs.get(e.pointerId); if (!p) return;
        clearTimeout(p.timer);
        const cancel = e.type === 'pointercancel';
        p.x = e.clientX; p.y = e.clientY;
        switch (p.role) {
            case 'empty': if (!cancel) emptyTap(p); break;
            case 'pinch': {
                const other = Array.from(ptrs.values()).find(q => q !== p && q.role === 'pinch');
                if (other) { other.role = 'pan'; other.noHold = true; }
                pinchState = null; break;
            }
            case 'sel': finishSelect(cancel); break;
            case 'node-pending': if (!cancel) tapNode(p); break;
            case 'node-drag': case 'sel-move': case 'pt-drag': endDrag(p); break;
            case 'link': endLink(p, cancel); break;
            case 'pt-pending': if (!cancel && !p.touch) removePoint(p.eid, p.pid); break;
            case 'edge-pending': if (!cancel) openQuick(p); break;
            case 'label-pending': if (!cancel) openLabelEdit(p.eid, p.seg); break;
            default: break;
        }
        ptrs.delete(p.id);
        try { vp.releasePointerCapture(p.id); } catch (_) { }
        if (!ptrs.size) endGesture();
    }

    function emptyTap(p) {
        const now = performance.now();
        if (lastTap && now - lastTap.t < CFG.DBL_MS && dist(lastTap, p) < CFG.DBL_DIST) {
            lastTap = null; clearSel(); createNodeAt(p.x, p.y, true);
            return;
        }
        lastTap = { t: now, x: p.x, y: p.y };
        if (hasSel() && !moveMode) clearSel();
    }

    function tapNode(p) {
        const n = nmap.get(p.nid); if (!n) return;
        if (p.zoomBtn) { openNodeImagePreview(n.id); return; }
        if (p.mod) { toggleNodeSel(n.id); return; }
        if (hasSel() && !moveMode) clearSel();
        if (n.locked) {
            sel = emptySel(); sel.nodes.add(n.id); paintSelection(); showSelBar();
            status('Node terkunci. Pakai tombol Buka kunci untuk mengedit.');
            return;
        }
        if (n.taskRef != null) { openTaskModal(n.taskRef); return; }
        // Klik node = edit langsung inline tanpa panel detail!
        startEdit(n.id);
    }

    function onWheel(e) {
        if (!cur() || e.target.closest('.fc-ui')) return;
        e.preventDefault();
        beginGesture();
        const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
        zoomAt(e.clientX, e.clientY, k);
        clearTimeout(wheelT);
        wheelT = setTimeout(() => { if (!ptrs.size) endGesture(); }, 160);
    }

    /* --------------------------------------------------------
     * TASK NODE IMPORT & LINK KE TASK MODAL
     * -------------------------------------------------------- */
    function openTaskImport() {
        if (!cur()) return;
        $('fcTaskImport').classList.add('open');
        $('fcTiSearch').value = '';
        tiN = 0;
        renderTaskImport();
        setTimeout(() => $('fcTiSearch').focus(), 30);
    }
    function closeTaskImport() { const el = $('fcTaskImport'); if (el) el.classList.remove('open'); }
    function renderTaskImport() {
        const box = $('fcTiList'); if (!box) return;
        const keep = box.scrollTop; box.textContent = '';
        const q = ($('fcTiSearch').value || '').trim().toLowerCase(), f = cur();
        const rank = (t) => t.archived ? 3 : t.status === 'today' ? 0 : t.status === 'available' ? 1 : 2;
        const list = (typeof tasks !== 'undefined' ? tasks : [])
            .filter(t => !q || String(t.text || '').toLowerCase().indexOf(q) >= 0)
            .sort((a, b) => rank(a) - rank(b));
        if (!list.length) {
            box.innerHTML = '<div class="fc-tk-empty">' + (q ? 'Task tidak ditemukan.' : 'Belum ada task di board ini.') + '</div>';
            return;
        }
        list.forEach(t => {
            const st = t.archived ? 'archived' : (t.status || 'available');
            const it = document.createElement('div');
            it.className = 'fc-tk-item' + ((f && f.nodes.some(n => sameId(n.taskRef, t.id))) ? ' on' : '');
            it.dataset.st = st;
            it.innerHTML = `<span class="fc-tk-dot"></span><span class="fc-tk-title">${esc(taskTitle(t))}</span><span class="fc-tk-chk">✓</span><span class="fc-tk-st">${TASK_ST[st] || ''}</span>`;
            it.onclick = () => importTask(t.id);
            box.appendChild(it);
        });
        box.scrollTop = keep;
    }
    function importTask(taskId) {
        const f = cur(), t = taskOf(taskId); if (!f || !t) return;
        if (f.nodes.some(n => sameId(n.taskRef, taskId))) { status('Task itu sudah ada di flowchart ini.'); return; }
        const r = vp.getBoundingClientRect(), c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
        const off = (tiN++ % 12) * 26;
        addNodes([{ x: c.x - CFG.NODE_W / 2 + off, y: c.y - 30 + off, taskRef: t.id }]);
        renderTaskImport();
        status(`Task "${taskTitle(t)}" ditambahkan sebagai node.`);
    }
    function openTaskModal(taskId) {
        const t = taskOf(taskId);
        if (!t) { status('Task tidak ditemukan (mungkin sudah dihapus).'); return; }
        if (typeof openNode === 'function') openNode(t.id);
    }

    function openLinkPopup(taskId) {
        if (!hasProject()) return;
        const ov = $('fcLinkOverlay'); if (!ov) return;
        const task = typeof tasks !== 'undefined' ? tasks.find(t => t.id === taskId) : null;
        if (!task) return;
        renderLinkList(task);
        ov.classList.add('open');
    }
    function closeLinkPopup() { const ov = $('fcLinkOverlay'); if (ov) ov.classList.remove('open'); }
    function renderLinkList(task) {
        const list = $('fcLinkList'); if (!list) return;
        list.innerHTML = '';
        if (!flows.length) {
            list.innerHTML = '<div class="fc-link-empty">Belum ada flowchart. Buat dulu via tombol Flowchart.</div>';
            return;
        }
        const linked = task.linkedFlows || [], auto = autoFlowsOf(task.id).map(f => f.id);
        flows.slice().sort((a, b) => b.createdAt - a.createdAt).forEach(f => {
            const isAuto = auto.indexOf(f.id) >= 0, on = isAuto || linked.includes(f.id);
            const item = document.createElement('div');
            item.className = 'fc-link-item' + (on ? ' linked' : '');
            const badge = isAuto
                ? `<span class="fc-li-badge">${typeof ICO !== 'undefined' ? ICO.lbl('flow', 'Via node') : 'Via node'}</span>`
                : (on ? '<span class="fc-li-badge">✓ Tertaut</span>' : '');
            item.innerHTML = `<span class="fc-li-title">${esc(f.title || 'Tanpa judul')}</span>${badge}`;
            item.onclick = () => toggleFlowLink(task, f.id);
            list.appendChild(item);
        });
    }
    function toggleFlowLink(task, flowId) {
        if (autoFlowsOf(task.id).some(f => f.id === flowId)) {
            status('Tautan ini otomatis dari node flowchart.');
            return;
        }
        if (!task.linkedFlows) task.linkedFlows = [];
        const i = task.linkedFlows.indexOf(flowId);
        if (i === -1) task.linkedFlows.push(flowId); else task.linkedFlows.splice(i, 1);
        renderLinkList(task); renderLinkedChips(task);
        projSave();
    }
    function renderLinkedChips(task) {
        const wrap = $('fcLinkedFlows'); if (!wrap) return;
        wrap.innerHTML = '';
        const auto = autoFlowsOf(task.id), autoIds = auto.map(f => f.id);
        auto.forEach(f => {
            const cnt = f.nodes.filter(n => sameId(n.taskRef, task.id)).length;
            const chip = document.createElement('span');
            chip.className = 'fc-linked-chip auto';
            chip.title = 'Tertaut otomatis dari node flowchart. Klik untuk membuka.';
            chip.innerHTML = `<span>${typeof ICO !== 'undefined' ? ICO.svg('flow') : ''}</span><span>${esc(f.title || 'Tanpa judul')}</span>${cnt > 1 ? `<span class="chip-n">×${cnt}</span>` : ''}`;
            chip.onclick = () => openWindow(f.id);
            wrap.appendChild(chip);
        });
        (task.linkedFlows || []).forEach(fid => {
            if (autoIds.indexOf(fid) >= 0) return;
            const f = flows.find(x => x.id === fid); if (!f) return;
            const chip = document.createElement('span');
            chip.className = 'fc-linked-chip';
            chip.title = 'Buka flowchart ini';
            chip.innerHTML = `<span>${typeof ICO !== 'undefined' ? ICO.svg('flow') : ''}</span><span>${esc(f.title || 'Tanpa judul')}</span><span class="chip-x" title="Lepas tautan">✕</span>`;
            chip.onclick = (e) => {
                if (e.target.classList.contains('chip-x')) {
                    task.linkedFlows = task.linkedFlows.filter(x => x !== fid);
                    renderLinkedChips(task); projSave();
                } else openWindow(fid);
            };
            wrap.appendChild(chip);
        });
    }

    /* --------------------------------------------------------
     * DRAG, RESIZE (LEBAR, TINGGI, POJOK), DETACH & KEYBOARD
     * -------------------------------------------------------- */
    function initDrag() {
        const b = win.querySelector('.fc-bar'); if (!b) return;
        let st = null;
        b.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button') || win.classList.contains('maxed') || narrow()) return;
            const r = win.getBoundingClientRect();
            st = { mx: e.clientX, my: e.clientY, wx: r.left, wy: r.top };
            b.setPointerCapture(e.pointerId); win.style.transition = 'none';
        });
        b.addEventListener('pointermove', (e) => {
            if (!st) return;
            const topSafe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 0;
            win.style.left = clamp(st.wx + e.clientX - st.mx, 0, Math.max(0, window.innerWidth - win.offsetWidth)) + 'px';
            win.style.top = clamp(st.wy + e.clientY - st.my, topSafe, Math.max(topSafe, window.innerHeight - 44)) + 'px';
            win.style.right = 'auto'; win.style.bottom = 'auto';
        });
        const end = () => { st = null; win.style.transition = ''; };
        b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    }

    function initResize() {
        const hH = win.querySelector('.fc-resize-handle');
        const wH = win.querySelector('.fc-resize-w-handle');
        const cH = win.querySelector('.fc-resize-c');
        const body = win.querySelector('.fc-body');
        const bind = (h, onStart, onMove) => {
            if (!h) return;
            let st = null;
            h.addEventListener('pointerdown', (e) => {
                e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('active');
                win.style.transition = 'none'; st = onStart(e);
            });
            h.addEventListener('pointermove', (e) => { if (st) onMove(e, st); });
            const end = () => { st = null; h.classList.remove('active'); win.style.transition = ''; if (cur()) applyView(); };
            h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
        };
        bind(hH, (e) => ({ y: e.clientY, h: body.offsetHeight }), (e, st) => {
            const maxH = window.innerHeight - win.getBoundingClientRect().top - 52;
            body.style.height = clamp(st.h + e.clientY - st.y, 220, Math.max(220, maxH)) + 'px';
        });
        bind(wH, (e) => ({ x: e.clientX, w: win.offsetWidth }), (e, st) => {
            const maxW = window.innerWidth - win.getBoundingClientRect().left - 8;
            win.style.width = clamp(st.w + e.clientX - st.x, 340, Math.max(340, maxW)) + 'px';
        });
        bind(cH, (e) => ({ x: e.clientX, y: e.clientY, w: win.offsetWidth, h: body.offsetHeight }), (e, st) => {
            const r = win.getBoundingClientRect();
            const maxW = window.innerWidth - r.left - 8;
            const maxH = window.innerHeight - r.top - 52;
            win.style.width = clamp(st.w + e.clientX - st.x, 340, Math.max(340, maxW)) + 'px';
            body.style.height = clamp(st.h + e.clientY - st.y, 220, Math.max(220, maxH)) + 'px';
        });
    }

    function detachFlow() {
        if (detId) { if (detWin) detWin.raise(); return; }
        const f = cur(); if (!f) return;
        if (typeof DW === 'undefined') return;
        commitEdit(true); closeQuick(); closeLabelEdit(false);
        const main = $('fcMain'), panels = main.parentNode;
        detPh = document.createElement('div');
        detPh.className = 'fc-main no-flow'; detPh.id = 'fcDetPh';
        detPh.innerHTML = '<div class="fc-main-empty"><span>⧉</span><span>Flowchart dibuka di window terpisah.<br>Tutup window itu untuk mengembalikannya ke sini.</span></div>';
        detId = f.id;
        detWin = DW.create({
            title: f.title || 'Tanpa judul',
            ico: typeof ICO !== 'undefined' ? ICO.svg('flow') : '',
            cls: 'dw-flow', width: 820, height: 560,
            onClose: attachBack,
            onResize: () => { if (cur()) applyView(); },
            onMin: () => syncSmil(),
            onMax: () => syncSmil()
        });
        const body = document.createElement('div'); body.className = 'fc-body';
        const pn = document.createElement('div'); pn.className = 'fc-panels';
        panels.replaceChild(detPh, main);
        pn.appendChild(main); body.appendChild(pn); detWin.body.appendChild(body);
        detWin.el.addEventListener('pointerdown', () => { fcFocused = true; }, true);
        syncSmil(); renderList();
        setTimeout(() => { if (cur()) applyView(); }, 40);
    }

    function attachBack() {
        if (!detId) return;
        commitEdit(true); closeQuick(); closeLabelEdit(false);
        const main = $('fcMain'), ph = detPh, w = detWin;
        detId = null; detWin = null; detPh = null;
        if (ph && ph.parentNode && main) ph.parentNode.replaceChild(main, ph);
        if (w) w.destroy();
        if (win.classList.contains('open') && !win.classList.contains('minimized')) { if (cur()) applyView(); }
        else parkCanvas();
        syncSmil(); renderList();
    }

    function onKey(e) {
        if (e.key === 'Escape') {
            const isOpen = (id) => { const el = $(id); return el && el.classList.contains('open'); };
            const wo = isLive();
            if (typeof openId !== 'undefined' && openId !== null) return;
            let handled = true;
            if (isOpen('fcConfirmOverlay')) resolveConfirm(false);
            else if (isOpen('fcTaskImport')) closeTaskImport();
            else if (isOpen('fcPreview')) closePreview();
            else if (editId != null) commitEdit(true);
            else if (labelEd) closeLabelEdit(false);
            else if (quick) closeQuick();
            else if (isOpen('fcLinkOverlay')) closeLinkPopup();
            else if (wo && moveMode) exitMoveMode();
            else if (wo && hasSel()) clearSel();
            else handled = false;
            if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
            return;
        }
        if (!isLive() || !fcFocused) return;
        const t = e.target, editable = t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName));
        const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
        if (ctrl && (k === 'z' || k === 'y')) {
            if (editable) {
                if (win.contains(t) || (detWin && detWin.el.contains(t))) e.stopImmediatePropagation();
                return;
            }
            e.preventDefault(); e.stopImmediatePropagation();
            if (k === 'y' || e.shiftKey) redo(); else undo();
            return;
        }
        if (editable || editId != null || $('fcConfirmOverlay').classList.contains('open')) return;
        if (ctrl && k === 'c' && hasSel()) { e.preventDefault(); copySel(); }
        else if (ctrl && k === 'a') { e.preventDefault(); selectAll(); }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSel()) { e.preventDefault(); deleteSel(); }
    }

    /* --------------------------------------------------------
     * INIT
     * -------------------------------------------------------- */
    function init() {
        win = $('flowWindow'); if (!win) return;
        vp = $('fcViewport'); world = $('fcWorld');
        gNodes = $('fcNodes'); gEdges = $('fcEdges'); gTemp = $('fcTemp');
        gPts = $('fcPts'); gLbls = $('fcLbls'); miniBar = $('fcMiniBar');

        imgInput = document.createElement('input');
        imgInput.type = 'file'; imgInput.accept = 'image/*'; imgInput.multiple = true; imgInput.hidden = true;
        document.body.appendChild(imgInput);

        syncSmil();

        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver((entries) => {
                const ids = new Set();
                entries.forEach(en => { const id = en.target.dataset.nid; if (id && measure(id)) ids.add(id); });
                if (ids.size && cur()) {
                    sched(() => edgesOfNodes(ids).forEach(e => drawEdge(e)));
                    if (editId != null && ids.has(editId)) placeMiniBar();
                }
            });
        }

        const fb = $('flowBtn'); if (fb) fb.addEventListener('click', toggleWindow);
        $('fcCloseBtn').addEventListener('click', closeWindow);
        $('fcMinBtn').addEventListener('click', toggleMinimize);
        $('fcMaxBtn').addEventListener('click', toggleMax);
        $('fcListBtn').addEventListener('click', toggleList);
        $('fcNewBtn').addEventListener('click', createFlow);
        const dtb = $('fcDetachBtn'); if (dtb) dtb.addEventListener('click', detachFlow);
        if (narrow()) win.classList.add('list-collapsed');

        $('fcFlowTitle').addEventListener('input', () => {
            const f = cur(); if (!f) return;
            f.title = $('fcFlowTitle').value; renderList(); scheduleSave();
        });
        $('fcFlowTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
        $('fcUndoBtn').addEventListener('click', undo);
        $('fcRedoBtn').addEventListener('click', redo);
        $('fcAddNodeBtn').addEventListener('click', () => {
            if (!cur() || !vp) return;
            const r = vp.getBoundingClientRect();
            createNodeAt(r.left + r.width / 2, r.top + r.height / 2, true);
        });
        $('fcPasteBtn').addEventListener('click', paste);
        $('fcTaskNodeBtn').addEventListener('click', openTaskImport);
        $('fcSpreadBtn').addEventListener('click', antiOverlap);
        $('fcFitBtn').addEventListener('click', fitView);
        $('fcExportBtn').addEventListener('click', () => exportPng(true));
        $('fcDelFlowBtn').addEventListener('click', deleteFlow);
        $('fcZoomIn').addEventListener('click', () => zoomCenter(1.25));
        $('fcZoomOut').addEventListener('click', () => zoomCenter(0.8));
        $('fcZoomLbl').addEventListener('click', fitView);
        updateHistBtns(); updatePasteBtn();

        // Delegasi event untuk inline rich-text editor di dalam .fc-node-ed (sama persis dengan #taskInput)
        gNodes.addEventListener('keydown', (e) => {
            const ed = e.target.closest('.fc-node-ed');
            if (!ed || editId == null) return;
            if (e.key === 'Enter' && !e.isComposing) {
                if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); commitEdit(true); return; }
                if (!e.shiftKey && typeof titleInLi === 'function' && !titleInLi()) {
                    e.preventDefault();
                    document.execCommand('insertLineBreak');
                    ed.dispatchEvent(new Event('input', { bubbles: true }));
                    return;
                }
            }
            if (typeof titleKey === 'function') titleKey(e, ed);
        });

        gNodes.addEventListener('input', (e) => {
            const ed = e.target.closest('.fc-node-ed');
            if (!ed || editId == null) return;
            if (typeof titleAutoList === 'function') titleAutoList(e, ed);
            if (ed.innerHTML === '<br>') ed.innerHTML = '';
            syncEditingNode(ed);
        });

        gNodes.addEventListener('paste', (e) => {
            const ed = e.target.closest('.fc-node-ed');
            if (!ed || editId == null) return;
            e.preventDefault();
            const cd = e.clipboardData;
            const imgItem = cd && Array.from(cd.items || []).find(i => i.kind === 'file' && /^image\//.test(i.type));
            if (imgItem && typeof titleInsertImage === 'function') {
                const selObj = window.getSelection();
                const rng = (selObj && selObj.rangeCount && ed.contains(selObj.anchorNode))
                    ? selObj.getRangeAt(0).cloneRange() : null;
                titleInsertImage(ed, imgItem.getAsFile(), rng);
                return;
            }
            const txt = (cd && cd.getData('text/plain')) || '';
            if (txt) {
                document.execCommand('insertText', false, txt.replace(/\r\n/g, '\n'));
                syncEditingNode(ed);
            }
        });

        gNodes.addEventListener('click', (e) => {
            if (editId == null || e.target.tagName !== 'IMG') return;
            const ed = e.target.closest('.fc-node-ed'); if (!ed) return;
            const was = e.target.classList.contains('sel');
            ed.querySelectorAll('img.sel').forEach(x => x.classList.remove('sel'));
            if (!was) e.target.classList.add('sel');
        });

        gNodes.addEventListener('dblclick', (e) => {
            if (e.target.tagName !== 'IMG') return;
            const nEl = e.target.closest('.fc-node');
            if (nEl) { e.stopPropagation(); openNodeImagePreview(nEl.dataset.nid, e.target); }
        });

        // Mini Format Bar (untuk inline edit)
        if (miniBar) {
            miniBar.addEventListener('mousedown', (e) => e.preventDefault());
            miniBar.addEventListener('click', async (e) => {
                const b = e.target.closest('button'); if (!b || editId == null) return;
                const ed = nodeEls.get(editId)?.querySelector('.fc-node-ed');
                if (b.dataset.cmd && ed) {
                    ed.focus();
                    document.execCommand(b.dataset.cmd);
                    syncEditingNode(ed);
                } else if (b.dataset.act === 'img') {
                    await insertImagePickerForEditNode();
                } else if (b.dataset.act === 'del') {
                    const target = editId;
                    commitEdit(true);
                    await deleteNode(target);
                } else if (b.dataset.act === 'done') {
                    commitEdit(true);
                }
            });
        }

        // Canvas pointer
        vp.addEventListener('pointerdown', onDown);
        vp.addEventListener('pointermove', onMove);
        vp.addEventListener('pointerup', onUp);
        vp.addEventListener('pointercancel', onUp);
        vp.addEventListener('wheel', onWheel, { passive: false });
        vp.addEventListener('contextmenu', (e) => e.preventDefault());
        vp.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

        // Drag-drop & paste gambar ke canvas (hanya gambar!)
        const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0;
        vp.addEventListener('dragover', (e) => {
            if (!cur() || !hasFiles(e)) return;
            e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
            vp.classList.add('fc-dropping');
        });
        vp.addEventListener('dragleave', (e) => { if (!vp.contains(e.relatedTarget)) vp.classList.remove('fc-dropping'); });
        vp.addEventListener('drop', (e) => {
            vp.classList.remove('fc-dropping');
            if (!cur() || !hasFiles(e)) return;
            e.preventDefault(); fcFocused = true;
            insertImagesAsNodes(e.dataTransfer.files, e.clientX, e.clientY);
        });

        document.addEventListener('paste', (e) => {
            if (!isLive() || !fcFocused || !cur() || editId != null) return;
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
            if ($('fcConfirmOverlay').classList.contains('open')) return;
            const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
            if (files.length) {
                e.preventDefault();
                const r = vp.getBoundingClientRect();
                insertImagesAsNodes(files, r.left + r.width / 2, r.top + r.height / 2);
            } else if (clip) {
                e.preventDefault(); paste();
            }
        });

        // Quick action garis & catatan garis
        $('fcQuick').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-q]'); if (!b || !quick) return;
            const q = quick; closeQuick();
            if (b.dataset.q === 'label') openLabelEdit(q.eid, q.seg);
            else if (b.dataset.q === 'point') addPoint(q.eid, q.seg, q.wx, q.wy);
            else if (b.dataset.q === 'del') deleteEdge(q.eid);
        });
        const li = $('fcLabelInput');
        li.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); closeLabelEdit(true); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLabelEdit(false); }
        });
        li.addEventListener('blur', () => setTimeout(() => closeLabelEdit(true), 0));
        const ld = $('fcLabelDel');
        ld.addEventListener('pointerdown', () => { if (labelEd) labelEd.deleting = true; });
        ld.addEventListener('click', () => {
            if (!labelEd) return;
            const { eid, seg } = labelEd; labelEd.deleting = true; closeLabelEdit(false); setLabel(eid, seg, '');
        });

        // Selection bar
        $('fcSelCopy').addEventListener('click', copySel);
        $('fcSelExport').addEventListener('click', () => exportPng(true));
        $('fcSelMove').addEventListener('click', enterMoveMode);
        $('fcSelDel').addEventListener('click', deleteSel);
        $('fcSelLock').addEventListener('click', toggleLockSel);
        $('fcSelClose').addEventListener('click', clearSel);
        $('fcMoveDone').addEventListener('click', exitMoveMode);

        // Task import modal
        $('fcTiClose').addEventListener('click', closeTaskImport);
        $('fcTiSearch').addEventListener('input', renderTaskImport);
        $('fcTaskImport').addEventListener('mousedown', (e) => { if (e.target === $('fcTaskImport')) closeTaskImport(); });

        // Preview layar penuh & konfirmasi
        $('fcPvClose').addEventListener('click', closePreview);
        $('fcPreview').addEventListener('mousedown', (e) => { if (e.target === $('fcPreview')) closePreview(); });
        $('fcConfirmOk').addEventListener('click', () => resolveConfirm(true));
        $('fcConfirmCancel').addEventListener('click', () => resolveConfirm(false));

        // Link flowchart ke task (delegasi agar jalan di semua task window kloningan)
        document.addEventListener('mousedown', (e) => {
            const ov = $('fcLinkOverlay');
            if (ov && e.target === ov) closeLinkPopup();
        });
        document.addEventListener('click', (e) => {
            if (e.target.closest('[data-nid="fcLinkClose"]')) closeLinkPopup();
        });

        win.addEventListener('pointerdown', () => { fcFocused = true; raise(win); }, true);
        document.addEventListener('pointerdown', (e) => {
            if (!win.contains(e.target) && !(detWin && detWin.el.contains(e.target))) {
                fcFocused = false;
                if (editId != null) commitEdit(true);
            }
        }, true);
        window.addEventListener('keydown', onKey, true);

        initDrag();
        initResize();
        showEmptyMain();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return {
        detach: detachFlow,
        loadFromDir,
        getFlows: () => flows,
        pendingLegacy,
        flush,
        reset,
        refreshTaskRefs,
        flowsOfTask,
        openTaskModal,
        openWindow,
        closeWindow,
        openLinkPopup,
        closeLinkPopup,
        renderLinkedChips
    };
})();
