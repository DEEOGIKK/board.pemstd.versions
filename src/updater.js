/* ################################################################
   >>> BAGIAN: updater.js  (Auto-Update dari GitHub Releases)
   Endpoint : https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest/download/latest.json
   Butuh    : "app.withGlobalTauri": true  +  plugin updater, process
   Alur     : tunggu ~4 dtk -> cek diam-diam -> dialog in-app -> unduh + progres
              -> dialog restart -> relaunch. Error jaringan saat cek diabaikan (silent).
   ################################################################ */
(function () {
    'use strict';
    const T = window.__TAURI__;
    if (!T || !T.updater || !T.process) return;   // bukan di Tauri / plugin belum aktif

    const CHECK_DELAY_MS = 4000;
    const TITLE = 'Pembaruan PEMSTD BOARD';
    let busy = false;
    let ui = null;
    let activeResolve = null;
    let mode = 'idle'; // 'ask' | 'msg' | 'prog' | 'idle'

    const say = (msg) => { try { if (typeof updateStatus === 'function') updateStatus(msg); } catch (_) { /* abaikan */ } };
    const mb = (n) => (n / 1048576).toFixed(1);

    const ICONS = {
        info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
        ok: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        warning: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
        error: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>'
    };

    function ensureUI() {
        if (ui) return ui;
        const overlay = document.createElement('div');
        overlay.id = 'updOverlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.innerHTML =
            '<div class="wc-card upd-card">' +
                '<div class="upd-top">' +
                    '<div class="upd-ico" id="updIco"></div>' +
                    '<span class="upd-badge" id="updBadge" hidden></span>' +
                '</div>' +
                '<h4 id="updTitle"></h4>' +
                '<p id="updMsg"></p>' +
                '<div class="upd-notes" id="updNotes" hidden></div>' +
                '<div class="upd-prog-wrap" id="updProgWrap" hidden>' +
                    '<div class="upd-prog"><div class="upd-prog-bar" id="updProgBar"></div></div>' +
                    '<div class="upd-prog-meta"><span id="updProgTxt">Menyiapkan…</span><span id="updProgPct"></span></div>' +
                '</div>' +
                '<div class="wc-acts upd-acts" id="updActs"></div>' +
            '</div>';
        document.body.appendChild(overlay);

        ui = {
            overlay,
            ico: overlay.querySelector('#updIco'),
            badge: overlay.querySelector('#updBadge'),
            title: overlay.querySelector('#updTitle'),
            msg: overlay.querySelector('#updMsg'),
            notes: overlay.querySelector('#updNotes'),
            progWrap: overlay.querySelector('#updProgWrap'),
            progBar: overlay.querySelector('#updProgBar'),
            progTxt: overlay.querySelector('#updProgTxt'),
            progPct: overlay.querySelector('#updProgPct'),
            acts: overlay.querySelector('#updActs')
        };

        overlay.addEventListener('click', (e) => {
            if (e.target !== overlay) return;
            if (mode === 'prog') hideOverlay();
            else if (mode === 'ask') closeDialog(false);
            else if (mode === 'msg') closeDialog(true);
        });

        window.addEventListener('keydown', (e) => {
            if (!ui || !ui.overlay.classList.contains('open')) return;
            if (e.key === 'Escape') {
                e.stopImmediatePropagation();
                if (mode === 'prog') hideOverlay();
                else if (mode === 'ask') closeDialog(false);
                else if (mode === 'msg') closeDialog(true);
            }
        }, true);

        return ui;
    }

    function hideOverlay() {
        if (!ui) return;
        ui.overlay.classList.remove('open');
    }

    function closeDialog(result) {
        hideOverlay();
        mode = 'idle';
        const fn = activeResolve;
        activeResolve = null;
        if (fn) fn(result);
    }

    function setHeader(opts) {
        const u = ensureUI();
        const kind = opts.kind || 'info';
        u.overlay.dataset.kind = kind;
        u.ico.innerHTML = ICONS[kind] || ICONS.info;
        u.title.textContent = opts.title || TITLE;
        u.msg.textContent = opts.message || '';

        if (opts.badge) {
            u.badge.textContent = opts.badge;
            u.badge.hidden = false;
        } else {
            u.badge.hidden = true;
        }

        if (opts.notes) {
            u.notes.textContent = String(opts.notes).trim();
            u.notes.hidden = false;
            u.notes.scrollTop = 0;
        } else {
            u.notes.hidden = true;
        }
    }

    function showAsk(opts) {
        const u = ensureUI();
        if (activeResolve) closeDialog(false);
        mode = 'ask';
        setHeader(opts);
        u.progWrap.hidden = true;
        u.acts.innerHTML = '';

        const btnCancel = document.createElement('button');
        btnCancel.type = 'button';
        btnCancel.className = 'btn-full';
        btnCancel.textContent = opts.cancelLabel || 'Nanti';
        btnCancel.onclick = () => closeDialog(false);

        const btnOk = document.createElement('button');
        btnOk.type = 'button';
        btnOk.className = 'btn-full btn-primary';
        btnOk.textContent = opts.okLabel || 'Lanjutkan';
        btnOk.onclick = () => closeDialog(true);

        u.acts.append(btnCancel, btnOk);
        u.overlay.classList.add('open');
        requestAnimationFrame(() => btnOk.focus());
        return new Promise((resolve) => { activeResolve = resolve; });
    }

    function showMessage(message, opts) {
        opts = opts || {};
        const u = ensureUI();
        if (activeResolve) closeDialog(false);
        mode = 'msg';
        setHeader({
            title: opts.title || TITLE,
            message,
            kind: opts.kind || 'info',
            badge: opts.badge || ''
        });
        u.progWrap.hidden = true;
        u.acts.innerHTML = '';

        const btnOk = document.createElement('button');
        btnOk.type = 'button';
        btnOk.className = 'btn-full btn-primary';
        btnOk.textContent = opts.okLabel || 'Mengerti';
        btnOk.onclick = () => closeDialog(true);

        u.acts.appendChild(btnOk);
        u.overlay.classList.add('open');
        requestAnimationFrame(() => btnOk.focus());
        return new Promise((resolve) => { activeResolve = resolve; });
    }

    function showProgress(version) {
        const u = ensureUI();
        mode = 'prog';
        setHeader({
            title: TITLE,
            message: 'Sedang mengunduh dan menyiapkan pembaruan. Kamu bisa menyembunyikan jendela ini sambil tetap bekerja.',
            kind: 'info',
            badge: 'v' + version
        });
        u.progWrap.hidden = false;
        u.progBar.classList.add('indeterminate');
        u.progBar.style.width = '35%';
        u.progTxt.textContent = 'Menghubungkan ke server…';
        u.progPct.textContent = '';
        u.acts.innerHTML = '';

        const btnHide = document.createElement('button');
        btnHide.type = 'button';
        btnHide.className = 'btn-full';
        btnHide.textContent = 'Sembunyikan';
        btnHide.onclick = () => hideOverlay();

        u.acts.appendChild(btnHide);
        u.overlay.classList.add('open');
    }

    function updateProgress(pct, txt) {
        if (!ui) return;
        if (typeof pct === 'number' && pct >= 0) {
            ui.progBar.classList.remove('indeterminate');
            ui.progBar.style.width = Math.min(100, Math.max(0, pct)) + '%';
            ui.progPct.textContent = pct + '%';
        } else {
            ui.progBar.classList.add('indeterminate');
            ui.progPct.textContent = '';
        }
        if (txt) ui.progTxt.textContent = txt;
    }

    async function runUpdate(opts) {
        opts = opts || {};
        if (busy) return;
        busy = true;
        try {
            let update = null;
            try {
                update = await T.updater.check();
            } catch (err) {
                console.warn('[updater] cek gagal (diabaikan):', err);
                if (opts.manual) await showMessage('Tidak bisa memeriksa pembaruan. Periksa koneksi internet kamu.', { title: TITLE, kind: 'warning' });
                return;
            }
            if (!update) {
                if (opts.manual) await showMessage('Kamu sudah memakai versi terbaru.', { title: TITLE, kind: 'ok' });
                return;
            }

            const ok = await showAsk({
                title: TITLE,
                badge: 'v' + update.version,
                message: 'Tersedia versi baru untuk PEMSTD BOARD. Unduh dan pasang sekarang?',
                notes: update.body ? String(update.body).slice(0, 1200) : '',
                kind: 'info',
                okLabel: 'Unduh & Pasang',
                cancelLabel: 'Nanti'
            });
            if (!ok) return;

            let total = 0, got = 0, lastPct = -1;
            showProgress(update.version);
            say('Mengunduh update v' + update.version + '…');
            try {
                await update.downloadAndInstall((ev) => {
                    if (ev.event === 'Started') {
                        total = (ev.data && ev.data.contentLength) || 0;
                        updateProgress(total ? 0 : -1, total ? '0.0 / ' + mb(total) + ' MB' : 'Mengunduh paket…');
                    } else if (ev.event === 'Progress') {
                        got += (ev.data && ev.data.chunkLength) || 0;
                        if (total) {
                            const pct = Math.floor(got / total * 100);
                            if (pct !== lastPct) {
                                lastPct = pct;
                                const info = mb(got) + ' / ' + mb(total) + ' MB';
                                updateProgress(pct, info);
                                say('Mengunduh update… ' + pct + '% (' + info + ')');
                            }
                        } else {
                            const info = mb(got) + ' MB terunduh';
                            updateProgress(-1, info);
                            say('Mengunduh update… ' + mb(got) + ' MB');
                        }
                    } else if (ev.event === 'Finished') {
                        updateProgress(100, 'Memasang pembaruan…');
                        say('Memasang update…');
                    }
                });
            } catch (err) {
                console.error('[updater] unduh/pasang gagal:', err);
                mode = 'idle';
                say('Update gagal dipasang.');
                await showMessage('Update gagal diunduh atau dipasang. Coba lagi beberapa saat lagi.', { title: TITLE, kind: 'error' });
                return;
            }

            mode = 'idle';
            say('Update v' + update.version + ' terpasang.');
            const restart = await showAsk({
                title: 'Pembaruan Siap',
                badge: 'v' + update.version,
                message: 'Update sudah terpasang. Restart aplikasi sekarang agar versi baru aktif?',
                kind: 'ok',
                okLabel: 'Restart Sekarang',
                cancelLabel: 'Nanti'
            });
            if (restart) await T.process.relaunch();
        } catch (err) {
            console.warn('[updater] error tak terduga (diabaikan):', err);
            mode = 'idle';
            hideOverlay();
        } finally {
            busy = false;
        }
    }

    window.PEMSTD_UPDATER = { check: () => runUpdate({ manual: true }) };   // opsional: tombol "Cek Update" manual
    window.addEventListener('load', () => setTimeout(() => runUpdate(), CHECK_DELAY_MS));
})();