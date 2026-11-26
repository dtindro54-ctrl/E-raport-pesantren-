import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { Plus, Trash2 } from 'lucide-react';
import type { Fase, Mapel, TujuanPembelajaran } from '../types';

interface TpModuleProps {
  initialMapelId?: number;
  initialFase?: Fase;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

const FASES: Fase[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function TpModule({ initialMapelId, initialFase, onFlash }: TpModuleProps) {
  const [mapels, setMapels] = useState<Mapel[]>([]);
  const [selectedMapelId, setSelectedMapelId] = useState<number>(initialMapelId || 0);
  const [selectedFase, setSelectedFase] = useState<Fase>(initialFase || 'D');
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [loading, setLoading] = useState(true);

  // Add TP state
  const [urutanAtp, setUrutanAtp] = useState<number>(1);
  const [kodeTp, setKodeTp] = useState('TP.1');
  const [elemenCp, setElemenCp] = useState('');
  const [deskripsiTp, setDeskripsiTp] = useState('');

  const loadData = async (mId?: number, f?: Fase) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (mId) params.set('mapel_id', String(mId));
      if (f) params.set('fase', f);
      const res = await apiFetch<{
        mapels: Mapel[];
        selectedMapelId: number;
        selectedFase: Fase;
        tps: TujuanPembelajaran[];
      }>(`/api/tp?${params.toString()}`);
      setMapels(res.mapels);
      setSelectedMapelId(res.selectedMapelId);
      setSelectedFase(res.selectedFase);
      setTps(res.tps);
      setUrutanAtp(res.tps.length + 1);
      setKodeTp(`TP.${res.tps.length + 1}`);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat Bank TP.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(initialMapelId, initialFase);
  }, [initialMapelId, initialFase]);

  const handleAddTp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/tp', {
        method: 'POST',
        body: JSON.stringify({
          mapel_id: selectedMapelId,
          fase: selectedFase,
          urutan_atp: urutanAtp,
          kode_tp: kodeTp,
          elemen_cp: elemenCp,
          deskripsi_tp: deskripsiTp,
        }),
      });
      setElemenCp('');
      setDeskripsiTp('');
      onFlash(res.message, 'success');
      await loadData(selectedMapelId, selectedFase);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan TP.', 'error');
    }
  };

  const handleDeleteTp = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/tp/${id}`, { method: 'DELETE' });
      onFlash(res.message, 'success');
      await loadData(selectedMapelId, selectedFase);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus TP.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Bank Capaian Pembelajaran (CP), ATP &amp; Tujuan Pembelajaran (TP)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Rumusan TP diawali kata kerja operasional untuk membentuk deskripsi capaian kompetensi rapor secara otomatis.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Tambah TP */}
        <form
          onSubmit={handleAddTp}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 pb-2 border-b border-slate-100">
            Tambah TP Baru
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Mata Pelajaran</label>
            <select
              value={selectedMapelId}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSelectedMapelId(next);
                loadData(next, selectedFase);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {mapels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nama_mapel}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Fase</label>
              <select
                value={selectedFase}
                onChange={(e) => {
                  const next = e.target.value as Fase;
                  setSelectedFase(next);
                  loadData(selectedMapelId, next);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {FASES.map((f) => (
                  <option key={f} value={f}>
                    Fase {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Urutan ATP</label>
              <input
                type="number"
                min={1}
                required
                value={urutanAtp}
                onChange={(e) => setUrutanAtp(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Kode TP</label>
              <input
                type="text"
                required
                placeholder="TP.1"
                value={kodeTp}
                onChange={(e) => setKodeTp(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Elemen CP</label>
            <input
              type="text"
              placeholder="Fikih Ibadah"
              value={elemenCp}
              onChange={(e) => setElemenCp(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Deskripsi TP (Diawali Kata Kerja Operasional)
            </label>
            <textarea
              rows={3}
              required
              placeholder="memahami tata cara thaharah dan wudhu dengan benar"
              value={deskripsiTp}
              onChange={(e) => setDeskripsiTp(e.target.value)}
              className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Simpan TP ke ATP</span>
          </button>
        </form>

        {/* Tabel Daftar TP */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <select
              value={selectedMapelId}
              onChange={(e) => {
                const next = Number(e.target.value);
                setSelectedMapelId(next);
                loadData(next, selectedFase);
              }}
              className="flex-1 min-w-[200px] h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {mapels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nama_mapel}
                </option>
              ))}
            </select>

            <select
              value={selectedFase}
              onChange={(e) => {
                const next = e.target.value as Fase;
                setSelectedFase(next);
                loadData(selectedMapelId, next);
              }}
              className="w-28 h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {FASES.map((f) => (
                <option key={f} value={f}>
                  Fase {f}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-14">ATP</th>
                  <th className="py-3 px-3 w-20">Kode</th>
                  <th className="py-3 px-3">Elemen CP</th>
                  <th className="py-3 px-3">Rumusan TP</th>
                  <th className="py-3 px-3 text-right w-14">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Memuat daftar TP...
                    </td>
                  </tr>
                ) : tps.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-4 text-center text-slate-500">
                      Belum ada Tujuan Pembelajaran untuk mata pelajaran dan fase ini.
                    </td>
                  </tr>
                ) : (
                  tps.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums">
                        {t.urutan_atp}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                        {t.kode_tp}
                      </td>
                      <td className="py-3 px-3 text-slate-700">{t.elemen_cp || '—'}</td>
                      <td className="py-3 px-3 text-slate-700">{t.deskripsi_tp}</td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTp(t.id)}
                          title="Hapus TP"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
