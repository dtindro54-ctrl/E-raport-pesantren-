import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// =========================================================================
// 1. INISIALISASI DATABASE SQLITE OTOMATIS (1 FILE DATABASE PER SEKOLAH)
// =========================================================================
function initResilientDatabase(): { db: Database.Database; dbFile: string } {
  const candidates: string[] = [];
  if (process.env.DB_DATA_DIR?.trim()) {
    candidates.push(path.resolve(process.env.DB_DATA_DIR.trim()));
  }
  const preferredDir = path.resolve(__dirname, 'private_erapor_data');
  const tmpDir = path.join(os.tmpdir(), 'erapor_2025_data');
  candidates.push(preferredDir, tmpDir);

  const seedSourceFile = path.join(preferredDir, 'database_erapor_2025.sqlite');

  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
      }
      fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
      const candidateFile = path.join(dir, 'database_erapor_2025.sqlite');

      // If falling back to /tmp and preferred DB is readable, seed it once
      if (dir !== preferredDir && !fs.existsSync(candidateFile) && fs.existsSync(seedSourceFile)) {
        try {
          fs.accessSync(seedSourceFile, fs.constants.R_OK);
          fs.copyFileSync(seedSourceFile, candidateFile);
        } catch {
          // ignore if preferred DB is not readable
        }
      }

      if (fs.existsSync(candidateFile)) {
        fs.accessSync(candidateFile, fs.constants.R_OK | fs.constants.W_OK);
      }

      const instance = new Database(candidateFile);
      instance.pragma('foreign_keys = ON');
      instance.pragma('busy_timeout = 5000');
      try {
        instance.pragma('journal_mode = WAL');
      } catch {
        // fallback cleanly if filesystem does not support WAL
      }
      // Verify actual write capability
      instance.exec('CREATE TABLE IF NOT EXISTS _health_check (id INTEGER PRIMARY KEY)');
      instance.exec('DROP TABLE IF EXISTS _health_check');
      return { db: instance, dbFile: candidateFile };
    } catch (err) {
      console.warn(`SQLite directory "${dir}" tidak dapat ditulis, mencoba lokasi cadangan:`, (err as Error)?.message);
    }
  }

  console.warn('Menggunakan database SQLite in-memory sebagai fallback terakhir.');
  const memDb = new Database(':memory:');
  memDb.pragma('foreign_keys = ON');
  return { db: memDb, dbFile: ':memory:' };
}

const { db, dbFile } = initResilientDatabase();

db.exec(`
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    csrf_token TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identity_hash TEXT NOT NULL,
    attempted_at INTEGER NOT NULL,
    success INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_identity_time ON login_attempts(identity_hash, attempted_at);

CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NULL,
    action TEXT NOT NULL,
    detail TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sekolah (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jenjang TEXT,
    nama_madrasah TEXT,
    npsn TEXT,
    nsm TEXT,
    alamat TEXT,
    kabupaten_kota TEXT,
    provinsi TEXT,
    kepala_madrasah TEXT,
    nip_kepala TEXT,
    tahun_ajaran TEXT,
    semester TEXT,
    tanggal_rapor TEXT
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    nip TEXT,
    email TEXT UNIQUE,
    password TEXT,
    role TEXT,
    kelas_id INTEGER NULL
);

CREATE TABLE IF NOT EXISTS kelas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_kelas TEXT,
    fase TEXT,
    wali_kelas TEXT,
    nip_wali TEXT
);

CREATE TABLE IF NOT EXISTS santris (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kelas_id INTEGER,
    nis TEXT,
    nisn TEXT,
    nama_lengkap TEXT,
    jenis_kelamin TEXT,
    tempat_lahir TEXT,
    tanggal_lahir TEXT,
    kamar_asrama TEXT
);

CREATE TABLE IF NOT EXISTS mapels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kelompok TEXT,
    nama_mapel TEXT,
    urutan INTEGER
);

CREATE TABLE IF NOT EXISTS guru_mapels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    kelas_id INTEGER,
    mapel_id INTEGER
);

CREATE TABLE IF NOT EXISTS tujuan_pembelajarans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mapel_id INTEGER,
    fase TEXT,
    urutan_atp INTEGER,
    kode_tp TEXT,
    elemen_cp TEXT,
    deskripsi_tp TEXT
);

CREATE TABLE IF NOT EXISTS nilai_detail_tps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    santri_id INTEGER,
    tp_id INTEGER,
    skor_tp REAL,
    UNIQUE(santri_id, tp_id)
);

CREATE TABLE IF NOT EXISTS nilais (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    santri_id INTEGER,
    mapel_id INTEGER,
    nilai_akhir REAL,
    deskripsi_tercapai TEXT,
    deskripsi_bimbingan TEXT,
    UNIQUE(santri_id, mapel_id)
);

CREATE TABLE IF NOT EXISTS nilai_ponpes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    santri_id INTEGER UNIQUE,
    capaian_tahfidz TEXT,
    predikat_tahfidz TEXT,
    akhlak_asrama TEXT,
    ibadah_ubudiyah TEXT,
    sakit INTEGER DEFAULT 0,
    izin INTEGER DEFAULT 0,
    alpha INTEGER DEFAULT 0,
    catatan TEXT,
    p5ra_tema TEXT,
    p5ra_judul TEXT,
    p5ra_nilai_rahmatan TEXT,
    p5ra_predikat TEXT,
    p5ra_catatan TEXT
);

CREATE TABLE IF NOT EXISTS nilai_p5ra_dimensi (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    santri_id INTEGER NOT NULL,
    dimensi TEXT NOT NULL,
    elemen TEXT NOT NULL,
    sub_elemen TEXT NOT NULL,
    nilai_rahmatan TEXT NOT NULL,
    capaian TEXT NOT NULL,
    deskripsi_progres TEXT NOT NULL,
    urutan INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS broadcast_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL,
    target_role TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal',
    judul TEXT NOT NULL,
    isi TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS broadcast_reads (
    message_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS presensi_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE NOT NULL,
    short_code TEXT NOT NULL,
    kelas_id INTEGER NOT NULL,
    tanggal TEXT NOT NULL,
    sesi TEXT NOT NULL DEFAULT 'Harian Pagi',
    created_by INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS presensi_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kelas_id INTEGER NOT NULL,
    santri_id INTEGER NOT NULL,
    tanggal TEXT NOT NULL,
    sesi TEXT NOT NULL DEFAULT 'Harian Pagi',
    status TEXT NOT NULL,
    metode TEXT NOT NULL DEFAULT 'manual',
    session_id INTEGER NULL,
    keterangan TEXT DEFAULT '',
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(santri_id, tanggal, sesi)
);

CREATE TABLE IF NOT EXISTS academic_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    judul TEXT NOT NULL,
    kategori TEXT NOT NULL,
    tanggal_mulai TEXT NOT NULL,
    tanggal_selesai TEXT NOT NULL,
    lokasi TEXT DEFAULT '',
    sasaran TEXT NOT NULL DEFAULT 'Semua Santri & Guru',
    deskripsi TEXT DEFAULT '',
    created_by INTEGER NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kkm_settings (
    kelas_id INTEGER NOT NULL,
    mapel_id INTEGER NOT NULL,
    kkm REAL NOT NULL DEFAULT 75,
    pengayaan_min REAL NOT NULL DEFAULT 90,
    updated_by INTEGER NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (kelas_id, mapel_id)
);

CREATE TABLE IF NOT EXISTS ranking_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    bobot_akademik INTEGER NOT NULL DEFAULT 60,
    bobot_kepesantrenan INTEGER NOT NULL DEFAULT 40,
    updated_by INTEGER NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promotion_criteria (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    min_rata_rata REAL NOT NULL DEFAULT 75,
    min_kehadiran_persen REAL NOT NULL DEFAULT 85,
    hari_efektif INTEGER NOT NULL DEFAULT 100,
    maks_alpha INTEGER NOT NULL DEFAULT 5,
    updated_by INTEGER NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rapor_submissions (
    santri_id INTEGER PRIMARY KEY,
    kelas_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'belum_dikirim',
    submitted_by INTEGER NULL,
    submitted_by_name TEXT DEFAULT '',
    submitted_at TEXT NULL,
    verified_by INTEGER NULL,
    verified_by_name TEXT DEFAULT '',
    verified_at TEXT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_santris_kelas ON santris(kelas_id);
CREATE INDEX IF NOT EXISTS idx_tp_mapel_fase ON tujuan_pembelajarans(mapel_id, fase);
CREATE INDEX IF NOT EXISTS idx_nilai_santri ON nilais(santri_id);
CREATE INDEX IF NOT EXISTS idx_nilai_tp_santri ON nilai_detail_tps(santri_id);
CREATE INDEX IF NOT EXISTS idx_p5ra_dimensi_santri ON nilai_p5ra_dimensi(santri_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_created ON broadcast_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_presensi_sessions_lookup ON presensi_sessions(kelas_id, tanggal, sesi);
CREATE INDEX IF NOT EXISTS idx_presensi_records_lookup ON presensi_records(kelas_id, tanggal, sesi);
CREATE INDEX IF NOT EXISTS idx_academic_events_dates ON academic_events(tanggal_mulai, tanggal_selesai);
CREATE INDEX IF NOT EXISTS idx_rapor_submissions_kelas ON rapor_submissions(kelas_id, status);

CREATE TABLE IF NOT EXISTS kokurikuler_kegiatan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    santri_id INTEGER NOT NULL,
    jenis TEXT NOT NULL,
    judul TEXT NOT NULL,
    dimensi_profil TEXT NOT NULL,
    capaian TEXT NOT NULL DEFAULT 'BSH',
    deskripsi TEXT NOT NULL,
    urutan INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_kokurikuler_santri ON kokurikuler_kegiatan(santri_id);
`);

// Migrasi aman untuk kolom tambahan pada tabel sekolah (logo_url, tampilkan_predikat_rapor) dan nilai_ponpes (pramuka, ekskul_lainnya)
{
  const sekolahCols = (db.prepare('PRAGMA table_info(sekolah)').all() as { name: string }[]).map(
    (c) => c.name
  );
  if (!sekolahCols.includes('logo_url')) {
    db.exec("ALTER TABLE sekolah ADD COLUMN logo_url TEXT DEFAULT ''");
  }
  if (!sekolahCols.includes('tampilkan_predikat_rapor')) {
    db.exec('ALTER TABLE sekolah ADD COLUMN tampilkan_predikat_rapor INTEGER NOT NULL DEFAULT 1');
  }

  const ponpesCols = (
    db.prepare('PRAGMA table_info(nilai_ponpes)').all() as { name: string }[]
  ).map((c) => c.name);
  if (!ponpesCols.includes('pramuka_predikat')) {
    db.exec("ALTER TABLE nilai_ponpes ADD COLUMN pramuka_predikat TEXT DEFAULT ''");
  }
  if (!ponpesCols.includes('pramuka_deskripsi')) {
    db.exec("ALTER TABLE nilai_ponpes ADD COLUMN pramuka_deskripsi TEXT DEFAULT ''");
  }
  if (!ponpesCols.includes('ekskul_lainnya')) {
    db.exec("ALTER TABLE nilai_ponpes ADD COLUMN ekskul_lainnya TEXT DEFAULT '[]'");
  }

  const subCols = (
    db.prepare('PRAGMA table_info(rapor_submissions)').all() as { name: string }[]
  ).map((c) => c.name);
  if (!subCols.includes('wali_verified_by')) {
    db.exec('ALTER TABLE rapor_submissions ADD COLUMN wali_verified_by INTEGER NULL');
  }
  if (!subCols.includes('wali_verified_by_name')) {
    db.exec("ALTER TABLE rapor_submissions ADD COLUMN wali_verified_by_name TEXT DEFAULT ''");
  }
  if (!subCols.includes('wali_verified_at')) {
    db.exec('ALTER TABLE rapor_submissions ADD COLUMN wali_verified_at TEXT NULL');
  }
  if (!subCols.includes('catatan_admin')) {
    db.exec("ALTER TABLE rapor_submissions ADD COLUMN catatan_admin TEXT DEFAULT ''");
  }
}

// Migrasi aman untuk memperkaya kolom tabel activity_logs (audit keamanan & pelacakan perubahan)
{
  const existingCols = (
    db.prepare('PRAGMA table_info(activity_logs)').all() as { name: string }[]
  ).map((c) => c.name);
  const migrations: [string, string][] = [
    ['actor_name', "ALTER TABLE activity_logs ADD COLUMN actor_name TEXT DEFAULT ''"],
    ['actor_role', "ALTER TABLE activity_logs ADD COLUMN actor_role TEXT DEFAULT 'system'"],
    ['category', "ALTER TABLE activity_logs ADD COLUMN category TEXT NOT NULL DEFAULT 'sistem'"],
    ['severity', "ALTER TABLE activity_logs ADD COLUMN severity TEXT NOT NULL DEFAULT 'info'"],
    ['target_entity', "ALTER TABLE activity_logs ADD COLUMN target_entity TEXT DEFAULT ''"],
    ['ip_address', "ALTER TABLE activity_logs ADD COLUMN ip_address TEXT DEFAULT ''"],
    ['metadata', 'ALTER TABLE activity_logs ADD COLUMN metadata TEXT NULL'],
  ];
  for (const [col, sql] of migrations) {
    if (!existingCols.includes(col)) {
      db.exec(sql);
    }
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_category ON activity_logs(category);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_severity ON activity_logs(severity);
  `);
}

// =========================================================================
// 2. HELPERS: HASHING, VALIDATION, CSV PARSING, AUTH MIDDLEWARE
// =========================================================================
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function validInt(value: unknown, min = 1): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < min) return null;
  return num;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function trimText(value: unknown, max = 255): string {
  return String(value ?? '').trim().slice(0, max);
}

function lcfirstTrimDesc(raw: string): string {
  const trimmed = raw.trim().replace(/^[.\s]+|[.\s]+$/g, '');
  if (!trimmed) return '';
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

type AuditCategory = 'keamanan' | 'nilai' | 'akun' | 'data_sinkron' | 'komunikasi' | 'sistem';
type AuditSeverity = 'info' | 'penting' | 'kritis';

function extractClientIp(req?: Request): string {
  if (!req) return '';
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return String(req.ip || req.socket?.remoteAddress || '').slice(0, 64);
}

function recordAuditLog(opts: {
  req?: Request;
  user?: { id?: number | null; name?: string | null; role?: string | null } | null;
  action: string;
  category: AuditCategory;
  severity?: AuditSeverity;
  targetEntity?: string;
  detail: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const userId = opts.user?.id ?? null;
    const actorName = trimText(opts.user?.name || 'Sistem', 150);
    const actorRole = trimText(opts.user?.role || 'system', 30);
    const severity: AuditSeverity = opts.severity || 'info';
    const targetEntity = trimText(opts.targetEntity || '', 160);
    const detail = trimText(opts.detail, 1000);
    const ipAddress = extractClientIp(opts.req);
    const metadataJson = opts.metadata ? JSON.stringify(opts.metadata).slice(0, 4000) : null;

    db.prepare(`
      INSERT INTO activity_logs (user_id, actor_name, actor_role, action, category, severity, target_entity, detail, ip_address, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      actorName,
      actorRole,
      trimText(opts.action, 80),
      opts.category,
      severity,
      targetEntity,
      detail,
      ipAddress,
      metadataJson
    );
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

function getSekolah() {
  return db.prepare('SELECT * FROM sekolah LIMIT 1').get() as Record<string, any> | undefined;
}

function getDefaultClassesForJenjang(jenjangRaw: string): { nama_kelas: string; fase: string }[] {
  const j = String(jenjangRaw || 'MTs').trim().toUpperCase();
  if (j === 'MI') {
    return [
      { nama_kelas: 'KELAS 1', fase: 'A' },
      { nama_kelas: 'KELAS 2', fase: 'A' },
      { nama_kelas: 'KELAS 3', fase: 'B' },
      { nama_kelas: 'KELAS 4', fase: 'B' },
      { nama_kelas: 'KELAS 5', fase: 'C' },
      { nama_kelas: 'KELAS 6', fase: 'C' },
    ];
  }
  if (j === 'RA') {
    return [
      { nama_kelas: 'KELOMPOK A', fase: 'A' },
      { nama_kelas: 'KELOMPOK B', fase: 'A' },
    ];
  }
  if (j === 'MA') {
    return [
      { nama_kelas: 'X-A', fase: 'E' },
      { nama_kelas: 'XI-A', fase: 'F' },
      { nama_kelas: 'XII-A', fase: 'F' },
    ];
  }
  if (j === 'PESANTREN') {
    return [
      { nama_kelas: 'VII-A', fase: 'D' },
      { nama_kelas: 'VIII-A', fase: 'D' },
      { nama_kelas: 'IX-A', fase: 'D' },
      { nama_kelas: 'X-A', fase: 'E' },
      { nama_kelas: 'XI-A', fase: 'F' },
      { nama_kelas: 'XII-A', fase: 'F' },
    ];
  }
  // Default MTs
  return [
    { nama_kelas: 'VII-A', fase: 'D' },
    { nama_kelas: 'VIII-A', fase: 'D' },
    { nama_kelas: 'IX-A', fase: 'D' },
  ];
}

function getKelasSortRank(namaKelas: string): [number, string] {
  const s = String(namaKelas || '').trim().toUpperCase();
  const romanMap: Record<string, number> = {
    XII: 12,
    XI: 11,
    X: 10,
    IX: 9,
    VIII: 8,
    VII: 7,
    VI: 6,
    V: 5,
    IV: 4,
    III: 3,
    II: 2,
    I: 1,
  };
  const romanMatch = s.match(/^(?:KELAS\s+)?(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)(?:\b|[-_\s])/);
  if (romanMatch && romanMap[romanMatch[1]]) {
    return [romanMap[romanMatch[1]], s];
  }
  const numMatch = s.match(/(\d+)/);
  if (numMatch) {
    return [Number(numMatch[1]), s];
  }
  return [999, s];
}

function sortKelasNaturally<T extends { nama_kelas: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const [ra, sa] = getKelasSortRank(a.nama_kelas);
    const [rb, sb] = getKelasSortRank(b.nama_kelas);
    if (ra !== rb) return ra - rb;
    return sa.localeCompare(sb, 'id', { numeric: true, sensitivity: 'base' });
  });
}

function ensureMultiLevelDefaultClasses() {
  try {
    const sekolah = getSekolah();
    if (!sekolah) return;
    const countRow = db.prepare('SELECT COUNT(*) as c FROM kelas').get() as { c: number };
    if (Number(countRow?.c || 0) > 1) return;

    const existingRows = db.prepare('SELECT lower(trim(nama_kelas)) as nk FROM kelas').all() as { nk: string }[];
    const existingSet = new Set(existingRows.map((r) => r.nk));
    const defaults = getDefaultClassesForJenjang(String(sekolah.jenjang || 'MTs'));
    const insertStmt = db.prepare(
      "INSERT INTO kelas (nama_kelas, fase, wali_kelas, nip_wali) VALUES (?, ?, 'Belum Ditentukan', '-')"
    );
    const tx = db.transaction(() => {
      for (const item of defaults) {
        if (!existingSet.has(item.nama_kelas.toLowerCase())) {
          insertStmt.run(item.nama_kelas, item.fase);
          existingSet.add(item.nama_kelas.toLowerCase());
        }
      }
    });
    tx();
  } catch (err) {
    console.warn('[Startup] Lewati auto-populate kelas lanjutan:', err);
  }
}

ensureMultiLevelDefaultClasses();

function getPresensiSummaryMapForSantris(santriIds: number[]) {
  const map = new Map<
    number,
    { hadir: number; sakit: number; izin: number; alpha: number; total: number; persen: number }
  >();
  if (santriIds.length === 0) return map;
  const placeholders = santriIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT
         santri_id,
         SUM(CASE WHEN status = 'H' THEN 1 ELSE 0 END) as hadir,
         SUM(CASE WHEN status = 'S' THEN 1 ELSE 0 END) as sakit,
         SUM(CASE WHEN status = 'I' THEN 1 ELSE 0 END) as izin,
         SUM(CASE WHEN status = 'A' THEN 1 ELSE 0 END) as alpha,
         COUNT(*) as total
       FROM presensi_records
       WHERE santri_id IN (${placeholders})
       GROUP BY santri_id`
    )
    .all(...santriIds) as {
    santri_id: number;
    hadir: number | null;
    sakit: number | null;
    izin: number | null;
    alpha: number | null;
    total: number | null;
  }[];
  for (const r of rows) {
    const hadir = Number(r.hadir ?? 0);
    const sakit = Number(r.sakit ?? 0);
    const izin = Number(r.izin ?? 0);
    const alpha = Number(r.alpha ?? 0);
    const total = Number(r.total ?? 0);
    const persen = total > 0 ? Math.round((hadir / total) * 1000) / 10 : 0;
    map.set(Number(r.santri_id), { hadir, sakit, izin, alpha, total, persen });
  }
  return map;
}

// Sinkronisasi otomatis rekap S/I/A dari presensi_records -> nilai_ponpes (single source of truth)
function syncPresensiToNilaiPonpes(santriIds: number[]): number {
  const uniqueIds = Array.from(new Set(santriIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return 0;
  const summaryMap = getPresensiSummaryMapForSantris(uniqueIds);
  if (summaryMap.size === 0) return 0;

  let synced = 0;
  const existingStmt = db.prepare('SELECT id FROM nilai_ponpes WHERE santri_id = ?');
  const updateStmt = db.prepare('UPDATE nilai_ponpes SET sakit = ?, izin = ?, alpha = ? WHERE santri_id = ?');
  const insertStmt = db.prepare(`
    INSERT INTO nilai_ponpes
      (santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah, sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan, pramuka_predikat, pramuka_deskripsi)
    VALUES (?, 'Juz 30', 'Jayyid Jiddan', 'Baik', 'Baik', ?, ?, ?, 'Pertahankan kedisiplinan dan ketekunan belajar.', 'Kearifan Lokal & Hidup Berkelanjutan', 'Pesantren Hijau Berbasis Ekoteologi', "Ta'addub & Qudwah", 'BSH', 'Ananda menunjukkan perkembangan karakter yang baik selama projek berlangsung.', 'Baik', 'Aktif mengikuti latihan rutin Pramuka, mampu bekerja sama dalam regu, serta memahami materi kepramukaan dengan baik.')
  `);

  const tx = db.transaction(() => {
    for (const [sId, agg] of summaryMap.entries()) {
      if (agg.total <= 0) continue;
      if (existingStmt.get(sId)) {
        updateStmt.run(agg.sakit, agg.izin, agg.alpha, sId);
      } else {
        insertStmt.run(sId, agg.sakit, agg.izin, agg.alpha);
      }
      synced++;
    }
  });
  tx();
  return synced;
}

function getAllowedPresensiKelasForUser(user: AuthedUser): any[] {
  if (user.role === 'wali_kelas' && user.kelas_id) {
    return db.prepare('SELECT * FROM kelas WHERE id = ?').all(user.kelas_id) as any[];
  }
  if (user.role === 'guru_mapel') {
    const plotted = db
      .prepare(
        `SELECT DISTINCT k.*
         FROM kelas k
         JOIN guru_mapels gm ON gm.kelas_id = k.id
         WHERE gm.user_id = ?`
      )
      .all(user.id) as any[];
    if (plotted.length > 0) return sortKelasNaturally(plotted);
    return sortKelasNaturally(db.prepare('SELECT * FROM kelas ORDER BY id ASC').all() as any[]);
  }
  return sortKelasNaturally(db.prepare('SELECT * FROM kelas ORDER BY id ASC').all() as any[]);
}

function formatMonthLabelID(yyyyMm: string): string {
  const parts = yyyyMm.split('-');
  if (parts.length !== 2) return yyyyMm;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return yyyyMm;
  const d = new Date(Date.UTC(year, monthIdx, 1));
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

function formatShortMonthLabelID(yyyyMm: string): string {
  const parts = yyyyMm.split('-');
  if (parts.length !== 2) return yyyyMm;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return yyyyMm;
  const d = new Date(Date.UTC(year, monthIdx, 1));
  const mon = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' }).format(d);
  return `${mon} ${String(year).slice(-2)}`;
}

function shiftMonthIso(yyyyMm: string, delta: number): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function computeMonthlyAttendanceTrend(
  user: AuthedUser,
  kelasIdFilter?: number | null,
  monthsCount = 6
) {
  const safeMonths = monthsCount === 12 ? 12 : 6;
  let scopedKelasId: number | null = null;
  let namaKelas = 'Semua Rombel';

  if (user.role === 'wali_kelas') {
    scopedKelasId = user.kelas_id ?? 0;
    if (scopedKelasId > 0) {
      const kRow = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(scopedKelasId) as
        | { nama_kelas: string }
        | undefined;
      namaKelas = kRow ? `Kelas ${kRow.nama_kelas}` : 'Kelas Perwalian';
    } else {
      namaKelas = 'Belum Ada Kelas';
    }
  } else if (kelasIdFilter && kelasIdFilter > 0) {
    const kRow = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasIdFilter) as
      | { id: number; nama_kelas: string }
      | undefined;
    if (kRow) {
      scopedKelasId = kRow.id;
      namaKelas = `Kelas ${kRow.nama_kelas}`;
    }
  }

  const whereClause = scopedKelasId !== null ? 'WHERE kelas_id = ?' : '';
  const queryParams = scopedKelasId !== null ? [scopedKelasId] : [];

  const aggRows = db
    .prepare(
      `SELECT
         substr(tanggal, 1, 7) as bulan,
         SUM(CASE WHEN status = 'H' THEN 1 ELSE 0 END) as hadir,
         SUM(CASE WHEN status = 'S' THEN 1 ELSE 0 END) as sakit,
         SUM(CASE WHEN status = 'I' THEN 1 ELSE 0 END) as izin,
         SUM(CASE WHEN status = 'A' THEN 1 ELSE 0 END) as alpha,
         COUNT(*) as total,
         COUNT(DISTINCT tanggal) as hari_aktif
       FROM presensi_records
       ${whereClause}
       GROUP BY substr(tanggal, 1, 7)
       ORDER BY bulan ASC`
    )
    .all(...queryParams) as {
    bulan: string;
    hadir: number | null;
    sakit: number | null;
    izin: number | null;
    alpha: number | null;
    total: number | null;
    hari_aktif: number | null;
  }[];

  const byMonth = new Map<
    string,
    { hadir: number; sakit: number; izin: number; alpha: number; total: number; hariAktif: number }
  >();
  let latestRecordedMonth = '';
  for (const r of aggRows) {
    if (!r.bulan || !/^\d{4}-\d{2}$/.test(r.bulan)) continue;
    byMonth.set(r.bulan, {
      hadir: Number(r.hadir ?? 0),
      sakit: Number(r.sakit ?? 0),
      izin: Number(r.izin ?? 0),
      alpha: Number(r.alpha ?? 0),
      total: Number(r.total ?? 0),
      hariAktif: Number(r.hari_aktif ?? 0),
    });
    if (!latestRecordedMonth || r.bulan > latestRecordedMonth) {
      latestRecordedMonth = r.bulan;
    }
  }

  const currentMonth = todayIsoDate().slice(0, 7);
  const endMonth =
    latestRecordedMonth && latestRecordedMonth > currentMonth ? latestRecordedMonth : currentMonth;

  const points: {
    bulan: string;
    label: string;
    namaBulan: string;
    hadir: number;
    sakit: number;
    izin: number;
    alpha: number;
    total: number;
    hariAktif: number;
    persenKehadiran: number | null;
  }[] = [];

  for (let i = safeMonths - 1; i >= 0; i--) {
    const mKey = shiftMonthIso(endMonth, -i);
    const rec = byMonth.get(mKey);
    const hadir = rec?.hadir ?? 0;
    const sakit = rec?.sakit ?? 0;
    const izin = rec?.izin ?? 0;
    const alpha = rec?.alpha ?? 0;
    const total = rec?.total ?? 0;
    const hariAktif = rec?.hariAktif ?? 0;
    const persenKehadiran = total > 0 ? Math.round((hadir / total) * 1000) / 10 : null;

    points.push({
      bulan: mKey,
      label: formatShortMonthLabelID(mKey),
      namaBulan: formatMonthLabelID(mKey),
      hadir,
      sakit,
      izin,
      alpha,
      total,
      hariAktif,
      persenKehadiran,
    });
  }

  let totalRecords = 0;
  let totalHadir = 0;
  let totalSakit = 0;
  let totalIzin = 0;
  let totalAlpha = 0;
  const activePoints = points.filter((p) => p.total > 0 && p.persenKehadiran !== null);

  for (const p of points) {
    totalRecords += p.total;
    totalHadir += p.hadir;
    totalSakit += p.sakit;
    totalIzin += p.izin;
    totalAlpha += p.alpha;
  }

  const rataPersenKehadiran =
    totalRecords > 0 ? Math.round((totalHadir / totalRecords) * 1000) / 10 : null;

  let bulanTertinggi: { namaBulan: string; persenKehadiran: number } | null = null;
  let bulanTerendah: { namaBulan: string; persenKehadiran: number } | null = null;
  if (activePoints.length > 0) {
    const sorted = [...activePoints].sort(
      (a, b) => (b.persenKehadiran ?? 0) - (a.persenKehadiran ?? 0)
    );
    bulanTertinggi = {
      namaBulan: sorted[0].namaBulan,
      persenKehadiran: sorted[0].persenKehadiran!,
    };
    const lowest = sorted[sorted.length - 1];
    bulanTerendah = {
      namaBulan: lowest.namaBulan,
      persenKehadiran: lowest.persenKehadiran!,
    };
  }

  let deltaBulanTerakhir: number | null = null;
  if (activePoints.length >= 2) {
    const prev = activePoints[activePoints.length - 2].persenKehadiran!;
    const curr = activePoints[activePoints.length - 1].persenKehadiran!;
    deltaBulanTerakhir = Math.round((curr - prev) * 10) / 10;
  }

  return {
    selectedKelasId: scopedKelasId,
    namaKelas,
    monthsCount: safeMonths,
    points,
    summary: {
      totalRecords,
      totalHadir,
      totalSakit,
      totalIzin,
      totalAlpha,
      activeMonthsCount: activePoints.length,
      rataPersenKehadiran,
      deltaBulanTerakhir,
      bulanTertinggi,
      bulanTerendah,
    },
  };
}

function computeMonthlyPresensiRecap(kelasId: number, bulan: string) {
  const kelasRow = db.prepare('SELECT * FROM kelas WHERE id = ?').get(kelasId) as any;
  const santris = db
    .prepare('SELECT id, nis, nisn, nama_lengkap, kamar_asrama FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap ASC')
    .all(kelasId) as { id: number; nis: string; nisn: string; nama_lengkap: string; kamar_asrama: string }[];

  const monthRecords = db
    .prepare(
      `SELECT santri_id, tanggal, sesi, status, metode, keterangan
       FROM presensi_records
       WHERE kelas_id = ? AND substr(tanggal, 1, 7) = ?
       ORDER BY tanggal ASC, id ASC`
    )
    .all(kelasId, bulan) as {
    santri_id: number;
    tanggal: string;
    sesi: string;
    status: 'H' | 'S' | 'I' | 'A';
    metode: string;
    keterangan: string;
  }[];

  const activeDateSet = new Set<string>();
  // Per santri per tanggal (jika ada beberapa sesi di tanggal sama, catat semua sesi & status utama harian)
  const monthBySantri = new Map<
    number,
    {
      hadir: number;
      sakit: number;
      izin: number;
      alpha: number;
      total: number;
      dailyMap: Record<string, 'H' | 'S' | 'I' | 'A'>;
      logs: { tanggal: string; sesi: string; status: 'H' | 'S' | 'I' | 'A'; metode: string; keterangan: string }[];
    }
  >();

  for (const r of monthRecords) {
    activeDateSet.add(r.tanggal);
    if (!monthBySantri.has(r.santri_id)) {
      monthBySantri.set(r.santri_id, {
        hadir: 0,
        sakit: 0,
        izin: 0,
        alpha: 0,
        total: 0,
        dailyMap: {},
        logs: [],
      });
    }
    const entry = monthBySantri.get(r.santri_id)!;
    if (r.status === 'H') entry.hadir++;
    else if (r.status === 'S') entry.sakit++;
    else if (r.status === 'I') entry.izin++;
    else if (r.status === 'A') entry.alpha++;
    entry.total++;
    entry.dailyMap[r.tanggal] = r.status;
    entry.logs.push({
      tanggal: r.tanggal,
      sesi: r.sesi,
      status: r.status,
      metode: r.metode,
      keterangan: r.keterangan || '',
    });
  }

  const activeDates = Array.from(activeDateSet).sort();
  const semSummaryMap = getPresensiSummaryMapForSantris(santris.map((s) => s.id));

  let totalHadir = 0;
  let totalSakit = 0;
  let totalIzin = 0;
  let totalAlpha = 0;
  let sumPct = 0;
  let pctCount = 0;
  let santriPerluPerhatian = 0;

  const students = santris.map((s) => {
    const m = monthBySantri.get(s.id) || {
      hadir: 0,
      sakit: 0,
      izin: 0,
      alpha: 0,
      total: 0,
      dailyMap: {},
      logs: [],
    };
    const persen = m.total > 0 ? Math.round((m.hadir / m.total) * 1000) / 10 : null;
    totalHadir += m.hadir;
    totalSakit += m.sakit;
    totalIzin += m.izin;
    totalAlpha += m.alpha;
    if (persen !== null) {
      sumPct += persen;
      pctCount++;
      if (persen < 85 || m.alpha >= 3) santriPerluPerhatian++;
    }
    const sem = semSummaryMap.get(s.id) || { hadir: 0, sakit: 0, izin: 0, alpha: 0, total: 0, persen: 0 };
    return {
      santriId: s.id,
      nis: s.nis || '',
      nisn: s.nisn || '',
      namaLengkap: s.nama_lengkap,
      kamarAsrama: s.kamar_asrama || '-',
      hadir: m.hadir,
      sakit: m.sakit,
      izin: m.izin,
      alpha: m.alpha,
      totalTercatat: m.total,
      persenKehadiran: persen,
      semHadir: sem.hadir,
      semSakit: sem.sakit,
      semIzin: sem.izin,
      semAlpha: sem.alpha,
      semTotal: sem.total,
      semPersen: sem.total > 0 ? sem.persen : null,
      dailyMap: m.dailyMap,
      logs: m.logs,
    };
  });

  const rataPersenKehadiran = pctCount > 0 ? Math.round((sumPct / pctCount) * 10) / 10 : null;

  return {
    kelas: kelasRow,
    bulan,
    namaBulan: formatMonthLabelID(bulan),
    activeDates,
    summary: {
      totalSantri: santris.length,
      hariAktifBulan: activeDates.length,
      totalHadir,
      totalSakit,
      totalIzin,
      totalAlpha,
      rataPersenKehadiran,
      santriPerluPerhatian,
    },
    students,
  };
}

interface AuthedUser {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: 'admin' | 'wali_kelas' | 'guru_mapel' | 'musyrif';
  kelas_id: number | null;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  sessionToken?: string;
  csrfToken?: string;
}

function attachSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const headerToken = req.header('x-session-token');
  const cookieToken = req.cookies?.erapor_session;
  const token = (headerToken && headerToken.length >= 32 ? headerToken : cookieToken) || '';
  if (token) {
    const now = Math.floor(Date.now() / 1000);
    const sessionRow = db
      .prepare('SELECT token, user_id, csrf_token, expires_at FROM sessions WHERE token = ? AND expires_at > ?')
      .get(token, now) as { token: string; user_id: number; csrf_token: string; expires_at: number } | undefined;
    if (sessionRow) {
      const user = db
        .prepare('SELECT id, name, nip, email, role, kelas_id FROM users WHERE id = ?')
        .get(sessionRow.user_id) as AuthedUser | undefined;
      if (user) {
        req.user = user;
        req.sessionToken = sessionRow.token;
        req.csrfToken = sessionRow.csrf_token;
      }
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  next();
}

function requireRole(roles: AuthedUser['role'][]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Akses ditolak. Anda tidak memiliki hak untuk melakukan tindakan ini.' });
      return;
    }
    next();
  };
}

function verifyCsrf(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.user && req.csrfToken) {
    const provided = req.header('x-csrf-token') || '';
    if (!provided || provided !== req.csrfToken) {
      res.status(419).json({ error: 'Sesi formulir tidak valid atau kedaluwarsa. Muat ulang halaman, lalu coba lagi.' });
      return;
    }
  }
  next();
}

// =========================================================================
// 3. EXPRESS APP & SECURITY HEADERS
// =========================================================================
const app = express();
app.use(cookieParser());
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(attachSession);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// =========================================================================
// 4. API ROUTES
// =========================================================================

// Bootstrap: cek instalasi, data sekolah, dan user sesi aktif
app.get('/api/bootstrap', (req: AuthedRequest, res: Response) => {
  const sekolah = getSekolah() || null;
  let userWithClass: (AuthedUser & { nama_kelas?: string | null }) | null = null;
  if (req.user) {
    let nama_kelas: string | null = null;
    if (req.user.kelas_id) {
      const k = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(req.user.kelas_id) as { nama_kelas: string } | undefined;
      nama_kelas = k?.nama_kelas ?? null;
    }
    userWithClass = { ...req.user, nama_kelas };
  }
  res.json({
    installed: Boolean(sekolah),
    sekolah,
    user: userWithClass,
    csrfToken: req.csrfToken || '',
  });
});

// A. PROSES INSTALASI APLIKASI & REGISTRASI SEKOLAH (NPSN)
app.post('/api/install', (req: Request, res: Response) => {
  if (getSekolah()) {
    res.status(409).json({ error: 'Aplikasi sudah diinstal untuk satuan pendidikan ini.' });
    return;
  }

  const body = req.body || {};
  const requiredFields = [
    'jenjang', 'nama_madrasah', 'npsn', 'alamat', 'kabupaten_kota',
    'provinsi', 'kepala_madrasah', 'tahun_ajaran', 'semester',
    'tanggal_rapor', 'admin_name', 'admin_email', 'admin_password',
  ];
  for (const field of requiredFields) {
    if (!trimText(body[field])) {
      res.status(422).json({ error: `Data instalasi belum lengkap: ${field}` });
      return;
    }
  }

  const jenjang = trimText(body.jenjang, 20);
  const semester = trimText(body.semester, 20);
  const npsn = trimText(body.npsn, 16);
  const adminEmail = trimText(body.admin_email, 190).toLowerCase();
  const adminPassword = String(body.admin_password || '');
  const tanggalRapor = trimText(body.tanggal_rapor, 20);

  if (
    !['RA', 'MI', 'MTs', 'MA', 'PESANTREN'].includes(jenjang) ||
    !['Ganjil', 'Genap'].includes(semester) ||
    !/^[0-9]{8}$/.test(npsn) ||
    !isValidEmail(adminEmail) ||
    adminPassword.length < 8 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalRapor)
  ) {
    res.status(422).json({
      error: 'Periksa jenjang, NPSN (8 digit angka), semester, tanggal rapor, email, dan password (minimal 8 karakter).',
    });
    return;
  }

  const includeSample = Boolean(body.include_sample_data);

  const runInstall = db.transaction(() => {
    db.prepare(`
      INSERT INTO sekolah (jenjang, nama_madrasah, npsn, nsm, alamat, kabupaten_kota, provinsi, kepala_madrasah, nip_kepala, tahun_ajaran, semester, tanggal_rapor)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      jenjang,
      trimText(body.nama_madrasah, 200).toUpperCase(),
      npsn,
      trimText(body.nsm, 30),
      trimText(body.alamat, 500),
      trimText(body.kabupaten_kota, 100),
      trimText(body.provinsi, 100),
      trimText(body.kepala_madrasah, 150),
      trimText(body.nip_kepala, 50),
      trimText(body.tahun_ajaran, 20),
      semester,
      tanggalRapor
    );

    db.prepare('INSERT INTO users (name, nip, email, password, role, kelas_id) VALUES (?, ?, ?, ?, ?, NULL)').run(
      trimText(body.admin_name, 150),
      '-',
      adminEmail,
      hashPassword(adminPassword),
      'admin'
    );

    const defaultMapels: [string, string, number][] = [
      ['B_PAI_ARAB', "Al-Qur'an Hadits", 1],
      ['B_PAI_ARAB', 'Akidah Akhlak', 2],
      ['B_PAI_ARAB', 'Fikih', 3],
      ['B_PAI_ARAB', 'Sejarah Kebudayaan Islam (SKI)', 4],
      ['B_PAI_ARAB', 'Bahasa Arab', 5],
      ['A_UMUM', 'Pendidikan Pancasila', 6],
      ['A_UMUM', 'Bahasa Indonesia', 7],
      ['A_UMUM', 'Matematika', 8],
      ['A_UMUM', 'Ilmu Pengetahuan Alam dan Sosial (IPAS)', 9],
      ['A_UMUM', 'Bahasa Inggris', 10],
      ['D_DINIYAH', "Tahfidz Al-Qur'an & Tajwid", 11],
      ['D_DINIYAH', 'Kitab Kuning (Nahwu & Shorof)', 12],
    ];
    const insertMapel = db.prepare('INSERT INTO mapels (kelompok, nama_mapel, urutan) VALUES (?, ?, ?)');
    const mapelIds: Record<string, number> = {};
    for (const [kelompok, nama, urutan] of defaultMapels) {
      const info = insertMapel.run(kelompok, nama, urutan);
      mapelIds[nama] = Number(info.lastInsertRowid);
    }

    const defaultClasses = getDefaultClassesForJenjang(jenjang);
    const insertDefaultKelas = db.prepare(
      "INSERT INTO kelas (nama_kelas, fase, wali_kelas, nip_wali) VALUES (?, ?, 'Belum Ditentukan', '-')"
    );
    const seededKelasIds: number[] = [];
    for (const cls of defaultClasses) {
      const info = insertDefaultKelas.run(cls.nama_kelas, cls.fase);
      seededKelasIds.push(Number(info.lastInsertRowid));
    }

    if (includeSample && seededKelasIds.length > 0) {
      const kelasId = seededKelasIds[0];
      const faseDefault = defaultClasses[0]?.fase || 'D';
      db.prepare('UPDATE kelas SET wali_kelas = ?, nip_wali = ? WHERE id = ?').run(
        'Ust. H. Muhammad Ridwan, S.Pd.I.',
        '198704122015031002',
        kelasId
      );

      // Akun contoh wali kelas dan guru mapel
      db.prepare('INSERT INTO users (name, nip, email, password, role, kelas_id) VALUES (?, ?, ?, ?, ?, ?)').run(
        'Ust. H. Muhammad Ridwan, S.Pd.I.',
        '198704122015031002',
        'walikelas@pesantren.sch.id',
        hashPassword('guru12345'),
        'wali_kelas',
        kelasId
      );
      const guruInfo = db
        .prepare('INSERT INTO users (name, nip, email, password, role, kelas_id) VALUES (?, ?, ?, ?, ?, NULL)')
        .run(
          'Ustadzah Siti Aminah, M.Pd.',
          '199008192019032004',
          'guru@pesantren.sch.id',
          hashPassword('guru12345'),
          'guru_mapel'
        );
      const guruId = Number(guruInfo.lastInsertRowid);

      const sampleMapelNames = [
        "Al-Qur'an Hadits",
        'Fikih',
        'Bahasa Arab',
        'Matematika',
        'Bahasa Indonesia',
        "Tahfidz Al-Qur'an & Tajwid",
        'Kitab Kuning (Nahwu & Shorof)',
      ];
      const assignStmt = db.prepare('INSERT INTO guru_mapels (user_id, kelas_id, mapel_id) VALUES (?, ?, ?)');
      for (const nm of sampleMapelNames) {
        if (mapelIds[nm]) assignStmt.run(guruId, kelasId, mapelIds[nm]);
      }

      const sampleSantris = [
        ['2607001', '0134567890', 'MUHAMMAD FATIH AL-GHAZALI', 'L', 'Semarang', '2013-05-14', 'Asrama Abu Bakar 01'],
        ['2607002', '0134567891', 'AISYAH HUMAIRA PUTRI', 'P', 'Demak', '2013-08-20', 'Asrama Khadijah 02'],
        ['2607003', '0134567892', 'AHMAD ZIDANE AL-FARUQ', 'L', 'Kudus', '2013-02-11', 'Asrama Umar 03'],
        ['2607004', '0134567893', 'FATIMAH AZZAHRA', 'P', 'Kendal', '2013-11-04', 'Asrama Aisyah 01'],
        ['2607005', '0134567894', 'NAUFAL HAKIM PRASETYO', 'L', 'Pati', '2013-06-27', 'Asrama Utsman 02'],
      ];
      const insertSantri = db.prepare(
        'INSERT INTO santris (kelas_id, nis, nisn, nama_lengkap, jenis_kelamin, tempat_lahir, tanggal_lahir, kamar_asrama) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      const santriIds: { id: number; nama: string }[] = [];
      for (const s of sampleSantris) {
        const info = insertSantri.run(kelasId, ...s);
        santriIds.push({ id: Number(info.lastInsertRowid), nama: s[2] });
      }

      const sampleTps: [string, number, string, string, string][] = [
        ["Al-Qur'an Hadits", 1, 'TP.1', 'Tajwid & Tilawah', "menerapkan hukum bacaan mad thabi'i dan mad far'i dalam membaca Al-Qur'an dengan tartil"],
        ["Al-Qur'an Hadits", 2, 'TP.2', 'Hadits Pilihan', 'menjelaskan kandungan hadits tentang keutamaan menuntut ilmu dan berbakti kepada orang tua'],
        ['Fikih', 1, 'TP.1', 'Fikih Ibadah', 'memahami tata cara thaharah, wudhu, dan tayamum sesuai tuntunan syariat'],
        ['Fikih', 2, 'TP.2', 'Shalat Fardhu', 'mempraktikkan bacaan dan gerakan shalat berjamaah dengan tuma\'ninah'],
        ['Bahasa Arab', 1, 'TP.1', 'Istima & Kalam', 'melakukan percakapan sederhana bertema perkenalan dan lingkungan madrasah'],
        ['Bahasa Arab', 2, 'TP.2', 'Qiraah & Kitabah', 'memahami kosakata dasar dan menyusun kalimat mubtada khabar secara tepat'],
        ['Matematika', 1, 'TP.1', 'Bilangan', 'menyelesaikan operasi hitung bilangan bulat dan pecahan dalam konteks sehari-hari'],
        ['Matematika', 2, 'TP.2', 'Aljabar', 'menyederhanakan bentuk aljabar dan menyelesaikan persamaan linear satu variabel'],
        ['Bahasa Indonesia', 1, 'TP.1', 'Membaca & Memirsa', 'mengidentifikasi struktur dan kaidah kebahasaan teks deskripsi secara cermat'],
        ['Bahasa Indonesia', 2, 'TP.2', 'Menulis', 'menulis teks narasi imajinatif dengan penggunaan ejaan dan tanda baca yang baku'],
        ["Tahfidz Al-Qur'an & Tajwid", 1, 'TP.1', 'Hafalan Juz 30', 'menghafal surat-surat pilihan pada Juz 30 dengan kelancaran mutqin'],
        ["Tahfidz Al-Qur'an & Tajwid", 2, 'TP.2', 'Makharijul Huruf', 'melafalkan makharijul huruf dan sifatul huruf secara fasih saat tasmi'],
        ['Kitab Kuning (Nahwu & Shorof)', 1, 'TP.1', 'Kalam & I\'rab', 'membedakan isim, fi\'il, dan huruf serta tanda i\'rab dasar pada kitab Al-Jurumiyah'],
        ['Kitab Kuning (Nahwu & Shorof)', 2, 'TP.2', 'Tashrif Istilahi', 'menguraikan wazan tsulatsi mujarrad dalam latihan tashrif istilahi'],
      ];

      const insertTp = db.prepare(
        'INSERT INTO tujuan_pembelajarans (mapel_id, fase, urutan_atp, kode_tp, elemen_cp, deskripsi_tp) VALUES (?, ?, ?, ?, ?, ?)'
      );
      const tpsByMapel: Record<number, { id: number; desc: string }[]> = {};
      for (const [mName, urutan, kode, elemen, desc] of sampleTps) {
        const mId = mapelIds[mName];
        if (!mId) continue;
        const info = insertTp.run(mId, faseDefault, urutan, kode, elemen, desc);
        if (!tpsByMapel[mId]) tpsByMapel[mId] = [];
        tpsByMapel[mId].push({ id: Number(info.lastInsertRowid), desc });
      }

      const insertDetail = db.prepare(
        'INSERT INTO nilai_detail_tps (santri_id, tp_id, skor_tp) VALUES (?, ?, ?)'
      );
      const insertNilai = db.prepare(
        'INSERT INTO nilais (santri_id, mapel_id, nilai_akhir, deskripsi_tercapai, deskripsi_bimbingan) VALUES (?, ?, ?, ?, ?)'
      );

      santriIds.forEach((s, sIdx) => {
        Object.entries(tpsByMapel).forEach(([mIdStr, tps], mIdx) => {
          const mId = Number(mIdStr);
          const s1 = Math.min(98, 84 + ((sIdx * 3 + mIdx * 2) % 13));
          const s2 = Math.min(95, 76 + ((sIdx * 4 + mIdx * 3) % 16));
          const scores = [
            { tp: tps[0], score: s1 },
            { tp: tps[1], score: s2 },
          ];
          for (const sc of scores) {
            insertDetail.run(s.id, sc.tp.id, sc.score);
          }
          const avg = Math.round((s1 + s2) / 2);
          const sortedDesc = [...scores].sort((a, b) => b.score - a.score);
          const best = sortedDesc[0];
          const lowest = sortedDesc[sortedDesc.length - 1];
          const descBaik = `Ananda ${s.nama} menunjukkan capaian terbaik pada ${best.tp.desc}.`;
          const descBimbingan =
            lowest.score < 80
              ? `Ananda ${s.nama} perlu pendampingan lebih lanjut dalam ${lowest.tp.desc}.`
              : `Ananda ${s.nama} juga telah menguasai kompetensi dalam ${lowest.tp.desc}.`;
          insertNilai.run(s.id, mId, avg, descBaik, descBimbingan);
        });
      });

      const insertPonpes = db.prepare(`
        INSERT INTO nilai_ponpes
        (santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah, sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const tahfidzSample = [
        ['Juz 30 & Juz 29 (Surat Al-Mulk)', 'Mumtaz', 'Sangat Baik', 'Sangat Baik', 0, 1, 0, 'SAB'],
        ['Juz 30 Mutqin + Juz 1 (Halaman 1-8)', 'Mumtaz', 'Sangat Baik', 'Sangat Baik', 1, 0, 0, 'SAB'],
        ['Juz 30 (An-Naba s.d. An-Nas)', 'Jayyid Jiddan', 'Baik', 'Sangat Baik', 0, 2, 0, 'BSH'],
        ['Juz 30 Mutqin', 'Jayyid Jiddan', 'Sangat Baik', 'Baik', 1, 1, 0, 'BSH'],
        ['Juz 30 (Surat Al-Balad s.d. An-Nas)', 'Jayyid', 'Baik', 'Baik', 2, 0, 0, 'BSH'],
      ];
      santriIds.forEach((s, idx) => {
        const t = tahfidzSample[idx % tahfidzSample.length];
        insertPonpes.run(
          s.id,
          t[0],
          t[1],
          t[2],
          t[3],
          t[4],
          t[5],
          t[6],
          'Pertahankan ketekunan murojaah hafalan, kedisiplinan shalat berjamaah, dan adab terhadap guru serta sesama santri.',
          'Kearifan Lokal & Hidup Berkelanjutan',
          'Pesantren Hijau Berbasis Ekoteologi',
          "Ta'addub & Qudwah",
          t[7],
          'Ananda aktif berkontribusi dalam pengelolaan bank sampah asrama dan menunjukkan sikap tanggung jawab selama projek berlangsung.'
        );
      });
    }
  });

  try {
    runInstall();
    recordAuditLog({
      req,
      user: { id: null, name: trimText(body.admin_name, 150), role: 'admin' },
      action: 'system_install',
      category: 'sistem',
      severity: 'kritis',
      targetEntity: `${jenjang} · ${trimText(body.nama_madrasah, 120).toUpperCase()}`,
      detail: `Inisialisasi sistem e-Rapor berhasil (NPSN ${npsn}, TA ${trimText(body.tahun_ajaran, 20)} ${semester}${includeSample ? ', dengan data sampel' : ''}).`,
      metadata: {
        jenjang,
        npsn,
        semester,
        adminEmail,
        includeSample,
      },
    });
    res.json({ ok: true, message: 'Instalasi Berhasil! Silakan login menggunakan akun Administrator Anda.' });
  } catch (err) {
    console.error('Installation failed:', err);
    res.status(500).json({ error: 'Instalasi gagal. Periksa kembali isian formulir Anda.' });
  }
});

// B. PROSES LOGIN & LOGOUT
app.post('/api/login', (req: Request, res: Response) => {
  const email = trimText(req.body?.email, 190).toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!isValidEmail(email) || password.length > 4096) {
    res.status(401).json({ error: 'Email atau password salah!' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const identityHash = crypto.createHash('sha256').update(`${email}|${ip}`).digest('hex');
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - 900;

  const attemptCount = (
    db
      .prepare('SELECT COUNT(*) as c FROM login_attempts WHERE identity_hash = ? AND attempted_at >= ? AND success = 0')
      .get(identityHash, cutoff) as { c: number }
  ).c;

  if (attemptCount >= 5) {
    recordAuditLog({
      req,
      user: { id: null, name: email, role: 'system' },
      action: 'login_blocked',
      category: 'keamanan',
      severity: 'kritis',
      targetEntity: email,
      detail: `Akses login diblokir sementara setelah ${attemptCount} percobaan gagal beruntun.`,
      metadata: { email, attemptCount },
    });
    res.status(429).json({ error: 'Terlalu banyak percobaan login. Silakan coba kembali 15 menit lagi.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1').get(email) as
    | (AuthedUser & { password: string })
    | undefined;

  const validRoles = ['admin', 'wali_kelas', 'guru_mapel', 'musyrif'];
  const ok = Boolean(user && validRoles.includes(user.role) && verifyPassword(password, user.password));

  db.prepare('INSERT INTO login_attempts (identity_hash, attempted_at, success) VALUES (?, ?, ?)').run(
    identityHash,
    now,
    ok ? 1 : 0
  );
  db.prepare('DELETE FROM login_attempts WHERE attempted_at < ?').run(now - 86400);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

  if (!ok || !user) {
    recordAuditLog({
      req,
      user: user ? { id: user.id, name: user.name, role: user.role } : { id: null, name: email, role: 'system' },
      action: 'login_failed',
      category: 'keamanan',
      severity: 'penting',
      targetEntity: email,
      detail: `Percobaan login gagal untuk akun ${email} (percobaan ke-${attemptCount + 1}).`,
      metadata: { email, attemptNumber: attemptCount + 1 },
    });
    res.status(401).json({ error: 'Email atau password salah!' });
    return;
  }

  const sessionToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + 60 * 60 * 12; // 12 hours

  db.prepare('INSERT INTO sessions (token, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    sessionToken,
    user.id,
    csrfToken,
    now,
    expiresAt
  );
  recordAuditLog({
    req,
    user,
    action: 'login',
    category: 'keamanan',
    severity: 'info',
    targetEntity: user.email,
    detail: `Login berhasil sebagai ${user.role.replace('_', ' ')} (${user.email}).`,
    metadata: { email: user.email, role: user.role },
  });

  const isHttps = req.secure || req.header('x-forwarded-proto') === 'https';
  res.cookie('erapor_session', sessionToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  });

  const safeUser = {
    id: user.id,
    name: user.name,
    nip: user.nip,
    email: user.email,
    role: user.role,
    kelas_id: user.kelas_id,
  };
  res.json({ ok: true, user: safeUser, sessionToken, csrfToken });
});

app.post('/api/logout', requireAuth, verifyCsrf, (req: AuthedRequest, res: Response) => {
  if (req.sessionToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  }
  recordAuditLog({
    req,
    user: req.user,
    action: 'logout',
    category: 'keamanan',
    severity: 'info',
    targetEntity: req.user?.email || '',
    detail: `Pengguna ${req.user?.name} keluar dari sesi aplikasi.`,
  });
  res.clearCookie('erapor_session', { path: '/' });
  res.json({ ok: true });
});

// Helper analitik performa akademik (digunakan oleh Dashboard Recharts & Asisten Suara Live)
function getDashboardAnalytics(user: AuthedUser) {
  let classRows: any[] = [];
  let subjectRows: any[] = [];
  let scoreRows: { nilai_akhir: number }[] = [];

  if (user.role === 'wali_kelas') {
    if (user.kelas_id) {
      classRows = db
        .prepare(`
          SELECT
            k.id as kelasId,
            k.nama_kelas as namaKelas,
            k.fase as fase,
            COUNT(DISTINCT s.id) as jumlahSantri,
            COUNT(n.id) as jumlahNilai,
            ROUND(AVG(n.nilai_akhir), 1) as rataRata,
            MAX(n.nilai_akhir) as nilaiTertinggi,
            MIN(n.nilai_akhir) as nilaiTerendah
          FROM kelas k
          LEFT JOIN santris s ON s.kelas_id = k.id
          LEFT JOIN nilais n ON n.santri_id = s.id
          WHERE k.id = ?
          GROUP BY k.id
          ORDER BY k.nama_kelas
        `)
        .all(user.kelas_id);

      subjectRows = db
        .prepare(`
          SELECT
            m.id as mapelId,
            m.nama_mapel as namaMapel,
            m.kelompok as kelompok,
            ROUND(AVG(n.nilai_akhir), 1) as rataRata,
            COUNT(n.id) as jumlahDinilai
          FROM mapels m
          JOIN nilais n ON n.mapel_id = m.id
          JOIN santris s ON s.id = n.santri_id
          WHERE s.kelas_id = ?
          GROUP BY m.id
          ORDER BY m.urutan
        `)
        .all(user.kelas_id);

      scoreRows = db
        .prepare(`
          SELECT n.nilai_akhir
          FROM nilais n
          JOIN santris s ON s.id = n.santri_id
          WHERE s.kelas_id = ?
        `)
        .all(user.kelas_id) as { nilai_akhir: number }[];
    }
  } else if (user.role === 'guru_mapel') {
    classRows = db
      .prepare(`
        SELECT
          k.id as kelasId,
          k.nama_kelas as namaKelas,
          k.fase as fase,
          COUNT(DISTINCT s.id) as jumlahSantri,
          COUNT(n.id) as jumlahNilai,
          ROUND(AVG(n.nilai_akhir), 1) as rataRata,
          MAX(n.nilai_akhir) as nilaiTertinggi,
          MIN(n.nilai_akhir) as nilaiTerendah
        FROM kelas k
        JOIN (SELECT DISTINCT kelas_id FROM guru_mapels WHERE user_id = ?) assigned ON assigned.kelas_id = k.id
        LEFT JOIN santris s ON s.kelas_id = k.id
        LEFT JOIN nilais n ON n.santri_id = s.id
          AND EXISTS (SELECT 1 FROM guru_mapels gm WHERE gm.user_id = ? AND gm.kelas_id = k.id AND gm.mapel_id = n.mapel_id)
        GROUP BY k.id
        ORDER BY k.nama_kelas
      `)
      .all(user.id, user.id);

    subjectRows = db
      .prepare(`
        SELECT
          m.id as mapelId,
          m.nama_mapel as namaMapel,
          m.kelompok as kelompok,
          ROUND(AVG(n.nilai_akhir), 1) as rataRata,
          COUNT(n.id) as jumlahDinilai
        FROM mapels m
        JOIN nilais n ON n.mapel_id = m.id
        JOIN santris s ON s.id = n.santri_id
        JOIN guru_mapels gm ON gm.user_id = ? AND gm.kelas_id = s.kelas_id AND gm.mapel_id = m.id
        GROUP BY m.id
        ORDER BY m.urutan
      `)
      .all(user.id);

    scoreRows = db
      .prepare(`
        SELECT n.nilai_akhir
        FROM nilais n
        JOIN santris s ON s.id = n.santri_id
        JOIN guru_mapels gm ON gm.user_id = ? AND gm.kelas_id = s.kelas_id AND gm.mapel_id = n.mapel_id
      `)
      .all(user.id) as { nilai_akhir: number }[];
  } else if (user.role === 'admin') {
    classRows = db
      .prepare(`
        SELECT
          k.id as kelasId,
          k.nama_kelas as namaKelas,
          k.fase as fase,
          COUNT(DISTINCT s.id) as jumlahSantri,
          COUNT(n.id) as jumlahNilai,
          ROUND(AVG(n.nilai_akhir), 1) as rataRata,
          MAX(n.nilai_akhir) as nilaiTertinggi,
          MIN(n.nilai_akhir) as nilaiTerendah
        FROM kelas k
        LEFT JOIN santris s ON s.kelas_id = k.id
        LEFT JOIN nilais n ON n.santri_id = s.id
        GROUP BY k.id
        ORDER BY k.nama_kelas
      `)
      .all();

    subjectRows = db
      .prepare(`
        SELECT
          m.id as mapelId,
          m.nama_mapel as namaMapel,
          m.kelompok as kelompok,
          ROUND(AVG(n.nilai_akhir), 1) as rataRata,
          COUNT(n.id) as jumlahDinilai
        FROM mapels m
        JOIN nilais n ON n.mapel_id = m.id
        GROUP BY m.id
        ORDER BY m.urutan
      `)
      .all();

    scoreRows = db.prepare('SELECT nilai_akhir FROM nilais').all() as { nilai_akhir: number }[];
  }

  const classAverages = classRows.map((r) => ({
    kelasId: r.kelasId,
    namaKelas: r.namaKelas,
    fase: r.fase,
    rataRata: r.rataRata !== null ? Number(r.rataRata) : 0,
    jumlahSantri: Number(r.jumlahSantri || 0),
    jumlahNilai: Number(r.jumlahNilai || 0),
    nilaiTertinggi: r.nilaiTertinggi !== null ? Number(r.nilaiTertinggi) : 0,
    nilaiTerendah: r.nilaiTerendah !== null ? Number(r.nilaiTerendah) : 0,
  }));

  const subjectAverages = subjectRows.map((r) => ({
    mapelId: r.mapelId,
    namaMapel: r.namaMapel,
    kelompok: r.kelompok,
    rataRata: r.rataRata !== null ? Number(r.rataRata) : 0,
    jumlahDinilai: Number(r.jumlahDinilai || 0),
  }));

  const predikatDistribution = { A: 0, B: 0, C: 0, D: 0 };
  for (const row of scoreRows) {
    const sc = Number(row.nilai_akhir);
    if (sc >= 86) predikatDistribution.A++;
    else if (sc >= 76) predikatDistribution.B++;
    else if (sc >= 66) predikatDistribution.C++;
    else predikatDistribution.D++;
  }

  return { classAverages, subjectAverages, predikatDistribution };
}

function getVisibleBroadcasts(user: AuthedUser, limit = 100) {
  const rows = db
    .prepare(`
      SELECT
        bm.id,
        bm.sender_id,
        COALESCE(u.name, 'Pengguna Madrasah') as sender_name,
        COALESCE(u.role, 'admin') as sender_role,
        bm.target_role,
        bm.priority,
        bm.judul,
        bm.isi,
        bm.created_at,
        CASE WHEN br.user_id IS NOT NULL OR bm.sender_id = ? THEN 1 ELSE 0 END as is_read,
        (SELECT COUNT(*) FROM broadcast_reads r2 WHERE r2.message_id = bm.id) as read_count
      FROM broadcast_messages bm
      LEFT JOIN users u ON u.id = bm.sender_id
      LEFT JOIN broadcast_reads br ON br.message_id = bm.id AND br.user_id = ?
      WHERE bm.target_role = 'all' OR bm.target_role = ? OR bm.sender_id = ?
      ORDER BY bm.id DESC
      LIMIT ?
    `)
    .all(user.id, user.id, user.role, user.id, limit) as any[];

  return rows.map((r) => ({
    ...r,
    is_read: Boolean(r.is_read),
    read_count: Number(r.read_count || 0),
  }));
}

function getRankingWeights(): { bobotAkademik: number; bobotKepesantrenan: number } {
  const row = db
    .prepare('SELECT bobot_akademik, bobot_kepesantrenan FROM ranking_settings WHERE id = 1')
    .get() as { bobot_akademik: number; bobot_kepesantrenan: number } | undefined;
  if (!row) {
    return { bobotAkademik: 60, bobotKepesantrenan: 40 };
  }
  const akademik = Math.min(90, Math.max(10, Math.round(Number(row.bobot_akademik) || 60)));
  return {
    bobotAkademik: akademik,
    bobotKepesantrenan: 100 - akademik,
  };
}

interface PromotionCriteriaConfig {
  minRataRata: number;
  minKehadiranPersen: number;
  hariEfektif: number;
  maksAlpha: number;
}

function getPromotionCriteria(): PromotionCriteriaConfig {
  const row = db
    .prepare('SELECT min_rata_rata, min_kehadiran_persen, hari_efektif, maks_alpha FROM promotion_criteria WHERE id = 1')
    .get() as
    | {
        min_rata_rata: number;
        min_kehadiran_persen: number;
        hari_efektif: number;
        maks_alpha: number;
      }
    | undefined;
  if (!row) {
    return {
      minRataRata: 75,
      minKehadiranPersen: 85,
      hariEfektif: 100,
      maksAlpha: 5,
    };
  }
  return {
    minRataRata: Math.min(95, Math.max(40, round1(Number(row.min_rata_rata) || 75))),
    minKehadiranPersen: Math.min(100, Math.max(50, round1(Number(row.min_kehadiran_persen) || 85))),
    hariEfektif: Math.min(240, Math.max(20, Math.round(Number(row.hari_efektif) || 100))),
    maksAlpha: Math.min(30, Math.max(0, Math.round(Number(row.maks_alpha ?? 5)))),
  };
}

function evaluatePromotionStatus(params: {
  jumlahMapelDinilai: number;
  skorAkademik: number;
  persenKehadiran: number;
  alpha: number;
  criteria: PromotionCriteriaConfig;
}): {
  statusKenaikan: 'Naik Kelas' | 'Pertimbangan Dewan Guru' | 'Tidak Naik Kelas' | 'Belum Dinilai';
  memenuhiNilai: boolean;
  memenuhiKehadiran: boolean;
  memenuhiAlpha: boolean;
  alasanKenaikan: string[];
} {
  const { jumlahMapelDinilai, skorAkademik, persenKehadiran, alpha, criteria } = params;
  if (jumlahMapelDinilai === 0) {
    return {
      statusKenaikan: 'Belum Dinilai',
      memenuhiNilai: false,
      memenuhiKehadiran: persenKehadiran >= criteria.minKehadiranPersen,
      memenuhiAlpha: alpha <= criteria.maksAlpha,
      alasanKenaikan: ['Belum ada nilai mata pelajaran tersimpan'],
    };
  }

  const memenuhiNilai = skorAkademik >= criteria.minRataRata;
  const memenuhiKehadiran = persenKehadiran >= criteria.minKehadiranPersen;
  const memenuhiAlpha = alpha <= criteria.maksAlpha;

  const failedReasons: string[] = [];
  if (!memenuhiNilai) {
    failedReasons.push(
      `Rata-rata akademik ${skorAkademik.toFixed(1)} di bawah batas minimal ${criteria.minRataRata}`
    );
  }
  if (!memenuhiKehadiran) {
    failedReasons.push(
      `Kehadiran ${persenKehadiran.toFixed(1)}% di bawah batas minimal ${criteria.minKehadiranPersen}%`
    );
  }
  if (!memenuhiAlpha) {
    failedReasons.push(`Alpha ${alpha} hari melebihi batas maksimal ${criteria.maksAlpha} hari`);
  }

  if (failedReasons.length === 0) {
    return {
      statusKenaikan: 'Naik Kelas',
      memenuhiNilai,
      memenuhiKehadiran,
      memenuhiAlpha,
      alasanKenaikan: ['Memenuhi seluruh ambang batas nilai dan kehadiran'],
    };
  }

  const nearThreshold =
    failedReasons.length === 1 &&
    skorAkademik >= criteria.minRataRata - 5 &&
    persenKehadiran >= criteria.minKehadiranPersen - 5 &&
    alpha <= criteria.maksAlpha + 2;

  return {
    statusKenaikan: nearThreshold ? 'Pertimbangan Dewan Guru' : 'Tidak Naik Kelas',
    memenuhiNilai,
    memenuhiKehadiran,
    memenuhiAlpha,
    alasanKenaikan: failedReasons,
  };
}

function scoreTahfidzPredikat(predikat: string | null | undefined): number {
  const v = String(predikat || '').trim().toLowerCase();
  if (v === 'mumtaz') return 96;
  if (v === 'jayyid jiddan') return 88;
  if (v === 'jayyid') return 80;
  if (v === 'maqbul') return 70;
  return v ? 78 : 0;
}

function scoreAdabPredikat(predikat: string | null | undefined): number {
  const v = String(predikat || '').trim().toLowerCase();
  if (v === 'sangat baik' || v === 'mumtaz') return 95;
  if (v === 'baik' || v === 'jayyid jiddan' || v === 'jayyid') return 84;
  if (v === 'cukup' || v === 'maqbul') return 72;
  if (v === 'kurang' || v === 'perlu pembinaan') return 60;
  return v ? 80 : 0;
}

function scoreP5raPredikat(predikat: string | null | undefined): number {
  const v = String(predikat || '').trim().toUpperCase();
  if (v === 'SAB') return 96;
  if (v === 'BSH') return 86;
  if (v === 'SB') return 76;
  if (v === 'MB') return 66;
  return 0;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function computeSantriRankings(user: AuthedUser, kelasFilterId?: number | null) {
  const weights = getRankingWeights();
  const promotionCriteria = getPromotionCriteria();
  let kelasList: any[] = [];

  if (user.role === 'wali_kelas') {
    if (user.kelas_id) {
      kelasList = db.prepare('SELECT * FROM kelas WHERE id = ?').all(user.kelas_id);
    }
  } else if (user.role === 'guru_mapel') {
    kelasList = db
      .prepare(`
        SELECT DISTINCT k.*
        FROM kelas k
        JOIN guru_mapels gm ON gm.kelas_id = k.id
        WHERE gm.user_id = ?
        ORDER BY k.nama_kelas
      `)
      .all(user.id);
  } else {
    kelasList = db.prepare('SELECT * FROM kelas ORDER BY nama_kelas').all();
  }

  const allowedKelasIds = kelasList.map((k) => Number(k.id));
  const selectedKelasId =
    kelasFilterId && allowedKelasIds.includes(kelasFilterId)
      ? kelasFilterId
      : user.role === 'wali_kelas' && allowedKelasIds.length > 0
      ? allowedKelasIds[0]
      : 0;

  if (allowedKelasIds.length === 0) {
    return {
      weights,
      promotionCriteria,
      kelasList,
      selectedKelasId: 0,
      rankings: [],
      summary: {
        totalSantri: 0,
        dinilaiLengkap: 0,
        santriTeladan: 0,
        santriBerprestasi: 0,
        rataRataGabungan: 0,
        rataRataAkademik: 0,
        rataRataKepesantrenan: 0,
        naikKelasCount: 0,
        pertimbanganCount: 0,
        tidakNaikCount: 0,
      },
    };
  }

  const placeholders = allowedKelasIds.map(() => '?').join(',');
  const allSantris = db
    .prepare(`
      SELECT s.*, k.nama_kelas, k.fase, k.wali_kelas
      FROM santris s
      JOIN kelas k ON s.kelas_id = k.id
      WHERE s.kelas_id IN (${placeholders})
      ORDER BY k.nama_kelas, s.nama_lengkap
    `)
    .all(...allowedKelasIds) as any[];

  const santriIds = allSantris.map((s) => Number(s.id));
  const nilaiBySantri = new Map<
    number,
    {
      sum: number;
      count: number;
      max: number;
      min: number;
      byGroup: Record<string, { sum: number; count: number }>;
      highestMapel: string;
      highestScore: number;
    }
  >();
  const ponpesBySantri = new Map<number, any>();
  const p5raDimensiBySantri = new Map<number, { sum: number; count: number }>();
  const presensiBySantri = new Map<
    number,
    { totalSesi: number; hadirCount: number; alphaCount: number }
  >();

  if (santriIds.length > 0) {
    const sPlaceholders = santriIds.map(() => '?').join(',');
    const nilaiRows = db
      .prepare(`
        SELECT n.santri_id, n.nilai_akhir, m.nama_mapel, m.kelompok
        FROM nilais n
        JOIN mapels m ON m.id = n.mapel_id
        WHERE n.santri_id IN (${sPlaceholders})
      `)
      .all(...santriIds) as {
      santri_id: number;
      nilai_akhir: number;
      nama_mapel: string;
      kelompok: string;
    }[];

    for (const r of nilaiRows) {
      const sid = Number(r.santri_id);
      const val = Number(r.nilai_akhir);
      let agg = nilaiBySantri.get(sid);
      if (!agg) {
        agg = {
          sum: 0,
          count: 0,
          max: val,
          min: val,
          byGroup: {},
          highestMapel: r.nama_mapel,
          highestScore: val,
        };
        nilaiBySantri.set(sid, agg);
      }
      agg.sum += val;
      agg.count += 1;
      if (val > agg.max) agg.max = val;
      if (val < agg.min) agg.min = val;
      if (val >= agg.highestScore) {
        agg.highestScore = val;
        agg.highestMapel = r.nama_mapel;
      }
      const grp = r.kelompok || 'A_UMUM';
      if (!agg.byGroup[grp]) agg.byGroup[grp] = { sum: 0, count: 0 };
      agg.byGroup[grp].sum += val;
      agg.byGroup[grp].count += 1;
    }

    const ponpesRows = db
      .prepare(`SELECT * FROM nilai_ponpes WHERE santri_id IN (${sPlaceholders})`)
      .all(...santriIds) as any[];
    for (const p of ponpesRows) {
      ponpesBySantri.set(Number(p.santri_id), p);
    }

    const dimRows = db
      .prepare(`SELECT santri_id, capaian FROM nilai_p5ra_dimensi WHERE santri_id IN (${sPlaceholders})`)
      .all(...santriIds) as { santri_id: number; capaian: string }[];
    for (const d of dimRows) {
      const sid = Number(d.santri_id);
      const sc = scoreP5raPredikat(d.capaian);
      if (sc <= 0) continue;
      const prev = p5raDimensiBySantri.get(sid) || { sum: 0, count: 0 };
      prev.sum += sc;
      prev.count += 1;
      p5raDimensiBySantri.set(sid, prev);
    }

    const presensiRows = db
      .prepare(`
        SELECT
          santri_id,
          COUNT(*) as total_sesi,
          SUM(CASE WHEN status = 'H' THEN 1 ELSE 0 END) as hadir_count,
          SUM(CASE WHEN status = 'A' THEN 1 ELSE 0 END) as alpha_count
        FROM presensi_records
        WHERE santri_id IN (${sPlaceholders})
        GROUP BY santri_id
      `)
      .all(...santriIds) as {
      santri_id: number;
      total_sesi: number;
      hadir_count: number;
      alpha_count: number;
    }[];
    for (const pr of presensiRows) {
      presensiBySantri.set(Number(pr.santri_id), {
        totalSesi: Number(pr.total_sesi || 0),
        hadirCount: Number(pr.hadir_count || 0),
        alphaCount: Number(pr.alpha_count || 0),
      });
    }
  }

  const computedAll = allSantris.map((s) => {
    const sid = Number(s.id);
    const nAgg = nilaiBySantri.get(sid);
    const np = ponpesBySantri.get(sid);
    const dimAgg = p5raDimensiBySantri.get(sid);
    const prAgg = presensiBySantri.get(sid);

    const jumlahMapelDinilai = nAgg?.count ?? 0;
    const totalNilaiAkademik = nAgg ? round1(nAgg.sum) : 0;
    const skorAkademik = nAgg && nAgg.count > 0 ? round1(nAgg.sum / nAgg.count) : 0;

    const avgGroup = (grp: string): number | null => {
      const g = nAgg?.byGroup[grp];
      if (!g || g.count === 0) return null;
      return round1(g.sum / g.count);
    };

    const hasKepesantrenan = Boolean(np);
    const skorTahfidz = hasKepesantrenan ? scoreTahfidzPredikat(np.predikat_tahfidz) : 0;
    const skorAkhlak = hasKepesantrenan ? scoreAdabPredikat(np.akhlak_asrama) : 0;
    const skorUbudiyah = hasKepesantrenan ? scoreAdabPredikat(np.ibadah_ubudiyah) : 0;
    const skorP5ra =
      dimAgg && dimAgg.count > 0
        ? round1(dimAgg.sum / dimAgg.count)
        : hasKepesantrenan
        ? scoreP5raPredikat(np.p5ra_predikat)
        : 0;

    const sakit = Number(np?.sakit || 0);
    const izin = Number(np?.izin || 0);
    const alpha = Math.max(Number(np?.alpha || 0), prAgg?.alphaCount || 0);
    const penaltiAbsensi = hasKepesantrenan ? Math.min(15, round1(alpha * 3 + izin * 0.5)) : 0;

    let persenKehadiran = 100;
    let sumberKehadiran = `Rekap Rapor (${promotionCriteria.hariEfektif} hari efektif)`;
    if (prAgg && prAgg.totalSesi >= 5) {
      persenKehadiran = round1((prAgg.hadirCount / prAgg.totalSesi) * 100);
      sumberKehadiran = `Presensi Harian (${prAgg.hadirCount}/${prAgg.totalSesi} sesi)`;
    } else {
      const totalAbsen = sakit + izin + alpha;
      const hariHadir = Math.max(0, promotionCriteria.hariEfektif - totalAbsen);
      persenKehadiran = round1((hariHadir / promotionCriteria.hariEfektif) * 100);
    }

    const promotion = evaluatePromotionStatus({
      jumlahMapelDinilai,
      skorAkademik,
      persenKehadiran,
      alpha,
      criteria: promotionCriteria,
    });

    const skorKepesantrenanMentah = hasKepesantrenan
      ? skorTahfidz * 0.3 + skorAkhlak * 0.25 + skorUbudiyah * 0.25 + skorP5ra * 0.2
      : 0;
    const skorKepesantrenan = hasKepesantrenan
      ? round1(Math.max(0, Math.min(100, skorKepesantrenanMentah - penaltiAbsensi)))
      : 0;

    const hasAkademik = jumlahMapelDinilai > 0;
    const skorGabungan =
      hasAkademik || hasKepesantrenan
        ? round1(
            (skorAkademik * weights.bobotAkademik +
              skorKepesantrenan * weights.bobotKepesantrenan) /
              100
          )
        : 0;

    const statusKelengkapan: 'lengkap' | 'parsial' | 'belum_dinilai' =
      hasAkademik && hasKepesantrenan
        ? 'lengkap'
        : hasAkademik || hasKepesantrenan
        ? 'parsial'
        : 'belum_dinilai';

    let kategoriPrestasi:
      | 'Santri Teladan'
      | 'Berprestasi'
      | 'Baik'
      | 'Perlu Pembinaan'
      | 'Belum Dinilai' = 'Belum Dinilai';
    if (statusKelengkapan !== 'belum_dinilai') {
      if (skorGabungan >= 90 && alpha === 0) kategoriPrestasi = 'Santri Teladan';
      else if (skorGabungan >= 85) kategoriPrestasi = 'Berprestasi';
      else if (skorGabungan >= 75) kategoriPrestasi = 'Baik';
      else kategoriPrestasi = 'Perlu Pembinaan';
    }

    return {
      santriId: sid,
      kelasId: Number(s.kelas_id),
      nis: s.nis || '',
      nisn: s.nisn || '',
      namaLengkap: s.nama_lengkap,
      namaKelas: s.nama_kelas,
      fase: s.fase,
      waliKelas: s.wali_kelas || '',
      kamarAsrama: s.kamar_asrama || '',
      peringkatUmum: 0,
      peringkatKelas: 0,
      skorAkademik,
      totalNilaiAkademik,
      jumlahMapelDinilai,
      nilaiTertinggiMapel: nAgg ? nAgg.highestMapel : '',
      nilaiTertinggiSkor: nAgg ? round1(nAgg.highestScore) : 0,
      rataPaiArab: avgGroup('B_PAI_ARAB'),
      rataUmum: avgGroup('A_UMUM'),
      rataDiniyah: avgGroup('D_DINIYAH'),
      skorKepesantrenan,
      skorTahfidz,
      skorAkhlak,
      skorUbudiyah,
      skorP5ra,
      penaltiAbsensi,
      capaianTahfidz: np?.capaian_tahfidz || '',
      predikatTahfidz: np?.predikat_tahfidz || '',
      akhlakAsrama: np?.akhlak_asrama || '',
      ibadahUbudiyah: np?.ibadah_ubudiyah || '',
      p5raPredikat: np?.p5ra_predikat || '',
      jumlahDimensiP5ra: dimAgg?.count ?? 0,
      sakit,
      izin,
      alpha,
      persenKehadiran,
      sumberKehadiran,
      presensiTotalSesi: prAgg?.totalSesi ?? 0,
      presensiHadirCount: prAgg?.hadirCount ?? 0,
      statusKenaikan: promotion.statusKenaikan,
      memenuhiNilai: promotion.memenuhiNilai,
      memenuhiKehadiran: promotion.memenuhiKehadiran,
      memenuhiAlpha: promotion.memenuhiAlpha,
      alasanKenaikan: promotion.alasanKenaikan,
      skorGabungan,
      statusKelengkapan,
      kategoriPrestasi,
    };
  });

  const comparator = (a: (typeof computedAll)[number], b: (typeof computedAll)[number]) => {
    const aHas = a.statusKelengkapan !== 'belum_dinilai' ? 1 : 0;
    const bHas = b.statusKelengkapan !== 'belum_dinilai' ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    if (b.skorGabungan !== a.skorGabungan) return b.skorGabungan - a.skorGabungan;
    if (b.skorAkademik !== a.skorAkademik) return b.skorAkademik - a.skorAkademik;
    if (b.skorKepesantrenan !== a.skorKepesantrenan) return b.skorKepesantrenan - a.skorKepesantrenan;
    if (b.totalNilaiAkademik !== a.totalNilaiAkademik) return b.totalNilaiAkademik - a.totalNilaiAkademik;
    if (a.alpha !== b.alpha) return a.alpha - b.alpha;
    return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
  };

  computedAll.sort(comparator);

  // Assign overall rank & per-class rank
  const classRankCounters = new Map<number, number>();
  computedAll.forEach((item, idx) => {
    item.peringkatUmum = idx + 1;
    const prevClassRank = classRankCounters.get(item.kelasId) ?? 0;
    const nextClassRank = prevClassRank + 1;
    classRankCounters.set(item.kelasId, nextClassRank);
    item.peringkatKelas = nextClassRank;
  });

  const filteredRankings =
    selectedKelasId > 0
      ? computedAll.filter((r) => r.kelasId === selectedKelasId)
      : computedAll;

  const rated = filteredRankings.filter((r) => r.statusKelengkapan !== 'belum_dinilai');
  const ratedAkademik = filteredRankings.filter((r) => r.jumlahMapelDinilai > 0);
  const ratedPonpes = filteredRankings.filter((r) => r.skorKepesantrenan > 0);

  const summary = {
    totalSantri: filteredRankings.length,
    dinilaiLengkap: filteredRankings.filter((r) => r.statusKelengkapan === 'lengkap').length,
    santriTeladan: filteredRankings.filter((r) => r.kategoriPrestasi === 'Santri Teladan').length,
    santriBerprestasi: filteredRankings.filter(
      (r) => r.kategoriPrestasi === 'Santri Teladan' || r.kategoriPrestasi === 'Berprestasi'
    ).length,
    rataRataGabungan:
      rated.length > 0
        ? round1(rated.reduce((acc, r) => acc + r.skorGabungan, 0) / rated.length)
        : 0,
    rataRataAkademik:
      ratedAkademik.length > 0
        ? round1(ratedAkademik.reduce((acc, r) => acc + r.skorAkademik, 0) / ratedAkademik.length)
        : 0,
    rataRataKepesantrenan:
      ratedPonpes.length > 0
        ? round1(
            ratedPonpes.reduce((acc, r) => acc + r.skorKepesantrenan, 0) / ratedPonpes.length
          )
        : 0,
    naikKelasCount: filteredRankings.filter((r) => r.statusKenaikan === 'Naik Kelas').length,
    pertimbanganCount: filteredRankings.filter(
      (r) => r.statusKenaikan === 'Pertimbangan Dewan Guru'
    ).length,
    tidakNaikCount: filteredRankings.filter((r) => r.statusKenaikan === 'Tidak Naik Kelas').length,
  };

  return {
    weights,
    promotionCriteria,
    kelasList,
    selectedKelasId,
    rankings: filteredRankings,
    summary,
  };
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 999;
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
}

function parseFlexibleIndonesianDate(raw: string | null | undefined): string | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const months: Record<string, string> = {
    januari: '01',
    februari: '02',
    maret: '03',
    april: '04',
    mei: '05',
    juni: '06',
    juli: '07',
    agustus: '08',
    september: '09',
    oktober: '10',
    november: '11',
    desember: '12',
  };
  const m = text.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (!m) return null;
  const monthNum = months[m[2]];
  if (!monthNum) return null;
  return `${m[3]}-${monthNum}-${String(Number(m[1])).padStart(2, '0')}`;
}

function getPendingGradingSummary(user: AuthedUser): {
  pendingAcademic: number;
  totalAcademicSlots: number;
  pendingPonpes: number;
  totalPonpesSlots: number;
} {
  let pendingAcademic = 0;
  let totalAcademicSlots = 0;
  let pendingPonpes = 0;
  let totalPonpesSlots = 0;

  if (user.role === 'guru_mapel') {
    const assigns = db
      .prepare('SELECT kelas_id, mapel_id FROM guru_mapels WHERE user_id = ?')
      .all(user.id) as { kelas_id: number; mapel_id: number }[];
    for (const a of assigns) {
      const totalS = (
        db.prepare('SELECT COUNT(*) as c FROM santris WHERE kelas_id = ?').get(a.kelas_id) as {
          c: number;
        }
      ).c;
      const doneS = (
        db
          .prepare(`
            SELECT COUNT(*) as c
            FROM nilais n
            JOIN santris s ON s.id = n.santri_id
            WHERE s.kelas_id = ? AND n.mapel_id = ?
          `)
          .get(a.kelas_id, a.mapel_id) as { c: number }
      ).c;
      totalAcademicSlots += totalS;
      pendingAcademic += Math.max(0, totalS - doneS);
    }
  } else if (user.role === 'wali_kelas' && user.kelas_id) {
    const totalS = (
      db.prepare('SELECT COUNT(*) as c FROM santris WHERE kelas_id = ?').get(user.kelas_id) as {
        c: number;
      }
    ).c;
    const donePonpes = (
      db
        .prepare(`
          SELECT COUNT(*) as c
          FROM nilai_ponpes np
          JOIN santris s ON s.id = np.santri_id
          WHERE s.kelas_id = ?
        `)
        .get(user.kelas_id) as { c: number }
    ).c;
    totalPonpesSlots = totalS;
    pendingPonpes = Math.max(0, totalS - donePonpes);
  } else if (user.role === 'admin') {
    const totalS = (db.prepare('SELECT COUNT(*) as c FROM santris').get() as { c: number }).c;
    const donePonpes = (
      db.prepare('SELECT COUNT(DISTINCT santri_id) as c FROM nilai_ponpes').get() as { c: number }
    ).c;
    totalPonpesSlots = totalS;
    pendingPonpes = Math.max(0, totalS - donePonpes);

    const totalMapelCount = (db.prepare('SELECT COUNT(*) as c FROM mapels').get() as { c: number }).c;
    if (totalS > 0 && totalMapelCount > 0) {
      const doneNilai = (db.prepare('SELECT COUNT(*) as c FROM nilais').get() as { c: number }).c;
      totalAcademicSlots = totalS * totalMapelCount;
      pendingAcademic = Math.max(0, totalAcademicSlots - doneNilai);
    }
  }

  return { pendingAcademic, totalAcademicSlots, pendingPonpes, totalPonpesSlots };
}

function getLowAttendanceAlertsForCurrentMonth(user: AuthedUser, threshold = 80) {
  const bulan = todayIsoDate().slice(0, 7);
  const namaBulan = formatMonthLabelID(bulan);

  if (user.role !== 'wali_kelas' && user.role !== 'admin') {
    return null;
  }

  let scopedKelasId: number | null = null;
  if (user.role === 'wali_kelas') {
    if (!user.kelas_id) {
      return {
        bulan,
        namaBulan,
        threshold,
        totalSantriTercatat: 0,
        kritisCount: 0,
        students: [],
      };
    }
    scopedKelasId = user.kelas_id;
  }

  const whereKelas = scopedKelasId !== null ? 'AND pr.kelas_id = ?' : '';
  const params = scopedKelasId !== null ? [bulan, scopedKelasId] : [bulan];

  const rows = db
    .prepare(
      `SELECT
         s.id as santri_id,
         s.nis,
         s.nama_lengkap,
         s.kelas_id,
         k.nama_kelas,
         s.kamar_asrama,
         SUM(CASE WHEN pr.status = 'H' THEN 1 ELSE 0 END) as hadir,
         SUM(CASE WHEN pr.status = 'S' THEN 1 ELSE 0 END) as sakit,
         SUM(CASE WHEN pr.status = 'I' THEN 1 ELSE 0 END) as izin,
         SUM(CASE WHEN pr.status = 'A' THEN 1 ELSE 0 END) as alpha,
         COUNT(*) as total
       FROM presensi_records pr
       JOIN santris s ON pr.santri_id = s.id
       JOIN kelas k ON s.kelas_id = k.id
       WHERE substr(pr.tanggal, 1, 7) = ? ${whereKelas}
       GROUP BY s.id
       HAVING COUNT(*) > 0`
    )
    .all(...params) as {
    santri_id: number;
    nis: string;
    nama_lengkap: string;
    kelas_id: number;
    nama_kelas: string;
    kamar_asrama: string;
    hadir: number | null;
    sakit: number | null;
    izin: number | null;
    alpha: number | null;
    total: number | null;
  }[];

  const flagged: {
    santriId: number;
    nis: string;
    namaLengkap: string;
    kelasId: number;
    namaKelas: string;
    kamarAsrama: string;
    hadir: number;
    sakit: number;
    izin: number;
    alpha: number;
    total: number;
    persenKehadiran: number;
    severity: 'kritis' | 'penting';
  }[] = [];

  for (const r of rows) {
    const hadir = Number(r.hadir ?? 0);
    const sakit = Number(r.sakit ?? 0);
    const izin = Number(r.izin ?? 0);
    const alpha = Number(r.alpha ?? 0);
    const total = Number(r.total ?? 0);
    if (total <= 0) continue;
    const persenKehadiran = Math.round((hadir / total) * 1000) / 10;
    if (persenKehadiran < threshold) {
      const severity: 'kritis' | 'penting' =
        persenKehadiran < 60 || alpha >= 3 ? 'kritis' : 'penting';
      flagged.push({
        santriId: Number(r.santri_id),
        nis: r.nis || '',
        namaLengkap: r.nama_lengkap,
        kelasId: Number(r.kelas_id),
        namaKelas: r.nama_kelas,
        kamarAsrama: r.kamar_asrama || '',
        hadir,
        sakit,
        izin,
        alpha,
        total,
        persenKehadiran,
        severity,
      });
    }
  }

  flagged.sort((a, b) => {
    if (a.persenKehadiran !== b.persenKehadiran) return a.persenKehadiran - b.persenKehadiran;
    if (b.alpha !== a.alpha) return b.alpha - a.alpha;
    return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
  });

  const kritisCount = flagged.filter((f) => f.severity === 'kritis').length;

  return {
    bulan,
    namaBulan,
    threshold,
    totalSantriTercatat: rows.length,
    kritisCount,
    students: flagged,
  };
}

function buildDashboardNotifications(
  user: AuthedUser,
  visibleBroadcasts: any[],
  lowAttendanceAlerts?: ReturnType<typeof getLowAttendanceAlertsForCurrentMonth>
) {
  const todayIso = todayIsoDate();
  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + 14);
  const horizonIso = limitDate.toISOString().slice(0, 10);

  const pending = getPendingGradingSummary(user);

  const upcomingCalendar = db
    .prepare(`
      SELECT id, judul, kategori, tanggal_mulai, tanggal_selesai, lokasi, sasaran, deskripsi
      FROM academic_events
      WHERE tanggal_selesai >= ? AND tanggal_mulai <= ?
      ORDER BY tanggal_mulai ASC, id ASC
    `)
    .all(todayIso, horizonIso) as {
    id: number;
    judul: string;
    kategori: string;
    tanggal_mulai: string;
    tanggal_selesai: string;
    lokasi: string;
    sasaran: string;
    deskripsi: string;
  }[];

  const notifications: {
    id: string;
    type: 'kehadiran_rendah' | 'batas_nilai' | 'rapat_guru' | 'ujian' | 'pengumuman';
    urgency: 'kritis' | 'penting' | 'info';
    title: string;
    message: string;
    dateStart: string;
    dateEnd: string;
    daysRemaining: number;
    countdownLabel: string;
    lokasi?: string;
    actionLabel: string;
    actionPage: string;
    broadcastId?: number;
    metaText?: string;
  }[] = [];

  // Peringatan otomatis kehadiran santri < 80% pada bulan berjalan (Wali Kelas & Admin)
  if (lowAttendanceAlerts && lowAttendanceAlerts.students.length > 0) {
    const count = lowAttendanceAlerts.students.length;
    const preview = lowAttendanceAlerts.students
      .slice(0, 3)
      .map(
        (st) =>
          `${st.namaLengkap} (${st.persenKehadiran.toFixed(1)}%, S:${st.sakit} I:${st.izin} A:${st.alpha})`
      )
      .join('; ');
    const moreText = count > 3 ? `, dan ${count - 3} santri lainnya` : '';
    const hasCritical = lowAttendanceAlerts.kritisCount > 0;

    notifications.push({
      id: `low-attendance-${lowAttendanceAlerts.bulan}-${user.id}`,
      type: 'kehadiran_rendah',
      urgency: hasCritical ? 'kritis' : 'penting',
      title: `Peringatan Kehadiran <80%: ${count} Santri pada ${lowAttendanceAlerts.namaBulan}`,
      message: `${preview}${moreText}. Segera lakukan pembinaan dan cek rincian presensi bulanan.`,
      dateStart: `${lowAttendanceAlerts.bulan}-01`,
      dateEnd: todayIso,
      daysRemaining: 0,
      countdownLabel: `${count} santri <80%`,
      actionLabel: 'Cek Rekap Bulanan',
      actionPage: 'ponpes_wali',
      metaText: hasCritical
        ? `${lowAttendanceAlerts.kritisCount} santri berstatus kritis (<60% atau Alpha ≥ 3)`
        : `Ambang kehadiran minimal ${lowAttendanceAlerts.threshold}% · ${lowAttendanceAlerts.namaBulan}`,
    });
  }

  let hasGradeDeadlineEvent = false;

  const formatCountdown = (start: string, end: string): { days: number; label: string } => {
    if (todayIso >= start && todayIso <= end) {
      return { days: 0, label: 'Berlangsung' };
    }
    const diff = diffIsoDays(todayIso, start);
    if (diff <= 0) return { days: 0, label: 'Hari Ini' };
    if (diff === 1) return { days: 1, label: 'Besok' };
    return { days: diff, label: `H-${diff}` };
  };

  for (const ev of upcomingCalendar) {
    const combinedText = `${ev.judul} ${ev.deskripsi} ${ev.sasaran}`.toLowerCase();
    const { days, label } = formatCountdown(ev.tanggal_mulai, ev.tanggal_selesai);

    const isMeeting =
      ev.kategori === 'rapat' ||
      /\b(rapat|dewan guru|musyawarah|briefing|sidang|koordinasi guru)\b/i.test(combinedText);

    const isGradeDeadline =
      !isMeeting &&
      (ev.kategori === 'rapor' ||
        /\b(input nilai|batas akhir|verifikasi rapor|tenggat nilai|penginputan nilai|pembagian.*rapor)\b/i.test(
          combinedText
        ));

    if (isMeeting) {
      const urgency: 'kritis' | 'penting' | 'info' =
        days <= 1 ? 'kritis' : days <= 5 ? 'penting' : 'info';
      notifications.push({
        id: `event-rapat-${ev.id}`,
        type: 'rapat_guru',
        urgency,
        title: ev.judul,
        message:
          ev.deskripsi ||
          `Jadwal rapat ${ev.sasaran || 'Dewan Guru'} semakin dekat. Mohon persiapkan laporan capaian kelas.`,
        dateStart: ev.tanggal_mulai,
        dateEnd: ev.tanggal_selesai,
        daysRemaining: days,
        countdownLabel: label,
        lokasi: ev.lokasi || '',
        actionLabel: 'Lihat Kalender',
        actionPage: 'kalender',
        metaText: ev.sasaran || 'Dewan Guru',
      });
    } else if (isGradeDeadline) {
      hasGradeDeadlineEvent = true;
      const urgency: 'kritis' | 'penting' | 'info' =
        days <= 2 ? 'kritis' : days <= 7 ? 'penting' : 'info';

      let progressHint = ev.deskripsi || 'Segera tuntaskan penginputan nilai TP dan kelengkapan rapor.';
      let actionLabel = 'Lihat Kalender';
      let actionPage = 'kalender';

      if (user.role === 'guru_mapel') {
        actionLabel = 'Input Nilai TP';
        actionPage = 'input_nilai';
        if (pending.pendingAcademic > 0) {
          progressHint = `Masih terdapat ${pending.pendingAcademic} entri nilai santri yang belum diinput sebelum tenggat.`;
        } else if (pending.totalAcademicSlots > 0) {
          progressHint = 'Seluruh nilai mapel Anda telah terisi. Lakukan pemeriksaan ulang sebelum verifikasi rapor.';
        }
      } else if (user.role === 'wali_kelas') {
        actionLabel = 'Lengkapi Kepesantrenan';
        actionPage = 'ponpes_wali';
        if (pending.pendingPonpes > 0) {
          progressHint = `Masih ada ${pending.pendingPonpes} dari ${pending.totalPonpesSlots} santri di kelas Anda yang belum lengkap data Tahfidz/Adab/P5RA.`;
        } else if (pending.totalPonpesSlots > 0) {
          progressHint = 'Data kepesantrenan kelas Anda sudah lengkap. Siap untuk verifikasi & cetak rapor.';
        }
      } else if (user.role === 'admin') {
        actionLabel = 'Input Nilai TP';
        actionPage = 'input_nilai';
        if (pending.pendingPonpes > 0) {
          progressHint = `${pending.pendingPonpes} santri belum melengkapi data kepesantrenan, dan total ${pending.totalAcademicSlots - pending.pendingAcademic} entri nilai mapel telah tersimpan.`;
        }
      }

      notifications.push({
        id: `event-nilai-${ev.id}`,
        type: 'batas_nilai',
        urgency,
        title: ev.judul,
        message: progressHint,
        dateStart: ev.tanggal_mulai,
        dateEnd: ev.tanggal_selesai,
        daysRemaining: days,
        countdownLabel: label,
        lokasi: ev.lokasi || '',
        actionLabel,
        actionPage,
        metaText: ev.sasaran || 'Dewan Guru & Wali Kelas',
      });
    } else if (ev.kategori === 'ujian' && days <= 7) {
      const urgency: 'kritis' | 'penting' | 'info' = days <= 2 ? 'penting' : 'info';
      notifications.push({
        id: `event-ujian-${ev.id}`,
        type: 'ujian',
        urgency,
        title: ev.judul,
        message:
          ev.deskripsi ||
          'Jadwal ujian mendekat. Pastikan bank TP dan instrumen penilaian sudah siap.',
        dateStart: ev.tanggal_mulai,
        dateEnd: ev.tanggal_selesai,
        daysRemaining: days,
        countdownLabel: label,
        lokasi: ev.lokasi || '',
        actionLabel: 'Lihat Jadwal',
        actionPage: 'kalender',
        metaText: ev.sasaran || 'Semua Santri & Guru',
      });
    }
  }

  // Fallback otomatis dari tanggal_rapor di profil sekolah jika belum ada agenda rapor di kalender
  if (!hasGradeDeadlineEvent) {
    const sekolah = getSekolah();
    const raporIso = parseFlexibleIndonesianDate(sekolah?.tanggal_rapor);
    if (raporIso) {
      const daysToRapor = diffIsoDays(todayIso, raporIso);
      if (daysToRapor >= 0 && daysToRapor <= 14) {
        notifications.push({
          id: `sekolah-rapor-${raporIso}`,
          type: 'batas_nilai',
          urgency: daysToRapor <= 3 ? 'kritis' : 'penting',
          title: 'Batas Penginputan Nilai Menjelang Tanggal Rapor',
          message:
            user.role === 'guru_mapel' && pending.pendingAcademic > 0
              ? `Tanggal rapor ditetapkan ${sekolah?.tanggal_rapor}. Masih ada ${pending.pendingAcademic} entri nilai santri yang perlu dituntaskan.`
              : user.role === 'wali_kelas' && pending.pendingPonpes > 0
              ? `Tanggal rapor ditetapkan ${sekolah?.tanggal_rapor}. Masih ada ${pending.pendingPonpes} santri belum lengkap data kepesantrenan & P5RA.`
              : `Tanggal cetak rapor (${sekolah?.tanggal_rapor}) semakin dekat. Pastikan seluruh nilai mapel dan kepesantrenan telah terverifikasi.`,
          dateStart: raporIso,
          dateEnd: raporIso,
          daysRemaining: daysToRapor,
          countdownLabel: daysToRapor === 0 ? 'Hari Ini' : daysToRapor === 1 ? 'Besok' : `H-${daysToRapor}`,
          actionLabel: user.role === 'wali_kelas' ? 'Lengkapi Kepesantrenan' : 'Input Nilai TP',
          actionPage: user.role === 'wali_kelas' ? 'ponpes_wali' : 'input_nilai',
          metaText: `TA ${sekolah?.tahun_ajaran || ''} · ${sekolah?.semester || ''}`,
        });
      }
    }
  }

  // Pengingat otomatis progres penginputan nilai jika masih ada tanggungan & belum muncul di agenda batas nilai
  if (!hasGradeDeadlineEvent) {
    if (user.role === 'guru_mapel' && pending.pendingAcademic > 0) {
      notifications.push({
        id: `pending-academic-${user.id}`,
        type: 'batas_nilai',
        urgency: 'penting',
        title: 'Pengingat Progres Penginputan Nilai Mapel',
        message: `Masih terdapat ${pending.pendingAcademic} dari ${pending.totalAcademicSlots} entri nilai santri pada kelas yang Anda ampu yang belum tersimpan.`,
        dateStart: todayIso,
        dateEnd: todayIso,
        daysRemaining: 0,
        countdownLabel: `${pending.pendingAcademic} tersisa`,
        actionLabel: 'Buka Input Nilai',
        actionPage: 'input_nilai',
        metaText: 'Progres Penilaian',
      });
    } else if (user.role === 'wali_kelas' && pending.pendingPonpes > 0) {
      notifications.push({
        id: `pending-ponpes-${user.id}`,
        type: 'batas_nilai',
        urgency: 'penting',
        title: 'Pengingat Kelengkapan Data Kepesantrenan & P5RA',
        message: `${pending.pendingPonpes} dari ${pending.totalPonpesSlots} santri di kelas perwalian Anda belum memiliki catatan Tahfidz, Adab, atau P5RA.`,
        dateStart: todayIso,
        dateEnd: todayIso,
        daysRemaining: 0,
        countdownLabel: `${pending.pendingPonpes} santri`,
        actionLabel: 'Isi Kepesantrenan',
        actionPage: 'ponpes_wali',
        metaText: 'Kelengkapan Rapor',
      });
    }
  }

  // Integrasi pengumuman internal yang belum dibaca dan bersifat Penting atau terkait rapat / tenggat nilai
  const relevantBroadcasts = visibleBroadcasts
    .filter((b) => {
      if (b.is_read) return false;
      if (b.priority === 'penting') return true;
      return /\b(rapat|dewan guru|batas|deadline|input nilai|tenggat|verifikasi)\b/i.test(
        `${b.judul} ${b.isi}`
      );
    })
    .slice(0, 3);

  for (const b of relevantBroadcasts) {
    const isMeetingMsg = /\b(rapat|dewan guru|musyawarah)\b/i.test(`${b.judul} ${b.isi}`);
    notifications.push({
      id: `broadcast-${b.id}`,
      type: isMeetingMsg ? 'rapat_guru' : 'pengumuman',
      urgency: b.priority === 'penting' ? 'kritis' : 'penting',
      title: b.judul,
      message: b.isi,
      dateStart: String(b.created_at || '').slice(0, 10) || todayIso,
      dateEnd: String(b.created_at || '').slice(0, 10) || todayIso,
      daysRemaining: 0,
      countdownLabel: b.priority === 'penting' ? 'Penting · Baru' : 'Pesan Baru',
      actionLabel: 'Buka Pengumuman',
      actionPage: 'broadcast',
      broadcastId: b.id,
      metaText: `Dari ${b.sender_name}`,
    });
  }

  const urgencyWeight: Record<string, number> = { kritis: 0, penting: 1, info: 2 };
  notifications.sort((a, b) => {
    if (urgencyWeight[a.urgency] !== urgencyWeight[b.urgency]) {
      return urgencyWeight[a.urgency] - urgencyWeight[b.urgency];
    }
    return a.daysRemaining - b.daysRemaining;
  });

  return notifications;
}

type KategoriPerkembanganWali =
  | 'Sangat Baik'
  | 'Baik'
  | 'Perlu Penguatan'
  | 'Perlu Pendampingan'
  | 'Belum Dinilai';

function buildAutomaticWaliNote(params: {
  namaLengkap: string;
  totalNilai: number;
  jumlahMapel: number;
  rataRata: number;
  mapelTertinggi: string;
  nilaiTertinggi: number;
  mapelTerendah: string;
  nilaiTerendah: number;
}): {
  kategori: KategoriPerkembanganWali;
  catatan: string;
  poinObservasi: string;
} {
  const {
    namaLengkap,
    totalNilai,
    jumlahMapel,
    rataRata,
    mapelTertinggi,
    nilaiTertinggi,
    mapelTerendah,
    nilaiTerendah,
  } = params;

  if (jumlahMapel === 0) {
    return {
      kategori: 'Belum Dinilai',
      poinObservasi: 'Menunggu input nilai mata pelajaran dari guru pengampu.',
      catatan: `Belum terdapat nilai mata pelajaran yang tersimpan untuk Ananda ${namaLengkap}. Catatan perkembangan wali akan tersusun otomatis setelah nilai mapel diinput.`,
    };
  }

  const totalFmt = Number.isInteger(totalNilai) ? String(totalNilai) : totalNilai.toFixed(1);
  const rataFmt = rataRata.toFixed(1);
  const maxFmt = Number.isInteger(nilaiTertinggi)
    ? String(nilaiTertinggi)
    : nilaiTertinggi.toFixed(1);
  const minFmt = Number.isInteger(nilaiTerendah)
    ? String(nilaiTerendah)
    : nilaiTerendah.toFixed(1);

  if (rataRata >= 90) {
    return {
      kategori: 'Sangat Baik',
      poinObservasi: `Total ${totalFmt} (${jumlahMapel} mapel, rata-rata ${rataFmt}) · Menonjol di ${mapelTertinggi} (${maxFmt}).`,
      catatan: `Ananda ${namaLengkap} menunjukkan perkembangan akademik sangat baik dengan total nilai ${totalFmt} dari ${jumlahMapel} mata pelajaran (rata-rata ${rataFmt}), menonjol pada ${mapelTertinggi} (${maxFmt}). Pertahankan semangat belajar, kedisiplinan, dan keteladanan di lingkungan pesantren.`,
    };
  }

  if (rataRata >= 80) {
    const extraGuidance =
      mapelTerendah && mapelTerendah !== mapelTertinggi && nilaiTerendah < 78
        ? ` Penguatan tambahan pada ${mapelTerendah} (${minFmt}) akan membantu capaian semakin merata.`
        : '';
    return {
      kategori: 'Baik',
      poinObservasi: `Total ${totalFmt} (${jumlahMapel} mapel, rata-rata ${rataFmt}) · Unggul di ${mapelTertinggi} (${maxFmt}).`,
      catatan: `Ananda ${namaLengkap} mencatat perkembangan belajar yang baik dengan total nilai ${totalFmt} dari ${jumlahMapel} mata pelajaran (rata-rata ${rataFmt}), dengan capaian tertinggi pada ${mapelTertinggi} (${maxFmt}).${extraGuidance} Terus jaga konsistensi belajar agar prestasi semakin meningkat.`,
    };
  }

  if (rataRata >= 70) {
    const focusPart =
      mapelTerendah && mapelTerendah !== mapelTertinggi
        ? ` Perlu penguatan belajar secara rutin khususnya pada ${mapelTerendah} (${minFmt}).`
        : ' Perlu penguatan belajar secara rutin agar ketuntasan meningkat.';
    return {
      kategori: 'Perlu Penguatan',
      poinObservasi: `Total ${totalFmt} (${jumlahMapel} mapel, rata-rata ${rataFmt}) · Fokus penguatan di ${mapelTerendah || mapelTertinggi} (${minFmt}).`,
      catatan: `Ananda ${namaLengkap} memperoleh total nilai ${totalFmt} dari ${jumlahMapel} mata pelajaran (rata-rata ${rataFmt}) dengan potensi terbaik pada ${mapelTertinggi} (${maxFmt}).${focusPart} Dorong latihan teratur dan pendampingan belajar di asrama.`,
    };
  }

  return {
    kategori: 'Perlu Pendampingan',
    poinObservasi: `Total ${totalFmt} (${jumlahMapel} mapel, rata-rata ${rataFmt}) · Prioritas bimbingan ${mapelTerendah || 'seluruh mapel'} (${minFmt}).`,
    catatan: `Ananda ${namaLengkap} saat ini mengumpulkan total nilai ${totalFmt} dari ${jumlahMapel} mata pelajaran (rata-rata ${rataFmt}) dan memerlukan pendampingan belajar lebih intensif, terutama pada ${mapelTerendah || 'mata pelajaran inti'} (${minFmt}). Diperlukan sinergi wali kelas, guru mapel, dan orang tua untuk mendampingi progres harian ananda.`,
  };
}

function computeCatatanPerkembanganWali(user: AuthedUser) {
  if (user.role !== 'admin' && user.role !== 'wali_kelas') {
    return [];
  }

  let santris: any[] = [];
  if (user.role === 'wali_kelas') {
    if (!user.kelas_id) return [];
    santris = db
      .prepare(`
        SELECT s.id, s.kelas_id, s.nis, s.nama_lengkap, s.kamar_asrama, k.nama_kelas, k.fase
        FROM santris s
        JOIN kelas k ON s.kelas_id = k.id
        WHERE s.kelas_id = ?
        ORDER BY s.nama_lengkap
      `)
      .all(user.kelas_id);
  } else {
    santris = db
      .prepare(`
        SELECT s.id, s.kelas_id, s.nis, s.nama_lengkap, s.kamar_asrama, k.nama_kelas, k.fase
        FROM santris s
        JOIN kelas k ON s.kelas_id = k.id
        ORDER BY k.nama_kelas, s.nama_lengkap
      `)
      .all();
  }

  if (santris.length === 0) return [];

  const santriIds = santris.map((s) => Number(s.id));
  const placeholders = santriIds.map(() => '?').join(',');

  const nilaiRows = db
    .prepare(`
      SELECT n.santri_id, n.nilai_akhir, m.nama_mapel
      FROM nilais n
      JOIN mapels m ON m.id = n.mapel_id
      WHERE n.santri_id IN (${placeholders})
      ORDER BY m.urutan
    `)
    .all(...santriIds) as { santri_id: number; nilai_akhir: number; nama_mapel: string }[];

  const ponpesRows = db
    .prepare(`SELECT santri_id, catatan FROM nilai_ponpes WHERE santri_id IN (${placeholders})`)
    .all(...santriIds) as { santri_id: number; catatan: string | null }[];

  const catatanMap = new Map<number, string>();
  for (const p of ponpesRows) {
    catatanMap.set(Number(p.santri_id), String(p.catatan || '').trim());
  }

  const aggMap = new Map<
    number,
    {
      total: number;
      count: number;
      maxMapel: string;
      maxVal: number;
      minMapel: string;
      minVal: number;
    }
  >();

  for (const r of nilaiRows) {
    const sid = Number(r.santri_id);
    const val = Number(r.nilai_akhir);
    let agg = aggMap.get(sid);
    if (!agg) {
      agg = {
        total: val,
        count: 1,
        maxMapel: r.nama_mapel,
        maxVal: val,
        minMapel: r.nama_mapel,
        minVal: val,
      };
      aggMap.set(sid, agg);
    } else {
      agg.total += val;
      agg.count += 1;
      if (val > agg.maxVal) {
        agg.maxVal = val;
        agg.maxMapel = r.nama_mapel;
      }
      if (val < agg.minVal) {
        agg.minVal = val;
        agg.minMapel = r.nama_mapel;
      }
    }
  }

  return santris.map((s) => {
    const sid = Number(s.id);
    const agg = aggMap.get(sid);
    const totalNilai = agg ? round1(agg.total) : 0;
    const jumlahMapel = agg?.count ?? 0;
    const rataRata = agg && agg.count > 0 ? round1(agg.total / agg.count) : 0;
    const mapelTertinggi = agg?.maxMapel ?? '';
    const nilaiTertinggi = agg ? round1(agg.maxVal) : 0;
    const mapelTerendah = agg?.minMapel ?? '';
    const nilaiTerendah = agg ? round1(agg.minVal) : 0;

    const generated = buildAutomaticWaliNote({
      namaLengkap: s.nama_lengkap,
      totalNilai,
      jumlahMapel,
      rataRata,
      mapelTertinggi,
      nilaiTertinggi,
      mapelTerendah,
      nilaiTerendah,
    });

    const catatanRaporTersimpan = catatanMap.get(sid) || '';
    const isSyncedToRapor =
      jumlahMapel > 0 &&
      catatanRaporTersimpan.length > 0 &&
      catatanRaporTersimpan === generated.catatan;

    return {
      santriId: sid,
      kelasId: Number(s.kelas_id),
      nis: s.nis || '',
      namaLengkap: s.nama_lengkap,
      namaKelas: s.nama_kelas,
      fase: s.fase,
      kamarAsrama: s.kamar_asrama || '',
      totalNilai,
      jumlahMapel,
      rataRata,
      mapelTertinggi,
      nilaiTertinggi,
      mapelTerendah,
      nilaiTerendah,
      kategoriPerkembangan: generated.kategori,
      poinObservasi: generated.poinObservasi,
      catatanOtomatis: generated.catatan,
      catatanRaporTersimpan,
      isSyncedToRapor,
    };
  });
}

function computeRekapAlurNilai(user: AuthedUser) {
  if (user.role !== 'admin' && user.role !== 'wali_kelas') {
    return { rekapAlurNilai: [] as any[], rekapAlurKelas: [] as any[] };
  }

  const kelasRows =
    user.role === 'wali_kelas'
      ? user.kelas_id
        ? (db.prepare('SELECT * FROM kelas WHERE id = ?').all(user.kelas_id) as any[])
        : []
      : (db.prepare('SELECT * FROM kelas ORDER BY nama_kelas ASC').all() as any[]);

  if (kelasRows.length === 0) {
    return { rekapAlurNilai: [] as any[], rekapAlurKelas: [] as any[] };
  }

  const allMapels = db
    .prepare('SELECT id, nama_mapel, kelompok, urutan FROM mapels ORDER BY urutan ASC, id ASC')
    .all() as { id: number; nama_mapel: string; kelompok: string; urutan: number }[];

  const mapelById = new Map<number, { id: number; nama_mapel: string; kelompok: string; urutan: number }>();
  for (const m of allMapels) mapelById.set(m.id, m);

  const plottingRows = db
    .prepare('SELECT DISTINCT kelas_id, mapel_id FROM guru_mapels')
    .all() as { kelas_id: number; mapel_id: number }[];
  const plottedMapelsByKelas = new Map<number, Set<number>>();
  for (const r of plottingRows) {
    if (!plottedMapelsByKelas.has(r.kelas_id)) plottedMapelsByKelas.set(r.kelas_id, new Set());
    plottedMapelsByKelas.get(r.kelas_id)!.add(r.mapel_id);
  }

  const kelasIds = kelasRows.map((k) => k.id);
  const placeholders = kelasIds.map(() => '?').join(',');

  const santriRows = db
    .prepare(
      `SELECT s.*, k.nama_kelas, k.fase, k.wali_kelas
       FROM santris s
       JOIN kelas k ON s.kelas_id = k.id
       WHERE s.kelas_id IN (${placeholders})
       ORDER BY k.nama_kelas ASC, s.nama_lengkap ASC`
    )
    .all(...kelasIds) as any[];

  const santriIds = santriRows.map((s) => s.id);
  const nilaisBySantri = new Map<number, Map<number, number>>();
  const gradedMapelsByKelas = new Map<number, Set<number>>();
  const ponpesBySantri = new Map<number, any>();
  const submissionBySantri = new Map<number, any>();

  if (santriIds.length > 0) {
    const sPlaceholders = santriIds.map(() => '?').join(',');
    const santriKelasLookup = new Map<number, number>();
    for (const s of santriRows) santriKelasLookup.set(s.id, s.kelas_id);

    const nilaiRows = db
      .prepare(
        `SELECT santri_id, mapel_id, nilai_akhir
         FROM nilais
         WHERE santri_id IN (${sPlaceholders})`
      )
      .all(...santriIds) as { santri_id: number; mapel_id: number; nilai_akhir: number }[];

    for (const n of nilaiRows) {
      if (!nilaisBySantri.has(n.santri_id)) nilaisBySantri.set(n.santri_id, new Map());
      nilaisBySantri.get(n.santri_id)!.set(n.mapel_id, Number(n.nilai_akhir));
      const kId = santriKelasLookup.get(n.santri_id);
      if (kId) {
        if (!gradedMapelsByKelas.has(kId)) gradedMapelsByKelas.set(kId, new Set());
        gradedMapelsByKelas.get(kId)!.add(n.mapel_id);
      }
    }

    const ponpesRows = db
      .prepare(`SELECT * FROM nilai_ponpes WHERE santri_id IN (${sPlaceholders})`)
      .all(...santriIds) as any[];
    for (const p of ponpesRows) ponpesBySantri.set(p.santri_id, p);

    const subRows = db
      .prepare(`SELECT * FROM rapor_submissions WHERE santri_id IN (${sPlaceholders})`)
      .all(...santriIds) as any[];
    for (const sub of subRows) submissionBySantri.set(sub.santri_id, sub);
  }

  const targetMapelsByKelas = new Map<
    number,
    { id: number; nama_mapel: string; kelompok: string; urutan: number }[]
  >();
  for (const k of kelasRows) {
    const plotted = plottedMapelsByKelas.get(k.id);
    const graded = gradedMapelsByKelas.get(k.id);
    let ids: Set<number>;
    if (plotted && plotted.size > 0) {
      ids = new Set<number>(plotted);
      if (graded) {
        for (const mid of graded) ids.add(mid);
      }
    } else {
      ids = new Set<number>(allMapels.map((m) => m.id));
    }
    const list = Array.from(ids)
      .map((id) => mapelById.get(id))
      .filter((m): m is { id: number; nama_mapel: string; kelompok: string; urutan: number } => Boolean(m))
      .sort((a, b) => a.urutan - b.urutan || a.id - b.id);
    targetMapelsByKelas.set(k.id, list);
  }

  const rekapAlurNilai: any[] = [];
  const kelasAggMap = new Map<
    number,
    {
      kelasId: number;
      namaKelas: string;
      fase: string;
      waliKelas: string;
      totalSantri: number;
      targetMapelCount: number;
      santriMapelLengkapCount: number;
      santriLengkapCount: number;
      santriWaliVerifiedCount: number;
      santriSubmittedCount: number;
      santriVerifiedCount: number;
      lastSubmittedAt: string | null;
    }
  >();

  for (const k of kelasRows) {
    kelasAggMap.set(k.id, {
      kelasId: k.id,
      namaKelas: k.nama_kelas,
      fase: k.fase,
      waliKelas: k.wali_kelas || '-',
      totalSantri: 0,
      targetMapelCount: (targetMapelsByKelas.get(k.id) || []).length,
      santriMapelLengkapCount: 0,
      santriLengkapCount: 0,
      santriWaliVerifiedCount: 0,
      santriSubmittedCount: 0,
      santriVerifiedCount: 0,
      lastSubmittedAt: null,
    });
  }

  for (const s of santriRows) {
    const targetMapels = targetMapelsByKelas.get(s.kelas_id) || [];
    const scoreMap = nilaisBySantri.get(s.id) || new Map<number, number>();
    const mapelScores = targetMapels.map((m) => ({
      mapelId: m.id,
      namaMapel: m.nama_mapel,
      kelompok: m.kelompok,
      nilaiAkhir: scoreMap.has(m.id) ? Math.round(scoreMap.get(m.id)! * 10) / 10 : null,
    }));

    const filledScores = mapelScores.filter((ms) => ms.nilaiAkhir !== null);
    const filledMapelCount = filledScores.length;
    const targetMapelCount = targetMapels.length;
    const missingMapels = mapelScores
      .filter((ms) => ms.nilaiAkhir === null)
      .map((ms) => ms.namaMapel);
    const rataRata =
      filledMapelCount > 0
        ? Math.round(
            (filledScores.reduce((acc, cur) => acc + (cur.nilaiAkhir ?? 0), 0) / filledMapelCount) *
              10
          ) / 10
        : null;

    const np = ponpesBySantri.get(s.id);
    const tahfidz = String(np?.capaian_tahfidz || '').trim();
    const pramukaPredikat = String(np?.pramuka_predikat || '').trim();
    const pramukaDeskripsi = String(np?.pramuka_deskripsi || '').trim();
    const ponpesLengkap = Boolean(np && (tahfidz || String(np.akhlak_asrama || '').trim()));

    const isMapelLengkap = targetMapelCount > 0 && filledMapelCount >= targetMapelCount;
    const isLengkap = isMapelLengkap && ponpesLengkap;

    const sub = submissionBySantri.get(s.id);
    const rawStatus = String(sub?.status || 'belum_dikirim');
    const submissionStatus =
      rawStatus === 'terverifikasi_admin' ||
      rawStatus === 'dikirim_ke_admin' ||
      rawStatus === 'diverifikasi_wali'
        ? rawStatus
        : 'belum_dikirim';

    const item = {
      santriId: s.id,
      kelasId: s.kelas_id,
      nis: s.nis || '',
      nisn: s.nisn || '',
      namaLengkap: s.nama_lengkap,
      namaKelas: s.nama_kelas,
      fase: s.fase,
      kamarAsrama: s.kamar_asrama || '-',
      targetMapelCount,
      filledMapelCount,
      missingMapels,
      mapelScores,
      rataRata,
      ponpesLengkap,
      tahfidz,
      pramukaPredikat,
      pramukaDeskripsi,
      sakit: Number(np?.sakit ?? 0),
      izin: Number(np?.izin ?? 0),
      alpha: Number(np?.alpha ?? 0),
      catatanWali: String(np?.catatan || '').trim(),
      p5raPredikat: String(np?.p5ra_predikat || '').trim(),
      isMapelLengkap,
      isLengkap,
      submissionStatus,
      waliVerifiedByName: sub?.wali_verified_by_name || '',
      waliVerifiedAt: sub?.wali_verified_at || null,
      submittedByName: sub?.submitted_by_name || '',
      submittedAt: sub?.submitted_at || null,
      verifiedByName: sub?.verified_by_name || '',
      verifiedAt: sub?.verified_at || null,
      catatanAdmin: sub?.catatan_admin || '',
    };
    rekapAlurNilai.push(item);

    const agg = kelasAggMap.get(s.kelas_id);
    if (agg) {
      agg.totalSantri++;
      if (isMapelLengkap) agg.santriMapelLengkapCount++;
      if (isLengkap) agg.santriLengkapCount++;
      if (
        submissionStatus === 'diverifikasi_wali' ||
        submissionStatus === 'dikirim_ke_admin' ||
        submissionStatus === 'terverifikasi_admin'
      ) {
        agg.santriWaliVerifiedCount++;
      }
      if (submissionStatus === 'dikirim_ke_admin' || submissionStatus === 'terverifikasi_admin') {
        agg.santriSubmittedCount++;
        if (item.submittedAt && (!agg.lastSubmittedAt || item.submittedAt > agg.lastSubmittedAt)) {
          agg.lastSubmittedAt = item.submittedAt;
        }
      }
      if (submissionStatus === 'terverifikasi_admin') {
        agg.santriVerifiedCount++;
      }
    }
  }

  const rekapAlurKelas = Array.from(kelasAggMap.values()).map((agg) => ({
    ...agg,
    allMapelLengkap: agg.totalSantri > 0 && agg.santriMapelLengkapCount === agg.totalSantri,
    allWaliVerified: agg.totalSantri > 0 && agg.santriWaliVerifiedCount === agg.totalSantri,
    allSubmitted: agg.totalSantri > 0 && agg.santriSubmittedCount === agg.totalSantri,
    allVerified: agg.totalSantri > 0 && agg.santriVerifiedCount === agg.totalSantri,
  }));

  return { rekapAlurNilai, rekapAlurKelas };
}

// C. DASHBOARD
app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  let santris: any[] = [];
  let kelasCetak: any[] = [];

  if (user.role === 'wali_kelas') {
    if (user.kelas_id) {
      santris = db
        .prepare('SELECT s.*, k.nama_kelas, k.fase FROM santris s JOIN kelas k ON s.kelas_id = k.id WHERE s.kelas_id = ? ORDER BY s.nama_lengkap')
        .all(user.kelas_id);
      kelasCetak = db.prepare('SELECT * FROM kelas WHERE id = ?').all(user.kelas_id);
    }
  } else if (user.role === 'guru_mapel') {
    santris = db
      .prepare(`
        SELECT DISTINCT s.*, k.nama_kelas, k.fase
        FROM santris s
        JOIN kelas k ON s.kelas_id = k.id
        JOIN guru_mapels gm ON gm.kelas_id = k.id
        WHERE gm.user_id = ?
        ORDER BY k.nama_kelas, s.nama_lengkap
      `)
      .all(user.id);
  } else if (user.role === 'musyrif') {
    santris = [];
  } else {
    santris = db
      .prepare('SELECT s.*, k.nama_kelas, k.fase FROM santris s JOIN kelas k ON s.kelas_id = k.id ORDER BY k.nama_kelas, s.nama_lengkap')
      .all();
    kelasCetak = db.prepare('SELECT * FROM kelas ORDER BY nama_kelas').all();
  }

  const totalSantri = (db.prepare('SELECT COUNT(*) as c FROM santris').get() as { c: number }).c;
  const totalKelas = (db.prepare('SELECT COUNT(*) as c FROM kelas').get() as { c: number }).c;
  const totalMapel = (db.prepare('SELECT COUNT(*) as c FROM mapels').get() as { c: number }).c;
  const totalNilaiTersimpan = (db.prepare('SELECT COUNT(*) as c FROM nilais').get() as { c: number }).c;
  const analytics = getDashboardAnalytics(user);
  const allVisibleBroadcasts = getVisibleBroadcasts(user, 50);
  const unreadBroadcastCount = allVisibleBroadcasts.filter((b) => !b.is_read).length;

  const todayIso = todayIsoDate();
  const upcomingEvents = db
    .prepare(`
      SELECT ae.*, COALESCE(u.name, 'Admin Sekolah') as creator_name
      FROM academic_events ae
      LEFT JOIN users u ON ae.created_by = u.id
      WHERE ae.tanggal_selesai >= ?
      ORDER BY ae.tanggal_mulai ASC, ae.id ASC
      LIMIT 4
    `)
    .all(todayIso);
  const totalAcademicEvents = (db.prepare('SELECT COUNT(*) as c FROM academic_events').get() as { c: number }).c;

  const rankingSnapshot = computeSantriRankings(user, null);
  const topRankedSantris = rankingSnapshot.rankings
    .filter((r) => r.statusKelengkapan !== 'belum_dinilai')
    .slice(0, 5);

  const lowAttendanceAlerts = getLowAttendanceAlertsForCurrentMonth(user, 80);
  const notifications = buildDashboardNotifications(user, allVisibleBroadcasts, lowAttendanceAlerts);
  const catatanPerkembanganWali = computeCatatanPerkembanganWali(user);
  const { rekapAlurNilai, rekapAlurKelas } = computeRekapAlurNilai(user);
  const monthlyAttendanceTrend =
    user.role === 'wali_kelas' || user.role === 'admin'
      ? computeMonthlyAttendanceTrend(user, null, 6)
      : null;

  res.json({
    santris,
    kelasCetak,
    stats: {
      totalSantri,
      totalKelas,
      totalMapel,
      totalNilaiTersimpan,
    },
    ...analytics,
    recentBroadcasts: allVisibleBroadcasts.slice(0, 3),
    unreadBroadcastCount,
    upcomingEvents,
    totalAcademicEvents,
    topRankedSantris,
    rankingWeights: rankingSnapshot.weights,
    notifications,
    catatanPerkembanganWali,
    rekapAlurNilai,
    rekapAlurKelas,
    monthlyAttendanceTrend,
    lowAttendanceAlerts,
  });
});

app.post(
  '/api/dashboard/sync-catatan-wali',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasIdFilter = validInt(req.body?.kelas_id, 1);
    const requestedIdsRaw = Array.isArray(req.body?.santri_ids) ? req.body.santri_ids : null;
    const requestedIds = requestedIdsRaw
      ? requestedIdsRaw
          .map((id: unknown) => validInt(id, 1))
          .filter((id: number | null): id is number => id !== null)
      : null;

    const allItems = computeCatatanPerkembanganWali(user);
    const targets = allItems.filter((item) => {
      if (item.jumlahMapel === 0) return false;
      if (kelasIdFilter && item.kelasId !== kelasIdFilter) return false;
      if (requestedIds && requestedIds.length > 0 && !requestedIds.includes(item.santriId)) {
        return false;
      }
      return true;
    });

    if (targets.length === 0) {
      res.status(422).json({
        error: 'Belum ada santri dengan nilai mapel tersimpan untuk dituangkan catatannya ke rapor.',
      });
      return;
    }

    const selectExisting = db.prepare('SELECT id FROM nilai_ponpes WHERE santri_id = ?');
    const updateCatatan = db.prepare('UPDATE nilai_ponpes SET catatan = ? WHERE santri_id = ?');
    const insertDefault = db.prepare(`
      INSERT INTO nilai_ponpes (
        santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah,
        sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan
      ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?)
    `);

    const tx = db.transaction(() => {
      for (const item of targets) {
        const exists = selectExisting.get(item.santriId);
        if (exists) {
          updateCatatan.run(item.catatanOtomatis, item.santriId);
        } else {
          insertDefault.run(
            item.santriId,
            'Juz 30',
            'Jayyid Jiddan',
            'Baik',
            'Baik',
            item.catatanOtomatis,
            'Kearifan Lokal & Hidup Berkelanjutan',
            'Pesantren Hijau Berbasis Ekoteologi',
            "Ta'addub & Qudwah",
            'BSH',
            'Ananda aktif dan bekerja sama dengan baik selama projek berlangsung.'
          );
        }
      }
    });
    tx();

    recordAuditLog({
      req,
      user,
      action: 'catatan_wali_sync',
      category: 'nilai',
      severity: 'info',
      targetEntity:
        targets.length === 1
          ? `Catatan Rapor · ${targets[0].namaLengkap}`
          : `Catatan Rapor · ${targets.length} Santri`,
      detail: `Menuangkan catatan perkembangan wali otomatis berbasis total nilai mapel ke rapor untuk ${targets.length} santri.`,
      metadata: { syncedCount: targets.length, kelasIdFilter: kelasIdFilter || null },
    });

    const refreshed = computeCatatanPerkembanganWali(user);
    res.json({
      ok: true,
      syncedCount: targets.length,
      catatanPerkembanganWali: refreshed,
      message:
        targets.length === 1
          ? `Catatan perkembangan otomatis untuk ${targets[0].namaLengkap} berhasil dituangkan ke rapor.`
          : `Catatan perkembangan otomatis untuk ${targets.length} santri berhasil dituangkan ke rapor.`,
    });
  }
);

// C1a. VERIFIKASI & PROSES NILAI OLEH WALI KELAS (SEBELUM DIKIRIM KE MODUL ADMIN)
app.post(
  '/api/wali/verify-process',
  requireAuth,
  requireRole(['wali_kelas', 'admin']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasIdFilter =
      user.role === 'wali_kelas' ? user.kelas_id : validInt(req.body?.kelas_id, 1);
    const requestedIdsRaw = Array.isArray(req.body?.santri_ids) ? req.body.santri_ids : null;
    const requestedIds = requestedIdsRaw
      ? requestedIdsRaw
          .map((id: unknown) => validInt(id, 1))
          .filter((id: number | null): id is number => id !== null)
      : null;

    const snapshot = computeRekapAlurNilai(user);
    const scoped = snapshot.rekapAlurNilai.filter((item) => {
      if (kelasIdFilter && item.kelasId !== kelasIdFilter) return false;
      if (requestedIds && requestedIds.length > 0 && !requestedIds.includes(item.santriId)) {
        return false;
      }
      return true;
    });

    if (scoped.length === 0) {
      res.status(404).json({ error: 'Tidak ada data santri yang ditemukan untuk diverifikasi wali kelas.' });
      return;
    }

    const readyTargets = scoped.filter((item) => item.isMapelLengkap);
    const skippedCount = scoped.length - readyTargets.length;

    if (readyTargets.length === 0) {
      const sample = scoped[0];
      res.status(422).json({
        error:
          scoped.length === 1
            ? `Nilai mata pelajaran ${sample.namaLengkap} belum lengkap (${sample.filledMapelCount}/${sample.targetMapelCount} mapel). Masih menunggu input guru mapel: ${sample.missingMapels.slice(0, 3).join(', ')}${sample.missingMapels.length > 3 ? ', dll.' : ''}`
            : 'Belum ada santri yang seluruh nilai mata pelajarannya lengkap dari Guru Mapel untuk diverifikasi.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const catatanMap = new Map<number, string>();
    for (const c of computeCatatanPerkembanganWali(user)) {
      if (c.catatanOtomatis) catatanMap.set(c.santriId, c.catatanOtomatis);
    }

    const selectPonpes = db.prepare('SELECT id, catatan FROM nilai_ponpes WHERE santri_id = ?');
    const updatePonpesCatatan = db.prepare('UPDATE nilai_ponpes SET catatan = ? WHERE santri_id = ?');
    const insertDefaultPonpes = db.prepare(`
      INSERT INTO nilai_ponpes (
        santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah,
        sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan,
        pramuka_predikat, pramuka_deskripsi
      ) VALUES (?, 'Juz 30', 'Jayyid Jiddan', 'Baik', 'Baik', 0, 0, 0, ?,
        'Kearifan Lokal & Hidup Berkelanjutan', 'Pesantren Hijau Berbasis Ekoteologi', 'Ta''addub & Qudwah', 'BSH',
        'Ananda aktif dan bekerja sama dengan baik selama projek berlangsung.',
        'Baik', 'Aktif mengikuti latihan rutin Pramuka, mampu bekerja sama dalam regu, serta memahami materi kepramukaan dengan baik.')
    `);

    const upsertWaliVerify = db.prepare(`
      INSERT INTO rapor_submissions (
        santri_id, kelas_id, status, wali_verified_by, wali_verified_by_name, wali_verified_at,
        catatan_admin, updated_at
      ) VALUES (?, ?, 'diverifikasi_wali', ?, ?, ?, '', CURRENT_TIMESTAMP)
      ON CONFLICT(santri_id) DO UPDATE SET
        kelas_id = excluded.kelas_id,
        status = CASE
          WHEN rapor_submissions.status IN ('dikirim_ke_admin', 'terverifikasi_admin')
          THEN rapor_submissions.status
          ELSE 'diverifikasi_wali'
        END,
        wali_verified_by = excluded.wali_verified_by,
        wali_verified_by_name = excluded.wali_verified_by_name,
        wali_verified_at = excluded.wali_verified_at,
        catatan_admin = '',
        updated_at = CURRENT_TIMESTAMP
    `);

    const tx = db.transaction(() => {
      for (const item of readyTargets) {
        const autoCatatan =
          catatanMap.get(item.santriId) ||
          'Pertahankan semangat belajar, kedisiplinan ibadah, dan akhlak mulia di lingkungan pesantren.';
        const existingPonpes = selectPonpes.get(item.santriId) as { id: number; catatan: string } | undefined;
        if (!existingPonpes) {
          insertDefaultPonpes.run(item.santriId, autoCatatan);
        } else if (!String(existingPonpes.catatan || '').trim()) {
          updatePonpesCatatan.run(autoCatatan, item.santriId);
        }
        upsertWaliVerify.run(item.santriId, item.kelasId, user.id, user.name, nowIso);
      }
    });
    tx();

    // Sinkronkan otomatis data presensi harian -> nilai_ponpes agar akurat 100%
    syncPresensiToNilaiPonpes(readyTargets.map((t) => t.santriId));

    recordAuditLog({
      req,
      user,
      action: 'rapor_wali_verify',
      category: 'nilai',
      severity: 'info',
      targetEntity:
        readyTargets.length === 1
          ? `Verifikasi Wali · ${readyTargets[0].namaLengkap}`
          : `Verifikasi Wali · ${readyTargets.length} Santri (${readyTargets[0].namaKelas})`,
      detail: `Wali kelas ${user.name} memverifikasi & memproses kelengkapan nilai ${readyTargets.length} santri sebelum dikirim ke modul Admin.`,
      metadata: {
        verifiedCount: readyTargets.length,
        skippedCount,
        kelasId: kelasIdFilter || null,
      },
    });

    const refreshed = computeRekapAlurNilai(user);
    res.json({
      ok: true,
      verifiedCount: readyTargets.length,
      skippedCount,
      ...refreshed,
      message:
        readyTargets.length === 1
          ? `Data nilai ${readyTargets[0].namaLengkap} telah diverifikasi & diproses Wali Kelas. Kini siap dikirim ke Modul Admin.`
          : skippedCount > 0
          ? `${readyTargets.length} santri berhasil diverifikasi & diproses Wali Kelas (${skippedCount} santri dilewati karena nilai mapel belum lengkap).`
          : `Seluruh ${readyTargets.length} santri berhasil diverifikasi & diproses Wali Kelas dan siap dikirim ke Modul Admin.`,
    });
  }
);

// C1b. KIRIM / IMPOR NILAI DARI MODUL WALI KELAS KE MODUL ADMIN
app.post(
  '/api/dashboard/submit-to-admin',
  requireAuth,
  requireRole(['wali_kelas', 'admin']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasIdFilter =
      user.role === 'wali_kelas' ? user.kelas_id : validInt(req.body?.kelas_id, 1);
    const requireWaliVerified = Boolean(req.body?.require_wali_verified);
    const requestedIdsRaw = Array.isArray(req.body?.santri_ids) ? req.body.santri_ids : null;
    const requestedIds = requestedIdsRaw
      ? requestedIdsRaw
          .map((id: unknown) => validInt(id, 1))
          .filter((id: number | null): id is number => id !== null)
      : null;

    const snapshot = computeRekapAlurNilai(user);
    const scoped = snapshot.rekapAlurNilai.filter((item) => {
      if (kelasIdFilter && item.kelasId !== kelasIdFilter) return false;
      if (requestedIds && requestedIds.length > 0 && !requestedIds.includes(item.santriId)) {
        return false;
      }
      return true;
    });

    if (scoped.length === 0) {
      res.status(404).json({ error: 'Tidak ada data santri yang ditemukan untuk dikirim ke Admin.' });
      return;
    }

    const readyTargets = scoped.filter((item) => {
      if (!item.isMapelLengkap) return false;
      if (
        requireWaliVerified &&
        item.submissionStatus === 'belum_dikirim'
      ) {
        return false;
      }
      return true;
    });
    const skippedCount = scoped.length - readyTargets.length;

    if (readyTargets.length === 0) {
      const sample = scoped[0];
      if (requireWaliVerified && scoped.some((it) => it.isMapelLengkap)) {
        res.status(422).json({
          error:
            'Silakan lakukan "Verifikasi & Proses Wali" terlebih dahulu sebelum mengirimkan data nilai ke Modul Admin.',
        });
        return;
      }
      res.status(422).json({
        error:
          scoped.length === 1
            ? `Nilai mata pelajaran ${sample.namaLengkap} belum lengkap (${sample.filledMapelCount}/${sample.targetMapelCount} mapel). Masih menunggu: ${sample.missingMapels.slice(0, 3).join(', ')}${sample.missingMapels.length > 3 ? ', dll.' : ''}`
            : `Belum ada santri yang seluruh nilai mata pelajarannya lengkap dari Guru Mapel. Mohon pastikan semua guru mapel sudah menyimpan nilai terlebih dahulu.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const upsertSub = db.prepare(`
      INSERT INTO rapor_submissions (
        santri_id, kelas_id, status,
        wali_verified_by, wali_verified_by_name, wali_verified_at,
        submitted_by, submitted_by_name, submitted_at,
        verified_by, verified_by_name, verified_at, catatan_admin, updated_at
      ) VALUES (?, ?, 'dikirim_ke_admin', ?, ?, ?, ?, ?, ?, NULL, '', NULL, '', CURRENT_TIMESTAMP)
      ON CONFLICT(santri_id) DO UPDATE SET
        kelas_id = excluded.kelas_id,
        status = 'dikirim_ke_admin',
        wali_verified_by = COALESCE(rapor_submissions.wali_verified_by, excluded.wali_verified_by),
        wali_verified_by_name = CASE
          WHEN rapor_submissions.wali_verified_by_name IS NULL OR rapor_submissions.wali_verified_by_name = ''
          THEN excluded.wali_verified_by_name
          ELSE rapor_submissions.wali_verified_by_name
        END,
        wali_verified_at = COALESCE(rapor_submissions.wali_verified_at, excluded.wali_verified_at),
        submitted_by = excluded.submitted_by,
        submitted_by_name = excluded.submitted_by_name,
        submitted_at = excluded.submitted_at,
        verified_by = NULL,
        verified_by_name = '',
        verified_at = NULL,
        catatan_admin = '',
        updated_at = CURRENT_TIMESTAMP
    `);

    const tx = db.transaction(() => {
      for (const item of readyTargets) {
        upsertSub.run(
          item.santriId,
          item.kelasId,
          user.id,
          user.name,
          nowIso,
          user.id,
          user.name,
          nowIso
        );
      }
    });
    tx();

    // Pastikan kehadiran riil dari Presensi Harian ikut tersinkron otomatis bersama nilai ke Admin
    syncPresensiToNilaiPonpes(readyTargets.map((t) => t.santriId));

    recordAuditLog({
      req,
      user,
      action: 'rapor_submit_to_admin',
      category: 'nilai',
      severity: 'penting',
      targetEntity:
        readyTargets.length === 1
          ? `Kirim Nilai ke Admin · ${readyTargets[0].namaLengkap}`
          : `Kirim Nilai ke Admin · ${readyTargets.length} Santri (${readyTargets[0].namaKelas})`,
      detail: `Wali kelas ${user.name} mengirimkan data nilai terverifikasi (${readyTargets.length} santri) ke Modul Admin untuk pemeriksaan akhir sebelum cetak massal.`,
      metadata: {
        submittedCount: readyTargets.length,
        skippedIncompleteCount: skippedCount,
        kelasId: kelasIdFilter || null,
      },
    });

    const refreshed = computeRekapAlurNilai(user);
    const msg =
      readyTargets.length === 1
        ? `Data nilai ${readyTargets[0].namaLengkap} berhasil dikirim ke Modul Admin untuk pemeriksaan akhir.`
        : skippedCount > 0
        ? `Data nilai ${readyTargets.length} santri berhasil dikirim ke Modul Admin (${skippedCount} santri dilewati karena belum diverifikasi wali / mapel belum lengkap).`
        : `Seluruh data nilai ${readyTargets.length} santri berhasil dikirim ke Modul Admin untuk pemeriksaan akhir & cetak massal.`;

    res.json({
      ok: true,
      submittedCount: readyTargets.length,
      skippedIncompleteCount: skippedCount,
      ...refreshed,
      message: msg,
    });
  }
);

// C1c. PEMERIKSAAN AKHIR & PENGESAHAN / PENGEMBALIAN OLEH ADMIN SEBELUM CETAK MASSAL
app.post(
  '/api/dashboard/verify-submission',
  requireAuth,
  requireRole(['admin']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const action = req.body?.action === 'return' ? 'return' : 'verify';
    const catatanAdmin = trimText(req.body?.catatan_admin, 400);
    const kelasIdFilter = validInt(req.body?.kelas_id, 1);
    const requestedIdsRaw = Array.isArray(req.body?.santri_ids) ? req.body.santri_ids : null;
    const requestedIds = requestedIdsRaw
      ? requestedIdsRaw
          .map((id: unknown) => validInt(id, 1))
          .filter((id: number | null): id is number => id !== null)
      : null;

    const snapshot = computeRekapAlurNilai(user);
    const targets = snapshot.rekapAlurNilai.filter((item) => {
      if (kelasIdFilter && item.kelasId !== kelasIdFilter) return false;
      if (requestedIds && requestedIds.length > 0 && !requestedIds.includes(item.santriId)) {
        return false;
      }
      if (action === 'verify') {
        return item.isMapelLengkap;
      }
      return item.submissionStatus !== 'belum_dikirim';
    });

    if (targets.length === 0) {
      res.status(422).json({
        error:
          action === 'verify'
            ? 'Belum ada santri dengan nilai mata pelajaran lengkap untuk disahkan pada pemeriksaan akhir.'
            : 'Tidak ada data kiriman yang dapat dikembalikan ke wali kelas.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const verifyStmt = db.prepare(`
      INSERT INTO rapor_submissions (
        santri_id, kelas_id, status,
        wali_verified_by, wali_verified_by_name, wali_verified_at,
        submitted_by, submitted_by_name, submitted_at,
        verified_by, verified_by_name, verified_at, catatan_admin, updated_at
      ) VALUES (?, ?, 'terverifikasi_admin', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', CURRENT_TIMESTAMP)
      ON CONFLICT(santri_id) DO UPDATE SET
        kelas_id = excluded.kelas_id,
        status = 'terverifikasi_admin',
        wali_verified_by = COALESCE(rapor_submissions.wali_verified_by, excluded.wali_verified_by),
        wali_verified_by_name = CASE
          WHEN rapor_submissions.wali_verified_by_name IS NULL OR rapor_submissions.wali_verified_by_name = ''
          THEN excluded.wali_verified_by_name
          ELSE rapor_submissions.wali_verified_by_name
        END,
        wali_verified_at = COALESCE(rapor_submissions.wali_verified_at, excluded.wali_verified_at),
        submitted_by = COALESCE(rapor_submissions.submitted_by, excluded.submitted_by),
        submitted_by_name = CASE
          WHEN rapor_submissions.submitted_by_name IS NULL OR rapor_submissions.submitted_by_name = ''
          THEN excluded.submitted_by_name
          ELSE rapor_submissions.submitted_by_name
        END,
        submitted_at = COALESCE(rapor_submissions.submitted_at, excluded.submitted_at),
        verified_by = excluded.verified_by,
        verified_by_name = excluded.verified_by_name,
        verified_at = excluded.verified_at,
        catatan_admin = '',
        updated_at = CURRENT_TIMESTAMP
    `);

    const returnStmt = db.prepare(`
      UPDATE rapor_submissions
      SET status = 'belum_dikirim',
          verified_by = NULL,
          verified_by_name = '',
          verified_at = NULL,
          catatan_admin = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE santri_id = ?
    `);

    const tx = db.transaction(() => {
      for (const item of targets) {
        if (action === 'verify') {
          verifyStmt.run(
            item.santriId,
            item.kelasId,
            user.id,
            user.name,
            nowIso,
            user.id,
            user.name,
            nowIso,
            user.id,
            user.name,
            nowIso
          );
        } else {
          returnStmt.run(
            catatanAdmin || 'Periksa kembali kelengkapan nilai dan catatan rapor sebelum dikirim ulang.',
            item.santriId
          );
        }
      }
    });
    tx();

    recordAuditLog({
      req,
      user,
      action: 'rapor_admin_verify',
      category: 'nilai',
      severity: 'penting',
      targetEntity:
        targets.length === 1
          ? `Pemeriksaan Akhir Admin · ${targets[0].namaLengkap}`
          : `Pemeriksaan Akhir Admin · ${targets.length} Santri`,
      detail:
        action === 'verify'
          ? `Admin ${user.name} mengesahkan pemeriksaan akhir untuk ${targets.length} santri (siap cetak massal).`
          : `Admin ${user.name} mengembalikan ${targets.length} santri ke Wali Kelas untuk revisi.${catatanAdmin ? ` Catatan: ${catatanAdmin}` : ''}`,
      metadata: { action, updatedCount: targets.length, kelasId: kelasIdFilter || null, catatanAdmin },
    });

    const refreshed = computeRekapAlurNilai(user);
    res.json({
      ok: true,
      updatedCount: targets.length,
      ...refreshed,
      message:
        action === 'verify'
          ? `Pemeriksaan akhir untuk ${targets.length} santri berhasil disahkan dan siap cetak massal.`
          : `${targets.length} santri dikembalikan ke Modul Wali Kelas untuk perbaikan.`,
    });
  }
);

// C1d. MODUL ADMIN: DATA PEMERIKSAAN AKHIR & CETAK MASSAL
app.get(
  '/api/admin/pemeriksaan-akhir',
  requireAuth,
  requireRole(['admin']),
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const { rekapAlurNilai, rekapAlurKelas } = computeRekapAlurNilai(user);
    const summary = {
      totalSantri: rekapAlurNilai.length,
      mapelLengkap: rekapAlurNilai.filter((it) => it.isMapelLengkap).length,
      diverifikasiWali: rekapAlurNilai.filter((it) => it.submissionStatus === 'diverifikasi_wali').length,
      menungguPemeriksaanAdmin: rekapAlurNilai.filter((it) => it.submissionStatus === 'dikirim_ke_admin').length,
      siapCetakMassal: rekapAlurNilai.filter((it) => it.submissionStatus === 'terverifikasi_admin').length,
      kelasSiapCetak: rekapAlurKelas.filter((k) => k.allVerified).length,
      totalKelas: rekapAlurKelas.length,
    };
    res.json({ rekapAlurNilai, rekapAlurKelas, summary });
  }
);

// C1e. MODUL ADMIN: EKSPOR DATA NILAI SISWA KE EXCEL (.XLSX) ATAU CSV UNTUK ARSIP EKSTERNAL
function getPredikatNilai(score: number | null): string {
  if (score === null || Number.isNaN(score)) return '';
  if (score >= 86) return 'A';
  if (score >= 76) return 'B';
  if (score >= 66) return 'C';
  return 'D';
}

function formatSubmissionStatusID(status: string): string {
  if (status === 'terverifikasi_admin') return 'Disahkan Admin (Siap Cetak)';
  if (status === 'dikirim_ke_admin') return 'Kiriman Wali (Menunggu Pemeriksaan)';
  if (status === 'diverifikasi_wali') return 'Diverifikasi Wali (Belum Dikirim)';
  return 'Belum Diproses Wali';
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

app.get(
  '/api/admin/export-nilai',
  requireAuth,
  requireRole(['admin']),
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const sekolah = getSekolah();
    const rawFormat = String(req.query.format || 'xlsx').toLowerCase().trim();
    const format: 'xlsx' | 'csv' = rawFormat === 'csv' ? 'csv' : 'xlsx';
    const kelasIdParam = Number(req.query.kelas_id || 0);
    const statusParam = String(req.query.status || 'semua').trim();

    const { rekapAlurNilai, rekapAlurKelas } = computeRekapAlurNilai(user);

    const filteredStudents = rekapAlurNilai.filter((it) => {
      if (kelasIdParam > 0 && it.kelasId !== kelasIdParam) return false;
      if (statusParam === 'belum_lengkap') {
        if (it.isMapelLengkap) return false;
      } else if (statusParam && statusParam !== 'semua' && it.submissionStatus !== statusParam) {
        return false;
      }
      return true;
    });

    const filteredKelas =
      kelasIdParam > 0
        ? rekapAlurKelas.filter((k) => k.kelasId === kelasIdParam)
        : rekapAlurKelas;

    // Kumpulkan seluruh mapel unik yang muncul pada lingkup ekspor, urut berdasarkan urutan kurikulum
    const allMapels = db
      .prepare('SELECT id, nama_mapel, urutan FROM mapels ORDER BY urutan ASC, id ASC')
      .all() as { id: number; nama_mapel: string; urutan: number }[];
    const usedMapelIds = new Set<number>();
    for (const st of filteredStudents) {
      for (const ms of st.mapelScores || []) {
        usedMapelIds.add(ms.mapelId);
      }
    }
    const exportMapels =
      usedMapelIds.size > 0
        ? allMapels.filter((m) => usedMapelIds.has(m.id))
        : allMapels;

    // Ambil detail tambahan kepesantrenan (predikat tahfidz, akhlak, ibadah)
    const ponpesDetailMap = new Map<
      number,
      { predikat_tahfidz: string; akhlak_asrama: string; ibadah_ubudiyah: string }
    >();
    if (filteredStudents.length > 0) {
      const sIds = filteredStudents.map((s) => s.santriId);
      const placeholders = sIds.map(() => '?').join(',');
      const npRows = db
        .prepare(
          `SELECT santri_id, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah
           FROM nilai_ponpes
           WHERE santri_id IN (${placeholders})`
        )
        .all(...sIds) as {
        santri_id: number;
        predikat_tahfidz: string | null;
        akhlak_asrama: string | null;
        ibadah_ubudiyah: string | null;
      }[];
      for (const r of npRows) {
        ponpesDetailMap.set(r.santri_id, {
          predikat_tahfidz: String(r.predikat_tahfidz || '').trim(),
          akhlak_asrama: String(r.akhlak_asrama || '').trim(),
          ibadah_ubudiyah: String(r.ibadah_ubudiyah || '').trim(),
        });
      }
    }

    // Ambil ringkasan kehadiran riil dari presensi_records (otomatis tergabung dengan nilai)
    const presensiRealMap = getPresensiSummaryMapForSantris(
      filteredStudents.map((s) => s.santriId)
    );

    const headers: string[] = [
      'No',
      'NIS',
      'NISN',
      'Nama Lengkap Santri',
      'Kelas',
      'Fase',
      'Kamar Asrama',
      ...exportMapels.map((m) => m.nama_mapel),
      'Mapel Terisi',
      'Total Mapel',
      'Jumlah Nilai',
      'Rata-Rata',
      'Predikat',
      'Tahfidz Al-Quran',
      'Predikat Tahfidz',
      'Akhlak Asrama',
      'Ibadah & Ubudiyah',
      'Ekskul Pramuka',
      'Keterangan Pramuka',
      'Predikat P5RA',
      'Hadir Presensi (Hari)',
      'Sakit (Hari)',
      'Izin (Hari)',
      'Alpha (Hari)',
      'Total Hari Presensi',
      'Kehadiran (%)',
      'Status Pemeriksaan Rapor',
      'Catatan Wali Kelas',
    ];

    const dataRows: (string | number)[][] = filteredStudents.map((st, idx) => {
      const scoreLookup = new Map<number, number | null>();
      for (const ms of st.mapelScores || []) {
        scoreLookup.set(ms.mapelId, ms.nilaiAkhir);
      }
      let jumlahNilai = 0;
      const mapelCells: (number | string)[] = exportMapels.map((m) => {
        const val = scoreLookup.get(m.id);
        if (val !== null && val !== undefined) {
          const rounded = Math.round(val);
          jumlahNilai += rounded;
          return rounded;
        }
        return '';
      });
      const npExtra = ponpesDetailMap.get(st.santriId);
      const prReal = presensiRealMap.get(st.santriId);
      const sakitFinal = prReal && prReal.total > 0 ? prReal.sakit : st.sakit;
      const izinFinal = prReal && prReal.total > 0 ? prReal.izin : st.izin;
      const alphaFinal = prReal && prReal.total > 0 ? prReal.alpha : st.alpha;
      return [
        idx + 1,
        st.nis || '',
        st.nisn || '',
        st.namaLengkap,
        st.namaKelas,
        st.fase,
        st.kamarAsrama || '-',
        ...mapelCells,
        st.filledMapelCount,
        st.targetMapelCount,
        st.filledMapelCount > 0 ? jumlahNilai : '',
        st.rataRata !== null ? Number(st.rataRata.toFixed(1)) : '',
        getPredikatNilai(st.rataRata),
        st.tahfidz || '',
        npExtra?.predikat_tahfidz || '',
        npExtra?.akhlak_asrama || '',
        npExtra?.ibadah_ubudiyah || '',
        st.pramukaPredikat || '',
        st.pramukaDeskripsi || '',
        st.p5raPredikat || '',
        prReal ? prReal.hadir : 0,
        sakitFinal,
        izinFinal,
        alphaFinal,
        prReal ? prReal.total : 0,
        prReal && prReal.total > 0 ? `${prReal.persen}%` : '-',
        formatSubmissionStatusID(st.submissionStatus),
        st.catatanWali || '',
      ];
    });

    const scopeSlug =
      kelasIdParam > 0 && filteredKelas[0]
        ? `Kelas_${filteredKelas[0].namaKelas.replace(/[^A-Za-z0-9_-]/g, '_')}`
        : 'Semua_Kelas';
    const taSlug = String(sekolah?.tahun_ajaran || 'TA').replace(/[^A-Za-z0-9_-]/g, '-');
    const semSlug = String(sekolah?.semester || 'Sem').replace(/[^A-Za-z0-9_-]/g, '');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `Arsip_Nilai_${scopeSlug}_${taSlug}_${semSlug}_${stamp}.${format}`;

    recordAuditLog({
      req,
      user,
      action: 'export_nilai_arsip',
      category: 'data_sinkron',
      severity: 'info',
      targetEntity: filename,
      detail: `Mengekspor arsip data nilai ${filteredStudents.length} santri (${scopeSlug.replace(/_/g, ' ')}) ke format ${format.toUpperCase()}.`,
      metadata: {
        format,
        kelasId: kelasIdParam || null,
        status: statusParam,
        studentCount: filteredStudents.length,
        filename,
      },
    });

    if (format === 'csv') {
      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...dataRows.map((row) => row.map(escapeCsvCell).join(',')),
      ];
      // UTF-8 BOM agar Microsoft Excel langsung membaca karakter Indonesia dengan tepat
      const csvBuffer = Buffer.from('\uFEFF' + csvLines.join('\r\n'), 'utf8');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csvBuffer);
      return;
    }

    // Format Excel (.xlsx) multi-sheet
    const wb = XLSX.utils.book_new();
    const exportedAtLabel = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date());

    const legerSheetData: (string | number)[][] = [
      [`ARSIP LEGER NILAI SANTRI — ${sekolah?.nama_madrasah || 'e-Rapor 2025.2'}`],
      [
        `NPSN: ${sekolah?.npsn || '-'} | Tahun Pelajaran: ${sekolah?.tahun_ajaran || '-'} | Semester: ${sekolah?.semester || '-'}`,
      ],
      [
        `Lingkup: ${scopeSlug.replace(/_/g, ' ')} | Jumlah Santri: ${filteredStudents.length} | Diekspor: ${exportedAtLabel}`,
      ],
      [],
      headers,
      ...dataRows,
    ];

    const wsLeger = XLSX.utils.aoa_to_sheet(legerSheetData);
    wsLeger['!cols'] = headers.map((h, colIdx) => {
      let maxLen = h.length;
      for (const row of dataRows) {
        const cellLen = String(row[colIdx] ?? '').length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 10), 42) };
    });
    XLSX.utils.book_append_sheet(wb, wsLeger, 'Leger Nilai Santri');

    // Sheet 2: Ringkasan Per Kelas
    const kelasHeaders = [
      'No',
      'Kelas',
      'Fase',
      'Wali Kelas',
      'Total Santri',
      'Target Mapel',
      'Mapel Lengkap',
      'Diverifikasi Wali',
      'Dikirim ke Admin',
      'Disahkan Admin',
      'Rata-Rata Kelas',
    ];
    const kelasRows = filteredKelas.map((k, i) => {
      const studentsInClass = filteredStudents.filter((s) => s.kelasId === k.kelasId && s.rataRata !== null);
      const avgClass =
        studentsInClass.length > 0
          ? Number(
              (
                studentsInClass.reduce((acc, cur) => acc + (cur.rataRata ?? 0), 0) /
                studentsInClass.length
              ).toFixed(1)
            )
          : '';
      return [
        i + 1,
        k.namaKelas,
        k.fase,
        k.waliKelas,
        k.totalSantri,
        k.targetMapelCount,
        k.santriMapelLengkapCount,
        k.santriWaliVerifiedCount,
        k.santriSubmittedCount,
        k.santriVerifiedCount,
        avgClass,
      ];
    });
    const wsKelas = XLSX.utils.aoa_to_sheet([
      [`RINGKASAN KESIAPAN & RATA-RATA KELAS — ${sekolah?.nama_madrasah || ''}`],
      [`Tahun Pelajaran ${sekolah?.tahun_ajaran || '-'} · Semester ${sekolah?.semester || '-'}`],
      [],
      kelasHeaders,
      ...kelasRows,
    ]);
    wsKelas['!cols'] = kelasHeaders.map((h, idx) => {
      let maxLen = h.length;
      for (const row of kelasRows) {
        const len = String(row[idx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 12), 34) };
    });
    XLSX.utils.book_append_sheet(wb, wsKelas, 'Ringkasan Kelas');

    // Sheet 3: Rekap Presensi Bulanan (otomatis tergabung dengan arsip nilai)
    const monthlyAggRows =
      filteredStudents.length > 0
        ? (db
            .prepare(
              `SELECT
                 substr(pr.tanggal, 1, 7) as bulan,
                 pr.santri_id,
                 SUM(CASE WHEN pr.status = 'H' THEN 1 ELSE 0 END) as hadir,
                 SUM(CASE WHEN pr.status = 'S' THEN 1 ELSE 0 END) as sakit,
                 SUM(CASE WHEN pr.status = 'I' THEN 1 ELSE 0 END) as izin,
                 SUM(CASE WHEN pr.status = 'A' THEN 1 ELSE 0 END) as alpha,
                 COUNT(*) as total
               FROM presensi_records pr
               WHERE pr.santri_id IN (${filteredStudents.map(() => '?').join(',')})
               GROUP BY substr(pr.tanggal, 1, 7), pr.santri_id
               ORDER BY bulan DESC, pr.santri_id ASC`
            )
            .all(...filteredStudents.map((s) => s.santriId)) as {
            bulan: string;
            santri_id: number;
            hadir: number;
            sakit: number;
            izin: number;
            alpha: number;
            total: number;
          }[])
        : [];
    const studentInfoById = new Map(filteredStudents.map((s) => [s.santriId, s]));
    const presensiBulananHeaders = [
      'No',
      'Bulan',
      'NIS',
      'Nama Lengkap Santri',
      'Kelas',
      'Hadir',
      'Sakit',
      'Izin',
      'Alpha',
      'Total Sesi Tercatat',
      'Kehadiran (%)',
    ];
    const presensiBulananRows: (string | number)[][] = monthlyAggRows.map((row, idx) => {
      const st = studentInfoById.get(row.santri_id);
      const pct = row.total > 0 ? Math.round((row.hadir / row.total) * 1000) / 10 : 0;
      return [
        idx + 1,
        formatMonthLabelID(row.bulan),
        st?.nis || '',
        st?.namaLengkap || '-',
        st?.namaKelas || '-',
        Number(row.hadir || 0),
        Number(row.sakit || 0),
        Number(row.izin || 0),
        Number(row.alpha || 0),
        Number(row.total || 0),
        `${pct}%`,
      ];
    });
    const wsPresensi = XLSX.utils.aoa_to_sheet([
      [`REKAPITULASI PRESENSI BULANAN OTOMATIS — ${sekolah?.nama_madrasah || ''}`],
      [`Tahun Pelajaran ${sekolah?.tahun_ajaran || '-'} · Semester ${sekolah?.semester || '-'} (Sumber: Log Presensi Harian Digital)`],
      [],
      presensiBulananHeaders,
      ...(presensiBulananRows.length > 0
        ? presensiBulananRows
        : [['', 'Belum ada catatan presensi harian digital yang terekam.', '', '', '', '', '', '', '', '', '']]),
    ]);
    wsPresensi['!cols'] = presensiBulananHeaders.map((h, idx) => {
      let maxLen = h.length;
      for (const r of presensiBulananRows) {
        const len = String(r[idx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 10), 34) };
    });
    XLSX.utils.book_append_sheet(wb, wsPresensi, 'Rekap Presensi Bulanan');

    const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(xlsxBuffer);
  }
);

// C2. BROADCAST PENGUMUMAN & PESAN PENGINGAT INTERNAL
app.get('/api/broadcasts', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const messages = getVisibleBroadcasts(user, 100);
  const unreadCount = messages.filter((m) => !m.is_read).length;

  const roleCounts = db
    .prepare('SELECT role, COUNT(*) as c FROM users GROUP BY role')
    .all() as { role: string; c: number }[];

  const recipientCounts: Record<string, number> = {
    all: 0,
    guru_mapel: 0,
    wali_kelas: 0,
    musyrif: 0,
    admin: 0,
  };
  for (const rc of roleCounts) {
    recipientCounts[rc.role] = Number(rc.c);
    recipientCounts.all += Number(rc.c);
  }

  res.json({ messages, unreadCount, recipientCounts });
});

app.post('/api/broadcasts', requireAuth, requireRole(['admin', 'wali_kelas']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const targetRole = trimText(req.body?.target_role, 30);
  const priority = trimText(req.body?.priority || 'normal', 20);
  const judul = trimText(req.body?.judul, 160);
  const isi = trimText(req.body?.isi, 2000);

  const allowedTargets = ['all', 'guru_mapel', 'wali_kelas', 'musyrif', 'admin'];
  const allowedPriorities = ['normal', 'penting'];
  if (!judul || !isi || !allowedTargets.includes(targetRole) || !allowedPriorities.includes(priority)) {
    res.status(422).json({ error: 'Judul, isi pesan, target penerima, atau prioritas tidak valid.' });
    return;
  }

  let msgId = 0;
  const tx = db.transaction(() => {
    const info = db
      .prepare('INSERT INTO broadcast_messages (sender_id, target_role, priority, judul, isi) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, targetRole, priority, judul, isi);
    msgId = Number(info.lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO broadcast_reads (message_id, user_id) VALUES (?, ?)').run(msgId, user.id);
  });
  tx();

  recordAuditLog({
    req,
    user,
    action: 'broadcast_send',
    category: 'komunikasi',
    severity: priority === 'penting' ? 'penting' : 'info',
    targetEntity: `Broadcast #${msgId} · ${targetRole}`,
    detail: `Mengirim pengumuman "${judul}" (${priority}) ke sasaran ${targetRole}.`,
    metadata: { messageId: msgId, targetRole, priority },
  });

  res.json({ ok: true, message: 'Pengumuman internal berhasil dikirim!' });
});

app.post('/api/broadcasts/:id/read', requireAuth, verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID pesan tidak valid.' });
    return;
  }
  const msg = db.prepare('SELECT id, target_role, sender_id FROM broadcast_messages WHERE id = ?').get(id) as
    | { id: number; target_role: string; sender_id: number }
    | undefined;
  if (!msg) {
    res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
    return;
  }
  if (msg.target_role !== 'all' && msg.target_role !== req.user!.role && msg.sender_id !== req.user!.id) {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke pengumuman ini.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO broadcast_reads (message_id, user_id) VALUES (?, ?)').run(id, req.user!.id);
  res.json({ ok: true });
});

app.delete('/api/broadcasts/:id', requireAuth, requireRole(['admin', 'wali_kelas']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID pesan tidak valid.' });
    return;
  }
  const msg = db.prepare('SELECT id, sender_id, judul, target_role FROM broadcast_messages WHERE id = ?').get(id) as
    | { id: number; sender_id: number; judul: string; target_role: string }
    | undefined;
  if (!msg) {
    res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
    return;
  }
  if (req.user!.role !== 'admin' && msg.sender_id !== req.user!.id) {
    res.status(403).json({ error: 'Anda hanya dapat menghapus pengumuman yang Anda kirim sendiri.' });
    return;
  }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM broadcast_reads WHERE message_id = ?').run(id);
    db.prepare('DELETE FROM broadcast_messages WHERE id = ?').run(id);
  });
  tx();
  recordAuditLog({
    req,
    user: req.user,
    action: 'broadcast_delete',
    category: 'komunikasi',
    severity: 'penting',
    targetEntity: `Broadcast #${id}`,
    detail: `Menghapus pengumuman internal "${msg.judul}".`,
    metadata: { messageId: id, targetRole: msg.target_role },
  });
  res.json({ ok: true, message: 'Pengumuman berhasil dihapus.' });
});

// D. MANAJEMEN AKUN & PLOTTING GURU MAPEL (ADMIN ONLY)
app.get('/api/users', requireAuth, requireRole(['admin']), (_req: AuthedRequest, res: Response) => {
  const sekolah = getSekolah();
  const users = db
    .prepare('SELECT u.id, u.name, u.nip, u.email, u.role, u.kelas_id, k.nama_kelas FROM users u LEFT JOIN kelas k ON u.kelas_id = k.id ORDER BY u.id')
    .all();
  const rawKelasList = db
    .prepare(`
      SELECT
        k.*,
        (SELECT u.id FROM users u WHERE u.role = 'wali_kelas' AND u.kelas_id = k.id LIMIT 1) as wali_user_id,
        (SELECT u.name FROM users u WHERE u.role = 'wali_kelas' AND u.kelas_id = k.id LIMIT 1) as wali_user_name
      FROM kelas k
      ORDER BY k.id ASC
    `)
    .all() as any[];
  const kelasList = sortKelasNaturally(rawKelasList);
  const mapelList = db.prepare('SELECT * FROM mapels ORDER BY urutan').all();
  const assigns = db
    .prepare(`
      SELECT gm.*, u.name, k.nama_kelas, m.nama_mapel
      FROM guru_mapels gm
      JOIN users u ON gm.user_id = u.id
      JOIN kelas k ON gm.kelas_id = k.id
      JOIN mapels m ON gm.mapel_id = m.id
      ORDER BY k.nama_kelas, m.urutan
    `)
    .all();
  res.json({ users, kelasList, mapelList, assigns, sekolahJenjang: sekolah?.jenjang || 'MTs' });
});

app.post('/api/users', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const name = trimText(req.body?.name, 150);
  const nip = trimText(req.body?.nip, 50);
  const email = trimText(req.body?.email, 190).toLowerCase();
  const password = String(req.body?.password ?? '');
  const role = trimText(req.body?.role, 30) as AuthedUser['role'];
  let kelasId = validInt(req.body?.kelas_id);
  const newKelasNama = trimText(req.body?.new_kelas_nama, 60).toUpperCase();
  const newKelasFase = trimText(req.body?.new_kelas_fase || 'D', 5).toUpperCase();

  const allowedRoles: AuthedUser['role'][] = ['admin', 'wali_kelas', 'guru_mapel', 'musyrif'];
  if (!name || !isValidEmail(email) || !allowedRoles.includes(role) || password.length < 8) {
    res.status(422).json({ error: 'Nama, email, peran, atau password tidak valid (password minimal 8 karakter).' });
    return;
  }

  const creatingInlineClass = role === 'wali_kelas' && !kelasId && Boolean(newKelasNama);
  if (creatingInlineClass && !['A', 'B', 'C', 'D', 'E', 'F'].includes(newKelasFase)) {
    res.status(422).json({ error: 'Fase untuk kelas baru harus dipilih (A–F).' });
    return;
  }

  if (role === 'wali_kelas' && !kelasId && !creatingInlineClass) {
    res.status(422).json({ error: 'Wali kelas wajib memiliki penugasan kelas atau buat nama kelas baru.' });
    return;
  }

  if (creatingInlineClass) {
    const existingByName = db
      .prepare('SELECT id FROM kelas WHERE lower(trim(nama_kelas)) = ?')
      .get(newKelasNama.toLowerCase()) as { id: number } | undefined;
    if (existingByName) {
      kelasId = existingByName.id;
    }
  }

  if (kelasId) {
    const classRow = db.prepare('SELECT id FROM kelas WHERE id = ?').get(kelasId);
    if (!classRow) {
      res.status(422).json({ error: 'Kelas yang dipilih tidak ditemukan.' });
      return;
    }
  }

  if (role === 'wali_kelas' && kelasId) {
    const existingWali = db
      .prepare("SELECT id, name FROM users WHERE role = 'wali_kelas' AND kelas_id = ?")
      .get(kelasId) as { id: number; name: string } | undefined;
    if (existingWali) {
      res.status(409).json({
        error: `Kelas tersebut sudah memiliki akun wali kelas (${existingWali.name}). Pilih kelas lain atau buat kelas baru.`,
      });
      return;
    }
  }

  const dupEmail = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (dupEmail) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar pada akun lain.' });
    return;
  }

  const rawMapelIds = Array.isArray(req.body?.mapel_ids) ? req.body.mapel_ids : [];
  const rawKelasIds = Array.isArray(req.body?.kelas_ids) ? req.body.kelas_ids : [];
  const parsedMapelIds: number[] = Array.from(
    new Set(
      rawMapelIds
        .map((v: unknown) => validInt(v, 1))
        .filter((v: number | null): v is number => v !== null)
    )
  );
  const parsedKelasIds: number[] = Array.from(
    new Set(
      rawKelasIds
        .map((v: unknown) => validInt(v, 1))
        .filter((v: number | null): v is number => v !== null)
    )
  );

  let validGuruMapelIds: number[] = [];
  let validGuruKelasIds: number[] = [];
  if (role === 'guru_mapel' && parsedMapelIds.length > 0) {
    const mapelPlaceholders = parsedMapelIds.map(() => '?').join(',');
    validGuruMapelIds = (
      db
        .prepare(`SELECT id FROM mapels WHERE id IN (${mapelPlaceholders})`)
        .all(...parsedMapelIds) as { id: number }[]
    ).map((r) => r.id);

    if (parsedKelasIds.length > 0) {
      const kelasPlaceholders = parsedKelasIds.map(() => '?').join(',');
      validGuruKelasIds = (
        db
          .prepare(`SELECT id FROM kelas WHERE id IN (${kelasPlaceholders})`)
          .all(...parsedKelasIds) as { id: number }[]
      ).map((r) => r.id);
    } else {
      validGuruKelasIds = (
        db.prepare('SELECT id FROM kelas ORDER BY id ASC').all() as { id: number }[]
      ).map((r) => r.id);
    }
  }

  let newUserId = 0;
  let assignedClassName = '';
  let createdGuruAssignCount = 0;
  const tx = db.transaction(() => {
    if (role === 'wali_kelas' && !kelasId && creatingInlineClass) {
      const clsInfo = db
        .prepare('INSERT INTO kelas (nama_kelas, fase, wali_kelas, nip_wali) VALUES (?, ?, ?, ?)')
        .run(newKelasNama, newKelasFase, name, nip || '-');
      kelasId = Number(clsInfo.lastInsertRowid);
      assignedClassName = newKelasNama;
    }

    const info = db
      .prepare('INSERT INTO users (name, nip, email, password, role, kelas_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        name,
        nip,
        email,
        hashPassword(password),
        role,
        role === 'wali_kelas' ? kelasId : null
      );
    newUserId = Number(info.lastInsertRowid);
    if (role === 'wali_kelas' && kelasId) {
      db.prepare('UPDATE kelas SET wali_kelas = ?, nip_wali = ? WHERE id = ?').run(name, nip || '-', kelasId);
      const cls = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(kelasId) as { nama_kelas: string } | undefined;
      assignedClassName = cls?.nama_kelas || assignedClassName;
    }

    if (role === 'guru_mapel' && validGuruMapelIds.length > 0 && validGuruKelasIds.length > 0) {
      const insAssign = db.prepare(
        'INSERT OR IGNORE INTO guru_mapels (user_id, kelas_id, mapel_id) VALUES (?, ?, ?)'
      );
      for (const kId of validGuruKelasIds) {
        for (const mId of validGuruMapelIds) {
          const r = insAssign.run(newUserId, kId, mId);
          if (r.changes > 0) createdGuruAssignCount++;
        }
      }
    }
  });
  tx();

  recordAuditLog({
    req,
    user: req.user,
    action: 'user_create',
    category: 'akun',
    severity: 'penting',
    targetEntity: `${name} (${role})`,
    detail: `Membuat akun baru "${name}" (${email}) dengan peran ${role.replace('_', ' ')}${
      assignedClassName
        ? ` untuk Kelas ${assignedClassName}`
        : createdGuruAssignCount > 0
        ? ` dengan ${validGuruMapelIds.length} mapel di ${validGuruKelasIds.length} kelas (${createdGuruAssignCount} penugasan)`
        : ''
    }.`,
    metadata: {
      newUserId,
      email,
      role,
      kelasId: role === 'wali_kelas' ? kelasId : null,
      assignedClassName,
      mapelIds: validGuruMapelIds,
      kelasIds: validGuruKelasIds,
      createdGuruAssignCount,
    },
  });

  res.json({
    ok: true,
    message: assignedClassName
      ? `Akun wali kelas "${name}" untuk ${assignedClassName} berhasil ditambahkan!`
      : createdGuruAssignCount > 0
      ? `Akun guru "${name}" berhasil ditambahkan dengan ${validGuruMapelIds.length} mapel di ${validGuruKelasIds.length} kelas!`
      : 'Akun pengguna baru berhasil ditambahkan!',
  });
});

app.delete('/api/users/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID pengguna tidak valid.' });
    return;
  }
  if (id === req.user!.id) {
    res.status(422).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as AuthedUser | undefined;
  if (!target) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM guru_mapels WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM broadcast_reads WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    if (target.role === 'wali_kelas' && target.kelas_id) {
      db.prepare("UPDATE kelas SET wali_kelas = 'Belum Ditentukan', nip_wali = '-' WHERE id = ?").run(target.kelas_id);
    }
  });
  tx();
  recordAuditLog({
    req,
    user: req.user,
    action: 'user_delete',
    category: 'akun',
    severity: 'kritis',
    targetEntity: `${target.name} (${target.role})`,
    detail: `Menghapus akun pengguna "${target.name}" (${target.email}, peran ${target.role.replace('_', ' ')}) beserta sesi aktifnya.`,
    metadata: { deletedUserId: id, email: target.email, role: target.role },
  });
  res.json({ ok: true, message: 'Akun pengguna berhasil dihapus.' });
});

app.post('/api/guru-mapels', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const userId = validInt(req.body?.user_id);
  const singleKelasId = validInt(req.body?.kelas_id);
  const singleMapelId = validInt(req.body?.mapel_id);
  const rawKelasIds = Array.isArray(req.body?.kelas_ids)
    ? req.body.kelas_ids
    : singleKelasId
    ? [singleKelasId]
    : [];
  const rawMapelIds = Array.isArray(req.body?.mapel_ids)
    ? req.body.mapel_ids
    : singleMapelId
    ? [singleMapelId]
    : [];

  const kelasIds: number[] = Array.from(
    new Set(
      rawKelasIds
        .map((v: unknown) => validInt(v, 1))
        .filter((v: number | null): v is number => v !== null)
    )
  );
  const mapelIds: number[] = Array.from(
    new Set(
      rawMapelIds
        .map((v: unknown) => validInt(v, 1))
        .filter((v: number | null): v is number => v !== null)
    )
  );

  if (!userId || kelasIds.length === 0 || mapelIds.length === 0) {
    res.status(422).json({ error: 'Pilih guru, minimal satu kelas, dan minimal satu mata pelajaran.' });
    return;
  }

  const guruRow = db
    .prepare("SELECT id, name FROM users WHERE id = ? AND role = 'guru_mapel'")
    .get(userId) as { id: number; name: string } | undefined;
  if (!guruRow) {
    res.status(422).json({ error: 'Pengguna yang dipilih harus berstatus Guru Mata Pelajaran.' });
    return;
  }

  const kelasRows = db
    .prepare(`SELECT id, nama_kelas FROM kelas WHERE id IN (${kelasIds.map(() => '?').join(',')})`)
    .all(...kelasIds) as { id: number; nama_kelas: string }[];
  const mapelRows = db
    .prepare(`SELECT id, nama_mapel FROM mapels WHERE id IN (${mapelIds.map(() => '?').join(',')})`)
    .all(...mapelIds) as { id: number; nama_mapel: string }[];

  if (kelasRows.length === 0 || mapelRows.length === 0) {
    res.status(422).json({ error: 'Kelas atau mata pelajaran yang dipilih tidak ditemukan.' });
    return;
  }

  let addedCount = 0;
  const tx = db.transaction(() => {
    const checkDup = db.prepare(
      'SELECT id FROM guru_mapels WHERE user_id = ? AND kelas_id = ? AND mapel_id = ?'
    );
    const insStmt = db.prepare(
      'INSERT INTO guru_mapels (user_id, kelas_id, mapel_id) VALUES (?, ?, ?)'
    );
    for (const k of kelasRows) {
      for (const m of mapelRows) {
        if (!checkDup.get(userId, k.id, m.id)) {
          insStmt.run(userId, k.id, m.id);
          addedCount++;
        }
      }
    }
  });
  tx();

  if (addedCount > 0) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'plotting_create',
      category: 'akun',
      severity: 'info',
      targetEntity: `${guruRow.name} · ${kelasRows.length} Kelas`,
      detail: `Menugaskan ${guruRow.name} mengampu ${mapelRows.map((m) => m.nama_mapel).join(', ')} di ${kelasRows.map((k) => k.nama_kelas).join(', ')} (${addedCount} penugasan baru).`,
      metadata: { userId, kelasIds: kelasRows.map((k) => k.id), mapelIds: mapelRows.map((m) => m.id), addedCount },
    });
  }

  res.json({
    ok: true,
    addedCount,
    message:
      addedCount > 0
        ? `${addedCount} penugasan mengajar untuk ${guruRow.name} (${mapelRows.length} mapel di ${kelasRows.length} kelas) berhasil disimpan!`
        : 'Seluruh kombinasi kelas dan mata pelajaran tersebut sudah terdaftar untuk guru ini.',
  });
});

app.delete('/api/guru-mapels/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID penugasan tidak valid.' });
    return;
  }
  const existing = db
    .prepare(`
      SELECT gm.id, u.name as guru_name, k.nama_kelas, m.nama_mapel
      FROM guru_mapels gm
      LEFT JOIN users u ON gm.user_id = u.id
      LEFT JOIN kelas k ON gm.kelas_id = k.id
      LEFT JOIN mapels m ON gm.mapel_id = m.id
      WHERE gm.id = ?
    `)
    .get(id) as { id: number; guru_name?: string; nama_kelas?: string; nama_mapel?: string } | undefined;
  db.prepare('DELETE FROM guru_mapels WHERE id = ?').run(id);
  if (existing) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'plotting_delete',
      category: 'akun',
      severity: 'penting',
      targetEntity: `${existing.guru_name || 'Guru'} · ${existing.nama_kelas || ''}`,
      detail: `Mencabut penugasan mengajar ${existing.nama_mapel || 'Mapel'} (${existing.nama_kelas || '-'}) dari ${existing.guru_name || 'Guru'}.`,
      metadata: { assignmentId: id },
    });
  }
  res.json({ ok: true, message: 'Penugasan mengajar dihapus.' });
});

// E. MANAJEMEN KELAS & IMPORT SANTRI PER KELAS (ADMIN ONLY)
app.get('/api/kelas', requireAuth, requireRole(['admin']), (req: AuthedRequest, res: Response) => {
  const rawKelasList = db
    .prepare(`
      SELECT k.*, (SELECT COUNT(*) FROM santris s WHERE s.kelas_id = k.id) as jumlah_santri
      FROM kelas k
      ORDER BY k.id ASC
    `)
    .all() as any[];
  const kelasList = sortKelasNaturally(rawKelasList);

  const requestedKelas = validInt(req.query.kelas_id);
  const selKelas = requestedKelas ?? (kelasList[0]?.id ?? 0);
  const santris = selKelas
    ? db.prepare('SELECT * FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap').all(selKelas)
    : [];

  res.json({ kelasList, selectedKelasId: selKelas, santris });
});

app.post('/api/kelas', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const namaKelas = trimText(req.body?.nama_kelas, 60).toUpperCase();
  const fase = trimText(req.body?.fase, 5).toUpperCase();
  if (!namaKelas || !['A', 'B', 'C', 'D', 'E', 'F'].includes(fase)) {
    res.status(422).json({ error: 'Nama kelas dan fase wajib valid.' });
    return;
  }
  const dup = db
    .prepare('SELECT id FROM kelas WHERE lower(trim(nama_kelas)) = ?')
    .get(namaKelas.toLowerCase()) as { id: number } | undefined;
  if (dup) {
    res.status(409).json({ error: `Kelas "${namaKelas}" sudah terdaftar.` });
    return;
  }
  const info = db
    .prepare("INSERT INTO kelas (nama_kelas, fase, wali_kelas, nip_wali) VALUES (?, ?, 'Belum Ditentukan', '-')")
    .run(namaKelas, fase);
  const newId = Number(info.lastInsertRowid);
  const created = db.prepare('SELECT * FROM kelas WHERE id = ?').get(newId);
  recordAuditLog({
    req,
    user: req.user,
    action: 'kelas_create',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `Kelas ${namaKelas} (Fase ${fase})`,
    detail: `Menambahkan rombongan belajar baru Kelas ${namaKelas} pada Fase ${fase}.`,
    metadata: { kelasId: newId, namaKelas, fase },
  });
  res.json({ ok: true, id: newId, kelas: created, message: `Rombel ${namaKelas} berhasil ditambahkan!` });
});

app.post('/api/kelas/generate-paket', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const sekolah = getSekolah();
  const jenjangInput = trimText(req.body?.jenjang || sekolah?.jenjang || 'MTs', 20).toUpperCase();
  const defaults = getDefaultClassesForJenjang(jenjangInput);

  const existingRows = db.prepare('SELECT lower(trim(nama_kelas)) as nk FROM kelas').all() as { nk: string }[];
  const existingSet = new Set(existingRows.map((r) => r.nk));
  const insertStmt = db.prepare(
    "INSERT INTO kelas (nama_kelas, fase, wali_kelas, nip_wali) VALUES (?, ?, 'Belum Ditentukan', '-')"
  );

  const createdNames: string[] = [];
  const tx = db.transaction(() => {
    for (const item of defaults) {
      if (!existingSet.has(item.nama_kelas.toLowerCase())) {
        insertStmt.run(item.nama_kelas, item.fase);
        existingSet.add(item.nama_kelas.toLowerCase());
        createdNames.push(item.nama_kelas);
      }
    }
  });
  tx();

  if (createdNames.length > 0) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'kelas_create_batch',
      category: 'data_sinkron',
      severity: 'info',
      targetEntity: `Paket Kelas ${jenjangInput}`,
      detail: `Menambahkan ${createdNames.length} rombel paket ${jenjangInput}: ${createdNames.join(', ')}.`,
      metadata: { jenjang: jenjangInput, createdNames },
    });
  }

  res.json({
    ok: true,
    createdCount: createdNames.length,
    createdNames,
    message:
      createdNames.length > 0
        ? `Berhasil menambahkan ${createdNames.length} kelas baru (${createdNames.join(', ')}).`
        : `Semua kelas standar untuk paket ${jenjangInput} sudah tersedia.`,
  });
});

app.post('/api/santris', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const kelasId = validInt(req.body?.kelas_id);
  const nis = trimText(req.body?.nis, 120);
  const nisn = trimText(req.body?.nisn, 120);
  const nama = trimText(req.body?.nama_lengkap, 200).toUpperCase();
  const jk = trimText(req.body?.jenis_kelamin, 2).toUpperCase();
  const tempatLahir = trimText(req.body?.tempat_lahir, 120);
  const tanggalLahir = trimText(req.body?.tanggal_lahir, 20);
  const kamarAsrama = trimText(req.body?.kamar_asrama, 120);

  if (!kelasId || !nama || !['L', 'P'].includes(jk) || (tanggalLahir && !/^\d{4}-\d{2}-\d{2}$/.test(tanggalLahir))) {
    res.status(422).json({ error: 'Data santri tidak valid. Pastikan kelas, nama lengkap, dan jenis kelamin (L/P) terisi.' });
    return;
  }
  const classCheck = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { id: number; nama_kelas: string }
    | undefined;
  if (!classCheck) {
    res.status(422).json({ error: 'Kelas tujuan tidak ditemukan.' });
    return;
  }
  const dup = db
    .prepare("SELECT 1 FROM santris WHERE kelas_id = ? AND ((? <> '' AND nis = ?) OR (? <> '' AND nisn = ?)) LIMIT 1")
    .get(kelasId, nis, nis, nisn, nisn);
  if (dup) {
    res.status(409).json({ error: 'NIS atau NISN sudah terdaftar pada kelas ini.' });
    return;
  }

  const info = db
    .prepare(
      'INSERT INTO santris (kelas_id, nis, nisn, nama_lengkap, jenis_kelamin, tempat_lahir, tanggal_lahir, kamar_asrama) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(kelasId, nis, nisn, nama, jk, tempatLahir, tanggalLahir, kamarAsrama);

  recordAuditLog({
    req,
    user: req.user,
    action: 'santri_create',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `${nama} · Kelas ${classCheck.nama_kelas}`,
    detail: `Menambahkan santri ${nama} (NIS: ${nis || '-'}) ke Kelas ${classCheck.nama_kelas}.`,
    metadata: { santriId: Number(info.lastInsertRowid), kelasId, nis, nisn },
  });

  res.json({ ok: true, message: `Santri ${nama} berhasil ditambahkan.` });
});

app.delete('/api/santris/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID santri tidak valid.' });
    return;
  }
  const targetSantri = db
    .prepare('SELECT s.nama_lengkap, s.nis, k.nama_kelas FROM santris s LEFT JOIN kelas k ON s.kelas_id = k.id WHERE s.id = ?')
    .get(id) as { nama_lengkap: string; nis: string; nama_kelas?: string } | undefined;
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM nilai_detail_tps WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM nilais WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM nilai_ponpes WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM nilai_p5ra_dimensi WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM presensi_records WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM rapor_submissions WHERE santri_id = ?').run(id);
    db.prepare('DELETE FROM santris WHERE id = ?').run(id);
  });
  tx();
  if (targetSantri) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'santri_delete',
      category: 'data_sinkron',
      severity: 'kritis',
      targetEntity: `${targetSantri.nama_lengkap}${targetSantri.nama_kelas ? ` · Kelas ${targetSantri.nama_kelas}` : ''}`,
      detail: `Menghapus data santri ${targetSantri.nama_lengkap} (NIS: ${targetSantri.nis || '-'}) beserta seluruh nilai rapor & P5RA terkait.`,
      metadata: { deletedSantriId: id, nis: targetSantri.nis },
    });
  }
  res.json({ ok: true, message: 'Data santri berhasil dihapus.' });
});

app.post(
  '/api/santris/import',
  requireAuth,
  requireRole(['admin']),
  verifyCsrf,
  upload.single('file_csv'),
  (req: AuthedRequest, res: Response) => {
    const kelasId = validInt(req.body?.kelas_id);
    if (!kelasId) {
      res.status(422).json({ error: 'Kelas tujuan tidak valid.' });
      return;
    }
    const file = req.file;
    if (!file || !file.originalname.toLowerCase().endsWith('.csv') || file.size > 5 * 1024 * 1024) {
      res.status(422).json({ error: 'File CSV tidak valid atau melebihi 5 MB.' });
      return;
    }
    const classCheck = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
      | { id: number; nama_kelas: string }
      | undefined;
    if (!classCheck) {
      res.status(422).json({ error: 'Kelas tujuan tidak ditemukan.' });
      return;
    }

    const rawText = file.buffer.toString('utf-8').replace(/^\uFEFF/, '');
    const lines = rawText.split(/\r?\n/);
    if (lines.length === 0) {
      res.status(422).json({ error: 'File CSV kosong.' });
      return;
    }

    const header = parseCsvLine(lines[0]).map((v) => v.trim().toLowerCase());
    const expected = ['nis', 'nisn', 'nama_lengkap', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir', 'kamar_asrama'];
    if (header.length !== expected.length || expected.some((col, idx) => header[idx] !== col)) {
      res.status(422).json({ error: 'Header CSV tidak sesuai template. Unduh template terbaru terlebih dahulu.' });
      return;
    }

    let imported = 0;
    let skipped = 0;

    const tx = db.transaction(() => {
      const insertStmt = db.prepare(
        'INSERT INTO santris (kelas_id, nis, nisn, nama_lengkap, jenis_kelamin, tempat_lahir, tanggal_lahir, kamar_asrama) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      const dupStmt = db.prepare(
        "SELECT 1 FROM santris WHERE kelas_id = ? AND ((? <> '' AND nis = ?) OR (? <> '' AND nisn = ?)) LIMIT 1"
      );

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line || !line.trim()) continue;
        const data = parseCsvLine(line);
        if (data.length < 7) {
          skipped++;
          continue;
        }
        const nis = data[0].trim();
        const nisn = data[1].trim();
        const name = data[2].trim();
        const gender = data[3].trim().toUpperCase();
        const birthPlace = data[4].trim();
        const birthDate = data[5].trim();
        const kamar = data[6].trim();

        if (
          !name ||
          name.length > 600 ||
          !['L', 'P'].includes(gender) ||
          nis.length > 120 ||
          nisn.length > 120 ||
          (birthDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(birthDate))
        ) {
          skipped++;
          continue;
        }

        const dup = dupStmt.get(kelasId, nis, nis, nisn, nisn);
        if (dup) {
          skipped++;
          continue;
        }

        insertStmt.run(kelasId, nis, nisn, name.toUpperCase(), gender, birthPlace, birthDate, kamar);
        imported++;
      }
    });

    try {
      tx();
      recordAuditLog({
        req,
        user: req.user,
        action: 'santri_csv_import',
        category: 'data_sinkron',
        severity: 'penting',
        targetEntity: `Import CSV · Kelas ${classCheck.nama_kelas}`,
        detail: `Sinkronisasi impor massal CSV "${file.originalname}" ke Kelas ${classCheck.nama_kelas}: ${imported} santri masuk, ${skipped} dilewati.`,
        metadata: { kelasId, filename: file.originalname, imported, skipped },
      });
      res.json({
        ok: true,
        imported,
        skipped,
        message: `Import selesai: ${imported} santri berhasil, ${skipped} baris dilewati karena tidak valid atau duplikat.`,
      });
    } catch (err) {
      console.error('CSV import failed:', err);
      res.status(422).json({ error: 'Import dibatalkan karena terjadi kesalahan. Tidak ada data yang disimpan.' });
    }
  }
);

app.get('/api/template-csv', requireAuth, requireRole(['admin']), (_req: AuthedRequest, res: Response) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Template_Santri_Per_Kelas.csv"');
  res.send(
    [
      'nis,nisn,nama_lengkap,jenis_kelamin,tempat_lahir,tanggal_lahir,kamar_asrama',
      '2607001,0134567890,MUHAMMAD FATIH AL-GHAZALI,L,Semarang,2013-05-14,Asrama Abu Bakar 01',
      '2607002,0134567891,AISYAH HUMAIRA PUTRI,P,Demak,2013-08-20,Asrama Khadijah 02',
    ].join('\n') + '\n'
  );
});

// F. BANK CP, ATP & TP
app.get('/api/tp', requireAuth, requireRole(['admin', 'guru_mapel']), (req: AuthedRequest, res: Response) => {
  const mapels = db.prepare('SELECT * FROM mapels ORDER BY urutan').all() as any[];
  const selMapel = validInt(req.query.mapel_id) ?? (mapels[0]?.id ?? 1);
  let selFase = trimText(req.query.fase || 'D', 5).toUpperCase();
  if (!['A', 'B', 'C', 'D', 'E', 'F'].includes(selFase)) selFase = 'D';
  const tps = db
    .prepare('SELECT * FROM tujuan_pembelajarans WHERE mapel_id = ? AND fase = ? ORDER BY urutan_atp')
    .all(selMapel, selFase);
  res.json({ mapels, selectedMapelId: selMapel, selectedFase: selFase, tps });
});

app.post('/api/tp', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const mapelId = validInt(req.body?.mapel_id);
  const urutan = validInt(req.body?.urutan_atp);
  const fase = trimText(req.body?.fase, 5).toUpperCase();
  const kodeTp = trimText(req.body?.kode_tp, 30).toUpperCase();
  const elemenCp = trimText(req.body?.elemen_cp, 500);
  const desc = lcfirstTrimDesc(String(req.body?.deskripsi_tp ?? ''));

  if (!mapelId || !urutan || !['A', 'B', 'C', 'D', 'E', 'F'].includes(fase) || !kodeTp || !desc) {
    res.status(422).json({ error: 'Data TP tidak valid. Lengkapi seluruh kolom wajib.' });
    return;
  }

  db.prepare(
    'INSERT INTO tujuan_pembelajarans (mapel_id, fase, urutan_atp, kode_tp, elemen_cp, deskripsi_tp) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(mapelId, fase, urutan, kodeTp, elemenCp, desc);

  const mapelRow = db.prepare('SELECT nama_mapel FROM mapels WHERE id = ?').get(mapelId) as
    | { nama_mapel: string }
    | undefined;
  recordAuditLog({
    req,
    user: req.user,
    action: 'tp_create',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `${mapelRow?.nama_mapel || 'Mapel'} · Fase ${fase} (${kodeTp})`,
    detail: `Menambahkan Tujuan Pembelajaran ${kodeTp} (Fase ${fase}) pada mapel ${mapelRow?.nama_mapel || '#' + mapelId}.`,
    metadata: { mapelId, fase, kodeTp, urutan },
  });

  res.json({ ok: true, message: 'Tujuan Pembelajaran (TP) & ATP berhasil disimpan!' });
});

app.delete('/api/tp/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID TP tidak valid.' });
    return;
  }
  const existingTp = db
    .prepare('SELECT tp.kode_tp, tp.fase, m.nama_mapel FROM tujuan_pembelajarans tp LEFT JOIN mapels m ON tp.mapel_id = m.id WHERE tp.id = ?')
    .get(id) as { kode_tp: string; fase: string; nama_mapel?: string } | undefined;
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM nilai_detail_tps WHERE tp_id = ?').run(id);
    db.prepare('DELETE FROM tujuan_pembelajarans WHERE id = ?').run(id);
  });
  tx();
  if (existingTp) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'tp_delete',
      category: 'data_sinkron',
      severity: 'penting',
      targetEntity: `${existingTp.nama_mapel || 'Mapel'} · ${existingTp.kode_tp}`,
      detail: `Menghapus Tujuan Pembelajaran ${existingTp.kode_tp} (Fase ${existingTp.fase}) beserta skor detail TP terkait.`,
      metadata: { tpId: id, kodeTp: existingTp.kode_tp, fase: existingTp.fase },
    });
  }
  res.json({ ok: true, message: 'TP berhasil dihapus.' });
});

// G. INPUT NILAI BERBASIS TP/ATP (ADMIN & GURU MAPEL)
app.get('/api/input-nilai', requireAuth, requireRole(['admin', 'guru_mapel']), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasList =
    user.role === 'guru_mapel'
      ? (db
          .prepare('SELECT DISTINCT k.* FROM kelas k JOIN guru_mapels gm ON gm.kelas_id = k.id WHERE gm.user_id = ? ORDER BY k.nama_kelas')
          .all(user.id) as any[])
      : (db.prepare('SELECT * FROM kelas ORDER BY nama_kelas').all() as any[]);

  const reqKelas = validInt(req.query.kelas_id);
  const selKelas = kelasList.some((k) => k.id === reqKelas) ? reqKelas! : (kelasList[0]?.id ?? 0);
  const kelasObj = kelasList.find((k) => k.id === selKelas) || null;

  const mapels =
    user.role === 'guru_mapel'
      ? (db
          .prepare('SELECT DISTINCT m.* FROM mapels m JOIN guru_mapels gm ON gm.mapel_id = m.id WHERE gm.user_id = ? AND gm.kelas_id = ? ORDER BY m.urutan')
          .all(user.id, selKelas) as any[])
      : (db.prepare('SELECT * FROM mapels ORDER BY urutan').all() as any[]);

  const reqMapel = validInt(req.query.mapel_id);
  const selMapel = mapels.some((m) => m.id === reqMapel) ? reqMapel! : (mapels[0]?.id ?? 0);

  const tps =
    kelasObj && selMapel
      ? (db
          .prepare('SELECT * FROM tujuan_pembelajarans WHERE mapel_id = ? AND fase = ? ORDER BY urutan_atp')
          .all(selMapel, kelasObj.fase) as any[])
      : [];

  const santris = kelasObj
    ? (db.prepare('SELECT * FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap').all(selKelas) as any[])
    : [];

  const scoresMap: Record<number, Record<number, number | ''>> = {};
  const nilaisMap: Record<number, any> = {};

  if (kelasObj && selMapel && santris.length > 0) {
    for (const s of santris) {
      scoresMap[s.id] = {};
      for (const tp of tps) {
        const dt = db
          .prepare('SELECT skor_tp FROM nilai_detail_tps WHERE santri_id = ? AND tp_id = ?')
          .get(s.id, tp.id) as { skor_tp: number } | undefined;
        scoresMap[s.id][tp.id] = dt !== undefined ? dt.skor_tp : '';
      }
      const nRow = db
        .prepare('SELECT * FROM nilais WHERE santri_id = ? AND mapel_id = ?')
        .get(s.id, selMapel);
      if (nRow) nilaisMap[s.id] = nRow;
    }
  }

  const kkmRow =
    kelasObj && selMapel
      ? (db
          .prepare('SELECT kkm, pengayaan_min FROM kkm_settings WHERE kelas_id = ? AND mapel_id = ?')
          .get(selKelas, selMapel) as { kkm: number; pengayaan_min: number } | undefined)
      : undefined;

  res.json({
    kelasList,
    mapels,
    selectedKelasId: selKelas,
    selectedMapelId: selMapel,
    kelasObj,
    tps,
    santris,
    scoresMap,
    nilaisMap,
    kkm: kkmRow ? Number(kkmRow.kkm) : 75,
    pengayaanMin: kkmRow ? Number(kkmRow.pengayaan_min) : 90,
  });
});

app.put('/api/input-nilai/kkm', requireAuth, requireRole(['admin', 'guru_mapel']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  const mapelId = validInt(req.body?.mapel_id);
  const kkm = Number(req.body?.kkm);
  const pengayaanMin = Number(req.body?.pengayaan_min);

  if (
    !kelasId ||
    !mapelId ||
    !Number.isFinite(kkm) ||
    !Number.isFinite(pengayaanMin) ||
    kkm < 40 ||
    kkm > 95 ||
    pengayaanMin <= kkm ||
    pengayaanMin > 100
  ) {
    res.status(422).json({
      error: 'Nilai KKM (40–95) dan Batas Pengayaan (harus di atas KKM, maks 100) tidak valid.',
    });
    return;
  }

  if (user.role === 'guru_mapel') {
    const check = db
      .prepare('SELECT 1 FROM guru_mapels WHERE user_id = ? AND kelas_id = ? AND mapel_id = ?')
      .get(user.id, kelasId, mapelId);
    if (!check) {
      res.status(403).json({ error: 'Anda tidak ditugaskan mengajar kelas dan mata pelajaran ini.' });
      return;
    }
  }

  const kelasData = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { nama_kelas: string }
    | undefined;
  const mapelData = db.prepare('SELECT nama_mapel FROM mapels WHERE id = ?').get(mapelId) as
    | { nama_mapel: string }
    | undefined;
  if (!kelasData || !mapelData) {
    res.status(404).json({ error: 'Kelas atau mata pelajaran tidak ditemukan.' });
    return;
  }

  db.prepare(`
    INSERT INTO kkm_settings (kelas_id, mapel_id, kkm, pengayaan_min, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(kelas_id, mapel_id) DO UPDATE SET
      kkm = excluded.kkm,
      pengayaan_min = excluded.pengayaan_min,
      updated_by = excluded.updated_by,
      updated_at = CURRENT_TIMESTAMP
  `).run(kelasId, mapelId, kkm, pengayaanMin, user.id);

  recordAuditLog({
    req,
    user,
    action: 'kkm_update',
    category: 'nilai',
    severity: 'info',
    targetEntity: `KKM · Kelas ${kelasData.nama_kelas} · ${mapelData.nama_mapel}`,
    detail: `Menetapkan KKM ${kkm} dan Batas Pengayaan ${pengayaanMin} untuk ${mapelData.nama_mapel} Kelas ${kelasData.nama_kelas}.`,
    metadata: { kelasId, mapelId, kkm, pengayaanMin },
  });

  res.json({
    ok: true,
    kkm,
    pengayaanMin,
    message: `KKM (${kkm}) dan Batas Pengayaan (${pengayaanMin}) berhasil disimpan!`,
  });
});

app.post('/api/input-nilai', requireAuth, requireRole(['admin', 'guru_mapel']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  const mapelId = validInt(req.body?.mapel_id);
  const postedScores = req.body?.skor_tp;

  if (!kelasId || !mapelId || typeof postedScores !== 'object' || postedScores === null) {
    res.status(422).json({ error: 'Kelas, mata pelajaran, atau struktur nilai tidak valid.' });
    return;
  }

  if (user.role === 'guru_mapel') {
    const check = db
      .prepare('SELECT 1 FROM guru_mapels WHERE user_id = ? AND kelas_id = ? AND mapel_id = ?')
      .get(user.id, kelasId, mapelId);
    if (!check) {
      res.status(403).json({ error: 'Anda tidak ditugaskan mengajar kelas dan mata pelajaran ini.' });
      return;
    }
  }

  const kelasData = db.prepare('SELECT nama_kelas, fase FROM kelas WHERE id = ?').get(kelasId) as
    | { nama_kelas: string; fase: string }
    | undefined;
  if (!kelasData) {
    res.status(422).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }
  const mapelData = db.prepare('SELECT nama_mapel FROM mapels WHERE id = ?').get(mapelId) as
    | { nama_mapel: string }
    | undefined;

  const tpRows = db
    .prepare('SELECT id, deskripsi_tp FROM tujuan_pembelajarans WHERE mapel_id = ? AND fase = ?')
    .all(mapelId, kelasData.fase) as { id: number; deskripsi_tp: string }[];
  const tpMap: Record<number, string> = {};
  for (const r of tpRows) tpMap[r.id] = r.deskripsi_tp;

  const entries = Object.entries(postedScores);
  if (entries.length > 1000) {
    res.status(422).json({ error: 'Jumlah data nilai melebihi batas.' });
    return;
  }

  let updatedSantriCount = 0;
  let clearedSantriCount = 0;
  let scoreTotal = 0;

  const tx = db.transaction(() => {
    const santriStmt = db.prepare('SELECT nama_lengkap FROM santris WHERE id = ? AND kelas_id = ?');
    const delDetailStmt = db.prepare('DELETE FROM nilai_detail_tps WHERE santri_id = ? AND tp_id = ?');
    const upsertDetailStmt = db.prepare(
      'INSERT INTO nilai_detail_tps (santri_id, tp_id, skor_tp) VALUES (?, ?, ?) ON CONFLICT(santri_id, tp_id) DO UPDATE SET skor_tp = excluded.skor_tp'
    );
    const upsertNilaiStmt = db.prepare(`
      INSERT INTO nilais (santri_id, mapel_id, nilai_akhir, deskripsi_tercapai, deskripsi_bimbingan)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(santri_id, mapel_id) DO UPDATE SET
        nilai_akhir = excluded.nilai_akhir,
        deskripsi_tercapai = excluded.deskripsi_tercapai,
        deskripsi_bimbingan = excluded.deskripsi_bimbingan
    `);
    const delNilaiStmt = db.prepare('DELETE FROM nilais WHERE santri_id = ? AND mapel_id = ?');

    for (const [santriIdKey, scores] of entries) {
      const santriId = validInt(santriIdKey);
      if (!santriId || typeof scores !== 'object' || scores === null) continue;
      const santri = santriStmt.get(santriId, kelasId) as { nama_lengkap: string } | undefined;
      if (!santri) continue;

      const validScores: { tpId: number; num: number }[] = [];
      for (const [tpIdKey, rawVal] of Object.entries(scores as Record<string, unknown>)) {
        const tpId = validInt(tpIdKey);
        if (!tpId || !tpMap[tpId]) continue;

        if (rawVal === '' || rawVal === null || rawVal === undefined) {
          delDetailStmt.run(santriId, tpId);
          continue;
        }
        const num = Number(rawVal);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          throw new Error('Nilai harus berupa angka 0 sampai 100.');
        }
        validScores.push({ tpId, num });
        upsertDetailStmt.run(santriId, tpId, num);
      }

      if (validScores.length > 0) {
        const sum = validScores.reduce((acc, item) => acc + item.num, 0);
        const nilaiAkhir = Math.round(sum / validScores.length);

        const sortedDesc = [...validScores].sort((a, b) => b.num - a.num);
        const sortedAsc = [...validScores].sort((a, b) => a.num - b.num);
        const maxTp = sortedDesc[0];
        const minTp = sortedAsc[0];

        const kkmSetting = db
          .prepare('SELECT kkm FROM kkm_settings WHERE kelas_id = ? AND mapel_id = ?')
          .get(kelasId, mapelId) as { kkm: number } | undefined;
        const activeKkm =
          Number.isFinite(Number(req.body?.kkm)) && Number(req.body?.kkm) >= 40 && Number(req.body?.kkm) <= 95
            ? Number(req.body?.kkm)
            : kkmSetting
            ? Number(kkmSetting.kkm)
            : 75;

        const descBaik = `Ananda ${santri.nama_lengkap} menunjukkan capaian terbaik pada ${tpMap[maxTp.tpId]}.`;
        const descBimbingan =
          maxTp.tpId !== minTp.tpId && minTp.num < activeKkm
            ? `Ananda ${santri.nama_lengkap} perlu pendampingan lebih lanjut dalam ${tpMap[minTp.tpId]}.`
            : maxTp.tpId !== minTp.tpId
            ? `Ananda ${santri.nama_lengkap} juga telah menguasai kompetensi dalam ${tpMap[minTp.tpId]}.`
            : '';

        upsertNilaiStmt.run(santriId, mapelId, nilaiAkhir, descBaik, descBimbingan);
        updatedSantriCount++;
        scoreTotal += nilaiAkhir;
      } else {
        delNilaiStmt.run(santriId, mapelId);
        clearedSantriCount++;
      }
    }
  });

  try {
    tx();
    const avgSaved = updatedSantriCount > 0 ? Number((scoreTotal / updatedSantriCount).toFixed(1)) : null;
    recordAuditLog({
      req,
      user,
      action: 'nilai_tp_update',
      category: 'nilai',
      severity: 'penting',
      targetEntity: `Kelas ${kelasData.nama_kelas} · ${mapelData?.nama_mapel || 'Mapel'}`,
      detail: `Memperbarui nilai TP mata pelajaran ${mapelData?.nama_mapel || '#' + mapelId} di Kelas ${kelasData.nama_kelas} (${updatedSantriCount} santri dinilai${avgSaved !== null ? `, rata-rata ${avgSaved}` : ''}${clearedSantriCount > 0 ? `, ${clearedSantriCount} dikosongkan` : ''}).`,
      metadata: {
        kelasId,
        kelas: kelasData.nama_kelas,
        mapelId,
        mapel: mapelData?.nama_mapel || '',
        updatedSantriCount,
        clearedSantriCount,
        rataRata: avgSaved,
      },
    });
    res.json({
      ok: true,
      message:
        'Nilai TP & Deskripsi Capaian Rapor berhasil disimpan dan otomatis masuk ke Beranda Wali Kelas!',
    });
  } catch (err: any) {
    res.status(422).json({ error: err?.message || 'Nilai gagal disimpan. Silakan periksa data.' });
  }
});

function parseEkskulLainnyaJson(raw: unknown): { nama: string; predikat: string; deskripsi: string }[] {
  if (Array.isArray(raw)) {
    return raw
      .slice(0, 10)
      .map((item: any) => ({
        nama: trimText(item?.nama, 80),
        predikat: trimText(item?.predikat || 'Baik', 40),
        deskripsi: trimText(item?.deskripsi, 400),
      }))
      .filter((it) => it.nama.length > 0);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parseEkskulLainnyaJson(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

// H. KEPESANTRENAN: TAHFIDZ, ADAB, UBUDIYAH, ABSENSI, EKSTRAKURIKULER & KOKURIKULER/P5RA
app.get('/api/ponpes-wali', requireAuth, requireRole(['admin', 'wali_kelas']), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasList =
    user.role === 'wali_kelas' && user.kelas_id
      ? (db.prepare('SELECT * FROM kelas WHERE id = ?').all(user.kelas_id) as any[])
      : (db.prepare('SELECT * FROM kelas ORDER BY nama_kelas').all() as any[]);

  const reqKelas = validInt(req.query.kelas_id);
  const selKelas = kelasList.some((k) => k.id === reqKelas) ? reqKelas! : (kelasList[0]?.id ?? 0);

  const santris = selKelas
    ? (db.prepare('SELECT * FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap').all(selKelas) as any[])
    : [];

  const ponpesMap: Record<number, any> = {};
  const p5raDimensiMap: Record<number, any[]> = {};
  const kokurikulerMap: Record<number, any[]> = {};
  let p5raHeader = {
    p5ra_tema: 'Kearifan Lokal & Hidup Berkelanjutan',
    p5ra_judul: 'Pesantren Hijau Berbasis Ekoteologi',
    p5ra_nilai_rahmatan: "Ta'addub & Qudwah",
  };
  let foundHeader = false;

  const dimensiStmt = db.prepare(
    'SELECT * FROM nilai_p5ra_dimensi WHERE santri_id = ? ORDER BY urutan ASC, id ASC'
  );
  const kokurikulerStmt = db.prepare(
    'SELECT * FROM kokurikuler_kegiatan WHERE santri_id = ? ORDER BY urutan ASC, id ASC'
  );

  for (const s of santris) {
    const np = db.prepare('SELECT * FROM nilai_ponpes WHERE santri_id = ?').get(s.id) as any;
    if (np) {
      ponpesMap[s.id] = {
        ...np,
        ekskul_lainnya: parseEkskulLainnyaJson(np.ekskul_lainnya),
      };
      if (!foundHeader && np.p5ra_tema) {
        p5raHeader = {
          p5ra_tema: np.p5ra_tema,
          p5ra_judul: np.p5ra_judul,
          p5ra_nilai_rahmatan: np.p5ra_nilai_rahmatan,
        };
        foundHeader = true;
      }
    }
    p5raDimensiMap[s.id] = dimensiStmt.all(s.id);
    kokurikulerMap[s.id] = kokurikulerStmt.all(s.id);
  }

  const rekapAll = computeRekapAlurNilai(user);
  const rekapAlurNilai = selKelas
    ? rekapAll.rekapAlurNilai.filter((item) => item.kelasId === selKelas)
    : [];
  const rekapKelas = selKelas
    ? rekapAll.rekapAlurKelas.find((k) => k.kelasId === selKelas) || null
    : null;

  const presensiSummaryMap = getPresensiSummaryMapForSantris(santris.map((s) => s.id));
  const presensiAutoMap: Record<
    number,
    { hadir: number; sakit: number; izin: number; alpha: number; total: number; persen: number }
  > = {};
  for (const [sid, val] of presensiSummaryMap.entries()) {
    presensiAutoMap[sid] = val;
    // Pastikan tampilan ponpesMap selalu sinkron dengan absensi riil jika tersedia
    if (val.total > 0 && ponpesMap[sid]) {
      ponpesMap[sid] = {
        ...ponpesMap[sid],
        sakit: val.sakit,
        izin: val.izin,
        alpha: val.alpha,
      };
    }
  }

  res.json({
    kelasList: sortKelasNaturally(kelasList),
    selectedKelasId: selKelas,
    santris,
    ponpesMap,
    presensiAutoMap,
    p5raDimensiMap,
    kokurikulerMap,
    p5raHeader,
    rekapAlurNilai,
    rekapKelas,
  });
});

app.post('/api/ponpes-wali', requireAuth, requireRole(['admin', 'wali_kelas']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  if (!kelasId) {
    res.status(422).json({ error: 'Kelas tidak valid.' });
    return;
  }
  if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
    res.status(403).json({ error: 'Anda hanya dapat mengisi data kelas perwalian.' });
    return;
  }
  const classExists = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { id: number; nama_kelas: string }
    | undefined;
  if (!classExists) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }

  const p5raTema = trimText(req.body?.p5ra_tema, 200);
  const p5raJudul = trimText(req.body?.p5ra_judul, 250);
  const p5raNilaiRahmatan = trimText(req.body?.p5ra_nilai_rahmatan, 200);
  const ponpesRows = req.body?.ponpes;

  if (typeof ponpesRows !== 'object' || ponpesRows === null || Object.keys(ponpesRows).length > 1000) {
    res.status(422).json({ error: 'Data kepesantrenan tidak valid.' });
    return;
  }

  let updatedCount = 0;

  const tx = db.transaction(() => {
    const belongsStmt = db.prepare('SELECT 1 FROM santris WHERE id = ? AND kelas_id = ?');
    const upsertStmt = db.prepare(`
      INSERT INTO nilai_ponpes
        (santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah, sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan, pramuka_predikat, pramuka_deskripsi, ekskul_lainnya)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(santri_id) DO UPDATE SET
        capaian_tahfidz = excluded.capaian_tahfidz,
        predikat_tahfidz = excluded.predikat_tahfidz,
        akhlak_asrama = excluded.akhlak_asrama,
        ibadah_ubudiyah = excluded.ibadah_ubudiyah,
        sakit = excluded.sakit,
        izin = excluded.izin,
        alpha = excluded.alpha,
        catatan = excluded.catatan,
        p5ra_tema = excluded.p5ra_tema,
        p5ra_judul = excluded.p5ra_judul,
        p5ra_nilai_rahmatan = excluded.p5ra_nilai_rahmatan,
        p5ra_predikat = excluded.p5ra_predikat,
        p5ra_catatan = excluded.p5ra_catatan,
        pramuka_predikat = excluded.pramuka_predikat,
        pramuka_deskripsi = excluded.pramuka_deskripsi,
        ekskul_lainnya = excluded.ekskul_lainnya
    `);

    const autoPresensiMap = getPresensiSummaryMapForSantris(
      Object.keys(ponpesRows as Record<string, any>)
        .map((k) => validInt(k))
        .filter((id): id is number => id !== null)
    );

    for (const [santriIdKey, d] of Object.entries(ponpesRows as Record<string, any>)) {
      const santriId = validInt(santriIdKey);
      if (!santriId || typeof d !== 'object' || d === null) continue;
      if (!belongsStmt.get(santriId, kelasId)) continue;

      const realPresensi = autoPresensiMap.get(santriId);
      // Jika sudah ada catatan absensi harian digital, gunakan angka riil otomatis (anti-manipulasi)
      const sakit = realPresensi && realPresensi.total > 0 ? realPresensi.sakit : Number(d.sakit ?? 0);
      const izin = realPresensi && realPresensi.total > 0 ? realPresensi.izin : Number(d.izin ?? 0);
      const alpha = realPresensi && realPresensi.total > 0 ? realPresensi.alpha : Number(d.alpha ?? 0);
      for (const att of [sakit, izin, alpha]) {
        if (!Number.isInteger(att) || att < 0 || att > 365) {
          throw new Error('Jumlah absensi harus bilangan bulat 0 sampai 365.');
        }
      }

      const cleanedEkskulLainnya = parseEkskulLainnyaJson(d.ekskul_lainnya);

      upsertStmt.run(
        santriId,
        trimText(d.capaian_tahfidz, 200),
        trimText(d.predikat_tahfidz, 50),
        trimText(d.akhlak_asrama, 50),
        trimText(d.ibadah_ubudiyah, 50),
        sakit,
        izin,
        alpha,
        trimText(d.catatan, 500),
        p5raTema,
        p5raJudul,
        p5raNilaiRahmatan,
        trimText(d.p5ra_predikat, 20),
        trimText(d.p5ra_catatan, 500),
        trimText(d.pramuka_predikat, 50),
        trimText(d.pramuka_deskripsi, 500),
        JSON.stringify(cleanedEkskulLainnya)
      );
      updatedCount++;
    }
  });

  try {
    tx();
    recordAuditLog({
      req,
      user,
      action: 'nilai_ponpes_update',
      category: 'nilai',
      severity: 'penting',
      targetEntity: `Kepesantrenan · Kelas ${classExists.nama_kelas}`,
      detail: `Memperbarui data Tahfidz, Ekstrakurikuler, Absensi & Kokurikuler untuk ${updatedCount} santri di Kelas ${classExists.nama_kelas}.`,
      metadata: { kelasId, kelas: classExists.nama_kelas, updatedCount, p5raJudul },
    });
    res.json({ ok: true, message: 'Data Tahfidz, Ekstrakurikuler, Absensi & Kokurikuler berhasil disimpan!' });
  } catch (err: any) {
    res.status(422).json({ error: err?.message || 'Data kepesantrenan gagal disimpan.' });
  }
});

// Simpan pelaporan progres dimensi P5RA mendalam per santri
app.put(
  '/api/ponpes-wali/dimensi/:santriId',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const santriId = validInt(req.params.santriId);
    if (!santriId) {
      res.status(422).json({ error: 'ID santri tidak valid.' });
      return;
    }

    const santri = db.prepare('SELECT id, kelas_id, nama_lengkap FROM santris WHERE id = ?').get(santriId) as
      | { id: number; kelas_id: number; nama_lengkap: string }
      | undefined;
    if (!santri) {
      res.status(404).json({ error: 'Data santri tidak ditemukan.' });
      return;
    }
    if (user.role === 'wali_kelas' && user.kelas_id !== santri.kelas_id) {
      res.status(403).json({ error: 'Anda hanya dapat mengisi progres P5RA kelas perwalian.' });
      return;
    }

    const items = req.body?.dimensiList;
    if (!Array.isArray(items) || items.length > 20) {
      res.status(422).json({ error: 'Daftar dimensi P5RA tidak valid (maksimal 20 dimensi).' });
      return;
    }

    const validPredikats = ['MB', 'SB', 'BSH', 'SAB'];
    const cleaned: {
      dimensi: string;
      elemen: string;
      sub_elemen: string;
      nilai_rahmatan: string;
      capaian: string;
      deskripsi_progres: string;
      urutan: number;
    }[] = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const dimensi = trimText(it.dimensi, 160);
      const elemen = trimText(it.elemen, 160);
      const subElemen = trimText(it.sub_elemen, 200);
      const nilaiRahmatan = trimText(it.nilai_rahmatan, 120);
      const capaian = trimText(it.capaian, 10).toUpperCase();
      const deskripsiProgres = trimText(it.deskripsi_progres, 1000);

      if (!dimensi || !subElemen || !validPredikats.includes(capaian) || !deskripsiProgres) {
        res.status(422).json({
          error: `Baris dimensi #${i + 1} belum lengkap. Pastikan dimensi, sub-elemen, capaian (MB/SB/BSH/SAB), dan deskripsi progres terisi.`,
        });
        return;
      }
      cleaned.push({
        dimensi,
        elemen,
        sub_elemen: subElemen,
        nilai_rahmatan: nilaiRahmatan || "Ta'addub",
        capaian,
        deskripsi_progres: deskripsiProgres,
        urutan: i + 1,
      });
    }

    const syncOverall = Boolean(req.body?.sync_overall);
    const overallPredikat = trimText(req.body?.p5ra_predikat, 10).toUpperCase();
    const overallCatatan = trimText(req.body?.p5ra_catatan, 500);
    const p5raTema = trimText(req.body?.p5ra_tema, 200);
    const p5raJudul = trimText(req.body?.p5ra_judul, 250);
    const p5raNilaiRahmatan = trimText(req.body?.p5ra_nilai_rahmatan, 200);

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM nilai_p5ra_dimensi WHERE santri_id = ?').run(santriId);
      const insertStmt = db.prepare(`
        INSERT INTO nilai_p5ra_dimensi (santri_id, dimensi, elemen, sub_elemen, nilai_rahmatan, capaian, deskripsi_progres, urutan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of cleaned) {
        insertStmt.run(
          santriId,
          row.dimensi,
          row.elemen,
          row.sub_elemen,
          row.nilai_rahmatan,
          row.capaian,
          row.deskripsi_progres,
          row.urutan
        );
      }

      if (syncOverall && validPredikats.includes(overallPredikat)) {
        const existing = db.prepare('SELECT id FROM nilai_ponpes WHERE santri_id = ?').get(santriId);
        if (existing) {
          db.prepare(`
            UPDATE nilai_ponpes
            SET p5ra_predikat = ?,
                p5ra_catatan = CASE WHEN ? <> '' THEN ? ELSE p5ra_catatan END,
                p5ra_tema = CASE WHEN ? <> '' THEN ? ELSE p5ra_tema END,
                p5ra_judul = CASE WHEN ? <> '' THEN ? ELSE p5ra_judul END,
                p5ra_nilai_rahmatan = CASE WHEN ? <> '' THEN ? ELSE p5ra_nilai_rahmatan END
            WHERE santri_id = ?
          `).run(
            overallPredikat,
            overallCatatan,
            overallCatatan,
            p5raTema,
            p5raTema,
            p5raJudul,
            p5raJudul,
            p5raNilaiRahmatan,
            p5raNilaiRahmatan,
            santriId
          );
        } else {
          db.prepare(`
            INSERT INTO nilai_ponpes
              (santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah, sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan)
            VALUES (?, 'Juz 30', 'Mumtaz', 'Sangat Baik', 'Sangat Baik', 0, 0, 0, 'Pertahankan prestasi dan hafalan.', ?, ?, ?, ?, ?)
          `).run(
            santriId,
            p5raTema || 'Kearifan Lokal & Hidup Berkelanjutan',
            p5raJudul || 'Pesantren Hijau Berbasis Ekoteologi',
            p5raNilaiRahmatan || "Ta'addub & Qudwah",
            overallPredikat,
            overallCatatan || 'Ananda menunjukkan perkembangan karakter yang baik selama projek P5RA berlangsung.'
          );
        }
      }
    });

    tx();
    recordAuditLog({
      req,
      user,
      action: 'p5ra_dimensi_update',
      category: 'nilai',
      severity: 'info',
      targetEntity: `P5RA · ${santri.nama_lengkap}`,
      detail: `Memperbarui ${cleaned.length} dimensi progres P5RA untuk santri ${santri.nama_lengkap}${syncOverall && overallPredikat ? ` (predikat keseluruhan: ${overallPredikat})` : ''}.`,
      metadata: { santriId, jumlahDimensi: cleaned.length, syncOverall, overallPredikat },
    });
    res.json({
      ok: true,
      message: `Progres ${cleaned.length} dimensi P5RA untuk ${santri.nama_lengkap} berhasil disimpan!`,
    });
  }
);

// Terapkan struktur dimensi P5RA ke seluruh santri di kelas yang belum memiliki dimensi
app.post(
  '/api/ponpes-wali/dimensi-template',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasId = validInt(req.body?.kelas_id);
    const templateList = req.body?.dimensiList;
    if (!kelasId || !Array.isArray(templateList) || templateList.length === 0 || templateList.length > 20) {
      res.status(422).json({ error: 'Kelas dan daftar template dimensi P5RA wajib valid.' });
      return;
    }
    if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
      res.status(403).json({ error: 'Anda hanya dapat mengelola kelas perwalian Anda.' });
      return;
    }

    const kelasInfo = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
      | { nama_kelas: string }
      | undefined;
    const santris = db
      .prepare('SELECT id, nama_lengkap FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap')
      .all(kelasId) as { id: number; nama_lengkap: string }[];

    let appliedCount = 0;
    const tx = db.transaction(() => {
      const countStmt = db.prepare('SELECT COUNT(*) as c FROM nilai_p5ra_dimensi WHERE santri_id = ?');
      const insertStmt = db.prepare(`
        INSERT INTO nilai_p5ra_dimensi (santri_id, dimensi, elemen, sub_elemen, nilai_rahmatan, capaian, deskripsi_progres, urutan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const s of santris) {
        const existingCount = (countStmt.get(s.id) as { c: number }).c;
        if (existingCount > 0) continue;

        templateList.forEach((it: any, idx: number) => {
          const dimensi = trimText(it.dimensi, 160);
          const elemen = trimText(it.elemen, 160);
          const subElemen = trimText(it.sub_elemen, 200);
          const nilaiRahmatan = trimText(it.nilai_rahmatan, 120) || "Ta'addub";
          if (!dimensi || !subElemen) return;
          const defaultDesc = `Ananda ${s.nama_lengkap} berkembang sesuai harapan dalam ${subElemen.toLowerCase()} dengan mengamalkan nilai ${nilaiRahmatan}.`;
          insertStmt.run(s.id, dimensi, elemen, subElemen, nilaiRahmatan, 'BSH', defaultDesc, idx + 1);
        });
        appliedCount++;
      }
    });

    tx();
    if (appliedCount > 0) {
      recordAuditLog({
        req,
        user,
        action: 'p5ra_dimensi_sync',
        category: 'data_sinkron',
        severity: 'penting',
        targetEntity: `Template P5RA · Kelas ${kelasInfo?.nama_kelas || kelasId}`,
        detail: `Menyinkronkan struktur ${templateList.length} dimensi P5RA ke ${appliedCount} santri pada Kelas ${kelasInfo?.nama_kelas || kelasId}.`,
        metadata: { kelasId, appliedCount, dimensiCount: templateList.length },
      });
    }
    res.json({
      ok: true,
      appliedCount,
      message:
        appliedCount > 0
          ? `Struktur dimensi P5RA berhasil diterapkan ke ${appliedCount} santri pada kelas ini.`
          : 'Seluruh santri pada kelas ini sudah memiliki catatan dimensi P5RA.',
    });
  }
);

// Simpan daftar kegiatan Kokurikuler (multi-kegiatan & 8 Dimensi Profil Lulusan) per santri
app.put(
  '/api/ponpes-wali/kokurikuler/:santriId',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const santriId = validInt(req.params.santriId);
    if (!santriId) {
      res.status(422).json({ error: 'ID santri tidak valid.' });
      return;
    }

    const santri = db.prepare('SELECT id, kelas_id, nama_lengkap FROM santris WHERE id = ?').get(santriId) as
      | { id: number; kelas_id: number; nama_lengkap: string }
      | undefined;
    if (!santri) {
      res.status(404).json({ error: 'Data santri tidak ditemukan.' });
      return;
    }
    if (user.role === 'wali_kelas' && user.kelas_id !== santri.kelas_id) {
      res.status(403).json({ error: 'Anda hanya dapat mengisi kegiatan kokurikuler kelas perwalian.' });
      return;
    }

    const items = req.body?.kegiatanList;
    if (!Array.isArray(items) || items.length > 15) {
      res.status(422).json({ error: 'Daftar kegiatan kokurikuler tidak valid (maksimal 15 kegiatan).' });
      return;
    }

    const validPredikats = ['MB', 'SB', 'BSH', 'SAB'];
    const cleaned: {
      jenis: string;
      judul: string;
      dimensi_profil: string;
      capaian: string;
      deskripsi: string;
      urutan: number;
    }[] = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const jenis = trimText(it.jenis || 'Projek Lintas Disiplin / P5RA', 120);
      const judul = trimText(it.judul, 200);
      const dimensiProfil = trimText(it.dimensi_profil, 160);
      const capaian = trimText(it.capaian || 'BSH', 10).toUpperCase();
      const deskripsi = trimText(it.deskripsi, 1000);

      if (!judul || !dimensiProfil || !validPredikats.includes(capaian) || !deskripsi) {
        res.status(422).json({
          error: `Kegiatan kokurikuler #${i + 1} belum lengkap. Pastikan judul kegiatan, dimensi profil lulusan, capaian (MB/SB/BSH/SAB), dan deskripsi terisi.`,
        });
        return;
      }
      cleaned.push({
        jenis,
        judul,
        dimensi_profil: dimensiProfil,
        capaian,
        deskripsi,
        urutan: i + 1,
      });
    }

    const tx = db.transaction(() => {
      db.prepare('DELETE FROM kokurikuler_kegiatan WHERE santri_id = ?').run(santriId);
      const insStmt = db.prepare(`
        INSERT INTO kokurikuler_kegiatan (santri_id, jenis, judul, dimensi_profil, capaian, deskripsi, urutan)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const row of cleaned) {
        insStmt.run(
          santriId,
          row.jenis,
          row.judul,
          row.dimensi_profil,
          row.capaian,
          row.deskripsi,
          row.urutan
        );
      }
    });
    tx();

    recordAuditLog({
      req,
      user,
      action: 'kokurikuler_update',
      category: 'nilai',
      severity: 'info',
      targetEntity: `Kokurikuler · ${santri.nama_lengkap}`,
      detail: `Memperbarui ${cleaned.length} kegiatan kokurikuler untuk santri ${santri.nama_lengkap}.`,
      metadata: { santriId, jumlahKegiatan: cleaned.length },
    });

    res.json({
      ok: true,
      message: `${cleaned.length} kegiatan kokurikuler untuk ${santri.nama_lengkap} berhasil disimpan!`,
    });
  }
);

// Terapkan template kegiatan Kokurikuler ke seluruh santri kelas yang belum memiliki daftar kokurikuler
app.post(
  '/api/ponpes-wali/kokurikuler-template',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasId = validInt(req.body?.kelas_id);
    const templateList = req.body?.kegiatanList;
    if (!kelasId || !Array.isArray(templateList) || templateList.length === 0 || templateList.length > 15) {
      res.status(422).json({ error: 'Kelas dan daftar template kegiatan kokurikuler wajib valid.' });
      return;
    }
    if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
      res.status(403).json({ error: 'Anda hanya dapat mengelola kelas perwalian Anda.' });
      return;
    }

    const kelasInfo = db.prepare('SELECT nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
      | { nama_kelas: string }
      | undefined;
    const santris = db
      .prepare('SELECT id, nama_lengkap FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap')
      .all(kelasId) as { id: number; nama_lengkap: string }[];

    const validPredikats = ['MB', 'SB', 'BSH', 'SAB'];
    let appliedCount = 0;

    const tx = db.transaction(() => {
      const countStmt = db.prepare('SELECT COUNT(*) as c FROM kokurikuler_kegiatan WHERE santri_id = ?');
      const insStmt = db.prepare(`
        INSERT INTO kokurikuler_kegiatan (santri_id, jenis, judul, dimensi_profil, capaian, deskripsi, urutan)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of santris) {
        const existing = (countStmt.get(s.id) as { c: number }).c;
        if (existing > 0) continue;
        templateList.forEach((tpl: any, idx: number) => {
          const jenis = trimText(tpl?.jenis || 'Projek Lintas Disiplin / P5RA', 120);
          const judul = trimText(tpl?.judul, 200);
          const dimensi = trimText(tpl?.dimensi_profil || 'Kolaborasi', 160);
          const capaianRaw = trimText(tpl?.capaian || 'BSH', 10).toUpperCase();
          const capaian = validPredikats.includes(capaianRaw) ? capaianRaw : 'BSH';
          const rawDesc = trimText(tpl?.deskripsi, 1000);
          const deskripsi =
            rawDesc ||
            `Ananda ${s.nama_lengkap} berpartisipasi aktif dan menunjukkan capaian berkembang sesuai harapan dalam kegiatan kokurikuler ${judul} pada dimensi ${dimensi}.`;
          if (!judul) return;
          insStmt.run(s.id, jenis, judul, dimensi, capaian, deskripsi, idx + 1);
        });
        appliedCount++;
      }
    });
    tx();

    res.json({
      ok: true,
      appliedCount,
      message:
        appliedCount > 0
          ? `Template kokurikuler berhasil diterapkan ke ${appliedCount} santri di Kelas ${kelasInfo?.nama_kelas || ''}.`
          : 'Seluruh santri di kelas ini sudah memiliki catatan kegiatan kokurikuler.',
    });
  }
);

// I. PENGATURAN PROFIL SEKOLAH & BACKUP DATABASE
app.put('/api/sekolah', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const sekolah = getSekolah();
  if (!sekolah) {
    res.status(404).json({ error: 'Data sekolah belum diinstal.' });
    return;
  }

  const namaMadrasah = trimText(req.body?.nama_madrasah, 200).toUpperCase();
  const npsn = trimText(req.body?.npsn, 16);
  const semester = trimText(req.body?.semester, 20);
  const tanggalRapor = trimText(req.body?.tanggal_rapor, 20);
  const tahunAjaran = trimText(req.body?.tahun_ajaran, 20);
  const tampilkanPredikatRapor =
    req.body?.tampilkan_predikat_rapor === undefined
      ? Number(sekolah.tampilkan_predikat_rapor ?? 1)
      : req.body.tampilkan_predikat_rapor
      ? 1
      : 0;

  if (
    !namaMadrasah ||
    !tahunAjaran ||
    !/^[0-9]{8}$/.test(npsn) ||
    !['Ganjil', 'Genap'].includes(semester) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalRapor)
  ) {
    res.status(422).json({ error: 'NPSN (8 digit), semester, atau tanggal rapor tidak valid.' });
    return;
  }

  db.prepare(`
    UPDATE sekolah
    SET nama_madrasah = ?, npsn = ?, nsm = ?, alamat = ?, kabupaten_kota = ?, provinsi = ?,
        kepala_madrasah = ?, nip_kepala = ?, tahun_ajaran = ?, semester = ?, tanggal_rapor = ?,
        tampilkan_predikat_rapor = ?
    WHERE id = ?
  `).run(
    namaMadrasah,
    npsn,
    trimText(req.body?.nsm, 30),
    trimText(req.body?.alamat, 500),
    trimText(req.body?.kabupaten_kota, 100),
    trimText(req.body?.provinsi, 100),
    trimText(req.body?.kepala_madrasah, 150),
    trimText(req.body?.nip_kepala, 50),
    tahunAjaran,
    semester,
    tanggalRapor,
    tampilkanPredikatRapor,
    sekolah.id
  );

  recordAuditLog({
    req,
    user: req.user,
    action: 'sekolah_update',
    category: 'sistem',
    severity: 'penting',
    targetEntity: `${namaMadrasah} (NPSN ${npsn})`,
    detail: `Memperbarui profil satuan pendidikan, Kepala Madrasah, periode TA ${tahunAjaran} Semester ${semester}, serta opsi kolom predikat rapor (${tampilkanPredikatRapor ? 'Tampil' : 'Sembunyi'}).`,
    metadata: {
      namaMadrasah,
      npsn,
      tahunAjaran,
      semester,
      tanggalRapor,
      tampilkanPredikatRapor,
    },
  });

  const updated = getSekolah();
  res.json({ ok: true, sekolah: updated, message: 'Profil Sekolah & Format Rapor berhasil diperbarui!' });
});

app.post(
  '/api/sekolah/logo',
  requireAuth,
  requireRole(['admin']),
  verifyCsrf,
  upload.single('logo'),
  (req: AuthedRequest, res: Response) => {
    const sekolah = getSekolah();
    if (!sekolah) {
      res.status(404).json({ error: 'Data sekolah belum diinstal.' });
      return;
    }

    const file = (req as AuthedRequest & { file?: Express.Multer.File }).file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(422).json({ error: 'Pilih berkas gambar logo sekolah terlebih dahulu.' });
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      res.status(422).json({ error: 'Ukuran logo maksimal 1,5 MB.' });
      return;
    }

    const allowedMimes = new Set([
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/svg+xml',
    ]);
    const mime = file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
    if (!allowedMimes.has(file.mimetype)) {
      res.status(422).json({ error: 'Format logo harus PNG, JPG, WebP, atau SVG.' });
      return;
    }

    // Validasi ringan keamanan SVG (tolak tag script/event handler)
    if (mime === 'image/svg+xml') {
      const svgText = file.buffer.toString('utf8');
      if (/<script|on\w+\s*=|javascript:/i.test(svgText)) {
        res.status(422).json({ error: 'Berkas SVG tidak valid atau mengandung skrip.' });
        return;
      }
    }

    const dataUrl = `data:${mime};base64,${file.buffer.toString('base64')}`;
    db.prepare('UPDATE sekolah SET logo_url = ? WHERE id = ?').run(dataUrl, sekolah.id);

    recordAuditLog({
      req,
      user: req.user,
      action: 'sekolah_logo_update',
      category: 'sistem',
      severity: 'info',
      targetEntity: sekolah.nama_madrasah,
      detail: `Mengunggah logo sekolah baru (${mime}, ${Math.round(file.size / 1024)} KB) untuk tampilan beranda dan kop rapor.`,
      metadata: { mime, sizeBytes: file.size },
    });

    const updated = getSekolah();
    res.json({
      ok: true,
      sekolah: updated,
      message: 'Logo sekolah berhasil diunggah dan langsung diterapkan pada kop rapor.',
    });
  }
);

app.delete(
  '/api/sekolah/logo',
  requireAuth,
  requireRole(['admin']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const sekolah = getSekolah();
    if (!sekolah) {
      res.status(404).json({ error: 'Data sekolah belum diinstal.' });
      return;
    }

    db.prepare("UPDATE sekolah SET logo_url = '' WHERE id = ?").run(sekolah.id);

    recordAuditLog({
      req,
      user: req.user,
      action: 'sekolah_logo_update',
      category: 'sistem',
      severity: 'info',
      targetEntity: sekolah.nama_madrasah,
      detail: 'Menghapus logo sekolah (kembali ke placeholder kop rapor standar).',
    });

    const updated = getSekolah();
    res.json({
      ok: true,
      sekolah: updated,
      message: 'Logo sekolah berhasil dihapus.',
    });
  }
);

app.get('/api/backup-db', requireAuth, requireRole(['admin']), (req: AuthedRequest, res: Response) => {
  const sekolah = getSekolah();
  db.pragma('wal_checkpoint(FULL)');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const filename = `Backup_eRapor_${sekolah?.npsn || 'sekolah'}_${stamp}.sqlite`;
  recordAuditLog({
    req,
    user: req.user,
    action: 'db_backup_download',
    category: 'data_sinkron',
    severity: 'penting',
    targetEntity: filename,
    detail: `Mengunduh arsip backup database SQLite (${filename}).`,
    metadata: { filename },
  });
  if (dbFile === ':memory:' || !fs.existsSync(dbFile)) {
    res.status(503).json({ error: 'Arsip file database tidak tersedia pada mode penyimpanan sementara.' });
    return;
  }
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  fs.createReadStream(dbFile).pipe(res);
});

// I2. LOG AKTIVITAS & AUDIT KEAMANAN (ADMIN ONLY)
function normalizeAuditCategory(action: string, storedCategory: string | null): AuditCategory {
  const valid: AuditCategory[] = ['keamanan', 'nilai', 'akun', 'data_sinkron', 'komunikasi', 'sistem'];
  if (storedCategory && valid.includes(storedCategory as AuditCategory) && !(storedCategory === 'sistem' && (action === 'login' || action === 'broadcast_send'))) {
    return storedCategory as AuditCategory;
  }
  if (action.startsWith('login') || action === 'logout') return 'keamanan';
  if (action.startsWith('nilai') || action.startsWith('p5ra_dimensi_update')) return 'nilai';
  if (action.startsWith('user_') || action.startsWith('plotting_')) return 'akun';
  if (action.startsWith('broadcast_')) return 'komunikasi';
  if (
    action.startsWith('santri_') ||
    action.startsWith('kelas_') ||
    action.startsWith('tp_') ||
    action.includes('backup') ||
    action.includes('sync')
  ) {
    return 'data_sinkron';
  }
  return 'sistem';
}

function buildAuditFilterQuery(query: Request['query']) {
  const conditions: string[] = [];
  const params: any[] = [];

  const category = trimText(query.category, 30);
  if (category && category !== 'semua') {
    if (category === 'keamanan') {
      conditions.push("(a.category = 'keamanan' OR a.action IN ('login', 'logout', 'login_failed', 'login_blocked'))");
    } else if (category === 'komunikasi') {
      conditions.push("(a.category = 'komunikasi' OR a.action LIKE 'broadcast_%')");
    } else {
      conditions.push('a.category = ?');
      params.push(category);
    }
  }

  const severity = trimText(query.severity, 20);
  if (severity && ['info', 'penting', 'kritis'].includes(severity)) {
    conditions.push('a.severity = ?');
    params.push(severity);
  }

  const actorIdRaw = trimText(query.actor_id, 30);
  if (actorIdRaw === 'system') {
    conditions.push('a.user_id IS NULL');
  } else {
    const actorId = validInt(actorIdRaw);
    if (actorId) {
      conditions.push('a.user_id = ?');
      params.push(actorId);
    }
  }

  const dateFrom = trimText(query.date_from, 20);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    conditions.push('date(a.created_at) >= date(?)');
    params.push(dateFrom);
  }

  const dateTo = trimText(query.date_to, 20);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    conditions.push('date(a.created_at) <= date(?)');
    params.push(dateTo);
  }

  const q = trimText(query.q, 120);
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    conditions.push(
      "(lower(COALESCE(a.actor_name, u.name, 'Sistem')) LIKE ? OR lower(a.action) LIKE ? OR lower(COALESCE(a.target_entity, '')) LIKE ? OR lower(COALESCE(a.detail, '')) LIKE ? OR lower(COALESCE(a.ip_address, '')) LIKE ?)"
    );
    params.push(like, like, like, like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereSql, params };
}

function mapAuditRow(row: any) {
  let parsedMeta: Record<string, unknown> | null = null;
  if (row.metadata) {
    try {
      parsedMeta = JSON.parse(row.metadata);
    } catch {
      parsedMeta = null;
    }
  }
  return {
    id: Number(row.id),
    user_id: row.user_id ? Number(row.user_id) : null,
    actor_name: row.actor_name || row.user_name || 'Sistem',
    actor_role: row.actor_role && row.actor_role !== 'system' ? row.actor_role : row.user_role || 'system',
    action: row.action,
    category: normalizeAuditCategory(row.action, row.category),
    severity: (['info', 'penting', 'kritis'].includes(row.severity) ? row.severity : 'info') as AuditSeverity,
    target_entity: row.target_entity || '',
    detail: row.detail || '',
    ip_address: row.ip_address || '',
    metadata: parsedMeta,
    created_at: row.created_at,
  };
}

app.get('/api/activity-logs', requireAuth, requireRole(['admin']), (req: AuthedRequest, res: Response) => {
  const limit = Math.min(Math.max(validInt(req.query.limit) ?? 50, 10), 200);
  const offset = Math.max(validInt(req.query.offset, 0) ?? 0, 0);

  const { whereSql, params } = buildAuditFilterQuery(req.query);

  const totalRow = db
    .prepare(`SELECT COUNT(*) as c FROM activity_logs a LEFT JOIN users u ON a.user_id = u.id ${whereSql}`)
    .get(...params) as { c: number };

  const rows = db
    .prepare(`
      SELECT a.*, u.name as user_name, u.role as user_role
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ${whereSql}
      ORDER BY a.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as any[];

  const summary = {
    totalAll: (db.prepare('SELECT COUNT(*) as c FROM activity_logs').get() as { c: number }).c,
    todayCount: (
      db.prepare("SELECT COUNT(*) as c FROM activity_logs WHERE date(created_at) = date('now')").get() as {
        c: number;
      }
    ).c,
    nilaiChangesCount: (
      db.prepare("SELECT COUNT(*) as c FROM activity_logs WHERE category = 'nilai'").get() as { c: number }
    ).c,
    akunChangesCount: (
      db.prepare("SELECT COUNT(*) as c FROM activity_logs WHERE category = 'akun'").get() as { c: number }
    ).c,
    keamananAlertsCount: (
      db
        .prepare("SELECT COUNT(*) as c FROM activity_logs WHERE severity = 'kritis' OR action IN ('login_failed', 'login_blocked')")
        .get() as { c: number }
    ).c,
    sinkronCount: (
      db.prepare("SELECT COUNT(*) as c FROM activity_logs WHERE category = 'data_sinkron'").get() as { c: number }
    ).c,
  };

  const actors = db
    .prepare(`
      SELECT DISTINCT
        a.user_id,
        COALESCE(NULLIF(a.actor_name, ''), u.name, 'Sistem') as actor_name,
        COALESCE(NULLIF(a.actor_role, 'system'), u.role, 'system') as actor_role
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY actor_name ASC
    `)
    .all();

  res.json({
    logs: rows.map(mapAuditRow),
    total: Number(totalRow.c),
    limit,
    offset,
    summary,
    actors,
  });
});

app.get('/api/activity-logs/export', requireAuth, requireRole(['admin']), (req: AuthedRequest, res: Response) => {
  const { whereSql, params } = buildAuditFilterQuery(req.query);
  const rows = db
    .prepare(`
      SELECT a.*, u.name as user_name, u.role as user_role
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ${whereSql}
      ORDER BY a.id DESC
      LIMIT 2000
    `)
    .all(...params) as any[];

  const mapped = rows.map(mapAuditRow);
  const csvEscape = (val: unknown) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const header = ['ID', 'Waktu (UTC)', 'Pengguna', 'Peran', 'Kategori', 'Tingkat', 'Kode Aksi', 'Entitas Target', 'Detail', 'Alamat IP'];
  const csvLines = [
    header.join(','),
    ...mapped.map((r) =>
      [
        r.id,
        r.created_at,
        r.actor_name,
        r.actor_role,
        r.category,
        r.severity,
        r.action,
        r.target_entity,
        r.detail,
        r.ip_address,
      ]
        .map(csvEscape)
        .join(',')
    ),
  ];

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `Audit_Log_eRapor_${stamp}.csv`;

  recordAuditLog({
    req,
    user: req.user,
    action: 'audit_log_export',
    category: 'keamanan',
    severity: 'info',
    targetEntity: filename,
    detail: `Mengekspor ${mapped.length} baris log aktivitas ke file CSV (${filename}).`,
    metadata: { exportedRows: mapped.length, filename },
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('\uFEFF' + csvLines.join('\n') + '\n');
});

// I3. PRESENSI HARIAN BERBASIS QR CODE (ADMIN & WALI KELAS + CHECK-IN PUBLIK BERBASIS TOKEN)
const PRESENSI_SESI_ALLOWED = ['Harian Pagi', 'KBM Siang', 'Halaqah Tahfidz', 'Shalat Berjamaah'];

function todayIsoDate(): string {
  const now = new Date();
  const offsetMs = 7 * 60 * 60 * 1000; // WIB default
  return new Date(now.getTime() + offsetMs).toISOString().slice(0, 10);
}

function generatePresensiShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`;
}

app.get('/api/presensi', requireAuth, requireRole(['admin', 'wali_kelas', 'guru_mapel']), (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasList = getAllowedPresensiKelasForUser(user);

  const reqKelas = validInt(req.query.kelas_id);
  const selKelas = kelasList.some((k) => k.id === reqKelas) ? reqKelas! : (kelasList[0]?.id ?? 0);

  const rawTanggal = trimText(req.query.tanggal, 20);
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(rawTanggal) ? rawTanggal : todayIsoDate();

  const rawSesi = trimText(req.query.sesi, 50);
  const sesi = PRESENSI_SESI_ALLOWED.includes(rawSesi) ? rawSesi : PRESENSI_SESI_ALLOWED[0];

  const nowEpoch = Math.floor(Date.now() / 1000);

  const activeSession = selKelas
    ? (db
        .prepare(`
          SELECT ps.*, k.nama_kelas, u.name as creator_name,
            (SELECT COUNT(*) FROM presensi_records pr WHERE pr.session_id = ps.id AND pr.metode = 'qr') as scan_count
          FROM presensi_sessions ps
          JOIN kelas k ON ps.kelas_id = k.id
          LEFT JOIN users u ON ps.created_by = u.id
          WHERE ps.kelas_id = ? AND ps.tanggal = ? AND ps.sesi = ? AND ps.is_active = 1 AND ps.expires_at > ?
          ORDER BY ps.id DESC
          LIMIT 1
        `)
        .get(selKelas, tanggal, sesi, nowEpoch) as any) || null
    : null;

  const santris = selKelas
    ? (db.prepare('SELECT * FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap').all(selKelas) as any[])
    : [];

  const recordRows = selKelas
    ? (db
        .prepare('SELECT * FROM presensi_records WHERE kelas_id = ? AND tanggal = ? AND sesi = ?')
        .all(selKelas, tanggal, sesi) as any[])
    : [];

  const recordsMap: Record<number, any> = {};
  let hadir = 0;
  let hadirQr = 0;
  let sakit = 0;
  let izin = 0;
  let alpha = 0;

  for (const r of recordRows) {
    recordsMap[Number(r.santri_id)] = r;
    if (r.status === 'H') {
      hadir++;
      if (r.metode === 'qr') hadirQr++;
    } else if (r.status === 'S') {
      sakit++;
    } else if (r.status === 'I') {
      izin++;
    } else if (r.status === 'A') {
      alpha++;
    }
  }

  const recentSessions = selKelas
    ? (db
        .prepare(`
          SELECT ps.*, k.nama_kelas, u.name as creator_name,
            (SELECT COUNT(*) FROM presensi_records pr WHERE pr.session_id = ps.id AND pr.metode = 'qr') as scan_count
          FROM presensi_sessions ps
          JOIN kelas k ON ps.kelas_id = k.id
          LEFT JOIN users u ON ps.created_by = u.id
          WHERE ps.kelas_id = ?
          ORDER BY ps.id DESC
          LIMIT 6
        `)
        .all(selKelas) as any[])
    : [];

  res.json({
    kelasList,
    selectedKelasId: selKelas,
    tanggal,
    sesi,
    activeSession,
    santris,
    recordsMap,
    summary: {
      totalSantri: santris.length,
      hadir,
      hadirQr,
      sakit,
      izin,
      alpha,
      belumTercatat: Math.max(0, santris.length - (hadir + sakit + izin + alpha)),
    },
    recentSessions,
  });
});

app.post('/api/presensi/session', requireAuth, requireRole(['admin', 'wali_kelas', 'guru_mapel']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  const rawTanggal = trimText(req.body?.tanggal, 20);
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(rawTanggal) ? rawTanggal : todayIsoDate();
  const rawSesi = trimText(req.body?.sesi, 50);
  const sesi = PRESENSI_SESI_ALLOWED.includes(rawSesi) ? rawSesi : PRESENSI_SESI_ALLOWED[0];
  const durationMinutes = Math.min(Math.max(validInt(req.body?.duration_minutes) ?? 30, 5), 240);

  if (!kelasId) {
    res.status(422).json({ error: 'Kelas wajib dipilih.' });
    return;
  }
  if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
    res.status(403).json({ error: 'Anda hanya dapat membuat QR presensi untuk kelas perwalian Anda.' });
    return;
  }

  const kelasRow = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { id: number; nama_kelas: string }
    | undefined;
  if (!kelasRow) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }

  const token = crypto.randomBytes(16).toString('hex');
  const shortCode = generatePresensiShortCode();
  const expiresAt = Math.floor(Date.now() / 1000) + durationMinutes * 60;

  let sessionId = 0;
  const tx = db.transaction(() => {
    db.prepare(
      'UPDATE presensi_sessions SET is_active = 0 WHERE kelas_id = ? AND tanggal = ? AND sesi = ? AND is_active = 1'
    ).run(kelasId, tanggal, sesi);
    const info = db
      .prepare(`
        INSERT INTO presensi_sessions (token, short_code, kelas_id, tanggal, sesi, created_by, expires_at, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `)
      .run(token, shortCode, kelasId, tanggal, sesi, user.id, expiresAt);
    sessionId = Number(info.lastInsertRowid);
  });
  tx();

  const created = db
    .prepare(`
      SELECT ps.*, k.nama_kelas, u.name as creator_name, 0 as scan_count
      FROM presensi_sessions ps
      JOIN kelas k ON ps.kelas_id = k.id
      LEFT JOIN users u ON ps.created_by = u.id
      WHERE ps.id = ?
    `)
    .get(sessionId);

  recordAuditLog({
    req,
    user,
    action: 'presensi_qr_create',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `QR Presensi · Kelas ${kelasRow.nama_kelas}`,
    detail: `Membuat QR Code presensi harian Kelas ${kelasRow.nama_kelas} (${tanggal}, sesi ${sesi}, kode ${shortCode}, berlaku ${durationMinutes} menit).`,
    metadata: { sessionId, kelasId, tanggal, sesi, shortCode, durationMinutes },
  });

  res.json({
    ok: true,
    session: created,
    message: `QR Code presensi unik (Kode ${shortCode}) berhasil dibuat untuk Kelas ${kelasRow.nama_kelas}!`,
  });
});

app.post('/api/presensi/session/:id/close', requireAuth, requireRole(['admin', 'wali_kelas', 'guru_mapel']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID sesi QR tidak valid.' });
    return;
  }
  const session = db
    .prepare('SELECT ps.*, k.nama_kelas FROM presensi_sessions ps JOIN kelas k ON ps.kelas_id = k.id WHERE ps.id = ?')
    .get(id) as any;
  if (!session) {
    res.status(404).json({ error: 'Sesi QR presensi tidak ditemukan.' });
    return;
  }
  if (req.user!.role === 'wali_kelas' && req.user!.kelas_id !== Number(session.kelas_id)) {
    res.status(403).json({ error: 'Anda tidak memiliki akses untuk menutup sesi QR kelas lain.' });
    return;
  }

  db.prepare('UPDATE presensi_sessions SET is_active = 0 WHERE id = ?').run(id);
  recordAuditLog({
    req,
    user: req.user,
    action: 'presensi_qr_close',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `QR Presensi · Kelas ${session.nama_kelas}`,
    detail: `Menutup sesi QR presensi ${session.short_code} untuk Kelas ${session.nama_kelas} (${session.tanggal}, ${session.sesi}).`,
    metadata: { sessionId: id, shortCode: session.short_code },
  });

  res.json({ ok: true, message: 'Sesi QR presensi telah ditutup.' });
});

app.post('/api/presensi/records', requireAuth, requireRole(['admin', 'wali_kelas', 'guru_mapel']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  const rawTanggal = trimText(req.body?.tanggal, 20);
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(rawTanggal) ? rawTanggal : todayIsoDate();
  const rawSesi = trimText(req.body?.sesi, 50);
  const sesi = PRESENSI_SESI_ALLOWED.includes(rawSesi) ? rawSesi : PRESENSI_SESI_ALLOWED[0];
  const entries = req.body?.records;

  if (!kelasId || !Array.isArray(entries) || entries.length === 0 || entries.length > 500) {
    res.status(422).json({ error: 'Data presensi tidak valid.' });
    return;
  }
  if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
    res.status(403).json({ error: 'Anda hanya dapat mengubah presensi kelas perwalian Anda.' });
    return;
  }

  const kelasRow = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { id: number; nama_kelas: string }
    | undefined;
  if (!kelasRow) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }

  const allowedStatuses = ['H', 'S', 'I', 'A'];
  let savedCount = 0;
  const savedSantriIds: number[] = [];

  const tx = db.transaction(() => {
    const belongsStmt = db.prepare('SELECT 1 FROM santris WHERE id = ? AND kelas_id = ?');
    const upsertStmt = db.prepare(`
      INSERT INTO presensi_records (kelas_id, santri_id, tanggal, sesi, status, metode, keterangan, recorded_at)
      VALUES (?, ?, ?, ?, ?, 'manual', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(santri_id, tanggal, sesi) DO UPDATE SET
        status = excluded.status,
        keterangan = excluded.keterangan,
        metode = CASE WHEN excluded.status = 'H' AND presensi_records.metode = 'qr' AND presensi_records.status = 'H' THEN 'qr' ELSE 'manual' END,
        recorded_at = CURRENT_TIMESTAMP
    `);

    for (const item of entries) {
      const santriId = validInt(item?.santri_id);
      const status = trimText(item?.status, 5).toUpperCase();
      const keterangan = trimText(item?.keterangan, 200);
      if (!santriId || !allowedStatuses.includes(status)) continue;
      if (!belongsStmt.get(santriId, kelasId)) continue;
      upsertStmt.run(kelasId, santriId, tanggal, sesi, status, keterangan);
      savedSantriIds.push(santriId);
      savedCount++;
    }
  });
  tx();

  // Sinkronisasi otomatis ke rekap kehadiran Rapor (nilai_ponpes) setiap kali absensi disimpan
  syncPresensiToNilaiPonpes(savedSantriIds);

  recordAuditLog({
    req,
    user,
    action: 'presensi_manual_update',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `Presensi · Kelas ${kelasRow.nama_kelas}`,
    detail: `Menyimpan presensi ${savedCount} santri di Kelas ${kelasRow.nama_kelas} (${tanggal}, ${sesi}) dan otomatis tersinkron ke Rapor.`,
    metadata: { kelasId, tanggal, sesi, savedCount },
  });

  res.json({
    ok: true,
    savedCount,
    message: `Presensi ${savedCount} santri berhasil disimpan & otomatis tersinkron ke rekap Rapor.`,
  });
});

// REKAPITULASI PRESENSI BULANAN (MODUL WALI KELAS, GURU & ADMIN)
app.get(
  '/api/presensi/rekap-bulanan',
  requireAuth,
  requireRole(['admin', 'wali_kelas', 'guru_mapel']),
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const kelasList = getAllowedPresensiKelasForUser(user);
    const reqKelas = validInt(req.query.kelas_id);
    const selKelas = kelasList.some((k) => k.id === reqKelas) ? reqKelas! : (kelasList[0]?.id ?? 0);
    const rawBulan = trimText(req.query.bulan, 10);
    const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayIsoDate().slice(0, 7);

    if (!selKelas) {
      res.json({
        kelasList,
        selectedKelasId: 0,
        bulan,
        namaBulan: formatMonthLabelID(bulan),
        activeDates: [],
        summary: {
          totalSantri: 0,
          hariAktifBulan: 0,
          totalHadir: 0,
          totalSakit: 0,
          totalIzin: 0,
          totalAlpha: 0,
          rataPersenKehadiran: null,
          santriPerluPerhatian: 0,
        },
        students: [],
      });
      return;
    }

    const recap = computeMonthlyPresensiRecap(selKelas, bulan);
    res.json({
      kelasList,
      selectedKelasId: selKelas,
      ...recap,
    });
  }
);

// TREN KEHADIRAN BULANAN UNTUK GRAFIK INTERAKTIF DASHBOARD WALI KELAS & ADMIN
app.get(
  '/api/presensi/trend-bulanan',
  requireAuth,
  requireRole(['admin', 'wali_kelas']),
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const reqKelas = validInt(req.query.kelas_id, 1);
    const reqMonths = validInt(req.query.months, 6) === 12 ? 12 : 6;
    const trend = computeMonthlyAttendanceTrend(user, reqKelas, reqMonths);
    res.json(trend);
  }
);

app.get(
  '/api/presensi/rekap-bulanan/export',
  requireAuth,
  requireRole(['admin', 'wali_kelas', 'guru_mapel']),
  (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const sekolah = getSekolah();
    const kelasList = getAllowedPresensiKelasForUser(user);
    const reqKelas = validInt(req.query.kelas_id);
    const selKelas = kelasList.some((k) => k.id === reqKelas) ? reqKelas! : (kelasList[0]?.id ?? 0);
    const rawBulan = trimText(req.query.bulan, 10);
    const bulan = /^\d{4}-\d{2}$/.test(rawBulan) ? rawBulan : todayIsoDate().slice(0, 7);
    const rawFormat = String(req.query.format || 'xlsx').toLowerCase().trim();
    const format: 'xlsx' | 'csv' = rawFormat === 'csv' ? 'csv' : 'xlsx';

    if (!selKelas) {
      res.status(422).json({ error: 'Kelas belum tersedia untuk diekspor.' });
      return;
    }

    const recap = computeMonthlyPresensiRecap(selKelas, bulan);
    const kelasNama = recap.kelas?.nama_kelas || `Kelas_${selKelas}`;
    const safeKelas = String(kelasNama).replace(/[^A-Za-z0-9_-]/g, '_');
    const filename = `Rekap_Presensi_${safeKelas}_${bulan}.${format}`;

    const headers: string[] = [
      'No',
      'NIS',
      'Nama Lengkap Santri',
      ...recap.activeDates.map((d) => d.slice(8, 10)),
      'Hadir (Bulan)',
      'Sakit (Bulan)',
      'Izin (Bulan)',
      'Alpha (Bulan)',
      'Kehadiran Bulan (%)',
      'Total Hadir Semester',
      'Total Sakit Semester',
      'Total Izin Semester',
      'Total Alpha Semester',
      'Kehadiran Semester (%)',
    ];

    const rows: (string | number)[][] = recap.students.map((st, idx) => [
      idx + 1,
      st.nis || '',
      st.namaLengkap,
      ...recap.activeDates.map((d) => st.dailyMap[d] || '-'),
      st.hadir,
      st.sakit,
      st.izin,
      st.alpha,
      st.persenKehadiran !== null ? `${st.persenKehadiran}%` : '-',
      st.semHadir,
      st.semSakit,
      st.semIzin,
      st.semAlpha,
      st.semPersen !== null ? `${st.semPersen}%` : '-',
    ]);

    recordAuditLog({
      req,
      user,
      action: 'export_presensi_bulanan',
      category: 'data_sinkron',
      severity: 'info',
      targetEntity: filename,
      detail: `Mengekspor rekap presensi bulanan Kelas ${kelasNama} (${recap.namaBulan}) ke format ${format.toUpperCase()}.`,
      metadata: { kelasId: selKelas, bulan, format, filename },
    });

    if (format === 'csv') {
      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((r) => r.map(escapeCsvCell).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(Buffer.from('\uFEFF' + csvLines.join('\r\n'), 'utf8'));
      return;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      [`REKAPITULASI PRESENSI BULANAN — ${sekolah?.nama_madrasah || 'e-Rapor 2025.2'}`],
      [`Kelas: ${kelasNama} | Bulan: ${recap.namaBulan} | Tahun Pelajaran: ${sekolah?.tahun_ajaran || '-'} (${sekolah?.semester || '-'})`],
      [`Keterangan: H = Hadir, S = Sakit, I = Izin, A = Alpha (Tersinkron Otomatis ke Rapor & Admin)`],
      [],
      headers,
      ...rows,
    ]);
    ws['!cols'] = headers.map((h, i) => {
      let maxLen = h.length;
      for (const r of rows) {
        const l = String(r[i] ?? '').length;
        if (l > maxLen) maxLen = l;
      }
      return { wch: Math.min(Math.max(maxLen + 2, 6), 34) };
    });
    XLSX.utils.book_append_sheet(wb, ws, `Presensi ${bulan}`);
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  }
);

app.post('/api/presensi/sync-rapor', requireAuth, requireRole(['admin', 'wali_kelas']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  const kelasId = validInt(req.body?.kelas_id);
  if (!kelasId) {
    res.status(422).json({ error: 'Kelas wajib dipilih.' });
    return;
  }
  if (user.role === 'wali_kelas' && user.kelas_id !== kelasId) {
    res.status(403).json({ error: 'Anda hanya dapat menyinkronkan kelas perwalian Anda.' });
    return;
  }

  const kelasRow = db.prepare('SELECT id, nama_kelas FROM kelas WHERE id = ?').get(kelasId) as
    | { id: number; nama_kelas: string }
    | undefined;
  if (!kelasRow) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }

  const santris = db.prepare('SELECT id FROM santris WHERE kelas_id = ?').all(kelasId) as { id: number }[];
  let syncedCount = 0;

  const tx = db.transaction(() => {
    const aggStmt = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'S' THEN 1 ELSE 0 END) as sakit,
        SUM(CASE WHEN status = 'I' THEN 1 ELSE 0 END) as izin,
        SUM(CASE WHEN status = 'A' THEN 1 ELSE 0 END) as alpha
      FROM presensi_records
      WHERE santri_id = ?
    `);
    const existingStmt = db.prepare('SELECT id FROM nilai_ponpes WHERE santri_id = ?');
    const updateStmt = db.prepare('UPDATE nilai_ponpes SET sakit = ?, izin = ?, alpha = ? WHERE santri_id = ?');
    const insertStmt = db.prepare(`
      INSERT INTO nilai_ponpes
        (santri_id, capaian_tahfidz, predikat_tahfidz, akhlak_asrama, ibadah_ubudiyah, sakit, izin, alpha, catatan, p5ra_tema, p5ra_judul, p5ra_nilai_rahmatan, p5ra_predikat, p5ra_catatan)
      VALUES (?, 'Juz 30', 'Mumtaz', 'Sangat Baik', 'Sangat Baik', ?, ?, ?, 'Pertahankan kedisiplinan dan ketekunan belajar.', 'Kearifan Lokal & Hidup Berkelanjutan', 'Pesantren Hijau Berbasis Ekoteologi', "Ta'addub & Qudwah", 'BSH', 'Ananda menunjukkan perkembangan karakter yang baik selama projek berlangsung.')
    `);

    for (const s of santris) {
      const agg = aggStmt.get(s.id) as { sakit: number | null; izin: number | null; alpha: number | null };
      const sakit = Number(agg?.sakit ?? 0);
      const izin = Number(agg?.izin ?? 0);
      const alpha = Number(agg?.alpha ?? 0);

      if (existingStmt.get(s.id)) {
        updateStmt.run(sakit, izin, alpha, s.id);
      } else {
        insertStmt.run(s.id, sakit, izin, alpha);
      }
      syncedCount++;
    }
  });
  tx();

  recordAuditLog({
    req,
    user,
    action: 'presensi_sync_rapor',
    category: 'nilai',
    severity: 'penting',
    targetEntity: `Rekap Absensi Rapor · Kelas ${kelasRow.nama_kelas}`,
    detail: `Menyinkronkan rekap ketidakhadiran (S/I/A) dari Presensi Harian ke data Rapor untuk ${syncedCount} santri Kelas ${kelasRow.nama_kelas}.`,
    metadata: { kelasId, syncedCount },
  });

  res.json({
    ok: true,
    syncedCount,
    message: `Rekap S/I/A dari Presensi Harian berhasil disinkronkan ke Rapor untuk ${syncedCount} santri Kelas ${kelasRow.nama_kelas}.`,
  });
});

// Endpoint Publik Berbasis Token QR untuk Check-In Presensi Santri
app.get('/api/presensi/public/:token', (req: Request, res: Response) => {
  const tokenOrCode = trimText(req.params.token, 64);
  if (!tokenOrCode) {
    res.status(400).json({ error: 'Token QR presensi tidak valid.' });
    return;
  }
  const sekolah = getSekolah();
  if (!sekolah) {
    res.status(404).json({ error: 'Aplikasi belum terinstal.' });
    return;
  }

  const session = db
    .prepare(`
      SELECT ps.*, k.nama_kelas, k.fase, k.wali_kelas
      FROM presensi_sessions ps
      JOIN kelas k ON ps.kelas_id = k.id
      WHERE ps.token = ? OR upper(ps.short_code) = upper(?)
      ORDER BY ps.id DESC
      LIMIT 1
    `)
    .get(tokenOrCode, tokenOrCode) as any;

  if (!session) {
    res.status(404).json({ error: 'QR Code presensi tidak ditemukan atau tidak valid.' });
    return;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  const expired = Number(session.is_active) !== 1 || Number(session.expires_at) <= nowEpoch;

  const santris = db
    .prepare(`
      SELECT
        s.id, s.nis, s.nama_lengkap, s.kamar_asrama,
        pr.status, pr.metode, pr.recorded_at
      FROM santris s
      LEFT JOIN presensi_records pr
        ON pr.santri_id = s.id AND pr.tanggal = ? AND pr.sesi = ?
      WHERE s.kelas_id = ?
      ORDER BY s.nama_lengkap ASC
    `)
    .all(session.tanggal, session.sesi, session.kelas_id);

  res.json({
    sekolah: {
      nama_madrasah: sekolah.nama_madrasah,
      jenjang: sekolah.jenjang,
      tahun_ajaran: sekolah.tahun_ajaran,
      semester: sekolah.semester,
    },
    session: {
      id: Number(session.id),
      token: session.token,
      short_code: session.short_code,
      kelas_id: Number(session.kelas_id),
      nama_kelas: session.nama_kelas,
      fase: session.fase,
      wali_kelas: session.wali_kelas,
      tanggal: session.tanggal,
      sesi: session.sesi,
      expires_at: Number(session.expires_at),
      is_active: Number(session.is_active),
    },
    expired,
    santris,
  });
});

app.post('/api/presensi/public/:token/checkin', (req: Request, res: Response) => {
  const tokenOrCode = trimText(req.params.token, 64);
  const santriId = validInt(req.body?.santri_id);
  const nisInput = trimText(req.body?.nis, 120);

  if (!tokenOrCode || !santriId) {
    res.status(422).json({ error: 'Token QR dan pilihan santri wajib diisi.' });
    return;
  }

  const session = db
    .prepare(`
      SELECT ps.*, k.nama_kelas
      FROM presensi_sessions ps
      JOIN kelas k ON ps.kelas_id = k.id
      WHERE ps.token = ? OR upper(ps.short_code) = upper(?)
      ORDER BY ps.id DESC
      LIMIT 1
    `)
    .get(tokenOrCode, tokenOrCode) as any;

  if (!session) {
    res.status(404).json({ error: 'QR Code presensi tidak ditemukan.' });
    return;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  if (Number(session.is_active) !== 1 || Number(session.expires_at) <= nowEpoch) {
    res.status(410).json({ error: 'Sesi QR presensi ini sudah ditutup atau melewati batas waktu.' });
    return;
  }

  const santri = db
    .prepare('SELECT id, nis, nama_lengkap FROM santris WHERE id = ? AND kelas_id = ?')
    .get(santriId, session.kelas_id) as { id: number; nis: string; nama_lengkap: string } | undefined;

  if (!santri) {
    res.status(404).json({ error: 'Santri tidak terdaftar pada kelas sesi QR ini.' });
    return;
  }

  // Jika santri memasukkan NIS untuk verifikasi tambahan, cocokkan
  if (nisInput && santri.nis && nisInput.toLowerCase() !== santri.nis.toLowerCase()) {
    res.status(422).json({ error: 'Nomor Induk Santri (NIS) tidak cocok dengan nama yang dipilih.' });
    return;
  }

  const existing = db
    .prepare('SELECT status, metode, recorded_at FROM presensi_records WHERE santri_id = ? AND tanggal = ? AND sesi = ?')
    .get(santriId, session.tanggal, session.sesi) as
    | { status: string; metode: string; recorded_at: string }
    | undefined;

  if (existing && existing.status === 'H') {
    res.json({
      ok: true,
      alreadyCheckedIn: true,
      santriName: santri.nama_lengkap,
      recordedAt: existing.recorded_at,
      message: `${santri.nama_lengkap} sudah tercatat Hadir pada sesi ${session.sesi} ini.`,
    });
    return;
  }

  db.prepare(`
    INSERT INTO presensi_records (kelas_id, santri_id, tanggal, sesi, status, metode, session_id, keterangan, recorded_at)
    VALUES (?, ?, ?, ?, 'H', 'qr', ?, 'Hadir via Scan QR', CURRENT_TIMESTAMP)
    ON CONFLICT(santri_id, tanggal, sesi) DO UPDATE SET
      status = 'H',
      metode = 'qr',
      session_id = excluded.session_id,
      keterangan = 'Hadir via Scan QR',
      recorded_at = CURRENT_TIMESTAMP
  `).run(session.kelas_id, santriId, session.tanggal, session.sesi, session.id);

  // Sinkronkan otomatis ke rekap kehadiran Rapor
  syncPresensiToNilaiPonpes([santriId]);

  res.json({
    ok: true,
    alreadyCheckedIn: false,
    santriName: santri.nama_lengkap,
    message: `Alhamdulillah, presensi ${santri.nama_lengkap} (Kelas ${session.nama_kelas}) berhasil dicatat Hadir!`,
  });
});

// I4. KALENDER AKADEMIK, JADWAL UJIAN, LIBUR, RAPAT & KEGIATAN PONDOK
const ACADEMIC_EVENT_CATEGORIES = ['ujian', 'libur', 'kegiatan_pondok', 'rapor', 'rapat'] as const;

app.get('/api/kalender', requireAuth, (req: AuthedRequest, res: Response) => {
  const kategori = trimText(req.query.kategori, 30);
  const month = trimText(req.query.month, 10); // YYYY-MM

  const conditions: string[] = [];
  const params: any[] = [];

  if (kategori && (ACADEMIC_EVENT_CATEGORIES as readonly string[]).includes(kategori)) {
    conditions.push('ae.kategori = ?');
    params.push(kategori);
  }
  if (/^\d{4}-\d{2}$/.test(month)) {
    const startOfMonth = `${month}-01`;
    const endOfMonth = `${month}-31`;
    conditions.push('ae.tanggal_selesai >= ? AND ae.tanggal_mulai <= ?');
    params.push(startOfMonth, endOfMonth);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const events = db
    .prepare(`
      SELECT ae.*, COALESCE(u.name, 'Admin Sekolah') as creator_name
      FROM academic_events ae
      LEFT JOIN users u ON ae.created_by = u.id
      ${whereSql}
      ORDER BY ae.tanggal_mulai ASC, ae.id ASC
    `)
    .all(...params);

  const todayIso = todayIsoDate();
  const summary = {
    total: (db.prepare('SELECT COUNT(*) as c FROM academic_events').get() as { c: number }).c,
    ujian: (db.prepare("SELECT COUNT(*) as c FROM academic_events WHERE kategori = 'ujian'").get() as { c: number }).c,
    libur: (db.prepare("SELECT COUNT(*) as c FROM academic_events WHERE kategori = 'libur'").get() as { c: number }).c,
    kegiatan_pondok: (
      db.prepare("SELECT COUNT(*) as c FROM academic_events WHERE kategori = 'kegiatan_pondok'").get() as { c: number }
    ).c,
    rapor: (db.prepare("SELECT COUNT(*) as c FROM academic_events WHERE kategori = 'rapor'").get() as { c: number }).c,
    rapat: (db.prepare("SELECT COUNT(*) as c FROM academic_events WHERE kategori = 'rapat'").get() as { c: number }).c,
    upcomingCount: (
      db.prepare('SELECT COUNT(*) as c FROM academic_events WHERE tanggal_selesai >= ?').get(todayIso) as { c: number }
    ).c,
  };

  res.json({ events, summary });
});

app.post('/api/kalender', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const judul = trimText(req.body?.judul, 180);
  const kategori = trimText(req.body?.kategori, 30);
  const tanggalMulai = trimText(req.body?.tanggal_mulai, 20);
  const tanggalSelesai = trimText(req.body?.tanggal_selesai || tanggalMulai, 20);
  const lokasi = trimText(req.body?.lokasi, 140);
  const sasaran = trimText(req.body?.sasaran || 'Semua Santri & Guru', 120);
  const deskripsi = trimText(req.body?.deskripsi, 1000);

  if (
    !judul ||
    !(ACADEMIC_EVENT_CATEGORIES as readonly string[]).includes(kategori) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalSelesai) ||
    tanggalSelesai < tanggalMulai
  ) {
    res.status(422).json({
      error: 'Judul, kategori, atau rentang tanggal tidak valid. Pastikan tanggal selesai tidak sebelum tanggal mulai.',
    });
    return;
  }

  const info = db
    .prepare(`
      INSERT INTO academic_events (judul, kategori, tanggal_mulai, tanggal_selesai, lokasi, sasaran, deskripsi, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(judul, kategori, tanggalMulai, tanggalSelesai, lokasi, sasaran, deskripsi, req.user!.id);

  recordAuditLog({
    req,
    user: req.user,
    action: 'kalender_create',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `Kalender · ${judul}`,
    detail: `Menambahkan agenda ${kategori.replace('_', ' ')} "${judul}" (${tanggalMulai}${tanggalSelesai !== tanggalMulai ? ` s.d. ${tanggalSelesai}` : ''}).`,
    metadata: { eventId: Number(info.lastInsertRowid), kategori, tanggalMulai, tanggalSelesai, sasaran },
  });

  res.json({ ok: true, id: Number(info.lastInsertRowid), message: 'Agenda kalender akademik berhasil ditambahkan!' });
});

app.put('/api/kalender/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID agenda tidak valid.' });
    return;
  }
  const existing = db.prepare('SELECT id, judul FROM academic_events WHERE id = ?').get(id) as
    | { id: number; judul: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Agenda tidak ditemukan.' });
    return;
  }

  const judul = trimText(req.body?.judul, 180);
  const kategori = trimText(req.body?.kategori, 30);
  const tanggalMulai = trimText(req.body?.tanggal_mulai, 20);
  const tanggalSelesai = trimText(req.body?.tanggal_selesai || tanggalMulai, 20);
  const lokasi = trimText(req.body?.lokasi, 140);
  const sasaran = trimText(req.body?.sasaran || 'Semua Santri & Guru', 120);
  const deskripsi = trimText(req.body?.deskripsi, 1000);

  if (
    !judul ||
    !(ACADEMIC_EVENT_CATEGORIES as readonly string[]).includes(kategori) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(tanggalSelesai) ||
    tanggalSelesai < tanggalMulai
  ) {
    res.status(422).json({
      error: 'Judul, kategori, atau rentang tanggal tidak valid. Pastikan tanggal selesai tidak sebelum tanggal mulai.',
    });
    return;
  }

  db.prepare(`
    UPDATE academic_events
    SET judul = ?, kategori = ?, tanggal_mulai = ?, tanggal_selesai = ?, lokasi = ?, sasaran = ?, deskripsi = ?
    WHERE id = ?
  `).run(judul, kategori, tanggalMulai, tanggalSelesai, lokasi, sasaran, deskripsi, id);

  recordAuditLog({
    req,
    user: req.user,
    action: 'kalender_update',
    category: 'data_sinkron',
    severity: 'info',
    targetEntity: `Kalender · ${judul}`,
    detail: `Memperbarui agenda "${judul}" (${kategori.replace('_', ' ')}, ${tanggalMulai}${tanggalSelesai !== tanggalMulai ? ` s.d. ${tanggalSelesai}` : ''}).`,
    metadata: { eventId: id, kategori, tanggalMulai, tanggalSelesai },
  });

  res.json({ ok: true, message: 'Agenda kalender akademik berhasil diperbarui!' });
});

app.delete('/api/kalender/:id', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const id = validInt(req.params.id);
  if (!id) {
    res.status(422).json({ error: 'ID agenda tidak valid.' });
    return;
  }
  const existing = db.prepare('SELECT id, judul, kategori FROM academic_events WHERE id = ?').get(id) as
    | { id: number; judul: string; kategori: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Agenda tidak ditemukan.' });
    return;
  }

  db.prepare('DELETE FROM academic_events WHERE id = ?').run(id);
  recordAuditLog({
    req,
    user: req.user,
    action: 'kalender_delete',
    category: 'data_sinkron',
    severity: 'penting',
    targetEntity: `Kalender · ${existing.judul}`,
    detail: `Menghapus agenda kalender "${existing.judul}" (${existing.kategori.replace('_', ' ')}).`,
    metadata: { eventId: id, kategori: existing.kategori },
  });

  res.json({ ok: true, message: 'Agenda kalender berhasil dihapus.' });
});

app.post('/api/kalender/seed-template', requireAuth, requireRole(['admin']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const baseDate = new Date();
  const addDays = (days: number) => {
    const d = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };

  const sekolah = getSekolah();
  const templates: [string, string, string, string, string, string, string][] = [
    [
      'Tasmi\' & Ujian Tahfidz Al-Qur\'an',
      'ujian',
      addDays(3),
      addDays(5),
      'Masjid & Aula Pondok',
      'Seluruh Santri Asrama',
      'Setoran hafalan juz mutqin dan evaluasi tajwid bersama tim penguji Tahfidz.',
    ],
    [
      'Asesmen Sumatif Akhir Semester (ASAS)',
      'ujian',
      addDays(10),
      addDays(15),
      'Ruang Kelas Madrasah',
      'Semua Santri & Guru',
      'Pelaksanaan ujian tertulis mata pelajaran umum, PAI, Bahasa Arab, dan Kitab Kuning.',
    ],
    [
      'Malam Bina Iman & Taqwa (MABIT) dan Kajian Kitab',
      'kegiatan_pondok',
      addDays(7),
      addDays(8),
      'Masjid Utama Pesantren',
      'Seluruh Santri & Musyrif',
      'Kajian adab penuntut ilmu, qiyamul lail berjamaah, dan refleksi karakter P5RA.',
    ],
    [
      'Rapat Dewan Guru & Evaluasi Nilai Semester',
      'rapat',
      addDays(4),
      addDays(4),
      'Ruang Rapat Dewan Guru',
      'Dewan Guru & Wali Kelas',
      'Rapat koordinasi dewan guru membahas ketuntasan belajar, pembinaan santri, dan verifikasi leger rapor.',
    ],
    [
      'Batas Akhir Input Nilai TP & Verifikasi Rapor',
      'rapor',
      addDays(6),
      addDays(7),
      'Ruang Dewan Guru / Sistem e-Rapor',
      'Dewan Guru & Wali Kelas',
      'Seluruh guru mata pelajaran dan wali kelas menuntaskan input nilai TP, Tahfidz, dan dimensi P5RA.',
    ],
    [
      `Pembagian e-Rapor Semester ${sekolah?.semester || 'Berjalan'}`,
      'rapor',
      addDays(22),
      addDays(22),
      'Aula Pertemuan Pesantren',
      'Orang Tua / Wali Santri',
      'Penyerahan rapor capaian akademik, kepesantrenan, dan konsultasi perkembangan santri.',
    ],
    [
      'Libur Akhir Semester & Perpulangan Santri',
      'libur',
      addDays(24),
      addDays(31),
      'Pondok Pesantren',
      'Semua Santri & Guru',
      'Masa libur resmi santri bersama keluarga; jadwal kembali ke asrama mengikuti surat edaran pengasuh.',
    ],
  ];

  let addedCount = 0;
  const tx = db.transaction(() => {
    const existsStmt = db.prepare('SELECT 1 FROM academic_events WHERE judul = ? AND tanggal_mulai = ? LIMIT 1');
    const insertStmt = db.prepare(`
      INSERT INTO academic_events (judul, kategori, tanggal_mulai, tanggal_selesai, lokasi, sasaran, deskripsi, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const [judul, kategori, mulai, selesai, lokasi, sasaran, deskripsi] of templates) {
      if (existsStmt.get(judul, mulai)) continue;
      insertStmt.run(judul, kategori, mulai, selesai, lokasi, sasaran, deskripsi, req.user!.id);
      addedCount++;
    }
  });
  tx();

  if (addedCount > 0) {
    recordAuditLog({
      req,
      user: req.user,
      action: 'kalender_seed_template',
      category: 'data_sinkron',
      severity: 'info',
      targetEntity: 'Template Kalender Semester',
      detail: `Memuat ${addedCount} template jadwal ujian, libur, rapor, dan kegiatan pondok ke Kalender Akademik.`,
      metadata: { addedCount },
    });
  }

  res.json({
    ok: true,
    addedCount,
    message:
      addedCount > 0
        ? `${addedCount} agenda template semester berhasil ditambahkan ke Kalender Akademik.`
        : 'Agenda template semester sudah tersedia di Kalender Akademik.',
  });
});

// I2. MODUL RANKING SANTRI TERPADU (AKADEMIK + KEPESANTRENAN)
app.get('/api/ranking', requireAuth, (req: AuthedRequest, res: Response) => {
  const kelasFilterId = validInt(req.query.kelas_id, 1);
  const data = computeSantriRankings(req.user!, kelasFilterId);
  res.json(data);
});

app.put('/api/ranking/weights', requireAuth, requireRole(['admin', 'wali_kelas']), verifyCsrf, (req: AuthedRequest, res: Response) => {
  const rawAkademik = Number(req.body?.bobot_akademik);
  if (!Number.isFinite(rawAkademik) || rawAkademik < 10 || rawAkademik > 90) {
    res.status(422).json({ error: 'Bobot nilai akademik harus berada antara 10% hingga 90%.' });
    return;
  }
  const bobotAkademik = Math.round(rawAkademik);
  const bobotKepesantrenan = 100 - bobotAkademik;

  db.prepare(`
    INSERT INTO ranking_settings (id, bobot_akademik, bobot_kepesantrenan, updated_by, updated_at)
    VALUES (1, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      bobot_akademik = excluded.bobot_akademik,
      bobot_kepesantrenan = excluded.bobot_kepesantrenan,
      updated_by = excluded.updated_by,
      updated_at = CURRENT_TIMESTAMP
  `).run(bobotAkademik, bobotKepesantrenan, req.user!.id);

  recordAuditLog({
    req,
    user: req.user,
    action: 'ranking_weights_update',
    category: 'nilai',
    severity: 'penting',
    targetEntity: 'Bobot Ranking Santri',
    detail: `Memperbarui bobot peringkat santri menjadi Akademik ${bobotAkademik}% dan Kepesantrenan ${bobotKepesantrenan}%.`,
    metadata: { bobotAkademik, bobotKepesantrenan },
  });

  res.json({
    ok: true,
    weights: { bobotAkademik, bobotKepesantrenan },
    message: `Bobot peringkat berhasil disimpan (Akademik ${bobotAkademik}% · Kepesantrenan ${bobotKepesantrenan}%).`,
  });
});

// I3. SYARAT KENAIKAN KELAS OTOMATIS
app.get('/api/syarat-kenaikan', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({ criteria: getPromotionCriteria() });
});

app.put(
  '/api/syarat-kenaikan',
  requireAuth,
  requireRole(['admin']),
  verifyCsrf,
  (req: AuthedRequest, res: Response) => {
    const rawMinRata = Number(req.body?.min_rata_rata);
    const rawMinHadir = Number(req.body?.min_kehadiran_persen);
    const rawHariEfektif = Number(req.body?.hari_efektif);
    const rawMaksAlpha = Number(req.body?.maks_alpha);

    if (
      !Number.isFinite(rawMinRata) ||
      rawMinRata < 40 ||
      rawMinRata > 95 ||
      !Number.isFinite(rawMinHadir) ||
      rawMinHadir < 50 ||
      rawMinHadir > 100 ||
      !Number.isFinite(rawHariEfektif) ||
      rawHariEfektif < 20 ||
      rawHariEfektif > 240 ||
      !Number.isFinite(rawMaksAlpha) ||
      rawMaksAlpha < 0 ||
      rawMaksAlpha > 30
    ) {
      res.status(422).json({
        error:
          'Ambang batas tidak valid. Pastikan rata-rata minimal 40–95, kehadiran 50–100%, hari efektif 20–240, dan maksimal alpha 0–30.',
      });
      return;
    }

    const minRataRata = round1(rawMinRata);
    const minKehadiranPersen = round1(rawMinHadir);
    const hariEfektif = Math.round(rawHariEfektif);
    const maksAlpha = Math.round(rawMaksAlpha);

    db.prepare(`
      INSERT INTO promotion_criteria (id, min_rata_rata, min_kehadiran_persen, hari_efektif, maks_alpha, updated_by, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        min_rata_rata = excluded.min_rata_rata,
        min_kehadiran_persen = excluded.min_kehadiran_persen,
        hari_efektif = excluded.hari_efektif,
        maks_alpha = excluded.maks_alpha,
        updated_by = excluded.updated_by,
        updated_at = CURRENT_TIMESTAMP
    `).run(minRataRata, minKehadiranPersen, hariEfektif, maksAlpha, req.user!.id);

    recordAuditLog({
      req,
      user: req.user,
      action: 'promotion_criteria_update',
      category: 'nilai',
      severity: 'penting',
      targetEntity: 'Syarat Kenaikan Kelas',
      detail: `Memperbarui syarat kenaikan kelas: Rata-rata min ${minRataRata}, Kehadiran min ${minKehadiranPersen}% (${hariEfektif} hari efektif), Maks Alpha ${maksAlpha} hari.`,
      metadata: { minRataRata, minKehadiranPersen, hariEfektif, maksAlpha },
    });

    res.json({
      ok: true,
      criteria: { minRataRata, minKehadiranPersen, hariEfektif, maksAlpha },
      message: `Syarat kenaikan kelas berhasil disimpan (Rata-rata ≥ ${minRataRata} · Kehadiran ≥ ${minKehadiranPersen}% · Maks Alpha ${maksAlpha}).`,
    });
  }
);

// J. DATA CETAK RAPOR (INDIVIDU & GABUNGAN SATU KELAS)
function buildRaporForSantri(santriId: number) {
  const sekolah = getSekolah();
  const santri = db
    .prepare('SELECT s.*, k.nama_kelas, k.fase, k.wali_kelas, k.nip_wali FROM santris s JOIN kelas k ON s.kelas_id = k.id WHERE s.id = ?')
    .get(santriId) as any;
  if (!santri || !sekolah) return null;

  const nilais = db
    .prepare('SELECT n.*, m.nama_mapel, m.kelompok FROM nilais n JOIN mapels m ON n.mapel_id = m.id WHERE n.santri_id = ? ORDER BY m.urutan')
    .all(santriId);
  const rawPonpes = db.prepare('SELECT * FROM nilai_ponpes WHERE santri_id = ?').get(santriId) as any;
  const ponpes = rawPonpes
    ? {
        ...rawPonpes,
        ekskul_lainnya: parseEkskulLainnyaJson(rawPonpes.ekskul_lainnya),
      }
    : null;
  const p5raDimensi = db
    .prepare('SELECT * FROM nilai_p5ra_dimensi WHERE santri_id = ? ORDER BY urutan ASC, id ASC')
    .all(santriId);
  const kokurikulerKegiatan = db
    .prepare('SELECT * FROM kokurikuler_kegiatan WHERE santri_id = ? ORDER BY urutan ASC, id ASC')
    .all(santriId);

  return { sekolah, santri, nilais, ponpes, p5raDimensi, kokurikulerKegiatan };
}

app.get('/api/rapor/santri/:id', requireAuth, requireRole(['admin', 'wali_kelas']), (req: AuthedRequest, res: Response) => {
  const santriId = validInt(req.params.id);
  if (!santriId) {
    res.status(400).json({ error: 'ID santri tidak valid.' });
    return;
  }
  const report = buildRaporForSantri(santriId);
  if (!report) {
    res.status(404).json({ error: 'Data santri tidak ditemukan.' });
    return;
  }
  if (req.user!.role === 'wali_kelas' && req.user!.kelas_id !== report.santri.kelas_id) {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke rapor kelas ini.' });
    return;
  }
  res.json(report);
});

app.get('/api/rapor/kelas/:id', requireAuth, requireRole(['admin', 'wali_kelas']), (req: AuthedRequest, res: Response) => {
  const kelasId = validInt(req.params.id);
  if (!kelasId) {
    res.status(400).json({ error: 'Kelas belum dipilih.' });
    return;
  }
  if (req.user!.role === 'wali_kelas' && req.user!.kelas_id !== kelasId) {
    res.status(403).json({ error: 'Anda hanya dapat mencetak rapor kelas perwalian.' });
    return;
  }
  const kelasPrint = db.prepare('SELECT * FROM kelas WHERE id = ?').get(kelasId) as any;
  if (!kelasPrint) {
    res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    return;
  }
  const santriIds = (
    db.prepare('SELECT id FROM santris WHERE kelas_id = ? ORDER BY nama_lengkap').all(kelasId) as { id: number }[]
  ).map((r) => r.id);

  if (santriIds.length === 0) {
    res.status(404).json({ error: 'Belum ada santri pada kelas ini.' });
    return;
  }

  const reports = santriIds.map((id) => buildRaporForSantri(id)).filter(Boolean);
  res.json({ kelas: kelasPrint, sekolah: getSekolah(), reports });
});

// =========================================================================
// 5. GEMINI LIVE API WEBSOCKET BRIDGE (REAL-TIME VOICE CONVERSATION)
// =========================================================================
function authenticateWsRequest(req: http.IncomingMessage): AuthedUser | null {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let token = parsedUrl.searchParams.get('token') || '';
    if (!token && req.headers.cookie) {
      const cookies = req.headers.cookie.split(';');
      for (const part of cookies) {
        const [k, ...v] = part.trim().split('=');
        if (k === 'erapor_session') {
          token = decodeURIComponent(v.join('='));
          break;
        }
      }
    }
    if (!token) return null;
    const now = Math.floor(Date.now() / 1000);
    const sessionRow = db
      .prepare('SELECT user_id FROM sessions WHERE token = ? AND expires_at > ?')
      .get(token, now) as { user_id: number } | undefined;
    if (!sessionRow) return null;
    const user = db
      .prepare('SELECT id, name, nip, email, role, kelas_id FROM users WHERE id = ?')
      .get(sessionRow.user_id) as AuthedUser | undefined;
    return user || null;
  } catch {
    return null;
  }
}

function buildVoiceSystemInstruction(user: AuthedUser): string {
  const sekolah = getSekolah();
  const analytics = getDashboardAnalytics(user);
  const classSummary =
    analytics.classAverages.length > 0
      ? analytics.classAverages
          .map(
            (c) =>
              `- Kelas ${c.namaKelas} (Fase ${c.fase}): rata-rata ${c.rataRata}, ${c.jumlahSantri} santri, ${c.jumlahNilai} nilai tersimpan (tertinggi ${c.nilaiTertinggi}, terendah ${c.nilaiTerendah})`
          )
          .join('\n')
      : 'Belum ada nilai kelas yang tersimpan.';

  const subjectSummary =
    analytics.subjectAverages.length > 0
      ? analytics.subjectAverages
          .map((m) => `- ${m.namaMapel}: rata-rata ${m.rataRata} (${m.jumlahDinilai} santri dinilai)`)
          .join('\n')
      : 'Belum ada nilai mata pelajaran yang tersimpan.';

  return [
    `Anda adalah Asisten Suara Akademik untuk aplikasi e-Rapor 2025.2 Terpadu Pondok Pesantren di ${sekolah?.nama_madrasah || 'Madrasah/Pesantren'}.`,
    `Periode aktif: Tahun Pelajaran ${sekolah?.tahun_ajaran || '-'}, Semester ${sekolah?.semester || '-'}.`,
    `Pengguna saat ini: ${user.name} (peran: ${user.role.replace('_', ' ')}).`,
    `Jawab dengan bahasa Indonesia yang sopan, ringkas, jelas, dan langsung pada inti agar nyaman didengar secara lisan.`,
    `Bantu guru/wali kelas/admin meninjau performa rata-rata kelas, mata pelajaran, distribusi predikat (A: ${analytics.predikatDistribution.A}, B: ${analytics.predikatDistribution.B}, C: ${analytics.predikatDistribution.C}, D: ${analytics.predikatDistribution.D}), strategi pendampingan TP di bawah 80, serta panduan penggunaan e-Rapor.`,
    `Data Rata-rata Kelas:\n${classSummary}`,
    `Data Rata-rata Mata Pelajaran:\n${subjectSummary}`,
  ].join('\n\n');
}

function attachLiveVoiceServer(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname;
    if (pathname === '/api/live') {
      const user = authenticateWsRequest(request);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, user);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, _req: http.IncomingMessage, user: AuthedUser) => {
    let closed = false;
    let session: any = null;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const ai = createGeminiClient();
      const sessionPromise = ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildVoiceSystemInstruction(user),
        },
        callbacks: {
          onopen: () => {
            sendSafe({ ready: true });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendSafe({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ outputTranscript: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              sendSafe({ interrupted: true });
            }
            if (content?.turnComplete) {
              sendSafe({ turnComplete: true });
            }
          },
          onerror: (err: any) => {
            sendSafe({ error: err?.message || 'Koneksi Gemini Live API mengalami gangguan.' });
          },
          onclose: () => {
            if (!closed) {
              sendSafe({ closed: true });
              clientWs.close();
            }
          },
        },
      });

      session = await sessionPromise;

      clientWs.on('message', (raw) => {
        if (closed || !session) return;
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.audio && typeof msg.audio === 'string') {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.text && typeof msg.text === 'string') {
            session.sendRealtimeInput({ text: msg.text });
          }
        } catch {
          // ignore malformed payload
        }
      });

      clientWs.on('close', () => {
        closed = true;
        try {
          session?.close();
        } catch {
          // ignore close errors
        }
      });
    } catch (err: any) {
      const errMsg = err?.message || 'Gagal menghubungkan ke Gemini Live API.';
      sendSafe({ error: errMsg });
      clientWs.close();
    }
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({ ok: true });
});

// =========================================================================
// 6. MOUNT VITE IN DEV OR STATIC DIST IN PRODUCTION
// =========================================================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(__dirname, 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isDev = process.env.NODE_ENV === 'development';
  const useViteDev = isDev || (!hasDist && process.env.NODE_ENV !== 'production');

  let mountedStatic = false;
  if (useViteDev) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      if (hasDist) {
        console.warn('Vite dev server gagal dimuat, beralih ke build statis dist/:', (err as Error)?.message);
        mountedStatic = true;
      } else {
        throw err;
      }
    }
  } else {
    mountedStatic = true;
  }

  if (mountedStatic) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachLiveVoiceServer(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `e-Rapor 2025.2 Terpadu Pondok Pesantren running on http://0.0.0.0:${PORT} (mode: ${mountedStatic ? 'production' : 'dev'}, db: ${dbFile})`
    );
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
