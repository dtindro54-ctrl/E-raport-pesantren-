import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  RefreshCw,
  Save,
  Search,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import PresensiQrCheckinView from './PresensiQrCheckinView';
import type {
  PresensiHarianResponse,
  PresensiStatus,
  Sekolah,
  User,
} from '../types';

interface PresensiHarianModuleProps {
  sekolah: Sekolah;
  user: User;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

const SESI_OPTIONS = ['Harian Pagi', 'KBM Siang', 'Halaqah Tahfidz', 'Shalat Berjamaah'];
const DURATION_OPTIONS = [
  { value: 15, label: '15 Menit' },
  { value: 30, label: '30 Menit' },
  { value: 60, label: '60 Menit' },
  { value: 120, label: '2 Jam' },
];

const STATUS_BUTTONS: { value: PresensiStatus; label: string; activeClass: string }[] = [
  { value: 'H', label: 'Hadir', activeClass: 'bg-emerald-700 text-white' },
  { value: 'S', label: 'Sakit', activeClass: 'bg-amber-600 text-white' },
  { value: 'I', label: 'Izin', activeClass: 'bg-sky-700 text-white' },
  { value: 'A', label: 'Alpha', activeClass: 'bg-red-600 text-white' },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCountdown(expiresAt: number, nowSec: number): string {
  const diff = Math.max(0, expiresAt - nowSec);
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTime(ts?: string): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export default function PresensiHarianModule({
  sekolah,
  user,
  onFlash,
}: PresensiHarianModuleProps) {
  const [data, setData] = useState<PresensiHarianResponse | null>(null);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [tanggal, setTanggal] = useState<string>(getTodayIso);
  const [sesi, setSesi] = useState<string>(SESI_OPTIONS[0]);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);

  const [loading, setLoading] = useState(true);
  const [creatingQr, setCreatingQr] = useState(false);
  const [closingQr, setClosingQr] = useState(false);
  const [savingRecords, setSavingRecords] = useState(false);
  const [syncingRapor, setSyncingRapor] = useState(false);

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [kioskToken, setKioskToken] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  // Local editable attendance draft map: santriId -> { status, keterangan }
  const [draftMap, setDraftMap] = useState<
    Record<number, { status: PresensiStatus | ''; keterangan: string }>
  >({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const loadData = useCallback(
    async (opts?: { silent?: boolean; kelasId?: number; tgl?: string; sesiVal?: string }) => {
      if (!opts?.silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        const kId = opts?.kelasId ?? selectedKelasId;
        const t = opts?.tgl ?? tanggal;
        const s = opts?.sesiVal ?? sesi;
        if (kId) params.set('kelas_id', String(kId));
        if (t) params.set('tanggal', t);
        if (s) params.set('sesi', s);

        const res = await apiFetch<PresensiHarianResponse>(`/api/presensi?${params.toString()}`);
        setData(res);
        if (res.selectedKelasId && res.selectedKelasId !== selectedKelasId) {
          setSelectedKelasId(res.selectedKelasId);
        }

        // Only reset draft when not silent polling with unsaved manual edits
        if (!opts?.silent || !hasUnsavedChanges) {
          const nextDraft: Record<number, { status: PresensiStatus | ''; keterangan: string }> = {};
          for (const santri of res.santris) {
            const rec = res.recordsMap[santri.id];
            nextDraft[santri.id] = {
              status: rec?.status || '',
              keterangan: rec?.keterangan || '',
            };
          }
          setDraftMap(nextDraft);
          if (!opts?.silent) setHasUnsavedChanges(false);
        }
      } catch (err: any) {
        if (!opts?.silent) {
          onFlash(err?.message || 'Gagal memuat data presensi harian.', 'error');
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [selectedKelasId, tanggal, sesi, hasUnsavedChanges, onFlash]
  );

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKelasId, tanggal, sesi]);

  // Countdown tick every second
  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeSession = data?.activeSession ?? null;
  const sessionIsLive = Boolean(
    activeSession && activeSession.is_active === 1 && activeSession.expires_at > nowSec
  );

  // Auto-poll live QR check-ins every 5 seconds while QR session is active
  useEffect(() => {
    if (!sessionIsLive || kioskToken) return;
    const interval = setInterval(() => {
      loadData({ silent: true });
    }, 5000);
    return () => clearInterval(interval);
  }, [sessionIsLive, kioskToken, loadData]);

  const checkinUrl = useMemo(() => {
    if (!activeSession) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?presensi=${encodeURIComponent(activeSession.token)}`;
  }, [activeSession]);

  // Render crisp QR code image whenever active session changes
  useEffect(() => {
    let active = true;
    if (!checkinUrl || !sessionIsLive) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(checkinUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [checkinUrl, sessionIsLive]);

  const handleGenerateQr = async () => {
    if (!selectedKelasId) return;
    setCreatingQr(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/presensi/session', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          tanggal,
          sesi,
          duration_minutes: durationMinutes,
        }),
      });
      onFlash(res.message || 'QR Code presensi berhasil dibuat!', 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal membuat QR Code presensi.', 'error');
    } finally {
      setCreatingQr(false);
    }
  };

  const handleCloseQr = async () => {
    if (!activeSession) return;
    setClosingQr(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/presensi/session/${activeSession.id}/close`,
        { method: 'POST' }
      );
      onFlash(res.message || 'Sesi QR ditutup.', 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menutup sesi QR.', 'error');
    } finally {
      setClosingQr(false);
    }
  };

  const handleCopyLink = async () => {
    if (!checkinUrl) return;
    try {
      await navigator.clipboard.writeText(checkinUrl);
      setCopied(true);
      onFlash('Tautan presensi QR disalin ke clipboard.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onFlash('Gagal menyalin tautan presensi.', 'error');
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !activeSession) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    const safeKelas = (activeSession.nama_kelas || 'Kelas').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `QR_Presensi_${safeKelas}_${activeSession.tanggal}_${activeSession.short_code}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const setSantriStatus = (santriId: number, status: PresensiStatus) => {
    setDraftMap((prev) => ({
      ...prev,
      [santriId]: {
        status,
        keterangan: prev[santriId]?.keterangan || '',
      },
    }));
    setHasUnsavedChanges(true);
  };

  const setSantriNote = (santriId: number, keterangan: string) => {
    setDraftMap((prev) => ({
      ...prev,
      [santriId]: {
        status: prev[santriId]?.status || 'H',
        keterangan,
      },
    }));
    setHasUnsavedChanges(true);
  };

  const handleMarkAllPresent = () => {
    if (!data) return;
    const next: Record<number, { status: PresensiStatus | ''; keterangan: string }> = { ...draftMap };
    for (const s of data.santris) {
      if (!next[s.id]?.status) {
        next[s.id] = { status: 'H', keterangan: next[s.id]?.keterangan || '' };
      }
    }
    setDraftMap(next);
    setHasUnsavedChanges(true);
  };

  const handleSaveRecords = async () => {
    if (!selectedKelasId || !data) return;
    const records = data.santris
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
      onFlash('Pilih minimal satu status kehadiran santri sebelum menyimpan.', 'error');
      return;
    }

    setSavingRecords(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/presensi/records', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          tanggal,
          sesi,
          records,
        }),
      });
      setHasUnsavedChanges(false);
      onFlash(res.message || 'Presensi harian berhasil disimpan!', 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan presensi harian.', 'error');
    } finally {
      setSavingRecords(false);
    }
  };

  const handleSyncToRapor = async () => {
    if (!selectedKelasId) return;
    setSyncingRapor(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/presensi/sync-rapor', {
        method: 'POST',
        body: JSON.stringify({ kelas_id: selectedKelasId }),
      });
      onFlash(res.message || 'Rekap absensi berhasil disinkronkan ke Rapor!', 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyinkronkan absensi ke rapor.', 'error');
    } finally {
      setSyncingRapor(false);
    }
  };

  const filteredSantris = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.santris;
    return data.santris.filter(
      (s) =>
        s.nama_lengkap.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        (s.kamar_asrama || '').toLowerCase().includes(q)
    );
  }, [data, search]);

  const currentKelasName = useMemo(
    () => data?.kelasList.find((k) => k.id === selectedKelasId)?.nama_kelas || '',
    [data, selectedKelasId]
  );

  // If teacher opens Kiosk / Scan Preview mode inside app
  if (kioskToken) {
    return (
      <PresensiQrCheckinView
        token={kioskToken}
        exitLabel="Kembali ke Panel Wali Kelas"
        onExit={() => {
          setKioskToken(null);
          loadData();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Absensi Harian Digital &amp; QR Code
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Catat kehadiran santri per sesi secara digital atau melalui scan QR. Setiap absensi tersimpan otomatis masuk ke rekap bulanan wali kelas, rapor, dan ekspor admin secara transparan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Perbarui</span>
          </button>
          {(user.role === 'admin' || user.role === 'wali_kelas') && (
            <button
              type="button"
              onClick={handleSyncToRapor}
              disabled={syncingRapor || !selectedKelasId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>{syncingRapor ? 'Menyinkronkan...' : 'Sinkronkan Rekap S/I/A ke Rapor'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Session Selector Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Rombel Kelas</label>
            <select
              value={selectedKelasId}
              onChange={(e) => {
                setHasUnsavedChanges(false);
                setSelectedKelasId(Number(e.target.value));
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {(data?.kelasList ?? []).map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas} (Fase {k.fase})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Tanggal Presensi</label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => {
                setHasUnsavedChanges(false);
                setTanggal(e.target.value);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Sesi Kegiatan</label>
            <select
              value={sesi}
              onChange={(e) => {
                setHasUnsavedChanges(false);
                setSesi(e.target.value);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {SESI_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Masa Berlaku QR Baru
            </label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Hadir</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {loading && !data ? '—' : data?.summary.hadir ?? 0}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {data?.summary.totalSantri ?? 0} ({data?.summary.hadirQr ?? 0} via QR)
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Sakit / Izin</div>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-bold text-amber-700">
              {loading && !data ? '—' : data?.summary.sakit ?? 0}
            </span>
            <span className="text-xs text-slate-500">
              Sakit · {data?.summary.izin ?? 0} Izin
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Alpha (Tanpa Keterangan)</div>
          <div
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              (data?.summary.alpha ?? 0) > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {loading && !data ? '—' : data?.summary.alpha ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Belum Tercatat</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading && !data ? '—' : data?.summary.belumTercatat ?? 0}
          </div>
        </div>
      </div>

      {/* Two-Column Split: QR Code Generator Panel (Left 4 cols) + Attendance Roster (Right 8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* QR Code Generator & Display Card */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              QR Code Presensi {currentKelasName ? `Kelas ${currentKelasName}` : ''}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {sekolah.nama_madrasah} · {tanggal} · {sesi}
            </p>
          </div>

          {sessionIsLive && activeSession ? (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code Presensi Kelas ${activeSession.nama_kelas} ${activeSession.short_code}`}
                    className="w-56 h-56 rounded-lg bg-white p-2 border border-slate-200"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-500">
                    Menghasilkan QR Code...
                  </div>
                )}

                <div className="mt-3 text-center space-y-1">
                  <div className="text-xs text-slate-500">Kode Sesi Unik</div>
                  <div className="text-lg font-bold font-mono tracking-wider tabular-nums text-slate-900">
                    {activeSession.short_code}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-emerald-700 font-semibold">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Berlaku {formatCountdown(activeSession.expires_at, nowSec)}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Disalin' : 'Salin Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQrPng}
                  disabled={!qrDataUrl}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PNG</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setKioskToken(activeSession.token)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Layar Check-In / Kiosk QR</span>
              </button>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleGenerateQr}
                  disabled={creatingQr}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {creatingQr ? 'Memperbarui...' : 'Buat Ulang QR Baru'}
                </button>
                <button
                  type="button"
                  onClick={handleCloseQr}
                  disabled={closingQr}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{closingQr ? 'Menutup...' : 'Tutup Sesi QR'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <QrCode className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900">
                  Belum Ada QR Code Aktif
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Buat QR Code unik untuk sesi <strong>{sesi}</strong> tanggal{' '}
                  <span className="font-mono tabular-nums">{tanggal}</span>. Santri atau musyrif cukup memindai QR untuk mencatat kehadiran otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateQr}
                disabled={creatingQr || !selectedKelasId}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>{creatingQr ? 'Membuat QR Code...' : 'Buat QR Code Presensi'}</span>
              </button>
            </div>
          )}

          {/* Recent QR Sessions History */}
          {data && data.recentSessions.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="text-xs font-semibold text-slate-700">Riwayat Sesi QR Kelas Ini</div>
              <div className="divide-y divide-slate-100">
                {data.recentSessions.slice(0, 4).map((rs) => {
                  const isOpen = rs.is_active === 1 && rs.expires_at > nowSec;
                  return (
                    <div
                      key={rs.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 truncate">
                          {rs.sesi} · <span className="font-mono tabular-nums">{rs.tanggal}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Kode {rs.short_code} · {rs.scan_count ?? 0} scan QR
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isOpen ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {isOpen ? 'Aktif' : 'Selesai'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Attendance Roster & Quick Manual Controls */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Presensi Santri {currentKelasName ? `· Kelas ${currentKelasName}` : ''}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Status diperbarui otomatis setiap 5 detik saat QR aktif. Wali kelas dapat mengoreksi manual kapan saja.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleMarkAllPresent}
                disabled={!data || data.santris.length === 0}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                Tandai Belum Absen Hadir
              </button>
              <button
                type="button"
                onClick={handleSaveRecords}
                disabled={savingRecords || !hasUnsavedChanges}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingRecords ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>

          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari santri, NIS, asrama..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            {hasUnsavedChanges && (
              <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
                Ada perubahan manual belum disimpan
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Santri</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status Kehadiran</th>
                  <th className="py-3 px-4 whitespace-nowrap">Metode &amp; Waktu</th>
                  <th className="py-3 px-4">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && !data && (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-xs text-slate-500">
                      Memuat daftar presensi santri...
                    </td>
                  </tr>
                )}

                {!loading && filteredSantris.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-xs text-slate-500">
                      {search
                        ? 'Tidak ada santri yang sesuai dengan pencarian.'
                        : 'Belum ada santri terdaftar pada kelas ini.'}
                    </td>
                  </tr>
                )}

                {filteredSantris.map((s) => {
                  const saved = data?.recordsMap[s.id];
                  const draft = draftMap[s.id] || { status: '', keterangan: '' };

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 align-middle">
                        <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {s.nama_lengkap}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {s.nis || '—'}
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
                                onClick={() => setSantriStatus(s.id, btn.value)}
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

                      <td className="py-3 px-4 align-middle whitespace-nowrap text-xs">
                        {saved ? (
                          <div>
                            <div
                              className={`font-medium ${
                                saved.metode === 'qr' ? 'text-emerald-700' : 'text-slate-700'
                              }`}
                            >
                              {saved.metode === 'qr' ? 'Scan QR' : 'Manual'}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500">
                              {formatTime(saved.recorded_at)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum dicatat</span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-middle min-w-[160px]">
                        <input
                          type="text"
                          value={draft.keterangan}
                          onChange={(e) => setSantriNote(s.id, e.target.value)}
                          placeholder="Catatan opsional..."
                          className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
