# PEMSTD BOARD — Dokumentasi Teknis (Tauri + Rust)

> **Tagline aplikasi:** *local · solo · simple* — to-do list kanban berbasis node untuk developer, disimpan langsung ke drive lokal.
> Aplikasi desktop berbasis **Tauri** (WebView + backend Rust), UI murni **vanilla HTML/CSS/JS** tanpa framework dan tanpa bundler.

---

## Daftar isi

- [0. Tentang dokumen](#0-tentang-dokumen)
- [1. Ringkasan fitur (sekilas)](#1-ringkasan-fitur-sekilas)
- [2. Arsitektur](#2-arsitektur)
- [3. Struktur data & penyimpanan di disk](#3-struktur-data--penyimpanan-di-disk)
- [4. Workspace & Project](#4-workspace--project)
- [5. Papan Kanban & Task](#5-papan-kanban--task)
- [6. Window detail task (TW)](#6-window-detail-task-tw)
- [7. Window Manager (WM) & window terlepas (DW)](#7-window-manager-wm--window-terlepas-dw)
- [8. Deadline & Kalender](#8-deadline--kalender)
- [9. Roadmap / Gantt (roadmap.js)](#9-roadmap--gantt-roadmapjs)
- [10. Tag](#10-tag)
- [11. Notch, Timer Fokus, dan efek](#11-notch-timer-fokus-dan-efek)
- [12. Documents, Flowchart, File Container, Pengaturan & i18n](#12-documents-flowchart-file-container-pengaturan--i18n)
- [13. Kontrak backend Rust: command, event, dan bentuk data](#13-kontrak-backend-rust-command-event-dan-bentuk-data)
- [14. Plugin, izin (capabilities) & konfigurasi Tauri](#14-plugin-izin-capabilities--konfigurasi-tauri)
- [15. Alur lintas modul (ringkas)](#15-alur-lintas-modul-ringkas)
- [16. Review: temuan, risiko, dan daftar periksa](#16-review-temuan-risiko-dan-daftar-periksa)

---

## 0. Tentang dokumen

Dokumentasi teknis PEMSTD BOARD: fitur, arsitektur, struktur data, dan kontrak antara frontend (JavaScript) dan backend Rust (Tauri v2).

**File frontend yang dibahas (11 file):** `index.html`, `style.css`, `boot.js`, `app.js`, `roadmap.js`, `notes.js`, `notes-import.js`, `flowchart.js`, `filecontainer.js`, `updater.js`, `locales.csv`.

- **Bagian 3–12 (frontend)** didokumentasikan langsung dari kode.
- **Bagian 13–16 (Rust / Tauri)** disusun dari kontrak yang terlihat di sisi JavaScript: nama command yang dipanggil lewat `invoke()`, argumen, bentuk nilai balik, event yang di-`listen`, dan plugin yang dipakai lewat `window.__TAURI__`. Daftar command, event, plugin, dan perilaku utamanya sudah dicocokkan dengan `src-tauri/src/lib.rs`.
- **Aset yang dirujuk frontend** dan harus ikut di `frontendDist` saat build: `icons/icon-192.png`, `icons/icon-512.png`, `icons/pemstd-logo.png`, `pdf/pdf.min.js`, `pdf/pdf.worker.min.js`.

---

## 1. Ringkasan fitur (sekilas)

| Area | Isi singkat |
|---|---|
| **Workspace & Project** | Workspace = folder induk berisi banyak project; tiap project = satu folder; pin (maks 5), arsip, rename (ikut mengganti nama folder), kunci multi-window |
| **Kanban** | 3 papan: *Available Tasks → On Progress → Completed*; drag & drop; node induk/anak (nesting); subtask berprogress; arsip task |
| **Task node** | Judul rich-text + gambar, catatan rich-text, subtask, tag, deadline (tanggal + jam), section roadmap, tautan ke Dokumen & Flowchart, window multi-task |
| **Deadline & Roadmap** | Rentang waktu project, deadline per task (dibatasi rentang project/section), roadmap Gantt dengan section berwarna |
| **Tag** | Tag berwarna per project, filter tampil/sembunyi, drag tag ke task, color picker kustom |
| **Documents** | Editor dokumen halaman A4 (paginasi, margin, TOC, tabel, gambar), import docx/pdf/gambar/csv/html/teks/kode, export docx/pdf/md |
| **Flowchart** | Kanvas tak terbatas, node rich-text + gambar, garis dengan titik belok & catatan, task-node, anti-overlap, export PNG |
| **File Container** | Manajer folder & file per project, preview multi-format, drag antar folder, drag keluar aplikasi, drop dari OS, clipboard file |
| **Notch** | Jam/tanggal/deadline, tombol cepat, **Timer Fokus** (Kerja & Istirahat) dengan mode read-only saat istirahat |
| **Pengaturan** | Bahasa (ID/EN), tema, warna aksen, zoom UI, latar belakang kustom, efek (blur, animasi), efek saat task selesai, arsip project |
| **Desktop (Tauri/Rust)** | Window frameless + kontrol kustom, fullscreen F11, konfirmasi tutup, zoom webview, notifikasi native, auto-update GitHub Releases, drag native OS, clipboard file, file watcher |

---

## 2. Arsitektur

### 2.1 Stack
- **Shell:** Tauri (kode memakai `window.__TAURI__` ⇒ `app.withGlobalTauri: true`, sesuai komentar di `updater.js`). Sintaks `core.invoke`, `getCurrentWindow`, `downloadAndInstall` menunjukkan **Tauri v2**.
- **UI:** HTML + CSS (±3.200 baris) + JS vanilla. Tanpa framework, tanpa bundler: file dimuat berurutan lewat tag `<script>`.
- **Persistensi:** semua lewat command Rust ke **file di disk** (JSON, HTML, file asli). `localStorage`/IndexedDB hanya untuk preferensi UI.
- **i18n:** `locales.csv` dibaca sinkron (XHR) saat boot; terjemahan diterapkan ke DOM lewat `MutationObserver`.

### 2.2 Urutan pemuatan skrip
`index.html` memuat `boot.js` di `<head>`, lalu di akhir `<body>`:

```
app.js → roadmap.js → notes.js → notes-import.js → flowchart.js → filecontainer.js → updater.js
```

Urutan ini penting karena modul saling memakai global satu sama lain (mis. `roadmap.js` membungkus `window.setRange` dan `window.paintNotchRange` milik `app.js`; `notes-import.js` memakai `NE`/`NW` dari `notes.js`).

### 2.3 Peta file

| File | Ukuran | Isi |
|---|---|---|
| `index.html` | 650 baris | Seluruh markup: sidebar, workspace, boards, modal task, 3 window (`#notesWindow`, `#flowWindow`, `#fileWindow`), pengaturan, kontrol window Tauri |
| `style.css` | 3.236 baris | Seluruh gaya; tema gelap/terang via `[data-theme]`; kelas mode `no-glass`, `no-fun`, `lite`, `app-idle`, `fm-rest`, `is-electron`, `is-fullscreen` |
| `boot.js` | 491 baris | Gabungan 4 bagian: `ico.js` (ikon SVG), `i18n.js`, `settings.js`, `instance-guard.js` |
| `app.js` | 3.473 baris | Window Manager (`WM`), window terlepas (`DW`), core state & Rust bridge, project lock (`PL`), kanban, task window (`TW`), drag & drop, kalender deadline, tag, kontrol window, deadline task (`TR`), notch, timer fokus |
| `roadmap.js` | 264 baris | Roadmap/Gantt per project |
| `notes.js` | 2.349 baris | `NE` (editor dokumen), `NX` (export docx/pdf/md), `NW` (window Documents) |
| `notes-import.js` | 803 baris | `NI` — importer file ke Documents |
| `flowchart.js` | 2.691 baris | `FC` — window Flowchart |
| `filecontainer.js` | 1.463 baris | `FCN` — window File Container |
| `updater.js` | 301 baris | Auto-update dari GitHub Releases |
| `locales.csv` | 549 baris | Terjemahan `id` ↔ `en` |

### 2.4 Modul global utama

| Global | Fungsi |
|---|---|
| `WM` | Window manager ala Windows (snap, maximize, divider) untuk semua `.std-win` |
| `DW` | Pembuat window mengambang "terlepas" (detach) |
| `WinZ` | Pengatur z-index window (raise/normalisasi) |
| `PL` | Project lock antar-window (BroadcastChannel + command Rust) |
| `TW` | Manajer banyak window detail task sekaligus |
| `TR` | Deadline per task (kalender + jam) |
| `NW` / `NE` / `NX` / `NI` | Documents: window / editor / export / import |
| `FC` | Flowchart |
| `FCN` | File Container |
| `I18N` | Terjemahan |
| `ICO` | Pustaka ikon SVG (`ICO.svg`, `ICO.lbl`, `ICO.has`) |
| `PERF`, `ACT` | Preferensi performa & efek task selesai |
| `PEMSTD_UPDATER` | `{ check() }` — cek update manual |

---

## 3. Struktur data & penyimpanan di disk

### 3.1 Tata letak folder

```
<Workspace>/
├─ pemstd-workspace.json          ← file penanda workspace (WS_MARKER)
└─ <Nama Project>/                ← satu folder per project (nama folder = id project)
   ├─ project.json                ← database project (PROJECT_DB)
   ├─ images/                     ← gambar judul task (save_title_image)
   ├─ videos/  sounds/            ← subfolder yang selalu dibuat saat project dibuka
   ├─ notes/
   │  ├─ <judul dokumen>.html     ← isi tiap Dokumen (HTML + meta pemstd-note-id)
   │  └─ files/<nama asli>        ← salinan byte-per-byte file yang di-import
   ├─ flowchart/<id>.json         ← satu file per flowchart (FLOW_DIR)
   └─ file container/<folder>/    ← isi File Container; folder "exports" selalu khusus
```

Gambar yang ditempel di judul task / node flowchart disimpan oleh command `save_title_image` (nama berkas dikembalikan, mis. dipakai sebagai `data-img="<nama>"`). Lokasi persis foldernya ditentukan Rust (tidak terlihat dari JS).

### 3.2 `project.json`

```jsonc
{
  "app": "PEMSTD BOARD",
  "type": "pemstd-project",
  "version": 2,
  "id": "...", "name": "...", "createdAt": 1700000000000,
  "pinned": true, "pinAt": 1700000000000,         // maks 5 project ter-pin
  "archived": true, "archivedAt": 0, "status": "diarsipkan",
  "range": { "start": "2026-01-01", "end": "2026-03-01", "startTime": "09:00", "endTime": "17:00" },
  "tags": [ { "id": "...", "name": "Bug", "color": "#ef4444" } ],
  "roadmap": [ { "id": "rm…", "name": "Section 1", "color": "#…", "start": "…", "end": "…" } ],
  "tasks": [ /* lihat 3.3 */ ],
  "notes": [ /* metadata dokumen: id,title,file,margins,source,linkedTasks,createdAt,updatedAt */ ],
  "flowcharts": [ /* hanya legacy; kini dipindah ke flowchart/<id>.json */ ]
}
```

Kompatibilitas lama: bila `project.json` berupa **array** (format lama) maka dianggap daftar task dan dibungkus metadata baru; catatan lama yang masih memuat `content` dimigrasikan ke folder `notes/`; flowchart lama di dalam `project.json` dimigrasikan ke `flowchart/`.

### 3.3 Objek task

| Field | Keterangan |
|---|---|
| `id` | angka (`Date.now()`) |
| `text`, `html` | judul polos & versi rich-text (hanya tag aman: b/i/u/s/ul/ol/li/br/div/img) |
| `status` | `available` \| `today` \| `completed` (+ `completed` boolean) |
| `note` | catatan HTML (catatan lama otomatis **digabung ke judul** saat load) |
| `subtasks` | `[{id, text, done}]` |
| `archived` | boolean |
| `tags` | array id tag |
| `parentId` | id node induk (hanya **1 level** nesting; siklus/lebih dalam dinormalisasi) |
| `collapsed` | status lipat anak |
| `range` | `{start,end,startTime?,endTime?}` deadline task |
| `section` | id section roadmap |
| `linkedNotes` | id dokumen tertaut |
| `linkedFlows` | id flowchart tertaut manual (tautan otomatis dihitung dari node flowchart) |

### 3.4 Penyimpanan otomatis
- **Auto-save** 350–400 ms setelah perubahan (`scheduleAutoSave` / `scheduleSave`), `Ctrl+S` = simpan paksa (`forceSave`, juga mem-flush Dokumen & Flowchart).
- Sebelum disimpan, command `save_project` menerima objek lengkap `{...meta, tasks, notes, flowcharts?}`.
- Mengubah metadata project yang **tidak sedang dibuka** (pin/arsip/pulihkan): baca mentah → `backup_project` → ubah → `save_project`.
- Saat tab/window disembunyikan atau ditutup: Dokumen di-flush; saat konfirmasi tutup aplikasi: `NW.flush`, `FC.flush`, `autoSaveFile` dijalankan paralel dengan batas tunggu **1,5 dtk**.

---

## 4. Workspace & Project

### 4.1 Workspace
- **Buat Workspace** (`+ Buat Workspace`): pilih folder induk lewat dialog native, ketik nama (default *PEMSTD Workspace*) → Rust membuat folder + file penanda `pemstd-workspace.json`.
- **Buka workspace yang sudah ada**: pilih folder; divalidasi lewat file penanda.
- **Menu pill workspace (⋯):** Refresh daftar project · Refresh aplikasi · Buka workspace lain… · Buat workspace baru… · Tutup workspace (isi folder tidak diubah).
- **Path workspace terakhir** disimpan di `localStorage` (`pemstd.workspacePath`) dan diverifikasi otomatis saat aplikasi dibuka.
- **Engine gate / "Start Engine":** bila workspace dikenal tapi belum terverifikasi, seluruh app tampil hitam-putih dan tombol *Start Engine* menyalakan ulang (verifikasi + scan project). Teks sambutan berubah sesuai kondisi (belum ada workspace / engine mati / kosong / siap).
- **Auto-rescan:** daftar project dipindai ulang diam-diam saat window mendapat fokus (jeda minimal 2 dtk); bila project yang sedang dibuka sudah hilang dari disk, project otomatis ditutup dengan pesan status.
- **Splash** logo 3 detik saat startup.
- **Refresh aplikasi:** simpan paksa → `location.reload()` → project yang sama dibuka kembali otomatis (via `sessionStorage`) dengan pesan status.

### 4.2 Project
- **New Project:** dialog nama (maks 60 karakter) → folder baru di dalam workspace → langsung dibuka.
- **Sidebar:** urutan = ter-pin dulu (berdasarkan `pinAt`), lalu terbaru; label *"Terakhir dilihat"* untuk project yang terakhir dibuka.
- **Rename project:** nama folder di disk **ikut berubah** (`rename_project`); setelah itu aplikasi reload otomatis dan membuka kembali project tersebut. Project yang dibuka di window lain tidak bisa di-rename.
- **Pin:** maksimal **5** project; project ter-pin bisa **diurutkan dengan drag & drop** di sidebar.
- **Klik kanan project:** *Pin ke atas / Lepas pin*, *Arsipkan project*, *Tampilkan di folder* (buka di file explorer).
- **Arsip project:** hanya menandai `archived: true` + `status: "diarsipkan"` di `project.json` — **folder tidak diubah**. Dipulihkan lewat *Pengaturan › Arsip Projek › Pulihkan*.
- **Nama aman:** karakter terlarang (`\ / : * ? " < > |` dan kontrol) diganti `-`, titik di awal/akhir dibuang, maks 60 karakter.

### 4.3 Kunci project multi-window (`PL`)
Mencegah dua jendela membuka project yang sama:
- **Jalur web:** `BroadcastChannel` (`pemstd.proj-lock.v1`) dengan heartbeat 3 dtk dan TTL 10 dtk (lock window yang crash hilang sendiri).
- **Jalur Rust:** command `proj_claim`/`proj_release`/`proj_list`/`proj_focus` + event `proj:locks`.
- Dua window yang mengklaim bersamaan → id yang lebih kecil menang.
- Project yang dikunci tampil dengan ikon gembok + catatan *"Dibuka di jendela lain"*; mengkliknya **memfokuskan jendela pemegangnya** (`unminimize` + `setFocus`).
- Edit/pin/arsip/rename diblokir untuk project terkunci.

---

## 5. Papan Kanban & Task

### 5.1 Tiga papan
| Papan | Status | Catatan |
|---|---|---|
| **Available Tasks** | `available` | titik awal task baru |
| **On Progress** | `today` | **maksimal 5 node induk** sekaligus |
| **Completed** | `completed` | tombol **Clear** untuk menghapus semua |

Setiap papan menampilkan jumlah task. Placeholder kosong per papan memakai kunci i18n `css.empty_*`.

### 5.2 Membuat task
- Kolom input rich-text (contenteditable): **Ctrl+Enter** = buat task, **Enter** = baris baru, tombol panah di kanan = buat task.
- Mendukung **tempel gambar** langsung ke judul (disimpan via `save_title_image`).
- **Auto-list** saat mengetik: `- ` (strip), `* `/`• ` (bullet), `1.`/`1)` (nomor) diubah jadi daftar.
- Task baru otomatis mewarisi **tag yang sedang difilter**.
- Kolom input tumbuh otomatis (maks 50% tinggi layar).

### 5.3 Kartu task
- Judul rich-text + gambar, ikon catatan, rasio subtask (`2/5`), rasio anak (`↳ 1/3`).
- Tombol panah **›** di kanan: *Available → On Progress → Completed* (induk) atau langsung *Completed* (anak).
- **Bar deadline** tipis dengan warna status (belum mulai / berjalan / lewat) + tooltip detail.
- **Pill tag** berwarna (klik kanan = lepas tag dari task).
- **Topi section roadmap** (`rm-hat`) — klik membuka roadmap.
- **Grip ⋮⋮** untuk drag; klik = buka detail; **Enter** pada kartu terfokus = buka dan fokus ke catatan.

### 5.4 Drag & drop
- Pindah antar papan, atur urutan (garis drop kuning), autoscroll saat dekat tepi daftar.
- **Nesting:** lepaskan kartu di **tengah** (28%–72% tinggi) kartu lain untuk menjadikannya **node anak**. Hanya satu level; node yang sudah punya anak tidak bisa jadi anak.
- Anak mengikuti status induk; memindah induk ikut membawa seluruh anak (jika status berubah).
- Tombol lipat **▾ Sembunyikan N anak / ▸ Tampilkan N anak**.
- **Efek selesai** saat masuk Completed (lihat bagian 11.4).

### 5.5 Seleksi massal
**Shift+klik** memilih beberapa kartu → **Delete** (konfirmasi) menghapus semuanya, **Esc** membatalkan pilihan.

### 5.6 Undo / Redo
`Ctrl+Z` / `Ctrl+Y` pada level board (hingga **30** langkah). Di dalam editor teks, Ctrl+Z/Y dibiarkan untuk editor.

### 5.7 Hapus semua Completed
Tombol **Clear** → dialog yang mengharuskan **mengetik nama project** (copy-paste, cut, drop, klik kanan, dan Ctrl+V dinonaktifkan di kolom itu).

### 5.8 Arsip task
Tombol **Arsip** di header menampilkan grid arsip; task diarsipkan lewat modal (beserta seluruh anaknya) dan bisa **Dipulihkan**. Kartu arsip tidak bisa di-drag.

### 5.9 Filter tag
Tombol corong di task bar: **klik** = tampilkan hanya tag itu, **klik kanan** = coret & sembunyikan sementara (tidak disimpan), badge jumlah filter aktif, tombol *Hapus filter*.

---

## 6. Window detail task (`TW`)

Setiap task dibuka sebagai **window mengambang terpisah**, bisa banyak sekaligus (offset otomatis, z-order terkelola, bisa di-drag, tinggi bisa di-resize, tinggi otomatis menyesuaikan isi).

| Bagian | Fungsi |
|---|---|
| **Judul** | rich-text + gambar; Ctrl+B/I/U, Ctrl+Shift+S (coret); auto-list; **Ctrl+Enter** selesai; klik gambar = pilih |
| **Tombol salin judul** | *Salin untuk dokumen* (teks + gambar tertanam) dan *Salin judul* (default teks saja — "aman untuk prompt AI"; klik berulang menyalin gambar satu per satu; **Shift+klik** = teks + gambar tertanam) |
| **Status pill** | Available / On Progress / Completed / Arsip + tombol maju status di header window |
| **Breadcrumb induk** | `↳ <judul induk>` untuk membuka node induk |
| **Tag** | dropdown multi-pilih (checkbox) |
| **Deadline task** | kalender + jam (bagian 8.3) |
| **Section roadmap** | chip pilih section (bagian 9) |
| **Catatan** | rich-text (B/I/U/S, list bullet/nomor, auto-list, **paste = teks polos**), grip untuk mengubah tinggi (90–640 px), tombol **Salin semua catatan** |
| **Dokumen tertaut** | chip dokumen; tombol *Dokumen* membuka popup pemilih; klik chip membuka dokumen, ✕ melepas tautan |
| **Flowchart tertaut** | chip flowchart (otomatis dari node task + manual); `×N` bila task muncul di beberapa node |
| **Node anak** | daftar anak dengan rasio selesai |
| **Subtask** | input + Enter; checkbox, edit teks inline, hapus; **progress bar** `done/total` |
| **Footer** | Arsipkan/Pulihkan · Dokumen · Flowchart · Hapus (dengan konfirmasi; anak dinaikkan ke induk di atasnya) |

Esc menutup window teratas (atau konfirmasi yang sedang terbuka).

---

## 7. Window Manager (`WM`) & window terlepas (`DW`)

Berlaku untuk **semua** `.std-win` (Documents, Flowchart, File Container, dan window terlepas):

- **Klik 2× header** = maximize ⇄ restore.
- **Drag header ke tepi kiri/kanan** = snap setengah layar; **ke pojok** = snap seperempat; **ke tepi atas** = maximize. Ada **pratinjau area snap**.
- Drag window yang sedang maximize/snap = otomatis lepas ke ukuran semula.
- **Pembatas tengah (divider)** antar window yang ter-snap berdampingan bisa di-drag untuk mengubah rasio (minimal lebar 320 px / tinggi 200 px); **klik 2×** divider = reset 50/50.
- Tombol header: daftar (sembunyikan sidebar window), perbesar/kecilkan, minimize, tutup.
- Resize lewat handle lebar, tinggi, dan pojok.
- Tata letak menyesuaikan *safe area* atas (`--top-safe`, untuk bar window frameless/notch) dan layar sempit (≤700 px).
- **`DW`** membuat window mengambang tambahan (title, ikon, ukuran awal, onClose/onMin/onMax/onResize) dengan fitur yang sama; dipakai untuk **Detach** Dokumen, Flowchart, dan folder File Container.

---

## 8. Deadline & Kalender

### 8.1 Rentang project (garis waktu di header)
- Tombol garis `Mulai … Selesai` membuka **window kalender "Deadline"** (bisa di-drag, tidak boleh menimpa notch).
- Klik tanggal pertama lalu tanggal kedua; hover menampilkan pratinjau rentang; tanggal otomatis ditukar bila terbalik.
- Garis progres menampilkan posisi "hari ini" dan 3 status: **before / run / over**, dengan teks: *"Mulai N hari lagi"*, *"Hari ke-X dari N · sisa Y hari"*, *"Lewat N hari dari target"*. Diperbarui tiap 60 dtk dan saat window fokus.
- **Hari ini**, **Hapus**, navigasi bulan, minggu mulai Senin.

### 8.2 Jam (opsional)
Chip **Jam mulai / Jam selesai** membuka panel **roda gulir** jam & menit, preset cepat (`08:00 · 09:00 · 12:00 · 17:00 · 21:00 · 23:59`), validasi (jam selesai harus setelah jam mulai), *Kosongkan*, *Terapkan*, **Reset** kembali ke hari penuh. Dengan jam, durasi dihitung presisi (hari/jam/menit).

### 8.3 Deadline per task (`TR`)
- Kalender mini di dalam window task, **dibatasi** rentang project (atau rentang section roadmap bila task punya section); tanggal di luar batas dinonaktifkan; jam divalidasi terhadap batas project.
- Wajib mengatur deadline project dulu (jika belum: pesan status).
- Rentang task otomatis **disusutkan** bila section/rentang project berubah.

---

## 9. Roadmap / Gantt (`roadmap.js`)

Dibuka lewat tombol **"Buka Roadmap Timeline"** di kalender deadline, atau lewat topi section di kartu.

- Daftar **section** berurutan, tanpa tumpang tindih, seluruhnya berada **di dalam rentang project**.
- Tiap section: warna (color picker), nama, tanggal mulai/selesai (date picker dibatasi tetangga), jumlah task, persentase waktu terpakai, hapus (klik 2×: *"Hapus?"*).
- **Bar Gantt** bisa di-drag: geser tengah (pindah), handle kiri/kanan (ubah mulai/selesai), dibatasi section tetangga; penanda hari ini.
- **+ Tambah section**: otomatis mengisi celah kosong pertama (default 7 hari), warna bergilir; ditolak bila rentang penuh.
- Task di-assign ke section lewat chip (*Tanpa section* = lepas); deadline task otomatis disusutkan ke rentang section.
- **Mengubah rentang project** → semua section **diskalakan proporsional**; ditolak jika rentang lebih pendek dari jumlah section.
- **Menghapus deadline project** menghapus roadmap juga — perlu **klik dua kali** dalam 4 detik.
- Segmen berwarna ditampilkan juga di **garis notch**, dan info section aktif ditambahkan ke teks notch (*"nama · N% waktu terpakai · sisa N hari"*).
- Seluruh kontrol dinonaktifkan saat **Mode Istirahat**.

---

## 10. Tag

- **Window Tag** (tombol ikon tag): daftar tag dengan grip, swatch warna, nama (edit inline, maks 24 karakter), tombol hapus **2 langkah** (✕ → *Hapus?*); form tambah (nama + warna + Enter/+). Nama tag unik (tanpa membedakan huruf besar/kecil).
- **Color picker kustom:** 16 swatch preset, kotak saturasi/value, slider hue, input HEX (3 atau 6 digit), preview, dan **EyeDropper** (ambil warna dari layar) bila WebView mendukung.
- **Drag tag** (dari window Tag maupun dari popup filter) ke kartu task atau window task untuk memberi tag; duplikat ditolak.
- Menghapus tag membersihkannya dari seluruh task & filter.

---

## 11. Notch, Timer Fokus, dan efek

### 11.1 Notch (tengah-atas)
Menampilkan **hari · tanggal · jam** (mengikuti bahasa) dan **garis deadline** project. Saat di-hover mengembang menjadi info deadline + tombol cepat: **Documents, Flowchart, File Container, Deadline, Tag, Arsip** (dengan badge jumlah), dan dua tombol timer.

### 11.2 Timer Fokus
Label di sebelah jam: `- Mode Fokus` / `- Mode Kerja mm:ss` / `- Istirahat mm:ss`.

| | **Mode Kerja** | **Istirahat** |
|---|---|---|
| Durasi default | 60 menit | 30 menit |
| Maksimum | 720 menit | **60 menit** |
| Pilihan cepat | 1 jam, 2 jam, Custom, Sampai jam | 30 menit, 1 jam, Custom, Sampai jam |
| Bisa dihentikan? | Ya, dengan verifikasi (lihat catatan di bawah) | Ya, dengan verifikasi |

- **Klik** = mulai (harus **mengetik** teks verifikasi `mode kerja HH:MM` / `istirahat HH:MM` — jam berakhir; paste dinonaktifkan). **Klik kanan** = atur durasi.
- **Menghentikan timer** (klik tombol yang sedang berjalan): ketik nama mode + **jam sekarang** (toleransi 1 menit). Catatan: komentar di kode menyebut *Mode Kerja tidak bisa dihentikan*, tetapi logika `onBtn()` memanggil `openStop()` untuk kedua mode — jadi pada implementasi saat ini **keduanya bisa dihentikan** dengan verifikasi.
- Hanya satu timer aktif; timer lain terkunci. Status tersimpan di `localStorage` (`pmFokusTimer.v1`) sehingga bertahan lewat restart bila belum habis.
- **Saat timer habis:** bunyi beep 3×, notifikasi **native** (`__TAURI__.notification`, fallback Web Notification), dan dialog alert dengan lonceng.
- **Mode Istirahat = read-only global:** semua input, contenteditable, checkbox, tombol berisiko (hapus/baru/tambah/import/export/rename/arsip/tautkan/undo/dll.), drag, paste, dan interaksi canvas flowchart diblokir pada Documents, Flowchart, File Container, boards, dan window task. Hanya aksi salin/tutup/minimize/perbesar/zoom/preview yang diizinkan. Mode ini dipulihkan juga setelah restart bila istirahat masih berjalan.

### 11.3 Mode performa & utilitas
- **Idle:** saat window kehilangan fokus/tersembunyi, animasi dijeda otomatis (`html.app-idle`) untuk menghemat CPU.
- **`Ctrl+Shift+L`:** *Mode ringan (tes performa)* — mematikan blur, shadow, filter, dan latar untuk membandingkan performa.
- `content-visibility:auto` untuk kartu task dan node flowchart besar.

### 11.4 Efek saat task selesai
- **Partikel confetti** dari posisi task (warna mengikuti warna aksen) — 20–200 partikel.
- **Screenshake** pada sidebar & main — kekuatan 1–10, durasi 200–1500 ms.
- Papan Completed berdenyut (`celebrate`).
- Otomatis mati bila `prefers-reduced-motion`, **Entertain me** dimatikan, atau toggle masing-masing dimatikan.
- Tombol **Coba efek** di pengaturan untuk pratinjau.

---

## 12. Documents, Flowchart, File Container, Pengaturan & i18n

### 12.1 Documents (`NE` editor · `NX` export · `NW` window · `NI` import)

**Penyimpanan**
- Satu dokumen = satu file `<project>/notes/<judul>.html`; metadata (id, title, file, margins, source, linkedTasks, timestamp) ada di `project.json › notes`.
- Nama file mengikuti judul. JS mengirim `takenFiles` (nama yang dipakai dokumen lain) supaya Rust menghasilkan **nama unik**; Rust mengembalikan nama final dan JS menyimpannya di `note.file`.
- Mengganti judul → `notes_rename_file`; menghapus dokumen → `notes_delete_file` (file `.html` + file sumber import bila ada). Bila file hilang saat dibuka, `notes_read_file` mengembalikan `null` dan UI menampilkan pesan status.

**Editor**
- Halaman **A4** dengan paginasi otomatis, margin per dokumen, zoom, toolbar seleksi mengambang, dan **daftar isi (TOC)**; page break memakai class `ne-pb`.
- Format: ukuran font bertahap `8–72`, 12 warna preset, blok `Paragraf / Judul 1–6`, bullet (bulat, lingkaran, kotak, strip), penomoran (angka, huruf kecil/besar, romawi), jarak baris `1 – 3`, tabel, gambar, blockquote, hr, pre/code, tautan.
- **Sanitizer** (dipakai saat load, paste, dan export) memakai daftar putih: tag `A, B, STRONG, I, EM, U, S, SUB, SUP, SPAN, P, DIV, BR, H1–H6, UL, OL, LI, TABLE…, IMG, BLOCKQUOTE, HR, PRE, CODE`; `SCRIPT/STYLE/IFRAME/OBJECT/FORM/SVG/VIDEO/AUDIO` dibuang; `href` hanya `http(s):`/`mailto:`; `src` gambar hanya `data:image/(png|jpe?g|gif|webp|bmp);base64`; style dibatasi ke properti tipografi/spasi/border dan menolak `url()`/`expression`.

**Export (`NX`)**: DOCX, PDF, Markdown.

**Import (`NI`)** — prinsip *tidak ada data yang dibuang*:

| Format | Hasil |
|---|---|
| `.docx` | Diparse sendiri (tanpa library): gaya run/paragraf, heading, list bertingkat, tabel + merge sel, gambar ukuran penuh, hyperlink, catatan kaki, header/footer, page break, margin dari `sectPr`. Membutuhkan `DecompressionStream('deflate-raw')` di WebView. |
| `.pdf` | Tiap halaman dirender oleh pdf.js (`pdf/pdf.min.js`, `pdf/pdf.worker.min.js`) menjadi gambar resolusi tinggi |
| gambar | Data URL dari byte asli, tanpa kompresi ulang |
| `csv`/`tsv` | Tabel |
| `html` | Disanitasi |
| teks & kode | Semua baris apa adanya (spasi/tab dipertahankan) |
| xlsx, pptx, rtf, zip, dll | Kartu lampiran |

Semua file asli disalin byte-per-byte ke `notes/files/<nama asli>` lewat `notes_save_source` dan dicatat di `note.source`.

### 12.2 Flowchart (`FC`)

- Satu file per flowchart: `<project>/flowchart/<id>.json`. Hanya flowchart yang berubah (`dirty`) atau dihapus (`gone`) yang dikirim ke Rust, lewat satu command `flow_save_files` yang diserialkan (`saveChain`); bila gagal, id dikembalikan ke antrean dan dicoba lagi.
- Konstanta penting: lebar node 214 px (tinggi min 48), zoom **0,12 – 3**, riwayat undo **60** langkah, label garis maks **62** karakter, offset paste 36 px, ambang tekan-tahan (tautan 380 ms, hapus titik 550 ms, seleksi 520 ms), toleransi geser 5 px (mouse) / 10 px (sentuh), mode *calm* otomatis saat zoom ≤ 0,3 atau garis > 120 supaya kanvas tetap ringan.
- Node: teks rich-text + gambar (hanya aset **gambar**; tanpa video/audio/grup/dokumen), `locked`, dan `taskRef` untuk node yang menunjuk ke task.
- Gambar relatif dimuat lewat `flow_read_rel_file` dan di-cache sebagai `blob:` URL.
- **Export PNG** otomatis tersimpan di File Container › `exports`.

### 12.3 File Container (`FCN`)

- Setiap folder = subfolder di `<project>/file container/`. Folder **`exports`** bersifat khusus (tujuan export PNG flowchart).
- Pratinjau: gambar (`png jpg jpeg gif webp bmp svg ico avif`), video (`mp4 webm ogg ogv mov m4v mkv`), audio (`mp3 wav ogg oga flac aac m4a opus`), PDF, dan teks/kode (`txt md json csv xml yaml js ts css html rs py go java c cpp sh sql` dan sejenisnya). Thumbnail gambar hanya dibuat untuk file ≤ **12 MB**; pratinjau teks hanya ≤ **2 MB**; selain itu ditampilkan kartu "Preview tidak tersedia".
- Aksi file: buka (aplikasi default OS), tampilkan di folder, salin path penuh, rename inline, hapus, pindah antar folder (salin lalu hapus), salin file ke clipboard OS, tempel file dari clipboard OS.
- **Drag keluar** aplikasi memakai `fcn_native_drag` (drag native OS); **drop dari OS** diterima lewat event Rust `fcn:os-drag`, `fcn:os-drag-leave`, `fcn:os-drop` (payload berisi koordinat dan `paths`), lalu disalin dengan `fcn_copy_files`.
- **File watcher:** `fcn_watch(projectDir)` dipanggil saat project dibuka; Rust memeriksa isi folder tiap ±800 ms (polling, bukan notifikasi OS); bila berubah, event `fcn:changed` dikirim dan UI melakukan scan ulang. Pantauan dihentikan saat window ditutup.
- Folder bisa dilepas (`DW`) jadi window sendiri.

### 12.4 Pengaturan, i18n & penyimpanan lokal

| Kunci `localStorage` | Isi |
|---|---|
| `pemstd.workspacePath` | path workspace terakhir |
| `pemstd.lastProject` | id project terakhir dilihat |
| `pemstd.reopen` / `pemstd.msg` | (sessionStorage) project yang dibuka ulang & pesan status setelah reload |
| `pemstd.theme` | tema gelap/terang |
| `pemstd.style` | gaya tampilan |
| `pemstd.bgBlur` / `pemstd.bgDim` | blur dan redup latar |
| `pemstd.accent` | warna aksen HEX (preset: `#d3202e #f97316 #eab308 #22c55e #14b8a6 #3b82f6 #8b5cf6`; kosong = bawaan) |
| `pemstd.zoom` | zoom UI **50–150 %**, snap ke 100 %; diterapkan lewat command `set_zoom` + variabel CSS `--ui-zoom`; seksi zoom **disembunyikan** bila bukan di Tauri |
| `pmFokusTimer.v1` | status Timer Fokus |

- **i18n:** `locales.csv` (≈549 baris, `id` ↔ `en`) dibaca sinkron saat boot; `I18N.t()` untuk teks dari JS dan `MutationObserver` untuk DOM. Atribut `translate="no"` dipakai untuk data pengguna (nama project, dll.).

---

## 13. Kontrak backend Rust: command, event, dan bentuk data

Kontrak ini dibaca dari seluruh pemanggilan `invoke()`/`tauriInvoke()`/`listen()` di frontend. Nama argumen memakai **camelCase** di JS (Tauri otomatis memetakan ke `snake_case` di parameter fungsi Rust). Total **53 command** (sudah dicocokkan dengan `invoke_handler` di `src-tauri/src/lib.rs`).

### 13.1 Command

**Aplikasi & workspace**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `app_version` | — | string | ditampilkan sebagai "v…" |
| `notify_native` | `title, body` | () | toast native + suara sistem (`tauri-plugin-notification`), dipakai timer fokus |
| `get_free_disk_space` | `path?` | u64 (byte) | Windows: `GetDiskFreeSpaceExW`; platform lain mengembalikan nilai maksimum |
| `verify_workspace` | `dir` | { name, path } \| null | null bila file penanda hilang |
| `open_workspace` | `dir` | { name, path } | validasi lewat pemstd-workspace.json |
| `create_workspace` | `parentDir, name` | { name, path } | buat folder + file penanda |
| `open_external` | `url` | () | hanya `https://pemstd.my.id` dan subdomain `*.pemstd.my.id`; URL lain diabaikan diam-diam |
| `show_folder` | `path` | () | buka di file explorer |

**Project**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `scan_projects` | `wsDir` | [{ id, name, dir, createdAt, pinned, pinAt, archived }] | satu entri per subfolder project |
| `load_project` | `wsDir, projectId` | { dirPath, fileName, folderName, modifiedMs, data } | data = isi project.json (objek atau array lama) |
| `create_project` | `wsDir, name` | { id, … } | buat folder + project.json |
| `read_project_raw` | `projectDir` | { data, fileName, modifiedMs } | baca mentah tanpa membuka project |
| `backup_project` | `projectDir, fileName` | () | salinan cadangan sebelum ubah metadata |
| `save_project` | `projectDir, fileName, data` | () | tulis atomik |
| `rename_project` | `wsDir, oldId, newName` | { newId } | ganti nama folder; tolak bila tujuan sudah ada |
| `save_title_image` | `projectDir, ext, dataBase64` | string (nama berkas) | gambar judul task / node flowchart |
| `read_title_image` | `projectDir, fileName` | biner (ipc::Response) | — |

**Kunci project**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `proj_claim` | `key` | bool | key = "<pathWorkspace>/<idProject>"; false bila dipegang window lain |
| `proj_release` | — | () | lepas klaim window pemanggil |
| `proj_list` | — | string[] | key yang dipegang window lain |
| `proj_focus` | `key` | () | unminimize + fokus window pemegang |

**Window**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `win_minimize` | — | () | — |
| `win_toggle_fullscreen` | — | () | — |
| `win_fullscreen_state` | — | [bool, bool] | [on, real] |
| `win_start_dragging` | — | () | drag bar frameless |
| `win_close_confirmed` | — | () | tutup window setelah konfirmasi |
| `set_zoom` | `factor` | () | 0.5 – 1.5 |

**Documents**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `notes_write_file` | `projectDir, title, preferredFile, content, takenFiles` | string (nama file final) | nama unik; tulis atomik |
| `notes_read_file` | `projectDir, fileName` | string \| null | null bila file tidak ada |
| `notes_rename_file` | `projectDir, oldFile, title, takenFiles` | string (nama baru) | — |
| `notes_delete_file` | `projectDir, fileName, sourceFile` | () | hapus .html dan file sumber import |
| `notes_save_source` | `projectDir, fileName, dataBase64` | string (nama tersimpan) | ke notes/files/ |

**Flowchart**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `flow_load_dir` | `projectDir` | object[] | isi tiap flowchart/<id>.json sudah di-parse |
| `flow_save_files` | `projectDir, saves[{ id, content }], deletes[id]` | () | tulis/hapus beberapa file sekaligus |
| `flow_read_rel_file` | `projectDir, relPath` | biner (ipc::Response) | validasi relPath |

**File Container**

| Command | Argumen | Nilai balik | Catatan |
|---|---|---|---|
| `fcn_scan_folders` | `projectDir` | string[] | — |
| `fcn_scan_files` | `projectDir, folderName` | [{ name, size, modMs }] | — |
| `fcn_read_file` | `projectDir, folderName, fileName` | biner (ipc::Response) | — |
| `fcn_copy_files` | `projectDir, folderName, srcPaths[]` | string[] (nama yang ditambahkan) | nama dibuat unik bila bentrok |
| `fcn_create_folder` | `projectDir, name` | string | — |
| `fcn_delete_folder` | `projectDir, name` | () | — |
| `fcn_rename_folder` | `projectDir, oldName, newName` | string (nama final) | — |
| `fcn_rename_file` | `projectDir, folderName, oldName, newName` | string (nama final) | — |
| `fcn_delete_file` | `projectDir, folderName, fileName` | () | — |
| `fcn_open_file` | `projectDir, folderName, fileName` | () | buka dengan aplikasi default OS |
| `fcn_reveal_file` | `projectDir, folderName, fileName` | () | tampilkan di file explorer |
| `fcn_file_full_path` | `projectDir, folderName, fileName` | string | — |
| `fcn_write_file_base64` | `projectDir, folderName, fileName, dataBase64` | string (nama final) | tulis file ke folder; nama dibersihkan dan dibuat unik |
| `fcn_native_drag` | `projectDir, folderName, fileName` | bool | drag keluar ke aplikasi lain; **hanya Windows** |
| `fcn_clipboard_files` | — | string[] | path file di clipboard OS; di luar Windows mengembalikan daftar kosong |
| `fcn_clipboard_copy_file` | `projectDir, folderName, fileName` | () | taruh file ke clipboard OS; **hanya Windows** |
| `fcn_watch` | `projectDir` | bool | mulai pantau; emit `fcn:changed` ke window pemanggil |
| `fcn_unwatch` | — | () | — |

### 13.2 Event dari Rust → JS

| Event | Payload | Dipakai untuk |
|---|---|---|
| `proj:locks` | `string[]` (key project yang dikunci window lain) | sinkron kunci project |
| `win:fullscreen-changed` | `[on: bool, real: bool]` | class `is-fullscreen` |
| `win:close-request` | — | membuka dialog konfirmasi tutup |
| `fcn:changed` | — | scan ulang File Container |
| `fcn:os-drag` | `{ x, y }` (saat masuk juga berisi `paths`) | highlight target drop |
| `fcn:os-drag-leave` | — | hapus highlight |
| `fcn:os-drop` | `{ paths: string[], x, y }` | salin file dari OS |

### 13.3 Syarat implementasi yang tidak boleh terlewat

1. **Data biner harus dikirim sebagai `tauri::ipc::Response`.** JS memakai `new Blob([buf])` untuk `read_title_image`, `fcn_read_file`, `flow_read_rel_file`. Bila Rust mengembalikan `Vec<u8>` biasa, JS menerima array angka JSON dan Blob menjadi **rusak**. Gunakan `Response::new(bytes)` agar JS menerima `ArrayBuffer`.
2. **Validasi path.** Nama folder dan file dari JS divalidasi oleh `validate_segment` (menolak kosong, `.`, `..`, dan separator path), dan nama file dibersihkan oleh `safe_file_name` / `clean_dir_name`. Catatan: validasi ini bekerja per segmen nama; argumen `projectDir` diterima apa adanya (hanya dicek `is_dir()`), tanpa `canonicalize()` dan tanpa pemeriksaan bahwa folder itu berada di dalam workspace aktif.
3. **`open_external` dibatasi ke domain PEMSTD** (`https://pemstd.my.id` dan `https://*.pemstd.my.id`), jadi tautan lain di dokumen tidak dibuka lewat command ini.
4. **Penulisan atomik** lewat `write_text_atomic` (file sementara `.tmp-…` lalu `rename`) dipakai oleh `save_project`, `notes_write_file`, `flow_save_files`, penanda workspace, dan rename project. Bila `rename` gagal, fungsi jatuh kembali ke tulis langsung. `backup_project` menyalin isi project ke `project.bak`.
5. **`proj_claim` harus atomik dan menghapus klaim saat window mati** (event window destroyed), karena JS hanya menjamin lewat heartbeat `BroadcastChannel`.
6. **`proj_claim` menerima `key` berbentuk `<pathWorkspace>/<idProject>`** dan mengembalikan `true/false`; `proj_release` melepas klaim milik window pemanggil.
7. **`rename_project` mengganti nama folder** dan mengembalikan `{ newId }` (nama folder baru = id baru). Tolak bila folder tujuan sudah ada.
8. **`notes_read_file` mengembalikan `null` (bukan error)** bila file tidak ada.

---

## 14. Plugin, izin (capabilities) & konfigurasi Tauri

### 14.1 Plugin yang dipakai frontend

| Akses di JS | Plugin / API | Dipakai di |
|---|---|---|
| `__TAURI__.core.invoke` | core | semua modul |
| `__TAURI__.event.listen` | core event | lock, window, File Container |
| `__TAURI__.dialog.open` | `tauri-plugin-dialog` | pilih folder workspace; pilih file di File Container dan Flowchart |
| `__TAURI__.notification` dan command `notify_native` | `tauri-plugin-notification` | notifikasi timer selesai (fallback ke `Notification` web) |
| `__TAURI__.updater.check()` | `tauri-plugin-updater` | auto-update |
| `__TAURI__.process.relaunch()` | `tauri-plugin-process` | restart setelah update |
| `__TAURI__.window.getCurrentWindow()` | core window | `unminimize()` + `setFocus()` untuk memfokuskan window pemegang project |

### 14.2 `tauri.conf.json` yang dibutuhkan

File konfigurasi ada di `src-tauri/tauri.conf.json`. Poin wajib:

- `app.withGlobalTauri: true` (seluruh kode memakai `window.__TAURI__`, tanpa bundler).
- `app.windows[0].decorations: false` (window frameless; tombol minimize / fullscreen / tutup dan area drag dibuat sendiri).
- `build.frontendDist` menunjuk folder yang berisi `index.html`, semua `.js`, `style.css`, `locales.csv`, `icons/`, `pdf/`.
- `bundle.createUpdaterArtifacts: true` dan `plugins.updater` berisi `pubkey` + `endpoints`:
  `https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest/download/latest.json`
- `locales.csv` dibaca lewat XHR ke path relatif, jadi harus ikut dalam `frontendDist`.

### 14.3 Capabilities

Berkas `src-tauri/capabilities/default.json` berisi: `core:default`, `core:window:allow-unminimize`, `core:window:allow-set-focus`, `dialog:allow-open`, `notification:default`, `updater:default`, `process:allow-restart`. Command aplikasi sendiri (`fcn_*`, `notes_*`, dst.) tidak butuh izin plugin, tetapi **tetap** harus didaftarkan di `invoke_handler`.

### 14.4 Dependensi Cargo

Daftar lengkap ada di `src-tauri/Cargo.toml`. Kode di `lib.rs` memakai `tauri` 2, plugin `dialog`, `notification`, `updater`, `process`, dan `opener`, serta `serde` dan `serde_json`. Drag native dan clipboard file memakai crate `windows` (API OLE/Shell) dan hanya aktif di Windows (`#[cfg(windows)]`). Decode base64 memakai fungsi sendiri (`decode_base64`).

---

## 15. Alur lintas modul (ringkas)

**Startup:** `boot.js` (tema, aksen, zoom, bahasa) → splash 3 dtk → `verify_workspace(path tersimpan)` → `scan_projects` → sidebar → (opsional) buka ulang project dari `sessionStorage` → `updater.js` cek update 4 dtk setelah `load`.

**Buka project:** `PL.claim` (BroadcastChannel + `proj_claim`) → `load_project` → normalisasi (catatan lama digabung ke judul, nesting 1 level, migrasi notes/flowchart lama) → render board → `FC.loadFromDir`, `FCN.loadFromDir` (+ `fcn_watch`), `NW` memuat daftar dokumen.

**Simpan:** perubahan → `scheduleAutoSave` (350–400 ms) → `save_project`; dokumen → `notes_write_file`; flowchart → `flow_save_files`. `Ctrl+S` memaksa ketiganya.

**Tutup aplikasi:** `win:close-request` atau tombol ✕ → dialog → `NW.flush` ‖ `FC.flush` ‖ `autoSaveFile` (maks 1,5 dtk) → `win_close_confirmed`.

**Update:** `updater.check()` → dialog → `downloadAndInstall` (progres) → dialog restart → `process.relaunch()`. Error jaringan saat cek otomatis diabaikan; saat cek manual (`PEMSTD_UPDATER.check()`) ditampilkan pesan.

---

## 16. Review: temuan, risiko, dan daftar periksa

### 16.1 Temuan dari kode (dapat diverifikasi di file)

| # | Temuan | Dampak | Saran |
|---|---|---|---|
| 1 | Komentar kode menyebut Mode Kerja tidak bisa dihentikan, tetapi `onBtn()` memanggil `openStop()` untuk kedua mode | Perilaku berbeda dari maksud komentar | Putuskan satu aturan, lalu samakan komentar atau logika |
| 2 | `locales.csv` dibaca dengan XHR **sinkron** saat boot | Memblokir render awal; API sinkron dinilai usang | Aman di WebView lokal; pertimbangkan `fetch` + render setelah siap bila CSV membesar |
| 3 | Import `.docx` bergantung pada `DecompressionStream('deflate-raw')` | WebView lama (WebKitGTK/WKWebView tua) bisa gagal | Tetapkan versi WebView minimum; pesan error sudah jelas |
| 4 | Aset `icons/*` dan `pdf/*` dirujuk dari frontend | Logo/ikon kosong dan import PDF gagal bila tidak ikut build | Pastikan semua ada di `frontendDist` |
| 5 | Notifikasi memakai plugin native lalu fallback `Notification` web | Tanpa plugin + izin, notifikasi bisa tidak muncul | Daftarkan plugin dan izin `notification:default` |
| 6 | Zoom UI hanya aktif bila Tauri tersedia (seksi disembunyikan) | Normal | — |
| 7 | `win_close_confirmed` terdaftar dua kali di `generate_handler!` | Tidak berbahaya (hanya satu yang dipakai), tapi menimbulkan warning | Hapus salah satu entri |
| 8 | `open_external` diam-diam mengabaikan URL di luar `pemstd.my.id` | Tautan eksternal lain di dokumen tidak terbuka | Sengaja atau perlu diperluas? |
| 9 | Drag native keluar dan clipboard file hanya ada di Windows | Di macOS/Linux fitur itu mengembalikan error atau daftar kosong | Catat sebagai batasan platform |

### 16.2 Risiko yang perlu dicek di sisi Rust

1. **Drag & drop HTML5 vs drop file OS.** Kanban, urutan pin, dan tag memakai HTML5 drag & drop di dalam WebView, sementara File Container menerima drop dari OS lewat event Rust `fcn:os-drop` berisi `paths`. Di Windows, opsi window `dragDropEnabled` (bawaan `true`) membuat Tauri mencegat drop dan **mematikan** HTML5 drag & drop di dalam halaman. Karena `fcn:os-drop` adalah event buatan aplikasi sendiri, `lib.rs` menangani `WindowEvent::DragDrop`, yang hanya aktif bila `dragDropEnabled` bernilai `true`. Pastikan drag & drop kanban, pin, dan tag tetap berfungsi di Windows. Ini titik paling rawan; cek lebih dulu.
2. **Batas workspace.** `projectDir` dari JS tidak diperiksa berada di dalam workspace aktif (lihat 13.3 poin 2).
3. **Lock project**: jalur Rust (`proj_*`) dan jalur web (BroadcastChannel) harus konsisten; Rust melepas klaim saat window ditutup (`WindowEvent::Destroyed`, `win_close_confirmed`) dan mengabaikan pemilik yang window-nya sudah tidak ada.
4. **Ukuran IPC**: `fcn_read_file` dan `read_title_image` mengirim seluruh file; untuk video besar pratinjau sebaiknya tidak lewat jalur ini (JS membatasi thumbnail gambar 12 MB dan teks 2 MB, tetapi video/audio/PDF tidak dibatasi di sisi JS yang terbaca).
5. **Auto-update**: tanpa pasangan kunci (`pubkey` + `TAURI_SIGNING_PRIVATE_KEY`) dan `latest.json` di rilis `latest`, `check()` akan gagal diam-diam (sesuai desain, tapi pengguna tidak pernah mendapat update).

### 16.3 Daftar periksa manual sebelum rilis

- [ ] Semua 53 command terdaftar di `invoke_handler` dan namanya sama persis dengan kontrak
- [ ] Event `proj:locks`, `win:*`, `fcn:*` dikirim dari Rust
- [ ] Command biner mengembalikan `ipc::Response`
- [ ] `frontendDist` berisi `icons/`, `pdf/`, `locales.csv`
- [ ] Window frameless: drag bar, minimize, F11, konfirmasi tutup
- [ ] Buat workspace → buat project → task → tutup → buka ulang: data utuh
- [ ] Dua window, satu project: window kedua ditolak dan memfokuskan yang pertama
- [ ] Drop file dari OS ke File Container **dan** drag kartu kanban sama-sama berfungsi (risiko 16.2 #1)
- [ ] Import `.docx`, `.pdf`, gambar ke Documents; export docx/pdf/md
- [ ] Export PNG flowchart muncul di File Container › exports
- [ ] Update dari versi lama ke baru lewat GitHub Releases
- [ ] Timer: notifikasi native muncul saat habis; mode istirahat memblokir edit
