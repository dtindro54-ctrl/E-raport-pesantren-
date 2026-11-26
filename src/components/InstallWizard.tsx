import React, { useState } from 'react';
import { apiFetch } from '../lib/api';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { Jenjang, Semester } from '../types';

interface InstallWizardProps {
  onInstalled: (message: string) => void;
}

export default function InstallWizard({ onInstalled }: InstallWizardProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    jenjang: 'MTs' as Jenjang,
    npsn: '',
    nama_madrasah: '',
    nsm: '',
    kabupaten_kota: '',
    provinsi: '',
    alamat: '',
    kepala_madrasah: '',
    nip_kepala: '',
    tahun_ajaran: '2026/2027',
    semester: 'Ganjil' as Semester,
    tanggal_rapor: today,
    admin_name: '',
    admin_email: '',
    admin_password: '',
    include_sample_data: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const update = (key: keyof typeof form, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/install', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onInstalled(res.message);
    } catch (err: any) {
      setError(err?.message || 'Instalasi gagal. Periksa kembali isian Anda.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto">
        <div className="bg-emerald-950 text-white rounded-t-xl px-8 py-7 border border-emerald-900">
          <div className="text-xs font-medium text-emerald-300 tracking-wide mb-1.5">
            Registrasi Mandiri Satuan Pendidikan · SQLite Terisolasi
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            Wizard Instalasi e-Rapor 2025.2 Terpadu Pondok Pesantren
          </h1>
          <p className="mt-2 text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
            Lengkapi identitas madrasah/pesantren, periode rapor, dan akun administrator untuk menginisialisasi database penilaian kurikulum merdeka dan kepesantrenan.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border-x border-b border-slate-200 rounded-b-xl px-6 sm:px-8 py-8 space-y-8"
        >
          {error && (
            <div className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              <div>
                <div className="font-semibold">Instalasi Tidak Dapat Dilanjutkan</div>
                <p className="mt-0.5 text-red-700">{error}</p>
              </div>
            </div>
          )}

          {/* Section 1 */}
          <section className="space-y-4">
            <div className="pb-2 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                01. Identitas Satuan Pendidikan (NPSN)
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Jenjang Pendidikan
                </label>
                <select
                  value={form.jenjang}
                  onChange={(e) => update('jenjang', e.target.value as Jenjang)}
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                >
                  <option value="RA">RA</option>
                  <option value="MI">MI</option>
                  <option value="MTs">MTs</option>
                  <option value="MA">MA</option>
                  <option value="PESANTREN">Pesantren</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  NPSN (8 Digit Angka)
                </label>
                <input
                  type="text"
                  maxLength={8}
                  pattern="[0-9]{8}"
                  required
                  placeholder="20364512"
                  value={form.npsn}
                  onChange={(e) => update('npsn', e.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Nama Sekolah / Madrasah
              </label>
              <input
                type="text"
                required
                placeholder="MTs AL-HIKMAH PONDOK PESANTREN"
                value={form.nama_madrasah}
                onChange={(e) => update('nama_madrasah', e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  NSM (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="121233740001"
                  value={form.nsm}
                  onChange={(e) => update('nsm', e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Kabupaten / Kota
                </label>
                <input
                  type="text"
                  required
                  placeholder="Kota Semarang"
                  value={form.kabupaten_kota}
                  onChange={(e) => update('kabupaten_kota', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Provinsi
                </label>
                <input
                  type="text"
                  required
                  placeholder="Jawa Tengah"
                  value={form.provinsi}
                  onChange={(e) => update('provinsi', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Alamat Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Jl. Pesantren No. 1"
                  value={form.alamat}
                  onChange={(e) => update('alamat', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>
          </section>

          {/* Section 2 */}
          <section className="space-y-4">
            <div className="pb-2 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                02. Data Kepala Sekolah & Periode Rapor
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Nama Kepala Sekolah / Madrasah
                </label>
                <input
                  type="text"
                  required
                  placeholder="KH. Ahmad Fauzi, M.Pd."
                  value={form.kepala_madrasah}
                  onChange={(e) => update('kepala_madrasah', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  NIP / NIY Kepala Sekolah (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="197506102005011003"
                  value={form.nip_kepala}
                  onChange={(e) => update('nip_kepala', e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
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
                  onChange={(e) => update('tahun_ajaran', e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Semester
                </label>
                <select
                  value={form.semester}
                  onChange={(e) => update('semester', e.target.value as Semester)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Tanggal Pembagian Rapor
                </label>
                <input
                  type="date"
                  required
                  value={form.tanggal_rapor}
                  onChange={(e) => update('tanggal_rapor', e.target.value)}
                  className="w-full sm:w-64 h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section className="space-y-4">
            <div className="pb-2 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                03. Akun Administrator Sekolah
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Nama Operator / Admin
                </label>
                <input
                  type="text"
                  required
                  placeholder="Admin Rapor"
                  value={form.admin_name}
                  onChange={(e) => update('admin_name', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Email Login Administrator
                </label>
                <input
                  type="email"
                  required
                  placeholder="admin@sekolah.sch.id"
                  value={form.admin_email}
                  onChange={(e) => update('admin_email', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Kata Sandi Admin (Minimal 8 Karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimal 8 karakter"
                  value={form.admin_password}
                  onChange={(e) => update('admin_password', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.include_sample_data}
                onChange={(e) => update('include_sample_data', e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <div className="text-sm">
                <span className="font-medium text-slate-900">
                  Sertakan data awal contoh (1 kelas, 5 santri, TP/ATP, nilai &amp; P5RA)
                </span>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Memungkinkan Anda langsung menguji pratinjau cetak rapor A4, input nilai TP, dan manajemen kelas setelah login. Hapus centang bila ingin memulai dengan database kosong.
                </p>
              </div>
            </label>
          </section>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>12 Mata Pelajaran Standar Kemenag &amp; Diniyah otomatis disiapkan.</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Menginstal...' : 'Instal Aplikasi & Simpan Profil'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
