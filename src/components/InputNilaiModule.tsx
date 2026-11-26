import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { apiFetch } from '../lib/api';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  FileSpreadsheet,
  Save,
  TrendingUp,
} from 'lucide-react';
import type { Fase, Kelas, Mapel, NilaiRow, Santri, Sekolah, TujuanPembelajaran, User } from '../types';

interface InputNilaiModuleProps {
  user: User;
  sekolah: Sekolah;
  onGoTp: (mapelId: number, fase: Fase) => void;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

type MasteryCategory = 'remedial' | 'tuntas' | 'pengayaan' | 'belum_dinilai';

function getPredikat(score: number | null): string {
  if (score === null) return '';
  if (score >= 86) return 'A';
  if (score >= 76) return 'B';
  if (score >= 66) return 'C';
  return 'D';
}

function getMasteryCategory(
  score: number | null,
  kkm: number,
  pengayaanMin: number
): MasteryCategory {
  if (score === null) return 'belum_dinilai';
  if (score < kkm) return 'remedial';
  if (score >= pengayaanMin) return 'pengayaan';
  return 'tuntas';
}

const MASTERY_META: Record<
  MasteryCategory,
  { label: string; shortLabel: string; textClass: string; rekomendasi: string }
> = {
  remedial: {
    label: 'Perlu Remedial',
    shortLabel: 'Remedial',
    textClass: 'text-red-700 font-semibold',
    rekomendasi: 'Pendampingan & uji ulang TP belum tuntas',
  },
  tuntas: {
    label: 'Tuntas KKM',
    shortLabel: 'Tuntas',
    textClass: 'text-emerald-700 font-semibold',
    rekomendasi: 'Pertahankan capaian kompetensi',
  },
  pengayaan: {
    label: 'Layak Pengayaan',
    shortLabel: 'Pengayaan',
    textClass: 'text-sky-700 font-semibold',
    rekomendasi: 'Berikan materi pengayaan / tutor sebaya',
  },
  belum_dinilai: {
    label: 'Belum Dinilai',
    shortLabel: 'Belum Dinilai',
    textClass: 'text-slate-400',
    rekomendasi: 'Lengkapi skor TP',
  },
};

export default function InputNilaiModule({ user, sekolah, onGoTp, onFlash }: InputNilaiModuleProps) {
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [mapels, setMapels] = useState<Mapel[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [selectedMapelId, setSelectedMapelId] = useState<number>(0);
  const [kelasObj, setKelasObj] = useState<Kelas | null>(null);
  const [tps, setTps] = useState<TujuanPembelajaran[]>([]);
  const [santris, setSantris] = useState<Santri[]>([]);
  const [scoresMap, setScoresMap] = useState<Record<number, Record<number, string>>>({});
  const [nilaisMap, setNilaisMap] = useState<Record<number, NilaiRow>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // KKM & Analisis Ketuntasan Belajar state
  const [kkm, setKkm] = useState<number>(75);
  const [pengayaanMin, setPengayaanMin] = useState<number>(90);
  const [savedKkm, setSavedKkm] = useState<number>(75);
  const [savedPengayaanMin, setSavedPengayaanMin] = useState<number>(90);
  const [savingKkm, setSavingKkm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'semua' | MasteryCategory>('semua');
  const [showDetailAnalysis, setShowDetailAnalysis] = useState(true);

  const loadData = async (kId?: number, mId?: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (kId) params.set('kelas_id', String(kId));
      if (mId) params.set('mapel_id', String(mId));
      const res = await apiFetch<{
        kelasList: Kelas[];
        mapels: Mapel[];
        selectedKelasId: number;
        selectedMapelId: number;
        kelasObj: Kelas | null;
        tps: TujuanPembelajaran[];
        santris: Santri[];
        scoresMap: Record<number, Record<number, number | ''>>;
        nilaisMap: Record<number, NilaiRow>;
        kkm?: number;
        pengayaanMin?: number;
      }>(`/api/input-nilai?${params.toString()}`);

      setKelasList(res.kelasList);
      setMapels(res.mapels);
      setSelectedKelasId(res.selectedKelasId);
      setSelectedMapelId(res.selectedMapelId);
      setKelasObj(res.kelasObj);
      setTps(res.tps);
      setSantris(res.santris);

      const loadedKkm = Number.isFinite(Number(res.kkm)) ? Number(res.kkm) : 75;
      const loadedPengayaan = Number.isFinite(Number(res.pengayaanMin))
        ? Number(res.pengayaanMin)
        : 90;
      setKkm(loadedKkm);
      setPengayaanMin(loadedPengayaan);
      setSavedKkm(loadedKkm);
      setSavedPengayaanMin(loadedPengayaan);
      setStatusFilter('semua');

      const normalized: Record<number, Record<number, string>> = {};
      for (const s of res.santris) {
        normalized[s.id] = {};
        for (const tp of res.tps) {
          const val = res.scoresMap?.[s.id]?.[tp.id];
          normalized[s.id][tp.id] =
            val === '' || val === undefined || val === null ? '' : String(val);
        }
      }
      setScoresMap(normalized);
      setNilaisMap(res.nilaisMap || {});
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat lembar input nilai.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleScoreChange = (santriId: number, tpId: number, value: string) => {
    setScoresMap((prev) => ({
      ...prev,
      [santriId]: {
        ...(prev[santriId] || {}),
        [tpId]: value,
      },
    }));
  };

  const computeLiveAvg = (santriId: number): number | null => {
    const row = scoresMap[santriId] || {};
    const nums: number[] = [];
    for (const tp of tps) {
      const raw = row[tp.id];
      if (raw !== '' && raw !== undefined) {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) nums.push(n);
      }
    }
    if (nums.length === 0) return null;
    return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
  };

  // Real-time Analisis Ketuntasan Belajar computation
  const masteryAnalysis = useMemo(() => {
    const rows = santris.map((s) => {
      const avg = computeLiveAvg(s.id);
      const category = getMasteryCategory(avg, kkm, pengayaanMin);
      const weakTps: { kode: string; skor: number }[] = [];

      for (const tp of tps) {
        const raw = scoresMap[s.id]?.[tp.id];
        if (raw !== '' && raw !== undefined) {
          const num = Number(raw);
          if (Number.isFinite(num) && num < kkm) {
            weakTps.push({ kode: tp.kode_tp, skor: num });
          }
        }
      }

      return {
        santri: s,
        avg,
        category,
        weakTps,
        gapToKkm: avg !== null && avg < kkm ? Math.round((kkm - avg) * 10) / 10 : 0,
      };
    });

    const remedialList = rows
      .filter((r) => r.category === 'remedial')
      .sort((a, b) => (a.avg ?? 0) - (b.avg ?? 0));
    const tuntasList = rows.filter((r) => r.category === 'tuntas');
    const pengayaanList = rows
      .filter((r) => r.category === 'pengayaan')
      .sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));
    const belumDinilaiList = rows.filter((r) => r.category === 'belum_dinilai');

    const gradedCount = rows.length - belumDinilaiList.length;
    const totalTuntasAll = tuntasList.length + pengayaanList.length;
    const ketuntasanPct = gradedCount > 0 ? Math.round((totalTuntasAll / gradedCount) * 100) : 0;
    const classAvg =
      gradedCount > 0
        ? (
            rows.reduce((acc, r) => acc + (r.avg ?? 0), 0) / gradedCount
          ).toFixed(1)
        : null;

    // Per-TP mastery breakdown
    const tpBreakdown = tps.map((tp) => {
      let sum = 0;
      let count = 0;
      let belowKkm = 0;
      for (const s of santris) {
        const raw = scoresMap[s.id]?.[tp.id];
        if (raw !== '' && raw !== undefined) {
          const num = Number(raw);
          if (Number.isFinite(num) && num >= 0 && num <= 100) {
            sum += num;
            count++;
            if (num < kkm) belowKkm++;
          }
        }
      }
      const avg = count > 0 ? Number((sum / count).toFixed(1)) : null;
      const pctTuntas = count > 0 ? Math.round(((count - belowKkm) / count) * 100) : 0;
      return {
        tp,
        count,
        avg,
        belowKkm,
        pctTuntas,
      };
    });

    const rowMap: Record<number, (typeof rows)[number]> = {};
    for (const r of rows) rowMap[r.santri.id] = r;

    return {
      rows,
      rowMap,
      remedialList,
      tuntasList,
      pengayaanList,
      belumDinilaiList,
      gradedCount,
      totalTuntasAll,
      ketuntasanPct,
      classAvg,
      tpBreakdown,
    };
  }, [santris, tps, scoresMap, kkm, pengayaanMin]);

  const filteredSantris = useMemo(() => {
    if (statusFilter === 'semua') return santris;
    return santris.filter((s) => masteryAnalysis.rowMap[s.id]?.category === statusFilter);
  }, [santris, statusFilter, masteryAnalysis]);

  const kkmHasChanges = kkm !== savedKkm || pengayaanMin !== savedPengayaanMin;

  const handleSaveKkm = async () => {
    if (!selectedKelasId || !selectedMapelId) return;
    if (kkm < 40 || kkm > 95) {
      onFlash('Nilai KKM harus berada pada rentang 40 hingga 95.', 'error');
      return;
    }
    if (pengayaanMin <= kkm || pengayaanMin > 100) {
      onFlash('Batas Pengayaan harus lebih tinggi dari KKM (maksimal 100).', 'error');
      return;
    }
    setSavingKkm(true);
    try {
      const res = await apiFetch<{ ok: boolean; kkm: number; pengayaanMin: number; message: string }>(
        '/api/input-nilai/kkm',
        {
          method: 'PUT',
          body: JSON.stringify({
            kelas_id: selectedKelasId,
            mapel_id: selectedMapelId,
            kkm,
            pengayaan_min: pengayaanMin,
          }),
        }
      );
      setSavedKkm(res.kkm);
      setSavedPengayaanMin(res.pengayaanMin);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan pengaturan KKM.', 'error');
    } finally {
      setSavingKkm(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKelasId || !selectedMapelId) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/input-nilai', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          mapel_id: selectedMapelId,
          kkm,
          skor_tp: scoresMap,
        }),
      });
      onFlash(res.message, 'success');
      await loadData(selectedKelasId, selectedMapelId);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan nilai.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (!kelasObj || santris.length === 0) {
      onFlash('Belum ada data santri untuk diekspor.', 'error');
      return;
    }

    const activeMapel = mapels.find((m) => m.id === selectedMapelId);
    const mapelName = activeMapel?.nama_mapel || 'Mata Pelajaran';
    const exportDate = new Date().toISOString().slice(0, 10);

    // Sheet 1: Nilai Santri + Status Ketuntasan KKM
    const metaRows: (string | number)[][] = [
      ['REKAP NILAI SANTRI & ANALISIS KETUNTASAN BELAJAR (KKM)'],
      ['Madrasah / Sekolah', `${sekolah.nama_madrasah} (NPSN: ${sekolah.npsn})`],
      ['Tahun Pelajaran / Semester', `${sekolah.tahun_ajaran} · ${sekolah.semester}`],
      ['Kelas / Fase', `${kelasObj.nama_kelas} · Fase ${kelasObj.fase}`],
      ['Mata Pelajaran', mapelName],
      ['KKM / Batas Pengayaan', `KKM: ${kkm} · Pengayaan: >= ${pengayaanMin}`],
      ['Tanggal Ekspor', exportDate],
      [],
    ];

    const headerRow = [
      'No',
      'NIS',
      'NISN',
      'Nama Santri',
      'L/P',
      ...tps.map((t) => t.kode_tp),
      'Nilai Akhir',
      'Predikat',
      'Status Ketuntasan',
      'TP Belum Tuntas (< KKM)',
      'Rekomendasi Tindak Lanjut',
      'Deskripsi Tercapai',
      'Deskripsi Pendampingan',
    ];

    const dataRows = santris.map((s, idx) => {
      const analysisRow = masteryAnalysis.rowMap[s.id];
      const liveAvg = analysisRow?.avg ?? null;
      const cat = analysisRow?.category ?? 'belum_dinilai';
      const nRow = nilaisMap[s.id];
      const tpValues = tps.map((t) => {
        const raw = scoresMap[s.id]?.[t.id];
        if (raw === '' || raw === undefined) return '';
        const n = Number(raw);
        return Number.isFinite(n) ? n : '';
      });

      return [
        idx + 1,
        s.nis || '',
        s.nisn || '',
        s.nama_lengkap,
        s.jenis_kelamin || '',
        ...tpValues,
        liveAvg !== null ? liveAvg : '',
        getPredikat(liveAvg),
        MASTERY_META[cat].label,
        analysisRow?.weakTps.map((w) => `${w.kode} (${w.skor})`).join(', ') || '-',
        MASTERY_META[cat].rekomendasi,
        nRow?.deskripsi_tercapai || '',
        nRow?.deskripsi_bimbingan || '',
      ];
    });

    const sheetNilai = XLSX.utils.aoa_to_sheet([...metaRows, headerRow, ...dataRows]);
    sheetNilai['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 16 },
      { wch: 30 },
      { wch: 6 },
      ...tps.map(() => ({ wch: 10 })),
      { wch: 12 },
      { wch: 10 },
      { wch: 18 },
      { wch: 24 },
      { wch: 34 },
      { wch: 48 },
      { wch: 48 },
    ];

    // Sheet 2: Analisis Ketuntasan Belajar
    const analisisRows: (string | number)[][] = [
      ['RINGKASAN ANALISIS KETUNTASAN BELAJAR'],
      ['KKM Ditetapkan', kkm],
      ['Batas Pengayaan', pengayaanMin],
      ['Santri Sudah Dinilai', `${masteryAnalysis.gradedCount} dari ${santris.length}`],
      ['Rata-rata Kelas', masteryAnalysis.classAvg ?? '-'],
      ['Ketuntasan Klasikal (%)', `${masteryAnalysis.ketuntasanPct}%`],
      ['Jumlah Perlu Remedial (< KKM)', masteryAnalysis.remedialList.length],
      ['Jumlah Tuntas (KKM s.d. < Pengayaan)', masteryAnalysis.tuntasList.length],
      ['Jumlah Layak Pengayaan (>= Batas Pengayaan)', masteryAnalysis.pengayaanList.length],
      [],
      ['ANALISIS KETUNTASAN PER TUJUAN PEMBELAJARAN (TP)'],
      ['Kode TP', 'Deskripsi TP', 'Rata-rata Skor', 'Santri < KKM', 'Ketuntasan TP (%)'],
      ...masteryAnalysis.tpBreakdown.map((item) => [
        item.tp.kode_tp,
        item.tp.deskripsi_tp,
        item.avg ?? '-',
        item.belowKkm,
        `${item.pctTuntas}%`,
      ]),
    ];
    const sheetAnalisis = XLSX.utils.aoa_to_sheet(analisisRows);
    sheetAnalisis['!cols'] = [{ wch: 28 }, { wch: 52 }, { wch: 16 }, { wch: 14 }, { wch: 18 }];

    // Sheet 3: Referensi TP
    const tpHeader = ['Urutan ATP', 'Kode TP', 'Fase', 'Elemen CP', 'Deskripsi Tujuan Pembelajaran'];
    const tpRows = tps.map((t) => [
      t.urutan_atp,
      t.kode_tp,
      t.fase,
      t.elemen_cp || '',
      t.deskripsi_tp,
    ]);
    const sheetTp = XLSX.utils.aoa_to_sheet([tpHeader, ...tpRows]);
    sheetTp['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 24 }, { wch: 64 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetNilai, 'Nilai Santri');
    XLSX.utils.book_append_sheet(wb, sheetAnalisis, 'Analisis Ketuntasan');
    XLSX.utils.book_append_sheet(wb, sheetTp, 'Referensi TP');

    const safeSlug = (str: string) =>
      str
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);

    const filename = `Nilai_${safeSlug(kelasObj.nama_kelas)}_${safeSlug(mapelName)}_${exportDate.replace(/-/g, '')}.xlsx`;
    XLSX.writeFile(wb, filename);
    onFlash(`Backup nilai & analisis ketuntasan berhasil diekspor ke ${filename}`, 'success');
  };

  const remedialPct =
    masteryAnalysis.gradedCount > 0
      ? Math.round((masteryAnalysis.remedialList.length / masteryAnalysis.gradedCount) * 100)
      : 0;
  const tuntasOnlyPct =
    masteryAnalysis.gradedCount > 0
      ? Math.round((masteryAnalysis.tuntasList.length / masteryAnalysis.gradedCount) * 100)
      : 0;
  const pengayaanPct =
    masteryAnalysis.gradedCount > 0
      ? Math.max(0, 100 - remedialPct - tuntasOnlyPct)
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Input Nilai Berbasis TP/ATP &amp; Analisis Ketuntasan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Masukkan skor 0–100 pada masing-masing Tujuan Pembelajaran. Sistem otomatis memetakan santri Remedial, Tuntas, dan Pengayaan sesuai KKM yang ditetapkan.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div className="min-w-[200px] flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1.5">Rombel Kelas</label>
          <select
            value={selectedKelasId}
            onChange={(e) => {
              const nextK = Number(e.target.value);
              setSelectedKelasId(nextK);
              loadData(nextK, selectedMapelId);
            }}
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
          >
            {kelasList.length === 0 && <option value={0}>Belum ada kelas ditugaskan</option>}
            {kelasList.map((k) => (
              <option key={k.id} value={k.id}>
                Kelas {k.nama_kelas} (Fase {k.fase})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[240px] flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1.5">Mata Pelajaran</label>
          <select
            value={selectedMapelId}
            onChange={(e) => {
              const nextM = Number(e.target.value);
              setSelectedMapelId(nextM);
              loadData(selectedKelasId, nextM);
            }}
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
          >
            {mapels.length === 0 && <option value={0}>Belum ada mapel ditugaskan</option>}
            {mapels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nama_mapel}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={loading || santris.length === 0 || tps.length === 0}
          onClick={handleExportExcel}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Ekspor Excel (.xlsx)</span>
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Memuat lembar penilaian TP...
        </div>
      ) : kelasList.length === 0 || mapels.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Belum ada kelas atau mata pelajaran yang tersedia untuk akun Anda.
        </div>
      ) : tps.length === 0 ? (
        <div className="flex items-start gap-3 p-5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <div className="font-semibold">
              Belum ada TP/ATP untuk mata pelajaran &amp; Fase {kelasObj?.fase || 'D'} ini.
            </div>
            <p className="mt-1 text-amber-800">
              Tujuan Pembelajaran harus terdaftar terlebih dahulu sebelum pengisian nilai dilakukan.
            </p>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => onGoTp(selectedMapelId, (kelasObj?.fase || 'D') as Fase)}
                className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Buat TP pada Bank CP/ATP
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Panel Analisis Ketuntasan Belajar (KKM / KKTP) */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Analisis Ketuntasan Belajar (KKM / KKTP)
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Kategorisasi otomatis secara real-time saat skor TP diisi: Remedial (&lt; KKM), Tuntas (KKM – {Math.max(kkm, pengayaanMin - 1)}), dan Pengayaan (≥ {pengayaanMin}).
                </p>
              </div>

              {/* KKM & Pengayaan Controls */}
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    KKM / KKTP
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={40}
                      max={95}
                      value={kkm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setKkm(val);
                          if (pengayaanMin <= val) {
                            setPengayaanMin(Math.min(100, val + 10));
                          }
                        }
                      }}
                      className="w-20 h-9 px-2.5 text-sm font-mono tabular-nums text-center bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                      {[70, 75, 80].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setKkm(preset);
                            if (pengayaanMin <= preset) {
                              setPengayaanMin(Math.min(100, preset + 10));
                            }
                          }}
                          className={`px-2 py-1 text-xs font-mono tabular-nums font-semibold rounded-md transition-colors cursor-pointer ${
                            kkm === preset
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Batas Pengayaan (≥)
                  </label>
                  <input
                    type="number"
                    min={Math.min(100, kkm + 1)}
                    max={100}
                    value={pengayaanMin}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) setPengayaanMin(val);
                    }}
                    className="w-20 h-9 px-2.5 text-sm font-mono tabular-nums text-center bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSaveKkm}
                  disabled={savingKkm || !kkmHasChanges}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingKkm ? 'Menyimpan...' : 'Simpan KKM'}</span>
                </button>
              </div>
            </div>

            {/* Summary KPI Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 border-b border-slate-200">
              <div className="p-4 sm:px-5">
                <div className="text-xs font-medium text-slate-500">Ketuntasan Klasikal</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {masteryAnalysis.gradedCount > 0 ? `${masteryAnalysis.ketuntasanPct}%` : '—'}
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    · Rerata {masteryAnalysis.classAvg ?? '—'}
                  </span>
                </div>
              </div>

              <div className="p-4 sm:px-5">
                <div className="text-xs font-medium text-slate-500">Perlu Remedial (&lt; {kkm})</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      masteryAnalysis.remedialList.length > 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {masteryAnalysis.remedialList.length}
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    santri ({remedialPct}%)
                  </span>
                </div>
              </div>

              <div className="p-4 sm:px-5">
                <div className="text-xs font-medium text-slate-500">
                  Tuntas ({kkm}–{Math.max(kkm, pengayaanMin - 1)})
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                    {masteryAnalysis.tuntasList.length}
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    santri ({tuntasOnlyPct}%)
                  </span>
                </div>
              </div>

              <div className="p-4 sm:px-5">
                <div className="text-xs font-medium text-slate-500">
                  Layak Pengayaan (≥ {pengayaanMin})
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-sky-700">
                    {masteryAnalysis.pengayaanList.length}
                  </span>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    santri ({pengayaanPct}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Proportion Bar + Toggleable Remedial/Pengayaan & Per-TP Breakdown */}
            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Distribusi Ketuntasan ({masteryAnalysis.gradedCount} dari {santris.length} santri dinilai)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDetailAnalysis((v) => !v)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                  >
                    {showDetailAnalysis ? 'Sembunyikan Rincian' : 'Tampilkan Rincian Remedial & TP'}
                  </button>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                  {masteryAnalysis.gradedCount > 0 ? (
                    <>
                      {remedialPct > 0 && (
                        <div
                          className="h-full bg-red-600 transition-all"
                          style={{ width: `${remedialPct}%` }}
                          title={`Remedial: ${masteryAnalysis.remedialList.length} santri (${remedialPct}%)`}
                        />
                      )}
                      {tuntasOnlyPct > 0 && (
                        <div
                          className="h-full bg-emerald-700 transition-all"
                          style={{ width: `${tuntasOnlyPct}%` }}
                          title={`Tuntas: ${masteryAnalysis.tuntasList.length} santri (${tuntasOnlyPct}%)`}
                        />
                      )}
                      {pengayaanPct > 0 && (
                        <div
                          className="h-full bg-sky-600 transition-all"
                          style={{ width: `${pengayaanPct}%` }}
                          title={`Pengayaan: ${masteryAnalysis.pengayaanList.length} santri (${pengayaanPct}%)`}
                        />
                      )}
                    </>
                  ) : null}
                </div>
              </div>

              {showDetailAnalysis && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
                  {/* Fokus Remedial */}
                  <div className="lg:col-span-4 space-y-2">
                    <div className="text-xs font-semibold text-red-700">
                      Prioritas Remedial ({masteryAnalysis.remedialList.length} santri)
                    </div>
                    {masteryAnalysis.remedialList.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        {masteryAnalysis.gradedCount === 0
                          ? 'Belum ada nilai yang diinput.'
                          : `Seluruh santri yang dinilai telah mencapai KKM (${kkm}).`}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                        {masteryAnalysis.remedialList.map((item) => (
                          <div key={item.santri.id} className="py-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 truncate">
                                {item.santri.nama_lengkap}
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                                {item.avg} (-{item.gapToKkm})
                              </span>
                            </div>
                            {item.weakTps.length > 0 && (
                              <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                                TP rendah:{' '}
                                {item.weakTps.map((w) => `${w.kode} (${w.skor})`).join(', ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Layak Pengayaan */}
                  <div className="lg:col-span-4 space-y-2 lg:border-l lg:border-slate-100 lg:pl-5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>Kandidat Pengayaan ({masteryAnalysis.pengayaanList.length} santri)</span>
                    </div>
                    {masteryAnalysis.pengayaanList.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Belum ada santri yang mencapai ambang pengayaan (≥ {pengayaanMin}).
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                        {masteryAnalysis.pengayaanList.map((item) => (
                          <div
                            key={item.santri.id}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-semibold text-slate-900 truncate">
                              {item.santri.nama_lengkap}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-sky-700 shrink-0">
                              {item.avg} · Predikat {getPredikat(item.avg)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Ketuntasan per TP */}
                  <div className="lg:col-span-4 space-y-2 lg:border-l lg:border-slate-100 lg:pl-5">
                    <div className="text-xs font-semibold text-slate-700">
                      Ketuntasan per Tujuan Pembelajaran
                    </div>
                    <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                      {masteryAnalysis.tpBreakdown.map((item) => (
                        <div key={item.tp.id} className="py-2 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-emerald-800">
                              {item.tp.kode_tp}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              Rerata {item.avg ?? '—'} ·{' '}
                              <strong
                                className={
                                  item.belowKkm > 0 ? 'text-red-700' : 'text-emerald-700'
                                }
                              >
                                {item.pctTuntas}% tuntas
                              </strong>
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.belowKkm > 0
                              ? `${item.belowKkm} santri di bawah KKM · ${item.tp.deskripsi_tp}`
                              : item.tp.deskripsi_tp}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Main Input Nilai Form & Table */}
          <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* TP Legend & Status Filter Tabs */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-700">
                  Referensi Tujuan Pembelajaran (TP):
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
                  {tps.map((t) => (
                    <span key={t.id}>
                      <strong className="font-mono text-emerald-800">{t.kode_tp}</strong>:{' '}
                      {t.deskripsi_tp}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(
                    [
                      { key: 'semua', label: `Semua (${santris.length})` },
                      { key: 'remedial', label: `Remedial (${masteryAnalysis.remedialList.length})` },
                      { key: 'tuntas', label: `Tuntas (${masteryAnalysis.tuntasList.length})` },
                      {
                        key: 'pengayaan',
                        label: `Pengayaan (${masteryAnalysis.pengayaanList.length})`,
                      },
                      {
                        key: 'belum_dinilai',
                        label: `Belum Dinilai (${masteryAnalysis.belumDinilaiList.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === tab.key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Kolom skor berwarna merah menandakan TP di bawah KKM ({kkm})
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 min-w-[200px]">Nama Santri</th>
                    {tps.map((t) => (
                      <th
                        key={t.id}
                        title={t.deskripsi_tp}
                        className="py-3 px-3 text-center font-mono w-24"
                      >
                        {t.kode_tp}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-center w-24">Nilai Akhir</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap w-32">Status KKM</th>
                    <th className="py-3 px-4 min-w-[260px]">Deskripsi Capaian Kompetensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSantris.length === 0 ? (
                    <tr>
                      <td colSpan={tps.length + 4} className="py-10 text-center text-slate-500 text-xs">
                        {santris.length === 0
                          ? 'Belum ada santri di kelas ini.'
                          : 'Tidak ada santri pada kategori ketuntasan yang dipilih.'}
                      </td>
                    </tr>
                  ) : (
                    filteredSantris.map((s) => {
                      const analysisRow = masteryAnalysis.rowMap[s.id];
                      const liveAvg = analysisRow?.avg ?? null;
                      const cat = analysisRow?.category ?? 'belum_dinilai';
                      const meta = MASTERY_META[cat];
                      const nRow = nilaisMap[s.id];

                      return (
                        <tr key={s.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-semibold text-slate-900">{s.nama_lengkap}</td>
                          {tps.map((t) => {
                            const rawVal = scoresMap[s.id]?.[t.id] ?? '';
                            const numVal = rawVal !== '' ? Number(rawVal) : null;
                            const isBelowKkm =
                              numVal !== null && Number.isFinite(numVal) && numVal < kkm;
                            return (
                              <td key={t.id} className="py-2.5 px-2 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="any"
                                  aria-label={`${s.nama_lengkap} ${t.kode_tp}`}
                                  value={rawVal}
                                  onChange={(e) => handleScoreChange(s.id, t.id, e.target.value)}
                                  className={`w-20 h-9 px-2 text-center font-mono tabular-nums text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700 ${
                                    isBelowKkm
                                      ? 'border-red-300 bg-red-50/50 text-red-900'
                                      : 'border-slate-300 bg-white text-slate-900'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="py-3 px-3 text-center font-mono font-bold tabular-nums text-slate-900">
                            {liveAvg !== null ? liveAvg : '—'}
                          </td>
                          <td className="py-3 px-3 text-xs whitespace-nowrap">
                            <div className={meta.textClass}>{meta.shortLabel}</div>
                            {cat === 'remedial' && analysisRow && (
                              <div className="text-[11px] font-mono tabular-nums text-red-600">
                                Kurang {analysisRow.gapToKkm} poin
                              </div>
                            )}
                            {cat === 'pengayaan' && liveAvg !== null && (
                              <div className="text-[11px] font-mono tabular-nums text-sky-600">
                                Predikat {getPredikat(liveAvg)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 leading-relaxed">
                            {nRow ? (
                              <>
                                <div>{nRow.deskripsi_tercapai}</div>
                                {nRow.deskripsi_bimbingan && (
                                  <div className="italic text-slate-500 mt-0.5">
                                    {nRow.deskripsi_bimbingan}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">
                                Simpan nilai untuk membuat deskripsi otomatis.
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {santris.length > 0 && (
              <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  Menyimpan seluruh {santris.length} santri (meski filter tampilan aktif) dengan ambang KKM {kkm}.
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Nilai & Generate Deskripsi'}</span>
                </button>
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );
}
