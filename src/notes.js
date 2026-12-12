/* ==========================================================
   PEMSTD BOARD — Documents Window, Editor & Export (Tauri)
   Port 100% dari aplikasi Desktop (NE, NX, NW) dengan Chrome .std-win
   dan penyimpanan Rust backend (<project>/notes/<judul>.html).
   ========================================================== */

/* ################################################################
   >>> BAGIAN: notes-editor.js
   ################################################################ */
const NE = (() => {
    'use strict';

    const tauriInvoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
    const FONT_STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];
    const COLORS = ['#000000', '#434343', '#9e9e9e', '#ffffff', '#d3202e', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'];
    const BLOCKS = [['p', 'Paragraf'], ['h1', 'Judul 1'], ['h2', 'Judul 2'], ['h3', 'Judul 3'], ['h4', 'Judul 4'], ['h5', 'Judul 5'], ['h6', 'Judul 6']];
    const UL_TYPES = [['disc', '●', 'Bullet bulat'], ['circle', '○', 'Bullet lingkaran'], ['square', '■', 'Bullet kotak'], ['"- "', '–', 'Strip']];
    const OL_TYPES = [['decimal', '1. 2. 3.', 'Angka'], ['lower-alpha', 'a. b. c.', 'Huruf kecil'], ['upper-alpha', 'A. B. C.', 'Huruf besar'], ['lower-roman', 'i. ii. iii.', 'Romawi kecil'], ['upper-roman', 'I. II. III.', 'Romawi besar']];
    const SPACINGS = ['1', '1.15', '1.5', '2', '2.5', '3'];
    const MARK = 'rgb(1, 2, 3)';   // warna penanda untuk "otomatis / tanpa warna"

    /* ---------------- sanitizer (dipakai saat load, paste, dan export) ---------------- */
    const OKTAGS = new Set('A,B,STRONG,I,EM,U,S,STRIKE,DEL,SUB,SUP,SPAN,FONT,P,DIV,BR,H1,H2,H3,H4,H5,H6,UL,OL,LI,TABLE,COLGROUP,COL,THEAD,TBODY,TFOOT,TR,TD,TH,IMG,BLOCKQUOTE,HR,PRE,CODE'.split(','));
    const DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|LINK|META|SVG|MATH|FORM|INPUT|BUTTON|TEXTAREA|SELECT|NOSCRIPT|TITLE|HEAD|TEMPLATE|AUDIO|VIDEO)$/;
    const OKSTYLE = new Set(['font-size', 'color', 'background-color', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'margin-left', 'padding-left', 'list-style-type', 'width', 'height', 'vertical-align', 'table-layout', 'max-width', 'border', 'border-collapse',
        'font-family', 'margin-top', 'margin-bottom', 'margin-right', 'text-indent', 'letter-spacing', 'text-transform', 'font-variant', 'white-space', 'tab-size',
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'border-top', 'border-right', 'border-bottom', 'border-left', 'min-height', 'overflow-wrap', 'word-break']);
    function cleanStyle(v) {
        return String(v).split(';').map(d => d.trim()).filter(Boolean).filter(d => {
            const i = d.indexOf(':'); if (i < 0) return false;
            const k = d.slice(0, i).trim().toLowerCase(), val = d.slice(i + 1).trim().toLowerCase();
            return OKSTYLE.has(k) && !/url\(|expression|javascript|<|\\/.test(val);
        }).join('; ');
    }
    function cleanAttrs(el) {
        [...el.attributes].forEach(a => {
            const n = a.name.toLowerCase(), v = a.value, t = el.tagName; let ok = false;
            if (n === 'style') { const s = cleanStyle(v); if (s) el.setAttribute('style', s); else el.removeAttribute('style'); return; }
            if (n === 'href' && t === 'A') ok = /^(https?:|mailto:)/i.test(v.trim());
            else if (n === 'src' && t === 'IMG') ok = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(v.trim());
            else if (['width', 'height', 'colspan', 'rowspan'].includes(n)) ok = /^\d+(\.\d+)?(px)?$/.test(v.trim());
            else if (n === 'alt' || n === 'color' || n === 'size') ok = v.length < 200;
            else if (n === 'class') ok = /^(ne-toc(-[a-z0-9]+)?|ne-pb)$/.test(v.trim());
            else if (n === 'start') ok = t === 'OL' && /^\d{1,4}$/.test(v.trim());
            else if (n === 'data-h') ok = t === 'P' && /^\d{1,4}$/.test(v.trim());
            if (!ok) el.removeAttribute(a.name);
        });
    }
    function sanitize(html) {
        const doc = new DOMParser().parseFromString('<body>' + String(html || ''), 'text/html');
        (function walk(p) {
            [...p.childNodes].forEach(c => {
                if (c.nodeType === 8) { c.remove(); return; }
                if (c.nodeType !== 1) return;
                if (!OKTAGS.has(c.tagName)) { if (DROP.test(c.tagName)) { c.remove(); return; } walk(c); c.replaceWith(...c.childNodes); return; }
                cleanAttrs(c); walk(c);
            });
        })(doc.body);
        return doc.body.innerHTML;
    }

    /* ---------------- util kecil ---------------- */
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rgb2hex = (c) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || ''); if (!m || (m[4] !== undefined && +m[4] === 0)) return null; return '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join(''); };
    const hText = (h) => { const c = h.cloneNode(true); c.querySelectorAll('br').forEach(b => b.replaceWith(' ')); return c.textContent.replace(/\s+/g, ' ').trim(); };
    const unwrap = (el) => { const p = el.parentNode; if (!p) return; while (el.firstChild) p.insertBefore(el.firstChild, el); el.remove(); };
    const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

    async function imageToDataUrl(file) {
        const orig = await readFile(file);
        if (file.size <= 1.5 * 1024 * 1024 && file.type !== 'image/bmp') return orig;
        if (file.type === 'image/gif' || file.type === 'image/svg+xml') return orig;
        try {
            const bmp = await createImageBitmap(file), s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
            const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
            c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
            return c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
        } catch (_) { return orig; }
    }
    function openLink(url) {
        if (!/^(https?:|mailto:)/i.test(url || '')) return;
        tauriInvoke('open_external', { url }).catch(() => { window.open(url, '_blank', 'noopener'); });
    }

    /* ========================================================
       MOUNT
       ======================================================== */
    function mount(host, opts) {
        opts = opts || {};
        host.classList.add('ne-host');
        let mg = normMargins(opts.margins);
        host.innerHTML = toolbarHtml() + '<div class="ne-wrap"><div class="ne-scroll"><div class="ne-zoomer"><div id="nwNoteContent" class="ne-doc" contenteditable="true" spellcheck="false"></div></div></div>' +
            '<div class="ne-float" hidden>' + floatHtml() + '</div><div class="ne-img-h" hidden></div><div class="ne-tip" hidden><span class="ne-tip-url"></span><span>Ctrl+klik untuk membuka</span></div>' + zoombarHtml() + '</div>' +
            '<input type="file" class="ne-file" accept="image/*" multiple hidden>';
        const ed = host.querySelector('.ne-doc'), wrap = host.querySelector('.ne-wrap'), fileIn = host.querySelector('.ne-file');
        const imgH = host.querySelector('.ne-img-h'), tip = host.querySelector('.ne-tip');
        const scroll = host.querySelector('.ne-scroll'), zoomer = host.querySelector('.ne-zoomer'), flt = host.querySelector('.ne-float');
        const q = (a) => host.querySelector(`[data-a="${a}"]`);
        let zoom = ZSTATE.zoom, fit = ZSTATE.fit, paging = false, pT = 0, needPage = false, tocSig = '', pageCount = 1, sc = { w: 0, l: 0, c: 0 };
        ed.innerHTML = sanitize(opts.html) || '<p><br></p>';

        let pend = null, pendOff = -1, jump = false;
        let sr = null, pop = null, popFor = null, painter = null, painterOn = false, selImg = null, rs = null, hoverCell = null, alive = true;
        const sel = () => document.getSelection();
        const inEd = (n) => !!n && ed.contains(n.nodeType === 1 ? n : n.parentNode);
        const saveSel = () => { const s = sel(); if (s.rangeCount && inEd(s.anchorNode) && inEd(s.focusNode)) sr = s.getRangeAt(0).cloneRange(); };
        const restoreSel = () => { ed.focus({ preventScroll: true }); if (sr) { const s = sel(); s.removeAllRanges(); s.addRange(sr); } };
        const focusEl = () => { const s = sel(); if (!s.rangeCount || !inEd(s.focusNode)) return null; const n = s.getRangeAt(0).startContainer; return n.nodeType === 1 ? n : n.parentElement; };
        const closest = (css) => { const e = focusEl(); const c = e && e.closest(css); return c && ed.contains(c) ? c : null; };

        /* ---------- offsets (untuk undo & operasi struktural) ---------- */
        function getOffsets() {
            const s = sel(); if (!s.rangeCount || !inEd(s.anchorNode)) return null;
            const r = s.getRangeAt(0), pos = (n, o) => { const x = document.createRange(); x.selectNodeContents(ed); x.setEnd(n, o); return x.toString().length; };
            return { s: pos(r.startContainer, r.startOffset), e: pos(r.endContainer, r.endOffset) };
        }
        function setOffsets(o) {
            if (!o) return;
            const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let acc = 0, sN = null, sO = 0, eN = null, eO = 0, n, last = null;
            while ((n = tw.nextNode())) {
                const len = n.data.length; last = n;
                if (!sN && o.s <= acc + len) { sN = n; sO = o.s - acc; }
                if (!eN && o.e <= acc + len) { eN = n; eO = o.e - acc; break; }
                acc += len;
            }
            const r = document.createRange();
            if (!sN) { if (last) { r.setStart(last, last.data.length); r.collapse(true); } else { r.selectNodeContents(ed); r.collapse(true); } }
            else { r.setStart(sN, sO); if (eN) r.setEnd(eN, eO); else r.collapse(true); }
            const s = sel(); s.removeAllRanges(); s.addRange(r); sr = r.cloneRange();
        }
        function placeCaret(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(true); const s = sel(); s.removeAllRanges(); s.addRange(r); sr = r.cloneRange(); }

        /* ---------- history sendiri (undo/redo) ---------- */
        let hist = [], hi = -1, hTimer = null;
        function record() {
            clearTimeout(hTimer); const h = getHtml();
            if (hi >= 0 && hist[hi].html === h) { hist[hi].sel = getOffsets() || hist[hi].sel; return; }
            hist.splice(hi + 1); hist.push({ html: h, sel: getOffsets() });
            while (hist.length > 200 || (hist.length > 8 && hist.reduce((a, x) => a + x.html.length, 0) > 24e6)) hist.shift();
            hi = hist.length - 1;
        }
        function goHist(d) {
            record(); const t = hi + d; if (t < 0 || t >= hist.length) return;
            hi = t; ed.innerHTML = hist[hi].html; tocSig = ''; paginate(); ed.focus({ preventScroll: true }); setOffsets(hist[hi].sel); hideImgHandle(); notify(); refresh();
        }
        let nTimer = null;
        function notify() { clearTimeout(nTimer); nTimer = setTimeout(() => { if (alive && opts.onChange) opts.onChange(getHtml()); }, 250); }
        function getHtml() {
            const c = ed.cloneNode(true), blocks = merge(flatBlocks(c));
            c.innerHTML = ''; blocks.forEach(b => c.appendChild(b));
            c.querySelectorAll('[title]').forEach(e => e.removeAttribute('title'));
            c.querySelectorAll('.ne-mk').forEach(m => m.remove());
            c.querySelectorAll('[data-cont]').forEach(e => e.removeAttribute('data-cont'));
            return c.innerHTML;
        }
        function commit() { saveSel(); record(); notify(); refresh(); schedPage(); }

        /* ---------- eksekusi perintah ---------- */
        function run(fn) { restoreSel(); document.execCommand('styleWithCSS', false, true); document.execCommand('defaultParagraphSeparator', false, 'p'); fn(); ed.querySelectorAll('span:not([style]):not([class])').forEach(unwrap); commit(); }
        const PENDMAP = { bold: 'b', italic: 'i', underline: 'u', strikeThrough: 's', subscript: 'sub', superscript: 'sup' };
        const cmd = (c, v) => { if (PENDMAP[c] && isCol()) { pendToggle(PENDMAP[c]); return; } run(() => document.execCommand(c, false, v)); };
        const isCol = () => { const s = sel(); if (s.rangeCount && inEd(s.anchorNode)) return s.isCollapsed; return !!sr && sr.collapsed; };
        function pendSet(k, v) { restoreSel(); pend = pend || {}; pend[k] = v; const o = getOffsets(); pendOff = o ? o.s : -1; refresh(); }
        function pendToggle(k) {
            restoreSel(); const M = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough', sub: 'subscript', sup: 'superscript' };
            let cur = false; if (pend && pend[k] !== undefined) cur = pend[k]; else { try { cur = document.queryCommandState(M[k]); } catch (_) { cur = false; } }
            pend = pend || {}; pend[k] = !cur;
            if (k === 'sub' && pend.sub) pend.sup = false; if (k === 'sup' && pend.sup) pend.sub = false;
            const o = getOffsets(); pendOff = o ? o.s : -1; refresh();
        }
        function typePending(text) {
            const s = sel(), r = s.getRangeAt(0), p = pend, st = [];
            if (p.b !== undefined) st.push('font-weight:' + (p.b ? 'bold' : 'normal'));
            if (p.i !== undefined) st.push('font-style:' + (p.i ? 'italic' : 'normal'));
            if (p.u !== undefined || p.s !== undefined) st.push('text-decoration:' + ([p.u ? 'underline' : '', p.s ? 'line-through' : ''].filter(Boolean).join(' ') || 'none'));
            if (p.size) st.push('font-size:' + p.size + 'px');
            if (p.color) st.push('color:' + p.color);
            if (p.bg) st.push('background-color:' + p.bg);
            const tn = document.createTextNode(text); let root = tn;
            if (p.sub || p.sup) { const el = document.createElement(p.sup ? 'sup' : 'sub'); el.appendChild(root); root = el; }
            if (st.length) { const sp = document.createElement('span'); sp.setAttribute('style', st.join(';')); sp.appendChild(root); root = sp; }
            r.insertNode(root);
            const r2 = document.createRange(); r2.setStart(tn, text.length); r2.collapse(true); s.removeAllRanges(); s.addRange(r2); sr = r2.cloneRange();
            pend = null; commit();
        }
        function blocks() {
            const s = sel(); if (!s.rangeCount) return []; const r = s.getRangeAt(0);
            const css = 'p,h1,h2,h3,h4,h5,h6,li,div,blockquote,td,th';
            let list = [...ed.querySelectorAll(css)].filter(b => { try { return r.intersectsNode(b); } catch (_) { return false; } })
                .filter(b => !b.querySelector('p,h1,h2,h3,h4,h5,h6,div,blockquote,td,th,table'));
            if (!list.length) { document.execCommand('formatBlock', false, '<p>'); list = [...ed.querySelectorAll(css)].filter(b => { try { return r.intersectsNode(b); } catch (_) { return false; } }); }
            return list;
        }
        function stripMarker(prop) {
            ed.querySelectorAll('[style]').forEach(e => { if (e.style[prop] === MARK) { e.style[prop] = ''; if (!e.getAttribute('style')) e.removeAttribute('style'); } });
            ed.querySelectorAll('font[color="#010203"]').forEach(unwrap);
        }
        function applyColor(c, color) {
            if (isCol()) { pendSet(c === 'foreColor' ? 'color' : 'bg', color || null); return; }
            document.execCommand(c, false, color || '#010203');
            if (!color) stripMarker(c === 'foreColor' ? 'color' : 'backgroundColor');
        }
        function applySize(px) {
            px = Math.max(1, Math.min(400, Math.round(px)));
            if (isCol()) { pendSet('size', px); return; }
            const r0 = selRange(); if (!r0) return;
            const r = r0.cloneRange(); let ec = r.endContainer, eo = r.endOffset, sc = r.startContainer, so = r.startOffset;
            if (ec.nodeType === 3 && eo > 0 && eo < ec.length) ec.splitText(eo);
            if (sc.nodeType === 3 && so > 0 && so < sc.length) { const n = sc.splitText(so); if (sc === ec) ec = n; sc = n; so = 0; }
            const list = selTextNodes(r);
            if (!list.length) return;
            list.forEach(tn => {
                const p = tn.parentElement; if (!p || p === ed || !ed.contains(p)) return;
                if (p.tagName === 'SPAN' && p.childNodes.length === 1 && !p.classList.length) p.style.fontSize = px + 'px';
                else { const sp = document.createElement('span'); sp.style.fontSize = px + 'px'; tn.replaceWith(sp); sp.appendChild(tn); }
            });
            const a = list[0], z = list[list.length - 1], nr = document.createRange(), s = sel();
            nr.setStart(a, 0); nr.setEnd(z, z.length); s.removeAllRanges(); s.addRange(nr); sr = nr.cloneRange();
        }
        function selRange() { const s = sel(); if (s.rangeCount && inEd(s.anchorNode) && inEd(s.focusNode)) return s.getRangeAt(0); return sr || null; }
        function selTextNodes(r) {
            const root = r.commonAncestorContainer, list = [];
            const ok = (n) => { if (!n.length) return false; const nr = document.createRange(); nr.selectNodeContents(n); return r.compareBoundaryPoints(Range.START_TO_END, nr) > 0 && r.compareBoundaryPoints(Range.END_TO_START, nr) < 0; };
            if (root.nodeType === 3) { if (ok(root)) list.push(root); return list; }
            const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (ok(n)) list.push(n); }
            return list;
        }
        const curSize = () => {
            if (pend && pend.size) return pend.size;
            const r = selRange();
            if (r && !r.collapsed) { const n = selTextNodes(r)[0]; if (n && n.parentElement) return Math.round(parseFloat(getComputedStyle(n.parentElement).fontSize)) || 14; }
            const e = focusEl(); return e ? Math.round(parseFloat(getComputedStyle(e).fontSize)) : 14;
        };
        function stepSize(d) {
            const c = curSize(); let t;
            if (d > 0) t = FONT_STEPS.find(v => v > c) || c + 8; else t = [...FONT_STEPS].reverse().find(v => v < c) || Math.max(1, c - 1);
            run(() => applySize(t));
        }
        function setList(ordered, type) {
            run(() => {
                const cur = closest('ol,ul'), want = ordered ? 'OL' : 'UL';
                if (!cur || cur.tagName !== want) document.execCommand(ordered ? 'insertOrderedList' : 'insertUnorderedList');
                else if (!type) document.execCommand(ordered ? 'insertOrderedList' : 'insertUnorderedList');
                const l = closest('ol,ul'); if (l && type) l.style.listStyleType = type;
            });
        }
        function indent(dir) {
            run(() => {
                if (closest('li')) { document.execCommand(dir > 0 ? 'indent' : 'outdent'); return; }
                blocks().forEach(b => { const n = Math.max(0, (parseFloat(b.style.marginLeft) || 0) + dir * 36); b.style.marginLeft = n ? n + 'px' : ''; });
            });
        }
        const lineSpacing = (v) => run(() => blocks().forEach(b => { b.style.lineHeight = v === '1' ? '' : v; }));
        function clearFormat() { pend = null; run(() => { document.execCommand('removeFormat'); blocks().forEach(b => { b.style.lineHeight = ''; }); }); }

        /* ---------- painter (copy / paste style) ---------- */
        const bgOf = (el) => { for (let e = el; e && e !== ed; e = e.parentElement) { const v = e.style && e.style.backgroundColor; if (v && v !== 'transparent') return rgb2hex(v); } return null; };
        function copyStyle() {
            const el = focusEl(); if (!el) return;
            const c = getComputedStyle(el), edc = getComputedStyle(ed), blk = el.closest('p,h1,h2,h3,h4,h5,h6,li,div,td,th');
            painter = { b: +c.fontWeight >= 600, i: c.fontStyle === 'italic', u: /underline/.test(c.textDecorationLine) && !el.closest('a'), s: /line-through/.test(c.textDecorationLine),
                size: Math.round(parseFloat(c.fontSize)), color: c.color === edc.color ? null : rgb2hex(c.color), bg: bgOf(el),
                align: blk ? ({ start: 'left', end: 'right' }[getComputedStyle(blk).textAlign] || getComputedStyle(blk).textAlign) : null, lh: blk ? blk.style.lineHeight : '' };
            painterOn = true; q('painter').classList.add('on'); ed.classList.add('ne-painting');
        }
        function pasteStyle() {
            if (!painter) return; const p = painter; endPainter();
            run(() => {
                const st = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' };
                Object.keys(st).forEach(k => { if (document.queryCommandState(st[k]) !== p[k]) document.execCommand(st[k]); });
                applyColor('foreColor', p.color); applyColor('hiliteColor', p.bg); applySize(p.size);
                blocks().forEach(b => { b.style.textAlign = p.align && p.align !== 'left' ? p.align : ''; b.style.lineHeight = p.lh || ''; });
            });
        }
        function endPainter() { painterOn = false; q('painter').classList.remove('on'); ed.classList.remove('ne-painting'); }

        /* ---------- link ---------- */
        function linkPopup(anchor) {
            saveSel(); const a = closest('a'), box = document.createElement('div'); box.className = 'ne-linkbox';
            box.innerHTML = '<input type="text" class="ne-url" placeholder="https://…" spellcheck="false"><div class="ne-linkacts"><button data-l="ok">Terapkan</button><button data-l="rm"' + (a ? '' : ' disabled') + '>Hapus link</button></div>';
            const inp = box.querySelector('input'); inp.value = a ? a.getAttribute('href') || '' : '';
            const apply = () => {
                let u = inp.value.trim(); closePop();
                run(() => {
                    const cur = closest('a');
                    if (!u) { if (cur) unwrap(cur); return; }
                    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
                    if (!/^(https?:|mailto:)/i.test(u)) return;
                    if (cur) cur.setAttribute('href', u);
                    else if (sel().isCollapsed) document.execCommand('insertHTML', false, `<a href="${esc(u)}">${esc(u)}</a>`);
                    else document.execCommand('createLink', false, u);
                });
            };
            box.querySelector('[data-l="ok"]').onclick = apply;
            box.querySelector('[data-l="rm"]').onclick = () => { inp.value = ''; apply(); };
            inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } if (e.key === 'Escape') { closePop(); restoreSel(); } });
            openPop(anchor, box, 'ne-pop-link'); inp.focus(); inp.select();
        }

        /* ---------- gambar ---------- */
        async function insertImages(files) {
            for (const f of files) {
                if (!/^image\//.test(f.type)) continue;
                try { const url = await imageToDataUrl(f); run(() => document.execCommand('insertImage', false, url)); } catch (_) { /* lewati */ }
            }
        }
        function showImgHandle(img) {
            selImg = img; if (!img) { imgH.hidden = true; return; }
            const w = wrap.getBoundingClientRect(), r = img.getBoundingClientRect();
            imgH.hidden = false; imgH.style.left = (r.right - w.left - 9) + 'px'; imgH.style.top = (r.bottom - w.top - 9) + 'px';
            img.classList.add('ne-img-sel');
        }
        function hideImgHandle() { ed.querySelectorAll('.ne-img-sel').forEach(i => i.classList.remove('ne-img-sel')); selImg = null; imgH.hidden = true; }
        imgH.addEventListener('pointerdown', (e) => {
            if (!selImg) return; e.preventDefault(); imgH.setPointerCapture(e.pointerId);
            const img = selImg, w0 = img.getBoundingClientRect().width, x0 = e.clientX;
            const mv = (ev) => { img.style.width = Math.max(24, Math.round((w0 + ev.clientX - x0) / zoom)) + 'px'; img.style.height = 'auto'; img.removeAttribute('width'); img.removeAttribute('height'); showImgHandle(img); };
            const up = () => { imgH.removeEventListener('pointermove', mv); imgH.removeEventListener('pointerup', up); commit(); };
            imgH.addEventListener('pointermove', mv); imgH.addEventListener('pointerup', up);
        });

        /* ---------- tabel ---------- */
        function tableHtml(r, c) {
            const w = Math.max(50, Math.min(120, Math.floor(600 / c)));
            return `<table class="ne-t" style="width:${w * c}px;table-layout:fixed"><colgroup>${`<col style="width:${w}px">`.repeat(c)}</colgroup><tbody>` +
                `<tr>${'<td><br></td>'.repeat(c)}</tr>`.repeat(r) + '</tbody></table><p><br></p>';
        }
        function ensureCols(t) {
            let cg = t.querySelector('colgroup'); const n = t.rows[0] ? t.rows[0].cells.length : 0;
            if (!cg) { cg = document.createElement('colgroup'); t.insertBefore(cg, t.firstChild); }
            if (cg.children.length !== n) { cg.innerHTML = ''; [...t.rows[0].cells].forEach(c => { const col = document.createElement('col'); col.style.width = Math.round(c.getBoundingClientRect().width / zoom) + 'px'; cg.appendChild(col); }); }
            t.style.tableLayout = 'fixed'; return cg;
        }
        const fitTable = (t) => { let sum = 0; t.querySelectorAll('colgroup > col').forEach(c => { sum += parseFloat(c.style.width) || 0; }); t.style.width = Math.round(sum) + 'px'; };
        function clampTable(t) {
            const lim = Math.floor(PW - (mg.left + mg.right) * CM), cols = [...t.querySelectorAll(':scope > colgroup > col')];
            if (!cols.length) { const w = parseFloat(t.style.width) || 0; if (w > lim) t.style.width = lim + 'px'; return; }
            const ws = cols.map(c => parseFloat(c.style.width) || 0), sum = ws.reduce((a, b) => a + b, 0);
            if (sum <= lim + 0.5 || !sum) return;
            cols.forEach((c, i) => { c.style.width = Math.max(20, Math.floor(ws[i] * lim / sum)) + 'px'; });
            fitTable(t);
        }
        function tableOp(op) {
            const cell = closest('td,th'); if (!cell) return; const tr = cell.parentElement, t = cell.closest('table'); const o = getOffsets();
            const mkRow = () => { const nr = document.createElement('tr'); [...tr.cells].forEach(() => { const d = document.createElement('td'); d.innerHTML = '<br>'; nr.appendChild(d); }); return nr; };
            let focus = cell;
            if (op === 'rowUp') { const nr = mkRow(); tr.before(nr); focus = nr.cells[0]; }
            else if (op === 'rowDown') { const nr = mkRow(); tr.after(nr); focus = nr.cells[0]; }
            else if (op === 'colLeft' || op === 'colRight') {
                const cg = ensureCols(t), idx = cell.cellIndex + (op === 'colRight' ? 1 : 0), col = document.createElement('col'); col.style.width = '100px';
                cg.insertBefore(col, cg.children[idx] || null);
                [...t.rows].forEach(r => { const d = r.insertCell(idx); d.innerHTML = '<br>'; if (r === tr) focus = d; }); fitTable(t);
            } else if (op === 'delRow') { if (t.rows.length <= 1) return tableOp('delTable'); focus = (tr.nextElementSibling || tr.previousElementSibling).cells[0]; tr.remove(); }
            else if (op === 'delCol') {
                if (tr.cells.length <= 1) return tableOp('delTable');
                const cg = ensureCols(t), idx = cell.cellIndex; cg.children[idx] && cg.children[idx].remove();
                [...t.rows].forEach(r => r.cells[idx] && r.deleteCell(idx)); focus = tr.cells[Math.min(idx, tr.cells.length - 1)]; fitTable(t);
            } else if (op === 'delTable') { const nxt = t.nextElementSibling || t.previousElementSibling; t.remove(); if (!ed.firstChild) ed.innerHTML = '<p><br></p>'; focus = nxt || ed.firstChild; }
            if (o && op !== 'delTable') { /* caret dipindah */ }
            placeCaret(focus); commit();
        }
        ed.addEventListener('mousemove', (e) => {
            if (rs) return; const c = e.target.closest && e.target.closest('td,th'); let mode = '';
            if (c && ed.contains(c)) { const r = c.getBoundingClientRect(); if (Math.abs(e.clientX - r.right) <= 4) mode = 'col'; else if (Math.abs(e.clientY - r.bottom) <= 3) mode = 'row'; hoverCell = c; }
            ed.style.cursor = mode === 'col' ? 'col-resize' : mode === 'row' ? 'row-resize' : ''; ed.dataset.rz = mode;
            const a = e.target.closest && e.target.closest('a');
            if (a && ed.contains(a)) { const r = wrap.getBoundingClientRect(); tip.hidden = false; tip.querySelector('.ne-tip-url').textContent = a.getAttribute('href') || ''; tip.style.left = Math.min(e.clientX - r.left + 8, r.width - 240) + 'px'; tip.style.top = (e.clientY - r.top + 18) + 'px'; } else tip.hidden = true;
        });
        ed.addEventListener('mouseleave', () => { tip.hidden = true; });
        ed.addEventListener('mousedown', (e) => {
            const mode = ed.dataset.rz; if (!mode || !hoverCell) return; e.preventDefault();
            const t = hoverCell.closest('table'), cg = ensureCols(t), idx = hoverCell.cellIndex, tr = hoverCell.parentElement;
            const pgR = (t.closest('.ne-page') || ed).getBoundingClientRect(), tR = t.getBoundingClientRect(), cw = parseFloat(cg.children[idx].style.width) || hoverCell.offsetWidth;
            rs = { mode, t, tr, col: cg.children[idx], nb: cg.children[idx + 1] || null, nw: cg.children[idx + 1] ? (parseFloat(cg.children[idx + 1].style.width) || 0) : 0, x: e.clientX, y: e.clientY, w: cw, h: tr.getBoundingClientRect().height / zoom,
                   max: Math.max(30, PW - mg.right * CM - (tR.left - pgR.left) / zoom - (tR.width / zoom - cw)) };
            const mv = (ev) => {
                if (rs.mode === 'col') {
                    const d = (ev.clientX - rs.x) / zoom;
                    if (rs.nb) {
                        const w = Math.max(30, Math.min(rs.w + rs.nw - 30, Math.round(rs.w + d)));
                        rs.col.style.width = w + 'px'; rs.nb.style.width = Math.round(rs.w + rs.nw - w) + 'px'; fitTable(rs.t);
                    } else { rs.col.style.width = Math.max(30, Math.min(rs.max, Math.round(rs.w + d))) + 'px'; fitTable(rs.t); }
                }
                else rs.tr.style.height = Math.max(20, Math.round(rs.h + (ev.clientY - rs.y) / zoom)) + 'px';
            };
            const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); rs = null; commit(); };
            document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
        });

        /* ---------- popover ---------- */
        function closePop() { if (pop) { pop.remove(); pop = null; popFor = null; } }
        function openPop(anchor, content, cls) {
            if (popFor === anchor && !cls) { closePop(); return; }
            closePop(); pop = document.createElement('div'); pop.className = 'ne-pop ' + (cls || ''); pop.appendChild(content); host.appendChild(pop); popFor = anchor;
            const hr = host.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
            pop.style.left = Math.max(2, Math.min(ar.left - hr.left, hr.width - pop.offsetWidth - 4)) + 'px'; pop.style.top = (ar.bottom - hr.top + 4) + 'px';
        }
        function menu(items, onPick, cls) {
            const m = document.createElement('div'); m.className = 'ne-menu ' + (cls || '');
            items.forEach(([v, lbl, hint]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ne-mi'; b.innerHTML = `<span class="ne-mi-l">${esc(lbl)}</span>` + (hint ? `<span class="ne-mi-h">${esc(hint)}</span>` : ''); b.onclick = () => { closePop(); onPick(v); }; m.appendChild(b); });
            return m;
        }
        function colorPop(anchor, cmdName, noneLabel) {
            const box = document.createElement('div'); box.className = 'ne-colors';
            COLORS.forEach(c => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ne-sw'; b.style.background = c; b.title = c; b.onclick = () => { closePop(); run(() => applyColor(cmdName, c)); }; box.appendChild(b); });
            const none = document.createElement('button'); none.type = 'button'; none.className = 'ne-none'; none.textContent = noneLabel; none.onclick = () => { closePop(); run(() => applyColor(cmdName, null)); };
            const cu = document.createElement('label'); cu.className = 'ne-custom'; cu.innerHTML = '<span>Warna lain…</span><input type="color" value="#3b82f6">';
            cu.querySelector('input').addEventListener('change', (e) => { closePop(); run(() => applyColor(cmdName, e.target.value)); });
            box.append(none, cu); openPop(anchor, box, 'ne-pop-colors');
        }
        function tablePop(anchor) {
            const box = document.createElement('div'); box.className = 'ne-tgrid'; const lbl = document.createElement('div'); lbl.className = 'ne-tlbl'; lbl.textContent = '0 × 0';
            const g = document.createElement('div'); g.className = 'ne-tcells';
            for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) { const d = document.createElement('i'); d.dataset.r = r; d.dataset.c = c; g.appendChild(d); }
            g.addEventListener('mouseover', (e) => { const t = e.target; if (!t.dataset.r) return; lbl.textContent = `${t.dataset.r} × ${t.dataset.c}`; g.querySelectorAll('i').forEach(i => i.classList.toggle('on', +i.dataset.r <= +t.dataset.r && +i.dataset.c <= +t.dataset.c)); });
            g.addEventListener('click', (e) => { const t = e.target; if (!t.dataset.r) return; closePop(); run(() => document.execCommand('insertHTML', false, tableHtml(+t.dataset.r, +t.dataset.c))); });
            box.append(g, lbl); openPop(anchor, box, 'ne-pop-table');
        }

        /* ---------- aksi toolbar ---------- */
        function act(a, btn) {
            switch (a) {
                case 'undo': goHist(-1); break; case 'redo': goHist(1); break;
                case 'block': saveSel(); openPop(btn, menu(BLOCKS, (v) => cmd('formatBlock', '<' + v + '>'), 'ne-menu-blocks')); break;
                case 'szdn': stepSize(-1); break; case 'szup': stepSize(1); break;
                case 'bold': cmd('bold'); break; case 'italic': cmd('italic'); break; case 'underline': cmd('underline'); break; case 'strike': cmd('strikeThrough'); break;
                case 'sub': cmd('subscript'); break; case 'sup': cmd('superscript'); break;
                case 'color': saveSel(); colorPop(btn, 'foreColor', 'Otomatis'); break;
                case 'hilite': saveSel(); colorPop(btn, 'hiliteColor', 'Tanpa highlight'); break;
                case 'clear': clearFormat(); break;
                case 'painter': if (painterOn) endPainter(); else copyStyle(); break;
                case 'left': cmd('justifyLeft'); break; case 'center': cmd('justifyCenter'); break; case 'right': cmd('justifyRight'); break; case 'justify': cmd('justifyFull'); break;
                case 'outdent': indent(-1); break; case 'indent': indent(1); break;
                case 'spacing': saveSel(); openPop(btn, menu(SPACINGS.map(s => [s, s]), lineSpacing)); break;
                case 'ul': setList(false); break; case 'ol': setList(true); break;
                case 'ulmenu': saveSel(); openPop(btn, menu(UL_TYPES.map(([v, i, l]) => [v, i + '  ' + l]), (v) => setList(false, v))); break;
                case 'olmenu': saveSel(); openPop(btn, menu(OL_TYPES.map(([v, i, l]) => [v, l, i]), (v) => setList(true, v))); break;
                case 'link': linkPopup(btn); break;
                case 'toc': insertToc(); break;
                case 'margins': if (pop && popFor === btn) closePop(); else marginsPop(btn); break;
                case 'zin': setZoom(zoom * 1.15, false); break; case 'zout': setZoom(zoom / 1.15, false); break;
                case 'z100': setZoom(1, false); break; case 'zfit': setZoom(1, true); break;
                case 'image': saveSel(); fileIn.click(); break;
                case 'table': saveSel(); tablePop(btn); break;
                default: if (a.indexOf('t:') === 0) tableOp(a.slice(2));
            }
        }
        host.addEventListener('mousedown', (e) => { if (e.target.closest('.ne-bar, .ne-pop, .ne-float, .ne-zoombar') && !e.target.closest('input')) e.preventDefault(); });
        host.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && host.contains(b)) { e.preventDefault(); act(b.dataset.a, b); } });
        host.querySelectorAll('.ne-size').forEach(sizeIn => {
            sizeIn.addEventListener('change', () => { const v = parseInt(sizeIn.value, 10); if (v > 0) run(() => applySize(v)); });
            sizeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sizeIn.dispatchEvent(new Event('change')); restoreSel(); } });
        });
        fileIn.addEventListener('change', () => { const f = [...fileIn.files]; fileIn.value = ''; insertImages(f); });

        /* ---------- event editor ---------- */
        ed.addEventListener('input', () => { clearTimeout(hTimer); hTimer = setTimeout(record, 400); notify(); schedPage(); });
        ed.addEventListener('beforeinput', (e) => { if (e.inputType === 'historyUndo') { e.preventDefault(); goHist(-1); } else if (e.inputType === 'historyRedo') { e.preventDefault(); goHist(1); } else if (pend && e.inputType === 'insertText' && e.data && !e.isComposing && isCol()) { e.preventDefault(); typePending(e.data); } });
        ed.addEventListener('click', (e) => {
            const a = e.target.closest && e.target.closest('a');
            if (a && ed.contains(a) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openLink(a.getAttribute('href')); return; }
            const ti = e.target.closest && e.target.closest('.ne-toc-i');
            if (ti && ed.contains(ti) && (e.ctrlKey || e.metaKey)) {
                const hs = [...ed.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => !h.closest('.ne-toc')), tt = (ti.querySelector('.ne-toc-t') || ti).textContent.trim();
                let h = hs[+ti.dataset.h]; if (!h || hText(h) !== tt) h = hs.find(x => hText(x) === tt) || h;
                if (h) { e.preventDefault(); h.scrollIntoView({ block: 'center' }); placeCaret(h); return; }
            }
            if (e.target.tagName === 'IMG') showImgHandle(e.target); else hideImgHandle();
        });
        ed.addEventListener('mouseup', () => { if (painterOn && !sel().isCollapsed) setTimeout(pasteStyle, 0); });
        scroll.addEventListener('scroll', () => { if (selImg) showImgHandle(selImg); if (!flt.hidden) updateFloat(); });
        ed.addEventListener('paste', (e) => {
            const cd = e.clipboardData; if (!cd) return;
            const files = [...cd.files].filter(f => /^image\//.test(f.type));
            if (files.length) { e.preventDefault(); insertImages(files); return; }
            const html = cd.getData('text/html');
            if (html) { e.preventDefault(); const clean = sanitize(html); run(() => document.execCommand('insertHTML', false, clean)); }
        });
        ed.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
        ed.addEventListener('drop', (e) => {
            const files = [...(e.dataTransfer ? e.dataTransfer.files : [])].filter(f => /^image\//.test(f.type)); if (!files.length) return;
            e.preventDefault(); const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
            if (r) { const s = sel(); s.removeAllRanges(); s.addRange(r); saveSel(); } insertImages(files);
        });
        const ctrlKey = (e) => { ed.classList.toggle('ne-ctrl', e.ctrlKey || e.metaKey); };
        document.addEventListener('keydown', ctrlKey); document.addEventListener('keyup', ctrlKey);

        ed.addEventListener('keydown', (e) => {
            const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, s = e.shiftKey, al = e.altKey;
            if (c) e.stopPropagation();
            const hit = () => { e.preventDefault(); };
            if (e.key === 'Escape') { if (painterOn) endPainter(); closePop(); return; }
            if (c && !al && !s && (k === 'b' || k === 'i' || k === 'u')) { hit(); cmd(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline'); return; }
            if (c && !al && e.key === 'Enter') { hit(); pageBreak(); return; }
            if (!c && !al && e.key === ' ' && autoFormat()) { hit(); return; }
            if (c && al && (k === 't' || e.code === 'KeyT')) { hit(); insertToc(); return; }
            if (c && al && /^[0-6]$/.test(e.key)) { hit(); cmd('formatBlock', e.key === '0' ? '<p>' : '<h' + e.key + '>'); return; }
            if (c && !al) {
                if (k === 'z') { hit(); goHist(s ? 1 : -1); return; }
                if (k === 'y') { hit(); goHist(1); return; }
                if (k === 's') { hit(); record(); notify(); if (typeof forceSave === 'function') forceSave(); return; }
                if (!s) {
                    if (k === 'l') { hit(); cmd('justifyLeft'); return; } if (k === 'e') { hit(); cmd('justifyCenter'); return; }
                    if (k === 'r') { hit(); cmd('justifyRight'); return; } if (k === 'j') { hit(); cmd('justifyFull'); return; }
                    if (k === 'k') { hit(); linkPopup(q('link')); return; }
                    if (k === 'm') { hit(); indent(1); return; }
                    if (k === '1') { hit(); lineSpacing('1'); return; } if (k === '2') { hit(); lineSpacing('2'); return; } if (k === '5') { hit(); lineSpacing('1.5'); return; }
                    if (k === '=') { hit(); cmd('subscript'); return; }
                    if (k === ' ' || k === '\\') { hit(); clearFormat(); return; }
                    if (k === ']') { hit(); stepSize(1); return; } if (k === '[') { hit(); stepSize(-1); return; }
                } else {
                    if (k === 'l') { hit(); setList(false); return; } if (k === '7') { hit(); setList(true); return; }
                    if (k === 'x') { hit(); cmd('strikeThrough'); return; } if (k === 'm') { hit(); indent(-1); return; }
                    if (k === '>' || k === '.') { hit(); stepSize(1); return; } if (k === '<' || k === ',') { hit(); stepSize(-1); return; }
                    if (k === '=' || k === '+') { hit(); cmd('superscript'); return; }
                    if (k === 'c') { hit(); copyStyle(); return; } if (k === 'v') { hit(); pasteStyle(); return; }
                }
            }
            if (e.key === 'Tab') {
                hit(); const cell = closest('td,th');
                if (closest('li')) { indent(s ? -1 : 1); return; }
                if (cell) {
                    const t = cell.closest('table'), cells = [...t.querySelectorAll('td,th')], i = cells.indexOf(cell) + (s ? -1 : 1);
                    if (i >= cells.length) { tableOp('rowDown'); return; } if (i >= 0) placeCaret(cells[i]); return;
                }
                if (s) indent(-1); else if (!isCol() || atBlockStart()) indent(1); else run(() => document.execCommand('insertText', false, '\u2003'));
                return;
            }
            if (painterOn) return;
        });

        /* ================= HALAMAN A4: paginasi, zoom, toolbar seleksi, daftar isi ================= */
        const newPage = () => { const p = document.createElement('div'); p.className = 'ne-page'; p.style.padding = (mg.top * CM) + 'px ' + (mg.right * CM) + 'px ' + (mg.bottom * CM) + 'px ' + (mg.left * CM) + 'px'; return p; };

        function splitUnits(el, units, lim, isFirst) {
            const idx = units.findIndex(u => u.getBoundingClientRect().bottom > lim + 0.5);
            if (idx < 0) return null;
            if (idx === 0) return isFirst ? null : 'whole';
            const t = el.cloneNode(false); t.setAttribute('data-cont', '1'); t.removeAttribute('id');
            let dest = t;
            if (el.tagName === 'TABLE') { const cg = el.querySelector('colgroup'); if (cg) t.appendChild(cg.cloneNode(true)); dest = document.createElement('tbody'); t.appendChild(dest); }
            else if (el.tagName === 'OL') t.setAttribute('start', String((parseInt(el.getAttribute('start'), 10) || 1) + idx));
            units.slice(idx).forEach(u => dest.appendChild(u));
            return t;
        }
        function splitLines(el, lim, isFirst) {
            const keep = isFirst ? null : 'whole', nodes = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let nn;
            while ((nn = tw.nextNode())) if (nn.data.length) nodes.push(nn);
            if (!nodes.length) return keep;
            const starts = []; let tot = 0; nodes.forEach(x => { starts.push(tot); tot += x.data.length; });
            const loc = (g) => { let lo = 0, hi = nodes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= g) lo = m; else hi = m - 1; } return [nodes[lo], g - starts[lo]]; };
            const chr = (g) => { const [nd, o] = loc(g); return nd.data[o]; };
            const rg = document.createRange();
            const rectOf = (g) => {
                for (let k = g; k < tot && k < g + 60; k++) {
                    const [nd, o] = loc(k); if (/\s/.test(nd.data[o])) continue;
                    rg.setStart(nd, o); rg.setEnd(nd, o + 1); const rc = rg.getClientRects(); if (rc.length) return rc[0];
                }
                return null;
            };
            const over = (g) => { const rc = rectOf(g); return !!rc && rc.bottom > lim + 0.5; };
            let hiG = tot - 1; while (hiG > 0 && /\s/.test(chr(hiG))) hiG--;
            if (!over(hiG)) return keep;
            let lo = 0, hi = hiG;
            while (lo < hi) { const m = (lo + hi) >> 1; if (over(m)) hi = m; else lo = m + 1; }
            let g = lo; const cur = rectOf(g); if (!cur) return keep;
            while (g > 0) {
                let pg = g - 1; while (pg > 0 && /\s/.test(chr(pg))) pg--;
                const pr = rectOf(pg); if (!pr || pg >= g) break;
                if (pr.bottom > cur.top + 2 && pr.top < cur.bottom - 2) g = pg; else break;
            }
            if (g === 0) return keep;
            const [nd, o] = loc(g), r2 = document.createRange(); r2.setStart(nd, o); r2.setEndAfter(el.lastChild);
            const t = el.cloneNode(false); t.setAttribute('data-cont', '1'); t.removeAttribute('id'); t.appendChild(r2.extractContents());
            return t;
        }
        function splitBlock(el, lim, isFirst) {
            const T0 = el.tagName, keep = isFirst ? null : 'whole';
            if (T0 === 'TABLE') return splitUnits(el, [...el.rows], lim, isFirst);
            if (T0 === 'UL' || T0 === 'OL') return splitUnits(el, [...el.children].filter(c => c.tagName === 'LI'), lim, isFirst);
            if (/^H[1-6]$/.test(T0) || T0 === 'PRE' || T0 === 'HR') return keep;
            if ([...el.children].some(c => BLOCKISH.test(c.tagName))) return splitUnits(el, [...el.children], lim, isFirst);
            return splitLines(el, lim, isFirst);
        }
        function layout(blocks) {
            ed.textContent = '';
            const pages = []; let page = newPage(); ed.appendChild(page); pages.push(page);
            const queue = blocks.slice(); let guard = 0;
            while (queue.length && guard++ < 50000) {
                const el = queue.shift(); page.appendChild(el);
                if (el.classList && el.classList.contains('ne-pb') && queue.length) { page = newPage(); ed.appendChild(page); pages.push(page); continue; }
                const lim = page.getBoundingClientRect().top + (PH - mg.bottom * CM);
                if (el.getBoundingClientRect().bottom <= lim + 0.5) continue;
                const r = splitBlock(el, lim, page.children.length === 1);
                if (!r) continue;
                if (r === 'whole') { page.removeChild(el); queue.unshift(el); } else queue.unshift(r);
                const last = page.lastElementChild;
                if (last && /^H[1-6]$/.test(last.tagName) && page.children.length > 1) { page.removeChild(last); queue.unshift(last); }
                page = newPage(); ed.appendChild(page); pages.push(page);
            }
            while (pages.length > 1 && !pages[pages.length - 1].firstChild) ed.removeChild(pages.pop());
            return pages;
        }

        function markSel() {
            const s = sel(); if (!s.rangeCount || !inEd(s.anchorNode) || !inEd(s.focusNode)) return null;
            const r = s.getRangeAt(0), elOf = (n) => (n.nodeType === 1 ? n : n.parentElement);
            const a0 = elOf(r.startContainer), b0 = elOf(r.endContainer);
            if (!a0 || !b0 || !a0.closest('.ne-page') || !b0.closest('.ne-page')) return null;
            const mk = () => { const m = document.createElement('span'); m.className = 'ne-mk'; return m; };
            const a = mk(), b = r.collapsed ? null : mk();
            if (b) { const re = r.cloneRange(); re.collapse(false); re.insertNode(b); }
            const rs = r.cloneRange(); rs.collapse(true); rs.insertNode(a);
            return { a, b };
        }
        function unmarkSel(m) {
            if (!m || !m.a.isConnected) return;
            const r = document.createRange(), pa = m.a.parentNode, pb = m.b && m.b.parentNode;
            r.setStartBefore(m.a); if (m.b && m.b.isConnected) r.setEndAfter(m.b); else r.collapse(true);
            m.a.remove(); if (m.b) m.b.remove();
            try { pa.normalize(); if (pb) pb.normalize(); } catch (_) { /* abaikan */ }
            const s = sel(); s.removeAllRanges(); s.addRange(r); sr = r.cloneRange();
        }

        /* daftar isi */
        function tocInner(ent) {
            const head = '<p class="ne-toc-h" style="font-size:22px;font-weight:700">' + esc(T('Daftar Isi')) + '</p>';
            if (!ent.length) return head + '<p class="ne-toc-i"><span class="ne-toc-t">' + esc(T('(Belum ada judul. Pakai Judul 1–6)')) + '</span></p>';
            return head + ent.map(e => `<p class="ne-toc-i" data-h="${e.i}" style="margin-left:${(e.l - 1) * 24}px"><span class="ne-toc-t">${esc(e.t)}</span><span class="ne-toc-d">&nbsp;</span><span class="ne-toc-n">${e.pg}</span></p>`).join('');
        }
        function tocUpdate(pages, force) {
            if (!ed.querySelector('.ne-toc')) return null;
            const ent = [...ed.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h, i) => ({ h, i })).filter(x => !x.h.closest('.ne-toc'))
                .map(x => ({ l: +x.h.tagName[1], t: hText(x.h), pg: pages.indexOf(x.h.closest('.ne-page')) + 1, i: x.i })).filter(x => x.t);
            const sig = ent.map(x => x.l + '|' + x.t + '|' + x.pg).join('\n');
            if (!force && sig === tocSig) return null;
            const fe = focusEl(); if (!force && fe && fe.closest('.ne-toc')) return null;
            const mb = merge(flatBlocks(ed)), toc = mb.find(b => b.classList && b.classList.contains('ne-toc'));
            if (!toc) return null;
            toc.innerHTML = tocInner(ent);
            tocSig = sig; return mb;
        }
        function insertToc() {
            restoreSel(); tocSig = '';
            if (ed.querySelector('.ne-toc')) { paginate(true); commit(); return; }
            let top = focusEl();
            while (top && top.parentElement && top.parentElement !== ed && !top.parentElement.classList.contains('ne-page')) top = top.parentElement;
            const toc = document.createElement('div'); toc.className = 'ne-toc'; toc.innerHTML = tocInner([]);
            const spare = document.createElement('p'); spare.innerHTML = '<br>';
            if (top && top !== ed && top.nodeType === 1) {
                const empty = top.tagName === 'P' && !top.textContent.trim() && !top.querySelector('img,table');
                if (empty) top.replaceWith(toc, spare); else top.after(toc, spare);
            } else { const f = ed.querySelector('.ne-page'); if (f) f.prepend(toc, spare); else ed.prepend(toc, spare); }
            placeCaret(spare); paginate(true); commit();
        }

        function paginate(forceToc) {
            if (!alive || paging) return;
            clearTimeout(pT);
            if (!scroll.clientHeight || !ed.isConnected) { needPage = true; return; }
            needPage = false; paging = true;
            const pb = pageIdx(), st = scroll.scrollTop, sl = scroll.scrollLeft, mk = markSel(), tf = ed.style.transform;
            ed.style.transform = 'none';
            try {
                let blocks = merge(flatBlocks(ed));
                blocks.forEach(b => { if (b.tagName === 'TABLE') clampTable(b); else if (b.querySelectorAll) b.querySelectorAll('table').forEach(clampTable); });
                if (!blocks.length) { const p = document.createElement('p'); p.innerHTML = '<br>'; blocks = [p]; }
                let pages = layout(blocks);
                for (let i = 0; i < 3; i++) { const r = tocUpdate(pages, forceToc && i === 0); if (!r) break; pages = layout(r); }
                pageCount = pages.length;
            } catch (err) { console.error('[documents] paginasi gagal:', err); }
            ed.style.transform = tf;
            try { unmarkSel(mk); } catch (_) { /* abaikan */ }
            paging = false;
            applyZoom(false); scroll.scrollTop = st; scroll.scrollLeft = sl; updateStats(); const pa = pageIdx(); if (jump) { jump = false; jumpToCaret('top'); } else if (pb && pa && pa !== pb) jumpToCaret(pa > pb ? 'top' : 'view');
        }
        function schedPage() { clearTimeout(pT); pT = setTimeout(() => paginate(), 140); }

        function atBlockStart() {
            const s = sel(); if (!s.rangeCount || !s.isCollapsed) return false;
            const r = s.getRangeAt(0), b = closest('p,h1,h2,h3,h4,h5,h6,blockquote'); if (!b) return false;
            const x = document.createRange(); x.selectNodeContents(b); x.setEnd(r.startContainer, r.startOffset); return !x.toString().length;
        }
        function autoFormat() {
            const s = sel(); if (!s.rangeCount || !s.isCollapsed || !inEd(s.anchorNode)) return false;
            const b = closest('p'); if (!b || closest('li') || closest('.ne-toc')) return false;
            const r = s.getRangeAt(0), x = document.createRange(); x.selectNodeContents(b); x.setEnd(r.startContainer, r.startOffset);
            const tx = x.toString(); if (!tx || tx.length > 6) return false;
            let m, sp;
            if ((m = /^(#{1,6})$/.exec(tx))) sp = { h: m[1].length };
            else if (/^[*•]$/.test(tx)) sp = { ul: 'disc' };
            else if (tx === '-') sp = { ul: '"- "' };
            else if ((m = /^(\d{1,3})[.)]$/.exec(tx))) sp = { ol: 'decimal', start: +m[1] };
            else if (/^[iI][.)]$/.test(tx)) sp = { ol: tx[0] === 'i' ? 'lower-roman' : 'upper-roman' };
            else if (/^[a-z][.)]$/.test(tx)) sp = { ol: 'lower-alpha' };
            else if (/^[A-Z][.)]$/.test(tx)) sp = { ol: 'upper-alpha' };
            else return false;
            const sc0 = r.startContainer, so0 = r.startOffset;
            run(() => {
                const rr = document.createRange(); rr.selectNodeContents(b); rr.setEnd(sc0, so0);
                const ss = sel(); ss.removeAllRanges(); ss.addRange(rr); document.execCommand('delete');
                if (sp.h) { document.execCommand('formatBlock', false, '<h' + sp.h + '>'); return; }
                document.execCommand(sp.ol ? 'insertOrderedList' : 'insertUnorderedList');
                const l = closest('ol,ul'); if (!l) return;
                const type = sp.ol || sp.ul; if (type !== 'decimal' && type !== 'disc') l.style.listStyleType = type;
                if (sp.start > 1) l.setAttribute('start', String(sp.start));
            });
            return true;
        }
        function pageIdx() { const e = focusEl(), pg = e && e.closest('.ne-page'); return pg ? [...ed.children].indexOf(pg) + 1 : 0; }
        function jumpToCaret(mode) {
            const e = focusEl(), pg = e && e.closest('.ne-page'); if (!pg) return;
            const sr0 = scroll.getBoundingClientRect(); let y = pg.getBoundingClientRect().top - sr0.top + scroll.scrollTop - 12;
            if (mode === 'view') { const s = sel(); let rc = s.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null; if (!rc || (!rc.height && !rc.width)) rc = e.getBoundingClientRect(); if (rc.top >= sr0.top + 40 && rc.bottom <= sr0.bottom - 40) return; y = rc.top - sr0.top + scroll.scrollTop - scroll.clientHeight / 2; }
            scroll.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        }
        function pageBreak() {
            jump = true;
            run(() => {
                let top = focusEl(); while (top && top.parentElement && top.parentElement !== ed && !top.parentElement.classList.contains('ne-page')) top = top.parentElement;
                if (!top || top === ed) return;
                const mk = document.createElement('p'); mk.className = 'ne-pb'; mk.innerHTML = '<br>';
                if (/^(UL|OL|TABLE)$/.test(top.tagName)) { const nx = document.createElement('p'); nx.innerHTML = '<br>'; top.after(mk, nx); placeCaret(nx); return; }
                document.execCommand('insertParagraph');
                let nb = focusEl(); while (nb && nb.parentElement && nb.parentElement !== ed && !nb.parentElement.classList.contains('ne-page')) nb = nb.parentElement;
                if (nb && nb !== ed) nb.before(mk);
            });
        }
        function updateStats() {
            let w = 0, l = 0, c = 0;
            ed.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,pre,div').forEach(b => {
                if (b.classList.contains('ne-page') || b.classList.contains('ne-pb') || b.querySelector('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,pre,div,table')) return;
                const tx = b.querySelector('br') ? hText(b) : b.textContent, wd = tx.match(/\S+/g);
                w += wd ? wd.length : 0; c += tx.length;
                const cs = getComputedStyle(b), fs = parseFloat(cs.fontSize) || 14, lh = parseFloat(cs.lineHeight) || fs * 1.25;
                const h = b.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
                l += Math.max(1, Math.round(h / lh));
            });
            sc = { w, l, c }; updatePg();
        }

        function setMargins(m, key) {
            mg = normMargins(m, key);
            if (opts.onMargins) opts.onMargins({ ...mg });
            paginate();
            return mg;
        }
        function marginsPop(anchor) {
            saveSel();
            const KEYS = [['top', 'Atas'], ['bottom', 'Bawah'], ['left', 'Kiri'], ['right', 'Kanan']];
            const PRE = [['Normal', 2.54, 2.54], ['Sempit', 1.27, 1.27], ['Sedang', 2.54, 1.91], ['Lebar', 2.54, 5.08]];
            const box = document.createElement('div'); box.className = 'ne-mgbox';
            box.innerHTML = '<div class="ne-mg-title">Margin halaman</div>' +
                '<div class="ne-mg-presets">' + PRE.map((x, i) => `<button type="button" data-p="${i}">${x[0]}</button>`).join('') + '</div>' +
                '<div class="ne-mg-main"><div class="ne-mg-fields">' + KEYS.map(([k, l]) => `<label><span>${l}</span><span class="ne-mg-f"><input type="number" data-k="${k}" min="0" max="28" step="0.1" inputmode="decimal"><em>cm</em></span></label>`).join('') + '</div>' +
                '<div class="ne-mg-prev"><div class="ne-mg-paper"><div class="ne-mg-body"></div></div></div></div>' +
                '<div class="ne-mg-acts"><button type="button" data-g="def">Default</button><button type="button" data-g="ok">OK</button></div>';
            const inp = {}; box.querySelectorAll('input[data-k]').forEach(i => { inp[i.dataset.k] = i; });
            const prev = box.querySelector('.ne-mg-body'), defBtn = box.querySelector('[data-g="def"]');
            const eq = (a, b) => KEYS.every(([k]) => Math.abs(a[k] - b[k]) < 0.005);
            const presetOf = (i) => ({ top: PRE[i][1], bottom: PRE[i][1], left: PRE[i][2], right: PRE[i][2] });
            function sync(force) {
                KEYS.forEach(([k]) => { if (force || document.activeElement !== inp[k]) inp[k].value = String(Math.round(mg[k] * 100) / 100); });
                prev.style.cssText = 'top:' + (mg.top / PH_CM * 100) + '%;bottom:' + (mg.bottom / PH_CM * 100) + '%;left:' + (mg.left / PW_CM * 100) + '%;right:' + (mg.right / PW_CM * 100) + '%';
                box.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', eq(mg, presetOf(+b.dataset.p))));
                defBtn.disabled = eq(mg, MG_DEF);
            }
            box.addEventListener('change', (e) => { const i = e.target.closest && e.target.closest('input[data-k]'); if (!i) return; const m = { ...mg }; m[i.dataset.k] = i.value; setMargins(m, i.dataset.k); sync(true); });
            box.addEventListener('input', (e) => {
                const i = e.target.closest && e.target.closest('input[data-k]'); if (!i || i.value === '' || !isFinite(parseFloat(i.value))) return;
                if (e.inputType && e.inputType !== 'insertReplacementText') return;
                const m = { ...mg }; m[i.dataset.k] = i.value; setMargins(m, i.dataset.k); sync(false);
            });
            box.addEventListener('keydown', (e) => {
                e.stopPropagation();
                if (e.key === 'Enter') { e.preventDefault(); if (e.target.tagName === 'INPUT') e.target.blur(); else if (e.target.tagName !== 'BUTTON') closePop(); else e.target.click(); }
                else if (e.key === 'Escape') { e.preventDefault(); closePop(); restoreSel(); }
            });
            box.addEventListener('click', (e) => {
                const b = e.target.closest('button'); if (!b) return;
                if (b.dataset.p != null) { setMargins(presetOf(+b.dataset.p)); sync(true); }
                else if (b.dataset.g === 'def') { setMargins({ ...MG_DEF }); sync(true); }
                else if (b.dataset.g === 'ok') { closePop(); restoreSel(); }
            });
            openPop(anchor, box, 'ne-pop-mg'); sync(true);
        }

        /* zoom */
        function applyZoom(keep) {
            if (!scroll.clientWidth) return;
            const avail = Math.max(160, scroll.clientWidth - 24);
            if (fit) zoom = Math.min(1, avail / PW);
            zoom = Math.max(ZMIN, Math.min(ZMAX, zoom)); ZSTATE.zoom = zoom; ZSTATE.fit = fit;
            const cols = zoom >= TILE_BELOW ? 1 : Math.max(1, Math.min(10, Math.floor((avail / zoom + GAP) / (PW + GAP))));
            const ratio = zoomer.offsetHeight ? (scroll.scrollTop + scroll.clientHeight / 2) / zoomer.offsetHeight : 0;
            ed.style.width = (cols * PW + (cols - 1) * GAP) + 'px';
            ed.style.transform = 'scale(' + zoom + ')';
            zoomer.style.width = Math.round(ed.offsetWidth * zoom) + 'px';
            zoomer.style.height = Math.round(ed.offsetHeight * zoom) + 'px';
            if (keep) scroll.scrollTop = Math.max(0, ratio * zoomer.offsetHeight - scroll.clientHeight / 2);
            const zr = host.querySelector('.ne-zr'), zl = host.querySelector('.ne-zl'), zf = q('zfit');
            if (zr) zr.value = Math.round(zoom * 100);
            if (zl) zl.textContent = Math.round(zoom * 100) + '%';
            if (zf) zf.classList.toggle('on', fit);
            if (!flt.hidden) updateFloat();
        }
        function setZoom(z, f) { fit = !!f; if (!f) zoom = Math.round(z * 100) / 100; applyZoom(true); }
        function updatePg() {
            const el = host.querySelector('.ne-pg'); if (!el) return;
            const e = focusEl(), pg = e && e.closest('.ne-page'), i = pg ? [...ed.children].indexOf(pg) + 1 : 1;
            el.textContent = T('Hal {0} / {1}', Math.max(1, i), ed.children.length || 1);
            const se = host.querySelector('.ne-stats'); if (se) se.textContent = T('{0} kata', sc.w) + ' · ' + T('{0} baris', sc.l) + ' · ' + T('{0} karakter', sc.c);
        }
        scroll.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), false); }, { passive: false });
        host.querySelector('.ne-zr').addEventListener('input', (e) => setZoom(+e.target.value / 100, false));
        const ro = new ResizeObserver(() => { if (!alive) return; if (needPage && scroll.clientHeight) { paginate(); return; } if (fit) applyZoom(true); });
        ro.observe(scroll);
        document.addEventListener('i18n:changed', updatePg);

        let mouseDown = false, fT = 0;
        const hideFloat = () => { flt.hidden = true; };
        function updateFloat() {
            if (!alive) return; const s = sel();
            const keep = (pop && pop.isConnected) || flt.contains(document.activeElement);
            if (!s.rangeCount || !inEd(s.anchorNode) || !inEd(s.focusNode) || s.isCollapsed || mouseDown || painterOn || paging) { if (!keep) hideFloat(); return; }
            const rr = s.getRangeAt(0).getBoundingClientRect(), scr = scroll.getBoundingClientRect();
            if ((!rr.width && !rr.height) || rr.bottom < scr.top || rr.top > scr.bottom) { if (!keep) hideFloat(); return; }
            const wr = wrap.getBoundingClientRect(); flt.hidden = false;
            const fw = flt.offsetWidth, fh = flt.offsetHeight;
            const left = Math.max(6, Math.min(wr.width - fw - 6, rr.left + rr.width / 2 - wr.left - fw / 2));
            let top = rr.top - wr.top - fh - 10; if (top < 6) top = rr.bottom - wr.top + 10;
            flt.style.left = left + 'px'; flt.style.top = top + 'px';
        }
        const schedFloat = () => { clearTimeout(fT); fT = setTimeout(updateFloat, 30); };
        const onDocUp = () => { if (mouseDown) { mouseDown = false; schedFloat(); } };
        document.addEventListener('mouseup', onDocUp);
        ed.addEventListener('mousedown', () => { mouseDown = true; hideFloat(); });
        ed.addEventListener('keyup', schedFloat);

        let rf = 0;
        function refresh() { if (!rf) rf = requestAnimationFrame(() => { rf = 0; updateState(); }); }
        function setOn(a, on) { host.querySelectorAll(`[data-a="${a}"]`).forEach(b => b.classList.toggle('on', !!on)); }
        function updateState() {
            if (!alive || !document.contains(ed)) return; const s = sel(); if (!s.rangeCount || !inEd(s.anchorNode)) return;
            [['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline'], ['strike', 'strikeThrough'], ['sub', 'subscript'], ['sup', 'superscript'], ['left', 'justifyLeft'], ['center', 'justifyCenter'], ['right', 'justifyRight'], ['justify', 'justifyFull']]
                .forEach(([a, c]) => { try { setOn(a, document.queryCommandState(c)); } catch (_) { /* abaikan */ } });
            if (pend) [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's'], ['sub', 'sub'], ['sup', 'sup']].forEach(([a, k]) => { if (pend[k] !== undefined) setOn(a, pend[k]); });
            const e = focusEl(), blk = e && e.closest('h1,h2,h3,h4,h5,h6,p,div,li');
            const tag = blk && /^H[1-6]$/.test(blk.tagName) ? blk.tagName.toLowerCase() : 'p';
            host.querySelectorAll('.ne-block-l').forEach(l => { l.textContent = BLOCKS.find(b => b[0] === tag)[1]; l.dataset.t = tag; });
            host.querySelectorAll('.ne-size').forEach(si => { if (document.activeElement !== si) si.value = curSize(); });
            const li = closest('ol,ul'); setOn('ul', li && li.tagName === 'UL'); setOn('ol', li && li.tagName === 'OL');
            host.querySelector('.ne-ttools').hidden = !closest('td,th'); updatePg();
        }
        const onSel = () => { if (!alive || paging) return; if (pend) { const o = getOffsets(); if (!o || o.s !== o.e || o.s !== pendOff) pend = null; } saveSel(); refresh(); schedFloat(); };
        document.addEventListener('selectionchange', onSel);
        const onDocDown = (e) => { if (pop && !pop.contains(e.target) && !(popFor && popFor.contains(e.target))) closePop(); };
        document.addEventListener('mousedown', onDocDown);

        record();
        applyZoom(false); paginate(); requestAnimationFrame(() => { if (alive) paginate(); });
        return {
            getHtml, focus: () => ed.focus(), el: ed,
            setPreview(on) { host.classList.toggle('ne-preview', !!on); ed.contentEditable = on ? 'false' : 'true'; if (on) { try { closePop(); } catch (_) { /* abaikan */ } const s0 = sel(); if (s0 && s0.removeAllRanges) s0.removeAllRanges(); } }, setMargins: (m) => setMargins(m), getMargins: () => ({ ...mg }),
            destroy() { alive = false; closePop(); clearTimeout(pT); clearTimeout(fT); ro.disconnect(); document.removeEventListener('mouseup', onDocUp); document.removeEventListener('i18n:changed', updatePg); document.removeEventListener('selectionchange', onSel); document.removeEventListener('mousedown', onDocDown); document.removeEventListener('keydown', ctrlKey); document.removeEventListener('keyup', ctrlKey); clearTimeout(nTimer); clearTimeout(hTimer); }
        };
    }

    const PW = 794, PH = 1123, M = 96, GAP = 24;
    const ZMIN = 0.25, ZMAX = 3, TILE_BELOW = 0.6;
    const CM = 96 / 2.54, PW_CM = 21, PH_CM = 29.7, MG_MIN_BODY = 2;
    const MG_DEF = { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 };
    function normMargins(m, key) {
        const o = {}, r2 = (v) => Math.round(v * 100) / 100;
        ['top', 'right', 'bottom', 'left'].forEach(k => { const v = m ? parseFloat(String(m[k]).replace(',', '.')) : NaN; o[k] = isFinite(v) ? Math.max(0, r2(v)) : MG_DEF[k]; });
        const fix = (a, b, total) => {
            const room = total - MG_MIN_BODY; if (o[a] + o[b] <= room) return;
            const k = (key === a || key === b) ? key : b, other = k === a ? b : a;
            o[k] = Math.max(0, r2(room - o[other]));
            if (o[a] + o[b] > room) { o[a] = o[b] = r2(room / 2); }
        };
        fix('left', 'right', PW_CM); fix('top', 'bottom', PH_CM);
        return o;
    }
    const ZSTATE = { fit: true, zoom: 1 };
    const T = (s, ...a) => (window.I18N ? window.I18N.t(s, ...a) : String(s).replace(/\{(\d+)\}/g, (_, k) => (a[k] == null ? '' : a[k])));
    const BLOCK_RE = /^(P|DIV|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|HR)$/;
    const BLOCKISH = /^(P|DIV|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE)$/;

    function flatBlocks(root) {
        const out = [];
        const push = (n, first) => {
            let el = n;
            if (n.nodeType === 3) { if (!n.data.trim()) return false; el = document.createElement('p'); el.appendChild(n); }
            else if (n.nodeType !== 1) return false;
            else if (!BLOCK_RE.test(n.tagName)) { el = document.createElement('p'); el.appendChild(n); }
            out.push({ el, first }); return true;
        };
        [...root.childNodes].forEach(c => {
            if (c.nodeType === 1 && c.classList.contains('ne-page')) { let first = true; [...c.childNodes].forEach(n => { if (push(n, first)) first = false; }); }
            else push(c, false);
        });
        return out;
    }
    function joinInto(a, b) {
        if (a.tagName === 'TABLE') { const tb = a.tBodies[a.tBodies.length - 1] || a; [...b.rows].forEach(r => tb.appendChild(r)); }
        else while (b.firstChild) a.appendChild(b.firstChild);
    }
    function merge(list) {
        const res = [];
        list.forEach(({ el, first }) => {
            const prev = res[res.length - 1];
            if (el.hasAttribute('data-cont')) {
                el.removeAttribute('data-cont');
                if (first && prev && prev.tagName === el.tagName) { joinInto(prev, el); prev.normalize(); return; }
            }
            res.push(el);
        });
        return res;
    }

    const svg = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    const IC = {
        undo: svg('M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'), redo: svg('m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3'),
        outdent: svg('M3 6h18M11 12h10M3 18h18M7 9l-3 3 3 3'), indent: svg('M3 6h18M11 12h10M3 18h18M4 9l3 3-3 3'),
        spacing: svg('M8 4v16M5 7l3-3 3 3M5 17l3 3 3-3M14 7h7M14 12h7M14 17h7'),
        ul: svg('M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01'),
        ol: svg('M10 6h11M10 12h11M10 18h11M4 4.5 5.5 4v4M3.5 14.5c.4-1.3 3-1.2 3 .3 0 1.2-3 1.8-3 3.2h3'),
        link: svg('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
        image: svg('M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01'), table: svg('M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14'),
        toc: svg('M3 5h18M3 10h13M3 15h18M3 20h13M19 8l2 2-2 2'),
        margins: svg('M5 3h14v18H5zM9 7h6v10H9z'),
        painter: svg('M14 4l6 6-8 8-6-6zM6 12c-2 .5-3 2-3 4 0 2-1 3-1 4 3 .5 6-1 6-4'), clear: svg('M7 21h13M5.5 14 14 5.5l5 5L11 19H8zM10 9l5 5')
    };
    const BTN = (a, label, title, cls) => `<button type="button" data-a="${a}" title="${title}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
    const ALN = (a, d, t) => BTN(a, `<svg viewBox="0 0 16 16" width="16" height="16"><path d="${d}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>`, t);
    const SIZEIN = '<input class="ne-size" type="text" inputmode="numeric" value="14" title="Ukuran font (px)">';
    const SEP = '<i class="ne-sep"></i>';
    const grp = (...x) => '<div class="ne-grp">' + x.join('') + '</div>';

    function toolbarHtml() {
        return `<div class="ne-bar">
  <div class="ne-row">
    ${grp(BTN('undo', IC.undo, 'Urungkan (Ctrl+Z)'), BTN('redo', IC.redo, 'Ulangi (Ctrl+Y)'))}
    ${grp(BTN('block', '<span class="ne-block-l">Paragraf</span> ▾', 'Gaya paragraf (Ctrl+Alt+1…6)', 'wide'))}
    ${grp(BTN('szdn', 'A−', 'Perkecil font (Ctrl+Shift+&lt;)'), SIZEIN, BTN('szup', 'A+', 'Perbesar font (Ctrl+Shift+&gt;)'))}
    ${grp(BTN('bold', '<b>B</b>', 'Tebal (Ctrl+B)'), BTN('italic', '<i>I</i>', 'Miring (Ctrl+I)'), BTN('underline', '<u>U</u>', 'Garis bawah (Ctrl+U)'), BTN('strike', '<s>S</s>', 'Coret (Ctrl+Shift+X)'), BTN('sub', 'x<sub>2</sub>', 'Subskrip (Ctrl+=)'), BTN('sup', 'x<sup>2</sup>', 'Superskrip (Ctrl+Shift+=)'))}
    ${grp(BTN('color', '<span class="ne-a">A</span>', 'Warna teks'), BTN('hilite', '<span class="ne-hl">ab</span>', 'Warna highlight'), BTN('clear', IC.clear, 'Hapus format (Ctrl+Spasi)'), BTN('painter', IC.painter, 'Salin / tempel gaya (Ctrl+Shift+C / V)'))}
  </div>
  <div class="ne-row">
    ${grp(ALN('left', 'M2 3h12M2 7h8M2 11h12M2 15h6', 'Rata kiri (Ctrl+L)'), ALN('center', 'M2 3h12M4 7h8M2 11h12M5 15h6', 'Rata tengah (Ctrl+E)'), ALN('right', 'M2 3h12M6 7h8M2 11h12M8 15h6', 'Rata kanan (Ctrl+R)'), ALN('justify', 'M2 3h12M2 7h12M2 11h12M2 15h12', 'Rata kiri-kanan (Ctrl+J)'))}
    ${grp(BTN('outdent', IC.outdent, 'Kurangi indent (Ctrl+Shift+M)'), BTN('indent', IC.indent, 'Tambah indent (Ctrl+M)'), BTN('spacing', IC.spacing, 'Jarak antar baris'))}
    ${grp(BTN('ul', IC.ul, 'Daftar bullet (Ctrl+Shift+L)'), BTN('ulmenu', '▾', 'Tipe bullet', 'mini'), BTN('ol', IC.ol, 'Daftar angka (Ctrl+Shift+7)'), BTN('olmenu', '▾', 'Tipe penomoran', 'mini'))}
    ${grp(BTN('link', IC.link, 'Sisipkan link (Ctrl+K)'), BTN('image', IC.image, 'Sisipkan gambar'), BTN('table', IC.table, 'Sisipkan tabel'), BTN('toc', IC.toc, 'Daftar isi (Ctrl+Alt+T)'), BTN('margins', IC.margins + ' Margin ▾', 'Margin halaman (atas, bawah, kiri, kanan)', 'wide'))}
  </div>
  <div class="ne-row ne-ttools" hidden>
    <span class="ne-tt">Tabel</span>${grp(BTN('t:rowUp', '＋ Baris ↑', 'Tambah baris di atas'), BTN('t:rowDown', '＋ Baris ↓', 'Tambah baris di bawah'), BTN('t:colLeft', '＋ Kolom ←', 'Tambah kolom di kiri'), BTN('t:colRight', '＋ Kolom →', 'Tambah kolom di kanan'), BTN('t:delRow', '− Baris', 'Hapus baris'), BTN('t:delCol', '− Kolom', 'Hapus kolom'), BTN('t:delTable', '🗑 Tabel', 'Hapus tabel', 'danger'))}
  </div>
</div>`;
    }
    function floatHtml() {
        return BTN('block', '<span class="ne-block-l">Paragraf</span> ▾', 'Gaya paragraf (Ctrl+Alt+1…6)', 'wide') + SEP +
            BTN('szdn', 'A−', 'Perkecil font (Ctrl+Shift+&lt;)') + SIZEIN + BTN('szup', 'A+', 'Perbesar font (Ctrl+Shift+&gt;)') + SEP +
            BTN('bold', '<b>B</b>', 'Tebal (Ctrl+B)') + BTN('italic', '<i>I</i>', 'Miring (Ctrl+I)') + BTN('underline', '<u>U</u>', 'Garis bawah (Ctrl+U)') + BTN('strike', '<s>S</s>', 'Coret (Ctrl+Shift+X)') + SEP +
            BTN('color', '<span class="ne-a">A</span>', 'Warna teks') + BTN('hilite', '<span class="ne-hl">ab</span>', 'Warna highlight') + SEP +
            ALN('left', 'M2 3h12M2 7h8M2 11h12M2 15h6', 'Rata kiri (Ctrl+L)') + ALN('center', 'M2 3h12M4 7h8M2 11h12M5 15h6', 'Rata tengah (Ctrl+E)') + ALN('right', 'M2 3h12M6 7h8M2 11h12M8 15h6', 'Rata kanan (Ctrl+R)') + SEP +
            BTN('ul', IC.ul, 'Daftar bullet (Ctrl+Shift+L)') + BTN('ol', IC.ol, 'Daftar angka (Ctrl+Shift+7)') + BTN('link', IC.link, 'Sisipkan link (Ctrl+K)') + BTN('clear', IC.clear, 'Hapus format (Ctrl+Spasi)');
    }
    function zoombarHtml() {
        return '<div class="ne-zoombar"><span class="ne-pg">Hal 1 / 1</span><i class="ne-fsep"></i><span class="ne-stats"></span><span class="ne-zsp"></span>' + BTN('zout', '−', 'Zoom keluar') +
            '<input class="ne-zr" type="range" min="25" max="300" step="5" value="100" title="Zoom">' + BTN('zin', '+', 'Zoom masuk') +
            BTN('z100', '<span class="ne-zl">100%</span>', 'Ukuran asli (100%)', 'zl-btn') + BTN('zfit', '⤢', 'Pas lebar halaman') + '</div>';
    }

    return { mount, sanitize, openLink, esc };
})();

/* ################################################################
   >>> BAGIAN: notes-export.js
   ################################################################ */
const NX = (() => {
    'use strict';
    const X = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const hexOf = (c) => { if (!c) return null; const m = /^#([0-9a-f]{6})$/i.exec(c.trim()) || null; if (m) return '#' + m[1].toLowerCase(); const r = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c); if (!r || (r[4] !== undefined && +r[4] === 0)) return null; return '#' + [r[1], r[2], r[3]].map(v => (+v).toString(16).padStart(2, '0')).join(''); };
    const safeName = (s) => (String(s || 'catatan').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'catatan').slice(0, 80);
    const t = (s, ...a) => (window.I18N ? window.I18N.t(s, ...a) : s.replace(/\{(\d+)\}/g, (_, i) => a[i]));
    const status = (m) => { try { if (typeof updateStatus === 'function') updateStatus(m); } catch (_) { /* abaikan */ } };

    /* ---------------- ZIP (store) ---------------- */
    const CRC = (() => { const tb = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tb[i] = c >>> 0; } return tb; })();
    const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    function zip(files, mime) {
        const enc = new TextEncoder(), parts = [], central = []; let off = 0;
        files.forEach(f => {
            const nm = enc.encode(f.name), d = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(d), sz = d.length;
            const lh = new DataView(new ArrayBuffer(30));
            lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(12, 0x21, true);
            lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
            parts.push(new Uint8Array(lh.buffer), nm, d);
            const ch = new DataView(new ArrayBuffer(46));
            ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(14, 0x21, true);
            ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
            central.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + sz;
        });
        const cd = central.reduce((a, c) => a + c.length, 0), end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cd, true); end.setUint32(16, off, true);
        return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: mime });
    }
    function dataUri(src) {
        const m = /^data:(image\/[\w+.-]+);base64,([\s\S]*)$/.exec(src || ''); if (!m) return null;
        const bin = atob(m[2].replace(/\s/g, '')), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        return { mime: m[1], ext: ({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[m[1]] || m[1].split('/')[1]).replace(/[^a-z0-9]/g, ''), data: u };
    }

    /* ---------------- HTML -> IR (blok & run) ---------------- */
    async function parse(html, md) {
        const clean = NE.sanitize(html), doc = new DOMParser().parseFromString('<body>' + clean, 'text/html'), dims = new Map();
        if (md) mdToc(doc.body);
        await Promise.all([...doc.querySelectorAll('img')].map(img => new Promise(res => { const i = new Image(); i.onload = () => { dims.set(img, { w: i.naturalWidth, h: i.naturalHeight }); res(); }; i.onerror = () => res(); i.src = img.getAttribute('src'); })));
        return buildIR(doc.body, dims);
    }
    function mdToc(body) {
        const hs = [...body.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => !h.closest('.ne-toc')), seen = new Map();
        const slugs = hs.map(h => {
            const c = h.cloneNode(true); c.querySelectorAll('br').forEach(b => b.replaceWith(' '));
            const tx = c.textContent.replace(/\s+/g, ' ').trim(); if (!tx) return '';
            const s = tx.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').trim().replace(/\s/g, '-'), n = seen.get(s) || 0; seen.set(s, n + 1);
            return n ? s + '-' + n : s;
        });
        body.querySelectorAll('.ne-toc').forEach(toc => {
            const doc = toc.ownerDocument, items = [...toc.querySelectorAll('.ne-toc-i[data-h]')], head = toc.querySelector('.ne-toc-h'), out = [];
            if (head) { const p = doc.createElement('p'), b = doc.createElement('b'); b.textContent = head.textContent.trim(); p.appendChild(b); out.push(p); }
            if (items.length) {
                const root = doc.createElement('ul'), stack = [{ ul: root, l: 0 }];
                items.forEach(it => {
                    const lv = Math.round((parseFloat(it.style.marginLeft) || 0) / 24) + 1, tx = (it.querySelector('.ne-toc-t') || it).textContent.trim(), sg = slugs[+it.getAttribute('data-h')];
                    while (stack.length > 1 && stack[stack.length - 1].l > lv) stack.pop();
                    let top = stack[stack.length - 1];
                    if (top.l === 0) top.l = lv;
                    else if (lv > top.l && top.ul.lastElementChild) { const nu = doc.createElement('ul'); top.ul.lastElementChild.appendChild(nu); top = { ul: nu, l: lv }; stack.push(top); }
                    const li = doc.createElement('li');
                    if (sg) { const a = doc.createElement('a'); a.setAttribute('href', '#' + sg); a.textContent = tx; li.appendChild(a); } else li.textContent = tx;
                    top.ul.appendChild(li);
                });
                out.push(root);
            }
            toc.replaceWith(...out);
        });
    }
    const BLOCK = /^(P|DIV|H[1-6]|BLOCKQUOTE|PRE|UL|OL|TABLE|HR)$/;
    const normAlign = (a) => (['center', 'right', 'justify'].includes(a) ? a : '');
    function buildIR(body, dims) {
        let seq = 0, hc = 0;
        function tocIR(toc) {
            const head = toc.querySelector('.ne-toc-h');
            return { type: 'toc', title: head ? head.textContent.trim() : 'Daftar Isi', items: [...toc.querySelectorAll('.ne-toc-i')].map(it => {
                const tt = it.querySelector('.ne-toc-t'), pg = it.querySelector('.ne-toc-n');
                return { h: it.hasAttribute('data-h') ? +it.getAttribute('data-h') : -1, l: Math.max(1, Math.min(6, Math.round((parseFloat(it.style.marginLeft) || 0) / 24) + 1)), t: (tt || it).textContent.trim(), pg: pg ? pg.textContent.trim() : '' };
            }) };
        }
        const propsOf = (el, p) => {
            const q = { ...p }, T = el.tagName, st = el.style || {};
            if (T === 'B' || T === 'STRONG') q.b = true; if (T === 'I' || T === 'EM') q.i = true; if (T === 'U') q.u = true;
            if (T === 'S' || T === 'STRIKE' || T === 'DEL') q.s = true; if (T === 'SUB') q.sub = true; if (T === 'SUP') q.sup = true;
            if (T === 'A') q.href = el.getAttribute('href');
            if (T === 'FONT' && el.getAttribute('color')) q.color = hexOf(el.getAttribute('color'));
            const fw = st.fontWeight; if (fw === 'bold' || +fw >= 600) q.b = true; else if (fw === 'normal' || (+fw && +fw < 600)) q.b = false;
            if (st.fontStyle === 'italic') q.i = true;
            const td = (st.textDecorationLine || st.textDecoration || ''); if (/underline/.test(td)) q.u = true; if (/line-through/.test(td)) q.s = true;
            if (st.color) q.color = hexOf(st.color) || q.color; if (st.backgroundColor) { const b = hexOf(st.backgroundColor); q.bg = b; }
            if (/px$/.test(st.fontSize || '')) q.size = parseFloat(st.fontSize);
            return q;
        };
        const imgRun = (n, maxW) => {
            const st = n.style, d = dims.get(n) || { w: 200, h: 150 };
            let w = parseFloat(st.width) || parseFloat(n.getAttribute('width')) || d.w, h = parseFloat(st.height) || parseFloat(n.getAttribute('height'));
            const scaled = !!(parseFloat(st.width) || parseFloat(n.getAttribute('width')));
            if (!h || !parseFloat(st.height)) h = w * d.h / d.w;
            return { t: 'img', src: n.getAttribute('src'), w, h, scaled, maxW };
        };
        const addNode = (para, n, props, ctx) => {
            if (n.nodeType === 3) { const tx = n.data.replace(/[\r\n\t]+/g, ' '); if (tx) para.runs.push({ t: 'text', text: tx, p: props }); return; }
            if (n.nodeType !== 1) return; const T = n.tagName;
            if (T === 'BR') { para.runs.push({ t: 'br' }); return; }
            if (T === 'IMG') { para.runs.push(imgRun(n, ctx.maxW)); return; }
            if (T === 'TABLE' || T === 'UL' || T === 'OL' || T === 'HR') return;
            if (BLOCK.test(T)) { para.runs.push({ t: 'br' }); inline(n, para, props, ctx); para.runs.push({ t: 'br' }); return; }
            inline(n, para, propsOf(n, props), ctx);
        };
        const inline = (node, para, props, ctx) => node.childNodes.forEach(n => addNode(para, n, props, ctx));
        const newP = (el, ctx, extra) => {
            const st = (el && el.style) || {}, m = el && /^H([1-6])$/.exec(el.tagName);
            return { type: 'p', h: m ? +m[1] : 0, hi: m ? hc++ : undefined, align: normAlign(st.textAlign) || ctx.align || '', lh: parseFloat(st.lineHeight) || ctx.lh || 0, ml: (parseFloat(st.marginLeft) || 0) + (ctx.ml || 0), runs: [], ...extra };
        };
        const done = (p) => { while (p.runs.length && p.runs[p.runs.length - 1].t === 'br') p.runs.pop(); return p; };
        function listBlocks(list, ctx, depth, id, out) {
            const ordered = list.tagName === 'OL', type = (list.style && list.style.listStyleType) || (ordered ? 'decimal' : 'disc'); let n = 0;
            [...list.children].forEach(ch => {
                if (ch.tagName === 'UL' || ch.tagName === 'OL') { listBlocks(ch, ctx, depth + 1, id, out); return; }
                if (ch.tagName !== 'LI') return; n++; let p = null; const meta = { ordered, type, depth, n, id };
                ch.childNodes.forEach(c => {
                    if (c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL')) { if (p) done(p); p = null; listBlocks(c, ctx, depth + 1, id, out); return; }
                    if (!p) { p = newP(ch, ctx, { list: meta }); out.push(p); } addNode(p, c, {}, ctx);
                });
                if (!p) out.push(newP(ch, ctx, { list: meta })); else done(p);
            });
        }
        function tableIR(tb, ctx) {
            const rows = [...tb.querySelectorAll('tr')].filter(r => r.closest('table') === tb);
            const n = Math.max(0, ...rows.map(r => r.cells.length));
            let widths = [...tb.querySelectorAll('col')].filter(c => c.closest('table') === tb).map(c => parseFloat(c.style.width) || 0);
            if (widths.length !== n || widths.some(w => !w)) { const tw = parseFloat(tb.style.width) || n * 100; widths = Array(n).fill(Math.round(tw / Math.max(1, n))); }
            return { type: 'table', widths, rows: rows.map(r => ({ h: parseFloat(r.style.height) || 0, cells: [...r.cells].map((c, i) => ({ blocks: blocksOf(c, { ...ctx, maxW: Math.max(40, (widths[i] || 100) - 14) }) })) })) };
        }
        function blocksOf(parent, ctx) {
            const out = []; let cur = null;
            parent.childNodes.forEach(n => {
                if (n.nodeType === 3) { if (!n.data.trim() && !cur) return; if (!cur) { cur = newP(null, ctx); out.push(cur); } addNode(cur, n, {}, ctx); return; }
                if (n.nodeType !== 1) return; const T = n.tagName, st = n.style || {};
                if (T === 'P' && n.classList.contains('ne-pb')) { cur = null; out.push({ type: 'pb' }); return; }
                if (T === 'DIV' && n.classList.contains('ne-toc')) { cur = null; out.push(tocIR(n)); return; }
                if (/^(P|H[1-6]|PRE)$/.test(T) || ((T === 'DIV' || T === 'BLOCKQUOTE') && ![...n.children].some(c => BLOCK.test(c.tagName)))) {
                    cur = null; const p = newP(n, ctx, T === 'BLOCKQUOTE' ? { ml: (parseFloat(st.marginLeft) || 0) + (ctx.ml || 0) + 40 } : {}); inline(n, p, propsOf(n, {}), ctx); out.push(done(p));
                } else if (T === 'DIV' || T === 'BLOCKQUOTE') { cur = null; out.push(...blocksOf(n, { ...ctx, align: normAlign(st.textAlign) || ctx.align, ml: (ctx.ml || 0) + (parseFloat(st.marginLeft) || 0) + (T === 'BLOCKQUOTE' ? 40 : 0) })); }
                else if (T === 'UL' || T === 'OL') { cur = null; listBlocks(n, ctx, 0, ++seq, out); }
                else if (T === 'TABLE') { cur = null; out.push(tableIR(n, ctx)); }
                else if (T === 'HR') { cur = null; }
                else { if (!cur) { cur = newP(null, ctx); out.push(cur); } addNode(cur, n, {}, ctx); }
            });
            return out.map(b => (b.type === 'p' ? done(b) : b));
        }
        return blocksOf(body, { maxW: 600 });
    }

    /* ---------------- Markdown ---------------- */
    const mdEsc = (s) => s.replace(/([\\`*_[\]])/g, '\\$1');
    const htEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    function inlineStr(runs, mode, mapImg) {
        const same = (a, b) => JSON.stringify(a.p) === JSON.stringify(b.p); const merged = [];
        runs.forEach(r => { const l = merged[merged.length - 1]; if (r.t === 'text' && l && l.t === 'text' && same(l, r)) l.text += r.text; else merged.push({ ...r }); });
        const wrap = (text, p) => {
            const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text); if (!m[2]) return text; let o = mode === 'md' ? mdEsc(m[2]) : htEsc(m[2]);
            if (p.sub) o = `<sub>${o}</sub>`; if (p.sup) o = `<sup>${o}</sup>`; if (p.u) o = `<u>${o}</u>`;
            if (mode === 'md') { if (p.s) o = `~~${o}~~`; if (p.i) o = `*${o}*`; if (p.b) o = `**${o}**`; } else { if (p.s) o = `<s>${o}</s>`; if (p.i) o = `<i>${o}</i>`; if (p.b) o = `<b>${o}</b>`; }
            return m[1] + o + m[3];
        };
        let out = '', i = 0;
        while (i < merged.length) {
            const r = merged[i];
            if (r.t === 'br') { out += mode === 'md' ? '  \n' : '<br>'; i++; continue; }
            if (r.t === 'img') { const src = mapImg(r.src); out += r.scaled || mode === 'html' ? `<img src="${X(src)}" width="${Math.round(r.w)}">` : `![](${src})`; i++; continue; }
            const href = r.p && r.p.href;
            if (href) {
                let inner = '', j = i; while (j < merged.length && merged[j].t === 'text' && merged[j].p.href === href) { inner += wrap(merged[j].text, merged[j].p); j++; }
                out += mode === 'md' ? `[${inner}](${href.replace(/\)/g, '%29')})` : `<a href="${X(href)}">${inner}</a>`; i = j; continue;
            }
            out += wrap(r.text, r.p); i++;
        }
        return out;
    }
    function toMarkdown(blocks, mapImg) {
        const out = []; let i = 0;
        const para = (p) => {
            const al = p.align && !p.list;
            if (al) { const tag = p.h ? 'h' + p.h : 'p'; return `<${tag} align="${p.align === 'justify' ? 'justify' : p.align}">${inlineStr(p.runs, 'html', mapImg)}</${tag}>`; }
            let s = inlineStr(p.runs, 'md', mapImg).trim(); if (!s) return '';
            if (p.h) return '#'.repeat(p.h) + ' ' + s;
            if (/^([#>+-]|\d+[.)])\s/.test(s)) s = '\\' + s;
            return s;
        };
        while (i < blocks.length) {
            const b = blocks[i];
            if (b.type === 'table') {
                const rows = b.rows.map(r => r.cells.map(c => c.blocks.map(p => (p.type === 'p' ? inlineStr(p.runs, 'md', mapImg).trim() : '')).filter(Boolean).join('<br>').replace(/\|/g, '\\|')));
                if (rows.length) { const n = rows[0].length; out.push(['| ' + rows[0].join(' | ') + ' |', '|' + ' --- |'.repeat(n), ...rows.slice(1).map(r => '| ' + r.join(' | ') + ' |')].join('\n')); }
                i++; continue;
            }
            if (b.list) {
                const lines = []; const id = b.list.id;
                while (i < blocks.length && blocks[i].list && blocks[i].list.id === id) {
                    const p = blocks[i], L = p.list, pad = (L.ordered ? '   ' : '  ').repeat(L.depth);
                    lines.push(pad + (L.ordered ? L.n + '. ' : '- ') + inlineStr(p.runs, 'md', mapImg).trim()); i++;
                }
                out.push(lines.join('\n')); continue;
            }
            if (b.type !== 'p') { i++; continue; }
            const s = para(b); if (s) out.push(s); i++;
        }
        return out.join('\n\n') + '\n';
    }

    /* ---------------- DOCX ---------------- */
    async function toDocx(html, margins) {
        const mg = mgTwips(margins), cwTw = 11906 - mg.left - mg.right, cwPx = Math.floor(cwTw / 15);
        const blocks = await parse(html), rels = [], media = [], lists = new Map(), abs = new Map(); let rid = 10, pic = 0, numSeq = 0;
        const addRel = (type, target, ext) => { const id = 'rId' + (++rid); rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${X(target)}"${ext ? ' TargetMode="External"' : ''}/>`); return id; };
        const numFor = (L) => {
            if (!lists.has(L.id)) { const key = (L.ordered ? 'o:' : 'b:') + L.type; if (!abs.has(key)) abs.set(key, { id: abs.size, ordered: L.ordered, type: L.type }); lists.set(L.id, { num: ++numSeq, abs: abs.get(key) }); }
            return lists.get(L.id).num;
        };
        const imgXml = (r) => {
            const u = dataUri(r.src); if (!u) return ''; const n = ++pic, name = `image${n}.${u.ext}`;
            media.push({ name: 'word/media/' + name, data: u.data, ext: u.ext, mime: u.mime }); const id = addRel('image', 'media/' + name);
            let w = r.w, h = r.h; const mx = Math.min(r.maxW || cwPx, cwPx); if (w > mx) { h = h * mx / w; w = mx; }
            const cx = Math.round(w * 9525), cy = Math.round(h * 9525);
            return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${X(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
        };
        const runXml = (r) => {
            if (r.t === 'br') return '<w:r><w:br/></w:r>'; if (r.t === 'img') return imgXml(r);
            const p = r.p || {}; let rp = '';
            if (p.b) rp += '<w:b/>'; if (p.i) rp += '<w:i/>'; if (p.s) rp += '<w:strike/>';
            const col = p.color || (p.href ? '#0563c1' : null); if (col) rp += `<w:color w:val="${col.slice(1).toUpperCase()}"/>`;
            if (p.size) rp += `<w:sz w:val="${Math.round(p.size * 1.5)}"/><w:szCs w:val="${Math.round(p.size * 1.5)}"/>`;
            if (p.u || p.href) rp += '<w:u w:val="single"/>';
            if (p.bg) rp += `<w:shd w:val="clear" w:color="auto" w:fill="${p.bg.slice(1).toUpperCase()}"/>`;
            if (p.sub) rp += '<w:vertAlign w:val="subscript"/>'; if (p.sup) rp += '<w:vertAlign w:val="superscript"/>';
            return `<w:r>${rp ? `<w:rPr>${rp}</w:rPr>` : ''}<w:t xml:space="preserve">${X(r.text)}</w:t></w:r>`;
        };
        const bmName = (i) => '_Toc' + (91000000 + i);
        const pXml = (p, pbBefore) => {
            let pp = ''; if (p.h) pp += `<w:pStyle w:val="Heading${p.h}"/>`;
            if (pbBefore) pp += '<w:pageBreakBefore/>';
            if (p.list) pp += `<w:numPr><w:ilvl w:val="${Math.min(8, p.list.depth)}"/><w:numId w:val="${numFor(p.list)}"/></w:numPr>`;
            if (p.lh) pp += `<w:spacing w:line="${Math.round(p.lh * 240)}" w:lineRule="auto"/>`;
            if (p.ml && !p.list) pp += `<w:ind w:left="${Math.round(p.ml * 15)}"/>`;
            if (p.align) pp += `<w:jc w:val="${p.align === 'justify' ? 'both' : p.align}"/>`;
            let body = '', i = 0;
            while (i < p.runs.length) {
                const r = p.runs[i], href = r.t === 'text' && r.p && r.p.href;
                if (href) { let j = i, inner = ''; while (j < p.runs.length && p.runs[j].t === 'text' && p.runs[j].p.href === href) { inner += runXml(p.runs[j]); j++; } body += `<w:hyperlink r:id="${addRel('hyperlink', href, true)}" w:history="1">${inner}</w:hyperlink>`; i = j; }
                else { body += runXml(r); i++; }
            }
            if (p.h && p.hi !== undefined) body = `<w:bookmarkStart w:id="${p.hi + 1}" w:name="${bmName(p.hi)}"/>${body}<w:bookmarkEnd w:id="${p.hi + 1}"/>`;
            return `<w:p>${pp ? `<w:pPr>${pp}</w:pPr>` : ''}${body}</w:p>`;
        };
        const heads = new Set(); let hasToc = false;
        (function col(bl) { bl.forEach(b => { if (b.type === 'p' && b.h) heads.add(b.hi); else if (b.type === 'table') b.rows.forEach(r => r.cells.forEach(c => col(c.blocks))); }); })(blocks);
        const fc = (ty) => `<w:r><w:fldChar w:fldCharType="${ty}"/></w:r>`;
        const tocXml = (b, pbBefore) => {
            const real = b.items.filter(x => x.h >= 0); hasToc = true;
            const head = `<w:p><w:pPr><w:pStyle w:val="TOCHeading"/>${pbBefore ? '<w:pageBreakBefore/>' : ''}</w:pPr><w:r><w:t xml:space="preserve">${X(b.title)}</w:t></w:r></w:p>`;
            const begin = fc('begin') + '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-6" \\h \\z \\u </w:instrText></w:r>' + fc('separate');
            let body;
            if (!real.length) body = `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${begin}<w:r><w:t xml:space="preserve">${X(b.items[0] ? b.items[0].t : '')}</w:t></w:r>${fc('end')}</w:p>`;
            else body = real.map((it, k) => {
                const bm = bmName(it.h);
                const tx = `<w:r><w:t xml:space="preserve">${X(it.t)}</w:t></w:r><w:r><w:tab/></w:r>${fc('begin')}<w:r><w:instrText xml:space="preserve"> PAGEREF ${bm} \\h </w:instrText></w:r>${fc('separate')}<w:r><w:t>${X(it.pg || '1')}</w:t></w:r>${fc('end')}`;
                return `<w:p><w:pPr><w:pStyle w:val="TOC${it.l}"/></w:pPr>${k === 0 ? begin : ''}${heads.has(it.h) ? `<w:hyperlink w:anchor="${bm}" w:history="1">${tx}</w:hyperlink>` : tx}</w:p>`;
            }).join('') + `<w:p>${fc('end')}</w:p>`;
            return `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>${head}${body}</w:sdtContent></w:sdt>`;
        };
        const PBP = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        const blocksXml = (bl) => {
            let o = '', pb = false;
            bl.forEach(b => {
                if (b.type === 'pb') { if (pb) o += PBP; pb = true; return; }
                if (b.type === 'table') { if (pb) { o += PBP; pb = false; } o += tblXml(b) + '<w:p/>'; return; }
                if (b.type === 'toc') { o += tocXml(b, pb); pb = false; return; }
                o += pXml(b, pb); pb = false;
            });
            return o + (pb ? PBP : '');
        };
        const tblXml = (tb) => {
            let ws = tb.widths.map(w => w * 15); const tot = ws.reduce((a, b) => a + b, 0); if (tot > cwTw) ws = ws.map(w => Math.floor(w * cwTw / tot));
            const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('');
            const rows = tb.rows.map(r => `<w:tr>${r.h ? `<w:trPr><w:trHeight w:val="${Math.round(r.h * 15)}" w:hRule="atLeast"/></w:trPr>` : ''}${r.cells.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${ws[i] || 1500}" w:type="dxa"/></w:tcPr>${c.blocks.length ? blocksXml(c.blocks) : '<w:p/>'}</w:tc>`).join('')}</w:tr>`).join('');
            return `<w:tbl><w:tblPr><w:tblW w:w="${ws.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${bd}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
        };
        const bodyXml = blocksXml(blocks) || '<w:p/>';
        const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
        const HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
        const FMT = { decimal: 'decimal', 'lower-alpha': 'lowerLetter', 'upper-alpha': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman', disc: 'bullet', circle: 'bullet', square: 'bullet' };
        const absXml = [...abs.values()].map(a => {
            const cyc = a.ordered ? [a.type, 'lower-alpha', 'lower-roman', 'decimal', 'lower-alpha', 'lower-roman', 'decimal', 'lower-alpha', 'lower-roman'] : [a.type, 'circle', 'square', 'disc', 'circle', 'square', 'disc', 'circle', 'square'];
            const lv = cyc.map((ty, l) => { const f = FMT[ty] || 'decimal', bu = f === 'bullet', txt = bu ? ({ disc: '•', circle: 'o', square: '▪' }[ty]) : `%${l + 1}.`, font = ty === 'circle' ? 'Courier New' : 'Arial';
                return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${X(txt)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (l + 1)}" w:hanging="360"/></w:pPr>${bu ? `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`; }).join('');
            return `<w:abstractNum w:abstractNumId="${a.id}"><w:multiLevelType w:val="hybridMultilevel"/>${lv}</w:abstractNum>`;
        }).join('');
        const numXml = [...lists.values()].map(l => `<w:num w:numId="${l.num}"><w:abstractNumId w:val="${l.abs.id}"/>${l.abs.ordered ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('');
        const hs = [32, 28, 26, 24, 22, 20], hStyles = hs.map((s, i) => `<w:style w:type="paragraph" w:styleId="Heading${i + 1}"><w:name w:val="heading ${i + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${s}"/><w:szCs w:val="${s}"/></w:rPr></w:style>`).join('');
        const tocStyles = '<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Heading1"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:qFormat/><w:pPr><w:outlineLvl w:val="9"/></w:pPr></w:style>' +
            [1, 2, 3, 4, 5, 6].map(n => `<w:style w:type="paragraph" w:styleId="TOC${n}"><w:name w:val="toc ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:autoRedefine/><w:uiPriority w:val="39"/><w:unhideWhenUsed/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${cwTw}"/></w:tabs><w:spacing w:after="100"/><w:ind w:left="${220 * (n - 1)}"/></w:pPr></w:style>`).join('');
        const settings = `${HDR}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/></w:settings>`;
        const styles = `${HDR}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hStyles}${tocStyles}</w:styles>`;
        const exts = [...new Set(media.map(m => m.ext))].map(e => `<Default Extension="${e}" ContentType="${media.find(m => m.ext === e).mime}"/>`).join('');
        const ct = `${HDR}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${hasToc ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : ''}</Types>`;
        const rootRels = `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
        const docRels = `${HDR}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${hasToc ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : ''}${rels.join('')}</Relationships>`;
        const document_ = `${HDR}<w:document ${NS}><w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${mg.top}" w:right="${mg.right}" w:bottom="${mg.bottom}" w:left="${mg.left}" w:header="${Math.min(708, mg.top)}" w:footer="${Math.min(708, mg.bottom)}" w:gutter="0"/></w:sectPr></w:body></w:document>`;
        const numbering = `${HDR}<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${absXml}${numXml}</w:numbering>`;
        return zip([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rootRels }, { name: 'word/document.xml', data: document_ }, { name: 'word/styles.xml', data: styles },
            { name: 'word/numbering.xml', data: numbering }, ...(hasToc ? [{ name: 'word/settings.xml', data: settings }] : []), { name: 'word/_rels/document.xml.rels', data: docRels }, ...media.map(m => ({ name: m.name, data: m.data }))],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    }

    /* ---------------- PDF ---------------- */
    const mgCm = (m, k) => { const v = m ? parseFloat(String(m[k]).replace(',', '.')) : NaN; return isFinite(v) && v >= 0 ? v : 2.54; };
    const mgTwips = (m) => ({ top: Math.round(mgCm(m, 'top') * 566.929), right: Math.round(mgCm(m, 'right') * 566.929), bottom: Math.round(mgCm(m, 'bottom') * 566.929), left: Math.round(mgCm(m, 'left') * 566.929) });
    const mgCss = (m) => mgCm(m, 'top') + 'cm ' + mgCm(m, 'right') + 'cm ' + mgCm(m, 'bottom') + 'cm ' + mgCm(m, 'left') + 'cm';
    const pdfCss = (m) => PDF_CSS.replace('@page{size:A4;margin:18mm 16mm}', '@page{size:A4;margin:' + mgCss(m) + '}');
    const PDF_CSS = '@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}body{font:11pt/1.45 "Segoe UI",Calibri,Arial,sans-serif;color:#000;background:#fff;margin:0;word-wrap:break-word}' +
        'h1{font-size:22pt}h2{font-size:18pt}h3{font-size:15pt}h4{font-size:13pt}h5{font-size:11.5pt}h6{font-size:10.5pt}h1,h2,h3,h4,h5,h6{margin:.8em 0 .3em;line-height:1.25;break-after:avoid}p{margin:0 0 .5em;min-height:1em}' +
        'a{color:#0563c1;text-decoration:underline}img{max-width:100%;height:auto}ul,ol{margin:.3em 0;padding-left:1.6em}table{border-collapse:collapse;table-layout:fixed;margin:.4em 0;max-width:100%}td,th{border:1px solid #808080;padding:4px 6px;vertical-align:top;word-break:break-word}tr{break-inside:avoid}' +
        '.ne-pb{break-after:page;height:0;min-height:0;margin:0;padding:0;font-size:0;line-height:0}.ne-toc-i{display:flex;align-items:baseline;margin:0 0 .25em}.ne-toc-t{flex:0 1 auto}.ne-toc-d{flex:1 1 auto;min-width:12px;margin:0 6px;height:.7em;overflow:hidden;font-size:0;border-bottom:1.5px dotted #000}.ne-toc-n{flex:none}.ne-toc-i a{display:flex;flex:1 1 auto;align-items:baseline;color:inherit;text-decoration:none}';
    function linkToc(h) {
        const d = new DOMParser().parseFromString('<body>' + h, 'text/html');
        const hs = [...d.body.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(e => !e.closest('.ne-toc'));
        hs.forEach((e, i) => { e.id = 'ne-h-' + i; });
        d.body.querySelectorAll('.ne-toc-i[data-h]').forEach(p => {
            const i = +p.getAttribute('data-h'); if (!hs[i]) return;
            const a = d.createElement('a'); a.setAttribute('href', '#ne-h-' + i);
            while (p.firstChild) a.appendChild(p.firstChild);
            p.appendChild(a);
        });
        return d.body.innerHTML;
    }
    function pdfDoc(html, title, margins) { return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${X(title || 'Catatan')}</title><style>${pdfCss(margins)}</style></head><body>${linkToc(NE.sanitize(html))}</body></html>`; }
    async function toPdf(html, title, margins) {
        const doc = pdfDoc(html, title, margins);
        const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0'; document.body.appendChild(f);
        await new Promise(res => { f.onload = res; f.srcdoc = doc; });
        f.contentWindow.focus();
        try { f.contentWindow.print(); } catch (_) { window.print(); }
        setTimeout(() => f.remove(), 60000);
        return null;
    }

    /* ---------------- simpan file ---------------- */
    let fcDone = false;
    async function saveBlob(blob, name, type) {
        if (typeof FCN !== 'undefined' && FCN.saveExport) { const sv = await FCN.saveExport(blob, name); if (sv) { fcDone = true; return sv; } }
        if (window.showSaveFilePicker) {
            try {
                const fh = await window.showSaveFilePicker({ suggestedName: name, types: [type] });
                if (fh) { const w = await fh.createWritable(); await w.write(blob); await w.close(); return true; }
            } catch (e) { if (e && e.name === 'AbortError') return false; }
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true;
    }
    async function exportMd(note) {
        const base = safeName(note.title), blocks = await parse(note.content, true), imgs = []; let n = 0;
        const dirName = base + '_images', hasImg = /<img\b/i.test(note.content);
        if (hasImg) { status(t('Export Markdown tidak tersedia untuk dokumen yang berisi gambar.')); return null; }
        const mdOf = (embed) => toMarkdown(blocks, (src) => { if (embed) return src; const u = dataUri(src); if (!u) return src; const name = `img-${++n}.${u.ext}`; imgs.push({ name, data: u.data }); return `${dirName}/${name}`; });
        const type = { description: 'Markdown', accept: { 'text/markdown': ['.md'] } };
        const md = mdOf(true);
        return (await saveBlob(new Blob([md], { type: 'text/markdown' }), base + '.md', type)) ? base + '.md' : null;
    }
    async function exportNote(note, fmt, ctx) {
        ctx = ctx || {}; const base = safeName(note.title); fcDone = false;
        try {
            let name = null;
            if (fmt === 'docx') { const b = await toDocx(note.content, note.margins); if (await saveBlob(b, base + '.docx', { description: 'Word', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'] } })) name = base + '.docx'; }
            else if (fmt === 'pdf') { await toPdf(note.content, note.title, note.margins); status(t('Panel print dibuka — pilih "Simpan sebagai PDF".')); return; }
            else if (fmt === 'md') name = await exportMd(note, ctx);
            if (name && !fcDone) status(t('Dokumen diekspor: {0}', name));
        } catch (err) { console.error('Export gagal:', err); status(t('Gagal mengekspor dokumen.') + ' ' + (err && err.message ? err.message : '')); }
    }
    return { exportNote, toDocx, toMarkdown, parse, pdfDoc };
})();

/* ################################################################
   >>> BAGIAN: notes-window.js
   ################################################################ */
const NW = (() => {
    const tauriInvoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);

    let notes = [];
    const bodies = new Map();
    const queues = new Map();
    let activeNoteId = null;
    let editor = null;
    let saveTimer = null;
    let indexDirty = false;
    let confirmResolve = null;
    let confirmNeed = null;
    let openSeq = 0;
    let epoch = 0;
    let creating = false;
    const det = new Map();

    const uid = () =>
        typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Date.now().toString(36) + Math.random().toString(36).slice(2);

    const $ = (id) => document.getElementById(id);
    const noteTemplate = (title = 'Dokumen Baru') => ({
        id: uid(), title, file: null, linkedTasks: [],
        createdAt: Date.now(), updatedAt: Date.now()
    });
    const curNote = () => notes.find(n => n.id === activeNoteId);
    const curDir = () => (typeof activeDir !== 'undefined' ? activeDir : null);
    const narrow = () => window.matchMedia('(max-width:700px)').matches;
    const status = (m) => { try { if (typeof updateStatus === 'function') updateStatus(m); } catch (_) { /* abaikan */ } };
    const hasProject = () => typeof activeProjectId !== 'undefined' && !!activeProjectId;

    function escHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
    function fileBase(title) {
        let s = String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim()
            .replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 60).trim();
        if (!s) s = 'Tanpa judul';
        if (RESERVED.test(s)) s = '_' + s;
        return s;
    }
    const takenFilesFor = (excludeId) => notes.filter(n => n.id !== excludeId && n.file).map(n => n.file);

    const DOC_CSS = 'body{font:14px/1.5 "Segoe UI",Calibri,Arial,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111}' +
        'table{border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #808080;padding:4px 6px;vertical-align:top}img{max-width:100%;height:auto}a{color:#0563c1}' +
        '.ne-toc-i{display:flex;align-items:baseline;margin:0 0 .25em}.ne-toc-d{flex:1;margin:0 6px;height:.7em;overflow:hidden;font-size:0;border-bottom:1.5px dotted #666}';
    function wrapDoc(note, html) {
        return '<!doctype html>\n<html><head><meta charset="utf-8"><title>' + escHtml(note.title || 'Tanpa judul') + '</title>' +
            '<meta name="generator" content="PEMSTD BOARD"><meta name="pemstd-note-id" content="' + escHtml(note.id) + '">' +
            '<style>' + DOC_CSS + '</style></head>\n<body>\n' + html + '\n</body></html>\n';
    }
    function unwrapDoc(txt) {
        try { const d = new DOMParser().parseFromString(String(txt || ''), 'text/html'); return d.body ? d.body.innerHTML.trim() : ''; }
        catch (_) { return ''; }
    }

    function enqueue(id, fn) {
        const run = (queues.get(id) || Promise.resolve()).then(fn);
        queues.set(id, run.catch(() => { /* error ditangani pemanggil */ }));
        return run;
    }

    async function persist(note, b, dir) {
        note.file = await tauriInvoke('notes_write_file', {
            projectDir: dir,
            title: note.title || 'Dokumen',
            preferredFile: note.file || null,
            content: wrapDoc(note, b.html),
            takenFiles: takenFilesFor(note.id)
        });
    }

    function writeBody(note, b) {
        const dir = b.dir || curDir();
        if (!dir) return Promise.resolve();
        return enqueue(note.id, async () => {
            if (!b.dirty) return;
            b.dirty = false;
            try { await persist(note, b, dir); b.legacy = false; }
            catch (err) {
                b.dirty = true;
                console.error('[notes] gagal menulis catatan:', err);
                status('Gagal menyimpan dokumen ke folder notes.');
            }
        });
    }

    async function ensureBody(note) {
        let b = bodies.get(note.id);
        if (b && b.loaded) return b;
        if (!b) { b = { html: '', loaded: false, dirty: false, legacy: false, dir: curDir() }; bodies.set(note.id, b); }
        const dir = b.dir || curDir();
        if (note.file && dir) {
            await enqueue(note.id, async () => {
                try {
                    const txt = await tauriInvoke('notes_read_file', { projectDir: dir, fileName: note.file });
                    if (txt == null) {
                        b.html = '';
                        status('File dokumen tidak ditemukan: ' + note.file);
                    } else {
                        b.html = unwrapDoc(txt);
                    }
                } catch (err) {
                    b.html = '';
                    console.error('[notes] gagal membaca catatan:', err);
                }
            });
        }
        b.loaded = true;
        return b;
    }

    function renameFile(note) {
        const dir = curDir();
        if (!dir || !note.file) return null;
        const base = fileBase(note.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp('^' + base + '( \\(\\d+\\))?\\.html$', 'i').test(note.file)) return null;
        const b = bodies.get(note.id);
        if (!b || !b.loaded) return null;
        return enqueue(note.id, async () => {
            const old = note.file;
            b.dir = b.dir || dir;
            b.dirty = false;
            try {
                const newFile = await tauriInvoke('notes_rename_file', {
                    projectDir: dir,
                    oldFile: old,
                    title: note.title || 'Dokumen',
                    takenFiles: takenFilesFor(note.id)
                });
                note.file = newFile || old;
                await persist(note, b, dir);
                triggerProjectSave();
            } catch (err) {
                note.file = old; b.dirty = true;
                console.error('[notes] gagal rename file catatan:', err);
            }
        });
    }

    /* --------------------------------------------------------
     * [SIMPAN]
     * -------------------------------------------------------- */
    function commitHtml(id, html) {
        const note = notes.find(n => n.id === id), b = bodies.get(id);
        if (!note || !b || b.html === html) return false;
        b.html = html; b.dirty = true; b.dir = b.dir || curDir(); note.updatedAt = Date.now();
        return true;
    }
    function syncEditor() {
        det.forEach((d, id) => { try { if (d.editor) commitHtml(id, d.editor.getHtml()); } catch (_) { /* abaikan */ } });
        if (editor && activeNoteId) commitHtml(activeNoteId, editor.getHtml());
    }
    function flushAll() {
        const jobs = [];
        notes.forEach(n => { const b = bodies.get(n.id); if (b && b.dirty) jobs.push(writeBody(n, b)); });
        return Promise.all(jobs);
    }
    function flush() { syncEditor(); return flushAll(); }

    function scheduleSave() {
        indexDirty = true;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(async () => {
            saveTimer = null;
            syncEditor();
            await flushAll();
            renderList(false);
            indexDirty = false;
            triggerProjectSave();
        }, 400);
    }

    function triggerProjectSave() {
        if (typeof autoSaveFile === 'function') autoSaveFile();
    }

    /* --------------------------------------------------------
     * [KONFIRMASI INTERNAL]
     * -------------------------------------------------------- */
    function showConfirm({ title = 'Yakin?', text = '', okLabel = 'Ya', danger = true, typeName = null } = {}) {
        return new Promise((resolve) => {
            confirmResolve = resolve;
            const overlay = $('nwConfirmOverlay');
            if (!overlay) { resolve(false); return; }
            $('nwConfirmTitle').textContent = title;
            $('nwConfirmText').textContent = text;
            const okBtn = $('nwConfirmOk'), inp = $('nwConfirmInput'), nm = $('nwConfirmName');
            okBtn.innerHTML = okLabel;
            okBtn.className = 'btn-full' + (danger ? ' nw-confirm-danger' : '');
            confirmNeed = typeName ? String(typeName) : null;
            overlay.classList.toggle('typed', !!confirmNeed);
            if (inp) inp.value = '';
            if (nm) nm.textContent = confirmNeed || '';
            okBtn.disabled = !!confirmNeed;
            overlay.classList.add('open');
            if (confirmNeed && inp) setTimeout(() => inp.focus(), 60);
        });
    }

    function nameMatches(v) {
        if (!confirmNeed) return true;
        const a = String(v).trim().toLowerCase(), n = confirmNeed.toLowerCase();
        return a === n || a === n.replace(/\.html$/, '');
    }
    function hasContent(html) {
        return /<(img|table|hr)\b/i.test(html || '') || String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim().length > 0;
    }

    function resolveConfirm(val) {
        const overlay = $('nwConfirmOverlay');
        if (overlay) overlay.classList.remove('open');
        confirmNeed = null;
        if (confirmResolve) { confirmResolve(val); confirmResolve = null; }
    }

    /* --------------------------------------------------------
     * [PUBLIC API]
     * -------------------------------------------------------- */
    function loadNotes(arr) {
        syncEditor(); flushAll();
        epoch++;
        bodies.clear();
        activeNoteId = null; openSeq++;
        notes = [];
        (Array.isArray(arr) ? arr : []).forEach(raw => {
            if (!raw || typeof raw !== 'object') return;
            const { content, ...meta } = raw;
            const now = Date.now();
            const n = {
                linkedTasks: [], ...meta,
                id: meta.id || uid(),
                title: typeof meta.title === 'string' ? meta.title : 'Catatan',
                file: meta.file || null,
                createdAt: meta.createdAt || now,
                updatedAt: meta.updatedAt || meta.createdAt || now
            };
            notes.push(n);
            if (!n.file) bodies.set(n.id, { html: typeof content === 'string' ? content : '', loaded: true, dirty: true, legacy: true, dir: null });
        });
        renderList();
        showEmptyEditor();
        if (notes.some(n => !n.file)) { const ep = epoch; setTimeout(() => migrateLegacy(ep), 0); }
    }

    async function migrateLegacy(ep) {
        const dir = curDir();
        if (!dir || ep !== epoch) return;
        try {
            let count = 0;
            for (const n of notes.slice()) {
                if (n.file || ep !== epoch) continue;
                const b = bodies.get(n.id);
                if (b) { b.dir = dir; b.dirty = true; }
                count++;
            }
            if (ep !== epoch || !count) return;
            await flushAll();
            triggerProjectSave();
            status('Dokumen lama dipindahkan ke folder notes.');
        } catch (err) { console.error('[notes] migrasi gagal:', err); }
    }

    function getNotes() {
        syncEditor(); flushAll();
        return notes.map(n => {
            const o = { ...n };
            const b = bodies.get(n.id);
            if (b && b.legacy) o.content = b.html;
            return o;
        });
    }

    function reset() {
        syncEditor(); Array.from(det.keys()).forEach(id => closeDetached(id, true)); flushAll();
        epoch++; openSeq++;
        notes = []; bodies.clear(); activeNoteId = null;
        renderList(); showEmptyEditor();
        closeWindow();
    }

    /* --------------------------------------------------------
     * [FLOATING WINDOW]
     * -------------------------------------------------------- */
    function openWindow() {
        const win = $('notesWindow');
        if (!win) return;
        win.classList.add('open');
        win.classList.remove('minimized');
        if (activeNoteId && !editor) openNote(activeNoteId);
        if (window.WinZ) window.WinZ.raise(win);
        $('nwMinBtn') && $('nwMinBtn').classList.remove('minimized-active', 'on');
        $('notesBtn') && $('notesBtn').classList.add('active');
        updateNotesBtnCount();
    }

    function closeWindow() {
        const win = $('notesWindow');
        if (!win) return;
        win.classList.remove('open');
        parkEditor();
        closeExportMenu();
        $('notesBtn') && $('notesBtn').classList.remove('active');
    }

    function toggleWindow() {
        if (!hasProject()) {
            if (typeof updateStatus === 'function') updateStatus('Buka project dulu untuk menggunakan dokumen global.');
            return;
        }
        const win = $('notesWindow');
        if (win.classList.contains('open') && !win.classList.contains('minimized')) closeWindow();
        else openWindow();
    }

    function toggleMinimize() {
        const win = $('notesWindow');
        const isMin = win.classList.toggle('minimized');
        const minBtn = $('nwMinBtn');
        if (minBtn) minBtn.classList.toggle('minimized-active', isMin), minBtn.classList.toggle('on', isMin);
        if (isMin) parkEditor(); else if (activeNoteId && !editor) openNote(activeNoteId);
    }

    function toggleMax() {
        const win = $('notesWindow');
        const m = win.classList.toggle('maxed');
        $('nwMaxBtn').classList.toggle('on', m);
        win.classList.remove('minimized');
        $('nwMinBtn') && $('nwMinBtn').classList.remove('minimized-active', 'on');
    }

    function toggleList() {
        const win = $('notesWindow');
        const c = win.classList.toggle('list-collapsed');
        $('nwListBtn').classList.toggle('on', c);
    }

    /* --------------------------------------------------------
     * [RENDER LIST]
     * -------------------------------------------------------- */
    function renderList(animate = true) {
        try { document.dispatchEvent(new Event('nw:changed')); } catch (_) { /* abaikan */ }
        const list = $('nwNoteList');
        if (!list) return;
        list.innerHTML = '';
        notes
            .slice()
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .forEach((note, i) => {
                const el = document.createElement('div');
                el.className = 'nw-note-item' + (animate ? ' enter' : '') + (note.id === activeNoteId ? ' active' : '');
                el.dataset.id = note.id;
                if (det.has(note.id)) el.classList.add('detached');
                el.style.setProperty('--d', `${i * 30}ms`);
                el.textContent = note.title || 'Tanpa judul';
                el.title = note.title || 'Tanpa judul';
                el.onclick = () => openNote(note.id);
                list.appendChild(el);
            });
        updateNotesBtnCount();
    }

    /* --------------------------------------------------------
     * [EDITOR LIFECYCLE]
     * -------------------------------------------------------- */
    function destroyEditor() {
        if (editor) { try { editor.destroy(); } catch (_) { /* abaikan */ } editor = null; }
    }

    function parkEditor() {
        if (!editor) return;
        syncEditor(); destroyEditor();
        const ep = $('nwEditorPanel'); if (ep) ep.textContent = '';
        flushAll().then(() => {
            notes.forEach(n => { const o = bodies.get(n.id); if (n.file && o && o.loaded && !o.dirty && !o.legacy) bodies.delete(n.id); });
        }).catch(() => {});
    }

    function showEmptyEditor() {
        destroyEditor();
        const ep = $('nwEditorPanel');
        if (!ep) return;
        const ico = typeof ICO !== 'undefined' ? ICO.svg('pen') : '📄';
        ep.innerHTML = `<div class="nw-empty-editor"><span>${ico}</span><span>Pilih atau buat dokumen</span></div>`;
    }

    async function openNote(id) {
        const note = notes.find(n => n.id === id);
        if (!note) return;
        if (det.has(id)) { det.get(id).win.raise(); return; }
        if (id === activeNoteId && editor) { editor.focus(); return; }

        syncEditor(); destroyEditor(); flushAll();
        const seq = ++openSeq;
        activeNoteId = id;
        renderList(false);

        notes.forEach(n => {
            if (n.id === id || !n.file) return;
            const o = bodies.get(n.id);
            if (o && o.loaded && !o.dirty && !o.legacy) bodies.delete(n.id);
        });

        const b = await ensureBody(note);
        if (seq !== openSeq || !notes.includes(note)) return;
        buildEditor(note, b);
        if (narrow()) $('notesWindow').classList.add('list-collapsed');
    }

    /* ---------- mode preview (baca saja) ---------- */
    const PV_EYE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const PV_PEN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    function pvBtnHtml(id) {
        return '<button class="std-btn nw-pv-btn"' + (id ? ' id="' + id + '"' : '') + ' type="button" title="Mode preview (hanya baca)">' + PV_EYE + '<span>Preview</span></button>';
    }
    function wirePreview(btn, ed, ti, startOn) {
        if (!btn || !ed) return;
        let on = false;
        const toggle = () => {
            on = !on;
            ed.setPreview(on);
            if (ti) ti.readOnly = on;
            const head = btn.closest('.nw-editor-head'); if (head) head.classList.toggle('pv', on);
            btn.classList.toggle('on', on);
            btn.innerHTML = (on ? PV_PEN : PV_EYE) + '<span>' + (on ? 'Edit' : 'Preview') + '</span>';
            btn.title = on ? 'Kembali ke mode edit' : 'Mode preview (hanya baca)';
            if (!on) ed.focus();
        };
        btn.addEventListener('click', toggle);
        if (startOn) toggle();
    }

    function buildEditor(note, b) {
        const ep = $('nwEditorPanel');
        const expLbl = typeof ICO !== 'undefined' ? ICO.lbl('download', 'Export') : 'Export';
        const trashIco = typeof ICO !== 'undefined' ? ICO.svg('trash') : '🗑';
        ep.innerHTML = `
            <div class="nw-editor-head">
                <input id="nwNoteTitle" type="text" placeholder="Judul dokumen…" maxlength="80" autocomplete="off" spellcheck="false">
                <div class="std-grp">
                <div class="nw-exp">
                    <button class="std-btn primary" id="nwExpBtn" type="button" title="Ekspor dokumen ke file" aria-haspopup="menu">${expLbl} ▾</button>
                    <div class="nw-exp-menu" id="nwExpMenu" role="menu">
                        <button type="button" data-fmt="docx" translate="no">Word (.docx)</button>
                        <button type="button" data-fmt="pdf" translate="no">PDF (.pdf)</button>
                        <button type="button" data-fmt="md" translate="no">Markdown (.md)</button>
                    </div>
                </div>
                ${pvBtnHtml('nwPvBtn')}
                <button class="std-btn" id="nwDetBtn" type="button" title="Buka di window terpisah (detach)"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></button>
                <button class="std-btn danger nw-del-btn" id="nwDelBtn" type="button" title="Hapus dokumen ini">${trashIco}</button>
                </div>
            </div>
            <div class="nw-ed-host" id="nwEditorHost"></div>
        `;

        const ti = $('nwNoteTitle');
        $('nwDetBtn').addEventListener('click', () => detachNote(note.id));
        ti.value = note.title;
        ti.addEventListener('input', () => {
            note.title = ti.value;
            note.updatedAt = Date.now();
            const nb = bodies.get(note.id);
            if (nb && nb.loaded) { nb.dirty = true; nb.dir = nb.dir || curDir(); }
            scheduleSave();
        });
        ti.addEventListener('change', () => renameFile(note));
        ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (editor) editor.focus(); } });

        editor = NE.mount($('nwEditorHost'), {
            html: b.html,
            margins: note.margins,
            onMargins: (m) => { note.margins = m; note.updatedAt = Date.now(); scheduleSave(); },
            onChange: (html) => { if (commitHtml(note.id, html)) scheduleSave(); }
        });

        const pvStart = !!b.html;
        wirePreview($('nwPvBtn'), editor, ti, pvStart);

        $('nwExpBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            const mdBtn = $('nwExpMenu').querySelector('[data-fmt="md"]');
            if (mdBtn) { syncEditor(); const hasImg = !!editor && /<img\b/i.test(editor.getHtml()); mdBtn.disabled = hasImg; mdBtn.title = hasImg ? 'Tidak tersedia: dokumen berisi gambar' : ''; }
            $('nwExpMenu').classList.toggle('open');
        });
        $('nwExpMenu').addEventListener('click', (e) => {
            const bt = e.target.closest('[data-fmt]');
            if (!bt) return;
            closeExportMenu();
            exportActive(bt.dataset.fmt);
        });

        $('nwDelBtn').addEventListener('click', async () => {
            syncEditor();
            const cb = bodies.get(note.id), filled = hasContent(cb ? cb.html : '');
            const confirmed = await showConfirm({
                title: 'Hapus dokumen?',
                text: `"${note.title || 'Tanpa judul'}" akan dihapus permanen beserta filenya di folder notes, dan semua tautannya ke task akan dilepas.`,
                okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
                danger: true,
                typeName: filled ? ((note.title || '').trim() || 'Tanpa judul') : null
            });
            if (confirmed) deleteNote(note.id);
        });

        if (!b.html && (!note.title || note.title === 'Catatan Baru' || note.title === 'Dokumen Baru')) { ti.focus(); ti.select(); }
        else if (!pvStart) editor.focus();
    }

    function closeExportMenu() {
        const m = $('nwExpMenu');
        if (m) m.classList.remove('open');
    }

    async function exportActive(fmt, detId) {
        const dd = detId ? det.get(detId) : null;
        const note = dd ? notes.find(x => x.id === detId) : curNote();
        const ed = dd ? dd.editor : editor;
        if (!note || !ed) return;
        if (typeof NX === 'undefined') { status('Modul export belum dimuat.'); return; }
        syncEditor();
        const html = ed.getHtml();
        if (fmt === 'md' && /<img\b/i.test(html)) { status('Export Markdown tidak tersedia untuk dokumen yang berisi gambar.'); return; }
        await NX.exportNote({ title: note.title || 'Dokumen', content: html, margins: note.margins }, fmt, { dir: curDir() });
    }

    /* --------------------------------------------------------
     * [DETACH] — memakai .std-win via DW.create
     * -------------------------------------------------------- */
    async function detachNote(id) {
        const note = notes.find(n => n.id === id); if (!note) return;
        if (det.has(id)) { det.get(id).win.raise(); return; }
        if (typeof DW === 'undefined') { status('Modul window terpisah belum dimuat.'); return; }
        syncEditor();
        const b = await ensureBody(note);
        if (!notes.includes(note)) return;
        if (activeNoteId === id) { destroyEditor(); activeNoteId = null; openSeq++; showEmptyEditor(); }
        const w = DW.create({
            title: note.title || 'Tanpa judul',
            ico: typeof ICO !== 'undefined' ? ICO.svg('pen') : '',
            cls: 'dw-note', width: 700, height: 560,
            onClose: () => closeDetached(id)
        });
        const expLbl = typeof ICO !== 'undefined' ? ICO.lbl('download', 'Export') : 'Export';
        const trashIco = typeof ICO !== 'undefined' ? ICO.svg('trash') : '🗑';
        w.body.innerHTML = `
            <div class="nw-editor-head">
                <input class="dn-title" type="text" placeholder="Judul dokumen…" maxlength="80" autocomplete="off" spellcheck="false">
                <div class="std-grp">
                <div class="nw-exp">
                    <button class="std-btn primary dn-exp" type="button" title="Ekspor dokumen ke file" aria-haspopup="menu">${expLbl} ▾</button>
                    <div class="nw-exp-menu dn-menu" role="menu">
                        <button type="button" data-fmt="docx" translate="no">Word (.docx)</button>
                        <button type="button" data-fmt="pdf" translate="no">PDF (.pdf)</button>
                        <button type="button" data-fmt="md" translate="no">Markdown (.md)</button>
                    </div>
                </div>
                ${pvBtnHtml('')}
                <button class="std-btn danger nw-del-btn dn-del" type="button" title="Hapus dokumen ini">${trashIco}</button>
                </div>
            </div>
            <div class="nw-ed-host"></div>`;
        const q = (s) => w.body.querySelector(s);
        const entry = { win: w, editor: null };
        det.set(id, entry);
        const ti = q('.dn-title'); ti.value = note.title;
        ti.addEventListener('input', () => {
            note.title = ti.value; note.updatedAt = Date.now();
            const nb = bodies.get(note.id);
            if (nb && nb.loaded) { nb.dirty = true; nb.dir = nb.dir || curDir(); }
            w.setTitle(note.title || 'Tanpa judul');
            scheduleSave();
        });
        ti.addEventListener('change', () => { renameFile(note); renderList(false); });
        ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (entry.editor) entry.editor.focus(); } });
        entry.editor = NE.mount(q('.nw-ed-host'), {
            html: b.html,
            margins: note.margins,
            onMargins: (m) => { note.margins = m; note.updatedAt = Date.now(); scheduleSave(); },
            onChange: (html) => { if (commitHtml(id, html)) scheduleSave(); }
        });
        wirePreview(q('.nw-pv-btn'), entry.editor, ti, !!b.html);
        const menu = q('.dn-menu');
        q('.dn-exp').addEventListener('click', (e) => {
            e.stopPropagation();
            const mdBtn = menu.querySelector('[data-fmt="md"]');
            if (mdBtn) { const hasImg = !!entry.editor && /<img\b/i.test(entry.editor.getHtml()); mdBtn.disabled = hasImg; mdBtn.title = hasImg ? 'Tidak tersedia: dokumen berisi gambar' : ''; }
            menu.classList.toggle('open');
        });
        menu.addEventListener('click', (e) => {
            const bt = e.target.closest('[data-fmt]'); if (!bt) return;
            menu.classList.remove('open');
            exportActive(bt.dataset.fmt, id);
        });
        w.body.addEventListener('pointerdown', (e) => { if (!e.target.closest('.nw-exp')) menu.classList.remove('open'); });
        q('.dn-del').addEventListener('click', async () => {
            syncEditor();
            const cb = bodies.get(note.id), filled = hasContent(cb ? cb.html : '');
            const confirmed = await showConfirm({
                title: 'Hapus dokumen?',
                text: `"${note.title || 'Tanpa judul'}" akan dihapus permanen beserta filenya di folder notes, dan semua tautannya ke task akan dilepas.`,
                okLabel: typeof ICO !== 'undefined' ? ICO.lbl('trash', 'Hapus') : 'Hapus',
                danger: true,
                typeName: filled ? ((note.title || '').trim() || 'Tanpa judul') : null
            });
            if (confirmed) deleteNote(note.id);
        });
        renderList(false);
        if (!b.html) { ti.focus(); ti.select(); }
    }

    function closeDetached(id, silent) {
        const d = det.get(id); if (!d) return;
        det.delete(id);
        try { if (d.editor) commitHtml(id, d.editor.getHtml()); } catch (_) { /* abaikan */ }
        try { if (d.editor) d.editor.destroy(); } catch (_) { /* abaikan */ }
        d.win.destroy();
        if (!silent) { scheduleSave(); renderList(false); }
    }

    async function createNote() {
        if (!hasProject() || creating) return;
        creating = true;
        try {
            const note = noteTemplate(), dir = curDir();
            const b = { html: '', loaded: true, dirty: false, legacy: false, dir };
            try {
                await persist(note, b, dir);
            } catch (err) {
                note.file = null;
                console.error('[notes] gagal membuat file catatan:', err);
            }
            bodies.set(note.id, b);
            notes.unshift(note);
            renderList();
            openNote(note.id);
            triggerProjectSave();
        } finally { creating = false; }
    }

    async function createFromImport(o) {
        if (!hasProject()) return null;
        const dir = curDir(), note = noteTemplate((o && o.title) || 'Dokumen Impor');
        if (o && o.margins) note.margins = o.margins;
        if (o && o.source) note.source = o.source;
        const b = { html: String((o && o.html) || ''), loaded: true, dirty: true, legacy: false, dir };
        try {
            await persist(note, b, dir);
            b.dirty = false;
        } catch (err) { note.file = null; b.dirty = true; console.error('[notes] gagal menulis dokumen impor:', err); }
        bodies.set(note.id, b);
        notes.unshift(note);
        renderList();
        triggerProjectSave();
        return note.id;
    }

    function deleteNote(id) {
        const note = notes.find(n => n.id === id);
        if (!note) return;
        const b = bodies.get(id), dir = (b && b.dir) || curDir();
        notes = notes.filter(n => n.id !== id);
        bodies.delete(id);
        if (typeof tasks !== 'undefined') {
            tasks.forEach(t => { if (t.linkedNotes) t.linkedNotes = t.linkedNotes.filter(lid => lid !== id); });
        }
        if (activeNoteId === id) { activeNoteId = null; openSeq++; showEmptyEditor(); }
        closeDetached(id, true);
        renderList();
        triggerProjectSave();
        if (dir && (note.file || (note.source && note.source.file))) {
            enqueue(id, async () => {
                try {
                    await tauriInvoke('notes_delete_file', {
                        projectDir: dir,
                        fileName: note.file || null,
                        sourceFile: (note.source && note.source.file) || null
                    });
                } catch (err) {
                    console.error('[notes] gagal menghapus file:', err);
                }
            });
        }
        status('Dokumen dihapus.');
    }

    function updateNotesBtnCount() {
        const el = document.querySelector('#notesBtn .nb-count');
        if (el) el.textContent = notes.length;
    }

    /* --------------------------------------------------------
     * [LINK POPUP]
     * -------------------------------------------------------- */
    function openLinkPopup(taskId) {
        if (!hasProject()) return;
        const overlay = $('nwLinkOverlay');
        if (!overlay) return;

        const task = typeof tasks !== 'undefined' ? tasks.find(t => t.id === taskId) : null;
        if (!task) return;

        renderLinkList(task);
        overlay.classList.add('open');
        overlay._taskId = taskId;
    }

    function closeLinkPopup() {
        const overlay = $('nwLinkOverlay');
        if (overlay) { overlay.classList.remove('open'); overlay._taskId = null; }
    }

    function renderLinkList(task) {
        const list = $('nwLinkList');
        if (!list) return;
        list.innerHTML = '';

        if (!notes.length) {
            list.innerHTML = '<div class="nw-link-empty">Belum ada dokumen. Buat dulu via tombol Documents.</div>';
            return;
        }

        const linked = task.linkedNotes || [];
        notes
            .slice()
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .forEach(note => {
                const isLinked = linked.includes(note.id);
                const item = document.createElement('div');
                item.className = 'nw-link-item' + (isLinked ? ' linked' : '');
                item.innerHTML = `
                    <span class="nw-li-title">${escHtml(note.title || 'Tanpa judul')}</span>
                    ${isLinked ? `<span class="nw-li-badge">✓ Tertaut</span>` : ''}
                `;
                item.onclick = () => toggleNoteLink(task, note.id, item);
                list.appendChild(item);
            });
    }

    function toggleNoteLink(task, noteId, itemEl) {
        if (!task.linkedNotes) task.linkedNotes = [];
        const idx = task.linkedNotes.indexOf(noteId);
        const title = escHtml((notes.find(n => n.id === noteId) || {}).title || 'Tanpa judul');
        if (idx === -1) {
            task.linkedNotes.push(noteId);
            itemEl.classList.add('linked');
            itemEl.innerHTML = `<span class="nw-li-title">${title}</span><span class="nw-li-badge">✓ Tertaut</span>`;
        } else {
            task.linkedNotes.splice(idx, 1);
            itemEl.classList.remove('linked');
            itemEl.innerHTML = `<span class="nw-li-title">${title}</span>`;
        }
        renderLinkedChips(task);
        triggerProjectSave();
    }

    function renderLinkedChips(task) {
        const wrap = $('nwLinkedNotes');
        if (!wrap) return;
        wrap.innerHTML = '';
        const linked = task.linkedNotes || [];
        if (!linked.length) return;
        const penIco = typeof ICO !== 'undefined' ? ICO.svg('pen') : '📄';
        linked.forEach(nid => {
            const note = notes.find(n => n.id === nid);
            if (!note) return;
            const chip = document.createElement('span');
            chip.className = 'nw-linked-chip';
            chip.title = 'Buka dokumen ini';
            chip.innerHTML = `<span>${penIco}</span><span>${escHtml(note.title || 'Tanpa judul')}</span><span class="chip-x" title="Lepas tautan">✕</span>`;
            chip.onclick = (e) => {
                if (e.target.classList.contains('chip-x')) {
                    task.linkedNotes = task.linkedNotes.filter(id => id !== nid);
                    renderLinkedChips(task);
                    triggerProjectSave();
                } else {
                    openWindow();
                    openNote(nid);
                }
            };
            wrap.appendChild(chip);
        });
    }

    /* --------------------------------------------------------
     * [DRAG & RESIZE (.std-win)]
     * -------------------------------------------------------- */
    function initDrag() {
        const win = $('notesWindow');
        const bar = win && win.querySelector('.nw-bar');
        if (!win || !bar) return;

        let st = null;
        win.addEventListener('pointerdown', () => { if (window.WinZ) window.WinZ.raise(win); }, true);
        bar.addEventListener('pointerdown', (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
            if (win.classList.contains('maxed') || narrow()) return;
            const rect = win.getBoundingClientRect();
            st = { mx: e.clientX, my: e.clientY, wx: rect.left, wy: rect.top };
            bar.setPointerCapture(e.pointerId);
            win.style.transition = 'none';
        });
        bar.addEventListener('pointermove', (e) => {
            if (!st) return;
            const dx = e.clientX - st.mx, dy = e.clientY - st.my;
            let nx = st.wx + dx, ny = st.wy + dy;
            const vw = window.innerWidth, vh = window.innerHeight;
            const wr = win.offsetWidth;
            nx = Math.max(0, Math.min(vw - wr, nx));
            ny = Math.max(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 0, Math.min(vh - 48, ny));
            win.style.left = nx + 'px'; win.style.top = ny + 'px';
            win.style.right = 'auto'; win.style.bottom = 'auto';
        });
        const endDrag = () => { st = null; win.style.transition = ''; };
        bar.addEventListener('pointerup', endDrag);
        bar.addEventListener('pointercancel', endDrag);
    }

    function initResize() {
        const win = $('notesWindow');
        const hHandle = win && win.querySelector('.nw-resize-handle');
        const wHandle = win && win.querySelector('.nw-resize-w-handle');
        const cHandle = win && win.querySelector('.nw-resize-c');
        const body = win && win.querySelector('.nw-body');
        if (!win) return;

        if (hHandle && body) {
            let st = null;
            hHandle.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                hHandle.setPointerCapture(e.pointerId);
                hHandle.classList.add('active');
                win.style.transition = 'none';
                st = { y: e.clientY, h: body.offsetHeight };
            });
            hHandle.addEventListener('pointermove', (e) => {
                if (!st) return;
                const dy = e.clientY - st.y;
                const winTop = win.getBoundingClientRect().top;
                const maxH = window.innerHeight - winTop - 56;
                body.style.height = Math.min(maxH, Math.max(220, st.h + dy)) + 'px';
            });
            const endH = () => { st = null; hHandle.classList.remove('active'); win.style.transition = ''; };
            hHandle.addEventListener('pointerup', endH);
            hHandle.addEventListener('pointercancel', endH);
        }

        if (wHandle) {
            let st = null;
            wHandle.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                wHandle.setPointerCapture(e.pointerId);
                wHandle.classList.add('active');
                win.style.transition = 'none';
                const r = win.getBoundingClientRect();
                win.style.left = r.left + 'px'; win.style.right = 'auto';
                st = { x: e.clientX, w: win.offsetWidth };
            });
            wHandle.addEventListener('pointermove', (e) => {
                if (!st) return;
                const dx = e.clientX - st.x;
                const maxW = window.innerWidth - win.getBoundingClientRect().left - 8;
                win.style.width = Math.min(maxW, Math.max(420, st.w + dx)) + 'px';
            });
            const endW = () => { st = null; wHandle.classList.remove('active'); win.style.transition = ''; };
            wHandle.addEventListener('pointerup', endW);
            wHandle.addEventListener('pointercancel', endW);
        }

        if (cHandle && body) {
            let st = null;
            cHandle.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                cHandle.setPointerCapture(e.pointerId);
                cHandle.classList.add('active');
                win.style.transition = 'none';
                const r = win.getBoundingClientRect();
                win.style.left = r.left + 'px'; win.style.right = 'auto';
                st = { x: e.clientX, y: e.clientY, w: win.offsetWidth, h: body.offsetHeight, top: r.top, left: r.left };
            });
            cHandle.addEventListener('pointermove', (e) => {
                if (!st) return;
                const maxW = window.innerWidth - st.left - 8;
                const maxH = window.innerHeight - st.top - 56;
                win.style.width = Math.min(maxW, Math.max(420, st.w + (e.clientX - st.x))) + 'px';
                body.style.height = Math.min(maxH, Math.max(220, st.h + (e.clientY - st.y))) + 'px';
            });
            const endC = () => { st = null; cHandle.classList.remove('active'); win.style.transition = ''; };
            cHandle.addEventListener('pointerup', endC);
            cHandle.addEventListener('pointercancel', endC);
        }
    }

    function init() {
        const notesBtn = $('notesBtn');
        if (notesBtn) notesBtn.addEventListener('click', toggleWindow);

        const closeBtn = $('nwCloseBtn');
        if (closeBtn) closeBtn.addEventListener('click', closeWindow);
        const minBtn = $('nwMinBtn');
        if (minBtn) minBtn.addEventListener('click', toggleMinimize);
        const maxBtn = $('nwMaxBtn');
        if (maxBtn) maxBtn.addEventListener('click', toggleMax);
        const listBtn = $('nwListBtn');
        if (listBtn) listBtn.addEventListener('click', toggleList);

        const newNoteBtn = $('nwNewNoteBtn');
        if (newNoteBtn) newNoteBtn.addEventListener('click', createNote);

        const confirmOk = $('nwConfirmOk');
        if (confirmOk) confirmOk.addEventListener('click', () => resolveConfirm(true));
        const confirmCancel = $('nwConfirmCancel');
        if (confirmCancel) confirmCancel.addEventListener('click', () => resolveConfirm(false));
        const confirmInp = $('nwConfirmInput');
        if (confirmInp) {
            confirmInp.addEventListener('input', () => { $('nwConfirmOk').disabled = !nameMatches(confirmInp.value); });
            confirmInp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && nameMatches(confirmInp.value)) { e.preventDefault(); resolveConfirm(true); } });
        }

        // Delegasi untuk #nwLinkOverlay & #nwLinkClose (mendukung multi task-window TW)
        document.addEventListener('mousedown', (e) => {
            const ov = e.target.closest && e.target.closest('[data-nid="nwLinkOverlay"], #nwLinkOverlay');
            if (ov && e.target === ov) closeLinkPopup();
        });
        document.addEventListener('click', (e) => {
            if (e.target.closest && e.target.closest('[data-nid="nwLinkClose"], #nwLinkClose')) closeLinkPopup();
        });

        document.addEventListener('mousedown', (e) => {
            const m = $('nwExpMenu');
            if (m && m.classList.contains('open') && !e.target.closest('.nw-exp')) m.classList.remove('open');
        });

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const co = $('nwConfirmOverlay');
            if (co && co.classList.contains('open')) { resolveConfirm(false); return; }
            const em = $('nwExpMenu');
            if (em && em.classList.contains('open')) { em.classList.remove('open'); return; }
            const lo = $('nwLinkOverlay');
            if (lo && lo.classList.contains('open')) { closeLinkPopup(); return; }
        });

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'hidden' || !hasProject()) return;
            syncEditor();
            flushAll().then(() => { if (indexDirty) { indexDirty = false; triggerProjectSave(); } });
        });
        window.addEventListener('beforeunload', () => { syncEditor(); flushAll(); });

        initDrag();
        initResize();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return {
        loadNotes,
        getNotes,
        reset,
        flush,
        openLinkPopup,
        closeLinkPopup,
        renderLinkedChips,
        openWindow,
        closeWindow,
        createFromImport,
        detach: detachNote,
        list: () => notes.map(x => ({ id: x.id, title: x.title || '', updatedAt: x.updatedAt || 0 })),
        openNoteById: (id) => { if (!notes.some(x => x.id === id)) return Promise.resolve(false); openWindow(); return openNote(id).then(() => true); },
        snippet: async (id) => {
            const note = notes.find(x => x.id === id); if (!note) return '';
            const b = await ensureBody(note);
            return String(b.html || '').replace(/<(style|script|title)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 160);
        }
    };
})();
