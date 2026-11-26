import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck2,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileDown,
  FileSpreadsheet,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { apiDownloadFile, apiFetch } from '../lib/api';
import type { PresensiHarianResponse, PresensiStatus } from '../types';

interface WaliPresensiBulananPanelProps {
  kelasId: number;
  kelasName?: string;
  onPresensiSynced?: () => void;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

interface MonthlyRecapStudent {
  santriId: number;
  nis: string;
  nisn: string;
  namaLengkap: string;
  kamarAsrama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  totalTercatat: number;
  persenKehadiran: number | null;
  semHadir: number;
  semSakit: number;
  semIzin: number;
  semAlpha: number;
  semTotal: number;
  semPersen: number | null;
  dailyMap: Record<string, PresensiStatus>;
  logs: {
    tanggal: string;
    sesi: string;
    status: PresensiStatus;
    metode: string;
    keterangan: string;
  }[];
}

interface MonthlyRecapResponse {
  selectedKelasId: number;
  bulan: string;
  namaBulan: string;
  activeDates: string[];
  summary: {
    totalSantri: number;
    hariAktifBulan: number;
    totalHadir: number;
    totalSakit: number;
    totalIzin: number;
    totalAlpha: number;
    rataPersenKehadiran: number | null;
    santriPerluPerhatian: number;
  };
  students: MonthlyRecapStudent[];
}

const SESI_OPTIONS = ['Harian Pagi', 'KBM Siang', 'Halaqah Tahfidz', 'Shalat Berjamaah'];

const STATUS_BUTTONS: { value: PresensiStatus; label: string; short: string; activeClass: string }[] = [
  { value: 'H', label: 'Hadir', short: 'H', activeClass: 'bg-emerald-700 text-white' },
  { value: 'S', label: 'Sakit', short: 'S', activeClass: 'bg-amber-600 text-white' },
  { value: 'I', label: 'Izin', short: 'I', activeClass: 'bg-sky-700 text-white' },
  { value: 'A', label: 'Alpha', short: 'A', activeClass: 'bg-red-600 text-white' },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

function shiftMonth(yyyyMm: string, delta: number): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatDateShort(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function statusBadgeStyle(status: PresensiStatus): { label: string; cls: string } {
  if (status === 'H') return { label: 'Hadir', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  if (status === 'S') return { label: 'Sakit', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  if (status === 'I') return { label: 'Izin', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
  return { label: 'Alpha', cls: 'bg-red-50 text-red-800 border-red-200' };
}

export default function WaliPresensiBulananPanel({
  kelasId,
  kelasName,
  onPresensiSynced,
  onFlash,
}: WaliPresensiBulananPanelProps) {
  const [subMode, setSubMode] = useState<'rekap' | 'absen_harian'>('rekap');
  const [bulan, setBulan] = useState<string>(getCurrentMonthIso);
  const [recap, setRecap] = useState<MonthlyRecapResponse | null>(null);
  const [loadingRecap, setLoadingRecap] = useState(true);
  const [expandedSantriId, setExpandedSantriId] = useState<number | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [syncingRapor, setSyncingRapor] = useState(false);

  // Daily Attendance quick-input state
  const [tanggal, setTanggal] = useState<string>(getTodayIso);
  const [sesi, setSesi] = useState<string>(SESI_OPTIONS[0]);
  const [dailyData, setDailyData] = useState<PresensiHarianResponse | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [savingDaily, setSavingDaily] = useState(false);
  const [draftMap, setDraftMap] = useState<
    Record<number, { status: PresensiStatus | ''; keterangan: string }>
  >({});

  const loadMonthlyRecap = useCallback(async () => {
    if (!kelasId) return;
    setLoadingRecap(true);
    try {
      const res = await apiFetch<MonthlyRecapResponse>(
        `/api/presensi/rekap-bulanan?kelas_id=${kelasId}&bulan=${encodeURIComponent(bulan)}`
      );
      setRecap(res);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat rekapitulasi presensi bulanan.', 'error');
    } finally {
      setLoadingRecap(false);
    }
  }, [kelasId, bulan, onFlash]);

  const loadDailyAttendance = useCallback(async () => {
    if (!kelasId) return;
    setLoadingDaily(true);
    try {
      const params = new URLSearchParams({
        kelas_id: String(kelasId),
        tanggal,
        sesi,
      });
      const res = await apiFetch<PresensiHarianResponse>(`/api/presensi?${params.toString()}`);
      setDailyData(res);
      const nextDraft: Record<number, { status: PresensiStatus | ''; keterangan: string }> = {};
      for (const s of res.santris) {
        const rec = res.recordsMap[s.id];
        nextDraft[s.id] = {
          status: rec?.status || '',
          keterangan: rec?.keterangan || '',
        };
      }
      setDraftMap(nextDraft);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat daftar absensi harian.', 'error');
    } finally {
      setLoadingDaily(false);
    }
  }, [kelasId, tanggal, sesi, onFlash]);

  useEffect(() => {
    loadMonthlyRecap();
  }, [loadMonthlyRecap]);

  useEffect(() => {
    if (subMode === 'absen_harian') {
      loadDailyAttendance();
    }
  }, [subMode, loadDailyAttendance]);

  const handleExportMonthly = async (format: 'xlsx' | 'csv') => {
    if (!kelasId) return;
    setExportingFormat(format);
    try {
      const safeKelas = (kelasName || `Kelas_${kelasId}`).replace(/[^A-Za-z0-9_-]/g, '_');
      await apiDownloadFile(
        `/api/presensi/rekap-bulanan/export?kelas_id=${kelasId}&bulan=${encodeURIComponent(bulan)}&format=${format}`,
        `Rekap_Presensi_${safeKelas}_${bulan}.${format}`
      );
      onFlash(
        `Rekap presensi ${recap?.namaBulan || bulan} berhasil diekspor ke ${format.toUpperCase()}.`,
        'success'
      );
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengekspor rekap presensi bulanan.', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleSyncToRapor = async () => {
    if (!kelasId) return;
    setSyncingRapor(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/presensi/sync-rapor', {
        method: 'POST',
        body: JSON.stringify({ kelas_id: kelasId }),
      });
      onFlash(res.message, 'success');
      await loadMonthlyRecap();
      onPresensiSynced?.();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyinkronkan presensi ke rapor.', 'error');
    } finally {
      setSyncingRapor(false);
    }
  };

  const handleMarkAllHadir = () => {
    if (!dailyData) return;
    setDraftMap((prev) => {
      const next = { ...prev };
      for (const s of dailyData.santris) {
        if (!next[s.id]?.status) {
          next[s.id] = { status: 'H', keterangan: next[s.id]?.keterangan || '' };
        }
      }
      return next;
    });
  };

  const handleSaveDaily = async () => {
    if (!kelasId || !dailyData) return;
    const records = dailyData.santris
      .map((s) => {
        const entry = draftMap[s.id];
        if (!entry || !entry.status) return null;
        return {
          santri_id: s.id,
          status: entry.status,
          keterangan: entry.keterangan,
        };
      })
      .filter(Boolean);

    if (records.length === 0) {
      onFlash('Tandai kehadiran minimal satu santri sebelum menyimpan.', 'error');
      return;
    }

    setSavingDaily(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/presensi/records', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: kelasId,
          tanggal,
          sesi,
          records,
        }),
      });
      onFlash(res.message, 'success');
      // Refresh both daily & monthly recap + notify parent to refresh S/I/A in Rapor tab
      if (tanggal.slice(0, 7) !== bulan) {
        setBulan(tanggal.slice(0, 7));
      } else {
        await loadMonthlyRecap();
      }
      await loadDailyAttendance();
      onPresensiSynced?.();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan absensi harian.', 'error');
    } finally {
      setSavingDaily(false);
    }
  };

  if (!kelasId) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Pilih kelas terlebih dahulu untuk melihat absensi dan rekapitulasi presensi bulanan.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Sub-mode Toggle & Transparency Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setSubMode('rekap')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subMode === 'rekap'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarCheck2 className="w-3.5 h-3.5" />
              <span>Rekapitulasi Bulanan</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('absen_harian')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subMode === 'absen_harian'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Input Absensi Harian Digital</span>
            </button>
          </div>
        </div>

        <div className="flex items-start sm:items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700 mt-0.5 sm:mt-0" />
          <span>
            <strong>Sinkronisasi Otomatis &amp; Transparan:</strong> Setiap absensi harian langsung
            terekap bulanan dan otomatis terhubung ke Rapor, kiriman Admin, serta ekspor Excel/CSV.
          </span>
        </div>
      </div>

      {subMode === 'rekap' ? (
        <>
          {/* Month Controls & Export Actions */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulan((prev) => shiftMonth(prev, -1))}
                title="Bulan sebelumnya"
                className="p-2 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={bulan}
                onChange={(e) => e.target.value && setBulan(e.target.value)}
                className="h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
              <button
                type="button"
                onClick={() => setBulan((prev) => shiftMonth(prev, 1))}
                title="Bulan berikutnya"
                className="p-2 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-slate-900 ml-1">
                {recap?.namaBulan || bulan}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={loadingRecap || exportingFormat !== null}
                onClick={() => handleExportMonthly('xlsx')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingFormat === 'xlsx' ? 'Menyiapkan...' : 'Ekspor Excel'}</span>
              </button>
              <button
                type="button"
                disabled={loadingRecap || exportingFormat !== null}
                onClick={() => handleExportMonthly('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{exportingFormat === 'csv' ? 'Menyiapkan...' : 'Ekspor CSV'}</span>
              </button>
              <button
                type="button"
                disabled={syncingRapor}
                onClick={handleSyncToRapor}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>{syncingRapor ? 'Menyinkronkan...' : 'Sinkron Rapor'}</span>
              </button>
            </div>
          </div>

          {/* Monthly KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Hari Aktif Tercatat</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {loadingRecap ? '—' : recap?.summary.hariAktifBulan ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Tanggal absensi pada {recap?.namaBulan || bulan}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Rata-Rata Kehadiran Bulan Ini</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {loadingRecap
                  ? '—'
                  : recap?.summary.rataPersenKehadiran !== null &&
                    recap?.summary.rataPersenKehadiran !== undefined
                  ? `${recap.summary.rataPersenKehadiran}%`
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                {recap?.summary.totalHadir ?? 0} total catatan hadir
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Sakit &amp; Izin</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
                {loadingRecap
                  ? '—'
                  : `${recap?.summary.totalSakit ?? 0}S / ${recap?.summary.totalIzin ?? 0}I`}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Rekap bulan {recap?.namaBulan || bulan}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Alpha / Perlu Perhatian</div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  (recap?.summary.totalAlpha ?? 0) > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {loadingRecap ? '—' : recap?.summary.totalAlpha ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {recap?.summary.santriPerluPerhatian ?? 0} santri kehadiran &lt;85% atau Alpha ≥3
              </div>
            </div>
          </div>

          {/* Monthly Summary Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ringkasan Kehadiran Santri — {recap?.namaBulan || bulan}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik nama santri untuk melihat rincian catatan presensi harian pada bulan ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubMode('absen_harian')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Isi Absensi Hari Ini</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Santri &amp; NIS</th>
                    <th className="py-3 px-3 text-center">Hadir</th>
                    <th className="py-3 px-3 text-center">Sakit</th>
                    <th className="py-3 px-3 text-center">Izin</th>
                    <th className="py-3 px-3 text-center">Alpha</th>
                    <th className="py-3 px-4 min-w-[155px]">Kehadiran Bulan Ini</th>
                    <th className="py-3 px-4">Akumulasi Semester (Ke Rapor &amp; Admin)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRecap ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                        Memuat rekapitulasi presensi bulanan...
                      </td>
                    </tr>
                  ) : !recap || recap.students.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                        Belum ada data santri di kelas ini.
                      </td>
                    </tr>
                  ) : (
                    recap.students.map((st) => {
                      const isExpanded = expandedSantriId === st.santriId;
                      const pct = st.persenKehadiran;
                      return (
                        <React.Fragment key={st.santriId}>
                          <tr className="hover:bg-slate-50/70 transition-colors align-middle">
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSantriId(isExpanded ? null : st.santriId)
                                }
                                className="text-left flex items-start gap-2 group cursor-pointer"
                              >
                                <span className="mt-0.5 text-slate-400 group-hover:text-emerald-700">
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </span>
                                <div>
                                  <div className="font-semibold text-slate-900 group-hover:text-emerald-800">
                                    {st.namaLengkap}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                    NIS {st.nis || '—'} · {st.totalTercatat} sesi bulan ini
                                  </div>
                                </div>
                              </button>
                            </td>
                            <td className="py-3 px-3 text-center font-mono tabular-nums font-semibold text-emerald-700">
                              {st.hadir}
                            </td>
                            <td className="py-3 px-3 text-center font-mono tabular-nums font-medium text-amber-700">
                              {st.sakit}
                            </td>
                            <td className="py-3 px-3 text-center font-mono tabular-nums font-medium text-sky-700">
                              {st.izin}
                            </td>
                            <td
                              className={`py-3 px-3 text-center font-mono tabular-nums font-semibold ${
                                st.alpha > 0 ? 'text-red-700' : 'text-slate-500'
                              }`}
                            >
                              {st.alpha}
                            </td>
                            <td className="py-3 px-4">
                              {pct !== null ? (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                                    <span
                                      className={`font-semibold ${
                                        pct >= 85
                                          ? 'text-emerald-700'
                                          : pct >= 75
                                          ? 'text-amber-700'
                                          : 'text-red-700'
                                      }`}
                                    >
                                      {pct}%
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      {st.hadir}/{st.totalTercatat}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full ${
                                        pct >= 85
                                          ? 'bg-emerald-600'
                                          : pct >= 75
                                          ? 'bg-amber-500'
                                          : 'bg-red-500'
                                      }`}
                                      style={{ width: `${Math.min(100, pct)}%` }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">Belum ada catatan</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs font-mono tabular-nums">
                              {st.semTotal > 0 ? (
                                <div>
                                  <span className="font-semibold text-emerald-700">
                                    H:{st.semHadir}
                                  </span>{' '}
                                  · <span className="text-amber-700">S:{st.semSakit}</span> ·{' '}
                                  <span className="text-sky-700">I:{st.semIzin}</span> ·{' '}
                                  <span
                                    className={
                                      st.semAlpha > 0
                                        ? 'font-semibold text-red-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    A:{st.semAlpha}
                                  </span>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    Kehadiran total: {st.semPersen}% ({st.semTotal} sesi)
                                  </div>
                                </div>
                              ) : (
                                <span className="font-sans text-slate-400">
                                  Belum ada absensi semester ini
                                </span>
                              )}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={7} className="px-5 py-4 border-t border-slate-100">
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-slate-800">
                                    Riwayat Presensi Harian {st.namaLengkap} ({recap.namaBulan})
                                  </div>
                                  {st.logs.length === 0 ? (
                                    <div className="text-xs text-slate-500">
                                      Belum ada catatan absensi pada bulan {recap.namaBulan}.
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {st.logs.map((log, i) => {
                                        const badge = statusBadgeStyle(log.status);
                                        return (
                                          <div
                                            key={`${log.tanggal}-${log.sesi}-${i}`}
                                            className="px-3 py-2 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                                          >
                                            <div className="min-w-0">
                                              <div className="font-mono tabular-nums font-semibold text-slate-800">
                                                {formatDateShort(log.tanggal)} · {log.sesi}
                                              </div>
                                              <div className="text-[11px] text-slate-500 truncate">
                                                {log.metode === 'qr' ? 'Scan QR' : 'Absen Digital'}
                                                {log.keterangan ? ` · ${log.keterangan}` : ''}
                                              </div>
                                            </div>
                                            <span
                                              className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md shrink-0 ${badge.cls}`}
                                            >
                                              {badge.label}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* SUB-MODE 2: INPUT ABSENSI HARIAN DIGITAL LANGSUNG DI MODUL WALI KELAS */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tanggal Absensi
                </label>
                <input
                  type="date"
                  value={tanggal}
                  onChange={(e) => setTanggal(e.target.value)}
                  className="h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Sesi Kegiatan
                </label>
                <select
                  value={sesi}
                  onChange={(e) => setSesi(e.target.value)}
                  className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                >
                  {SESI_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={loadDailyAttendance}
                disabled={loadingDaily}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDaily ? 'animate-spin' : ''}`} />
                <span>Muat</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleMarkAllHadir}
                disabled={!dailyData || dailyData.santris.length === 0}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Tandai Semua Hadir
              </button>
              <button
                type="button"
                disabled={savingDaily || !dailyData || dailyData.santris.length === 0}
                onClick={handleSaveDaily}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingDaily ? 'Menyimpan...' : 'Simpan Absensi & Sinkron Otomatis'}
                </span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Santri &amp; NIS</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status Kehadiran</th>
                  <th className="py-3 px-4">Keterangan (Opsional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingDaily ? (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-xs text-slate-500">
                      Memuat daftar absensi kelas...
                    </td>
                  </tr>
                ) : !dailyData || dailyData.santris.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-xs text-slate-500">
                      Belum ada santri terdaftar di kelas ini.
                    </td>
                  </tr>
                ) : (
                  dailyData.santris.map((s) => {
                    const draft = draftMap[s.id] || { status: '', keterangan: '' };
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 align-middle">
                          <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                            {s.nama_lengkap}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            NIS {s.nis || '—'}
                            {s.kamar_asrama ? ` · ${s.kamar_asrama}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                            {STATUS_BUTTONS.map((btn) => {
                              const active = draft.status === btn.value;
                              return (
                                <button
                                  key={btn.value}
                                  type="button"
                                  onClick={() =>
                                    setDraftMap((prev) => ({
                                      ...prev,
                                      [s.id]: {
                                        status: btn.value,
                                        keterangan: prev[s.id]?.keterangan || '',
                                      },
                                    }))
                                  }
                                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                    active
                                      ? btn.activeClass
                                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                                  }`}
                                >
                                  {btn.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-middle min-w-[180px]">
                          <input
                            type="text"
                            value={draft.keterangan}
                            onChange={(e) =>
                              setDraftMap((prev) => ({
                                ...prev,
                                [s.id]: {
                                  status: prev[s.id]?.status || 'H',
                                  keterangan: e.target.value,
                                },
                              }))
                            }
                            placeholder="Contoh: Surat dokter, izin keluarga..."
                            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-emerald-700"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
