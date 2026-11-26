import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { apiDownloadFile, apiFetch } from '../lib/api';
import type {
  KelasRekapAlurItem,
  RaporSubmissionStatus,
  SantriRekapAlurItem,
  Sekolah,
} from '../types';

interface AdminPemeriksaanModuleProps {
  sekolah: Sekolah;
  onPrintSantri: (santriId: number) => void;
  onPrintKelas: (kelasId: number) => void;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

interface AdminPemeriksaanResponse {
  rekapAlurNilai: SantriRekapAlurItem[];
  rekapAlurKelas: KelasRekapAlurItem[];
  summary: {
    totalSantri: number;
    mapelLengkap: number;
    diverifikasiWali: number;
    menungguPemeriksaanAdmin: number;
    siapCetakMassal: number;
    kelasSiapCetak: number;
    totalKelas: number;
  };
}

function formatTimeShort(ts: string | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function getStatusMeta(item: SantriRekapAlurItem): {
  label: string;
  textClass: string;
  detail: string;
} {
  if (item.submissionStatus === 'terverifikasi_admin') {
    return {
      label: 'Disahkan Admin · Siap Cetak',
      textClass: 'text-emerald-700 font-semibold',
      detail: item.verifiedAt
        ? `${item.verifiedByName || 'Admin'} · ${formatTimeShort(item.verifiedAt)}`
        : '',
    };
  }
  if (item.submissionStatus === 'dikirim_ke_admin') {
    return {
      label: 'Kiriman Wali · Menunggu Pemeriksaan Akhir',
      textClass: 'text-sky-700 font-semibold',
      detail: item.submittedAt
        ? `Dikirim ${item.submittedByName || 'Wali Kelas'} · ${formatTimeShort(item.submittedAt)}`
        : '',
    };
  }
  if (item.submissionStatus === 'diverifikasi_wali') {
    return {
      label: 'Diverifikasi Wali (Belum Dikirim)',
      textClass: 'text-teal-700 font-medium',
      detail: item.waliVerifiedAt
        ? `${item.waliVerifiedByName || 'Wali'} · ${formatTimeShort(item.waliVerifiedAt)}`
        : 'Menunggu tombol kirim dari Wali Kelas',
    };
  }
  if (item.isMapelLengkap) {
    return {
      label: 'Mapel Lengkap · Belum Diproses Wali',
      textClass: 'text-amber-700 font-medium',
      detail: 'Menunggu verifikasi & pengiriman dari Modul Wali Kelas',
    };
  }
  return {
    label: 'Menunggu Input Guru Mapel',
    textClass: 'text-slate-500 font-medium',
    detail: `Kurang ${Math.max(0, item.targetMapelCount - item.filledMapelCount)} mata pelajaran`,
  };
}

export default function AdminPemeriksaanModule({
  sekolah,
  onPrintSantri,
  onPrintKelas,
  onFlash,
}: AdminPemeriksaanModuleProps) {
  const [items, setItems] = useState<SantriRekapAlurItem[]>([]);
  const [kelasSummary, setKelasSummary] = useState<KelasRekapAlurItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<
    'semua' | RaporSubmissionStatus | 'belum_lengkap'
  >('semua');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [returnTarget, setReturnTarget] = useState<{
    mode: 'santri' | 'kelas';
    id: number;
    label: string;
  } | null>(null);
  const [returnNote, setReturnNote] = useState('');
  const [confirmUnverifiedPrintKelasId, setConfirmUnverifiedPrintKelasId] = useState<number | null>(
    null
  );
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await apiFetch<AdminPemeriksaanResponse>('/api/admin/pemeriksaan-akhir');
        setItems(res.rekapAlurNilai || []);
        setKelasSummary(res.rekapAlurKelas || []);
      } catch (err: any) {
        onFlash(err?.message || 'Gagal memuat data pemeriksaan akhir rapor.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onFlash]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const activePrintKelasId = useMemo(() => {
    if (selectedKelasId > 0) return selectedKelasId;
    return kelasSummary[0]?.kelasId ?? 0;
  }, [selectedKelasId, kelasSummary]);

  const activePrintKelas = useMemo(
    () => kelasSummary.find((k) => k.kelasId === activePrintKelasId) || null,
    [kelasSummary, activePrintKelasId]
  );

  const metrics = useMemo(() => {
    const scoped =
      selectedKelasId > 0 ? items.filter((it) => it.kelasId === selectedKelasId) : items;
    return {
      totalSantri: scoped.length,
      mapelLengkap: scoped.filter((it) => it.isMapelLengkap).length,
      menungguPemeriksaan: scoped.filter((it) => it.submissionStatus === 'dikirim_ke_admin').length,
      siapCetak: scoped.filter((it) => it.submissionStatus === 'terverifikasi_admin').length,
      belumDikirim: scoped.filter(
        (it) =>
          it.submissionStatus === 'belum_dikirim' || it.submissionStatus === 'diverifikasi_wali'
      ).length,
    };
  }, [items, selectedKelasId]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (selectedKelasId > 0 && it.kelasId !== selectedKelasId) return false;
      if (statusFilter === 'belum_lengkap') {
        if (it.isMapelLengkap) return false;
      } else if (statusFilter !== 'semua' && it.submissionStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${it.namaLengkap} ${it.nis} ${it.nisn} ${it.namaKelas} ${it.kamarAsrama}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedKelasId, statusFilter, search]);

  const handleVerifyAction = async (
    action: 'verify' | 'return',
    opts: { santriIds?: number[]; kelasId?: number; catatanAdmin?: string }
  ) => {
    const key =
      opts.santriIds?.length === 1
        ? `${action}-${opts.santriIds[0]}`
        : `${action}-kelas-${opts.kelasId || 'all'}`;
    setBusyKey(key);
    try {
      const res = await apiFetch<{
        ok: boolean;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapAlurKelas: KelasRekapAlurItem[];
        message: string;
      }>('/api/dashboard/verify-submission', {
        method: 'POST',
        body: JSON.stringify({
          action,
          kelas_id: opts.kelasId,
          santri_ids: opts.santriIds,
          catatan_admin: opts.catatanAdmin,
        }),
      });
      setItems(res.rekapAlurNilai || []);
      setKelasSummary(res.rekapAlurKelas || []);
      setReturnTarget(null);
      setReturnNote('');
      setConfirmUnverifiedPrintKelasId(null);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memperbarui status pemeriksaan akhir.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTriggerBulkPrint = (kelas: KelasRekapAlurItem) => {
    if (kelas.allVerified) {
      onPrintKelas(kelas.kelasId);
      return;
    }
    setConfirmUnverifiedPrintKelasId(kelas.kelasId);
  };

  const handleExportArchive = async (format: 'xlsx' | 'csv') => {
    setExportingFormat(format);
    try {
      const params = new URLSearchParams({ format });
      if (selectedKelasId > 0) params.set('kelas_id', String(selectedKelasId));
      if (statusFilter !== 'semua') params.set('status', statusFilter);

      const scopeLabel =
        selectedKelasId > 0
          ? `Kelas ${kelasSummary.find((k) => k.kelasId === selectedKelasId)?.namaKelas || selectedKelasId}`
          : 'Semua Kelas';
      const fallbackName = `Arsip_Nilai_${sekolah.npsn}.${format}`;
      await apiDownloadFile(`/api/admin/export-nilai?${params.toString()}`, fallbackName);
      onFlash(
        `Arsip nilai (${scopeLabel}) berhasil diekspor ke format ${format.toUpperCase()}.`,
        'success'
      );
    } catch (err: any) {
      onFlash(err?.message || `Gagal mengekspor data nilai ke ${format.toUpperCase()}.`, 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Pemeriksaan Akhir &amp; Cetak Rapor Massal
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Periksa kelengkapan nilai kiriman dari Modul Wali Kelas — TA {sekolah.tahun_ajaran}{' '}
            ({sekolah.semester}), sahkan pemeriksaan akhir, cetak rapor massal, atau ekspor arsip
            nilai ke Excel/CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
          <button
            type="button"
            disabled={loading || exportingFormat !== null}
            onClick={() => handleExportArchive('xlsx')}
            title="Ekspor leger nilai lengkap & ringkasan kelas ke Microsoft Excel (.xlsx)"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>
              {exportingFormat === 'xlsx' ? 'Menyiapkan Excel...' : 'Ekspor Excel (.xlsx)'}
            </span>
          </button>

          <button
            type="button"
            disabled={loading || exportingFormat !== null}
            onClick={() => handleExportArchive('csv')}
            title="Ekspor data nilai ke format CSV (UTF-8) untuk pengarsipan eksternal"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{exportingFormat === 'csv' ? 'Menyiapkan CSV...' : 'Ekspor CSV'}</span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Santri</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '—' : metrics.totalSantri}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            {metrics.mapelLengkap} nilai mapel lengkap
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Menunggu Pemeriksaan Akhir</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-sky-700">
            {loading ? '—' : metrics.menungguPemeriksaan}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Kiriman baru dari Wali Kelas</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Disahkan · Siap Cetak Massal</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {loading ? '—' : metrics.siapCetak}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Lolos pemeriksaan akhir Admin</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Belum Dikirim Wali Kelas</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {loading ? '—' : metrics.belumDikirim}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Masih di Modul Wali Kelas</div>
        </div>
      </div>

      {/* Ringkasan Per Kelas & Panel Cetak Massal */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Status Kesiapan Rombel Kelas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih kelas untuk memfokuskan pemeriksaan akhir, mengesahkan seluruh santri kelas,
              atau mencetak rapor massal PDF.
            </p>
          </div>
          {activePrintKelas && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!activePrintKelas.allVerified && activePrintKelas.santriMapelLengkapCount > 0 && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    handleVerifyAction('verify', { kelasId: activePrintKelas.kelasId })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {busyKey === `verify-kelas-${activePrintKelas.kelasId}`
                      ? 'Mengesahkan...'
                      : `Sahkan Kelas ${activePrintKelas.namaKelas}`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleTriggerBulkPrint(activePrintKelas)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  Cetak Rapor Massal Kelas {activePrintKelas.namaKelas}
                  {activePrintKelas.allVerified ? ' (Terverifikasi)' : ''}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Inline confirmation when printing a class that still has unverified students */}
        {confirmUnverifiedPrintKelasId && activePrintKelas?.kelasId === confirmUnverifiedPrintKelasId && (
          <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Pemeriksaan akhir Kelas {activePrintKelas.namaKelas} belum 100% disahkan (
                  {activePrintKelas.santriVerifiedCount}/{activePrintKelas.totalSantri} santri
                  disahkan, {activePrintKelas.santriSubmittedCount}/{activePrintKelas.totalSantri}{' '}
                  dikirim Wali Kelas).
                </div>
                <div className="text-amber-800 mt-0.5">
                  Disarankan mengesahkan pemeriksaan akhir terlebih dahulu sebelum cetak massal,
                  atau lanjutkan bila hanya ingin meninjau pratinjau cetak.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activePrintKelas.santriMapelLengkapCount > 0 && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    handleVerifyAction('verify', { kelasId: activePrintKelas.kelasId })
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Sahkan yang Lengkap Dulu
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setConfirmUnverifiedPrintKelasId(null);
                  onPrintKelas(activePrintKelas.kelasId);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 rounded-md whitespace-nowrap cursor-pointer"
              >
                Tetap Buka Cetak Massal
              </button>
              <button
                type="button"
                onClick={() => setConfirmUnverifiedPrintKelasId(null)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {loading ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-500">
              Memuat ringkasan kelas...
            </div>
          ) : kelasSummary.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-500">
              Belum ada data rombel kelas.
            </div>
          ) : (
            kelasSummary.map((ks) => {
              const active = selectedKelasId === ks.kelasId;
              return (
                <div
                  key={ks.kelasId}
                  onClick={() => {
                    setSelectedKelasId(active ? 0 : ks.kelasId);
                    setConfirmUnverifiedPrintKelasId(null);
                  }}
                  className={`p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-50/70 border-emerald-500'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">
                        Kelas {ks.namaKelas}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          · Fase {ks.fase}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Wali Kelas: {ks.waliKelas}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      {ks.totalSantri} santri
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-4 gap-1 text-[11px] font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Mapel</div>
                      <div
                        className={
                          ks.allMapelLengkap
                            ? 'text-emerald-700 font-semibold'
                            : 'text-amber-700 font-semibold'
                        }
                      >
                        {ks.santriMapelLengkapCount}/{ks.totalSantri}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Verif Wali</div>
                      <div className="text-teal-700 font-semibold">
                        {ks.santriWaliVerifiedCount}/{ks.totalSantri}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Dikirim</div>
                      <div className="text-sky-700 font-semibold">
                        {ks.santriSubmittedCount}/{ks.totalSantri}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Disahkan</div>
                      <div
                        className={
                          ks.allVerified
                            ? 'text-emerald-700 font-bold'
                            : 'text-slate-600 font-semibold'
                        }
                      >
                        {ks.santriVerifiedCount}/{ks.totalSantri}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Inline Return-to-Wali Modal/Bar */}
      {returnTarget && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
          <div className="text-sm font-semibold text-amber-950">
            Kembalikan ke Modul Wali Kelas — {returnTarget.label}
          </div>
          <p className="text-xs text-amber-900">
            Tuliskan catatan perbaikan agar Wali Kelas segera mengetahui data yang perlu dilengkapi
            atau diperbaiki sebelum dikirim ulang.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="Contoh: Lengkapi predikat Pramuka dan cek ulang nilai Bahasa Arab..."
              className="flex-1 h-9 px-3 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-600"
            />
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                handleVerifyAction('return', {
                  santriIds: returnTarget.mode === 'santri' ? [returnTarget.id] : undefined,
                  kelasId: returnTarget.mode === 'kelas' ? returnTarget.id : undefined,
                  catatanAdmin: returnNote,
                })
              }
              className="px-4 h-9 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Kirim Catatan &amp; Kembalikan
            </button>
            <button
              type="button"
              onClick={() => {
                setReturnTarget(null);
                setReturnNote('');
              }}
              className="px-3 h-9 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Detail Table Pemeriksaan Akhir Per Santri */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(Number(e.target.value))}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            >
              <option value={0}>Semua Kelas ({items.length} Santri)</option>
              {kelasSummary.map((ks) => (
                <option key={ks.kelasId} value={ks.kelasId}>
                  Kelas {ks.namaKelas} ({ks.totalSantri} Santri)
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            >
              <option value="semua">Semua Status</option>
              <option value="dikirim_ke_admin">Menunggu Pemeriksaan Akhir (Kiriman Wali)</option>
              <option value="terverifikasi_admin">Disahkan · Siap Cetak Massal</option>
              <option value="diverifikasi_wali">Diverifikasi Wali (Belum Dikirim)</option>
              <option value="belum_dikirim">Belum Diproses Wali</option>
              <option value="belum_lengkap">Nilai Mapel Belum Lengkap</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama santri atau NIS..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Santri &amp; Kelas</th>
                <th className="py-3 px-4">Nilai Mapel (Guru)</th>
                <th className="py-3 px-4">Kepesantrenan, Pramuka &amp; Absen</th>
                <th className="py-3 px-4">Status Pemeriksaan Akhir</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-xs text-slate-500">
                    Memuat daftar pemeriksaan akhir santri...
                  </td>
                </tr>
              )}
              {!loading && filteredItems.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-xs text-slate-500">
                    Tidak ada santri yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              )}
              {!loading &&
                filteredItems.map((item) => {
                  const isExpanded = expandedId === item.santriId;
                  const meta = getStatusMeta(item);
                  const pct =
                    item.targetMapelCount > 0
                      ? Math.min(
                          100,
                          Math.round((item.filledMapelCount / item.targetMapelCount) * 100)
                        )
                      : 0;

                  return (
                    <React.Fragment key={item.santriId}>
                      <tr className="hover:bg-slate-50/70 transition-colors align-middle">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : item.santriId)}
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
                                {item.namaLengkap}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                NIS {item.nis || '—'} · Kelas {item.namaKelas}
                              </div>
                            </div>
                          </button>
                        </td>

                        <td className="py-3 px-4 min-w-[170px]">
                          <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                            <span
                              className={
                                item.isMapelLengkap
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {item.filledMapelCount}/{item.targetMapelCount} Mapel
                            </span>
                            <span className="text-slate-600">
                              Rata: {item.rataRata !== null ? item.rataRata.toFixed(1) : '—'}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                item.isMapelLengkap ? 'bg-emerald-600' : 'bg-amber-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-3 px-4 text-xs">
                          <div className="text-slate-700">
                            Tahfidz:{' '}
                            <span className="font-medium text-slate-900">
                              {item.tahfidz || 'Belum'}
                            </span>{' '}
                            · Pramuka:{' '}
                            <span
                              className={
                                item.pramukaPredikat
                                  ? 'font-semibold text-emerald-700'
                                  : 'font-medium text-amber-700'
                              }
                            >
                              {item.pramukaPredikat || 'Belum'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                            S:{item.sakit} · I:{item.izin} · A:{item.alpha} · P5RA:{' '}
                            {item.p5raPredikat || '—'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-xs">
                          <div className={meta.textClass}>{meta.label}</div>
                          {meta.detail && (
                            <div className="text-[11px] text-slate-500 mt-0.5">{meta.detail}</div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.submissionStatus !== 'terverifikasi_admin' &&
                              item.isMapelLengkap && (
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={() =>
                                    handleVerifyAction('verify', { santriIds: [item.santriId] })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Sahkan</span>
                                </button>
                              )}

                            {item.submissionStatus !== 'belum_dikirim' && (
                              <button
                                type="button"
                                title="Kembalikan ke Wali Kelas untuk perbaikan"
                                disabled={busyKey !== null}
                                onClick={() => {
                                  setReturnTarget({
                                    mode: 'santri',
                                    id: item.santriId,
                                    label: `${item.namaLengkap} (Kelas ${item.namaKelas})`,
                                  });
                                  setReturnNote('');
                                }}
                                className="inline-flex items-center justify-center p-1.5 text-slate-600 hover:text-amber-700 bg-white hover:bg-amber-50 border border-slate-200 rounded-md transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onPrintSantri(item.santriId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Cetak Rapor</span>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={5} className="px-5 py-4 border-t border-slate-100">
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-800">
                                  Detail Pemeriksaan Nilai — {item.namaLengkap} (Kelas{' '}
                                  {item.namaKelas})
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  {item.waliVerifiedAt
                                    ? `Diverifikasi Wali (${item.waliVerifiedByName}) pada ${formatTimeShort(
                                        item.waliVerifiedAt
                                      )}`
                                    : 'Belum diverifikasi Wali Kelas'}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                {item.mapelScores.map((ms) => (
                                  <div
                                    key={ms.mapelId}
                                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                      ms.nilaiAkhir !== null
                                        ? 'bg-white border-slate-200'
                                        : 'bg-amber-50/70 border-amber-200'
                                    }`}
                                  >
                                    <span className="text-slate-700 truncate" title={ms.namaMapel}>
                                      {ms.namaMapel}
                                    </span>
                                    {ms.nilaiAkhir !== null ? (
                                      <span className="font-mono tabular-nums font-bold text-emerald-700 shrink-0">
                                        {Math.round(ms.nilaiAkhir)}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-medium text-amber-700 shrink-0">
                                        Kosong
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>

                              <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className="text-slate-500">Ekstrakurikuler Pramuka:</span>{' '}
                                  <span className="font-medium text-slate-800">
                                    {item.pramukaPredikat
                                      ? `${item.pramukaPredikat}${
                                          item.pramukaDeskripsi ? ` — ${item.pramukaDeskripsi}` : ''
                                        }`
                                      : 'Belum diisi'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500">Catatan Wali Kelas:</span>{' '}
                                  <span className="font-medium text-slate-800">
                                    {item.catatanWali || 'Belum diisi'}
                                  </span>
                                </div>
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
      </section>
    </div>
  );
}
