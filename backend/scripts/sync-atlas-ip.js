// Local development only. Use the Atlas CLI login profile, never a database or API secret in code.
import { execFile } from 'node:child_process';
import { isIPv4 } from 'node:net';
import { loadEnvFile } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ENTRY_TTL_MS = 24 * 60 * 60 * 1000;
const COMMENT = 'Salestra local development (auto, 24h)';
const WAIT_MS = 60_000;

class AtlasSyncError extends Error {}

function isAtlasUri(uri) {
  const authority = /^mongodb(?:\+srv)?:\/\/([^/?#]+)/i.exec(uri || '')?.[1];
  const hosts = authority?.slice(authority.lastIndexOf('@') + 1).split(',');
  return Boolean(hosts?.length && hosts.every(host =>
    /^[a-z0-9.-]+\.mongodb\.net(?::[0-9]+)?$/i.test(host)));
}

export function readAtlasConfig(env) {
  if (env.NODE_ENV === 'production' || env.ATLAS_AUTO_IP?.trim().toLowerCase() !== 'true') {
    return null;
  }
  const uri = env.MONGO_URI?.trim();
  if (!uri || uri.includes('<PASSWORD_URL_ENCODED>')) {
    throw new AtlasSyncError('Isi MONGO_URI yang benar di backend/.env.');
  }
  if (!isAtlasUri(uri)) return null;
  const projectId = env.ATLAS_PROJECT_ID?.trim();
  const profile = env.ATLAS_CLI_PROFILE?.trim() || 'salestra';
  if (!/^[a-f0-9]{24}$/i.test(projectId || '')) {
    throw new AtlasSyncError('Isi ATLAS_PROJECT_ID (24 karakter heksadesimal) di backend/.env.');
  }
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(profile)) {
    throw new AtlasSyncError('ATLAS_CLI_PROFILE tidak valid.');
  }
  return { uri, projectId, profile };
}

async function detectPublicIp() {
  try {
    const response = await fetch('https://api.ipify.org', {
      signal: AbortSignal.timeout(10_000), redirect: 'error'
    });
    if (!response.ok) throw new Error();
    return (await response.text()).trim();
  } catch {
    throw new AtlasSyncError('Gagal mendeteksi IP publik. Periksa koneksi internet.');
  }
}

async function runAtlas(args) {
  // Atlas uses the chosen CLI profile. Don't pass known app secrets or credentials
  // from unrelated Atlas environment variables to the CLI subprocess.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => {
    const name = key.toUpperCase();
    return name !== 'MONGO_URI' && name !== 'JWT_SECRET' && !name.startsWith('MONGODB_ATLAS_');
  }));
  try {
    const { stdout } = await execFileAsync('atlas', args, {
      env, windowsHide: true, timeout: 20_000, maxBuffer: 2 * 1024 * 1024
    });
    return stdout;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new AtlasSyncError('Atlas CLI belum terpasang atau belum masuk PATH. Instal Atlas CLI, lalu buka ulang terminal.');
    }
    if (error?.killed) throw new AtlasSyncError('Atlas CLI tidak merespons. Periksa internet dan coba lagi.');
    // CLI output may contain credentials or account information: only emit a fixed hint.
    const detail = String(error?.stderr || '') + String(error?.stdout || '');
    if (/401|403|unauthorized|forbidden|not logged in|authenticat|expired|login|credentials/i.test(detail)) {
      throw new AtlasSyncError('Autentikasi/izin Atlas CLI gagal. Login kembali pada profil yang dipilih dan pastikan akun memiliki izin mengelola Network Access project.');
    }
    throw new AtlasSyncError('Perintah Atlas CLI gagal. Periksa profil, Project ID, akses Network Access, dan versi Atlas CLI.');
  }
}

async function listEntries(config, cli) {
  const output = await cli(['accessLists', 'list', '--projectId', config.projectId,
    '--profile', config.profile, '--limit', '500', '--output', 'json']);
  try {
    const parsed = JSON.parse(output);
    // The Atlas list API returns results; also accept a plain array from CLI versions.
    const entries = Array.isArray(parsed) ? parsed : parsed.results;
    if (!Array.isArray(entries)) throw new Error();
    return entries;
  } catch {
    throw new AtlasSyncError('Format respons IP Access List Atlas tidak dikenali. Perbarui Atlas CLI.');
  }
}

function findEntry(entries, ip, now) {
  return entries.find(entry => entry &&
    (entry.ipAddress === ip || entry.cidrBlock === ip + '/32') &&
    (!entry.deleteAfterDate || Date.parse(entry.deleteAfterDate) > now));
}

async function probeMongo(uri) {
  const { default: mongoose } = await import('mongoose');
  // This short-lived, read-only probe only waits for network access propagation.
  const client = new mongoose.mongo.MongoClient(uri, {
    serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, timeoutMS: 5000
  });
  try {
    await client.connect();
    await client.db('admin').command({ ping: 1 });
  } finally {
    await client.close().catch(() => {});
  }
}

function retryable(error) {
  return ['MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError',
    'MongoNetworkTimeoutError', 'MongoOperationTimeoutError'].includes(error?.name);
}

async function waitForMongo(uri, { probe, sleep, now, log }) {
  const deadline = now() + WAIT_MS;
  log('[Atlas] Memeriksa koneksi database (maks. sekitar 60 detik)...');
  for (;;) {
    try {
      await probe(uri);
      log('[Atlas] Koneksi MongoDB siap.');
      return;
    } catch (error) {
      if (!retryable(error) || error?.code === 18 || error?.code === 13) {
        throw new AtlasSyncError('IP telah diproses, tetapi koneksi database gagal. Periksa MONGO_URI, kredensial, dan status cluster.');
      }
      const remaining = deadline - now();
      if (remaining <= 0) {
        throw new AtlasSyncError('Koneksi MongoDB belum siap setelah menunggu. Periksa Network Access, DNS, jaringan, dan status cluster.');
      }
      await sleep(Math.min(3000, remaining));
    }
  }
}

export async function syncAtlasIp(config, {
  cli = runAtlas, detectIp = detectPublicIp, probe = probeMongo,
  sleep = delay, now = Date.now, log = console.log
} = {}) {
  log('[Atlas] Memeriksa IP publik...');
  const ip = await detectIp();
  if (!isIPv4(ip) || ip === '0.0.0.0') {
    throw new AtlasSyncError('IP publik IPv4 tidak valid; tidak ada perubahan Network Access.');
  }
  log('[Atlas] IP publik: ' + ip);
  const entries = await listEntries(config, cli);
  let entry = findEntry(entries, ip, now());
  let added = false;
  if (!entry) {
    const expiry = new Date(now() + ENTRY_TTL_MS).toISOString();
    try {
      await cli(['accessLists', 'create', ip, '--type', 'ipAddress',
        '--projectId', config.projectId, '--profile', config.profile,
        '--deleteAfter', expiry, '--comment', COMMENT, '--output', 'json']);
      added = true;
      log('[Atlas] IP baru ditambahkan (berlaku 24 jam).');
    } catch (error) {
      // Another process may have registered this exact IP since the first read.
      entry = findEntry(await listEntries(config, cli).catch(() => []), ip, now());
      if (!entry) throw error;
    }
  }
  if (!added) {
    log('[Atlas] IP sudah terdaftar; tidak ada perubahan.');
    if (entry?.deleteAfterDate && Date.parse(entry.deleteAfterDate) - now() < 60 * 60 * 1000) {
      log('[Atlas] Akses sementara akan segera kedaluwarsa. Jalankan ulang npm run dev setelah akses berakhir jika diperlukan.');
    }
  }
  await waitForMongo(config.uri, { probe, sleep, now, log });
  return { ip, added };
}

async function main() {
  try {
    try { loadEnvFile(); } catch (error) {
      if (error?.code !== 'ENOENT') throw new AtlasSyncError('File backend/.env tidak dapat dibaca.');
    }
    const config = readAtlasConfig(process.env);
    if (!config) {
      if (process.env.NODE_ENV !== 'production' && isAtlasUri(process.env.MONGO_URI)) {
        console.log('[Atlas] Auto IP belum diaktifkan. Lihat panduan Atlas CLI di README.');
      }
      return;
    }
    await syncAtlasIp(config);
  } catch (error) {
    console.error('[Atlas] ' + (error instanceof AtlasSyncError ? error.message : 'Sinkronisasi IP gagal. Periksa konfigurasi Atlas CLI dan jaringan.'));
    console.error('[Atlas] Untuk login: atlas auth login --profile salestra');
    console.error('[Atlas] Jika perlu akses manual, nonaktifkan sementara ATLAS_AUTO_IP di .env.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
