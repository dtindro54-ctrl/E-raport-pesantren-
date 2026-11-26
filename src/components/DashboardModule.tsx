import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  ImagePlus,
  Megaphone,
  Mic,
  Printer,
  Search,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AcademicEventCategory,
  BroadcastTargetRole,
  DashboardResponse,
  KategoriPrestasi,
  Sekolah,
  User,
} from '../types';
import WidgetNotifikasi from './WidgetNotifikasi';
import WidgetCatatanWali from './WidgetCatatanWali';
import WidgetAlurNilaiRapor from './WidgetAlurNilaiRapor';
import WidgetTrenKehadiranBulanan from './WidgetTrenKehadiranBulanan';
import WidgetPeringatanKehadiran from './WidgetPeringatanKehadiran';

interface DashboardModuleProps {
  sekolah: Sekolah;
  user: User;
  onPrintSantri: (santriId: number) => void;
  onPrintKelas: (kelasId: number) => void;
  onNavigate: (page: string) => void;
  onOpenVoiceAssistant: () => void;
  onUnreadBroadcastChange?: (count: number) => void;
  onSekolahUpdated?: (sekolah: Sekolah) => void;
  onFlash?: (msg: string, type?: 'success' | 'error') => void;
}

const TARGET_ROLE_LABELS: Record<BroadcastTargetRole, string> = {
  all: 'Semua Guru & Staf',
  guru_mapel: 'Guru Mapel',
  wali_kelas: 'Wali Kelas',
  musyrif: 'Musyrif Asrama',
  admin: 'Admin Sekolah',
};

const CALENDAR_CATEGORY_META: Record<AcademicEventCategory, { label: string; textClass: string }> = {
  ujian: { label: 'Jadwal Ujian', textClass: 'text-amber-700' },
  libur: { label: 'Libur Sekolah', textClass: 'text-red-700' },
  kegiatan_pondok: { label: 'Kegiatan Pondok', textClass: 'text-emerald-700' },
  rapor: { label: 'Agenda Rapor', textClass: 'text-sky-700' },
  rapat: { label: 'Rapat Dewan Guru', textClass: 'text-indigo-700' },
};

function formatShortTimestamp(ts: string): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatEventDateShort(start: string, end: string): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' }).format(
      new Date(y, m - 1, d)
    );
  };
  if (!end || start === end) return fmt(start);
  return `${fmt(start)} – ${fmt(end)}`;
}

function getEventCountdown(start: string, end: string): string {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  if (today >= start && today <= end) return 'Berlangsung';
  const [sy, sm, sd] = start.split('-').map(Number);
  const diff = Math.round(
    (new Date(sy, sm - 1, sd).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      (24 * 60 * 60 * 1000)
  );
  if (diff === 0) return 'Hari Ini';
  if (diff === 1) return 'Besok';
  if (diff > 1) return `H-${diff}`;
  return 'Selesai';
}

const KKM_THRESHOLD = 80;

function getBarColor(score: number): string {
  if (score >= 86) return '#047857'; // Emerald 700 (Predikat A)
  if (score >= 76) return '#0d9488'; // Teal 600 (Predikat B)
  if (score >= 66) return '#d97706'; // Amber 600 (Predikat C)
  return '#dc2626'; // Red 600 (Predikat D)
}

function getKategoriPrestasiClass(kat: KategoriPrestasi): string {
  if (kat === 'Santri Teladan') return 'text-emerald-700 font-semibold';
  if (kat === 'Berprestasi') return 'text-teal-700 font-semibold';
  if (kat === 'Baik') return 'text-slate-700 font-medium';
  if (kat === 'Perlu Pembinaan') return 'text-amber-700 font-semibold';
  return 'text-slate-400';
}

export default function DashboardModule({
  sekolah,
  user,
  onPrintSantri,
  onPrintKelas,
  onNavigate,
  onOpenVoiceAssistant,
  onUnreadBroadcastChange,
  onSekolahUpdated,
  onFlash,
}: DashboardModuleProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [chartView, setChartView] = useState<'kelas' | 'mapel'>('kelas');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await apiFetch<DashboardResponse>('/api/dashboard');
        setData(res);
        onUnreadBroadcastChange?.(res.unreadBroadcastCount ?? 0);
      } catch (err: any) {
        setError(err?.message || 'Gagal memuat dashboard.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnreadBroadcastChange]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      onFlash?.('Ukuran berkas logo maksimal 1,5 MB.', 'error');
      e.target.value = '';
      return;
    }
    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('logo', file);
      const res = await apiFetch<{ sekolah: Sekolah; message: string }>('/api/sekolah/logo', {
        method: 'POST',
        body: formData,
      });
      onSekolahUpdated?.(res.sekolah);
      onFlash?.(res.message, 'success');
    } catch (err: any) {
      onFlash?.(err?.message || 'Gagal mengunggah logo sekolah.', 'error');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleDeleteLogo = async () => {
    setUploadingLogo(true);
    try {
      const res = await apiFetch<{ sekolah: Sekolah; message: string }>('/api/sekolah/logo', {
        method: 'DELETE',
      });
      onSekolahUpdated?.(res.sekolah);
      onFlash?.(res.message, 'success');
    } catch (err: any) {
      onFlash?.(err?.message || 'Gagal menghapus logo sekolah.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleMarkBroadcastRead = async (broadcastId: number) => {
    await apiFetch(`/api/broadcasts/${broadcastId}/read`, { method: 'POST' });
    setData((prev) => {
      if (!prev) return prev;
      const nextUnread = Math.max(0, prev.unreadBroadcastCount - 1);
      onUnreadBroadcastChange?.(nextUnread);
      return {
        ...prev,
        unreadBroadcastCount: nextUnread,
        recentBroadcasts: prev.recentBroadcasts.map((b) =>
          b.id === broadcastId ? { ...b, is_read: true } : b
        ),
        notifications: prev.notifications.filter((n) => n.broadcastId !== broadcastId),
      };
    });
  };

  const filteredSantris = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.santris;
    return data.santris.filter(
      (s) =>
        s.nama_lengkap.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nama_kelas || '').toLowerCase().includes(q) ||
        (s.kamar_asrama || '').toLowerCase().includes(q)
    );
  }, [data, search]);

  const classChartData = useMemo(() => {
    if (!data) return [];
    return data.classAverages.filter((c) => c.jumlahNilai > 0);
  }, [data]);

  const subjectChartData = useMemo(() => {
    if (!data) return [];
    return data.subjectAverages.map((m) => ({
      ...m,
      shortName: m.namaMapel.length > 18 ? `${m.namaMapel.slice(0, 16)}…` : m.namaMapel,
    }));
  }, [data]);

  const overallAverage = useMemo(() => {
    if (classChartData.length === 0) return null;
    const totalWeighted = classChartData.reduce((acc, c) => acc + c.rataRata * c.jumlahNilai, 0);
    const totalCount = classChartData.reduce((acc, c) => acc + c.jumlahNilai, 0);
    if (totalCount === 0) return null;
    return (totalWeighted / totalCount).toFixed(1);
  }, [classChartData]);

  const totalPredikat = useMemo(() => {
    if (!data) return 0;
    const p = data.predikatDistribution;
    return p.A + p.B + p.C + p.D;
  }, [data]);

  const canPrint = user.role === 'admin' || user.role === 'wali_kelas';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Rapor — TA {sekolah.tahun_ajaran} ({sekolah.semester})
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan performa akademik kelas, data santri aktif, dan akses cetak rapor standar e-Rapor 2025.2.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenVoiceAssistant}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          <span>Asisten Suara Akademik</span>
        </button>
      </div>

      {/* Stat Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Santri</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '—' : data?.stats.totalSantri ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Rombel Kelas</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '—' : data?.stats.totalKelas ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Rata-rata Nilai Keseluruhan</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {loading ? '—' : overallAverage ?? '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Nilai Mapel Tersimpan</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '—' : data?.stats.totalNilaiTersimpan ?? 0}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Peringatan Otomatis Santri dengan Kehadiran < 80% pada Bulan Berjalan (Wali Kelas & Admin) */}
      {canPrint && (
        <WidgetPeringatanKehadiran
          user={user}
          alerts={data?.lowAttendanceAlerts}
          loading={loading}
          onNavigate={onNavigate}
        />
      )}

      {/* Peringatan Otomatis Santri dengan Kehadiran < 80% pada Bulan Berjalan (Wali Kelas & Admin) */}
      {canPrint && (
        <WidgetPeringatanKehadiran
          user={user}
          alerts={data?.lowAttendanceAlerts}
          loading={loading}
          onNavigate={onNavigate}
        />
      )}

      {/* Widget Unggah Logo Sekolah — Khusus Beranda Admin */}
      {user.role === 'admin' && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
              {sekolah.logo_url ? (
                <img
                  src={sekolah.logo_url}
                  alt={`Logo ${sekolah.nama_madrasah}`}
                  className="w-12 h-12 object-contain"
                />
              ) : (
                <ImagePlus className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">
                Logo Sekolah &amp; Kop Rapor
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {sekolah.logo_url
                  ? 'Logo aktif diterapkan pada kop cetakan rapor dan sidebar aplikasi.'
                  : 'Unggah logo resmi madrasah/pesantren (PNG, JPG, WebP, atau SVG maks. 1,5 MB) agar tampil otomatis pada kop rapor.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleUploadLogo}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingLogo}
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploadingLogo
                  ? 'Mengunggah...'
                  : sekolah.logo_url
                  ? 'Ganti Logo Sekolah'
                  : 'Unggah Logo Sekolah'}
              </span>
            </button>
            {sekolah.logo_url && (
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={handleDeleteLogo}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Panel Alur Otomatis Nilai: Guru Mapel -> Beranda Wali Kelas -> Impor ke Beranda Admin -> Cetak Rapor */}
      {canPrint && (
        <WidgetAlurNilaiRapor
          user={user}
          items={data?.rekapAlurNilai ?? []}
          kelasSummary={data?.rekapAlurKelas ?? []}
          loading={loading}
          refreshing={refreshing}
          onRefresh={() => loadDashboard(true)}
          onUpdated={(nextItems, nextKelas) =>
            setData((prev) =>
              prev
                ? { ...prev, rekapAlurNilai: nextItems, rekapAlurKelas: nextKelas }
                : prev
            )
          }
          onPrintSantri={onPrintSantri}
          onPrintKelas={onPrintKelas}
          onNavigate={onNavigate}
          onFlash={onFlash}
        />
      )}

      {/* Widget Notifikasi & Pengingat Otomatis (Batas Input Nilai & Rapat Dewan Guru) */}
      <WidgetNotifikasi
        user={user}
        notifications={data?.notifications ?? []}
        loading={loading}
        onNavigate={onNavigate}
        onMarkBroadcastRead={handleMarkBroadcastRead}
      />

      {/* Komunikasi & Agenda Akademik 2-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Pengumuman & Pengingat Internal Preview */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Megaphone className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Pengumuman Internal
                  </h2>
                  {!loading && (data?.unreadBroadcastCount ?? 0) > 0 && (
                    <span className="text-xs font-semibold font-mono tabular-nums text-amber-700">
                      · {data?.unreadBroadcastCount} baru
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pesan terbaru dari Admin &amp; Wali Kelas.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('broadcast')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{canPrint ? 'Kirim / Kelola' : 'Lihat Semua'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1">
            {loading ? (
              <div className="px-5 py-6 text-xs text-slate-500">Memuat pengumuman terbaru...</div>
            ) : !data || data.recentBroadcasts.length === 0 ? (
              <div className="px-5 py-6 flex flex-col gap-2 text-xs text-slate-500">
                <span>Belum ada pengumuman internal atau pesan pengingat yang dikirim.</span>
                {canPrint && (
                  <button
                    type="button"
                    onClick={() => onNavigate('broadcast')}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap self-start cursor-pointer"
                  >
                    Buat Pengumuman Pertama →
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentBroadcasts.map((msg) => (
                  <div
                    key={msg.id}
                    onClick={() => onNavigate('broadcast')}
                    className={`px-5 py-3.5 transition-colors hover:bg-slate-50 cursor-pointer ${
                      !msg.is_read ? 'bg-amber-50/35' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-1.5 min-w-0">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {msg.judul}
                        </span>
                        {msg.priority === 'penting' && (
                          <span className="text-xs font-semibold text-amber-700">· Penting</span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                        {formatShortTimestamp(msg.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-1">{msg.isi}</p>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {msg.sender_name} · {TARGET_ROLE_LABELS[msg.target_role]}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Kalender Akademik & Agenda Pondok Terdekat */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <CalendarDays className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Kalender Akademik &amp; Pondok
                  </h2>
                  {!loading && (data?.totalAcademicEvents ?? 0) > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      · {data?.totalAcademicEvents} agenda
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jadwal ujian, libur sekolah, dan kegiatan pondok terdekat.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('kalender')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{user.role === 'admin' ? 'Kelola Jadwal' : 'Buka Kalender'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1">
            {loading ? (
              <div className="px-5 py-6 text-xs text-slate-500">Memuat jadwal kalender akademik...</div>
            ) : !data || (data.upcomingEvents ?? []).length === 0 ? (
              <div className="px-5 py-6 flex flex-col gap-2 text-xs text-slate-500">
                <span>Belum ada agenda ujian, libur, atau kegiatan pondok mendatang.</span>
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('kalender')}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap self-start cursor-pointer"
                  >
                    Tambah Jadwal Akademik →
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.upcomingEvents.map((ev) => {
                  const meta = CALENDAR_CATEGORY_META[ev.kategori];
                  const countdown = getEventCountdown(ev.tanggal_mulai, ev.tanggal_selesai);
                  return (
                    <div
                      key={ev.id}
                      onClick={() => onNavigate('kalender')}
                      className="px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {ev.judul}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${
                            countdown === 'Berlangsung' || countdown === 'Hari Ini'
                              ? 'text-emerald-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {countdown}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                        <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {formatEventDateShort(ev.tanggal_mulai, ev.tanggal_selesai)}
                        </span>
                        {ev.lokasi && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500 truncate max-w-[180px]">{ev.lokasi}</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Recharts Visualization: Tren Kehadiran Siswa per Bulan (Khusus Dashboard Wali Kelas & Admin) */}
      {canPrint && (
        <WidgetTrenKehadiranBulanan
          user={user}
          initialData={data?.monthlyAttendanceTrend}
          kelasList={data?.kelasCetak ?? []}
          loading={loading}
          onNavigate={onNavigate}
        />
      )}

      {/* Recharts Visualization: Performa Rata-rata Kelas & Mata Pelajaran */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Visualisasi Rata-rata Nilai Akademik
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Garis putus-putus menandai ambang ketuntasan capaian (80). Warna batang mengikuti predikat A–D.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setChartView('kelas')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                chartView === 'kelas'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rata-rata per Kelas
            </button>
            <button
              type="button"
              onClick={() => setChartView('mapel')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                chartView === 'mapel'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rata-rata per Mapel
            </button>
          </div>
        </div>

        {loading ? (
          <div className="h-72 flex items-center justify-center text-sm text-slate-500">
            Memuat grafik performa akademik...
          </div>
        ) : (chartView === 'kelas' && classChartData.length === 0) ||
          (chartView === 'mapel' && subjectChartData.length === 0) ? (
          <div className="py-12 px-4 text-center space-y-2">
            <BarChart3 className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-700">
              Belum ada data nilai untuk divisualisasikan
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Grafik rata-rata kelas dan mata pelajaran akan tampil otomatis setelah guru menginput nilai berbasis TP.
            </p>
            {(user.role === 'admin' || user.role === 'guru_mapel') && (
              <button
                type="button"
                onClick={() => onNavigate('input_nilai')}
                className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Buka Input Nilai TP
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartView === 'kelas' ? (
                  <BarChart
                    data={classChartData}
                    margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                    barCategoryGap="28%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="namaKelas"
                      tick={{ fill: '#475569', fontSize: 12 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 20, 40, 60, 80, 100]}
                      tick={{ fill: '#64748b', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={KKM_THRESHOLD}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Ambang 80',
                        position: 'insideTopRight',
                        fill: '#b45309',
                        fontSize: 11,
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: '#f1f5f9' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1">
                            <div className="font-semibold text-slate-900">
                              Kelas {item.namaKelas} · Fase {item.fase}
                            </div>
                            <div className="font-mono tabular-nums text-emerald-700 font-semibold">
                              Rata-rata: {item.rataRata}
                            </div>
                            <div className="font-mono tabular-nums text-slate-600">
                              Tertinggi: {item.nilaiTertinggi} · Terendah: {item.nilaiTerendah}
                            </div>
                            <div className="text-slate-500">
                              {item.jumlahSantri} santri · {item.jumlahNilai} entri nilai
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="rataRata" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {classChartData.map((entry) => (
                        <Cell key={entry.kelasId} fill={getBarColor(entry.rataRata)} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <BarChart
                    data={subjectChartData}
                    margin={{ top: 12, right: 16, left: -12, bottom: 20 }}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="shortName"
                      tick={{ fill: '#475569', fontSize: 11 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                      height={54}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 20, 40, 60, 80, 100]}
                      tick={{ fill: '#64748b', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={KKM_THRESHOLD}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Ambang 80',
                        position: 'insideTopRight',
                        fill: '#b45309',
                        fontSize: 11,
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: '#f1f5f9' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1">
                            <div className="font-semibold text-slate-900">{item.namaMapel}</div>
                            <div className="font-mono tabular-nums text-emerald-700 font-semibold">
                              Rata-rata: {item.rataRata}
                            </div>
                            <div className="text-slate-500">
                              {item.jumlahDinilai} santri telah dinilai
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="rataRata" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {subjectChartData.map((entry) => (
                        <Cell key={entry.mapelId} fill={getBarColor(entry.rataRata)} />
                      ))}
                    </Bar>
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Companion Predicate Distribution & Summary */}
            <div className="lg:col-span-4 space-y-4 lg:border-l lg:border-slate-100 lg:pl-6">
              <div>
                <div className="text-xs font-semibold text-slate-700">
                  Distribusi Predikat Nilai
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Total {totalPredikat} entri nilai
                </p>
              </div>

              <div className="space-y-3">
                {[
                  {
                    code: 'A',
                    label: 'Sangat Baik (86–100)',
                    count: data?.predikatDistribution.A ?? 0,
                    barClass: 'bg-emerald-700',
                  },
                  {
                    code: 'B',
                    label: 'Baik (76–85)',
                    count: data?.predikatDistribution.B ?? 0,
                    barClass: 'bg-teal-600',
                  },
                  {
                    code: 'C',
                    label: 'Cukup (66–75)',
                    count: data?.predikatDistribution.C ?? 0,
                    barClass: 'bg-amber-600',
                  },
                  {
                    code: 'D',
                    label: 'Perlu Bimbingan (<66)',
                    count: data?.predikatDistribution.D ?? 0,
                    barClass: 'bg-red-600',
                  },
                ].map((item) => {
                  const pct = totalPredikat > 0 ? Math.round((item.count / totalPredikat) * 100) : 0;
                  return (
                    <div key={item.code} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-700 font-medium">
                          {item.code} · {item.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${item.barClass} rounded-full`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {classChartData.length > 0 && (
                <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                  {(() => {
                    const sorted = [...classChartData].sort((a, b) => b.rataRata - a.rataRata);
                    const top = sorted[0];
                    const bottom = sorted[sorted.length - 1];
                    return (
                      <>
                        <div className="flex justify-between">
                          <span>Rata-rata Tertinggi</span>
                          <strong className="font-mono tabular-nums text-slate-900">
                            {top.namaKelas} ({top.rataRata})
                          </strong>
                        </div>
                        {sorted.length > 1 && (
                          <div className="flex justify-between">
                            <span>Perlu Perhatian</span>
                            <strong className="font-mono tabular-nums text-slate-900">
                              {bottom.namaKelas} ({bottom.rataRata})
                            </strong>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Santri Berprestasi — Peringkat Terpadu Akademik & Kepesantrenan */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Trophy className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Santri Berprestasi — Peringkat Terpadu
                </h2>
                {!loading && data?.rankingWeights && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    · Bobot Akademik {data.rankingWeights.bobotAkademik}% / Kepesantrenan{' '}
                    {data.rankingWeights.bobotKepesantrenan}%
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {user.role === 'wali_kelas'
                  ? 'Peringkat teratas di kelas perwalian Anda berdasarkan akumulasi nilai akademik dan kepesantrenan.'
                  : 'Lima besar santri berprestasi lintas rombel berdasarkan akumulasi nilai akademik dan kepesantrenan.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ranking')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <span>Lihat Semua Peringkat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            Menghitung peringkat santri berprestasi...
          </div>
        ) : !data || (data.topRankedSantris ?? []).length === 0 ? (
          <div className="px-5 py-8 text-center space-y-2">
            <div className="text-sm font-medium text-slate-700">
              Belum ada data peringkat santri tersedia
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Peringkat santri berprestasi akan tampil otomatis setelah nilai akademik mapel atau
              data kepesantrenan (Tahfidz, Adab, P5RA) disimpan.
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              {(user.role === 'admin' || user.role === 'guru_mapel') && (
                <button
                  type="button"
                  onClick={() => onNavigate('input_nilai')}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  Input Nilai Akademik
                </button>
              )}
              {(user.role === 'admin' || user.role === 'wali_kelas') && (
                <button
                  type="button"
                  onClick={() => onNavigate('ponpes_wali')}
                  className="px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                >
                  Isi Kepesantrenan &amp; P5RA
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4 w-20">Peringkat</th>
                  <th className="py-2.5 px-4">Santri &amp; Kelas</th>
                  <th className="py-2.5 px-4 text-right">Akademik</th>
                  <th className="py-2.5 px-4 text-right">Kepesantrenan</th>
                  <th className="py-2.5 px-4 text-right">Skor Gabungan</th>
                  <th className="py-2.5 px-4">Kategori</th>
                  {user.role === 'admin' && <th className="py-2.5 px-4 text-right">Rapor</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.topRankedSantris.map((item, idx) => {
                  const rankPos = idx + 1;
                  const rankColor =
                    rankPos === 1
                      ? 'text-amber-600'
                      : rankPos === 2
                      ? 'text-slate-600'
                      : rankPos === 3
                      ? 'text-orange-700'
                      : 'text-slate-500';
                  return (
                    <tr
                      key={item.santriId}
                      onClick={() => onNavigate('ranking')}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <span className={`text-sm font-bold ${rankColor}`}>#{rankPos}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{item.namaLengkap}</div>
                        <div className="text-xs text-slate-500">
                          Kelas {item.namaKelas}
                          {item.kamarAsrama ? ` · ${item.kamarAsrama}` : ''}
                          {item.capaianTahfidz ? ` · Tahfidz ${item.capaianTahfidz}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                        {item.jumlahMapelDinilai > 0 ? item.skorAkademik.toFixed(1) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                        {item.skorKepesantrenan > 0 ? item.skorKepesantrenan.toFixed(1) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap font-bold text-emerald-700">
                        {item.skorGabungan.toFixed(1)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className={getKategoriPrestasiClass(item.kategoriPrestasi)}>
                          {item.kategoriPrestasi}
                        </span>
                      </td>
                      {user.role === 'admin' && (
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onPrintSantri(item.santriId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Cetak</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Catatan Perkembangan Wali Otomatis (Berdasarkan Total Nilai Semua Mapel) */}
      {canPrint && (
        <WidgetCatatanWali
          user={user}
          items={data?.catatanPerkembanganWali ?? []}
          kelasList={data?.kelasCetak ?? []}
          loading={loading}
          onSynced={(updatedItems) =>
            setData((prev) =>
              prev ? { ...prev, catatanPerkembanganWali: updatedItems } : prev
            )
          }
          onPrintSantri={onPrintSantri}
          onNavigate={onNavigate}
        />
      )}

      {/* Daftar Peserta Didik (Khusus Guru Mapel & Musyrif; Admin & Wali Kelas menggunakan Panel Alur Nilai di atas) */}
      {!canPrint && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="text-sm font-semibold text-slate-900">Daftar Peserta Didik</div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari nama, NIS, kelas, asrama..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">NIS / NISN</th>
                  <th className="py-3 px-4">Nama Santri</th>
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Asrama</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-slate-500">
                      Memuat data santri...
                    </td>
                  </tr>
                )}

                {!loading && filteredSantris.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-12 px-4 text-center">
                      <div className="text-sm font-medium text-slate-700">
                        {user.role === 'musyrif'
                          ? 'Modul penugasan asrama musyrif belum diaktifkan.'
                          : search
                          ? 'Tidak ada santri yang sesuai dengan pencarian Anda.'
                          : 'Belum ada data santri terdaftar.'}
                      </div>
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredSantris.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {s.nis || '—'} / {s.nisn || '—'}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.nama_lengkap}</td>
                      <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                        {s.nama_kelas} {s.fase ? `· Fase ${s.fase}` : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{s.kamar_asrama || '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
