import React, { useEffect, useRef, useState } from 'react';
import { apiDownloadFile, apiFetch } from '../lib/api';
import {
  Database,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  GraduationCap,
  ImagePlus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import ThemeSwitcher from './ThemeSwitcher';
import type { ThemePreference } from '../lib/theme';
import type { PromotionCriteria, Sekolah, Semester } from '../types';

interface PengaturanModuleProps {
  sekolah: Sekolah;
  themePreference?: ThemePreference;
  onThemePreferenceChange?: (pref: ThemePreference) => void;
  onUpdated: (sekolah: Sekolah) => void;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

export default function PengaturanModule({
  sekolah,
  themePreference,
  onThemePreferenceChange,
  onUpdated,
  onFlash,
}: PengaturanModuleProps) {
  const [form, setForm] = useState({
    nama_madrasah: sekolah.nama_madrasah,
    npsn: sekolah.npsn,
    nsm: sekolah.nsm || '',
    alamat: sekolah.alamat,
    kabupaten_kota: sekolah.kabupaten_kota,
    provinsi: sekolah.provinsi,
    kepala_madrasah: sekolah.kepala_madrasah,
    nip_kepala: sekolah.nip_kepala || '',
    tahun_ajaran: sekolah.tahun_ajaran,
    semester: sekolah.semester as Semester,
    tanggal_rapor: sekolah.tanggal_rapor,
    tampilkan_predikat_rapor:
      sekolah.tampilkan_predikat_rapor !== 0 && sekolah.tampilkan_predikat_rapor !== false,
  });
  const [criteria, setCriteria] = useState<PromotionCriteria>({
    minRataRata: 75,
    minKehadiranPersen: 85,
    hariEfektif: 100,
    maksAlpha: 5,
  });
  const [loadingCriteria, setLoadingCriteria] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadCriteria = async () => {
      setLoadingCriteria(true);
      try {
        const res = await apiFetch<{ criteria: PromotionCriteria }>('/api/syarat-kenaikan');
        if (active && res.criteria) {
          setCriteria(res.criteria);
        }
      } catch {
        // fallback defaults already set
      } finally {
        if (active) setLoadingCriteria(false);
      }
    };
    loadCriteria();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ sekolah: Sekolah; message: string }>('/api/sekolah', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.sekolah);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memperbarui profil sekolah.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCriteria = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCriteria(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        criteria: PromotionCriteria;
        message: string;
      }>('/api/syarat-kenaikan', {
        method: 'PUT',
        body: JSON.stringify({
          min_rata_rata: criteria.minRataRata,
          min_kehadiran_persen: criteria.minKehadiranPersen,
          hari_efektif: criteria.hariEfektif,
          maks_alpha: criteria.maksAlpha,
        }),
      });
      setCriteria(res.criteria);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan syarat kenaikan kelas.', 'error');
    } finally {
      setSavingCriteria(false);
    }
  };

  const handleBackup = async () => {
    setDownloading(true);
    try {
      await apiDownloadFile('/api/backup-db', `Backup_eRapor_${sekolah.npsn}.sqlite`);
      onFlash('Salinan database SQLite berhasil diunduh.', 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengunduh backup database.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleExportNilai = async (format: 'xlsx' | 'csv') => {
    setExportingFormat(format);
    try {
      await apiDownloadFile(
        `/api/admin/export-nilai?format=${format}`,
        `Arsip_Nilai_Semua_Kelas_${sekolah.npsn}.${format}`
      );
      onFlash(
        `Arsip seluruh data nilai santri berhasil diekspor ke format ${format.toUpperCase()}.`,
        'success'
      );
    } catch (err: any) {
      onFlash(err?.message || `Gagal mengekspor data nilai (${format.toUpperCase()}).`, 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const uploadLogoFile = async (file: File) => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
    if (file.type && !allowedTypes.includes(file.type)) {
      onFlash('Format logo harus berupa PNG, JPG, WebP, atau SVG.', 'error');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      onFlash('Ukuran file logo maksimal 1,5 MB.', 'error');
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
      onUpdated(res.sekolah);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengunggah logo sekolah.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadLogoFile(file);
    e.target.value = '';
  };

  const handleLogoDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploadingLogo) setIsDraggingLogo(true);
  };

  const handleLogoDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingLogo(false);
  };

  const handleLogoDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingLogo(false);
    if (uploadingLogo) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await uploadLogoFile(file);
    }
  };

  const handleDeleteLogo = async () => {
    setUploadingLogo(true);
    try {
      const res = await apiFetch<{ sekolah: Sekolah; message: string }>('/api/sekolah/logo', {
        method: 'DELETE',
      });
      onUpdated(res.sekolah);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus logo sekolah.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Pengaturan Profil Sekolah, Logo Kop Rapor &amp; Backup
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Perbarui identitas madrasah, unggah logo sekolah untuk kop cetakan rapor A4 dinamis,
          tetapkan syarat kenaikan kelas otomatis, atau unduh salinan database SQLite.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 pb-2 border-b border-slate-100">
            Identitas Madrasah &amp; Periode Rapor
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Nama Madrasah / Sekolah
            </label>
            <input
              type="text"
              required
              value={form.nama_madrasah}
              onChange={(e) => setForm((p) => ({ ...p, nama_madrasah: e.target.value }))}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                NPSN (8 Digit)
              </label>
              <input
                type="text"
                maxLength={8}
                required
                value={form.npsn}
                onChange={(e) =>
                  setForm((p) => ({ ...p, npsn: e.target.value.replace(/\D/g, '').slice(0, 8) }))
                }
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">NSM</label>
              <input
                type="text"
                value={form.nsm}
                onChange={(e) => setForm((p) => ({ ...p, nsm: e.target.value }))}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Alamat Lengkap
            </label>
            <input
              type="text"
              required
              value={form.alamat}
              onChange={(e) => setForm((p) => ({ ...p, alamat: e.target.value }))}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Kabupaten / Kota
              </label>
              <input
                type="text"
                required
                value={form.kabupaten_kota}
                onChange={(e) => setForm((p) => ({ ...p, kabupaten_kota: e.target.value }))}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Provinsi</label>
              <input
                type="text"
                required
                value={form.provinsi}
                onChange={(e) => setForm((p) => ({ ...p, provinsi: e.target.value }))}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Kepala Madrasah / Sekolah
              </label>
              <input
                type="text"
                required
                value={form.kepala_madrasah}
                onChange={(e) => setForm((p) => ({ ...p, kepala_madrasah: e.target.value }))}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                NIP / NIY Kepala
              </label>
              <input
                type="text"
                value={form.nip_kepala}
                onChange={(e) => setForm((p) => ({ ...p, nip_kepala: e.target.value }))}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Tahun Pelajaran
              </label>
              <input
                type="text"
                required
                value={form.tahun_ajaran}
                onChange={(e) => setForm((p) => ({ ...p, tahun_ajaran: e.target.value }))}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Semester</label>
              <select
                value={form.semester}
                onChange={(e) => setForm((p) => ({ ...p, semester: e.target.value as Semester }))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Tanggal Rapor
              </label>
              <input
                type="date"
                required
                value={form.tanggal_rapor}
                onChange={(e) => setForm((p) => ({ ...p, tanggal_rapor: e.target.value }))}
                className="w-full sm:w-64 h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-slate-100">
              <div className="flex items-start justify-between gap-4 p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-800">
                    Format Tabel Intrakurikuler Rapor A4 — Tampilkan Kolom Predikat Huruf (A–D)
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {form.tampilkan_predikat_rapor
                      ? 'Aktif: Tabel Intrakurikuler menampilkan kolom No · Mata Pelajaran · Nilai Akhir · Predikat (A–D) · Capaian Kompetensi.'
                      : 'Nonaktif (Standar Kurikulum Merdeka / e-Rapor 2025): Tabel Intrakurikuler menampilkan kolom No · Mata Pelajaran · Nilai Akhir · Capaian Kompetensi tanpa kolom huruf predikat.'}
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={form.tampilkan_predikat_rapor}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, tampilkan_predikat_rapor: e.target.checked }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-emerald-600/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-700" />
                </label>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </form>

        <div className="lg:col-span-4 space-y-6">
          {/* Logo Sekolah & Pratinjau Kop Rapor A4 */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-2.5 text-slate-900 pb-2 border-b border-slate-100">
              <ImagePlus className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold">Logo Sekolah (Kop Rapor A4)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tampil otomatis di header cetakan rapor A4 dan bilah navigasi.
                </p>
              </div>
            </div>

            {/* Area Unggah / Seret & Lepas */}
            <div
              onDragOver={handleLogoDragOver}
              onDragLeave={handleLogoDragLeave}
              onDrop={handleLogoDrop}
              onClick={() => !uploadingLogo && logoInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploadingLogo) {
                  e.preventDefault();
                  logoInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-lg p-4 text-center transition-colors cursor-pointer ${
                isDraggingLogo
                  ? 'border-emerald-600 bg-emerald-50/70'
                  : 'border-slate-300 bg-slate-50/60 hover:border-emerald-500 hover:bg-emerald-50/30'
              }`}
            >
              <div className="flex flex-col items-center gap-2">
                <div className="w-16 h-16 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
                  {sekolah.logo_url ? (
                    <img
                      src={sekolah.logo_url}
                      alt={`Logo ${form.nama_madrasah}`}
                      className="w-14 h-14 object-contain"
                    />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="text-xs font-medium text-slate-700">
                  {uploadingLogo
                    ? 'Mengunggah logo sekolah...'
                    : 'Klik atau seret file logo ke area ini'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Format PNG (disarankan transparan), JPG, WebP, atau SVG · Maks. 1,5 MB
                </div>
              </div>
            </div>

            {/* Pratinjau Langsung Kop Rapor A4 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Pratinjau Header Kop Rapor A4</span>
                <span className="font-mono text-emerald-700">
                  {sekolah.logo_url ? 'Logo Aktif' : 'Belum Ada Logo'}
                </span>
              </div>
              <div className="kop-preview-paper bg-white border border-slate-300 rounded-lg p-3">
                <div className="flex items-center gap-2.5 border-b-[3px] border-double border-slate-900 pb-2">
                  <div className="w-11 h-11 shrink-0 flex items-center justify-center">
                    {sekolah.logo_url ? (
                      <img
                        src={sekolah.logo_url}
                        alt="Pratinjau Kop Logo"
                        className="w-10 h-10 object-contain"
                      />
                    ) : (
                      <div className="w-10 h-10 border border-dashed border-slate-400 flex items-center justify-center text-[7px] font-bold text-slate-400 text-center leading-tight">
                        LOGO
                        <br />
                        SEKOLAH
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 text-center font-serif leading-tight">
                    <div className="text-[10.5px] font-bold text-slate-900 uppercase truncate">
                      {form.nama_madrasah || 'Nama Madrasah / Sekolah'}
                    </div>
                    <div className="text-[8.5px] text-slate-700 truncate mt-0.5">
                      {form.alamat}, {form.kabupaten_kota}, {form.provinsi}
                    </div>
                    <div className="text-[8.5px] text-slate-600 font-mono tabular-nums mt-0.5">
                      NPSN: {form.npsn || '-'}
                      {form.nsm ? ` · NSM: ${form.nsm}` : ''}
                    </div>
                  </div>
                  <div className="w-11 shrink-0" aria-hidden="true" />
                </div>
              </div>
            </div>

            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleUploadLogo}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              )}
            </div>
          </div>

          {/* Syarat Kenaikan Kelas Otomatis */}
          <form
            onSubmit={handleSaveCriteria}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start gap-2.5 text-slate-900 pb-2 border-b border-slate-100">
              <GraduationCap className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold">Syarat Kenaikan Kelas</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Otomatisasi status kenaikan kelas pada modul Ranking Santri.
                </p>
              </div>
            </div>

            {loadingCriteria ? (
              <div className="py-4 text-xs text-slate-500">Memuat ambang batas kenaikan kelas...</div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600">
                      Nilai Rata-rata Minimal (40–95)
                    </label>
                    <div className="inline-flex items-center gap-1">
                      {[70, 75, 80].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setCriteria((p) => ({ ...p, minRataRata: v }))}
                          className={`px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded cursor-pointer ${
                            criteria.minRataRata === v
                              ? 'bg-emerald-700 text-white font-semibold'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min={40}
                    max={95}
                    step={0.5}
                    required
                    value={criteria.minRataRata}
                    onChange={(e) =>
                      setCriteria((p) => ({ ...p, minRataRata: Number(e.target.value) }))
                    }
                    className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600">
                      Kehadiran Minimal (%)
                    </label>
                    <div className="inline-flex items-center gap-1">
                      {[80, 85, 90].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setCriteria((p) => ({ ...p, minKehadiranPersen: v }))}
                          className={`px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded cursor-pointer ${
                            criteria.minKehadiranPersen === v
                              ? 'bg-emerald-700 text-white font-semibold'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    step={1}
                    required
                    value={criteria.minKehadiranPersen}
                    onChange={(e) =>
                      setCriteria((p) => ({ ...p, minKehadiranPersen: Number(e.target.value) }))
                    }
                    className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Hari Efektif / Sem
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={240}
                      required
                      value={criteria.hariEfektif}
                      onChange={(e) =>
                        setCriteria((p) => ({ ...p, hariEfektif: Number(e.target.value) }))
                      }
                      className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Maks Alpha (Hari)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      required
                      value={criteria.maksAlpha}
                      onChange={(e) =>
                        setCriteria((p) => ({ ...p, maksAlpha: Number(e.target.value) }))
                      }
                      className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                  Santri otomatis berstatus <strong className="text-emerald-700">Naik Kelas</strong>{' '}
                  jika rata-rata ≥{' '}
                  <span className="font-mono tabular-nums text-slate-800">{criteria.minRataRata}</span>,
                  kehadiran ≥{' '}
                  <span className="font-mono tabular-nums text-slate-800">
                    {criteria.minKehadiranPersen}%
                  </span>
                  , dan Alpha ≤{' '}
                  <span className="font-mono tabular-nums text-slate-800">{criteria.maksAlpha}</span>{' '}
                  hari.
                </div>

                <button
                  type="submit"
                  disabled={savingCriteria}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingCriteria ? 'Menyimpan...' : 'Simpan Syarat Kenaikan'}</span>
                </button>
              </div>
            )}
          </form>

          {/* Preferensi Tampilan Layar (Kenyamanan Mata) */}
          {themePreference && onThemePreferenceChange && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3.5">
              <div className="flex items-start gap-2.5 text-slate-900 pb-2 border-b border-slate-100">
                <Eye className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold">Tampilan Layar &amp; Kenyamanan Mata</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih mode Terang, Gelap, atau Otomatis mengikuti sistem perangkat Anda.
                  </p>
                </div>
              </div>
              <ThemeSwitcher preference={themePreference} onChange={onThemePreferenceChange} />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Mode gelap memakai palet abu-abu gelap rendah silau agar mata tidak mudah lelah saat
                input atau pemeriksaan nilai dalam waktu lama. Lembar cetak rapor A4 tetap putih
                bersih saat dicetak.
              </p>
            </div>
          )}

          {/* Ekspor Arsip Nilai Eksternal (Excel & CSV) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-2.5 text-slate-900 pb-2 border-b border-slate-100">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold">Arsip Ekspor Nilai Siswa</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Unduh leger nilai seluruh santri, kepesantrenan, Pramuka &amp; kehadiran untuk
                  pengarsipan eksternal.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => handleExportNilai('xlsx')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>{exportingFormat === 'xlsx' ? 'Menyiapkan...' : 'Ekspor Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => handleExportNilai('csv')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>{exportingFormat === 'csv' ? 'Menyiapkan...' : 'Ekspor CSV (.csv)'}</span>
              </button>
            </div>
          </div>

          {/* Backup Database */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-slate-900">
              <Database className="w-5 h-5 text-emerald-700" />
              <h2 className="text-base font-semibold">Backup Database Sekolah</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Unduh salinan lengkap database SQLite satuan pendidikan Anda secara berkala sebelum
              penutupan semester atau pembagian rapor.
            </p>
            <button
              type="button"
              disabled={downloading}
              onClick={handleBackup}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Menyiapkan File...' : 'Download Backup Database (.sqlite)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
