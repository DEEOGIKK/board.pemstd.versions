/* ==========================================================
 * PEMSTD BOARD — Import file ke Documents (notes-import.js) [Tauri]
 * Load SETELAH notes.js. API: NI.importFiles(FileList|File[])
 *
 * PRINSIP: tidak ada data yang dibuang.
 *  - File ASLI selalu disalin byte-per-byte ke <project>/notes/files/<nama asli> dan dicatat di note.source.
 *  - DOCX  -> HTML hasil parser sendiri (tanpa library): gaya run/paragraf, heading, list bertingkat, tabel (merge sel),
 *             gambar ukuran penuh, hyperlink, catatan kaki, header/footer, page break, margin halaman dari sectPr.
 *  - PDF   -> tiap halaman dirender (pdf.js di pdf/) jadi gambar resolusi tinggi: tampilan PERSIS sama.
 *  - Gambar-> data URL dari byte asli (tanpa resize / kompresi ulang).
 *  - CSV/TSV -> tabel; HTML -> disanitasi; teks & kode -> semua baris apa adanya (spasi/tab dipertahankan).
 *  - Format lain (xlsx, pptx, rtf, zip, dst) -> kartu lampiran + file asli tersimpan utuh.
 * ========================================================== */
const NI = (function () {
    'use strict';
    const tauriInvoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
    const $ = (id) => document.getElementById(id);
    const status = (m) => { try { if (typeof updateStatus === 'function') updateStatus(m); } catch (_) { /* abaikan */ } };
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const extOf = (n) => { const m = /\.([^./\\]+)$/.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
    const baseOf = (n) => String(n || '').replace(/\.[^./\\]*$/, '') || 'Dokumen';
    const fmtSize = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
    const r2 = (v) => Math.round(v * 100) / 100;
    const px = (tw) => r2(tw / 15);

    const IMG = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'tif', 'tiff']);
    const IMG_OK = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
    const CSVX = new Set(['csv', 'tsv']);
    const HTMLX = new Set(['html', 'htm', 'xhtml']);
    const CODEX = new Set(['js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'cs', 'py', 'java', 'c', 'h', 'cpp', 'hpp', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'toml', 'sh', 'bat', 'ps1', 'sql', 'lua', 'gd', 'shader', 'cginc', 'hlsl', 'glsl', 'php', 'rb', 'go', 'rs', 'kt', 'swift', 'vue', 'svelte', 'unity', 'prefab', 'asset', 'meta', 'gitignore', 'env']);
    const TEXTX = new Set(['txt', 'md', 'markdown', 'log', 'srt', 'vtt', 'rtf_txt', 'nfo']);

    /* ---------------- util biner ---------------- */
    const u16 = (v, o) => v[o] | (v[o + 1] << 8);
    const u32 = (v, o) => (v[o] | (v[o + 1] << 8) | (v[o + 2] << 16) | (v[o + 3] << 24)) >>> 0;
    function b64(u8) { let s = ''; const k = 0x8000; for (let i = 0; i < u8.length; i += k) s += String.fromCharCode.apply(null, u8.subarray(i, i + k)); return btoa(s); }
    async function inflateRaw(u8) {
        if (typeof DecompressionStream === 'function') {
            const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
            return new Uint8Array(await new Response(s).arrayBuffer());
        }
        throw new Error('Browser WebView tidak mendukung DecompressionStream deflate-raw');
    }
    function readZip(buf) {
        const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
        let e = -1;
        for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (u32(u8, i) === 0x06054b50) { e = i; break; }
        if (e < 0) throw new Error('Bukan file ZIP/DOCX yang valid');
        const n = u16(u8, e + 10), dec = new TextDecoder(), files = new Map();
        let p = u32(u8, e + 16);
        for (let i = 0; i < n; i++) {
            if (u32(u8, p) !== 0x02014b50) break;
            const method = u16(u8, p + 10), csz = u32(u8, p + 20), nl = u16(u8, p + 28), el = u16(u8, p + 30), cl = u16(u8, p + 32), lo = u32(u8, p + 42);
            files.set(dec.decode(u8.subarray(p + 46, p + 46 + nl)), { method, csz, lo });
            p += 46 + nl + el + cl;
        }
        return {
            has: (nm) => files.has(nm),
            async get(nm) {
                const f = files.get(nm); if (!f) return null;
                const s = f.lo + 30 + u16(u8, f.lo + 26) + u16(u8, f.lo + 28), raw = u8.subarray(s, s + f.csz);
                return f.method === 0 ? raw.slice() : inflateRaw(raw);
            }
        };
    }

    /* ---------------- util XML ---------------- */
    const parseXml = (u8) => u8 ? new DOMParser().parseFromString(new TextDecoder('utf-8').decode(u8), 'application/xml') : null;
    const ch = (el, name) => { for (let c = el && el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c; return null; };
    const chs = (el, name) => { const o = []; for (let c = el && el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) o.push(c); return o; };
    const all = (el, name) => el ? Array.from(el.getElementsByTagNameNS('*', name)) : [];
    const at = (el, name) => { if (!el) return null; const v = el.getAttribute('w:' + name); return v != null ? v : el.getAttributeNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', name); };
    const val = (el, name) => at(ch(el, name), 'val');

    /* ==========================================================
     * DOCX
     * ========================================================== */
    const HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };

    function readBorder(e) {
        if (!e) return undefined;
        const v = at(e, 'val'); if (!v || v === 'nil' || v === 'none') return 'none';
        const w = Math.max(1, Math.round((+at(e, 'sz') || 4) / 6)), c = at(e, 'color');
        const st = v === 'double' ? 'double' : /dash/i.test(v) ? 'dashed' : /dot/i.test(v) ? 'dotted' : 'solid';
        return w + 'px ' + st + ' ' + (c && c !== 'auto' ? '#' + c : '#000');
    }
    function readBorders(el) {
        if (!el) return null;
        const o = {}; ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach(k => { const b = readBorder(ch(el, k)); if (b !== undefined) o[k] = b; });
        if (ch(el, 'start')) o.left = readBorder(ch(el, 'start')); if (ch(el, 'end')) o.right = readBorder(ch(el, 'end'));
        return o;
    }
    function readR(rp) {
        const o = {}; if (!rp) return o;
        const tog = (n) => { const e = ch(rp, n); if (!e) return undefined; const v = at(e, 'val'); return !(v === '0' || v === 'false' || v === 'off'); };
        let v;
        if ((v = tog('b')) !== undefined) o.b = v;
        if ((v = tog('i')) !== undefined) o.i = v;
        if ((v = tog('strike')) !== undefined) o.strike = v;
        if ((v = tog('dstrike')) !== undefined && v) o.strike = true;
        if ((v = tog('caps')) !== undefined) o.caps = v;
        if ((v = tog('smallCaps')) !== undefined) o.sc = v;
        const u = ch(rp, 'u'); if (u) o.u = at(u, 'val') !== 'none';
        const c = ch(rp, 'color'); if (c) { const cv = at(c, 'val'); o.color = (cv && cv !== 'auto') ? '#' + cv : null; }
        const h = ch(rp, 'highlight'); if (h) o.hl = HL[at(h, 'val')] || null;
        const sh = ch(rp, 'shd'); if (sh) { const f = at(sh, 'fill'); o.shd = (f && f !== 'auto') ? '#' + f : null; }
        const sz = ch(rp, 'sz'); if (sz) o.sz = parseInt(at(sz, 'val'), 10) / 2;
        const f = ch(rp, 'rFonts');
        if (f) { const nm = at(f, 'ascii') || at(f, 'hAnsi') || at(f, 'cs') || at(f, 'eastAsia'); if (nm) o.font = nm; const th = at(f, 'asciiTheme') || at(f, 'hAnsiTheme'); if (th) o.fontTheme = /major/i.test(th) ? 'major' : 'minor'; }
        const va = ch(rp, 'vertAlign'); if (va) o.va = at(va, 'val');
        const sp = ch(rp, 'spacing'); if (sp) o.sp = parseInt(at(sp, 'val'), 10) / 20;
        if (ch(rp, 'vanish')) o.hidden = true;
        return o;
    }
    function readP(pp) {
        const o = {}; if (!pp) return o;
        const j = ch(pp, 'jc'); if (j) o.jc = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[at(j, 'val')];
        const sp = ch(pp, 'spacing');
        if (sp) {
            const b = at(sp, 'before'), a = at(sp, 'after'), l = at(sp, 'line');
            if (b != null) o.before = +b; if (a != null) o.after = +a;
            if (at(sp, 'beforeAutospacing') === '1') o.before = 280; if (at(sp, 'afterAutospacing') === '1') o.after = 280;
            if (l != null) { o.line = +l; o.lineRule = at(sp, 'lineRule') || 'auto'; }
        }
        const ind = ch(pp, 'ind');
        if (ind) {
            const g = (n) => { const x = at(ind, n); return x == null ? undefined : +x; };
            const l = g('left') !== undefined ? g('left') : g('start'), r = g('right') !== undefined ? g('right') : g('end');
            if (l !== undefined) o.left = l; if (r !== undefined) o.right = r;
            if (g('firstLine') !== undefined) o.first = g('firstLine'); if (g('hanging') !== undefined) o.hang = g('hanging');
        }
        const nm = ch(pp, 'numPr');
        if (nm) { const nid = val(nm, 'numId'), il = val(nm, 'ilvl'); if (nid != null) o.numId = nid; if (il != null) o.ilvl = +il; }
        const ol = ch(pp, 'outlineLvl'); if (ol) o.outline = +at(ol, 'val');
        const sh = ch(pp, 'shd'); if (sh) { const f = at(sh, 'fill'); o.shd = (f && f !== 'auto') ? '#' + f : null; }
        const bd = ch(pp, 'pBdr'); if (bd) o.bdr = readBorders(bd);
        const pb = ch(pp, 'pageBreakBefore'); if (pb) o.pbb = at(pb, 'val') !== '0' && at(pb, 'val') !== 'false';
        return o;
    }
    function loadStyles(doc) {
        const S = { map: new Map(), defR: {}, defP: {}, defPId: null };
        if (!doc) return S;
        const root = doc.documentElement, dd = ch(root, 'docDefaults');
        if (dd) { S.defR = readR(ch(ch(dd, 'rPrDefault'), 'rPr')); S.defP = readP(ch(ch(dd, 'pPrDefault'), 'pPr')); }
        chs(root, 'style').forEach(s => {
            const id = at(s, 'styleId'), type = at(s, 'type');
            const tp = ch(s, 'tblPr');
            S.map.set(id, { type, name: (val(s, 'name') || '').toLowerCase(), based: val(s, 'basedOn'), r: readR(ch(s, 'rPr')), p: readP(ch(s, 'pPr')), tbl: tp ? readBorders(ch(tp, 'tblBorders')) : null });
            if (type === 'paragraph' && at(s, 'default') === '1') S.defPId = id;
        });
        return S;
    }
    function loadNumbering(doc) {
        const N = { abs: new Map(), nums: new Map() };
        if (!doc) return N;
        const root = doc.documentElement;
        chs(root, 'abstractNum').forEach(a => {
            const lv = {};
            chs(a, 'lvl').forEach(l => {
                const pp = readP(ch(l, 'pPr'));
                lv[+at(l, 'ilvl')] = { fmt: val(l, 'numFmt') || 'decimal', text: val(l, 'lvlText') || '', start: +(val(l, 'start') || 1), left: pp.left || 0, hang: pp.hang || 0 };
            });
            N.abs.set(at(a, 'abstractNumId'), lv);
        });
        chs(root, 'num').forEach(n => {
            const ov = {}; chs(n, 'lvlOverride').forEach(o => { const so = ch(o, 'startOverride'); if (so) ov[+at(o, 'ilvl')] = +at(so, 'val'); });
            N.nums.set(at(n, 'numId'), { aid: val(n, 'abstractNumId'), ov });
        });
        return N;
    }
    function chain(C, id) {
        const out = []; let g = 0;
        while (id && C.styles.map.has(id) && g++ < 20) { const s = C.styles.map.get(id); out.unshift(s); id = s.based; }
        return out;
    }
    function effP(C, sid, direct) {
        const o = Object.assign({}, C.styles.defP);
        chain(C, sid || C.styles.defPId).forEach(s => Object.assign(o, s.p));
        return Object.assign(o, direct);
    }
    function effR(C, sid, rsid, direct) {
        const o = Object.assign({}, C.styles.defR);
        chain(C, sid || C.styles.defPId).forEach(s => Object.assign(o, s.r));
        chain(C, rsid).forEach(s => Object.assign(o, s.r));
        return Object.assign(o, direct);
    }
    function headingLevel(C, sid) {
        const ch2 = chain(C, sid);
        for (let i = ch2.length - 1; i >= 0; i--) { const m = /^heading\s*(\d)/.exec(ch2[i].name); if (m) return Math.min(6, +m[1]); if (ch2[i].name === 'title') return 1; }
        return 0;
    }
    function runCss(C, e) {
        const a = [], f = e.font || (e.fontTheme && C.theme[e.fontTheme]);
        if (f) a.push("font-family:'" + String(f).replace(/['";\\<]/g, '') + "'");
        a.push('font-size:' + r2((e.sz || 11) * 4 / 3) + 'px');
        a.push('font-weight:' + (e.b ? 'bold' : 'normal'));
        if (e.i) a.push('font-style:italic');
        const td = []; if (e.u) td.push('underline'); if (e.strike) td.push('line-through');
        if (td.length) a.push('text-decoration:' + td.join(' '));
        if (e.color) a.push('color:' + e.color);
        const bg = e.hl || e.shd; if (bg) a.push('background-color:' + bg);
        if (e.caps) a.push('text-transform:uppercase'); if (e.sc) a.push('font-variant:small-caps');
        if (e.sp) a.push('letter-spacing:' + r2(e.sp * 4 / 3) + 'px');
        return a.join(';');
    }
    const fixSp = (s) => s.replace(/\t/g, '\u00a0\u00a0\u00a0\u00a0').replace(/ {2,}/g, (m) => ' ' + '\u00a0'.repeat(m.length - 1));

    /* gambar */
    const REL_NS_IMG = /\/image$/i;
    async function bytesToDataUrl(u8, ext, warn, label) {
        if (IMG_OK[ext]) return { url: 'data:' + IMG_OK[ext] + ';base64,' + b64(u8) };
        const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'ico' ? 'image/x-icon' : ext === 'avif' ? 'image/avif' : (ext === 'tif' || ext === 'tiff') ? 'image/tiff' : '';
        if (mime) {
            try {
                const bl = new Blob([u8], { type: mime }), u = URL.createObjectURL(bl);
                const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
                const w = im.naturalWidth || 800, h = im.naturalHeight || 600, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
                cv.getContext('2d').drawImage(im, 0, 0, w, h); URL.revokeObjectURL(u);
                return { url: cv.toDataURL('image/png'), w, h };
            } catch (_) { /* jatuh ke peringatan */ }
        }
        warn.push('Gambar format .' + ext + ' (' + label + ') tidak bisa ditampilkan; ada di file asli.');
        return null;
    }
    const normPath = (base, target) => {
        if (/^\//.test(target)) return target.slice(1);
        const parts = (base + '/' + target).split('/'), out = [];
        parts.forEach(p => { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
        return out.join('/');
    };
    async function prepPart(C, partName) {
        const dir = partName.replace(/[^/]*$/, ''), rn = dir + '_rels/' + partName.replace(/^.*\//, '') + '.rels';
        const P = { rels: new Map(), imgs: new Map() };
        const rx = C.zip.has(rn) ? parseXml(await C.zip.get(rn)) : null;
        if (rx) {
            for (const r of chs(rx.documentElement, 'Relationship')) {
                const id = r.getAttribute('Id'), type = r.getAttribute('Type') || '', mode = r.getAttribute('TargetMode'), target = r.getAttribute('Target') || '';
                P.rels.set(id, { target, mode, type });
                if (REL_NS_IMG.test(type) && mode !== 'External') {
                    const full = normPath(dir.replace(/\/$/, ''), target);
                    try { const u8 = await C.zip.get(full); if (u8) { const d = await bytesToDataUrl(u8, extOf(full), C.warn, full.replace(/^.*\//, '')); if (d) P.imgs.set(id, d); } } catch (e) { C.warn.push('Gagal membaca gambar ' + target); }
                }
            }
        }
        return P;
    }

    function pushItem(out, key, pre, post, h) {
        const last = out[out.length - 1];
        if (key && last && last.k === key) last.h += h; else out.push({ k: key, pre, post, h });
    }
    function imgHtml(C, rid, w, h, alt) {
        const d = C.P.imgs.get(rid); if (!d) return '';
        let wd = w || d.w, ht = h || d.h;
        const a = ['src="' + d.url + '"']; if (alt) a.push('alt="' + esc(String(alt).slice(0, 180)) + '"');
        if (wd && ht) { a.push('width="' + Math.round(wd) + '"'); a.push('height="' + Math.round(ht) + '"'); }
        return '<img ' + a.join(' ') + '>';
    }
    function drawingItems(C, dr, out) {
        const ext = all(dr, 'extent')[0], w = ext ? (+ext.getAttribute('cx') || 0) / 9525 : 0, h = ext ? (+ext.getAttribute('cy') || 0) / 9525 : 0;
        const dp = all(dr, 'docPr')[0], alt = dp ? (dp.getAttribute('descr') || '') : '';
        const blips = all(dr, 'blip');
        blips.forEach(b => { const rid = b.getAttribute('r:embed'); const hh = imgHtml(C, rid, blips.length === 1 ? w : 0, blips.length === 1 ? h : 0, alt); if (hh) out.push({ k: null, pre: '', post: '', h: hh }); });
        const gd = all(dr, 'graphicData')[0], uri = gd ? (gd.getAttribute('uri') || '') : '';
        if (/chart/i.test(uri)) C.warn.push('Grafik (chart) tidak diimpor sebagai objek; lihat file asli.');
        else if (/diagram/i.test(uri)) C.warn.push('SmartArt tidak diimpor sebagai objek; lihat file asli.');
        all(dr, 'txbxContent').forEach(tx => { const bl = []; collect(C, tx, bl); const html = emit(C, bl); if (html) out.push({ after: html }); });
    }
    function procRun(C, node, st, eff, out) {
        for (const c of chs(node)) {
            switch (c.localName) {
                case 't': text(c.textContent); break;
                case 'tab': text('\t'); break;
                case 'br': case 'cr': if (at(c, 'type') === 'page') out.push({ pb: true }); else pushItem(out, st.key, st.pre, st.post, '<br>'); break;
                case 'noBreakHyphen': text('\u2011'); break;
                case 'sym': { const cc = parseInt(at(c, 'char') || '0', 16); if (cc) text(String.fromCharCode(cc >= 0xF000 ? cc - 0xF000 : cc)); break; }
                case 'footnoteReference': case 'endnoteReference': {
                    const id = at(c, 'id'), kind = c.localName === 'footnoteReference' ? 'f' : 'e', k = kind + id;
                    let n = C.fnOrder.indexOf(k); if (n < 0) { C.fnOrder.push(k); n = C.fnOrder.length - 1; }
                    out.push({ k: null, pre: '', post: '', h: '<sup>[' + (n + 1) + ']</sup>' }); break;
                }
                case 'drawing': drawingItems(C, c, out); break;
                case 'pict': case 'object': {
                    const im = all(c, 'imagedata')[0]; if (im) { const rid = im.getAttribute('r:id'); const hh = imgHtml(C, rid, 0, 0, ''); if (hh) out.push({ k: null, pre: '', post: '', h: hh }); }
                    else if (c.localName === 'object') C.warn.push('Objek tersemat (OLE) tidak diimpor; lihat file asli.');
                    all(c, 'txbxContent').forEach(tx => { const bl = []; collect(C, tx, bl); const html = emit(C, bl); if (html) out.push({ after: html }); });
                    break;
                }
                case 'AlternateContent': { const choice = ch(c, 'Choice') || ch(c, 'Fallback'); if (choice) procRun(C, choice, st, eff, out); break; }
                default: break;
            }
        }
        function text(v) {
            if (!v) return;
            pushItem(out, st.key, st.pre, st.post, fixSp(esc(v)));
        }
    }
    function runOf(C, r, st, out) {
        const rpEl = ch(r, 'rPr'), rs = rpEl ? val(rpEl, 'rStyle') : null, eff = effR(C, st.pStyle, rs, readR(rpEl));
        if (eff.hidden) return;
        const css = runCss(C, eff);
        let pre = '<span style="' + css + '">', post = '</span>';
        if (eff.va === 'superscript') { pre = '<sup>' + pre; post += '</sup>'; } else if (eff.va === 'subscript') { pre = '<sub>' + pre; post += '</sub>'; }
        if (st.link) { pre = '<a href="' + esc(st.link) + '">' + pre; post += '</a>'; }
        procRun(C, r, { pStyle: st.pStyle, key: pre, pre, post }, eff, out);
    }
    function walkInline(C, el, st, out) {
        for (const c of chs(el)) {
            switch (c.localName) {
                case 'r': runOf(C, c, st, out); break;
                case 'hyperlink': {
                    const rid = c.getAttribute('r:id'), rel = rid && C.P.rels.get(rid), href = rel && rel.mode === 'External' ? rel.target : null;
                    walkInline(C, c, Object.assign({}, st, { link: href && /^(https?:|mailto:)/i.test(href) ? href : null }), out); break;
                }
                case 'sdt': walkInline(C, ch(c, 'sdtContent') || c, st, out); break;
                case 'ins': case 'smartTag': case 'fldSimple': case 'customXml': case 'moveTo': case 'bdo': case 'dir': case 'sdtContent': walkInline(C, c, st, out); break;
                case 'oMath': case 'oMathPara': pushItem(out, null, '', '', esc(c.textContent)); break;
                default: break;
            }
        }
    }
    function lineHeight(e) {
        if (e.line == null) return '';
        return e.lineRule === 'auto' ? 'line-height:' + r2(e.line / 240) : 'line-height:' + px(e.line) + 'px';
    }
    function pCss(e, inList) {
        const a = [];
        if (e.jc) a.push('text-align:' + e.jc);
        a.push('margin-top:' + px(e.before || 0) + 'px', 'margin-bottom:' + px(e.after || 0) + 'px');
        if (!inList) {
            a.push('margin-left:' + px(e.left || 0) + 'px');
            if (e.right) a.push('margin-right:' + px(e.right) + 'px');
            if (e.hang) a.push('text-indent:-' + px(e.hang) + 'px'); else if (e.first) a.push('text-indent:' + px(e.first) + 'px');
        }
        const lh = lineHeight(e); if (lh) a.push(lh);
        if (e.shd) a.push('background-color:' + e.shd);
        if (e.bdr) ['top', 'right', 'bottom', 'left'].forEach(k => { if (e.bdr[k] && e.bdr[k] !== 'none') a.push('border-' + k + ':' + e.bdr[k]); });
        return a.join(';');
    }
    const PB = '<p class="ne-pb"><br></p>';
    function paraBlocks(C, p, blocks) {
        const pPr = ch(p, 'pPr'), sid = pPr ? val(pPr, 'pStyle') : null, eff = effP(C, sid, readP(pPr));
        const out = []; walkInline(C, p, { pStyle: sid, key: null }, out);
        const hl = eff.numId && eff.numId !== '0' ? 0 : (headingLevel(C, sid) || (eff.outline != null && eff.outline < 6 ? eff.outline + 1 : 0));
        const num = eff.numId && eff.numId !== '0' ? { id: eff.numId, lvl: eff.ilvl || 0 } : null;
        if (eff.pbb) blocks.push({ raw: PB });
        const segs = [[]], afters = [];
        out.forEach(it => { if (it.pb) segs.push([]); else if (it.after) afters.push(it.after); else segs[segs.length - 1].push(it); });
        segs.forEach((seg, si) => {
            let inner = seg.map(it => it.pre + it.h + it.post).join('');
            if (si > 0) blocks.push({ raw: PB });
            if (!inner && segs.length > 1) return;
            inner = inner.replace(/^((?:<[^>]+>)*) +/, (m, t) => t + '\u00a0');
            blocks.push({ tag: hl ? 'h' + hl : 'p', css: pCss(eff, !!num), inner: inner || '<br>', num, eff, sid });
        });
        afters.forEach(h => blocks.push({ raw: h }));
        const sp = pPr && ch(pPr, 'sectPr');
        if (sp && val(sp, 'type') !== 'continuous') blocks.push({ raw: PB });
    }

    function listInfo(C, numId, lvl) {
        const n = C.num.nums.get(numId); if (!n) return { tag: 'ul', type: 'disc', start: 1, left: 720, hang: 360 };
        const lv = (C.num.abs.get(n.aid) || {})[lvl] || { fmt: 'decimal', text: '', start: 1, left: 720 * (lvl + 1), hang: 360 };
        const st = n.ov[lvl] != null ? n.ov[lvl] : lv.start;
        if (lv.fmt === 'bullet') {
            const ch0 = lv.text.charAt(0), cp = ch0.charCodeAt(0);
            const type = (ch0 === 'o') ? 'circle' : (cp === 0xF0A7 || ch0 === '\u25AA' || ch0 === '\u25A0' || ch0 === '\u25AB') ? 'square' : (ch0 === '-' || ch0 === '\u2013') ? '"- "' : cp === 0xF0FC ? '"\u2713 "' : 'disc';
            return { tag: 'ul', type, start: 1, left: lv.left, hang: lv.hang || 360 };
        }
        const type = { decimal: 'decimal', decimalZero: 'decimal-leading-zero', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' }[lv.fmt] || 'decimal';
        return { tag: 'ol', type, start: st, left: lv.left, hang: lv.hang || 360 };
    }
    function emit(C, blocks) {
        let html = ''; const stack = [], cnt = {};
        const closeTo = (n) => { while (stack.length > n) { const s = stack.pop(); html += '</li></' + s.tag + '>'; } };
        const openList = (b, depth, parentLeft) => {
            const li = listInfo(C, b.num.id, depth), c = cnt[b.num.id] || (cnt[b.num.id] = []);
            const start = li.tag === 'ol' ? li.start + (c[depth] || 0) : 1;
            const ml = Math.max(0, px(li.left - li.hang - parentLeft));
            html += '<' + li.tag + (li.tag === 'ol' && start !== 1 ? ' start="' + start + '"' : '') + ' style="list-style-type:' + li.type + ';margin-left:' + ml + 'px;padding-left:' + px(li.hang) + 'px;margin-top:0;margin-bottom:0">';
            stack.push({ tag: li.tag, id: b.num.id, left: li.left });
        };
        blocks.forEach(b => {
            if (!b.num) { closeTo(0); html += b.raw != null ? b.raw : '<' + b.tag + ' style="' + b.css + '">' + b.inner + '</' + b.tag + '>'; return; }
            const lvl = Math.min(b.num.lvl, 8), c = cnt[b.num.id] || (cnt[b.num.id] = []);
            closeTo(lvl + 1);
            if (stack.length === lvl + 1 && stack[lvl].id !== b.num.id) closeTo(lvl);
            if (stack.length === lvl + 1) html += '</li>';
            else while (stack.length < lvl + 1) {
                if (stack.length > 0 && stack.length === lvl) { /* ok */ } else if (stack.length > 0) html += '<li style="list-style:none">';
                openList(b, stack.length, stack.length ? stack[stack.length - 1].left : 0);
                if (stack.length < lvl + 1) html += '<li style="list-style:none">';
            }
            c[lvl] = (c[lvl] || 0) + 1; for (let k = lvl + 1; k < c.length; k++) c[k] = 0;
            const inner = b.tag === 'p' ? b.inner : '<' + b.tag + ' style="margin:0">' + b.inner + '</' + b.tag + '>';
            html += '<li style="' + b.css + '">' + inner;
        });
        closeTo(0);
        return html;
    }

    /* ==========================================================
     * DAFTAR ISI
     * ========================================================== */
    const TOC_TITLE = /^(daftar\s+isi|daftar\s+konten|table\s+of\s+contents|contents|isi)$/i;
    const TOC_ENTRY = /^(.*?\S)(?:\s*[._\u00b7\u2026\u2013\u2014\-]{2,}\s*|\s{3,})([0-9]{1,4}|[ivxlcdm]{1,7})$/i;
    const TOC_MDLINK = /^(\s*)[-*+]\s+\[(.+?)\]\(#[^)]*\)\s*$/;
    function plainOf(html) {
        return String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
            .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/\u00a0/g, ' ').replace(/[ \t]+$/, '').replace(/^[ \t]+/, '');
    }
    const tocNorm = (t) => String(t || '').toLowerCase().replace(/[\u00a0\s]+/g, ' ').replace(/^#+\s*/, '').replace(/[*_`]/g, '').replace(/\s*[._\u00b7\u2026\u2013\u2014\-]{2,}\s*([0-9]{1,4}|[ivxlcdm]{1,7})$/i, '').trim();
    function tocTitleOf(t) { return TOC_TITLE.test(String(t || '').replace(/^\s*#+\s*/, '').replace(/[*_`:]/g, '').replace(/[\u00a0\s]+/g, ' ').trim()); }
    function tocParse(text) {
        const m = TOC_ENTRY.exec(String(text || '').replace(/\u00a0/g, ' ').replace(/\s+$/, ''));
        return m ? { t: m[1].replace(/\s*[._\u00b7\u2026]+$/, '').trim(), pg: m[2] } : null;
    }
    function tocLevels(items) {
        const ms = Array.from(new Set(items.map(x => x.ind || 0))).sort((a, b) => a - b);
        items.forEach(x => {
            if (x.l) return;
            const n = /^(\d+(?:\.\d+)+)[.)]?\s/.exec(x.t);
            x.l = Math.max(1, Math.min(6, n ? n[1].split('.').length : ms.indexOf(x.ind || 0) + 1));
        });
    }
    function tocHtml(items, headIdx) {
        const head = '<p class="ne-toc-h" style="font-size:22px;font-weight:700">Daftar Isi</p>';
        return '<div class="ne-toc">' + head + items.map((e, k) => '<p class="ne-toc-i"' + (headIdx[k] >= 0 ? ' data-h="' + headIdx[k] + '"' : '') + ' style="margin-left:' + ((e.l - 1) * 24) + 'px"><span class="ne-toc-t">' + esc(e.t) + '</span><span class="ne-toc-d">&nbsp;</span><span class="ne-toc-n">' + esc(e.pg || '') + '</span></p>').join('') + '</div><p><br></p>';
    }
    function tocMatch(items, cands) {
        const used = new Set(), idx = [], promote = [];
        let hc = 0; cands.forEach(c => { if (c.isH) c.hi = hc++; });
        items.forEach(e => {
            const k = tocNorm(e.t); let hit = cands.find((c, i) => !used.has(i) && c.isH && c.key === k);
            if (!hit) hit = cands.find((c, i) => !used.has(i) && !c.isH && c.key === k);
            if (hit) { used.add(cands.indexOf(hit)); if (!hit.isH) promote.push({ c: hit, l: e.l }); }
            idx.push(hit ? hit : null);
        });
        let n = 0; const order = new Map(); cands.forEach(c => { if (c.isH || promote.some(p => p.c === c)) order.set(c, n++); });
        return { headIdx: idx.map(c => c ? order.get(c) : -1), promote };
    }
    function tocifyBlocks(C, blocks) {
        const S = C.styles, sname = (b) => { const st = b.sid && S.map.get(b.sid); return st ? st.name : ''; };
        const styleLv = (b) => { const m = /^toc\s*(\d)$/.exec(sname(b)); return m ? +m[1] : 0; };
        const isStyleHead = (b) => /^toc\s*heading$/.test(sname(b)) || /^(table of contents|contents)\s*heading$/.test(sname(b));
        const txt = (b) => plainOf(b.inner);
        let i = 0;
        while (i < blocks.length) {
            const b = blocks[i];
            if (b.raw != null || !b.tag) { i++; continue; }
            let j = i, items = [], hasTitle = false;
            if (isStyleHead(b) || (!b.num && /^p$|^h\d$/.test(b.tag) && tocTitleOf(txt(b)))) { hasTitle = true; j = i + 1; }
            const startEntries = j;
            while (j < blocks.length) {
                const e = blocks[j]; if (e.raw != null || !e.tag) break;
                const t = txt(e); if (!t) { if (items.length) break; j++; continue; }
                const sl = styleLv(e), pr = tocParse(t);
                if (!sl && !(pr && !e.num && !/^h\d$/.test(e.tag))) break;
                const ml = /margin-left:([\d.]+)px/.exec(e.css || '');
                items.push({ t: pr ? pr.t : t, pg: pr ? pr.pg : '', l: sl || 0, ind: ml ? +ml[1] : 0 });
                j++;
            }
            const minEntries = hasTitle ? 2 : 1, styleBased = items.length && j > startEntries && blocks.slice(startEntries, j).some(x => x.tag && styleLv(x));
            if (items.length < minEntries || (!hasTitle && !styleBased && items.length < 3)) { i++; continue; }
            tocLevels(items);
            const cands = [];
            blocks.forEach((x, k) => {
                if (k >= i && k < j) return;
                if (x.raw != null || !x.tag || x.num) return;
                const isH = /^h[1-6]$/.test(x.tag); if (!isH && x.tag !== 'p') return;
                const key = tocNorm(txt(x)); if (key) cands.push({ b: x, key, isH });
            });
            const m = tocMatch(items, cands);
            m.promote.forEach(p => { p.c.b.tag = 'h' + Math.max(1, Math.min(6, p.l)); });
            blocks.splice(i, j - i, { raw: tocHtml(items, m.headIdx) });
            C.tocFound = true; i++;
        }
        return blocks;
    }
    function tocFromLines(lines) {
        for (let i = 0; i < lines.length; i++) {
            if (!tocTitleOf(lines[i])) continue;
            let j = i + 1, items = [];
            while (j < lines.length) {
                const raw = lines[j];
                if (!raw.trim()) { if (items.length) break; j++; continue; }
                const md = TOC_MDLINK.exec(raw), pr = md ? null : tocParse(raw.trim()), ind = (/^[ \t]*/.exec(raw)[0].replace(/\t/g, '    ')).length;
                if (md) items.push({ t: md[2].trim(), pg: '', l: Math.max(1, Math.min(6, Math.floor(md[1].replace(/\t/g, '    ').length / 2) + 1)), ind });
                else if (pr) items.push({ t: pr.t, pg: pr.pg, l: 0, ind });
                else break;
                j++;
            }
            if (items.length >= 2) { tocLevels(items); return { start: i, end: j, items }; }
        }
        return null;
    }

    /* tabel */
    function tableHtml(C, t) {
        const tPr = ch(t, 'tblPr'), sid = tPr ? val(tPr, 'tblStyle') : null;
        let tb = {}; chain(C, sid).forEach(s => { if (s.tbl) tb = Object.assign(tb, s.tbl); });
        const dbd = tPr ? readBorders(ch(tPr, 'tblBorders')) : null; if (dbd) tb = Object.assign(tb, dbd);
        const mar = (el, k, d) => { const e = el && ch(ch(el, 'tblCellMar') || ch(el, 'tcMar') || el, k); return e && at(e, 'w') != null ? +at(e, 'w') : d; };
        const defMar = { l: mar(tPr, 'left', mar(tPr, 'start', 108)), r: mar(tPr, 'right', mar(tPr, 'end', 108)), t: mar(tPr, 'top', 0), b: mar(tPr, 'bottom', 0) };
        let grid = chs(ch(t, 'tblGrid'), 'gridCol').map(g => +at(g, 'w') || 0);
        const rows = chs(t, 'tr'), open = {}, mat = [];
        rows.forEach((tr, ri) => {
            const cells = []; let col = 0;
            chs(tr).forEach(tc => {
                if (tc.localName === 'sdt') { const sc = ch(tc, 'sdtContent'); (sc ? chs(sc, 'tc') : []).forEach(x => add(x)); return; }
                if (tc.localName === 'tc') add(tc);
            });
            function add(tc) {
                const tcPr = ch(tc, 'tcPr'), span = +(tcPr && val(tcPr, 'gridSpan') || 1), vm = tcPr && ch(tcPr, 'vMerge');
                if (vm && (at(vm, 'val') || 'continue') !== 'restart') { if (open[col]) open[col].rowspan++; col += span; return; }
                let wTw = 0; for (let k = 0; k < span; k++) wTw += grid[col + k] || 0;
                if (!wTw && tcPr) { const w = ch(tcPr, 'tcW'); if (w && at(w, 'type') !== 'pct') wTw = +at(w, 'w') || 0; }
                const o = { col, span, rowspan: 1, tc, tcPr, w: wTw, ri }; cells.push(o);
                open[col] = vm ? o : null; col += span;
            }
            mat.push({ tr, cells, ncols: col });
        });
        if (!grid.length || grid.some(g => !g)) { const f = mat[0]; grid = []; if (f) f.cells.forEach(c => { for (let k = 0; k < c.span; k++) grid.push((c.w || 1440) / c.span); }); }
        const totalCols = grid.length, last = mat.length - 1;
        let body = '';
        mat.forEach((row, ri) => {
            const trh = ch(ch(row.tr, 'trPr'), 'trHeight'); let tr = '<tr' + (trh && at(trh, 'val') ? ' style="height:' + px(+at(trh, 'val')) + 'px"' : '') + '>';
            row.cells.forEach(c => {
                const tcb = c.tcPr ? readBorders(ch(c.tcPr, 'tcBorders')) || {} : {};
                const endCol = c.col + c.span >= totalCols, endRow = ri + c.rowspan - 1 >= last;
                const side = { top: tcb.top !== undefined ? tcb.top : (ri === 0 ? tb.top : tb.insideH), bottom: tcb.bottom !== undefined ? tcb.bottom : (endRow ? tb.bottom : tb.insideH), left: tcb.left !== undefined ? tcb.left : (c.col === 0 ? tb.left : tb.insideV), right: tcb.right !== undefined ? tcb.right : (endCol ? tb.right : tb.insideV) };
                const css = [];
                ['top', 'right', 'bottom', 'left'].forEach(k => css.push('border-' + k + ':' + (side[k] || 'none')));
                const sh = c.tcPr && ch(c.tcPr, 'shd'); if (sh) { const f = at(sh, 'fill'); if (f && f !== 'auto') css.push('background-color:#' + f); }
                const va = c.tcPr && val(c.tcPr, 'vAlign'); css.push('vertical-align:' + (va === 'center' ? 'middle' : va === 'bottom' ? 'bottom' : 'top'));
                const m = c.tcPr && ch(c.tcPr, 'tcMar'), pl = m ? mar(c.tcPr, 'left', defMar.l) : defMar.l, pr = m ? mar(c.tcPr, 'right', defMar.r) : defMar.r, pt = m ? mar(c.tcPr, 'top', defMar.t) : defMar.t, pbm = m ? mar(c.tcPr, 'bottom', defMar.b) : defMar.b;
                css.push('padding:' + px(pt) + 'px ' + px(pr) + 'px ' + px(pbm) + 'px ' + px(pl) + 'px');
                const bl = []; collect(C, c.tc, bl); const inner = emit(C, bl) || '<p><br></p>';
                tr += '<td' + (c.span > 1 ? ' colspan="' + c.span + '"' : '') + (c.rowspan > 1 ? ' rowspan="' + c.rowspan + '"' : '') + ' style="' + css.join(';') + '">' + inner + '</td>';
            });
            body += tr + '</tr>';
        });
        const sum = grid.reduce((a, b) => a + b, 0), jc = tPr && val(tPr, 'jc'), ind = tPr && ch(tPr, 'tblInd');
        const ts = ['width:' + px(sum) + 'px', 'table-layout:fixed', 'border-collapse:collapse'];
        if (jc === 'center') ts.push('margin-left:auto', 'margin-right:auto'); else if (ind && at(ind, 'w')) ts.push('margin-left:' + px(+at(ind, 'w')) + 'px');
        return '<table style="' + ts.join(';') + '"><colgroup>' + grid.map(g => '<col style="width:' + px(g) + 'px">').join('') + '</colgroup><tbody>' + body + '</tbody></table>';
    }

    function collect(C, parent, blocks) {
        for (const c of chs(parent)) {
            switch (c.localName) {
                case 'p': paraBlocks(C, c, blocks); break;
                case 'tbl': blocks.push({ raw: tableHtml(C, c) }); break;
                case 'sdt': { const sc = ch(c, 'sdtContent'); if (sc) collect(C, sc, blocks); break; }
                case 'customXml': case 'ins': case 'moveTo': collect(C, c, blocks); break;
                default: break;
            }
        }
    }
    async function partHtml(C, partName, rootName) {
        if (!C.zip.has(partName)) return '';
        const prev = C.P; C.P = await prepPart(C, partName);
        const doc = parseXml(await C.zip.get(partName)); const bl = []; collect(C, rootName ? ch(doc.documentElement, rootName) || doc.documentElement : doc.documentElement, bl);
        const html = emit(C, bl); C.P = prev; return html;
    }
    async function noteParts(C, partName, tag, kind) {
        if (!C.zip.has(partName)) return {};
        const prev = C.P; C.P = await prepPart(C, partName);
        const doc = parseXml(await C.zip.get(partName)), res = {};
        chs(doc.documentElement, tag).forEach(n => {
            const type = at(n, 'type'); if (type === 'separator' || type === 'continuationSeparator' || type === 'continuationNotice') return;
            const bl = []; collect(C, n, bl); res[kind + at(n, 'id')] = emit(C, bl);
        });
        C.P = prev; return res;
    }

    async function docxToHtml(buf, name) {
        const zip = readZip(buf);
        if (!zip.has('word/document.xml')) throw new Error('word/document.xml tidak ada');
        const C = { zip, warn: [], fnOrder: [], P: null, theme: {} };
        C.styles = loadStyles(zip.has('word/styles.xml') ? parseXml(await zip.get('word/styles.xml')) : null);
        C.num = loadNumbering(zip.has('word/numbering.xml') ? parseXml(await zip.get('word/numbering.xml')) : null);
        if (zip.has('word/theme/theme1.xml')) {
            const th = parseXml(await zip.get('word/theme/theme1.xml'));
            const f = (n) => { const e = all(th, n)[0], l = e && ch(e, 'latin'); return l ? l.getAttribute('typeface') : ''; };
            C.theme = { major: f('majorFont'), minor: f('minorFont') };
        }
        C.P = await prepPart(C, 'word/document.xml');
        const doc = parseXml(await zip.get('word/document.xml')), body = ch(doc.documentElement, 'body');
        const bl = []; collect(C, body, bl); tocifyBlocks(C, bl);
        let html = emit(C, bl);
        let margins = null; const sp = ch(body, 'sectPr'), pm = sp && ch(sp, 'pgMar');
        if (pm) { const g = (k) => { const v = at(pm, k); return v == null ? null : r2(+v / 567); }; margins = { top: g('top'), right: g('right'), bottom: g('bottom'), left: g('left') }; if (Object.values(margins).some(v => v == null || isNaN(v))) margins = null; }
        if (sp) {
            const pick = (kind) => { const refs = chs(sp, kind + 'Reference'); const r = refs.find(x => at(x, 'type') === 'default') || refs[0]; return r ? C.P.rels.get(r.getAttribute('r:id')) : null; };
            const hd = pick('header'), ft = pick('footer'), docP = C.P;
            if (hd) { const h = await partHtml(C, 'word/' + hd.target.replace(/^\/?word\//, ''), null); if (h && /[^\s<>]/.test(h.replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').trim())) html = h + html; }
            if (ft) { const f = await partHtml(C, 'word/' + ft.target.replace(/^\/?word\//, ''), null); if (f && /[^\s<>]/.test(f.replace(/<[^>]+>/g, '').trim())) html += f; }
            C.P = docP;
        }
        if (C.fnOrder.length) {
            const fn = Object.assign({}, await noteParts(C, 'word/footnotes.xml', 'footnote', 'f'), await noteParts(C, 'word/endnotes.xml', 'endnote', 'e'));
            html += '<p style="margin-top:12px;margin-bottom:4px"><b>Catatan</b></p>';
            C.fnOrder.forEach((k, i) => { html += '<p style="margin:0 0 2px 0"><sup>[' + (i + 1) + ']</sup> ' + String(fn[k] || '').replace(/<\/?p[^>]*>/g, ' ') + '</p>'; });
        }
        return { html: html || '<p><br></p>', margins, warn: Array.from(new Set(C.warn)) };
    }

    /* ==========================================================
     * PDF  (pdf/pdf.min.js + pdf/pdf.worker.min.js)
     * ========================================================== */
    let pdfPromise = null;
    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = src;
            sc.onload = resolve;
            sc.onerror = () => reject(new Error('Gagal memuat ' + src));
            document.head.appendChild(sc);
        });
    }
    async function loadPdf() {
        const cur = window.pdfjsLib || globalThis.pdfjsLib;
        if (cur) {
            cur.GlobalWorkerOptions.workerSrc = 'pdf/pdf.worker.min.js';
            return cur;
        }
        if (!pdfPromise) {
            pdfPromise = loadScript('pdf/pdf.min.js').then(() => {
                const lib = window.pdfjsLib || globalThis.pdfjsLib;
                if (!lib) throw new Error('Runtime PDF tidak termuat.');
                lib.GlobalWorkerOptions.workerSrc = 'pdf/pdf.worker.min.js';
                return lib;
            }).catch((err) => {
                pdfPromise = null;
                throw err;
            });
        }
        return pdfPromise;
    }
    async function pdfToHtml(buf, name) {
        const lib = await loadPdf(); let doc;
        try { doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise; }
        catch (e) {
            if (e && /password/i.test(String(e.name || e.message))) throw new Error('PDF terkunci dengan password');
            try { await loadScript('pdf/pdf.worker.min.js'); } catch (_) { /* abaikan */ }
            doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, disableWorker: true }).promise;
        }
        const n = doc.numPages, big = n > 40, scale = big ? 1.75 : 2, parts = [];
        for (let i = 1; i <= n; i++) {
            status('Mengimpor PDF “' + name + '”: halaman ' + i + '/' + n + '…');
            const page = await doc.getPage(i), vp = page.getViewport({ scale }), v1 = page.getViewport({ scale: 1 });
            const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
            const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            const url = big ? cv.toDataURL('image/jpeg', 0.92) : cv.toDataURL('image/png');
            const w = 780, h = Math.round(w * v1.height / v1.width);
            parts.push('<p style="text-align:center;line-height:0;font-size:0;margin:0"><img src="' + url + '" width="' + w + '" height="' + h + '" style="vertical-align:top"></p>' + (h <= 900 && i < n ? PB : ''));
            try { page.cleanup(); } catch (_) { /* abaikan */ } cv.width = cv.height = 0;
            await new Promise(r => setTimeout(r, 0));
        }
        try { doc.destroy(); } catch (_) { /* abaikan */ }
        return { html: parts.join(''), margins: { top: 0, right: 0, bottom: 0, left: 0 }, warn: [] };
    }

    /* ==========================================================
     * Gambar, teks, CSV, HTML, lampiran
     * ========================================================== */
    async function imageToHtml(file, buf) {
        const ext = extOf(file.name), u8 = new Uint8Array(buf), warn = [];
        let d = IMG_OK[ext] ? await bytesToDataUrl(u8, ext, warn, file.name) : await bytesToDataUrl(u8, ext, warn, file.name);
        if (!d && /^image\//.test(file.type) && IMG_OK[file.type.split('/')[1]]) d = { url: 'data:' + file.type + ';base64,' + b64(u8) };
        if (!d) return null;
        let w = d.w, h = d.h;
        if (!w) { try { const bm = await createImageBitmap(file); w = bm.width; h = bm.height; if (bm.close) bm.close(); } catch (_) { /* tanpa ukuran */ } }
        const sc = w ? Math.min(1, 600 / w) : 1;
        return { html: '<p style="text-align:center"><img src="' + d.url + '"' + (w ? ' width="' + Math.round(w * sc) + '" height="' + Math.round(h * sc) + '"' : '') + ' alt="' + esc(file.name) + '"></p>', margins: null, warn };
    }
    function decodeText(buf) {
        let t = new TextDecoder('utf-8').decode(buf);
        if (t.indexOf('\uFFFD') >= 0) { try { t = new TextDecoder('windows-1252').decode(buf); } catch (_) { /* tetap utf-8 */ } }
        return t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t;
    }
    function textToHtml(buf, ext) {
        const lines = decodeText(buf).split(/\r\n|\r|\n/), code = CODEX.has(ext);
        const st = 'margin:0;white-space:pre-wrap;tab-size:4;' + (code ? "font-family:Consolas,'Courier New',monospace;font-size:13px;line-height:1.4" : '');
        const step = lines.length > 3000 ? 50 : 1, out = [];
        const toc = (!code && step === 1) ? tocFromLines(lines) : null;
        if (toc) {
            const cands = [];
            lines.forEach((ln, k) => { if (k >= toc.start && k < toc.end) return; const key = tocNorm(ln); if (key && !/^\s*[-*+]\s/.test(ln)) cands.push({ k, key, isH: false }); });
            const m = tocMatch(toc.items, cands), lv = new Map(m.promote.map(p => [p.c.k, p.l]));
            for (let i = 0; i < lines.length; i++) {
                if (i === toc.start) { out.push(tocHtml(toc.items, m.headIdx)); i = toc.end - 1; continue; }
                if (lv.has(i)) { out.push('<h' + lv.get(i) + '>' + esc(lines[i].replace(/^\s*#+\s*/, '').trim()) + '</h' + lv.get(i) + '>'); continue; }
                out.push('<p style="' + st + '">' + (lines[i] === '' ? '<br>' : esc(lines[i])) + '</p>');
            }
            return { html: out.join(''), margins: null, warn: [] };
        }
        for (let i = 0; i < lines.length; i += step) {
            const chunk = lines.slice(i, i + step).join('\n');
            out.push('<p style="' + st + '">' + (chunk === '' ? '<br>' : esc(chunk)) + '</p>');
        }
        return { html: out.join(''), margins: null, warn: [] };
    }
    function parseCsv(t, d) {
        const rows = []; let row = [], cell = '', q = false;
        for (let i = 0; i < t.length; i++) {
            const c = t[i];
            if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
            else if (c === '"' && cell === '') q = true;
            else if (c === d) { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
            else cell += c;
        }
        if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
        return rows;
    }
    function csvToHtml(buf, ext) {
        const t = decodeText(buf), first = t.split(/\r\n|\r|\n/)[0] || '';
        const d = ext === 'tsv' ? '\t' : ((first.split(';').length > first.split(',').length) ? ';' : ',');
        const rows = parseCsv(t, d), nc = rows.reduce((m, r) => Math.max(m, r.length), 1), w = Math.max(60, Math.floor(600 / nc));
        const bd = 'border:1px solid #808080;padding:4px 6px;vertical-align:top';
        return { html: '<table style="width:' + (w * nc) + 'px;table-layout:fixed;border-collapse:collapse"><colgroup>' + ('<col style="width:' + w + 'px">').repeat(nc) + '</colgroup><tbody>' +
            rows.map(r => '<tr>' + Array.from({ length: nc }, (_, i) => '<td style="' + bd + '">' + (r[i] ? esc(r[i]).replace(/\n/g, '<br>') : '<br>') + '</td>').join('') + '</tr>').join('') + '</tbody></table><p><br></p>', margins: null, warn: [] };
    }
    function htmlToHtml(buf) {
        const d = new DOMParser().parseFromString(decodeText(buf), 'text/html');
        return { html: NE.sanitize(d.body ? d.body.innerHTML : '') || '<p><br></p>', margins: null, warn: ['Gambar/CSS eksternal pada HTML tidak ikut; gaya <style> tidak dipakai.'] };
    }
    function attachHtml(file, src, reason) {
        return '<p style="font-size:18px;font-weight:bold"> ' + esc(file.name) + '</p>' +
            '<p>Ukuran: ' + fmtSize(file.size) + ' · Tipe: ' + esc(file.type || extOf(file.name) || 'tidak diketahui') + '</p>' +
            '<p>' + esc(reason) + ' File asli tersimpan utuh di folder project: <b>notes/files/' + esc(src ? src.file : file.name) + '</b></p>';
    }

    /* ---------------- simpan file asli (byte-per-byte ke Rust backend) ---------------- */
    async function saveSource(file, buf) {
        const root = typeof activeDir !== 'undefined' ? activeDir : null;
        if (!root) return null;
        const name = await tauriInvoke('notes_save_source', {
            projectDir: root,
            fileName: file.name,
            dataBase64: b64(new Uint8Array(buf))
        });
        return { name: file.name, file: name, size: file.size, type: file.type || '', mod: file.lastModified || 0 };
    }

    /* ---------------- alur utama ---------------- */
    async function importOne(file) {
        const ext = extOf(file.name); let res = null, why = 'Format ini tidak dikonversi ke dokumen.';
        const buf = await file.arrayBuffer();
        try {
            if (ext === 'docx' || ext === 'docm' || ext === 'dotx') res = await docxToHtml(buf, file.name);
            else if (ext === 'pdf') res = await pdfToHtml(buf, file.name);
            else if (IMG.has(ext) || /^image\//.test(file.type)) res = await imageToHtml(file, buf);
            else if (CSVX.has(ext)) res = csvToHtml(buf, ext);
            else if (HTMLX.has(ext)) res = htmlToHtml(buf);
            else if (CODEX.has(ext) || TEXTX.has(ext) || /^text\//.test(file.type)) res = textToHtml(buf, ext);
        } catch (e) { console.error('[import] ' + file.name + ':', e); why = 'Konversi gagal (' + ((e && e.message) || e) + ').'; res = null; }
        let src = null;
        try { src = await saveSource(file, buf); } catch (e) { console.error('[import] simpan file asli gagal:', e); }
        if (!res) res = { html: attachHtml(file, src, why), margins: null, warn: [] };
        const id = await NW.createFromImport({ title: baseOf(file.name), html: res.html, margins: res.margins || undefined, source: src });
        return { id, warn: res.warn || [] };
    }
    let busy = false;
    async function importFiles(list) {
        const files = Array.from(list || []).filter(f => f && f.name);
        if (!files.length) return;
        if (typeof NW === 'undefined' || typeof activeProjectId === 'undefined' || !activeProjectId) { status('Buka project dulu sebelum import dokumen.'); return; }
        if (busy) { status('Import sedang berjalan…'); return; }
        busy = true;
        let lastId = null, ok = 0; const warns = [];
        try {
            for (let i = 0; i < files.length; i++) {
                status('Mengimpor “' + files[i].name + '” (' + (i + 1) + '/' + files.length + ')…');
                try { const r = await importOne(files[i]); if (r.id) { lastId = r.id; ok++; } r.warn.forEach(w => warns.push(files[i].name + ': ' + w)); }
                catch (e) { console.error('[import]', e); warns.push(files[i].name + ': gagal diimpor (' + ((e && e.message) || e) + ')'); }
            }
        } finally { busy = false; }
        if (lastId) { try { NW.openNoteById(lastId); } catch (_) { /* abaikan */ } }
        status(ok + ' dokumen diimpor.' + (warns.length ? ' Catatan: ' + warns.slice(0, 3).join(' | ') + (warns.length > 3 ? ' (+' + (warns.length - 3) + ' lagi, lihat konsol)' : '') : ''));
        if (warns.length) console.warn('[import] catatan impor:', warns);
    }

    function init() {
        const btn = $('nwImportBtn'), inp = $('nwImportFile');
        if (btn && inp) {
            btn.addEventListener('click', () => inp.click());
            inp.addEventListener('change', () => { const l = Array.from(inp.files || []); inp.value = ''; importFiles(l); });
        }
        const panel = document.querySelector('#notesWindow .nw-list-panel'), hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0;
        if (panel) {
            panel.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; panel.classList.add('drop'); } });
            panel.addEventListener('dragleave', () => panel.classList.remove('drop'));
            panel.addEventListener('drop', (e) => { panel.classList.remove('drop'); if (!hasFiles(e)) return; e.preventDefault(); importFiles(e.dataTransfer.files); });
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

    return { importFiles };
})();
