/* [ROADMAP] projectMeta.roadmap = [{id,name,color,start,end}] — urut, tanpa tumpang tindih, di dalam projectMeta.range */
(function () {
    'use strict';
    const T = (s) => (window.I18N && I18N.t) ? I18N.t(s) : s;
    const list = () => (activeProjectId && Array.isArray(projectMeta.roadmap)) ? projectMeta.roadmap : [];
    const ro = () => document.documentElement.classList.contains('fm-rest');
    const bounds = () => { const r = curRange(); return r ? [dayNum(r.start), dayNum(r.end)] : null; };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const pctOf = (x) => { const s = dayNum(x.start), e = dayNum(x.end), t = dayNum(todayStr()); return t < s ? 0 : t > e ? 100 : Math.round((t - s + 0.5) / (e - s + 1) * 100); };
    const sort = () => projectMeta.roadmap.sort((a, b) => dayNum(a.start) - dayNum(b.start));
    const secOf = (t) => (t && t.section) ? list().find(x => x.id === t.section) : null;
    /* deadline task disusutkan ke rentang section-nya */
    function fit(t) {
        const c = secOf(t), r = t.range;
        if (!c || !r || !validRange(r)) return;
        let s = Math.max(dayNum(r.start), dayNum(c.start)), e = Math.min(dayNum(r.end), dayNum(c.end));
        if (s > e) { s = dayNum(c.start); e = dayNum(c.end); }
        if (s === dayNum(r.start) && e === dayNum(r.end)) return;
        const nr = { ...r, start: strFromNum(s), end: strFromNum(e) };
        if (!validRange(nr)) { delete nr.startTime; delete nr.endTime; }
        t.range = nr;
    }
    window.rmLimit = (t) => { const c = secOf(t); return (c && curRange()) ? { start: c.start, end: c.end } : curRange(); };
    window.rmHat = function (card, t) {
        const c = secOf(t); if (!c) return;
        const h = mk('button', 'rm-hat', c.name); h.type = 'button'; h.draggable = false;
        h.setAttribute('translate', 'no'); h.style.setProperty('--c', c.color); h.title = `${c.name} · ${fmtLong(c.start)} – ${fmtLong(c.end)}`;
        h.onmousedown = (e) => e.stopPropagation();
        h.onclick = (e) => { e.stopPropagation(); focusId = c.id; open(); };
        card.classList.add('has-hat'); card.appendChild(h);
    };
    let focusId = null;
    /* batas yang diizinkan untuk section ke-i (dibatasi tetangga) */
    const room = (i) => { const l = list(), [lo, hi] = bounds(); return [i ? dayNum(l[i - 1].end) + 1 : lo, l[i + 1] ? dayNum(l[i + 1].start) - 1 : hi]; };
    const save = () => { sort(); tasks.forEach(fit); renderTasks(); autoSaveFile(); paintNotchRange(); render(); };

    /* ---------- skala proporsional saat deadline project berubah ---------- */
    function scale(l, os, oe, ns, ne) {
        const f = (ne - ns + 1) / (oe - os + 1);
        const v = l.map(x => [ns + Math.round((dayNum(x.start) - os) * f), ns + Math.round((dayNum(x.end) + 1 - os) * f) - 1]);
        v.forEach((p, i) => { p[0] = Math.max(p[0], i ? v[i - 1][1] + 1 : ns); p[1] = Math.max(p[1], p[0]); });
        for (let i = v.length - 1; i >= 0; i--) { v[i][1] = Math.min(v[i][1], i < v.length - 1 ? v[i + 1][0] - 1 : ne); v[i][0] = Math.min(v[i][0], v[i][1]); }
        l.forEach((x, i) => { x.start = strFromNum(v[i][0]); x.end = strFromNum(v[i][1]); });
    }
    const baseSet = window.setRange;
    window.setRange = function (a, b) {
        const old = bounds(), l = list();
        if (!old || !l.length) return baseSet(a, b);
        const ns = Math.min(dayNum(a), dayNum(b)), ne = Math.max(dayNum(a), dayNum(b));
        if (ne - ns + 1 < l.length) { updateStatus(T('Rentang terlalu pendek untuk jumlah section roadmap.')); paintCal(); return; }
        scale(l, old[0], old[1], ns, ne);
        tasks.forEach(fit);
        baseSet(a, b); renderTasks(); render();
    };
    /* hapus deadline = hapus roadmap, perlu klik dua kali */
    let armed = 0;
    const clr = document.getElementById('calClear');
    clr.parentNode.addEventListener('click', (e) => {
        if (!clr.contains(e.target) || !list().length) return;
        if (ro() || Date.now() - armed > 4000) { e.stopPropagation(); if (!ro()) { armed = Date.now(); updateStatus(T('Roadmap ikut terhapus. Klik sekali lagi untuk konfirmasi.')); } return; }
        armed = 0; delete projectMeta.roadmap; setTimeout(renderTasks, 0);
    }, true);

    /* ---------- notch ---------- */
    const basePaint = window.paintNotchRange;
    window.paintNotchRange = function () {
        basePaint();
        const line = document.querySelector('#notch .nt-line'); if (!line) return;
        line.querySelectorAll('.rm-seg').forEach(n => n.remove());
        const b = bounds(), l = list();
        line.classList.toggle('has-rm', !!(b && l.length));
        if (b && l.length) {
            const total = b[1] - b[0] + 1, t = dayNum(todayStr());
            l.forEach(x => {
                const s = mk('i', 'rm-seg');
                s.style.cssText = `left:${(dayNum(x.start) - b[0]) / total * 100}%;width:${(dayNum(x.end) - dayNum(x.start) + 1) / total * 100}%;background:${x.color}`;
                line.insertBefore(s, line.querySelector('.nt-now'));
            });
            const cur = l.find(x => t >= dayNum(x.start) && t <= dayNum(x.end));
            if (cur) {
                const info = document.querySelector('#notch .nt-info');
                info.textContent += ` | ${cur.name} · ${pctOf(cur)}% ${T('waktu terpakai')} · ${T('sisa')} ${dayNum(cur.end) - t} ${T('hari')}`;
                line.title = info.textContent;
            }
        }
        if (win && !win.contains(document.activeElement) && !dragging && !pop) render();
    };

    /* ---------- popover: kalender & warna ---------- */
    let pop = null;
    const closePop = () => { if (pop) { pop.remove(); pop = null; } };
    document.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target)) closePop(); }, true);
    document.addEventListener('keydown', (e) => { if (pop && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePop(); } }, true);
    function btn(cls, text, fn) { const x = mk('button', cls, text); x.type = 'button'; x.onclick = fn; return x; }
    function openPop(anchor, cls, fill) {
        closePop();
        pop = mk('div', 'rm-pop ' + cls); fill(pop); document.body.appendChild(pop);
        pop.addEventListener('click', (e) => e.stopPropagation());
        const r = anchor.getBoundingClientRect(), h = pop.offsetHeight;
        pop.style.left = clamp(r.left, 8, innerWidth - pop.offsetWidth - 8) + 'px';
        pop.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    }
    function datePop(anchor, value, min, max, pick) {
        let y = +value.slice(0, 4), m = +value.slice(5, 7) - 1;
        openPop(anchor, 'rm-cal', (p) => {
            const draw = () => {
                p.textContent = '';
                const head = mk('div', 'rm-ph');
                const step = (n) => () => { const d = new Date(Date.UTC(y, m + n, 1)); y = d.getUTCFullYear(); m = d.getUTCMonth(); draw(); };
                head.append(btn('rm-nav', '‹', step(-1)), mk('b', null, `${MONTHS[m]} ${y}`), btn('rm-nav', '›', step(1)));
                const grid = mk('div', 'rm-grid');
                ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach(d => grid.append(mk('span', null, T(d))));
                const first = Date.UTC(y, m, 1) / 864e5, off = (new Date(first * 864e5).getUTCDay() + 6) % 7;
                for (let i = 0; i < 42; i++) {
                    const n = first - off + i, ds = strFromNum(n);
                    const c = btn('rm-day', String(+ds.slice(8)), () => { closePop(); pick(ds); });
                    c.disabled = n < min || n > max;
                    if (+ds.slice(5, 7) - 1 !== m) c.classList.add('out');
                    if (ds === value) c.classList.add('sel');
                    if (ds === todayStr()) c.classList.add('today');
                    grid.append(c);
                }
                p.append(head, grid);
            };
            draw();
        });
    }
    /* ---------- assign task ke section ---------- */
    window.rmTask = function (w, anchor, t) {
        const wrap = anchor.parentNode, host = wrap.parentNode;
        let box = host.querySelector('.rm-assign');
        if (!box) { box = mk('div', 'rm-assign'); host.insertBefore(box, wrap); }
        box.textContent = '';
        const l = list(); if (!l.length) return;
        box.append(mk('div', 'm-label', T('Section roadmap')));
        const chips = mk('div', 'rm-chips');
        const cur = l.find(x => x.id === t.section);
        [null, ...l].forEach(x => {
            const c = btn('rm-chip' + ((x ? x === cur : !cur) ? ' sel' : ''), x ? x.name : T('Tanpa section'), (e) => {
                e.stopPropagation(); if (ro()) return;
                saveHistory();
                if (x) t.section = x.id; else delete t.section;
                fit(t); renderTasks(); autoSaveFile(); if (TR.sync) TR.sync(); window.rmTask(w, anchor, t); render();
            });
            c.disabled = ro();
            if (x) { c.setAttribute('translate', 'no'); c.style.setProperty('--c', x.color); c.title = `${fmtLong(x.start)} – ${fmtLong(x.end)}`; }
            chips.append(c);
        });
        box.append(chips);
    };

    /* ---------- window Gantt ---------- */
    let win = null, dragging = false;
    const close = () => { closeColorPop(); closePop(); focusId = null; if (win) { win.remove(); win = null; } };
    function open() {
        if (!curRange()) { updateStatus(T('Atur deadline project dulu (tombol garis di header project).')); return; }
        if (!win) {
            win = mk('div', 'task-win cal-win rm-win'); win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Roadmap');
            win.innerHTML = '<div class="tw-bar"><span class="tw-dots"></span></div><div class="tw-body modal"><div class="m-head"><div class="tag-win-title">Roadmap</div><button class="x-btn" type="button" aria-label="Tutup">✕</button></div><div class="rm-body"></div></div>';
            win.style.left = Math.max(8, (innerWidth - 760) / 2) + 'px'; win.style.top = '96px';
            document.body.appendChild(win);
            win.querySelector('.x-btn').onclick = close;
            win.addEventListener('click', (e) => e.stopPropagation());
            win.addEventListener('pointerdown', () => { try { WinZ.raise(win); } catch (_) { /* abaikan */ } }, true);
            win.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
            win.querySelectorAll('.tw-bar, .m-head').forEach(h => {
                h.onpointerdown = (e) => {
                    if (e.target.closest('.x-btn')) return;
                    const r = win.getBoundingClientRect();
                    track(h, e, (ev) => { win.style.left = clamp(r.left + ev.clientX - e.clientX, 80 - r.width, innerWidth - 80) + 'px'; win.style.top = clamp(r.top + ev.clientY - e.clientY, 0, innerHeight - 40) + 'px'; winAvoidNotch(win); });
                };
            });
        }
        render(); winAvoidNotch(win);
        try { WinZ.raise(win); } catch (_) { /* abaikan */ }
    }
    function track(el, e, move, done) {
        if (e.button !== 0) return;
        e.preventDefault(); el.setPointerCapture(e.pointerId);
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (done) done(); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    }
    function input(type, value, label, onchange) {
        const i = mk('input', 'rm-' + type); i.type = type; i.value = value; i.disabled = ro(); i.setAttribute('aria-label', T(label));
        i.onchange = () => { if (!ro()) onchange(i.value); };
        return i;
    }
    function row(x, i, b) {
        const total = b[1] - b[0] + 1, el = mk('div', 'rm-row'), track_ = mk('div', 'rm-track'), bar = mk('div', 'rm-bar');
        const pos = () => { bar.style.left = (dayNum(x.start) - b[0]) / total * 100 + '%'; bar.style.width = (dayNum(x.end) - dayNum(x.start) + 1) / total * 100 + '%'; days.textContent = `${dayNum(x.end) - dayNum(x.start) + 1} ${T('hari')}`; bar.title = `${fmtLong(x.start)} – ${fmtLong(x.end)} · ${days.textContent}`; };
        const dateBtn = (k, label) => {
            const c = btn('rm-field', fmtLong(x[k]), () => {
                const [lo, hi] = room(i);
                datePop(c, x[k], k === 'start' ? lo : dayNum(x.start), k === 'start' ? dayNum(x.end) : hi, (v) => { x[k] = v; save(); });
            });
            c.disabled = ro(); c.title = T(label); return c;
        };
        const name = input('text', x.name, 'Nama section', (v) => { x.name = v.trim() || x.name; save(); });
        name.setAttribute('translate', 'no');
        const d1 = dateBtn('start', 'Tanggal mulai'), d2 = dateBtn('end', 'Tanggal selesai');
        const sw = btn('rm-sw', '', () => openColorPop(sw, x.color, (v) => { x.color = v; save(); }));
        sw.style.background = x.color; sw.disabled = ro(); sw.title = T('Warna');
        const days = mk('span', 'rm-days');
        const del = mk('button', 'rm-del', '✕'); del.type = 'button'; del.disabled = ro(); del.title = T('Hapus section');
        del.onclick = () => {
            if (ro()) return;
            if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = T('Hapus?'); return; }
            projectMeta.roadmap.splice(i, 1); save();
        };
        bar.style.background = x.color;
        bar.append(mk('i', 'rm-h l'), days, mk('i', 'rm-h r')); pos();
        bar.onpointerdown = (e) => {
            if (ro()) return;
            const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm';
            const s = dayNum(x.start), en = dayNum(x.end), [lo, hi] = room(i), px = track_.clientWidth / total;
            dragging = true;
            track(bar, e, (ev) => {
                const d = Math.round((ev.clientX - e.clientX) / px);
                if (mode === 'l') x.start = strFromNum(clamp(s + d, lo, en));
                else if (mode === 'r') x.end = strFromNum(clamp(en + d, s, hi));
                else { const m = clamp(d, lo - s, hi - en); x.start = strFromNum(s + m); x.end = strFromNum(en + m); }
                d1.textContent = fmtLong(x.start); d2.textContent = fmtLong(x.end); pos();
            }, () => { dragging = false; if (dayNum(x.start) !== s || dayNum(x.end) !== en) save(); });
        };
        const now = mk('i', 'rm-now'), t = dayNum(todayStr());
        now.style.left = (t - b[0] + 0.5) / total * 100 + '%'; now.hidden = t < b[0] || t > b[1];
        track_.append(bar, now);
        const top = mk('div', 'rm-top');
        const count = tasks.filter(k => k.section === x.id && !k.archived).length;
        top.append(sw, name, d1, d2, mk('span', 'rm-count', `${count} task`), mk('span', 'rm-pct', pctOf(x) + '%'), del);
        top.querySelector('.rm-pct').title = T('waktu terpakai');
        if (x.id === focusId) el.classList.add('hl');
        el.append(top, track_);
        return el;
    }
    function add() {
        if (ro()) return;
        const b = bounds(), l = list(); let s = b[0], e = b[1];
        for (const x of l) { if (dayNum(x.start) > s) { e = dayNum(x.start) - 1; break; } s = dayNum(x.end) + 1; }
        if (s > b[1]) { updateStatus(T('Rentang deadline sudah penuh. Perkecil salah satu section dulu.')); return; }
        if (!Array.isArray(projectMeta.roadmap)) projectMeta.roadmap = [];
        const n = projectMeta.roadmap.length;
        projectMeta.roadmap.push({ id: 'rm' + Date.now().toString(36), name: 'Section ' + (n + 1), color: TAG_COLORS[(8 + n * 3) % TAG_COLORS.length], start: strFromNum(s), end: strFromNum(Math.min(e, s + 6)) });
        save();
    }
    function render() {
        if (!win) return;
        const b = bounds(); if (!b) return close();
        const body = win.querySelector('.rm-body'), r = curRange(), l = list();
        body.textContent = '';
        const axis = mk('div', 'rm-axis'); axis.append(mk('span', null, fmtLong(r.start)), mk('span', null, fmtLong(r.end)));
        body.append(axis);
        if (!l.length) body.append(mk('p', 'rm-empty', T('Belum ada section. Tambahkan tahap pertama project.')));
        l.forEach((x, i) => body.append(row(x, i, b)));
        const btn = mk('button', 'cal-link', T('+ Tambah section')); btn.type = 'button'; btn.disabled = ro(); btn.onclick = add;
        body.append(btn);
    }
    const openBtn = mk('button', 'rm-open'); openBtn.type = 'button';
    openBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h9M8 12h10M13 18h8"/></svg>';
    openBtn.append(mk('span', null, T('Buka Roadmap Timeline')));
    openBtn.onclick = (e) => { e.stopPropagation(); open(); };
    document.getElementById('rangePop').appendChild(openBtn);
    paintNotchRange();
})();
