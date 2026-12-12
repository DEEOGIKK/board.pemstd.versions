const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const https = require('https');
const archiver = require('archiver');
const { execSync, execFileSync } = require('child_process');

// ================= KONFIGURASI REPO & FOLDER =================
const GITHUB_OWNER = 'DEEOGIKK';
const GITHUB_REPO = 'board.pemstd.versions';

const ROOT_DIR = __dirname;
const SRC_TAURI_DIR = path.join(ROOT_DIR, 'src-tauri');
const TEMP_DIR = path.join(ROOT_DIR, '.build_temp');
const BACKUP_DIR = path.join(ROOT_DIR, 'backup scripts');
const BUNDLE_DIR = path.join(SRC_TAURI_DIR, 'target', 'release', 'bundle');
const NSIS_BUNDLE_DIR = path.join(BUNDLE_DIR, 'nsis');
const DEBUG_TARGET_DIR = path.join(SRC_TAURI_DIR, 'target', 'debug');

const MAX_BACKUPS_TO_KEEP = 3;

const BACKUP_IGNORE_ROOT = new Set([
  'node_modules',
  'backup scripts',
  '.build_temp',
  '.git',
  '.vscode'
]);

const BACKUP_IGNORE_TAURI = new Set([
  'target',
  'gen'
]);

// ================= HELPER GITHUB API & CURL UPLOAD =================
function githubRequest(method, apiPath, token, payload = null) {
  return new Promise((resolve, reject) => {
    const bodyData = payload ? JSON.stringify(payload) : null;
    const headers = {
      'User-Agent': 'PEMSTD-Board-Tauri-Builder',
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'Connection': 'close'
    };
    if (bodyData) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(bodyData);
    }

    const req = https.request(
      {
        hostname: 'api.github.com',
        path: apiPath,
        method,
        family: 4,
        agent: false,
        headers
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch (_) {}
          resolve({ status: res.statusCode, data: parsed, raw: data });
        });
      }
    );

    req.setTimeout(30000, () => {
      req.destroy(new Error('Timeout menghubungi api.github.com'));
    });
    req.on('error', reject);
    if (bodyData) req.write(bodyData);
    req.end();
  });
}

function uploadAssetWithCurl(token, releaseId, filePath) {
  const fileName = path.basename(filePath);
  const uploadUrl = `https://uploads.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/${releaseId}/assets?name=${encodeURIComponent(fileName)}`;

  console.log(`   [UPLOAD] ${fileName}...`);
  const args = [
    '-sS',
    '-f',
    '--ipv4',
    '--retry', '3',
    '--retry-delay', '3',
    '--progress-bar',
    '-X', 'POST',
    '-H', `Authorization: Bearer ${token}`,
    '-H', 'Accept: application/vnd.github+json',
    '-H', 'Content-Type: application/octet-stream',
    '--data-binary', `@${filePath}`,
    uploadUrl
  ];

  const responseRaw = execFileSync('curl.exe', args, {
    stdio: ['inherit', 'pipe', 'inherit'],
    encoding: 'utf8'
  });

  try {
    const parsed = JSON.parse(responseRaw);
    if (parsed && parsed.name) {
      return parsed.name;
    }
  } catch (_) {}

  throw new Error(`Upload ${fileName} selesai tetapi gagal membaca nama aset dari GitHub.`);
}

// ================= HELPER VERSI (SEMVER) =================
function parseSemver(tag) {
  const clean = String(tag || '').replace(/^v/i, '').trim();
  return /^\d+\.\d+\.\d+$/.test(clean) ? clean : null;
}

function compareSemver(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function bumpVersion(currentVersion, bumpType = 'patch') {
  const parts = currentVersion.split('.').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    throw new Error(`Format versi tidak valid: ${currentVersion}`);
  }
  let [major, minor, patch] = parts;

  if (bumpType === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (bumpType === 'minor') {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}

function syncAllVersionFiles(newVersion) {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = fs.readJsonSync(pkgPath);
  pkg.version = newVersion;
  fs.writeJsonSync(pkgPath, pkg, { spaces: 2 });

  const tauriConfPath = path.join(SRC_TAURI_DIR, 'tauri.conf.json');
  const tauriConf = fs.readJsonSync(tauriConfPath);
  tauriConf.version = newVersion;
  fs.writeJsonSync(tauriConfPath, tauriConf, { spaces: 2 });

  const cargoPath = path.join(SRC_TAURI_DIR, 'Cargo.toml');
  let cargoToml = fs.readFileSync(cargoPath, 'utf8');
  cargoToml = cargoToml.replace(
    /(\[package\][\s\S]*?\r?\nversion\s*=\s*")[^"]+(")/,
    `$1${newVersion}$2`
  );
  fs.writeFileSync(cargoPath, cargoToml, 'utf8');
}

async function getGitHubReleaseState(token) {
  const publishedCandidates = [];

  const relRes = await githubRequest(
    'GET',
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=30`,
    token
  );
  const allReleases = relRes.status === 200 && Array.isArray(relRes.data) ? relRes.data : [];

  for (const rel of allReleases) {
    if (!rel.draft) {
      const ver = parseSemver(rel.tag_name);
      if (ver) publishedCandidates.push({ tag: rel.tag_name, version: ver });
    }
  }

  const tagsRes = await githubRequest(
    'GET',
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/tags?per_page=30`,
    token
  );
  if (tagsRes.status === 200 && Array.isArray(tagsRes.data)) {
    for (const t of tagsRes.data) {
      const ver = parseSemver(t.name);
      if (ver) publishedCandidates.push({ tag: t.name, version: ver });
    }
  }

  publishedCandidates.sort((a, b) => compareSemver(b.version, a.version));
  return {
    latestPublished: publishedCandidates[0] || null,
    allReleases
  };
}

// ================= BACKUP ZIP & PEMBERSIHAN TEMPORARY =================
function createBackupZip(version) {
  return new Promise((resolve, reject) => {
    fs.ensureDirSync(BACKUP_DIR);

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const zipName = `PEMSTD-Board-Tauri-v${version}-${stamp}.zip`;
    const zipPath = path.join(BACKUP_DIR, zipName);

    const output = fs.createWriteStream(zipPath);
    const archive = archiver.ZipArchive
      ? new archiver.ZipArchive({ zlib: { level: 9 } })
      : archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(zipName));
    archive.on('error', (err) => reject(err));

    archive.pipe(output);

    const rootItems = fs.readdirSync(ROOT_DIR);
    for (const item of rootItems) {
      if (BACKUP_IGNORE_ROOT.has(item)) continue;
      if (item.toLowerCase().endsWith('.zip')) continue;

      const fullPath = path.join(ROOT_DIR, item);
      const stat = fs.statSync(fullPath);

      if (item === 'src-tauri' && stat.isDirectory()) {
        const tauriItems = fs.readdirSync(fullPath);
        for (const tItem of tauriItems) {
          if (BACKUP_IGNORE_TAURI.has(tItem)) continue;
          const tFull = path.join(fullPath, tItem);
          const tStat = fs.statSync(tFull);
          if (tStat.isDirectory()) {
            archive.directory(tFull, path.join('src-tauri', tItem));
          } else {
            archive.file(tFull, { name: path.join('src-tauri', tItem) });
          }
        }
      } else if (stat.isDirectory()) {
        archive.directory(fullPath, item);
      } else {
        archive.file(fullPath, { name: item });
      }
    }

    archive.finalize();
  });
}

function cleanupStorageAfterSuccess() {
  // 1. Hapus folder temporary build & bundle installer yang sudah terunggah
  fs.removeSync(TEMP_DIR);
  fs.removeSync(BUNDLE_DIR);
  fs.removeSync(DEBUG_TARGET_DIR);

  // 2. Sisakan maksimal MAX_BACKUPS_TO_KEEP arsip ZIP terbaru di backup scripts/
  if (fs.existsSync(BACKUP_DIR)) {
    const zips = fs.readdirSync(BACKUP_DIR)
      .filter((f) => f.toLowerCase().endsWith('.zip'))
      .map((f) => {
        const full = path.join(BACKUP_DIR, f);
        return { full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    for (const oldZip of zips.slice(MAX_BACKUPS_TO_KEEP)) {
      fs.removeSync(oldZip.full);
    }
  }

  // 3. Bersihkan sisa folder temp ekstraksi NSIS di %TEMP%
  try {
    const sysTemp = os.tmpdir();
    for (const entry of fs.readdirSync(sysTemp)) {
      if (/^ns[a-z0-9]+\.tmp$/i.test(entry)) {
        fs.removeSync(path.join(sysTemp, entry));
      }
    }
  } catch (_) {}
}

// ================= CARI INSTALLER + .SIG & PUBLISH GITHUB =================
function findNsisArtifacts(version) {
  if (!fs.existsSync(NSIS_BUNDLE_DIR)) {
    throw new Error(`Folder bundle NSIS tidak ditemukan: ${NSIS_BUNDLE_DIR}`);
  }

  const files = fs.readdirSync(NSIS_BUNDLE_DIR);
  let exeFile = files.find((f) => f.endsWith('-setup.exe') && f.includes(version));
  if (!exeFile) {
    exeFile = files.find((f) => f.endsWith('-setup.exe'));
  }

  if (!exeFile) {
    throw new Error(`File installer *-setup.exe tidak ditemukan di ${NSIS_BUNDLE_DIR}`);
  }

  const sigFile = `${exeFile}.sig`;
  const exePath = path.join(NSIS_BUNDLE_DIR, exeFile);
  const sigPath = path.join(NSIS_BUNDLE_DIR, sigFile);

  if (!fs.existsSync(sigPath)) {
    throw new Error(
      `File tanda tangan ${sigFile} tidak ditemukan! Pastikan "createUpdaterArtifacts": true di tauri.conf.json.`
    );
  }

  const exeSize = fs.statSync(exePath).size;
  return { exePath, sigPath, exeSize };
}

async function publishTauriRelease(token, version, newTag, previousTag, allReleases) {
  const { exePath, sigPath, exeSize } = findNsisArtifacts(version);
  const signatureContent = fs.readFileSync(sigPath, 'utf8').trim();

  for (const rel of allReleases) {
    if (rel.draft && rel.tag_name === newTag) {
      console.log(`   Menghapus sisa draft lama ${newTag}...`);
      await githubRequest(
        'DELETE',
        `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/${rel.id}`,
        token
      );
    }
  }

  const notePayload = { tag_name: newTag, target_commitish: 'main' };
  if (previousTag) {
    notePayload.previous_tag_name = previousTag;
  }

  const notesRes = await githubRequest(
    'POST',
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/generate-notes`,
    token,
    notePayload
  );
  const releaseBody =
    notesRes.status === 200 && notesRes.data?.body
      ? notesRes.data.body
      : `Update ${newTag}`;

  const createRes = await githubRequest(
    'POST',
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
    token,
    {
      tag_name: newTag,
      target_commitish: 'main',
      name: newTag,
      body: releaseBody,
      draft: true,
      prerelease: false
    }
  );

  if (createRes.status !== 201 || !createRes.data?.id) {
    throw new Error(`Gagal membuat GitHub release (HTTP ${createRes.status}): ${createRes.raw}`);
  }

  const releaseId = createRes.data.id;
  const exeAssetName = uploadAssetWithCurl(token, releaseId, exePath);
  uploadAssetWithCurl(token, releaseId, sigPath);

  // Gunakan URL tag rilis resmi (bukan URL draft untagged-...)
  const exeDownloadUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${newTag}/${encodeURIComponent(exeAssetName)}`;

  const latestManifest = {
    version: newTag,
    notes: releaseBody,
    pub_date: new Date().toISOString(),
    platforms: {
      'windows-x86_64': {
        signature: signatureContent,
        url: exeDownloadUrl,
        size: exeSize
      }
    }
  };

  fs.ensureDirSync(TEMP_DIR);
  const latestJsonPath = path.join(TEMP_DIR, 'latest.json');
  fs.writeJsonSync(latestJsonPath, latestManifest, { spaces: 2 });

  uploadAssetWithCurl(token, releaseId, latestJsonPath);

  const pubRes = await githubRequest(
    'PATCH',
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/${releaseId}`,
    token,
    {
      draft: false,
      make_latest: 'true'
    }
  );

  if (pubRes.status !== 200) {
    throw new Error(`Gagal mempublikasikan release (HTTP ${pubRes.status}): ${pubRes.raw}`);
  }
}

// ================= EKSEKUSI UTAMA =================
async function run() {
  const token = process.env.GH_TOKEN;
  if (!token) {
    console.error('❌ ERROR: Environment variable GH_TOKEN tidak ditemukan.');
    process.exit(1);
  }

  const defaultKeyPath = path.join(os.homedir(), '.tauri', 'pemstd-board.key');
  const signingKey = process.env.TAURI_SIGNING_PRIVATE_KEY || (fs.existsSync(defaultKeyPath) ? defaultKeyPath : null);
  if (!signingKey) {
    console.error('❌ ERROR: Kunci signing Tauri tidak ditemukan.');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const uploadOnly = args.includes('--upload-only');
  const bumpArg = (args.find((a) => !a.startsWith('--')) || 'patch').toLowerCase();

  const pkg = fs.readJsonSync(path.join(ROOT_DIR, 'package.json'));

  console.log('1/5 Mengecek tag & rilis terakhir di GitHub...');
  const { latestPublished, allReleases } = await getGitHubReleaseState(token);
  const previousTag = latestPublished ? latestPublished.tag : null;

  if (uploadOnly) {
    const targetVersion = pkg.version;
    const targetTag = `v${targetVersion}`;
    console.log(`   Mode --upload-only aktif: mengunggah ulang bundle ${targetTag}...`);
    try {
      await publishTauriRelease(token, targetVersion, targetTag, previousTag, allReleases);
      console.log('5/5 Membersihkan file temporary & sisa bundle...');
      cleanupStorageAfterSuccess();
      console.log(`\n✅ SELESAI! PEMSTD Board ${targetTag} (Tauri) resmi ter-publish.`);
    } finally {
      fs.removeSync(TEMP_DIR);
    }
    return;
  }

  const baseVersion = latestPublished ? latestPublished.version : pkg.version;
  const newVersion = bumpVersion(baseVersion, bumpArg);
  const newTag = `v${newVersion}`;

  syncAllVersionFiles(newVersion);
  console.log(`   Previous tag: ${previousTag || 'Belum ada'} -> Tag baru: ${newTag}`);

  console.log('2/5 Membuat backup ZIP source code bersih (src + src-tauri)...');
  const zipFile = await createBackupZip(newVersion);
  console.log(`   Tersimpan di: backup scripts/${zipFile}`);

  try {
    console.log('3/5 Mem-build installer Tauri & membuat signature (.sig)...');
    fs.removeSync(NSIS_BUNDLE_DIR);
    execSync('npx tauri build --bundles nsis', {
      stdio: 'inherit',
      env: {
        ...process.env,
        TAURI_SIGNING_PRIVATE_KEY: signingKey,
        TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || ''
      }
    });

    console.log(`4/5 Membuat tag ${newTag} & mengunggah installer, .sig, serta latest.json ke GitHub...`);
    await publishTauriRelease(token, newVersion, newTag, previousTag, allReleases);

    console.log('5/5 Membersihkan file temporary, bundle lama, & sisa cache NSIS...');
    cleanupStorageAfterSuccess();

    console.log(`\n✅ SELESAI! PEMSTD Board ${newTag} (Tauri) resmi ter-publish dan siap auto-update.`);
  } finally {
    fs.removeSync(TEMP_DIR);
  }
}

run().catch((err) => {
  console.error('\n❌ Proses build gagal:', err.message);
  fs.removeSync(TEMP_DIR);
  process.exit(1);
});