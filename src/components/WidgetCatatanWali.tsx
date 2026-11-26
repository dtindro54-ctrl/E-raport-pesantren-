import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  CatatanPerkembanganWaliItem,
  KategoriPerkembanganWali,
  Kelas,
  User,
} from '../types';

interface WidgetCatatanWaliProps {
  user: User;
  items: CatatanPerkembanganWaliItem[];
  kelasList: Kelas[];
  loading: boolean;
  onSynced: (updatedItems: CatatanPerkembanganWaliItem[]) => void;
  onPrintSantri: (santriId: number) => void;
  onNavigate: (page: string) => void;
}

type FilterMode = 'semua' | 'belum_sinkron' | 'perlu_pendampingan' | 'sangat_baik';

function getKategoriTone(kat: KategoriPerkembanganWali): string {
  if (kat === 'Sangat Baik') return 'text-emerald-700 font-semibold';
  if (kat === 'Baik') return 'text-teal-700 font-semibold';
  if (kat === 'Perlu Penguatan') return 'text-amber-700 font-semibold';
  if (kat === 'Perlu Pendampingan') return 'text-red-700 font-semibold';
  return 'text-slate-400';
}

export default function WidgetCatatanWali({
  user,
  items,
  kelasList,
  loading,
  onSynced,
  onPrintSantri,
  onNavigate,
}: WidgetCatatanWaliProps) {
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [filterMode, setFilterMode] = useState<FilterMode>('semua');
  const [search, setSearch] = useState('');
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingSantriId, setSyncingSantriId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(
    null
  );

  const scopedItems = useMemo(() => {
    if (selectedKelasId <= 0) return items;
    return items.filter((it) => it.kelasId === selectedKelasId);
  }, [items, selectedKelasId]);

  const counts = useMemo(() => {
    let rated = 0;
    let synced = 0;
    let pendingSync = 0;
    let perluPendampingan = 0;
    let sangatBaik = 0;

    for (const it of scopedItems) {
      if (it.jumlahMapel > 0) {
        rated++;
        if (it.isSyncedToRapor) synced++;
        else pendingSync++;
      }
      if (
        it.kategoriPerkembangan === 'Perlu Penguatan' ||
        it.kategoriPerkembangan === 'Perlu Pendampingan'
      ) {
        perluPendampingan++;
      }
      if (it.kategoriPerkembangan === 'Sangat Baik') {
        sangatBaik++;
      }
    }

    return {
      total: scopedItems.length,
      rated,
      synced,
      pendingSync,
      perluPendampingan,
      sangatBaik,
    };
  }, [scopedItems]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedItems.filter((it) => {
      if (filterMode === 'belum_sinkron' && (it.jumlahMapel === 0 || it.isSyncedToRapor)) {
        return false;
      }
      if (
        filterMode === 'perlu_pendampingan' &&
        it.kategoriPerkembangan !== 'Perlu Penguatan' &&
        it.kategoriPerkembangan !== 'Perlu Pendampingan'
      ) {
        return false;
      }
      if (filterMode === 'sangat_baik' && it.kategoriPerkembangan !== 'Sangat Baik') {
        return false;
      }
      if (!q) return true;
      return (
        it.namaLengkap.toLowerCase().includes(q) ||
        it.nis.toLowerCase().includes(q) ||
        it.namaKelas.toLowerCase().includes(q) ||
        it.catatanOtomatis.toLowerCase().includes(q)
      );
    });
  }, [scopedItems, filterMode, search]);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setStatusMsg(null);
    try {
      const payload: { kelas_id?: number } = {};
      if (selectedKelasId > 0) payload.kelas_id = selectedKelasId;
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        catatanPerkembanganWali: CatatanPerkembanganWaliItem[];
      }>('/api/dashboard/sync-catatan-wali', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSynced(res.catatanPerkembanganWali);
      setStatusMsg({ text: res.message, type: 'success' });
    } catch (err: any) {
      setStatusMsg({
        text: err?.message || 'Gagal menuangkan catatan perkembangan wali ke rapor.',
        type: 'error',
      });
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncOne = async (santriId: number) => {
    setSyncingSantriId(santriId);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message: string;
        catatanPerkembanganWali: CatatanPerkembanganWaliItem[];
      }>('/api/dashboard/sync-catatan-wali', {
        method: 'POST',
        body: JSON.stringify({ santri_ids: [santriId] }),
      });
      onSynced(res.catatanPerkembanganWali);
      setStatusMsg({ text: res.message, type: 'success' });
    } catch (err: any) {
      setStatusMsg({
        text: err?.message || 'Gagal menuangkan catatan santri ke rapor.',
        type: 'error',
      });
    } finally {
      setSyncingSantriId(null);
    }
  };

  const handleCopy = async (item: CatatanPerkembanganWaliItem) => {
    try {
      await navigator.clipboard.writeText(item.catatanOtomatis);
      setCopiedId(item.santriId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.santriId ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Catatan Perkembangan Wali (Otomatis)
              </h2>
              {!loading && counts.rated > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  · {counts.synced}/{counts.rated} tersinkron ke rapor
                  {counts.pendingSync > 0 && (
                    <span className="text-amber-700 font-semibold">
                      {' '}
                      · {counts.pendingSync} siap dituangkan
                    </span>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Poin observasi dan catatan wali kelas disusun otomatis dari total akumulasi nilai
              semua mata pelajaran tanpa perlu mengetik manual.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || syncingAll || counts.rated === 0}
          onClick={handleSyncAll}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
          <span>
            {syncingAll
              ? 'Menuangkan ke Rapor...'
              : counts.pendingSync > 0
              ? `Tuangkan Semua ke Rapor (${counts.rated})`
              : 'Sinkron Ulang Semua ke Rapor'}
          </span>
        </button>
      </div>

      {/* Feedback Banner */}
      {statusMsg && (
        <div
          className={`px-5 py-2.5 border-b text-xs flex items-center justify-between gap-2 ${
            statusMsg.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span className="font-medium">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {user.role === 'admin' && kelasList.length > 1 && (
            <select
              value={selectedKelasId}
              onChange={(e) => setSelectedKelasId(Number(e.target.value))}
              aria-label="Filter kelas catatan wali"
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              <option value={0}>Semua Kelas ({items.length})</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { key: 'semua', label: 'Semua', count: counts.total },
                { key: 'belum_sinkron', label: 'Siap Dituangkan', count: counts.pendingSync },
                {
                  key: 'perlu_pendampingan',
                  label: 'Perlu Penguatan',
                  count: counts.perluPendampingan,
                },
                { key: 'sangat_baik', label: 'Sangat Baik', count: counts.sangatBaik },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterMode(tab.key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filterMode === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {tab.count > 0 && (
                  <span className="ml-1 font-mono tabular-nums text-[11px] opacity-75">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari santri atau isi catatan..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">
          Menyusun catatan perkembangan wali otomatis dari total nilai semua mapel...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="px-5 py-8 text-center space-y-2">
          <ClipboardCheck className="w-6 h-6 text-slate-300 mx-auto" />
          <div className="text-sm font-medium text-slate-700">
            {items.length === 0
              ? 'Belum ada santri yang terdaftar pada kelas perwalian'
              : 'Tidak ada catatan perkembangan santri yang sesuai filter'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? 'Pastikan data kelas dan santri telah ditambahkan agar catatan perkembangan wali tersusun otomatis.'
              : 'Ubah tab filter atau kata kunci pencarian untuk melihat daftar santri lainnya.'}
          </p>
          {user.role === 'admin' && items.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('kelas')}
              className="mt-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              Kelola Kelas &amp; Santri
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
          {visibleItems.map((item) => {
            const totalFmt = Number.isInteger(item.totalNilai)
              ? String(item.totalNilai)
              : item.totalNilai.toFixed(1);
            const isSyncingThis = syncingSantriId === item.santriId;

            return (
              <div
                key={item.santriId}
                className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="text-sm font-semibold text-slate-900">{item.namaLengkap}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600">Kelas {item.namaKelas}</span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className={getKategoriTone(item.kategoriPerkembangan)}>
                      {item.kategoriPerkembangan}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    {item.jumlahMapel > 0 ? (
                      <span className="font-mono tabular-nums font-semibold text-slate-800">
                        Total {totalFmt} ({item.jumlahMapel} mapel · Rata {item.rataRata.toFixed(1)})
                      </span>
                    ) : (
                      <span className="text-slate-400">Belum ada nilai mapel</span>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{item.catatanOtomatis}</p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    {item.jumlahMapel > 0 && item.mapelTertinggi && (
                      <span className="font-mono tabular-nums">
                        Tertinggi: {item.mapelTertinggi} ({item.nilaiTertinggi})
                      </span>
                    )}
                    {item.jumlahMapel > 1 &&
                      item.mapelTerendah &&
                      item.mapelTerendah !== item.mapelTertinggi && (
                        <span className="font-mono tabular-nums">
                          · Perlu Perhatian: {item.mapelTerendah} ({item.nilaiTerendah})
                        </span>
                      )}
                    {item.isSyncedToRapor ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Sudah dituangkan ke Rapor</span>
                      </span>
                    ) : item.jumlahMapel > 0 ? (
                      <span className="text-amber-700 font-medium">
                        Belum dituangkan ke Rapor
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.jumlahMapel > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedId === item.santriId ? 'Tersalin' : 'Salin'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSyncingThis || syncingAll}
                        onClick={() => handleSyncOne(item.santriId)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                          item.isSyncedToRapor
                            ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                            : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                        }`}
                      >
                        <RefreshCw className={`w-3 h-3 ${isSyncingThis ? 'animate-spin' : ''}`} />
                        <span>
                          {isSyncingThis
                            ? 'Menyimpan...'
                            : item.isSyncedToRapor
                            ? 'Perbarui Rapor'
                            : 'Tuangkan ke Rapor'}
                        </span>
                      </button>

                      {user.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => onPrintSantri(item.santriId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Rapor</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
