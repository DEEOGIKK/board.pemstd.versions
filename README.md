<div align="center">

<img src="docs/pemstd-logo.png" alt="PEMSTD BOARD" height="48">

# PEMSTD BOARD

**local · solo · simple**

To-do list kanban berbasis node untuk developer: task, dokumen, flowchart, dan file container dalam satu aplikasi desktop ringan.
Dibangun dengan **Tauri v2 + Rust**, installer **< 5 MB**, data tersimpan di drive lokal.

[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust)](https://www.rust-lang.org)
[![Platform](https://img.shields.io/badge/Windows-10%2F11-0078D4?logo=windows)](https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest)
[![Size](https://img.shields.io/badge/installer-%3C%205%20MB-8b5cf6)](https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest)

[**Download**](https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest) · [Website](https://board.pemstd.my.id) · [Dokumentasi teknis](docs/pemstd-board-tauri.md)

<br>

<img src="docs/shot-kanban.webp" alt="Papan kanban PEMSTD BOARD" width="900">

</div>

---

## Daftar isi

- [Fitur](#fitur)
- [Tampilan](#tampilan)
- [Download (pengguna biasa)](#download-pengguna-biasa)
- [Build dari source (developer)](#build-dari-source-developer)
  - [1. Clone repo](#1-clone-repo)
  - [2. Prasyarat sistem](#2-prasyarat-sistem)
  - [3. Install Rust & Cargo](#3-install-rust--cargo)
  - [4. Install Tauri CLI](#4-install-tauri-cli)
  - [5. Jalankan mode development](#5-jalankan-mode-development)
  - [6. Build installer](#6-build-installer)
- [Konfigurasi Cargo registry](#konfigurasi-cargo-registry)
- [Menjaga ukuran < 5 MB](#menjaga-ukuran--5-mb)
- [Auto-update & signing key](#auto-update--signing-key)
- [Struktur proyek](#struktur-proyek)
- [Troubleshooting](#troubleshooting)
- [Lisensi & kontak](#lisensi--kontak)

---

## Fitur

| Area | Isi singkat |
|---|---|
| **Workspace & Project** | Workspace = folder induk berisi banyak project. Pin, arsip, rename, dan kunci multi-window |
| **Kanban** | Available Tasks → On Progress → Completed, drag & drop, node induk/anak, subtask berprogress, arsip task |
| **Task** | Judul rich-text + gambar, catatan, subtask, tag, deadline (tanggal + jam), section roadmap, tautan ke Dokumen & Flowchart |
| **Deadline & Roadmap** | Rentang waktu project, deadline per task, roadmap Gantt dengan section berwarna |
| **Tag** | Tag berwarna per project, filter, drag tag ke task, color picker kustom |
| **Documents** | Editor halaman A4, tabel, gambar, margin, TOC. Import docx/pdf/gambar/csv/html/kode, export DOCX/PDF/Markdown |
| **Flowchart** | Kanvas tak terbatas, node teks + gambar, node task, anti-overlap, export PNG |
| **File Container** | Manajer folder & file per project, preview multi-format, drag native OS, file watcher |
| **Notch & Timer Fokus** | Jam, tanggal, garis deadline, timer Kerja & Istirahat (mode read-only saat istirahat), notifikasi native |
| **Pengaturan** | Bahasa ID/EN, tema Gelap/Terang/OS, warna aksen, zoom 50–150%, latar belakang kanban, efek task selesai |
| **Desktop** | Window frameless, snap window, F11 fullscreen, konfirmasi tutup, auto-update via GitHub Releases |

Dokumentasi lengkap (arsitektur, struktur data, kontrak command Rust) ada di [`pemstd-board-tauri.md`](docs/pemstd-board-tauri.md).

---

## Tampilan

### Kanban

<p align="center"><img src="docs/shot-kanban.webp" alt="Kanban tiga papan: Available, On Progress, Completed" width="900"></p>

### Task bersarang & Roadmap

<p align="center">
  <img src="docs/shot-nested.webp" alt="Node induk dengan anak dan gambar tertanam" height="420">
  &nbsp;
  <img src="docs/shot-roadmap.webp" alt="Roadmap timeline dengan section berwarna" height="420">
  &nbsp;
  <img src="docs/shot-deadline.webp" alt="Kalender deadline project" height="420">
</p>

### Documents & Flowchart

<p align="center">
  <img src="docs/shot-docs.webp" alt="Editor Documents halaman A4" width="445">
  &nbsp;
  <img src="docs/shot-flow.webp" alt="Flowchart dengan node dan panah" width="445">
</p>

### File Container

<p align="center"><img src="docs/shot-files.webp" alt="File Container dengan folder exports" width="900"></p>

### Notch, Timer Fokus & Pengaturan

<p align="center"><img src="docs/shot-notch.webp" alt="Notch dengan tombol cepat dan garis deadline" width="520"></p>

<p align="center">
  <img src="docs/shot-timer.webp" alt="Dialog pengaturan Timer Kerja" height="300">
  &nbsp;
  <img src="docs/shot-settings.webp" alt="Pengaturan bahasa, tema, warna aksen, dan latar belakang" height="300">
</p>

---

## Download (pengguna biasa)

1. Buka halaman [**Releases**](https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest).
2. Unduh `PEMSTD-Board-Setup.exe` (< 5 MB).
3. Jalankan installer. Butuh **Windows 10/11** dengan **WebView2** (sudah bawaan Windows 11 dan Windows 10 versi baru).

> Versi Mac, Linux, Android, dan iOS akan datang (tapi tidak janji!).

---

## Build dari source (developer)

### 1. Clone repo

```bash
git clone https://github.com/DEEOGIKK/board.pemstd.versions.git
cd board.pemstd.versions
```

Atau lewat SSH:

```bash
git clone git@github.com:DEEOGIKK/board.pemstd.versions.git
```

Clone cepat (tanpa riwayat penuh):

```bash
git clone --depth 1 https://github.com/DEEOGIKK/board.pemstd.versions.git
```

### 2. Prasyarat sistem

#### Windows 10/11 (target utama)

1. **Microsoft C++ Build Tools**: install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), lalu centang workload **Desktop development with C++**.
2. **WebView2 Runtime**: sudah terpasang di Windows 11. Untuk Windows 10 yang lama, unduh dari [halaman WebView2](https://developer.microsoft.com/microsoft-edge/webview2/).
3. **Git**: [git-scm.com](https://git-scm.com/download/win).

#### macOS (opsional)

```bash
xcode-select --install
```

#### Linux (opsional, Debian/Ubuntu)

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Distro lain: lihat daftar paket di [dokumentasi prasyarat Tauri v2](https://v2.tauri.app/start/prerequisites/).

### 3. Install Rust & Cargo

Pasang lewat **rustup** (satu paket dengan `cargo`):

- **Windows:** unduh `rustup-init.exe` dari [rustup.rs](https://rustup.rs), lalu pilih toolchain **MSVC** (default).
- **macOS / Linux:**

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Tutup lalu buka ulang terminal, kemudian cek:

```bash
rustc --version
cargo --version
rustup default stable
rustup update
```

Di Windows, pastikan target MSVC aktif:

```powershell
rustup default stable-x86_64-pc-windows-msvc
```

### 4. Install Tauri CLI

Proyek ini UI-nya murni HTML/CSS/JS tanpa bundler, jadi **Node.js tidak wajib**. Cukup pakai CLI dari Cargo:

```bash
cargo install tauri-cli --version "^2" --locked
```

Cek:

```bash
cargo tauri --version
```

> Alternatif bila kamu memang memakai Node: `npm install -D @tauri-apps/cli@latest`, lalu jalankan `npx tauri dev`.

### 5. Jalankan mode development

Dari root repo (folder yang berisi `src-tauri/`):

```bash
cargo tauri dev
```

Build pertama memakan waktu cukup lama karena Cargo mengunduh dan mengompilasi semua crate. Build berikutnya jauh lebih cepat.

### 6. Build installer

```bash
cargo tauri build
```

Hasilnya ada di:

```
src-tauri/target/release/bundle/
├─ nsis/   ← PEMSTD-Board-Setup.exe
└─ msi/    ← (jika target msi diaktifkan)
```

Hanya ingin file `.exe` tanpa installer:

```bash
cargo tauri build --no-bundle
```

Build installer NSIS saja:

```bash
cargo tauri build --bundles nsis
```

---

## Konfigurasi Cargo registry

Cargo mengunduh crate dari **crates.io**. Sejak Rust 1.70 protokol default-nya adalah **sparse**, jadi biasanya tidak perlu pengaturan apa pun. Bagian ini untuk koneksi lambat, diblokir, atau lewat proxy.

File konfigurasi global:

| OS | Lokasi |
|---|---|
| Windows | `%USERPROFILE%\.cargo\config.toml` |
| macOS / Linux | `~/.cargo/config.toml` |

### Registry resmi (default, eksplisit)

```toml
[source.crates-io]
replace-with = "crates-io-sparse"

[source.crates-io-sparse]
registry = "sparse+https://index.crates.io/"
```

### Memakai mirror (jika crates.io lambat atau diblokir)

Contoh dengan mirror **rsproxy.cn**. Mirror lain (misalnya milik kampus atau ISP) dipasang dengan cara yang sama, tinggal ganti URL-nya:

```toml
[source.crates-io]
replace-with = "mirror"

[source.mirror]
registry = "sparse+https://rsproxy.cn/index/"
```

Untuk mengembalikan ke registry resmi, hapus blok `replace-with` di atas.

### Lewat proxy

```toml
[http]
proxy = "http://127.0.0.1:7890"

[net]
git-fetch-with-cli = true
retry = 5
```

Atau lewat environment variable (PowerShell):

```powershell
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
```

### Cache lebih stabil & build offline

```bash
# Unduh semua dependensi ke folder lokal
cd src-tauri
cargo vendor

# Lalu tambahkan di .cargo/config.toml pada repo:
```

```toml
[source.crates-io]
replace-with = "vendored-sources"

[source.vendored-sources]
directory = "vendor"
```

Build tanpa jaringan:

```bash
cargo tauri build -- --offline
```

### Memindahkan lokasi cache Cargo (jika drive C: penuh)

```powershell
setx CARGO_HOME "D:\cargo"
setx RUSTUP_HOME "D:\rustup"
```

Buka ulang terminal setelahnya.

---

## Menjaga ukuran < 5 MB

Ukuran kecil didapat karena Tauri memakai **WebView2 bawaan Windows**, bukan membundel Chromium. Agar tetap di bawah 5 MB:

**`src-tauri/Cargo.toml`**

```toml
[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
strip = true
```

**`src-tauri/tauri.conf.json`** (potongan yang relevan)

```jsonc
{
  "build": { "frontendDist": "../" },
  "app": {
    "withGlobalTauri": true,
    "windows": [{ "decorations": false }]
  },
  "bundle": {
    "targets": ["nsis"],
    "createUpdaterArtifacts": true,
    "windows": {
      "webviewInstallMode": { "type": "downloadBootstrapper" }
    }
  }
}
```

- `withGlobalTauri: true` wajib, karena seluruh kode JS memakai `window.__TAURI__` tanpa bundler.
- `decorations: false` karena window dibuat frameless dengan kontrol kustom.
- `frontendDist` harus menunjuk folder yang berisi `index.html`, semua `.js`, `style.css`, `locales.csv`, `icons/`, dan `pdf/`.
- `downloadBootstrapper` menjaga installer tetap kecil. Mode `embedBootstrapper` menambah sekitar 1,8 MB tetapi bisa dipasang tanpa internet.

> Sesuaikan `frontendDist` dengan tata letak repo-mu. Jangan menaruh file besar (video, node_modules, dll.) di folder tersebut karena akan ikut terbundel.

---

## Auto-update & signing key

Aplikasi mengecek pembaruan dari GitHub Releases:

```
https://github.com/DEEOGIKK/board.pemstd.versions/releases/latest/download/latest.json
```

Agar `check()` berhasil, buat pasangan kunci sekali saja:

```bash
cargo tauri signer generate -w ~/.tauri/pemstd.key
```

1. Salin **public key** ke `plugins.updater.pubkey` di `tauri.conf.json`.
2. Simpan **private key** dan password-nya dengan aman. **Jangan di-commit ke Git.**
3. Saat build rilis, set environment variable:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\pemstd.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "password-kunci"
cargo tauri build
```

4. Unggah ke GitHub Release: installer `.exe`, file `.sig`, dan `latest.json`.

Tanpa pasangan kunci dan `latest.json` di rilis terbaru, pengecekan update akan gagal diam-diam.

### Plugin & izin yang dipakai

| Plugin | Fungsi |
|---|---|
| `tauri-plugin-dialog` | Pilih folder workspace dan file |
| `tauri-plugin-notification` | Notifikasi timer selesai |
| `tauri-plugin-updater` | Auto-update |
| `tauri-plugin-process` | Restart setelah update |

`src-tauri/capabilities/default.json` minimal berisi: `core:default`, `core:window:allow-unminimize`, `core:window:allow-set-focus`, `dialog:allow-open`, `notification:default`, `updater:default`, `process:allow-restart`.

Command aplikasi sendiri (`fcn_*`, `notes_*`, `flow_*`, `proj_*`, dst.) harus didaftarkan di `invoke_handler`. Kontrak lengkapnya ada di bagian 13 [`pemstd-board-tauri.md`](pemstd-board-tauri.md).

---

## Struktur proyek

```
.
├─ index.html            ← seluruh markup aplikasi
├─ style.css             ← gaya (tema gelap/terang)
├─ boot.js               ← ikon, i18n, pengaturan, instance guard
├─ app.js                ← kanban, window manager, task, deadline, notch, timer
├─ roadmap.js            ← roadmap / Gantt
├─ notes.js              ← editor Documents + export
├─ notes-import.js       ← import file ke Documents
├─ flowchart.js          ← Flowchart
├─ filecontainer.js      ← File Container
├─ updater.js            ← auto-update
├─ locales.csv           ← terjemahan id ↔ en
├─ icons/                ← ikon aplikasi dan logo
├─ pdf/                  ← pdf.min.js + pdf.worker.min.js
├─ src-tauri/            ← backend Rust
│  ├─ src/               ← main.rs, lib.rs, command
│  ├─ capabilities/      ← izin Tauri
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ docs/                 ← logo dan screenshot untuk README
└─ pemstd-board-tauri.md ← dokumentasi teknis lengkap
```

Pembangunan frontend tidak memakai framework maupun bundler. Skrip dimuat berurutan lewat tag `<script>`, dan urutannya penting karena modul saling memakai global satu sama lain.

Data pengguna tersimpan di folder workspace pilihan pengguna:

```
<Workspace>/
├─ pemstd-workspace.json
└─ <Nama Project>/
   ├─ project.json
   ├─ notes/
   ├─ flowchart/
   └─ file container/
```

---

## Troubleshooting

| Masalah | Solusi |
|---|---|
| `link.exe not found` / error linker di Windows | Install **Visual Studio Build Tools** dengan workload *Desktop development with C++*, lalu buka ulang terminal |
| `cargo` tidak dikenali | Tutup dan buka ulang terminal, atau pastikan `%USERPROFILE%\.cargo\bin` ada di `PATH` |
| `cargo tauri` tidak dikenali | Jalankan `cargo install tauri-cli --version "^2" --locked` |
| Download crate sangat lambat / timeout | Pakai mirror atau proxy di [Konfigurasi Cargo registry](#konfigurasi-cargo-registry) |
| `failed to get ... index` | Cek koneksi, proxy, atau set `net.git-fetch-with-cli = true` |
| WebView2 tidak ada | Install dari [halaman WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) |
| Layar putih saat dev | Cek `frontendDist` dan pastikan `index.html` ada di folder tersebut |
| `window.__TAURI__` undefined | Pastikan `app.withGlobalTauri` bernilai `true` |
| Import `.pdf` gagal / logo kosong | Pastikan folder `pdf/` dan `icons/` ikut berada di `frontendDist` |
| Drop file dari OS ke File Container tidak jalan | Cek opsi window `dragDropEnabled` pada `tauri.conf.json` (lihat bagian 16.2 dokumentasi teknis) |
| Update tidak terdeteksi | Pastikan `pubkey`, file `.sig`, dan `latest.json` ada di rilis `latest` |
| Hapus cache build yang membengkak | `cargo clean` di folder `src-tauri` |

---

## Lisensi & kontak

&copy; 2026 **Penjaga Malam Studio (PEMSTD)**. All rights reserved.

Website: [board.pemstd.my.id](https://board.pemstd.my.id) · Rilis: [board.pemstd.versions](https://github.com/DEEOGIKK/board.pemstd.versions/releases)
