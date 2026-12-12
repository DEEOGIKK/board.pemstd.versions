/* ==========================================================================
   FILE CONTAINER — Manajemen folder & lampiran project (Tauri + Rust backend)
   ========================================================================== */
const FCN = (function () {
    'use strict';

    const EXPORTS = 'exports';
    const IMG_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);
    const VID_EXT = new Set(['mp4', 'webm', 'ogg', 'ogv', 'mov', 'm4v', 'mkv']);
    const AUD_EXT = new Set(['mp3', 'wav', 'ogg', 'oga', 'flac', 'aac', 'm4a', 'opus']);
    const TXT_EXT = new Set([
        'txt', 'md', 'markdown', 'json', 'csv', 'tsv', 'log', 'xml', 'yaml', 'yml',
        'ini', 'toml', 'env', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'css', 'scss',
        'html', 'htm', 'svg', 'rs', 'py', 'go', 'java', 'c', 'cpp', 'h', 'hpp', 'sh', 'bat', 'ps1', 'sql'
    ]);
    const MIME_MAP = {
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
        webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
        mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', m4v: 'video/mp4', mkv: 'video/x-matroska',
        mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac',
        aac: 'audio/aac', m4a: 'audio/mp4', opus: 'audio/opus',
        pdf: 'application/pdf', json: 'application/json', csv: 'text/csv',
        html: 'text/html', htm: 'text/html', xml: 'application/xml', txt: 'text/plain', md: 'text/plain'
    };

    const win = document.getElementById('fileWindow');
    const fileBtn = document.getElementById('fileBtn');
    const countBadge = fileBtn ? fileBtn.querySelector('.fcn-btn-count') : null;
    const bar = win ? win.querySelector('.fcn-bar') : null;
    const rw = win ? win.querySelector('.fcn-resize-w') : null;
    const rh = win ? win.querySelector('.fcn-resize-h') : null;
    const rc = win ? win.querySelector('.fcn-resize-c') : null;
    const listBtn = document.getElementById('fcnListBtn');
    const maxBtn = document.getElementById('fcnMaxBtn');
    const minBtn = document.getElementById('fcnMinBtn');
    const closeBtn = document.getElementById('fcnCloseBtn');
    const newBtn = document.getElementById('fcnNewBtn');
    const folderList = document.getElementById('fcnFolderList');
    const mainPane = document.getElementById('fcnMain');
    const pathEl = document.getElementById('fcnPath');
    const detachBtn = document.getElementById('fcnDetachBtn');
    const addBtn = document.getElementById('fcnAddBtn');
    const renameBtn = document.getElementById('fcnRenameBtn');
    const delFolderBtn = document.getElementById('fcnDelFolderBtn');
    const gridEl = document.getElementById('fcnGrid');
    const picker = document.getElementById('fcnPicker');

    const pvEl = document.getElementById('fcnPreview');
    const pvPrev = document.getElementById('fcnPvPrev');
    const pvNext = document.getElementById('fcnPvNext');
    const pvName = document.getElementById('fcnPvName');
    const pvDl = document.getElementById('fcnPvDl');
    const pvDel = document.getElementById('fcnPvDel');
    const pvClose = document.getElementById('fcnPvClose');
    const pvStage = document.getElementById('fcnPvStage');

    const dlgEl = document.getElementById('fcnDialog');
    const dlgTitle = document.getElementById('fcnDlgTitle');
    const dlgText = document.getElementById('fcnDlgText');
    const dlgTarget = document.getElementById('fcnDlgTarget');
    const dlgInput = document.getElementById('fcnDlgInput');
    const dlgCancel = document.getElementById('fcnDlgCancel');
    const dlgOk = document.getElementById('fcnDlgOk');

    let projectDir = null;
    let folders = [];
    let curFolder = null;
    let filesByFolder = new Map(); // folderName -> [{ name, size, modMs }]
    let thumbUrls = new Map();     // cacheKey -> objectURL
    let pvState = null;            // { folder, list, idx, objUrl }
    let ctxEl = null;
    let watchBound = false;
    let scanToken = 0;
    const detached = new Map();    // folderName -> { dw, grid, pathEl, renameBtn, delBtn }

    const getDir = () => projectDir || (typeof activeDir !== 'undefined' ? activeDir : null);
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const narrow = () => window.matchMedia('(max-width:700px)').matches;
    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const extOf = (name) => {
        const i = String(name || '').lastIndexOf('.');
        return i > 0 ? name.slice(i + 1).toLowerCase() : '';
    };
    const mimeOf = (name) => MIME_MAP[extOf(name)] || 'application/octet-stream';
    const fmtSize = (b) => {
        const n = Number(b) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
        if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
        return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    };
    const status = (msg) => { if (typeof updateStatus === 'function') updateStatus(msg); };
    const raiseWin = () => { if (win && window.WinZ) window.WinZ.raise(win); };

    function revokeThumbs() {
        for (const u of thumbUrls.values()) {
            try { URL.revokeObjectURL(u); } catch (_) { }
        }
        thumbUrls.clear();
    }

    function updateBadge() {
        if (!countBadge) return;
        let total = 0;
        for (const list of filesByFolder.values()) total += list.length;
        countBadge.textContent = String(total);
    }

    function closeCtx() {
        if (ctxEl) { ctxEl.remove(); ctxEl = null; }
    }

    function clearPreviewObjUrl() {
        if (pvState && pvState.objUrl) {
            try { URL.revokeObjectURL(pvState.objUrl); } catch (_) { }
            pvState.objUrl = null;
        }
    }

    function closePreview() {
        clearPreviewObjUrl();
        pvState = null;
        if (pvStage) pvStage.innerHTML = '';
        if (pvEl) pvEl.classList.remove('open');
    }

    /* ======================================================================
       DIALOG HELPER (Prompt, Confirm, 2-step Strict Folder Delete)
       ====================================================================== */
    let dlgResolve = null;
    function finishDialog(val) {
        if (!dlgEl) return;
        dlgEl.classList.remove('open');
        dlgInput.oninput = null;
        dlgInput.onkeydown = null;
        dlgOk.disabled = false;
        dlgOk.classList.remove('danger');
        dlgTarget.style.display = 'none';
        dlgTarget.textContent = '';
        const fn = dlgResolve;
        dlgResolve = null;
        if (fn) fn(val);
    }

    function openDialog(opts) {
        if (dlgResolve) finishDialog(null);
        return new Promise((resolve) => {
            dlgResolve = resolve;
            dlgTitle.textContent = opts.title || '';
            dlgText.textContent = opts.text || '';
            dlgOk.textContent = opts.okText || 'OK';
            dlgOk.classList.toggle('danger', !!opts.danger);
            dlgCancel.textContent = opts.cancelText || 'Batal';

            if (opts.target) {
                dlgTarget.textContent = opts.target;
                dlgTarget.style.display = '';
            } else {
                dlgTarget.textContent = '';
                dlgTarget.style.display = 'none';
            }

            if (opts.mode === 'confirm') {
                dlgInput.style.display = 'none';
                dlgOk.disabled = false;
            } else {
                dlgInput.style.display = '';
                dlgInput.value = opts.value || '';
                dlgInput.placeholder = opts.placeholder || '';
                const validate = () => {
                    if (opts.matchTarget) {
                        dlgOk.disabled = dlgInput.value !== opts.matchTarget;
                    } else {
                        dlgOk.disabled = !dlgInput.value.trim();
                    }
                };
                validate();
                dlgInput.oninput = validate;
            }

            dlgInput.onkeydown = (e) => {
                if (e.key === 'Enter' && !dlgOk.disabled) {
                    e.preventDefault();
                    finishDialog(opts.mode === 'confirm' ? true : dlgInput.value);
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    finishDialog(null);
                }
            };

            dlgEl.classList.add('open');
            setTimeout(() => {
                if (opts.mode === 'confirm') dlgOk.focus();
                else { dlgInput.focus(); if (opts.select) dlgInput.select(); }
            }, 20);
        });
    }

    if (dlgCancel) dlgCancel.addEventListener('click', () => finishDialog(null));
    if (dlgOk) dlgOk.addEventListener('click', () => {
        if (!dlgResolve || dlgOk.disabled) return;
        const isConfirm = dlgInput.style.display === 'none';
        finishDialog(isConfirm ? true : dlgInput.value);
    });
    if (dlgEl) dlgEl.addEventListener('click', (e) => { if (e.target === dlgEl) finishDialog(null); });

    /* ======================================================================
       SCAN & RENDER
       ====================================================================== */
    async function scanFolderFiles(folderName) {
        const dir = getDir();
        if (!dir || !folderName) return [];
        const list = await invoke('fcn_scan_files', { projectDir: dir, folderName });
        filesByFolder.set(folderName, Array.isArray(list) ? list : []);
        return filesByFolder.get(folderName);
    }

    async function scanAll(preferredFolder) {
        const dir = getDir();
        const token = ++scanToken;
        if (!dir) return;
        try {
            const list = await invoke('fcn_scan_folders', { projectDir: dir });
            if (token !== scanToken) return;
            folders = Array.isArray(list) ? list : [];

            const nextMap = new Map();
            await Promise.all(folders.map(async (f) => {
                try {
                    const files = await invoke('fcn_scan_files', { projectDir: dir, folderName: f });
                    nextMap.set(f, Array.isArray(files) ? files : []);
                } catch (_) {
                    nextMap.set(f, []);
                }
            }));
            if (token !== scanToken) return;
            filesByFolder = nextMap;
            updateBadge();

            if (preferredFolder && folders.includes(preferredFolder)) {
                curFolder = preferredFolder;
            } else if (!curFolder || !folders.includes(curFolder)) {
                curFolder = folders[0] || null;
            }

            // Tutup detached window untuk folder yang sudah terhapus di disk
            for (const [f, info] of Array.from(detached.entries())) {
                if (!folders.includes(f)) {
                    detached.delete(f);
                    try { info.dw.destroy(); } catch (_) { }
                }
            }

            renderFolders();
            renderMain();
            for (const [f, info] of detached.entries()) {
                renderGrid(filesByFolder.get(f) || [], info.grid, f);
            }
        } catch (err) {
            console.error('FCN scanAll error:', err);
        }
    }

    function renderFolders() {
        if (!folderList) return;
        folderList.innerHTML = '';
        if (!folders.length) {
            const emp = document.createElement('div');
            emp.className = 'fcn-list-empty';
            emp.textContent = 'Belum ada folder';
            folderList.appendChild(emp);
            return;
        }
        folders.forEach((f) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'fcn-folder-item' +
                (f === curFolder ? ' active' : '') +
                (detached.has(f) ? ' detached' : '');
            item.title = f;
            item.dataset.folder = f;

            const files = filesByFolder.get(f) || [];
            item.innerHTML =
                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>' +
                '<span class="nm"></span>' +
                (files.length ? '<span style="font-size:10.5px;opacity:.65">' + files.length + '</span>' : '');
            item.querySelector('.nm').textContent = f;

            item.addEventListener('click', () => {
                curFolder = f;
                renderFolders();
                renderMain();
            });
            item.addEventListener('dblclick', () => detachFolder(f));
            bindFolderCtx(item, () => f);
            bindDropTarget(item, () => f, () => item.classList.add('drop'), () => item.classList.remove('drop'));
            folderList.appendChild(item);
        });
    }

    function renderMain() {
        if (!mainPane) return;
        if (!curFolder || !folders.includes(curFolder)) {
            mainPane.classList.add('no-folder');
            if (gridEl) gridEl.innerHTML = '';
            return;
        }
        mainPane.classList.remove('no-folder');
        const isExports = curFolder === EXPORTS;
        if (pathEl) pathEl.innerHTML = '📁 <b>' + esc(curFolder) + '</b>';
        if (renameBtn) renameBtn.disabled = isExports;
        if (delFolderBtn) delFolderBtn.disabled = isExports;
        renderGrid(filesByFolder.get(curFolder) || [], gridEl, curFolder);
    }

    async function loadThumb(imgEl, thumbBox, folderName, file) {
        const dir = getDir();
        if (!dir) return;
        const key = folderName + '\0' + file.name + '\0' + file.modMs + ':' + file.size;
        const cached = thumbUrls.get(key);
        if (cached) {
            imgEl.src = cached;
            return;
        }
        try {
            const buf = await invoke('fcn_read_file', { projectDir: dir, folderName, fileName: file.name });
            if (!imgEl.isConnected) return;
            const blob = new Blob([buf], { type: mimeOf(file.name) });
            const url = URL.createObjectURL(blob);
            thumbUrls.set(key, url);
            imgEl.src = url;
        } catch (_) {
            if (thumbBox && thumbBox.isConnected) {
                const ext = extOf(file.name).toUpperCase() || 'FILE';
                thumbBox.innerHTML = '<span class="ext">' + esc(ext) + '</span>';
            }
        }
    }

    function renderGrid(files, targetGrid, folderName) {
        if (!targetGrid) return;
        targetGrid.innerHTML = '';
        targetGrid.dataset.folder = folderName;
        if (!files || !files.length) {
            const emp = document.createElement('div');
            emp.className = 'fcn-grid-empty';
            emp.innerHTML = 'Folder <b>' + esc(folderName) + '</b> masih kosong.<br>Seret file ke sini atau klik <b>+ Tambah File</b>.';
            targetGrid.appendChild(emp);
            return;
        }

        files.forEach((file) => {
            const card = document.createElement('div');
            card.className = 'fcn-card';
            card.title = file.name + ' (' + fmtSize(file.size) + ')';

            const thumb = document.createElement('div');
            thumb.className = 'fcn-thumb';
            const ext = extOf(file.name);
            if (IMG_EXT.has(ext) && file.size > 0 && file.size <= 12 * 1024 * 1024) {
                const img = document.createElement('img');
                img.alt = file.name;
                img.loading = 'lazy';
                thumb.appendChild(img);
                loadThumb(img, thumb, folderName, file);
            } else {
                const badge = document.createElement('span');
                badge.className = 'ext';
                badge.textContent = (ext || 'FILE').toUpperCase().slice(0, 6);
                thumb.appendChild(badge);
            }

            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'fcn-x';
            del.title = 'Hapus file';
            del.textContent = '✕';
            del.addEventListener('click', (e) => {
                e.stopPropagation();
                askDeleteFile(folderName, file.name);
            });

            const meta = document.createElement('div');
            meta.className = 'fcn-meta';
            const nm = document.createElement('div');
            nm.className = 'fcn-name';
            nm.textContent = file.name;
            const sub = document.createElement('div');
            sub.className = 'fcn-sub';
            sub.textContent = fmtSize(file.size);
            meta.append(nm, sub);

            card.append(thumb, del, meta);

            let clickTimer = null;
            card.addEventListener('click', (e) => {
                if (e.target.closest('.fcn-x') || nm.querySelector('input')) return;
                clearTimeout(clickTimer);
                clickTimer = setTimeout(() => {
                    clickTimer = null;
                    openPreview(folderName, file.name);
                }, 200);
            });
            card.addEventListener('dblclick', (e) => {
                if (e.target.closest('.fcn-x') || nm.querySelector('input')) return;
                clearTimeout(clickTimer);
                clickTimer = null;
                openExternal(folderName, file.name);
            });
            card.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                showCtx(e.clientX, e.clientY, folderName, file.name, nm);
            });

            bindCardDrag(card, folderName, file, nm);
            targetGrid.appendChild(card);
        });
    }

    /* ======================================================================
       DRAG & DROP FILE: pindah antar folder + seret keluar aplikasi (lampiran)
       - Seret kartu ke folder di daftar kiri (atau grid window folder lain) = pindah.
       - Seret melewati tepi window aplikasi = drag native OS (butuh tauri-plugin-drag), bisa dilepas
         ke aplikasi lain (chat, email, explorer, dll) sebagai file lampiran.
       ====================================================================== */
    let dragClickGuard = 0;
    const joinPath = (dir, ...parts) => { const sep = dir.indexOf('\\') >= 0 ? '\\' : '/'; return [dir.replace(/[\\/]+$/, ''), ...parts].join(sep); };

    async function moveFile(fromFolder, toFolder, fileName) {
        const dir = getDir();
        if (!dir || !fromFolder || !toFolder || fromFolder === toFolder) return;
        try {
            const src = joinPath(dir, 'file container', fromFolder, fileName);
            const added = await invoke('fcn_copy_files', { projectDir: dir, folderName: toFolder, srcPaths: [src] });
            if (!added || !added.length) throw new Error('penyalinan gagal');
            await invoke('fcn_delete_file', { projectDir: dir, folderName: fromFolder, fileName });
            if (typeof pvState !== 'undefined' && pvState && pvState.folder === fromFolder) closePreview();
            await refreshFolder(fromFolder);
            await refreshFolder(toFolder);
            status('File dipindah ke ' + toFolder + ': ' + added[0]);
        } catch (err) {
            status('Gagal memindah file: ' + err);
        }
    }

    /* Drag keluar app = drag native Windows (OLE) lewat command Rust fcn_native_drag.
       File dilepas ke WhatsApp / Explorer / browser / email sebagai file asli. */
    let osDragging = false;
    async function dragOut(folderName, fileName) {
        const dir = getDir();
        if (!dir) return;
        osDragging = true;
        try {
            await invoke('fcn_native_drag', { projectDir: dir, folderName, fileName });
        } catch (err) {
            console.warn('drag keluar gagal:', err);
            status('Drag keluar gagal: ' + err);
        } finally {
            setTimeout(() => { osDragging = false; }, 500);
        }
    }

    const outsideFcn = (x, y) => {
        if (x <= 1 || y <= 1 || x >= innerWidth - 2 || y >= innerHeight - 2) return true;
        const el = document.elementFromPoint(x, y);
        return !el || !el.closest('#fileWindow, .dw, #fcnPreview, .fcn-ctx, #fcnDialog');
    };

    function bindCardDrag(card, folderName, file, nameEl) {
        card.draggable = false;
        card.addEventListener('dragstart', (e) => e.preventDefault());
        card.addEventListener('click', (e) => { if (Date.now() < dragClickGuard) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
        card.addEventListener('pointerdown', () => selectCard(card, folderName, file.name), true);
        card.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('.fcn-x') || nameEl.querySelector('input')) return;
            const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
            let started = false, ghost = null, hot = null;
            const clearHot = () => { if (hot) { hot.classList.remove('drop', 'dropping'); hot = null; } };
            const targetAt = (x, y) => {
                const el = document.elementFromPoint(x, y);
                if (!el) return null;
                const fi = el.closest('.fcn-folder-item[data-folder]');
                if (fi) return { el: fi, folder: fi.dataset.folder, cls: 'drop' };
                const gr = el.closest('.fcn-grid[data-folder]');
                if (gr) return { el: gr, folder: gr.dataset.folder, cls: 'dropping' };
                return null;
            };
            const cleanup = () => {
                card.removeEventListener('pointermove', move);
                card.removeEventListener('pointerup', up);
                card.removeEventListener('pointercancel', up);
                try { card.releasePointerCapture(pid); } catch (_) { /* abaikan */ }
                if (ghost) ghost.remove();
                card.classList.remove('dragging');
                clearHot();
                if (started) dragClickGuard = Date.now() + 300;
            };
            function move(ev) {
                if (ev.pointerId !== pid) return;
                if (!started) {
                    if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
                    started = true;
                    ghost = document.createElement('div'); ghost.className = 'fcn-ghost'; ghost.textContent = file.name;
                    document.body.appendChild(ghost);
                    card.classList.add('dragging');
                    try { card.setPointerCapture(pid); } catch (_) { /* abaikan */ }
                }
                ghost.style.left = (ev.clientX + 12) + 'px'; ghost.style.top = (ev.clientY + 12) + 'px';
                if (outsideFcn(ev.clientX, ev.clientY)) {
                    cleanup();
                    dragOut(folderName, file.name);
                    return;
                }
                const t = targetAt(ev.clientX, ev.clientY);
                if (!t || t.folder === folderName) { clearHot(); return; }
                if (hot !== t.el) { clearHot(); hot = t.el; hot.classList.add(t.cls); }
            }
            function up(ev) {
                if (ev.pointerId !== pid) return;
                const t = started ? targetAt(ev.clientX, ev.clientY) : null;
                cleanup();
                if (t && t.folder !== folderName) moveFile(folderName, t.folder, file.name);
            }
            card.addEventListener('pointermove', move);
            card.addEventListener('pointerup', up);
            card.addEventListener('pointercancel', up);
        });
    }

    /* ======================================================================
       COPY / PASTE FILE (clipboard native) + COPY PATH + DROP DARI OS
       ====================================================================== */
    let selFile = null; // { folder, name }
    function selectCard(card, folderName, fileName) {
        document.querySelectorAll('.fcn-card.sel').forEach((c) => c.classList.remove('sel'));
        card.classList.add('sel');
        selFile = { folder: folderName, name: fileName };
    }
    const curTarget = () => {
        if (pvState && pvState.list && pvState.list[pvState.idx]) return { folder: pvState.folder, name: pvState.list[pvState.idx].name };
        if (selFile && (filesByFolder.get(selFile.folder) || []).some((f) => f.name === selFile.name)) return selFile;
        return null;
    };

    async function copyText(text) {
        try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* fallback */ }
        try {
            const ta = document.createElement('textarea');
            ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
            document.body.appendChild(ta); ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (_) { return false; }
    }

    async function copyFileToClipboard(folderName, fileName) {
        const dir = getDir();
        if (!dir) return;
        try {
            await invoke('fcn_clipboard_copy_file', { projectDir: dir, folderName, fileName });
            status('File dicopy: ' + fileName + ' (siap di-paste sebagai lampiran / ke folder lain)');
        } catch (err) {
            status('Gagal copy file: ' + err);
        }
    }

    async function copyFilePath(folderName, fileName) {
        const dir = getDir();
        if (!dir) return;
        let p;
        try { p = await invoke('fcn_file_full_path', { projectDir: dir, folderName, fileName }); }
        catch (_) { p = joinPath(dir, 'file container', folderName, fileName); }
        const ok = await copyText(p);
        status(ok ? 'Path dicopy: ' + p : 'Gagal copy path.');
    }

    async function copyPathsInto(folderName, srcPaths) {
        const dir = getDir();
        if (!dir || !folderName || !srcPaths || !srcPaths.length) return 0;
        try {
            const added = await invoke('fcn_copy_files', { projectDir: dir, folderName, srcPaths });
            if (added && added.length) {
                await refreshFolder(folderName);
                status(added.length === 1 ? 'File ditambahkan: ' + added[0] : added.length + ' file ditambahkan ke ' + folderName);
            }
            return added ? added.length : 0;
        } catch (err) {
            status('Gagal menambah file: ' + err);
            return 0;
        }
    }

    /* Paste file dari clipboard sistem (hasil Copy di app ini, Explorer, dll) ke folder. */
    async function pasteFilesInto(folderName) {
        if (!folderName) return 0;
        let paths = [];
        try { paths = await invoke('fcn_clipboard_files'); } catch (_) { paths = []; }
        if (!paths || !paths.length) return 0;
        return copyPathsInto(folderName, paths);
    }

    function showFolderCtx(x, y, folderName) {
        if (!folderName) return;
        closeCtx();
        const menu = document.createElement('div');
        menu.className = 'fcn-ctx';
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = '📥 Paste File ke "' + folderName + '"';
        b.addEventListener('click', async () => {
            closeCtx();
            const n = await pasteFilesInto(folderName);
            if (!n) status('Tidak ada file di clipboard.');
        });
        menu.appendChild(b);
        document.body.appendChild(menu);
        const r = menu.getBoundingClientRect();
        menu.style.left = Math.min(x, window.innerWidth - r.width - 8) + 'px';
        menu.style.top = Math.min(y, window.innerHeight - r.height - 8) + 'px';
        ctxEl = menu;
    }

    document.addEventListener('keydown', (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key !== 'c' && e.key !== 'C')) return;
        if (!(win && win.classList.contains('open')) && !detached.size) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        const sel = window.getSelection && window.getSelection();
        if (sel && String(sel).length) return;
        const cur = curTarget();
        if (!cur) return;
        e.preventDefault();
        copyFileToClipboard(cur.folder, cur.name);
    });

    function bindFolderCtx(el, getFolder) {
        if (!el) return;
        el.addEventListener('contextmenu', (e) => {
            if (e.target.closest('.fcn-card')) return;
            e.preventDefault();
            e.stopPropagation();
            showFolderCtx(e.clientX, e.clientY, getFolder());
        });
    }

    /* Drop file dari luar app (Explorer, dll). Event dikirim backend Rust: fcn:os-drag / fcn:os-drop / fcn:os-drag-leave */
    let osHot = null;
    const clearOsHot = () => { if (osHot) { osHot.classList.remove('drop', 'dropping'); osHot = null; } };
    function osTargetAt(px, py) {
        const dpr = window.devicePixelRatio || 1;
        const x = px / dpr, y = py / dpr;
        const el = document.elementFromPoint(x, y);
        if (!el) return null;
        const fi = el.closest('.fcn-folder-item[data-folder]');
        if (fi) return { el: fi, folder: fi.dataset.folder, cls: 'drop' };
        const gr = el.closest('.fcn-grid[data-folder]');
        if (gr) return { el: gr, folder: gr.dataset.folder, cls: 'dropping' };
        if (win && win.classList.contains('open') && el.closest('#fileWindow') && curFolder) return { el: gridEl, folder: curFolder, cls: 'dropping' };
        return null;
    }
    let osBound = false;
    function bindOsDrop() {
        if (osBound) return;
        osBound = true;
        listenEv('fcn:os-drag', (ev) => {
            if (osDragging || !ev.payload) return;
            const t = osTargetAt(ev.payload.x, ev.payload.y);
            if (!t) { clearOsHot(); return; }
            if (osHot !== t.el) { clearOsHot(); osHot = t.el; if (osHot) osHot.classList.add(t.cls); }
        }).catch(() => { });
        listenEv('fcn:os-drag-leave', () => clearOsHot()).catch(() => { });
        listenEv('fcn:os-drop', async (ev) => {
            clearOsHot();
            const p = ev.payload;
            if (osDragging || !p || !p.paths || !p.paths.length) return;
            const t = osTargetAt(p.x, p.y);
            if (!t) return;
            await copyPathsInto(t.folder, p.paths);
        }).catch(() => { });
    }

    /* ======================================================================
       CONTEXT MENU & INLINE FILE RENAME
       ====================================================================== */
    function showCtx(x, y, folderName, fileName, nameEl) {
        closeCtx();
        const menu = document.createElement('div');
        menu.className = 'fcn-ctx';

        const addItem = (label, fn, danger) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            if (danger) b.style.color = 'var(--danger)';
            b.addEventListener('click', () => { closeCtx(); fn(); });
            menu.appendChild(b);
        };

        addItem('👁 Preview', () => openPreview(folderName, fileName));
        addItem('↗ Buka di Aplikasi', () => openExternal(folderName, fileName));
        addItem('📂 Tampilkan di Explorer', () => revealFile(folderName, fileName));
        addItem('📋 Copy File', () => copyFileToClipboard(folderName, fileName));
        addItem('🔗 Copy Path', () => copyFilePath(folderName, fileName));
        addItem('✎ Ganti Nama', () => startInlineRename(folderName, fileName, nameEl));
        addItem('🗑 Hapus File', () => askDeleteFile(folderName, fileName), true);

        document.body.appendChild(menu);
        const r = menu.getBoundingClientRect();
        menu.style.left = Math.min(x, window.innerWidth - r.width - 8) + 'px';
        menu.style.top = Math.min(y, window.innerHeight - r.height - 8) + 'px';
        ctxEl = menu;
    }

    document.addEventListener('pointerdown', (e) => {
        if (ctxEl && !ctxEl.contains(e.target)) closeCtx();
    });
    window.addEventListener('blur', closeCtx);

    function startInlineRename(folderName, oldName, nameEl) {
        const dir = getDir();
        if (!dir || !nameEl) return;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = oldName;
        inp.maxLength = 120;
        inp.style.cssText = 'width:100%;box-sizing:border-box;font-size:12px;font-weight:600;padding:2px 4px;border-radius:6px;border:1px solid var(--accent);background:var(--bg-soft,rgba(0,0,0,.35));color:var(--text-main);outline:none;';
        nameEl.textContent = '';
        nameEl.appendChild(inp);
        inp.focus();
        const dot = oldName.lastIndexOf('.');
        inp.setSelectionRange(0, dot > 0 ? dot : oldName.length);

        let done = false;
        const finish = async (commit) => {
            if (done) return;
            done = true;
            const next = inp.value.trim();
            if (!commit || !next || next === oldName) {
                nameEl.textContent = oldName;
                return;
            }
            try {
                const newName = await invoke('fcn_rename_file', {
                    projectDir: dir, folderName, oldName, newName: next
                });
                await refreshFolder(folderName);
                status('File diganti nama: ' + newName);
            } catch (err) {
                nameEl.textContent = oldName;
                status('Gagal ganti nama: ' + err);
            }
        };

        inp.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        });
        inp.addEventListener('blur', () => finish(true));
    }

    /* ======================================================================
       FOLDER & FILE ACTIONS (Rust Commands)
       ====================================================================== */
    async function refreshFolder(folderName) {
        await scanFolderFiles(folderName);
        updateBadge();
        renderFolders();
        if (curFolder === folderName) renderMain();
        const info = detached.get(folderName);
        if (info) renderGrid(filesByFolder.get(folderName) || [], info.grid, folderName);
    }

    async function createFolder() {
        const dir = getDir();
        if (!dir) return status('Buka atau buat project terlebih dahulu.');
        const val = await openDialog({
            title: 'Folder Baru',
            text: 'Masukkan nama folder di dalam File Container:',
            placeholder: 'Nama folder...',
            okText: 'Buat Folder'
        });
        if (!val || !val.trim()) return;
        try {
            const created = await invoke('fcn_create_folder', { projectDir: dir, name: val.trim() });
            await scanAll(created);
            status('Folder dibuat: ' + created);
        } catch (err) {
            status('Gagal buat folder: ' + err);
        }
    }

    async function renameFolder(folderName) {
        const dir = getDir();
        if (!dir || !folderName || folderName === EXPORTS) return;
        const val = await openDialog({
            title: 'Ganti Nama Folder',
            text: 'Masukkan nama baru untuk folder "' + folderName + '":',
            value: folderName,
            select: true,
            okText: 'Simpan'
        });
        if (!val || !val.trim() || val.trim() === folderName) return;
        try {
            const nextName = await invoke('fcn_rename_folder', {
                projectDir: dir, oldName: folderName, newName: val.trim()
            });
            const info = detached.get(folderName);
            if (info) {
                detached.delete(folderName);
                detached.set(nextName, info);
                info.dw.setTitle('📁 ' + nextName);
                if (info.pathEl) info.pathEl.innerHTML = '📁 <b>' + esc(nextName) + '</b>';
                info.folder = nextName;
            }
            if (curFolder === folderName) curFolder = nextName;
            await scanAll(curFolder);
            status('Folder diganti nama: ' + nextName);
        } catch (err) {
            status('Gagal ganti nama folder: ' + err);
        }
    }

    async function askDeleteFolder(folderName) {
        const dir = getDir();
        if (!dir || !folderName || folderName === EXPORTS) return;
        const count = (filesByFolder.get(folderName) || []).length;
        const val = await openDialog({
            title: 'Hapus Folder Secara Permanen?',
            text: 'Folder "' + folderName + '" berisi ' + count + ' file. Ketik persis nama folder di bawah untuk mengonfirmasi penghapusan permanen:',
            target: folderName,
            matchTarget: folderName,
            placeholder: 'Ketik nama folder di sini...',
            okText: 'Hapus Permanen',
            danger: true
        });
        if (val !== folderName) return;
        try {
            await invoke('fcn_delete_folder', { projectDir: dir, name: folderName });
            const info = detached.get(folderName);
            if (info) {
                detached.delete(folderName);
                try { info.dw.destroy(); } catch (_) { }
            }
            if (pvState && pvState.folder === folderName) closePreview();
            if (curFolder === folderName) curFolder = null;
            await scanAll();
            status('Folder dihapus: ' + folderName);
        } catch (err) {
            status('Gagal hapus folder: ' + err);
        }
    }

    async function askDeleteFile(folderName, fileName) {
        const dir = getDir();
        if (!dir || !folderName || !fileName) return;
        const ok = await openDialog({
            mode: 'confirm',
            title: 'Hapus File?',
            text: 'Hapus "' + fileName + '" dari folder "' + folderName + '" secara permanen?',
            okText: 'Hapus',
            danger: true
        });
        if (!ok) return;
        try {
            await invoke('fcn_delete_file', { projectDir: dir, folderName, fileName });
            if (pvState && pvState.folder === folderName && pvState.list[pvState.idx]?.name === fileName) {
                const remain = (filesByFolder.get(folderName) || []).filter(f => f.name !== fileName);
                if (!remain.length) closePreview();
                else {
                    pvState.list = remain;
                    pvState.idx = Math.min(pvState.idx, remain.length - 1);
                    await refreshFolder(folderName);
                    await showPreviewCurrent();
                    status('File dihapus: ' + fileName);
                    return;
                }
            }
            await refreshFolder(folderName);
            status('File dihapus: ' + fileName);
        } catch (err) {
            status('Gagal hapus file: ' + err);
        }
    }

    async function openExternal(folderName, fileName) {
        const dir = getDir();
        if (!dir) return;
        try {
            const res = await invoke('fcn_open_file', { projectDir: dir, folderName, fileName });
            if (res === 'ok') status('Dibuka di aplikasi default: ' + fileName);
            else if (res === 'revealed') status('Ditampilkan di Explorer: ' + fileName);
            else if (res === 'blocked') status('Ekstensi berisiko ditolak: ' + fileName);
            else if (res === 'notfound') status('File tidak ditemukan: ' + fileName);
            else status('Gagal membuka file: ' + res);
        } catch (err) {
            status('Gagal membuka file: ' + err);
        }
    }

    async function revealFile(folderName, fileName) {
        const dir = getDir();
        if (!dir) return;
        try {
            await invoke('fcn_reveal_file', { projectDir: dir, folderName, fileName });
        } catch (err) {
            status('Gagal membuka Explorer: ' + err);
        }
    }

    async function addBlobs(blobList, folderName) {
        const dir = getDir();
        if (!dir || !folderName || !blobList || !blobList.length) return [];
        const added = [];
        for (const item of Array.from(blobList)) {
            try {
                const buf = await item.arrayBuffer();
                const base64 = bytesToBase64(new Uint8Array(buf));
                const name = item.name || ('file-' + Date.now() + '.bin');
                const saved = await invoke('fcn_write_file_base64', {
                    projectDir: dir, folderName, fileName: name, dataBase64: base64
                });
                added.push(saved);
            } catch (err) {
                console.error('addBlobs error:', err);
                status('Gagal menambah file: ' + err);
            }
        }
        if (added.length) {
            await refreshFolder(folderName);
            status(added.length === 1 ? 'File ditambahkan: ' + added[0] : added.length + ' file ditambahkan ke ' + folderName);
        }
        return added;
    }

    async function pickAndAddFiles(folderName) {
        const dir = getDir();
        if (!dir || !folderName) return;
        const t = typeof TAURI === 'function' ? TAURI() : null;
        if (t && t.dialog && t.dialog.open) {
            try {
                const selected = await t.dialog.open({
                    multiple: true,
                    directory: false,
                    title: 'Tambah file ke ' + folderName
                });
                if (!selected) return;
                const srcPaths = Array.isArray(selected) ? selected : [selected];
                if (!srcPaths.length) return;
                const added = await invoke('fcn_copy_files', {
                    projectDir: dir, folderName, srcPaths
                });
                if (added && added.length) {
                    await refreshFolder(folderName);
                    status(added.length === 1 ? 'File ditambahkan: ' + added[0] : added.length + ' file ditambahkan ke ' + folderName);
                }
                return;
            } catch (err) {
                console.error('pickAndAddFiles dialog error:', err);
                status('Gagal menambah file: ' + err);
                return;
            }
        }
        if (picker) {
            picker.dataset.targetFolder = folderName;
            picker.click();
        }
    }

    function bindDropTarget(el, getFolder, onEnter, onLeave) {
        if (!el) return;
        let depth = 0;
        el.addEventListener('dragenter', (e) => {
            if (!e.dataTransfer || !e.dataTransfer.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
            e.preventDefault();
            depth++;
            if (onEnter) onEnter();
        });
        el.addEventListener('dragover', (e) => {
            if (!e.dataTransfer || !e.dataTransfer.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });
        el.addEventListener('dragleave', () => {
            depth = Math.max(0, depth - 1);
            if (depth === 0 && onLeave) onLeave();
        });
        el.addEventListener('drop', async (e) => {
            depth = 0;
            if (onLeave) onLeave();
            const files = e.dataTransfer && e.dataTransfer.files;
            const folder = typeof getFolder === 'function' ? getFolder() : getFolder;
            if (!files || !files.length || !folder) return;
            e.preventDefault();
            e.stopPropagation();
            await addBlobs(files, folder);
        });
    }

    /* ======================================================================
       PREVIEW OVERLAY
       ====================================================================== */
    async function openPreview(folderName, fileName) {
        const list = filesByFolder.get(folderName) || [];
        const idx = list.findIndex(f => f.name === fileName);
        if (idx < 0) return;
        pvState = { folder: folderName, list, idx, objUrl: null };
        pvEl.classList.add('open');
        await showPreviewCurrent();
    }

    async function showPreviewCurrent() {
        if (!pvState || !pvStage) return;
        clearPreviewObjUrl();
        const file = pvState.list[pvState.idx];
        if (!file) return closePreview();

        pvName.textContent = file.name + ' (' + fmtSize(file.size) + ')';
        pvPrev.disabled = pvState.idx <= 0;
        pvNext.disabled = pvState.idx >= pvState.list.length - 1;
        pvStage.innerHTML = '<div class="fcn-pv-info">Memuat preview...</div>';

        const dir = getDir();
        const folderName = pvState.folder;
        const ext = extOf(file.name);
        const snapState = pvState;

        try {
            const buf = await invoke('fcn_read_file', { projectDir: dir, folderName, fileName: file.name });
            if (pvState !== snapState || !pvEl.classList.contains('open')) return;

            const blob = new Blob([buf], { type: mimeOf(file.name) });
            pvStage.innerHTML = '';

            if (IMG_EXT.has(ext)) {
                const url = URL.createObjectURL(blob);
                pvState.objUrl = url;
                const img = document.createElement('img');
                img.src = url;
                img.alt = file.name;
                pvStage.appendChild(img);
            } else if (VID_EXT.has(ext)) {
                const url = URL.createObjectURL(blob);
                pvState.objUrl = url;
                const v = document.createElement('video');
                v.src = url;
                v.controls = true;
                v.autoplay = false;
                pvStage.appendChild(v);
            } else if (AUD_EXT.has(ext)) {
                const url = URL.createObjectURL(blob);
                pvState.objUrl = url;
                const a = document.createElement('audio');
                a.src = url;
                a.controls = true;
                pvStage.appendChild(a);
            } else if (ext === 'pdf') {
                const url = URL.createObjectURL(blob);
                pvState.objUrl = url;
                const fr = document.createElement('iframe');
                fr.src = url;
                pvStage.appendChild(fr);
            } else if (TXT_EXT.has(ext) && file.size <= 2 * 1024 * 1024) {
                const pre = document.createElement('pre');
                pre.textContent = new TextDecoder().decode(new Uint8Array(buf));
                pvStage.appendChild(pre);
            } else {
                const box = document.createElement('div');
                box.className = 'fcn-pv-info';
                box.innerHTML = 'Preview tidak tersedia untuk file <b>.' + esc(ext || 'bin') + '</b> (' + esc(fmtSize(file.size)) + ').<br><br>';
                const openBtn = document.createElement('button');
                openBtn.type = 'button';
                openBtn.className = 'fcn-btn wide';
                openBtn.textContent = '↗ Buka di Aplikasi Default';
                openBtn.addEventListener('click', () => openExternal(folderName, file.name));
                box.appendChild(openBtn);
                pvStage.appendChild(box);
            }
        } catch (err) {
            if (pvState === snapState) {
                pvStage.innerHTML = '<div class="fcn-pv-info">Gagal membaca file: ' + esc(String(err)) + '</div>';
            }
        }
    }

    async function downloadPreview() {
        if (!pvState) return;
        const file = pvState.list[pvState.idx];
        const dir = getDir();
        if (!file || !dir) return;
        try {
            const buf = await invoke('fcn_read_file', {
                projectDir: dir, folderName: pvState.folder, fileName: file.name
            });
            const url = URL.createObjectURL(new Blob([buf], { type: mimeOf(file.name) }));
            const a = document.createElement('a');
            a.href = url;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            status('Gagal mengunduh: ' + err);
        }
    }

    if (pvClose) pvClose.addEventListener('click', closePreview);
    if (pvPrev) pvPrev.addEventListener('click', () => {
        if (pvState && pvState.idx > 0) { pvState.idx--; showPreviewCurrent(); }
    });
    if (pvNext) pvNext.addEventListener('click', () => {
        if (pvState && pvState.idx < pvState.list.length - 1) { pvState.idx++; showPreviewCurrent(); }
    });
    if (pvDl) pvDl.addEventListener('click', downloadPreview);
    if (pvDel) pvDel.addEventListener('click', () => {
        if (pvState && pvState.list[pvState.idx]) {
            askDeleteFile(pvState.folder, pvState.list[pvState.idx].name);
        }
    });

    /* ======================================================================
       DETACHED FOLDER WINDOW (DW)
       ====================================================================== */
    function detachFolder(folderName) {
        const target = folderName || curFolder;
        if (!target || !folders.includes(target)) return;
        const existing = detached.get(target);
        if (existing) {
            existing.dw.raise();
            return;
        }
        if (typeof DW === 'undefined') return;

        const isExp = target === EXPORTS;
        const info = { folder: target, dw: null, grid: null, pathEl: null };

        info.dw = DW.create({
            cls: 'dw-fcn',
            title: target,
            ico: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
            width: 640,
            height: 470,
            onClose: () => {
                detached.delete(info.folder);
                renderFolders();
            }
        });

        info.dw.body.style.cssText = 'display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;';
        info.dw.body.innerHTML =
            '<div class="fcn-main-head">' +
            '<div class="fcn-path"></div>' +
            '<div class="fcn-grp">' +
            '<button class="fcn-btn wide dw-fcn-add" type="button">+ Tambah File</button>' +
            '<button class="fcn-btn dw-fcn-ren" type="button" title="Ubah nama folder">✎</button>' +
            '<button class="fcn-btn danger dw-fcn-del" type="button" title="Hapus folder ini">🗑</button>' +
            '</div></div>' +
            '<div class="fcn-grid" style="flex:1;min-height:0;overflow:auto;"></div>';

        info.pathEl = info.dw.body.querySelector('.fcn-path');
        info.pathEl.innerHTML = '📁 <b>' + esc(target) + '</b>';
        info.grid = info.dw.body.querySelector('.fcn-grid');

        const addB = info.dw.body.querySelector('.dw-fcn-add');
        const renB = info.dw.body.querySelector('.dw-fcn-ren');
        const delB = info.dw.body.querySelector('.dw-fcn-del');
        renB.disabled = isExp;
        delB.disabled = isExp;

        addB.addEventListener('click', () => pickAndAddFiles(info.folder));
        renB.addEventListener('click', () => renameFolder(info.folder));
        delB.addEventListener('click', () => askDeleteFolder(info.folder));
        bindFolderCtx(info.grid, () => info.folder);
        bindDropTarget(info.grid, () => info.folder,
            () => info.grid.classList.add('dropping'),
            () => info.grid.classList.remove('dropping'));

        detached.set(target, info);
        renderFolders();
        renderGrid(filesByFolder.get(target) || [], info.grid, target);
    }

    /* ======================================================================
       WINDOW CONTROLS, DRAG, RESIZE, PASTE & WATCHER
       ====================================================================== */
    if (win) {
        win.addEventListener('pointerdown', () => raiseWin(), true);
    }

    if (bar && win) {
        let st = null;
        bar.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button') || win.classList.contains('maxed') || narrow()) return;
            const r = win.getBoundingClientRect();
            st = { mx: e.clientX, my: e.clientY, wx: r.left, wy: r.top };
            win.style.transform = 'none';
            win.style.left = r.left + 'px';
            win.style.top = r.top + 'px';
            bar.setPointerCapture(e.pointerId);
        });
        bar.addEventListener('pointermove', (e) => {
            if (!st) return;
            const topSafe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 0;
            win.style.left = clamp(st.wx + e.clientX - st.mx, 0, Math.max(0, window.innerWidth - win.offsetWidth)) + 'px';
            win.style.top = clamp(st.wy + e.clientY - st.my, topSafe, Math.max(topSafe, window.innerHeight - 48)) + 'px';
        });
        const end = () => { st = null; };
        bar.addEventListener('pointerup', end);
        bar.addEventListener('pointercancel', end);
    }

    if (rw && win) {
        let s = null;
        rw.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            const r = win.getBoundingClientRect();
            if (!win.style.left) {
                win.style.transform = 'none';
                win.style.left = r.left + 'px';
                win.style.top = r.top + 'px';
            }
            rw.setPointerCapture(e.pointerId);
            rw.classList.add('active');
            s = { x: e.clientX, w: win.offsetWidth };
        });
        rw.addEventListener('pointermove', (e) => {
            if (!s) return;
            const maxW = window.innerWidth - win.getBoundingClientRect().left - 8;
            win.style.width = clamp(s.w + e.clientX - s.x, 420, Math.max(420, maxW)) + 'px';
        });
        const end = () => { if (!s) return; s = null; rw.classList.remove('active'); };
        rw.addEventListener('pointerup', end);
        rw.addEventListener('pointercancel', end);
    }

    if (rh && win) {
        const bodyEl = win.querySelector('.fcn-body');
        let s = null;
        rh.addEventListener('pointerdown', (e) => {
            if (!bodyEl) return;
            e.preventDefault();
            rh.setPointerCapture(e.pointerId);
            rh.classList.add('active');
            s = { y: e.clientY, h: bodyEl.offsetHeight };
        });
        rh.addEventListener('pointermove', (e) => {
            if (!s || !bodyEl) return;
            const maxH = window.innerHeight - win.getBoundingClientRect().top - 58;
            bodyEl.style.height = clamp(s.h + e.clientY - s.y, 220, Math.max(220, maxH)) + 'px';
        });
        const end = () => { if (!s) return; s = null; rh.classList.remove('active'); };
        rh.addEventListener('pointerup', end);
        rh.addEventListener('pointercancel', end);
    }

    if (rc && win) {
        const bodyEl = win.querySelector('.fcn-body');
        let s = null;
        rc.addEventListener('pointerdown', (e) => {
            if (!bodyEl) return;
            e.preventDefault();
            const r = win.getBoundingClientRect();
            if (!win.style.left) { win.style.transform = 'none'; win.style.left = r.left + 'px'; win.style.top = r.top + 'px'; }
            rc.setPointerCapture(e.pointerId);
            rc.classList.add('active');
            s = { x: e.clientX, y: e.clientY, w: win.offsetWidth, h: bodyEl.offsetHeight };
        });
        rc.addEventListener('pointermove', (e) => {
            if (!s || !bodyEl) return;
            const r = win.getBoundingClientRect();
            const maxW = window.innerWidth - r.left - 8;
            const maxH = window.innerHeight - r.top - 58;
            win.style.width = clamp(s.w + e.clientX - s.x, 420, Math.max(420, maxW)) + 'px';
            bodyEl.style.height = clamp(s.h + e.clientY - s.y, 220, Math.max(220, maxH)) + 'px';
        });
        const end = () => { if (!s) return; s = null; rc.classList.remove('active'); };
        rc.addEventListener('pointerup', end);
        rc.addEventListener('pointercancel', end);
    }

    if (listBtn) listBtn.addEventListener('click', () => {
        if (!win) return;
        const on = win.classList.toggle('list-collapsed');
        listBtn.classList.toggle('on', on);
    });
    if (minBtn) minBtn.addEventListener('click', () => {
        if (!win) return;
        const on = win.classList.toggle('minimized');
        minBtn.classList.toggle('on', on);
    });
    if (maxBtn) maxBtn.addEventListener('click', () => {
        if (!win) return;
        const on = win.classList.toggle('maxed');
        maxBtn.classList.toggle('on', on);
        if (on && win.classList.contains('minimized')) {
            win.classList.remove('minimized');
            if (minBtn) minBtn.classList.remove('on');
        }
    });
    if (closeBtn) closeBtn.addEventListener('click', () => close());

    if (newBtn) newBtn.addEventListener('click', createFolder);
    if (addBtn) addBtn.addEventListener('click', () => { if (curFolder) pickAndAddFiles(curFolder); });
    if (renameBtn) renameBtn.addEventListener('click', () => { if (curFolder) renameFolder(curFolder); });
    if (delFolderBtn) delFolderBtn.addEventListener('click', () => { if (curFolder) askDeleteFolder(curFolder); });
    if (detachBtn) detachBtn.addEventListener('click', () => { if (curFolder) detachFolder(curFolder); });

    if (picker) picker.addEventListener('change', async () => {
        const target = picker.dataset.targetFolder || curFolder;
        const list = picker.files ? Array.from(picker.files) : [];
        picker.value = '';
        delete picker.dataset.targetFolder;
        if (target && list.length) await addBlobs(list, target);
    });

    bindFolderCtx(gridEl, () => curFolder);
    bindDropTarget(gridEl, () => curFolder,
        () => { if (gridEl) gridEl.classList.add('dropping'); },
        () => { if (gridEl) gridEl.classList.remove('dropping'); });

    document.addEventListener('paste', async (e) => {
        if (!(win && win.classList.contains('open')) && !detached.size) return;
        const target = (win && win.classList.contains('open') && curFolder) || (selFile && selFile.folder) || null;
        if (!target) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        const items = e.clipboardData && e.clipboardData.items;
        const blobs = [];
        if (items) {
            for (const it of Array.from(items)) {
                if (it.kind === 'file') {
                    const f = it.getAsFile();
                    if (f) blobs.push(f);
                }
            }
        }
        if (blobs.length) e.preventDefault();
        // 1) file asli di clipboard sistem (Explorer / Copy File dari app ini) -> salin file aslinya
        const n = await pasteFilesInto(target);
        if (n) return;
        // 2) bukan file asli (mis. screenshot / gambar) -> simpan dari data clipboard browser
        if (blobs.length) await addBlobs(blobs, target);
    });

    document.addEventListener('keydown', (e) => {
        if (pvEl && pvEl.classList.contains('open')) {
            if (e.key === 'Escape') { e.preventDefault(); closePreview(); }
            else if (e.key === 'ArrowLeft' && pvState && pvState.idx > 0) {
                e.preventDefault(); pvState.idx--; showPreviewCurrent();
            } else if (e.key === 'ArrowRight' && pvState && pvState.idx < pvState.list.length - 1) {
                e.preventDefault(); pvState.idx++; showPreviewCurrent();
            }
            return;
        }
        if (e.key === 'Escape' && win && win.classList.contains('open') && (!dlgEl || !dlgEl.classList.contains('open'))) {
            close();
        }
    });

    if (fileBtn) fileBtn.addEventListener('click', () => {
        if (win && win.classList.contains('open')) close();
        else open();
    });

    function onExtChange() {
        if (!getDir()) return;
        scanAll(curFolder);
    }

    function ensureWatchListener() {
        if (watchBound) return;
        watchBound = true;
        bindOsDrop();
        listenEv('fcn:changed', onExtChange).catch(() => { });
    }

    /* ======================================================================
       PUBLIC API
       ====================================================================== */
    async function loadFromDir(dirPath) {
        projectDir = dirPath || (typeof activeDir !== 'undefined' ? activeDir : null);
        revokeThumbs();
        filesByFolder.clear();
        folders = [];
        curFolder = null;
        if (!projectDir) {
            renderFolders();
            renderMain();
            updateBadge();
            return;
        }
        ensureWatchListener();
        await scanAll();
        invoke('fcn_watch', { projectDir }).catch(() => { });
    }

    function reset() {
        scanToken++;
        projectDir = null;
        folders = [];
        curFolder = null;
        filesByFolder.clear();
        revokeThumbs();
        closeCtx();
        closePreview();
        if (dlgResolve) finishDialog(null);
        for (const info of Array.from(detached.values())) {
            try { info.dw.destroy(); } catch (_) { }
        }
        detached.clear();
        close();
        renderFolders();
        renderMain();
        updateBadge();
        invoke('fcn_unwatch').catch(() => { });
    }

    function open(folderName) {
        if (!getDir()) return status('Buka atau buat project terlebih dahulu.');
        if (!win) return;
        win.classList.add('open');
        if (fileBtn) fileBtn.classList.add('active');
        if (win.classList.contains('minimized')) {
            win.classList.remove('minimized');
            if (minBtn) minBtn.classList.remove('on');
        }
        raiseWin();
        if (folderName && folders.includes(folderName)) {
            curFolder = folderName;
            renderFolders();
            renderMain();
        }
    }

    function close() {
        closeCtx();
        closePreview();
        if (dlgResolve) finishDialog(null);
        if (win) win.classList.remove('open');
        if (fileBtn) fileBtn.classList.remove('active');
    }

    async function saveExport(blob, name) {
        const dir = getDir();
        if (!dir) throw new Error('Tidak ada project aktif.');
        const buf = await blob.arrayBuffer();
        const base64 = bytesToBase64(new Uint8Array(buf));
        const saved = await invoke('fcn_write_file_base64', {
            projectDir: dir, folderName: EXPORTS, fileName: name || ('export-' + Date.now() + '.png'), dataBase64: base64
        });
        await scanAll(EXPORTS);
        status('Diekspor ke File Container › exports: ' + saved);
        return saved;
    }

    return { EXPORTS, loadFromDir, reset, open, close, detach: detachFolder, saveExport };
})();
