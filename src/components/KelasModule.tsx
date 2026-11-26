import React, { useEffect, useState } from 'react';
import { apiDownloadFile, apiFetch } from '../lib/api';
import { Download, Layers, Plus, Trash2, Upload } from 'lucide-react';
import type { Fase, Kelas, Santri } from '../types';

interface KelasModuleProps {
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

export default function KelasModule({ onFlash }: KelasModuleProps) {
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [santris, setSantris] = useState<Santri[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPaket, setGeneratingPaket] = useState(false);

  // Add class state
  const [namaKelas, setNamaKelas] = useState('');
  const [fase, setFase] = useState<Fase>('D');

  // Import CSV state
  const [importKelasId, setImportKelasId] = useState<string>('');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  // Add manual santri state
  const [showAddSantri, setShowAddSantri] = useState(false);
  const [manualSantri, setManualSantri] = useState({
    nis: '',
    nisn: '',
    nama_lengkap: '',
    jenis_kelamin: 'L' as 'L' | 'P',
    tempat_lahir: '',
    tanggal_lahir: '',
    kamar_asrama: '',
  });

  const loadData = async (kelasIdParam?: number) => {
    setLoading(true);
    try {
      const qs = kelasIdParam ? `?kelas_id=${kelasIdParam}` : '';
      const res = await apiFetch<{
        kelasList: Kelas[];
        selectedKelasId: number;
        santris: Santri[];
      }>(`/api/kelas${qs}`);
      setKelasList(res.kelasList);
      setSelectedKelasId(res.selectedKelasId);
      setSantris(res.santris);
      if (res.selectedKelasId && !importKelasId) {
        setImportKelasId(String(res.selectedKelasId));
      }
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat data kelas.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddKelas = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: number; message: string }>('/api/kelas', {
        method: 'POST',
        body: JSON.stringify({ nama_kelas: namaKelas, fase }),
      });
      setNamaKelas('');
      setImportKelasId(String(res.id));
      onFlash(res.message, 'success');
      await loadData(res.id);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menambahkan kelas.', 'error');
    }
  };

  const handleGeneratePaketKelas = async (jenjang: 'MI' | 'MTs' | 'MA' | 'RA') => {
    setGeneratingPaket(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/kelas/generate-paket', {
        method: 'POST',
        body: JSON.stringify({ jenjang }),
      });
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal membuat paket kelas otomatis.', 'error');
    } finally {
      setGeneratingPaket(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await apiDownloadFile('/api/template-csv', 'Template_Santri_Per_Kelas.csv');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengunduh template CSV.', 'error');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile || !importKelasId) {
      onFlash('Pilih kelas tujuan dan file CSV terlebih dahulu.', 'error');
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('kelas_id', importKelasId);
      fd.append('file_csv', csvFile);
      const res = await apiFetch<{ message: string }>('/api/santris/import', {
        method: 'POST',
        body: fd,
      });
      setCsvFile(null);
      const inputEl = document.getElementById('csv-file-input') as HTMLInputElement | null;
      if (inputEl) inputEl.value = '';
      onFlash(res.message, 'success');
      await loadData(Number(importKelasId));
    } catch (err: any) {
      onFlash(err?.message || 'Import CSV gagal.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleAddManualSantri = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKelasId) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/santris', {
        method: 'POST',
        body: JSON.stringify({ kelas_id: selectedKelasId, ...manualSantri }),
      });
      setManualSantri({
        nis: '',
        nisn: '',
        nama_lengkap: '',
        jenis_kelamin: 'L',
        tempat_lahir: '',
        tanggal_lahir: '',
        kamar_asrama: '',
      });
      setShowAddSantri(false);
      onFlash(res.message, 'success');
      await loadData(selectedKelasId);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menambahkan santri.', 'error');
    }
  };

  const handleDeleteSantri = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/santris/${id}`, { method: 'DELETE' });
      onFlash(res.message, 'success');
      await loadData(selectedKelasId);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus santri.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Manajemen Kelas &amp; Import Santri per Kelas
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Buat rombongan belajar sesuai Fase Kurikulum Merdeka dan unggah data santri melalui template CSV.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Form 1: Buat Rombel */}
        <form onSubmit={handleAddKelas} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 pb-2 border-b border-slate-100">
            01. Buat Rombel Kelas
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Nama Kelas</label>
            <input
              type="text"
              required
              placeholder="VII-A"
              value={namaKelas}
              onChange={(e) => setNamaKelas(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Fase Kurikulum Merdeka
            </label>
            <select
              value={fase}
              onChange={(e) => setFase(e.target.value as Fase)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              <option value="A">Fase A (MI 1-2)</option>
              <option value="B">Fase B (MI 3-4)</option>
              <option value="C">Fase C (MI 5-6)</option>
              <option value="D">Fase D (MTs 7-9)</option>
              <option value="E">Fase E (MA 10)</option>
              <option value="F">Fase F (MA 11-12)</option>
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Simpan Kelas</span>
          </button>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Layers className="w-3.5 h-3.5 text-emerald-700" />
              <span>Buat Paket Rombel Lengkap Otomatis (1 Klik):</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { jenjang: 'MI' as const, label: 'MI (Kelas 1–6)' },
                  { jenjang: 'MTs' as const, label: 'MTs (VII–IX)' },
                  { jenjang: 'MA' as const, label: 'MA (X–XII)' },
                  { jenjang: 'RA' as const, label: 'RA (Kelompok A–B)' },
                ] as const
              ).map((pkg) => (
                <button
                  key={pkg.jenjang}
                  type="button"
                  disabled={generatingPaket}
                  onClick={() => handleGeneratePaketKelas(pkg.jenjang)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{pkg.label}</span>
                </button>
              ))}
            </div>
          </div>
        </form>

        {/* Form 2: Import CSV */}
        <form onSubmit={handleImportCsv} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              02. Import Santri per Kelas (CSV)
            </h2>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Template CSV</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Pilih Kelas Tujuan
            </label>
            <select
              required
              value={importKelasId}
              onChange={(e) => setImportKelasId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              <option value="">-- Pilih Kelas --</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kelas} (Fase {k.fase})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              File CSV (Maks. 5 MB)
            </label>
            <input
              id="csv-file-input"
              type="file"
              accept=".csv"
              required
              onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
              className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 border border-slate-300 rounded-lg p-1"
            />
          </div>

          <button
            type="submit"
            disabled={importing || !importKelasId}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? 'Mengunggah...' : 'Upload ke Kelas'}</span>
          </button>
        </form>
      </div>

      {/* Daftar Santri per Kelas */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Tampilkan Kelas:
            </label>
            <select
              value={selectedKelasId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedKelasId(nextId);
                setImportKelasId(String(nextId));
                loadData(nextId);
              }}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {kelasList.length === 0 && <option value={0}>Belum ada kelas</option>}
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kelas} · Fase {k.fase} ({k.jumlah_santri ?? 0} santri)
                </option>
              ))}
            </select>
          </div>

          {selectedKelasId > 0 && (
            <button
              type="button"
              onClick={() => setShowAddSantri((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddSantri ? 'Tutup Form Santri' : 'Tambah Santri Manual'}</span>
            </button>
          )}
        </div>

        {showAddSantri && selectedKelasId > 0 && (
          <form
            onSubmit={handleAddManualSantri}
            className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <input
              type="text"
              placeholder="NIS"
              value={manualSantri.nis}
              onChange={(e) => setManualSantri((p) => ({ ...p, nis: e.target.value }))}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono"
            />
            <input
              type="text"
              placeholder="NISN"
              value={manualSantri.nisn}
              onChange={(e) => setManualSantri((p) => ({ ...p, nisn: e.target.value }))}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono"
            />
            <input
              type="text"
              required
              placeholder="Nama Lengkap Santri *"
              value={manualSantri.nama_lengkap}
              onChange={(e) => setManualSantri((p) => ({ ...p, nama_lengkap: e.target.value }))}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg sm:col-span-2"
            />
            <select
              value={manualSantri.jenis_kelamin}
              onChange={(e) =>
                setManualSantri((p) => ({ ...p, jenis_kelamin: e.target.value as 'L' | 'P' }))
              }
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>
            <input
              type="text"
              placeholder="Tempat Lahir"
              value={manualSantri.tempat_lahir}
              onChange={(e) => setManualSantri((p) => ({ ...p, tempat_lahir: e.target.value }))}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              value={manualSantri.tanggal_lahir}
              onChange={(e) => setManualSantri((p) => ({ ...p, tanggal_lahir: e.target.value }))}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono"
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Kamar Asrama"
                value={manualSantri.kamar_asrama}
                onChange={(e) => setManualSantri((p) => ({ ...p, kamar_asrama: e.target.value }))}
                className="flex-1 min-w-0 h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 h-9 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">NIS</th>
                <th className="py-3 px-4">NISN</th>
                <th className="py-3 px-4">Nama Santri</th>
                <th className="py-3 px-4">L/P</th>
                <th className="py-3 px-4">Asrama</th>
                <th className="py-3 px-4 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat data santri...
                  </td>
                </tr>
              ) : santris.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada santri pada kelas ini. Unggah file CSV atau klik Tambah Santri Manual.
                  </td>
                </tr>
              ) : (
                santris.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {s.nis || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {s.nisn || '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.nama_lengkap}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{s.jenis_kelamin}</td>
                    <td className="py-3 px-4 text-slate-600">{s.kamar_asrama || '—'}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteSantri(s.id)}
                        title="Hapus santri"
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
  );
}
