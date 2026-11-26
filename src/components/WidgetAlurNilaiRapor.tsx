import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  KelasRekapAlurItem,
  RaporSubmissionStatus,
  SantriRekapAlurItem,
  User,
} from '../types';

interface WidgetAlurNilaiRaporProps {
  user: User;
  items: SantriRekapAlurItem[];
  kelasSummary: KelasRekapAlurItem[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onUpdated: (rekapAlurNilai: SantriRekapAlurItem[], rekapAlurKelas: KelasRekapAlurItem[]) => void;
  onPrintSantri: (santriId: number) => void;
  onPrintKelas: (kelasId: number) => void;
  onNavigate: (page: string) => void;
  onFlash?: (msg: string, type?: 'success' | 'error') => void;
}

function formatTimeShort(ts: string | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function getStatusDisplay(
  item: SantriRekapAlurItem,
  isAdmin: boolean
): { label: string; textClass: string; subtext: string } {
  if (item.submissionStatus === 'terverifikasi_admin') {
    return {
      label: 'Disahkan Admin · Siap Cetak',
      textClass: 'text-emerald-700 font-semibold',
      subtext: item.verifiedAt
        ? `${item.verifiedByName || 'Admin'} · ${formatTimeShort(item.verifiedAt)}`
        : '',
    };
  }
  if (item.submissionStatus === 'dikirim_ke_admin') {
    return {
      label: isAdmin ? 'Masuk dari Wali Kelas' : 'Sudah Dikirim ke Admin',
      textClass: 'text-sky-700 font-semibold',
      subtext: item.submittedAt
        ? `${item.submittedByName || 'Wali Kelas'} · ${formatTimeShort(item.submittedAt)}`
        : '',
    };
  }
  if (item.submissionStatus === 'diverifikasi_wali') {
    return {
      label: isAdmin ? 'Diverifikasi Wali (Belum Dikirim)' : 'Terverifikasi Wali · Siap Kirim',
      textClass: 'text-teal-700 font-semibold',
      subtext: item.waliVerifiedAt
        ? `${item.waliVerifiedByName || 'Wali'} · ${formatTimeShort(item.waliVerifiedAt)}`
        : 'Siap dikirim ke Modul Admin',
    };
  }
  if (item.isMapelLengkap) {
    return {
      label: isAdmin ? 'Belum Diproses Wali Kelas' : 'Mapel Lengkap · Siap Diverifikasi',
      textClass: 'text-amber-700 font-semibold',
      subtext: isAdmin ? 'Menunggu proses & kirim dari Wali Kelas' : 'Klik Verifikasi & Proses lalu Kirim ke Admin',
    };
  }
  return {
    label: 'Menunggu Nilai Guru Mapel',
    textClass: 'text-slate-500 font-medium',
    subtext: `Kurang ${Math.max(0, item.targetMapelCount - item.filledMapelCount)} mata pelajaran`,
  };
}

export default function WidgetAlurNilaiRapor({
  user,
  items,
  kelasSummary,
  loading,
  refreshing,
  onRefresh,
  onUpdated,
  onPrintSantri,
  onPrintKelas,
  onNavigate,
  onFlash,
}: WidgetAlurNilaiRaporProps) {
  const isAdmin = user.role === 'admin';
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<
    'semua' | RaporSubmissionStatus | 'siap_verifikasi' | 'belum_lengkap'
  >('semua');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [localMsg, setLocalMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(
    null
  );

  const activePrintKelasId = useMemo(() => {
    if (selectedKelasId > 0) return selectedKelasId;
    return kelasSummary[0]?.kelasId ?? 0;
  }, [selectedKelasId, kelasSummary]);

  const activePrintKelas = useMemo(
    () => kelasSummary.find((k) => k.kelasId === activePrintKelasId) || null,
    [kelasSummary, activePrintKelasId]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (selectedKelasId > 0 && it.kelasId !== selectedKelasId) return false;
      if (statusFilter === 'dikirim_ke_admin' && it.submissionStatus !== 'dikirim_ke_admin') {
        return false;
      }
      if (statusFilter === 'terverifikasi_admin' && it.submissionStatus !== 'terverifikasi_admin') {
        return false;
      }
      if (statusFilter === 'diverifikasi_wali' && it.submissionStatus !== 'diverifikasi_wali') {
        return false;
      }
      if (statusFilter === 'belum_dikirim' && it.submissionStatus !== 'belum_dikirim') {
        return false;
      }
      if (
        statusFilter === 'siap_verifikasi' &&
        !(it.isMapelLengkap && it.submissionStatus === 'belum_dikirim')
      ) {
        return false;
      }
      if (statusFilter === 'belum_lengkap' && it.isMapelLengkap) {
        return false;
      }
      if (q) {
        const hay = `${it.namaLengkap} ${it.nis} ${it.nisn} ${it.namaKelas} ${it.kamarAsrama}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedKelasId, statusFilter, search]);

  const totals = useMemo(() => {
    const scoped =
      selectedKelasId > 0 ? items.filter((it) => it.kelasId === selectedKelasId) : items;
    const totalSantri = scoped.length;
    const mapelLengkap = scoped.filter((it) => it.isMapelLengkap).length;
    const waliVerified = scoped.filter(
      (it) =>
        it.submissionStatus === 'diverifikasi_wali' ||
        it.submissionStatus === 'dikirim_ke_admin' ||
        it.submissionStatus === 'terverifikasi_admin'
    ).length;
    const dikirim = scoped.filter(
      (it) =>
        it.submissionStatus === 'dikirim_ke_admin' ||
        it.submissionStatus === 'terverifikasi_admin'
    ).length;
    const terverifikasi = scoped.filter(
      (it) => it.submissionStatus === 'terverifikasi_admin'
    ).length;
    const siapKirimAdmin = scoped.filter(
      (it) =>
        it.isMapelLengkap &&
        (it.submissionStatus === 'diverifikasi_wali' || it.submissionStatus === 'dikirim_ke_admin')
    ).length;

    return {
      totalSantri,
      mapelLengkap,
      waliVerified,
      dikirim,
      terverifikasi,
      siapKirimAdmin,
    };
  }, [items, selectedKelasId]);

  const notify = (text: string, type: 'success' | 'error') => {
    setLocalMsg({ text, type });
    if (onFlash) onFlash(text, type);
  };

  const handleWaliVerifyProcess = async (santriIds?: number[], kelasId?: number) => {
    const key = santriIds?.length === 1 ? `wverif-${santriIds[0]}` : 'wverif-all';
    setSubmittingKey(key);
    setLocalMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapAlurKelas: KelasRekapAlurItem[];
        message: string;
      }>('/api/wali/verify-process', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: kelasId || (selectedKelasId > 0 ? selectedKelasId : undefined),
          santri_ids: santriIds,
        }),
      });
      onUpdated(res.rekapAlurNilai, res.rekapAlurKelas);
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal memverifikasi & memproses nilai wali kelas.', 'error');
    } finally {
      setSubmittingKey(null);
    }
  };

  const handleSubmitToAdmin = async (santriIds?: number[], kelasId?: number) => {
    const key = santriIds?.length === 1 ? `submit-${santriIds[0]}` : 'submit-all';
    setSubmittingKey(key);
    setLocalMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapAlurKelas: KelasRekapAlurItem[];
        message: string;
      }>('/api/dashboard/submit-to-admin', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: kelasId || (selectedKelasId > 0 ? selectedKelasId : undefined),
          santri_ids: santriIds,
          require_wali_verified: !isAdmin,
        }),
      });
      onUpdated(res.rekapAlurNilai, res.rekapAlurKelas);
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal mengirim nilai ke Modul Admin.', 'error');
    } finally {
      setSubmittingKey(null);
    }
  };

  const handleAdminVerify = async (
    action: 'verify' | 'return',
    santriIds?: number[],
    kelasId?: number
  ) => {
    const key =
      santriIds?.length === 1 ? `${action}-${santriIds[0]}` : `${action}-bulk`;
    setSubmittingKey(key);
    setLocalMsg(null);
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
          kelas_id: kelasId || (selectedKelasId > 0 ? selectedKelasId : undefined),
          santri_ids: santriIds,
        }),
      });
      onUpdated(res.rekapAlurNilai, res.rekapAlurKelas);
      notify(res.message, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal memproses pemeriksaan akhir nilai.', 'error');
    } finally {
      setSubmittingKey(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Section */}
      <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900">
            {isAdmin ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <ClipboardCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            )}
            <h2 className="text-base font-semibold tracking-tight">
              {isAdmin
                ? 'Pemeriksaan Akhir Kiriman Wali Kelas & Cetak Rapor'
                : 'Alur Nilai Otomatis: Guru Mapel → Verifikasi Wali → Kirim ke Admin'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            {isAdmin
              ? 'Nilai yang telah diverifikasi dan dikirim Wali Kelas masuk otomatis ke sini. Sahkan pemeriksaan akhir per kelas atau per santri sebelum melakukan cetak massal.'
              : 'Nilai dari Guru Mapel otomatis masuk ke Modul Wali Kelas. Verifikasi & proses kelengkapan nilai setiap santri, lalu kirim ke Modul Admin untuk pemeriksaan akhir & cetak massal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
          </button>

          {!isAdmin && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('ponpes_wali')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Buka Modul Wali Kelas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={submittingKey !== null || totals.mapelLengkap === 0}
                onClick={() => handleWaliVerifyProcess()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {submittingKey === 'wverif-all'
                    ? 'Memproses...'
                    : `Verifikasi & Proses (${totals.mapelLengkap})`}
                </span>
              </button>
              <button
                type="button"
                disabled={submittingKey !== null || totals.waliVerified === 0}
                onClick={() => handleSubmitToAdmin()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {submittingKey === 'submit-all'
                    ? 'Mengirim...'
                    : `Kirim ke Modul Admin (${totals.waliVerified})`}
                </span>
              </button>
            </>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('pemeriksaan_admin')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Buka Modul Pemeriksaan Akhir</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {totals.mapelLengkap > 0 && (
                <button
                  type="button"
                  disabled={submittingKey !== null}
                  onClick={() => handleAdminVerify('verify')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {submittingKey === 'verify-bulk'
                      ? 'Mengesahkan...'
                      : selectedKelasId > 0
                      ? 'Sahkan Kelas Ini'
                      : 'Sahkan Semua Siap'}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {localMsg && (
        <div
          className={`px-5 py-2.5 text-xs font-medium border-b flex items-center justify-between gap-3 ${
            localMsg.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{localMsg.text}</span>
          <button
            type="button"
            onClick={() => setLocalMsg(null)}
            className="text-current opacity-70 hover:opacity-100 font-semibold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Summary Strip (4 Tahap) */}
      <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
        <div>
          <div className="text-slate-500">1. Nilai Mapel Lengkap</div>
          <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-slate-900">
            {totals.mapelLengkap} / {totals.totalSantri}{' '}
            <span className="font-sans text-[11px] font-normal text-slate-500">santri</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500">2. Terverifikasi Wali</div>
          <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-teal-700">
            {totals.waliVerified} / {totals.totalSantri}{' '}
            <span className="font-sans text-[11px] font-normal text-slate-500">santri</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500">3. Dikirim ke Admin</div>
          <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-sky-700">
            {totals.dikirim} / {totals.totalSantri}{' '}
            <span className="font-sans text-[11px] font-normal text-slate-500">santri</span>
          </div>
        </div>
        <div>
          <div className="text-slate-500">4. Disahkan Admin</div>
          <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-emerald-700">
            {totals.terverifikasi} / {totals.totalSantri}{' '}
            <span className="font-sans text-[11px] font-normal text-slate-500">santri</span>
          </div>
        </div>
      </div>

      {/* Admin: Class Overview Cards & Bulk Print Bar */}
      {isAdmin && kelasSummary.length > 0 && (
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {kelasSummary.map((ks) => {
              const active = selectedKelasId === ks.kelasId;
              return (
                <button
                  key={ks.kelasId}
                  type="button"
                  onClick={() => setSelectedKelasId(active ? 0 : ks.kelasId)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-50/70 border-emerald-500'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900">
                      Kelas {ks.namaKelas}{' '}
                      <span className="text-xs font-normal text-slate-500">· Fase {ks.fase}</span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600">
                      {ks.totalSantri} santri
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    Wali: {ks.waliKelas}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    <span
                      className={
                        ks.allMapelLengkap
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      Mapel {ks.santriMapelLengkapCount}/{ks.totalSantri}
                    </span>
                    <span className="text-sky-700 font-medium">
                      Kirim {ks.santriSubmittedCount}/{ks.totalSantri}
                    </span>
                    <span
                      className={
                        ks.allVerified
                          ? 'text-emerald-700 font-semibold'
                          : 'text-slate-500'
                      }
                    >
                      Sah {ks.santriVerifiedCount}/{ks.totalSantri}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cetak Massal Satu Kelas — Khusus Admin */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[220px]">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Cetak Rapor Massal Satu Kelas (Admin)
                </label>
                <select
                  value={activePrintKelasId}
                  onChange={(e) => setSelectedKelasId(Number(e.target.value))}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                >
                  {kelasSummary.map((ks) => (
                    <option key={ks.kelasId} value={ks.kelasId}>
                      Kelas {ks.namaKelas} (Fase {ks.fase}) — Dikirim {ks.santriSubmittedCount}/
                      {ks.totalSantri}, Disahkan {ks.santriVerifiedCount}/{ks.totalSantri}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={!activePrintKelasId}
                onClick={() => onPrintKelas(activePrintKelasId)}
                className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Rapor Massal Kelas {activePrintKelas?.namaKelas || ''}</span>
              </button>
            </div>
            {activePrintKelas && (
              <div className="text-[11px] text-slate-600">
                {activePrintKelas.allVerified ? (
                  <span className="text-emerald-700 font-semibold">
                    Seluruh data Kelas {activePrintKelas.namaKelas} lolos pemeriksaan akhir Admin.
                  </span>
                ) : activePrintKelas.allSubmitted ? (
                  <span className="text-sky-700 font-medium">
                    Wali kelas sudah mengirim seluruh santri Kelas {activePrintKelas.namaKelas}.
                    Lakukan pemeriksaan akhir lalu sahkan sebelum cetak massal.
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">
                    Kelas {activePrintKelas.namaKelas}: {activePrintKelas.santriSubmittedCount}/
                    {activePrintKelas.totalSantri} santri sudah dikirim Wali Kelas.
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && kelasSummary.length > 1 && (
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(Number(e.target.value))}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            >
              <option value={0}>Semua Kelas</option>
              {kelasSummary.map((ks) => (
                <option key={ks.kelasId} value={ks.kelasId}>
                  Kelas {ks.namaKelas}
                </option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
          >
            <option value="semua">Semua Status ({items.length})</option>
            {!isAdmin && <option value="siap_verifikasi">Siap Diverifikasi Wali</option>}
            <option value="diverifikasi_wali">Terverifikasi Wali (Siap Kirim Admin)</option>
            <option value="dikirim_ke_admin">
              {isAdmin ? 'Kiriman Wali (Menunggu Pemeriksaan Akhir)' : 'Sudah Dikirim ke Admin'}
            </option>
            <option value="terverifikasi_admin">Disahkan Admin · Siap Cetak</option>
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

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Santri &amp; Kelas</th>
              <th className="py-3 px-4">Nilai Guru Mapel</th>
              <th className="py-3 px-4">Kepesantrenan &amp; Pramuka</th>
              <th className="py-3 px-4">Status Alur Rapor</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">
                {isAdmin ? 'Pemeriksaan & Cetak' : 'Verifikasi & Kirim'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && (
              <tr>
                <td colSpan={5} className="py-10 px-4 text-center text-xs text-slate-500">
                  Memuat rekap nilai otomatis dari Guru Mapel...
                </td>
              </tr>
            )}

            {!loading && filteredItems.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 px-4 text-center text-xs text-slate-500">
                  Tidak ada data santri yang cocok dengan filter saat ini.
                </td>
              </tr>
            )}

            {!loading &&
              filteredItems.map((item) => {
                const isExpanded = expandedId === item.santriId;
                const pct =
                  item.targetMapelCount > 0
                    ? Math.min(100, Math.round((item.filledMapelCount / item.targetMapelCount) * 100))
                    : 0;
                const status = getStatusDisplay(item, isAdmin);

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

                      <td className="py-3 px-4 min-w-[175px]">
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
                            className={`h-full transition-all ${
                              item.isMapelLengkap ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {!item.isMapelLengkap && item.missingMapels.length > 0 && (
                          <div className="mt-1 text-[11px] text-slate-500 truncate max-w-[210px]">
                            Belum: {item.missingMapels.slice(0, 2).join(', ')}
                            {item.missingMapels.length > 2
                              ? ` +${item.missingMapels.length - 2}`
                              : ''}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs">
                        <div className="text-slate-700">
                          Tahfidz:{' '}
                          <span className="font-medium text-slate-900">
                            {item.tahfidz || 'Belum diisi'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px]">
                          Pramuka:{' '}
                          {item.pramukaPredikat ? (
                            <span className="font-semibold text-emerald-700">
                              {item.pramukaPredikat}
                            </span>
                          ) : (
                            <span className="text-amber-700 font-medium">Belum diisi</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-xs">
                        <div className={status.textClass}>{status.label}</div>
                        {status.subtext && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{status.subtext}</div>
                        )}
                        {item.catatanAdmin && item.submissionStatus === 'belum_dikirim' && (
                          <div className="mt-1 inline-flex items-start gap-1 text-[11px] text-amber-800 font-medium">
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                            <span>Revisi Admin: {item.catatanAdmin}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isAdmin ? (
                          <div className="inline-flex items-center gap-1.5">
                            {item.submissionStatus !== 'terverifikasi_admin' &&
                              item.isMapelLengkap && (
                                <button
                                  type="button"
                                  disabled={submittingKey !== null}
                                  onClick={() => handleAdminVerify('verify', [item.santriId])}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Sahkan</span>
                                </button>
                              )}
                            {item.submissionStatus !== 'belum_dikirim' && (
                              <button
                                type="button"
                                title="Kembalikan ke Wali Kelas untuk revisi"
                                disabled={submittingKey !== null}
                                onClick={() => handleAdminVerify('return', [item.santriId])}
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
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {!item.isMapelLengkap ? (
                              <button
                                type="button"
                                onClick={() => setExpandedId(isExpanded ? null : item.santriId)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <span>Lihat Mapel Kurang</span>
                              </button>
                            ) : item.submissionStatus === 'belum_dikirim' ? (
                              <button
                                type="button"
                                disabled={submittingKey !== null}
                                onClick={() =>
                                  handleWaliVerifyProcess([item.santriId], item.kelasId)
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {submittingKey === `wverif-${item.santriId}`
                                    ? 'Memproses...'
                                    : 'Verifikasi & Proses'}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={submittingKey !== null}
                                onClick={() => handleSubmitToAdmin([item.santriId], item.kelasId)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                                  item.submissionStatus === 'diverifikasi_wali'
                                    ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                                    : 'text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200'
                                }`}
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>
                                  {submittingKey === `submit-${item.santriId}`
                                    ? 'Mengirim...'
                                    : item.submissionStatus === 'diverifikasi_wali'
                                    ? 'Kirim ke Admin'
                                    : 'Kirim Ulang'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={5} className="px-5 py-4 border-t border-slate-100">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-slate-800">
                                Rincian Otomatis Nilai Mata Pelajaran — {item.namaLengkap}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                {item.filledMapelCount} dari {item.targetMapelCount} mapel terisi
                              </div>
                            </div>

                            {item.mapelScores.length === 0 ? (
                              <div className="text-xs text-slate-500">
                                Belum ada mata pelajaran terdaftar.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                {item.mapelScores.map((ms) => (
                                  <div
                                    key={ms.mapelId}
                                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                      ms.nilaiAkhir !== null
                                        ? 'bg-white border-slate-200'
                                        : 'bg-amber-50/60 border-amber-200'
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
                            )}

                            <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                              <div>
                                <span className="text-slate-500">Kepesantrenan (Tahfidz):</span>{' '}
                                <span className="font-medium text-slate-800">
                                  {item.tahfidz || 'Belum diisi di menu Kepesantrenan'}
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500">Ekstrakurikuler Pramuka:</span>{' '}
                                <span className="font-medium text-slate-800">
                                  {item.pramukaPredikat
                                    ? `${item.pramukaPredikat}${
                                        item.pramukaDeskripsi ? ` — ${item.pramukaDeskripsi}` : ''
                                      }`
                                    : 'Belum diisi di menu Kepesantrenan'}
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
  );
}
