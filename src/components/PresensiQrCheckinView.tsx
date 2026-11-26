import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  QrCode,
  Search,
  UserCheck,
} from 'lucide-react';
import type { PublicPresensiSessionResponse } from '../types';

interface PresensiQrCheckinViewProps {
  token: string;
  onExit?: () => void;
  exitLabel?: string;
}

function formatRemaining(expiresAt: number, nowSec: number): string {
  const diff = Math.max(0, expiresAt - nowSec);
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTimeOnly(ts: string | null): string {
  if (!ts) return '';
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export default function PresensiQrCheckinView({
  token,
  onExit,
  exitLabel = 'Kembali ke Aplikasi',
}: PresensiQrCheckinViewProps) {
  const [data, setData] = useState<PublicPresensiSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedSantriId, setSelectedSantriId] = useState<number>(0);
  const [nisVerify, setNisVerify] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/presensi/public/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Sesi QR presensi tidak ditemukan.');
      }
      setData(json as PublicPresensiSessionResponse);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat sesi presensi QR.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const isExpired = useMemo(() => {
    if (!data) return false;
    return data.expired || data.session.is_active !== 1 || data.session.expires_at <= nowSec;
  }, [data, nowSec]);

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

  const selectedSantri = useMemo(
    () => data?.santris.find((s) => s.id === selectedSantriId) || null,
    [data, selectedSantriId]
  );

  const hadirCount = useMemo(
    () => (data?.santris ?? []).filter((s) => s.status === 'H').length,
    [data]
  );

  const handleCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSantriId || isExpired) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/presensi/public/${encodeURIComponent(token)}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          santri_id: selectedSantriId,
          nis: nisVerify.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Presensi gagal dicatat.');
      }
      setFeedback({ msg: json.message || 'Presensi berhasil dicatat!', type: 'success' });
      setNisVerify('');
      setSelectedSantriId(0);
      await loadSession();
    } catch (err: any) {
      setFeedback({ msg: err?.message || 'Gagal mencatat presensi.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <QrCode className="w-5 h-5 text-emerald-700 shrink-0" />
          <span className="text-sm font-bold tracking-tight text-slate-900 truncate">
            Presensi Harian Santri
          </span>
        </div>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{exitLabel}</span>
          </button>
        )}
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-5">
        {loading && !data ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Memverifikasi kode QR presensi...
          </div>
        ) : error ? (
          <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>QR Code Tidak Valid</span>
            </div>
            <p className="text-sm text-slate-600">{error}</p>
          </div>
        ) : data ? (
          <>
            {/* Session Summary Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-emerald-700">
                    {data.sekolah.nama_madrasah}
                  </div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
                    Kelas {data.session.nama_kelas} · {data.session.sesi}
                  </h1>
                  <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                    Tanggal {data.session.tanggal} · Kode {data.session.short_code} · Wali Kelas:{' '}
                    {data.session.wali_kelas}
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <Clock className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{isExpired ? 'Sesi Berakhir' : 'Sisa Waktu QR'}</span>
                  </div>
                  <div
                    className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${
                      isExpired ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {isExpired ? '00:00' : formatRemaining(data.session.expires_at, nowSec)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>Kehadiran Tercatat</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {hadirCount} / {data.santris.length} Santri Hadir
                </span>
              </div>
            </section>

            {feedback && (
              <div
                className={`p-4 rounded-xl border text-sm flex items-start gap-2.5 ${
                  feedback.type === 'error'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {feedback.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                )}
                <span>{feedback.msg}</span>
              </div>
            )}

            {isExpired ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-sm text-amber-900">
                Sesi QR presensi untuk <strong>Kelas {data.session.nama_kelas}</strong> ({data.session.sesi}) telah ditutup atau melewati batas waktu. Hubungi Wali Kelas untuk pembaruan QR Code atau pencatatan presensi manual.
              </div>
            ) : (
              <form
                onSubmit={handleCheckin}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="p-5 border-b border-slate-200 space-y-3">
                  <div className="text-sm font-semibold text-slate-900">
                    Pilih Nama Santri untuk Konfirmasi Hadir
                  </div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari nama santri atau NIS..."
                      className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {filteredSantris.length === 0 ? (
                    <div className="py-8 px-4 text-center text-xs text-slate-500">
                      Nama santri tidak ditemukan.
                    </div>
                  ) : (
                    filteredSantris.map((s) => {
                      const alreadyHadir = s.status === 'H';
                      const isSelected = selectedSantriId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={alreadyHadir}
                          onClick={() => {
                            setSelectedSantriId(s.id);
                            setFeedback(null);
                          }}
                          className={`w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 transition-colors ${
                            alreadyHadir
                              ? 'bg-slate-50/70 opacity-75 cursor-default'
                              : isSelected
                              ? 'bg-emerald-50 cursor-pointer'
                              : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {s.nama_lengkap}
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              NIS {s.nis || '—'}
                              {s.kamar_asrama ? ` · ${s.kamar_asrama}` : ''}
                            </div>
                          </div>

                          <div className="shrink-0 text-xs font-semibold">
                            {alreadyHadir ? (
                              <span className="text-emerald-700 font-mono tabular-nums">
                                Hadir {formatTimeOnly(s.recorded_at)}
                              </span>
                            ) : isSelected ? (
                              <span className="text-emerald-700">Dipilih</span>
                            ) : (
                              <span className="text-slate-400">Pilih</span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="p-5 border-t border-slate-200 bg-slate-50/60 space-y-3">
                  {selectedSantri ? (
                    <>
                      <div className="text-xs text-slate-600">
                        Santri terpilih:{' '}
                        <strong className="text-slate-900">{selectedSantri.nama_lengkap}</strong>
                      </div>
                      {selectedSantri.nis && (
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            Verifikasi NIS (Opsional)
                          </label>
                          <input
                            type="text"
                            value={nisVerify}
                            onChange={(e) => setNisVerify(e.target.value)}
                            placeholder={`Kosongkan atau ketik NIS santri`}
                            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Ketuk salah satu nama santri pada daftar di atas untuk melakukan presensi.
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!selectedSantriId || submitting}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{submitting ? 'Mencatat Presensi...' : 'Konfirmasi Hadir Sekarang'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
