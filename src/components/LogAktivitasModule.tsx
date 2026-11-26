import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { apiDownloadFile, apiFetch } from '../lib/api';
import type { ActivityLogItem, ActivityLogsResponse, AuditCategory, AuditSeverity } from '../types';

interface LogAktivitasModuleProps {
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORY_TABS: { value: 'semua' | AuditCategory; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'keamanan', label: 'Keamanan' },
  { value: 'nilai', label: 'Perubahan Nilai' },
  { value: 'akun', label: 'Akun & Akses' },
  { value: 'data_sinkron', label: 'Sinkronisasi Data' },
  { value: 'komunikasi', label: 'Komunikasi' },
  { value: 'sistem', label: 'Sistem' },
];

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  keamanan: 'Keamanan',
  nilai: 'Perubahan Nilai',
  akun: 'Akun & Akses',
  data_sinkron: 'Sinkronisasi Data',
  komunikasi: 'Komunikasi',
  sistem: 'Sistem',
};

const ACTION_LABELS: Record<string, string> = {
  login: 'Login Berhasil',
  logout: 'Logout Sesi',
  login_failed: 'Login Gagal',
  login_blocked: 'Blokir Percobaan Login',
  audit_log_export: 'Ekspor CSV Audit',
  nilai_tp_update: 'Simpan Nilai TP',
  nilai_ponpes_update: 'Simpan Nilai Kepesantrenan',
  p5ra_dimensi_update: 'Update Dimensi P5RA',
  p5ra_dimensi_sync: 'Sinkron Template P5RA',
  user_create: 'Buat Akun Pengguna',
  user_delete: 'Hapus Akun Pengguna',
  plotting_create: 'Tambah Plotting Guru',
  plotting_delete: 'Hapus Plotting Guru',
  kelas_create: 'Tambah Rombel Kelas',
  santri_create: 'Tambah Santri',
  santri_delete: 'Hapus Data Santri',
  santri_csv_import: 'Import Massal CSV Santri',
  tp_create: 'Tambah Bank TP',
  tp_delete: 'Hapus Bank TP',
  db_backup_download: 'Unduh Backup Database',
  sekolah_update: 'Ubah Profil Madrasah',
  system_install: 'Inisialisasi Sistem',
  broadcast_send: 'Kirim Pengumuman',
  broadcast_delete: 'Hapus Pengumuman',
  presensi_qr_create: 'Buat QR Presensi Harian',
  presensi_qr_close: 'Tutup Sesi QR Presensi',
  presensi_manual_update: 'Simpan Presensi Manual',
  presensi_sync_rapor: 'Sinkron Rekap Presensi ke Rapor',
  kalender_create: 'Tambah Agenda Kalender',
  kalender_update: 'Ubah Agenda Kalender',
  kalender_delete: 'Hapus Agenda Kalender',
  kalender_seed_template: 'Muat Template Kalender Semester',
  kkm_update: 'Ubah KKM & Batas Pengayaan',
  ranking_weights_update: 'Ubah Bobot Peringkat Santri',
  catatan_wali_sync: 'Sinkron Catatan Perkembangan Wali ke Rapor',
  promotion_criteria_update: 'Ubah Syarat Kenaikan Kelas',
  sekolah_logo_update: 'Unggah / Ubah Logo Sekolah',
  rapor_wali_verify: 'Verifikasi & Proses Nilai oleh Wali Kelas',
  rapor_submit_to_admin: 'Kirim Nilai Wali Kelas ke Modul Admin',
  rapor_admin_verify: 'Pemeriksaan Akhir Nilai oleh Admin',
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin Sekolah',
  wali_kelas: 'Wali Kelas',
  guru_mapel: 'Guru Mapel',
  musyrif: 'Musyrif Asrama',
  system: 'Sistem / Publik',
};

const SEVERITY_META: Record<AuditSeverity, { label: string; textClass: string }> = {
  info: { label: 'Normal', textClass: 'text-slate-600' },
  penting: { label: 'Penting', textClass: 'text-amber-700 font-semibold' },
  kritis: { label: 'Kritis', textClass: 'text-red-700 font-semibold' },
};

const PAGE_SIZE = 30;

function formatTimestamp(ts: string): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

function formatMetaKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export default function LogAktivitasModule({ onFlash }: LogAktivitasModuleProps) {
  const [data, setData] = useState<ActivityLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  // Filter state
  const [category, setCategory] = useState<'semua' | AuditCategory>('semua');
  const [severity, setSeverity] = useState<string>('');
  const [actorId, setActorId] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(0);

  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const buildQueryParams = useCallback(
    (includePagination: boolean) => {
      const params = new URLSearchParams();
      if (category !== 'semua') params.set('category', category);
      if (severity) params.set('severity', severity);
      if (actorId) params.set('actor_id', actorId);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      if (debouncedSearch) params.set('q', debouncedSearch);
      if (includePagination) {
        params.set('limit', String(PAGE_SIZE));
        params.set('offset', String(page * PAGE_SIZE));
      }
      return params.toString();
    },
    [category, severity, actorId, dateFrom, dateTo, debouncedSearch, page]
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQueryParams(true);
      const res = await apiFetch<ActivityLogsResponse>(`/api/activity-logs?${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat log aktivitas sistem.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const hasActiveFilter = useMemo(
    () =>
      category !== 'semua' ||
      Boolean(severity) ||
      Boolean(actorId) ||
      Boolean(dateFrom) ||
      Boolean(dateTo) ||
      Boolean(searchInput.trim()),
    [category, severity, actorId, dateFrom, dateTo, searchInput]
  );

  const resetFilters = () => {
    setCategory('semua');
    setSeverity('');
    setActorId('');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(0);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const qs = buildQueryParams(false);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      await apiDownloadFile(
        `/api/activity-logs/export${qs ? `?${qs}` : ''}`,
        `Audit_Log_eRapor_${stamp}.csv`
      );
      onFlash('Arsip CSV log aktivitas berhasil diunduh.', 'success');
      await loadLogs();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengekspor CSV log aktivitas.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startRow = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endRow = Math.min((page + 1) * PAGE_SIZE, total);

  const toggleExpand = (item: ActivityLogItem) => {
    setExpandedId((prev) => (prev === item.id ? null : item.id));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Log Aktivitas &amp; Audit Keamanan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Rekam jejak kronologis perubahan nilai, manajemen akun guru, sinkronisasi data, dan aktivitas akses sistem.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || total === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Mengekspor...' : 'Ekspor CSV Audit'}</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Catatan Audit</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {loading && !data ? '—' : data?.summary.totalAll ?? 0}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              · {data?.summary.todayCount ?? 0} hari ini
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Perubahan Nilai &amp; P5RA</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {loading && !data ? '—' : data?.summary.nilaiChangesCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Akun &amp; Sinkronisasi Data</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {loading && !data
                ? '—'
                : (data?.summary.akunChangesCount ?? 0) + (data?.summary.sinkronCount ?? 0)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              · {data?.summary.akunChangesCount ?? 0} akun
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Aksi Kritis &amp; Peringatan Login</div>
          <div
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              (data?.summary.keamananAlertsCount ?? 0) > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {loading && !data ? '—' : data?.summary.keamananAlertsCount ?? 0}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Main Audit Log Table Container */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Filter Controls */}
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setCategory(tab.value);
                    setPage(0);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    category === tab.value
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="relative lg:col-span-4">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari pengguna, aksi, entitas, IP..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter tingkat kepentingan"
                value={severity}
                onChange={(e) => {
                  setSeverity(e.target.value);
                  setPage(0);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="">Semua Tingkat</option>
                <option value="info">Normal</option>
                <option value="penting">Penting</option>
                <option value="kritis">Kritis</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter pengguna"
                value={actorId}
                onChange={(e) => {
                  setActorId(e.target.value);
                  setPage(0);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="">Semua Pengguna</option>
                {(data?.actors ?? []).map((act, idx) => (
                  <option
                    key={`${act.user_id ?? 'sys'}-${idx}`}
                    value={act.user_id === null ? 'system' : String(act.user_id)}
                  >
                    {act.actor_name} ({ROLE_LABELS[act.actor_role] || act.actor_role})
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <input
                type="date"
                aria-label="Tanggal mulai"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(0);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="lg:col-span-2">
              <input
                type="date"
                aria-label="Tanggal selesai"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(0);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>
        </div>

        {/* High-Density Audit Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Waktu</th>
                <th className="py-3 px-4 whitespace-nowrap">Pengguna</th>
                <th className="py-3 px-4 whitespace-nowrap">Kategori &amp; Aksi</th>
                <th className="py-3 px-4">Ringkasan Perubahan</th>
                <th className="py-3 px-4 whitespace-nowrap">Tingkat</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Rincian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <>
                  {[0, 1, 2, 3, 4].map((row) => (
                    <tr key={row}>
                      <td colSpan={6} className="py-3.5 px-4">
                        <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                      </td>
                    </tr>
                  ))}
                </>
              )}

              {!loading && logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    <ShieldCheck className="w-7 h-7 text-slate-300 mx-auto" />
                    <div className="mt-2 text-sm font-medium text-slate-700">
                      Tidak ada catatan log aktivitas yang sesuai
                    </div>
                    <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                      {hasActiveFilter
                        ? 'Ubah kata kunci pencarian, rentang tanggal, atau kategori filter untuk melihat aktivitas lainnya.'
                        : 'Aktivitas login, perubahan nilai TP/P5RA, manajemen akun, dan sinkronisasi data akan tercatat otomatis di sini.'}
                    </p>
                    {hasActiveFilter && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                      >
                        Tampilkan Semua Log
                      </button>
                    )}
                  </td>
                </tr>
              )}

              {!loading &&
                logs.map((item) => {
                  const isExpanded = expandedId === item.id;
                  const sevMeta = SEVERITY_META[item.severity] || SEVERITY_META.info;
                  const actionLabel = ACTION_LABELS[item.action] || item.action;
                  const categoryLabel = CATEGORY_LABELS[item.category] || item.category;

                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={() => toggleExpand(item)}
                        className={`transition-colors cursor-pointer ${
                          isExpanded ? 'bg-slate-50' : 'hover:bg-slate-50/75'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
                          {formatTimestamp(item.created_at)}
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                            {item.actor_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {ROLE_LABELS[item.actor_role] || item.actor_role}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="font-medium text-slate-900 text-xs sm:text-sm">
                            {actionLabel}
                          </div>
                          <div className="text-xs text-slate-500">{categoryLabel}</div>
                        </td>
                        <td className="py-3 px-4 align-top max-w-md">
                          {item.target_entity && (
                            <div className="text-xs font-semibold text-slate-700 truncate">
                              {item.target_entity}
                            </div>
                          )}
                          <div className="text-xs text-slate-600 leading-relaxed">
                            {item.detail || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <span className={`text-xs ${sevMeta.textClass}`}>{sevMeta.label}</span>
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpand(item);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                          >
                            <span>{isExpanded ? 'Tutup' : 'Lihat'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={6} className="px-5 py-4 border-t border-slate-100">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                              <div>
                                <div className="text-slate-500 font-medium">Identitas Peristiwa</div>
                                <div className="mt-1 space-y-1 text-slate-700">
                                  <div>
                                    ID Log:{' '}
                                    <span className="font-mono tabular-nums font-semibold">
                                      #{item.id}
                                    </span>
                                  </div>
                                  <div>
                                    Kode Aksi:{' '}
                                    <span className="font-mono text-slate-900">{item.action}</span>
                                  </div>
                                  <div>
                                    Alamat IP:{' '}
                                    <span className="font-mono tabular-nums text-slate-900">
                                      {item.ip_address || 'Tidak terekam'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="md:col-span-2">
                                <div className="text-slate-500 font-medium">
                                  Metadata Teknis &amp; Konteks Perubahan
                                </div>
                                {item.metadata && Object.keys(item.metadata).length > 0 ? (
                                  <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                                    {Object.entries(item.metadata).map(([k, v]) => (
                                      <div
                                        key={k}
                                        className="flex items-baseline justify-between gap-2 border-b border-slate-200/70 pb-1"
                                      >
                                        <span className="text-slate-500">{formatMetaKey(k)}</span>
                                        <span className="font-mono tabular-nums text-slate-900 text-right truncate max-w-[220px]">
                                          {v === null || v === undefined
                                            ? '—'
                                            : typeof v === 'boolean'
                                            ? v
                                              ? 'Ya'
                                              : 'Tidak'
                                            : String(v)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="mt-1 text-slate-500">
                                    Tidak ada metadata tambahan untuk aktivitas ini.
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="font-mono tabular-nums">
            Menampilkan {startRow}–{endRow} dari {total} catatan log
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Sebelumnya</span>
            </button>
            <span className="font-mono tabular-nums px-2">
              Hal {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
