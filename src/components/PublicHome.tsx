import React from 'react';
import { ArrowRight, BookOpenCheck, FileText, GraduationCap, Shield } from 'lucide-react';
import type { Sekolah } from '../types';

interface PublicHomeProps {
  sekolah: Sekolah;
  onGoLogin: () => void;
}

export default function PublicHome({ sekolah, onGoLogin }: PublicHomeProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            e-Rapor Pesantren
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#akademik" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Akademik
            </a>
            <a href="#kepesantrenan" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Kepesantrenan
            </a>
            <a href="#cetak-rapor" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Cetak Rapor
            </a>
            <a href="#hak-akses" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Hak Akses
            </a>
          </nav>

          <button
            type="button"
            onClick={onGoLogin}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Login Pengguna</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Institutional Hero */}
        <section className="bg-emerald-950 text-white border-b border-emerald-900">
          <div className="max-w-6xl mx-auto px-6 py-16 sm:py-20">
            <div className="max-w-3xl">
              <div className="text-xs font-medium text-emerald-300 tracking-wide">
                Sistem Informasi Hasil Belajar · Standar e-Rapor 2025.2
              </div>
              <h1 className="mt-3 text-3xl sm:text-5xl font-bold tracking-tight text-balance leading-tight">
                {sekolah.nama_madrasah}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-emerald-100/90 font-mono tabular-nums">
                <span>Jenjang {sekolah.jenjang}</span>
                <span aria-hidden="true">·</span>
                <span>NPSN {sekolah.npsn}</span>
                {sekolah.nsm && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>NSM {sekolah.nsm}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  TA {sekolah.tahun_ajaran} ({sekolah.semester})
                </span>
              </div>
              <p className="mt-6 text-base text-emerald-100/85 max-w-2xl leading-relaxed">
                Platform pengelolaan hasil belajar akademik Kurikulum Merdeka dan perkembangan kepesantrenan yang terintegrasi untuk administrator sekolah, guru mata pelajaran, wali kelas, dan musyrif.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onGoLogin}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-emerald-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Masuk ke Portal Penilaian</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-emerald-200/80">
                  {sekolah.alamat}, {sekolah.kabupaten_kota}, {sekolah.provinsi}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section className="max-w-6xl mx-auto px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div id="akademik" className="bg-white border border-slate-200 rounded-xl p-6">
              <GraduationCap className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-lg font-semibold text-slate-900">
                01. Akademik Kurikulum Merdeka
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pengelolaan Bank Capaian Pembelajaran (CP), Alur Tujuan Pembelajaran (ATP), dan Tujuan Pembelajaran (TP) per fase A hingga F dengan kalkulasi nilai akhir dan narasi deskripsi capaian otomatis.
              </p>
            </div>

            <div id="kepesantrenan" className="bg-white border border-slate-200 rounded-xl p-6">
              <BookOpenCheck className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-lg font-semibold text-slate-900">
                02. Kepesantrenan &amp; Projek P5RA
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pencatatan capaian Tahfidz Al-Qur&apos;an, akhlak &amp; adab asrama, ibadah ubudiyah, rekap kehadiran (Sakit/Izin/Alpha), serta penilaian Projek Penguatan Profil Pelajar Pancasila dan Rahmatan lil Alamin.
              </p>
            </div>

            <div id="cetak-rapor" className="bg-white border border-slate-200 rounded-xl p-6">
              <FileText className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-lg font-semibold text-slate-900">
                03. Cetak Rapor A4 Individu &amp; Massal
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pratinjau dan cetak dokumen resmi berstandar e-Rapor 2025.2 lengkap dengan kelompok PAI-Bahasa Arab, Umum, Diniyah, Tahfidz, P5RA, dan kolom pengesahan Kepala Madrasah, Wali Kelas, dan Orang Tua.
              </p>
            </div>

            <div id="hak-akses" className="bg-white border border-slate-200 rounded-xl p-6">
              <Shield className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-lg font-semibold text-slate-900">
                04. Akses Berbasis Peran &amp; Backup SQLite
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pemisahan hak akses ketat untuk Admin Sekolah, Wali Kelas, Guru Mata Pelajaran, dan Musyrif dengan database mandiri per sekolah serta fitur unduh salinan cadangan (.sqlite).
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>{sekolah.nama_madrasah} · NPSN {sekolah.npsn}</span>
          <span>Akses data hanya tersedia bagi pengguna yang memiliki akun dan hak akses resmi.</span>
        </div>
      </footer>
    </div>
  );
}
