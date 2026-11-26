import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { ArrowLeft, Printer } from 'lucide-react';
import type { KelompokMapel, NilaiRow, RaporData } from '../types';

interface RaporPrintViewProps {
  mode: 'santri' | 'kelas';
  targetId: number;
  onClose: () => void;
}

const GROUP_LABELS: { key: KelompokMapel; label: string }[] = [
  { key: 'B_PAI_ARAB', label: '1. Kelompok Mata Pelajaran Pendidikan Agama Islam dan Bahasa Arab' },
  { key: 'A_UMUM', label: '2. Kelompok Mata Pelajaran Umum' },
  { key: 'D_DINIYAH', label: '3. Muatan Lokal Kepesantrenan (Madrasah Diniyah)' },
];

function getPredikat(score: number): string {
  if (score >= 86) return 'A';
  if (score >= 76) return 'B';
  if (score >= 66) return 'C';
  return 'D';
}

function formatDateID(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function SingleRaporSheet({ data }: { data: RaporData }) {
  const { sekolah, santri, nilais, ponpes } = data;
  const showPredikat =
    sekolah.tampilkan_predikat_rapor !== 0 && sekolah.tampilkan_predikat_rapor !== false;
  const extraEkskuls = Array.isArray(ponpes?.ekskul_lainnya)
    ? ponpes!.ekskul_lainnya.filter((e) => e && e.nama && e.nama.trim().length > 0)
    : [];
  const kokurikulerList = Array.isArray(data.kokurikulerKegiatan) ? data.kokurikulerKegiatan : [];

  const grouped: Record<string, NilaiRow[]> = {};
  for (const n of nilais) {
    const grp = n.kelompok || 'A_UMUM';
    if (!grouped[grp]) grouped[grp] = [];
    grouped[grp].push(n);
  }

  return (
    <article className="rapor-student-block rapor-sheet bg-white border border-slate-300 shadow-sm max-w-[210mm] mx-auto mb-8 p-8 sm:p-10">
      {/* Kop Madrasah */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          borderBottom: '3px double #000',
          paddingBottom: '10px',
          marginBottom: '14px',
        }}
      >
        {sekolah.logo_url ? (
          <div
            style={{
              width: '72px',
              height: '72px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: '0 0 72px',
            }}
          >
            <img
              src={sekolah.logo_url}
              alt={`Logo ${sekolah.nama_madrasah}`}
              style={{
                maxWidth: '70px',
                maxHeight: '70px',
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
              }}
            />
          </div>
        ) : (
          <div
            style={{
              width: '72px',
              height: '72px',
              border: '1px solid #666',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'sans-serif',
              fontSize: '8.5pt',
              fontWeight: 700,
              textAlign: 'center',
              color: '#444',
              flex: '0 0 72px',
              lineHeight: 1.2,
            }}
          >
            LOGO
            <br />
            MADRASAH
          </div>
        )}
        <div style={{ flex: 1, textAlign: 'center', fontSize: '10pt', lineHeight: 1.35 }}>
          <strong
            style={{
              fontSize: '12.5pt',
              display: 'block',
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
            }}
          >
            {sekolah.nama_madrasah}
          </strong>
          <div>
            {sekolah.alamat}, {sekolah.kabupaten_kota}, {sekolah.provinsi}
          </div>
          <div>
            NPSN: {sekolah.npsn}
            {sekolah.nsm ? ` · NSM: ${sekolah.nsm}` : ''}
          </div>
        </div>
        <div style={{ width: '72px', flex: '0 0 72px' }} aria-hidden="true" />
      </div>

      {/* Judul Rapor */}
      <div
        style={{
          textAlign: 'center',
          fontWeight: 700,
          fontSize: '12.5pt',
          marginBottom: '14px',
        }}
      >
        LAPORAN HASIL BELAJAR (RAPOR)
        <br />
        SEMESTER {sekolah.semester.toUpperCase()} · TAHUN AJARAN {sekolah.tahun_ajaran}
      </div>

      {/* Identitas Peserta Didik */}
      <table style={{ marginBottom: '12px' }}>
        <tbody>
          <tr>
            <td style={{ width: '19%', padding: '2px 4px', verticalAlign: 'top' }}>Nama Peserta Didik</td>
            <td style={{ width: '2%', padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ width: '41%', padding: '2px 4px', verticalAlign: 'top' }}>
              <strong>{santri.nama_lengkap}</strong>
            </td>
            <td style={{ width: '16%', padding: '2px 4px', verticalAlign: 'top' }}>Kelas</td>
            <td style={{ width: '2%', padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ width: '20%', padding: '2px 4px', verticalAlign: 'top' }}>{santri.nama_kelas}</td>
          </tr>
          <tr>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>NIS / NISN</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>
              {santri.nis || '-'} / {santri.nisn || '-'}
            </td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>Fase</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>{santri.fase}</td>
          </tr>
          <tr>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>Nama Sekolah</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>{sekolah.nama_madrasah}</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>Semester</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>
              {sekolah.semester === 'Ganjil' ? '1 (Ganjil)' : '2 (Genap)'}
            </td>
          </tr>
          <tr>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>NPSN / NSM</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>
              {sekolah.npsn} / {sekolah.nsm || '-'}
            </td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>Tahun Pelajaran</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>{sekolah.tahun_ajaran}</td>
          </tr>
          <tr>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>Alamat Sekolah</td>
            <td style={{ padding: '2px 4px', verticalAlign: 'top' }}>:</td>
            <td colSpan={4} style={{ padding: '2px 4px', verticalAlign: 'top' }}>
              {sekolah.alamat}, {sekolah.kabupaten_kota}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Section A: Capaian Intrakurikuler */}
      <div style={{ fontWeight: 700, marginBottom: '5px', textTransform: 'uppercase' }}>
        A. Capaian Intrakurikuler
      </div>
      <table className="rapor-grid" style={{ marginBottom: '14px' }}>
        <thead>
          <tr>
            <th style={{ width: '5%' }}>No</th>
            <th style={{ width: showPredikat ? '28%' : '30%' }}>Mata Pelajaran</th>
            <th style={{ width: '11%' }}>Nilai Akhir</th>
            {showPredikat && <th style={{ width: '9%' }}>Predikat</th>}
            <th style={{ width: showPredikat ? '47%' : '54%' }}>Capaian Kompetensi</th>
          </tr>
        </thead>
        <tbody>
          {nilais.length === 0 ? (
            <tr>
              <td
                colSpan={showPredikat ? 5 : 4}
                style={{ textAlign: 'center', fontStyle: 'italic', padding: '12px' }}
              >
                Belum ada nilai mata pelajaran yang diinput untuk santri ini.
              </td>
            </tr>
          ) : (
            GROUP_LABELS.map(({ key, label }) => {
              const items = grouped[key];
              if (!items || items.length === 0) return null;
              return (
                <React.Fragment key={key}>
                  <tr className="rapor-group-row">
                    <td colSpan={showPredikat ? 5 : 4}>{label}</td>
                  </tr>
                  {items.map((item, idx) => (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                      <td>{item.nama_mapel}</td>
                      <td style={{ textAlign: 'center' }}>
                        <strong>{Math.round(Number(item.nilai_akhir))}</strong>
                      </td>
                      {showPredikat && (
                        <td style={{ textAlign: 'center' }}>
                          <strong>{getPredikat(Number(item.nilai_akhir))}</strong>
                        </td>
                      )}
                      <td>
                        {item.deskripsi_tercapai}
                        {item.deskripsi_bimbingan && (
                          <>
                            <br />
                            <em>{item.deskripsi_bimbingan}</em>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>

      {/* Section B: Kepesantrenan */}
      <div style={{ fontWeight: 700, marginBottom: '5px', textTransform: 'uppercase' }}>
        B. Capaian Tahfidz Al-Qur&apos;an &amp; Karakter Kepesantrenan
      </div>
      <table className="rapor-grid" style={{ marginBottom: '16px' }}>
        <thead>
          <tr>
            <th style={{ width: '30%' }}>Aspek Penilaian</th>
            <th style={{ width: '20%' }}>Predikat</th>
            <th style={{ width: '50%' }}>Capaian / Keterangan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Tahfidz Al-Qur&apos;an</td>
            <td style={{ textAlign: 'center' }}>
              <strong>{ponpes?.predikat_tahfidz || '-'}</strong>
            </td>
            <td>{ponpes?.capaian_tahfidz || '-'}</td>
          </tr>
          <tr>
            <td>Akhlak &amp; Adab Asrama</td>
            <td style={{ textAlign: 'center' }}>{ponpes?.akhlak_asrama || '-'}</td>
            <td>Kedisiplinan tata tertib pondok pesantren dan pergaulan.</td>
          </tr>
          <tr>
            <td>Ibadah &amp; Ubudiyah</td>
            <td style={{ textAlign: 'center' }}>{ponpes?.ibadah_ubudiyah || '-'}</td>
            <td>Pelaksanaan shalat berjamaah dan amaliyah harian santri.</td>
          </tr>
        </tbody>
      </table>

      {/* Section C: Ekstrakurikuler (Pramuka Wajib + Ekskul Pilihan) */}
      <div style={{ fontWeight: 700, marginBottom: '5px', textTransform: 'uppercase' }}>
        C. Kegiatan Ekstrakurikuler
      </div>
      <table className="rapor-grid" style={{ marginBottom: '16px' }}>
        <thead>
          <tr>
            <th style={{ width: '6%' }}>No</th>
            <th style={{ width: '24%' }}>Kegiatan Ekstrakurikuler</th>
            <th style={{ width: '18%' }}>Predikat</th>
            <th style={{ width: '52%' }}>Keterangan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ textAlign: 'center' }}>1</td>
            <td>
              <strong>Pramuka</strong>
            </td>
            <td style={{ textAlign: 'center' }}>
              <strong>{ponpes?.pramuka_predikat || '-'}</strong>
            </td>
            <td>
              {ponpes?.pramuka_deskripsi ||
                (ponpes?.pramuka_predikat
                  ? 'Mengikuti kegiatan ekstrakurikuler wajib Pramuka dengan baik.'
                  : 'Belum ada penilaian ekstrakurikuler Pramuka.')}
            </td>
          </tr>
          {extraEkskuls.map((ex, idx) => (
            <tr key={`${ex.nama}-${idx}`}>
              <td style={{ textAlign: 'center' }}>{idx + 2}</td>
              <td>
                <strong>{ex.nama}</strong>
              </td>
              <td style={{ textAlign: 'center' }}>
                <strong>{ex.predikat || '-'}</strong>
              </td>
              <td>
                {ex.deskripsi ||
                  `Mengikuti kegiatan ekstrakurikuler ${ex.nama} dengan predikat ${ex.predikat || 'Baik'}.`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Page 2: P5RA & Pengesahan */}
      <div className="rapor-page-break pt-4 border-t border-dashed border-slate-300 print:border-0 print:pt-0">
        {/* Kop Ringkas Halaman 2 dengan Logo Dinamis */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            borderBottom: '2px double #000',
            paddingBottom: '6px',
            marginBottom: '12px',
          }}
        >
          {sekolah.logo_url ? (
            <div
              style={{
                width: '40px',
                height: '40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: '0 0 40px',
              }}
            >
              <img
                src={sekolah.logo_url}
                alt={`Logo ${sekolah.nama_madrasah}`}
                style={{
                  maxWidth: '38px',
                  maxHeight: '38px',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                }}
              />
            </div>
          ) : (
            <div style={{ width: '40px', flex: '0 0 40px' }} aria-hidden="true" />
          )}
          <div style={{ flex: 1, textAlign: 'center', fontSize: '9pt', lineHeight: 1.3 }}>
            <strong style={{ fontSize: '10pt', display: 'block', textTransform: 'uppercase' }}>
              {sekolah.nama_madrasah}
            </strong>
            <div>
              {santri.nama_lengkap} · Kelas {santri.nama_kelas} · Semester {sekolah.semester} TA{' '}
              {sekolah.tahun_ajaran}
            </div>
          </div>
          <div style={{ width: '40px', flex: '0 0 40px' }} aria-hidden="true" />
        </div>

        <div
          style={{
            textAlign: 'center',
            fontWeight: 700,
            fontSize: '12pt',
            marginBottom: '12px',
          }}
        >
          CAPAIAN KOKURIKULER
          <div style={{ fontSize: '9.5pt', fontWeight: 600, marginTop: '2px' }}>
            PROJEK LINTAS DISIPLIN, PEMBIASAAN &amp; P5RA (8 DIMENSI PROFIL LULUSAN)
          </div>
        </div>

        {kokurikulerList.length > 0 && (
          <>
            <div style={{ fontWeight: 700, marginBottom: '5px' }}>
              1. Daftar Kegiatan Kokurikuler Semester Ini
            </div>
            <table className="rapor-grid" style={{ marginBottom: '12px' }}>
              <thead>
                <tr>
                  <th style={{ width: '5%' }}>No</th>
                  <th style={{ width: '24%' }}>Jenis &amp; Nama Kegiatan</th>
                  <th style={{ width: '21%' }}>Dimensi Profil Lulusan</th>
                  <th style={{ width: '9%' }}>Capaian</th>
                  <th style={{ width: '41%' }}>Deskripsi Capaian</th>
                </tr>
              </thead>
              <tbody>
                {kokurikulerList.map((keg, idx) => (
                  <tr key={keg.id ?? idx}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>
                      <div style={{ fontSize: '8.5pt', color: '#444' }}>{keg.jenis}</div>
                      <strong>{keg.judul}</strong>
                    </td>
                    <td>{keg.dimensi_profil}</td>
                    <td style={{ textAlign: 'center' }}>
                      <strong>{keg.capaian}</strong>
                    </td>
                    <td>{keg.deskripsi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <div style={{ fontWeight: 700, marginBottom: '5px' }}>
          {kokurikulerList.length > 0
            ? '2. Projek Penguatan Profil Pelajar Pancasila & Rahmatan lil Alamin (P5RA)'
            : 'Projek Penguatan Profil Pelajar Pancasila & Rahmatan lil Alamin (P5RA)'}
        </div>
        <table className="rapor-grid" style={{ marginBottom: '10px' }}>
          <thead>
            <tr>
              <th style={{ width: '5%' }}>No</th>
              <th style={{ width: '27%' }}>Tema &amp; Judul Projek</th>
              <th style={{ width: '20%' }}>Nilai Rahmatan lil Alamin</th>
              <th style={{ width: '10%' }}>Capaian</th>
              <th style={{ width: '38%' }}>Catatan Proses</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ textAlign: 'center' }}>1</td>
              <td>
                <strong>{ponpes?.p5ra_tema || 'Kearifan Lokal & Hidup Berkelanjutan'}</strong>
                <br />
                {ponpes?.p5ra_judul || 'Pesantren Hijau Berbasis Ekoteologi'}
              </td>
              <td style={{ textAlign: 'center' }}>
                {ponpes?.p5ra_nilai_rahmatan || "Ta'addub & Qudwah"}
              </td>
              <td style={{ textAlign: 'center' }}>
                <strong>{ponpes?.p5ra_predikat || 'BSH'}</strong>
              </td>
              <td>
                {ponpes?.p5ra_catatan ||
                  'Ananda menunjukkan kerja sama dan kepedulian yang baik selama projek berlangsung.'}
              </td>
            </tr>
          </tbody>
        </table>

        {data.p5raDimensi && data.p5raDimensi.length > 0 && (
          <>
            <div style={{ fontWeight: 700, marginBottom: '5px', marginTop: '10px' }}>
              Rincian Capaian Dimensi P5RA per Sub-Elemen
            </div>
            <table className="rapor-grid" style={{ marginBottom: '8px' }}>
              <thead>
                <tr>
                  <th style={{ width: '5%' }}>No</th>
                  <th style={{ width: '28%' }}>Dimensi, Elemen &amp; Sub-Elemen</th>
                  <th style={{ width: '16%' }}>Nilai Rahmatan</th>
                  <th style={{ width: '9%' }}>Capaian</th>
                  <th style={{ width: '42%' }}>Deskripsi Progres Capaian</th>
                </tr>
              </thead>
              <tbody>
                {data.p5raDimensi.map((dim, idx) => (
                  <tr key={dim.id ?? idx}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>
                      <strong>{dim.dimensi}</strong>
                      {dim.elemen ? (
                        <>
                          <br />
                          <span style={{ fontSize: '9.5pt' }}>Elemen: {dim.elemen}</span>
                        </>
                      ) : null}
                      <br />
                      <em style={{ fontSize: '9.5pt' }}>{dim.sub_elemen}</em>
                    </td>
                    <td style={{ textAlign: 'center' }}>{dim.nilai_rahmatan}</td>
                    <td style={{ textAlign: 'center' }}>
                      <strong>{dim.capaian}</strong>
                    </td>
                    <td>{dim.deskripsi_progres}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <p style={{ fontSize: '9pt', marginBottom: '16px' }}>
          <strong>Keterangan Predikat:</strong> MB = Mulai Berkembang | SB = Sedang Berkembang | BSH = Berkembang Sesuai Harapan | SAB = Sangat Berkembang
        </p>

        <section className="rapor-report-end" style={{ marginTop: '14px' }}>
          <div
            style={{
              textAlign: 'center',
              fontWeight: 700,
              fontSize: '11.5pt',
              marginBottom: '10px',
            }}
          >
            REKAP KEHADIRAN, PREDIKAT DAN PENGESAHAN
          </div>
          <table className="rapor-grid" style={{ marginBottom: '10px' }}>
            <thead>
              <tr>
                <th colSpan={2}>Rekap Kehadiran</th>
                <th>Predikat Akhir</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ width: '35%' }}>Sakit</td>
                <td style={{ width: '25%', textAlign: 'center' }}>{ponpes?.sakit ?? 0} hari</td>
                <td rowSpan={3} style={{ width: '40%', textAlign: 'center', verticalAlign: 'middle' }}>
                  <strong style={{ fontSize: '12pt' }}>{ponpes?.p5ra_predikat || '—'}</strong>
                  <br />
                  <small>Predikat projek / kepesantrenan</small>
                </td>
              </tr>
              <tr>
                <td>Izin</td>
                <td style={{ textAlign: 'center' }}>{ponpes?.izin ?? 0} hari</td>
              </tr>
              <tr>
                <td>Tanpa keterangan</td>
                <td style={{ textAlign: 'center' }}>{ponpes?.alpha ?? 0} hari</td>
              </tr>
            </tbody>
          </table>

          <table className="rapor-grid" style={{ marginBottom: '20px' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Catatan Wali Kelas / Musyrif</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ minHeight: '42px' }}>{ponpes?.catatan || '—'}</td>
              </tr>
            </tbody>
          </table>

          <table style={{ width: '100%', textAlign: 'center', marginTop: '24px' }}>
            <tbody>
              <tr>
                <td style={{ width: '33.33%', verticalAlign: 'top', padding: '4px' }}>
                  Mengetahui,
                  <br />
                  Kepala Madrasah
                  <div style={{ height: '62px' }} />
                  <strong>
                    <u>{sekolah.kepala_madrasah}</u>
                  </strong>
                  <br />
                  NIP. {sekolah.nip_kepala || '—'}
                </td>
                <td style={{ width: '33.33%', verticalAlign: 'top', padding: '4px' }}>
                  {sekolah.kabupaten_kota}, {formatDateID(sekolah.tanggal_rapor)}
                  <br />
                  Wali Kelas
                  <div style={{ height: '62px' }} />
                  <strong>
                    <u>{santri.wali_kelas || '—'}</u>
                  </strong>
                  <br />
                  NIP. {santri.nip_wali || '—'}
                </td>
                <td style={{ width: '33.33%', verticalAlign: 'top', padding: '4px' }}>
                  Mengetahui,
                  <br />
                  Orang Tua / Wali
                  <div style={{ height: '62px' }} />
                  ( ..................................... )
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </article>
  );
}

export default function RaporPrintView({ mode, targetId, onClose }: RaporPrintViewProps) {
  const [reports, setReports] = useState<RaporData[]>([]);
  const [title, setTitle] = useState('Pratinjau Cetak Rapor');
  const [subtitle, setSubtitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (mode === 'santri') {
          const data = await apiFetch<RaporData>(`/api/rapor/santri/${targetId}`);
          if (!active) return;
          setReports([data]);
          setTitle(`Rapor ${data.santri.nama_lengkap}`);
          setSubtitle(`Kelas ${data.santri.nama_kelas} · TA ${data.sekolah.tahun_ajaran} (${data.sekolah.semester})`);
        } else {
          const data = await apiFetch<{ kelas: any; sekolah: any; reports: RaporData[] }>(
            `/api/rapor/kelas/${targetId}`
          );
          if (!active) return;
          setReports(data.reports);
          setTitle(`Rapor Gabungan Kelas ${data.kelas.nama_kelas}`);
          setSubtitle(
            `${data.reports.length} santri · TA ${data.sekolah.tahun_ajaran} (${data.sekolah.semester})`
          );
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Gagal memuat pratinjau rapor.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [mode, targetId]);

  return (
    <div className="min-h-screen bg-slate-200 rapor-print-container">
      {/* Sticky Print Toolbar */}
      <div className="no-print sticky top-0 z-20 bg-emerald-950 text-white border-b border-emerald-900 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-100 bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{title}</div>
            {subtitle && <div className="text-xs text-emerald-200 truncate">{subtitle}</div>}
          </div>
        </div>

        <button
          type="button"
          disabled={loading || reports.length === 0}
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-emerald-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>{mode === 'kelas' ? 'Cetak / Simpan PDF Gabungan' : 'Cetak / Simpan sebagai PDF'}</span>
        </button>
      </div>

      <div className="py-8 px-4">
        {loading && (
          <div className="max-w-xl mx-auto bg-white border border-slate-300 rounded-xl p-8 text-center text-sm text-slate-600">
            Menyiapkan lembar rapor standar e-Rapor 2025.2...
          </div>
        )}

        {error && (
          <div className="max-w-xl mx-auto bg-white border border-red-200 rounded-xl p-6 text-center">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              Kembali ke Dashboard
            </button>
          </div>
        )}

        {!loading &&
          !error &&
          reports.map((rep) => <SingleRaporSheet key={rep.santri.id} data={rep} />)}
      </div>
    </div>
  );
}
