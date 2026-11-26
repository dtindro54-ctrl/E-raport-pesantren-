import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  GraduationCap,
  Printer,
  Save,
  Search,
  SlidersHorizontal,
  Trophy,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  KategoriPrestasi,
  PromotionCriteria,
  RankingResponse,
  SantriRankingItem,
  Sekolah,
  StatusKenaikanKelas,
  User,
} from '../types';

interface RankingSantriModuleProps {
  sekolah: Sekolah;
  user: User;
  onPrintSantri: (santriId: number) => void;
  onNavigate: (page: string) => void;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

type SortMode = 'gabungan' | 'akademik' | 'kepesantrenan';
type PromotionFilter = 'semua' | 'Naik Kelas' | 'Pertimbangan Dewan Guru' | 'Tidak Naik Kelas';

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function getKategoriClass(kat: KategoriPrestasi): string {
  if (kat === 'Santri Teladan') return 'text-emerald-700 font-semibold';
  if (kat === 'Berprestasi') return 'text-teal-700 font-semibold';
  if (kat === 'Baik') return 'text-slate-700 font-medium';
  if (kat === 'Perlu Pembinaan') return 'text-amber-700 font-semibold';
  return 'text-slate-400';
}

function getPromotionClass(status: StatusKenaikanKelas): string {
  if (status === 'Naik Kelas') return 'text-emerald-700 font-semibold';
  if (status === 'Pertimbangan Dewan Guru') return 'text-amber-700 font-semibold';
  if (status === 'Tidak Naik Kelas') return 'text-red-700 font-semibold';
  return 'text-slate-400';
}

function getRankTone(rank: number): string {
  if (rank === 1) return 'text-amber-600';
  if (rank === 2) return 'text-slate-600';
  if (rank === 3) return 'text-orange-700';
  return 'text-slate-500';
}

function evaluateClientPromotion(
  item: SantriRankingItem,
  criteria: PromotionCriteria
): {
  persenKehadiran: number;
  sumberKehadiran: string;
  statusKenaikan: StatusKenaikanKelas;
  memenuhiNilai: boolean;
  memenuhiKehadiran: boolean;
  memenuhiAlpha: boolean;
  alasanKenaikan: string[];
} {
  let persenKehadiran = item.persenKehadiran;
  let sumberKehadiran = item.sumberKehadiran;

  if (item.presensiTotalSesi >= 5) {
    persenKehadiran = round1((item.presensiHadirCount / item.presensiTotalSesi) * 100);
    sumberKehadiran = `Presensi Harian (${item.presensiHadirCount}/${item.presensiTotalSesi} sesi)`;
  } else {
    const hariEfektif = Math.max(20, criteria.hariEfektif || 100);
    const totalAbsen = item.sakit + item.izin + item.alpha;
    const hariHadir = Math.max(0, hariEfektif - totalAbsen);
    persenKehadiran = round1((hariHadir / hariEfektif) * 100);
    sumberKehadiran = `Rekap Rapor (${hariEfektif} hari efektif)`;
  }

  if (item.jumlahMapelDinilai === 0) {
    return {
      persenKehadiran,
      sumberKehadiran,
      statusKenaikan: 'Belum Dinilai',
      memenuhiNilai: false,
      memenuhiKehadiran: persenKehadiran >= criteria.minKehadiranPersen,
      memenuhiAlpha: item.alpha <= criteria.maksAlpha,
      alasanKenaikan: ['Belum ada nilai mata pelajaran tersimpan'],
    };
  }

  const memenuhiNilai = item.skorAkademik >= criteria.minRataRata;
  const memenuhiKehadiran = persenKehadiran >= criteria.minKehadiranPersen;
  const memenuhiAlpha = item.alpha <= criteria.maksAlpha;

  const failedReasons: string[] = [];
  if (!memenuhiNilai) {
    failedReasons.push(
      `Rata-rata akademik ${item.skorAkademik.toFixed(1)} di bawah batas minimal ${criteria.minRataRata}`
    );
  }
  if (!memenuhiKehadiran) {
    failedReasons.push(
      `Kehadiran ${persenKehadiran.toFixed(1)}% di bawah batas minimal ${criteria.minKehadiranPersen}%`
    );
  }
  if (!memenuhiAlpha) {
    failedReasons.push(`Alpha ${item.alpha} hari melebihi batas maksimal ${criteria.maksAlpha} hari`);
  }

  if (failedReasons.length === 0) {
    return {
      persenKehadiran,
      sumberKehadiran,
      statusKenaikan: 'Naik Kelas',
      memenuhiNilai,
      memenuhiKehadiran,
      memenuhiAlpha,
      alasanKenaikan: ['Memenuhi seluruh ambang batas nilai dan kehadiran'],
    };
  }

  const nearThreshold =
    failedReasons.length === 1 &&
    item.skorAkademik >= criteria.minRataRata - 5 &&
    persenKehadiran >= criteria.minKehadiranPersen - 5 &&
    item.alpha <= criteria.maksAlpha + 2;

  return {
    persenKehadiran,
    sumberKehadiran,
    statusKenaikan: nearThreshold ? 'Pertimbangan Dewan Guru' : 'Tidak Naik Kelas',
    memenuhiNilai,
    memenuhiKehadiran,
    memenuhiAlpha,
    alasanKenaikan: failedReasons,
  };
}

export default function RankingSantriModule({
  sekolah,
  user,
  onPrintSantri,
  onNavigate,
  onFlash,
}: RankingSantriModuleProps) {
  const [data, setData] = useState<RankingResponse | null>(null);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [bobotAkademik, setBobotAkademik] = useState<number>(60);
  const [savedBobotAkademik, setSavedBobotAkademik] = useState<number>(60);
  const [criteria, setCriteria] = useState<PromotionCriteria>({
    minRataRata: 75,
    minKehadiranPersen: 85,
    hariEfektif: 100,
    maksAlpha: 5,
  });
  const [savedCriteria, setSavedCriteria] = useState<PromotionCriteria>({
    minRataRata: 75,
    minKehadiranPersen: 85,
    hariEfektif: 100,
    maksAlpha: 5,
  });
  const [sortMode, setSortMode] = useState<SortMode>('gabungan');
  const [promotionFilter, setPromotionFilter] = useState<PromotionFilter>('semua');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showFormula, setShowFormula] = useState(false);
  const [showCriteriaEditor, setShowCriteriaEditor] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingWeights, setSavingWeights] = useState(false);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [error, setError] = useState('');

  const isAdmin = user.role === 'admin';
  const canManageWeights = user.role === 'admin' || user.role === 'wali_kelas';
  const canPrint = user.role === 'admin' || user.role === 'wali_kelas';

  const loadRankings = useCallback(async (kelasId?: number) => {
    setLoading(true);
    setError('');
    try {
      const qs = kelasId && kelasId > 0 ? `?kelas_id=${kelasId}` : '';
      const res = await apiFetch<RankingResponse>(`/api/ranking${qs}`);
      setData(res);
      setSelectedKelasId(res.selectedKelasId);
      setBobotAkademik(res.weights.bobotAkademik);
      setSavedBobotAkademik(res.weights.bobotAkademik);
      if (res.promotionCriteria) {
        setCriteria(res.promotionCriteria);
        setSavedCriteria(res.promotionCriteria);
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat data peringkat santri.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRankings();
  }, [loadRankings]);

  const bobotKepesantrenan = 100 - bobotAkademik;
  const weightsDirty = bobotAkademik !== savedBobotAkademik;
  const criteriaDirty =
    criteria.minRataRata !== savedCriteria.minRataRata ||
    criteria.minKehadiranPersen !== savedCriteria.minKehadiranPersen ||
    criteria.hariEfektif !== savedCriteria.hariEfektif ||
    criteria.maksAlpha !== savedCriteria.maksAlpha;

  // Live recalculated rankings & promotion status when admin/teacher adjusts weights or criteria
  const computedRankings = useMemo<SantriRankingItem[]>(() => {
    if (!data) return [];
    const recalculated = data.rankings.map((item) => {
      const hasAny = item.statusKelengkapan !== 'belum_dinilai';
      const skorGabungan = hasAny
        ? round1(
            (item.skorAkademik * bobotAkademik + item.skorKepesantrenan * bobotKepesantrenan) / 100
          )
        : 0;
      let kategoriPrestasi: KategoriPrestasi = 'Belum Dinilai';
      if (hasAny) {
        if (skorGabungan >= 90 && item.alpha === 0) kategoriPrestasi = 'Santri Teladan';
        else if (skorGabungan >= 85) kategoriPrestasi = 'Berprestasi';
        else if (skorGabungan >= 75) kategoriPrestasi = 'Baik';
        else kategoriPrestasi = 'Perlu Pembinaan';
      }

      const promo = evaluateClientPromotion(item, criteria);

      return {
        ...item,
        skorGabungan,
        kategoriPrestasi,
        persenKehadiran: promo.persenKehadiran,
        sumberKehadiran: promo.sumberKehadiran,
        statusKenaikan: promo.statusKenaikan,
        memenuhiNilai: promo.memenuhiNilai,
        memenuhiKehadiran: promo.memenuhiKehadiran,
        memenuhiAlpha: promo.memenuhiAlpha,
        alasanKenaikan: promo.alasanKenaikan,
      };
    });

    recalculated.sort((a, b) => {
      const aHas = a.statusKelengkapan !== 'belum_dinilai' ? 1 : 0;
      const bHas = b.statusKelengkapan !== 'belum_dinilai' ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;

      if (sortMode === 'akademik') {
        if (b.skorAkademik !== a.skorAkademik) return b.skorAkademik - a.skorAkademik;
        if (b.skorGabungan !== a.skorGabungan) return b.skorGabungan - a.skorGabungan;
      } else if (sortMode === 'kepesantrenan') {
        if (b.skorKepesantrenan !== a.skorKepesantrenan) {
          return b.skorKepesantrenan - a.skorKepesantrenan;
        }
        if (b.skorGabungan !== a.skorGabungan) return b.skorGabungan - a.skorGabungan;
      } else {
        if (b.skorGabungan !== a.skorGabungan) return b.skorGabungan - a.skorGabungan;
        if (b.skorAkademik !== a.skorAkademik) return b.skorAkademik - a.skorAkademik;
        if (b.skorKepesantrenan !== a.skorKepesantrenan) {
          return b.skorKepesantrenan - a.skorKepesantrenan;
        }
      }

      if (a.alpha !== b.alpha) return a.alpha - b.alpha;
      return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
    });

    const classCounters = new Map<number, number>();
    return recalculated.map((item, index) => {
      const nextClassRank = (classCounters.get(item.kelasId) ?? 0) + 1;
      classCounters.set(item.kelasId, nextClassRank);
      return {
        ...item,
        peringkatUmum: index + 1,
        peringkatKelas: nextClassRank,
      };
    });
  }, [data, bobotAkademik, bobotKepesantrenan, criteria, sortMode]);

  const liveSummary = useMemo(() => {
    const rated = computedRankings.filter((r) => r.statusKelengkapan !== 'belum_dinilai');
    const ratedAkademik = computedRankings.filter((r) => r.jumlahMapelDinilai > 0);
    const ratedPonpes = computedRankings.filter((r) => r.skorKepesantrenan > 0);
    return {
      totalSantri: computedRankings.length,
      dinilaiLengkap: computedRankings.filter((r) => r.statusKelengkapan === 'lengkap').length,
      santriTeladan: computedRankings.filter((r) => r.kategoriPrestasi === 'Santri Teladan').length,
      santriBerprestasi: computedRankings.filter(
        (r) => r.kategoriPrestasi === 'Santri Teladan' || r.kategoriPrestasi === 'Berprestasi'
      ).length,
      rataRataGabungan:
        rated.length > 0
          ? round1(rated.reduce((acc, r) => acc + r.skorGabungan, 0) / rated.length)
          : 0,
      rataRataAkademik:
        ratedAkademik.length > 0
          ? round1(ratedAkademik.reduce((acc, r) => acc + r.skorAkademik, 0) / ratedAkademik.length)
          : 0,
      rataRataKepesantrenan:
        ratedPonpes.length > 0
          ? round1(
              ratedPonpes.reduce((acc, r) => acc + r.skorKepesantrenan, 0) / ratedPonpes.length
            )
          : 0,
      naikKelasCount: computedRankings.filter((r) => r.statusKenaikan === 'Naik Kelas').length,
      pertimbanganCount: computedRankings.filter(
        (r) => r.statusKenaikan === 'Pertimbangan Dewan Guru'
      ).length,
      tidakNaikCount: computedRankings.filter((r) => r.statusKenaikan === 'Tidak Naik Kelas')
        .length,
    };
  }, [computedRankings]);

  const topThree = useMemo(
    () => computedRankings.filter((r) => r.statusKelengkapan !== 'belum_dinilai').slice(0, 3),
    [computedRankings]
  );

  const visibleRankings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return computedRankings.filter((r) => {
      if (promotionFilter !== 'semua' && r.statusKenaikan !== promotionFilter) return false;
      if (!q) return true;
      return (
        r.namaLengkap.toLowerCase().includes(q) ||
        r.nis.toLowerCase().includes(q) ||
        r.namaKelas.toLowerCase().includes(q) ||
        r.kamarAsrama.toLowerCase().includes(q) ||
        r.capaianTahfidz.toLowerCase().includes(q) ||
        r.kategoriPrestasi.toLowerCase().includes(q) ||
        r.statusKenaikan.toLowerCase().includes(q)
      );
    });
  }, [computedRankings, promotionFilter, search]);

  const selectedKelasLabel = useMemo(() => {
    if (!data || selectedKelasId === 0) return 'Semua Kelas';
    const found = data.kelasList.find((k) => k.id === selectedKelasId);
    return found ? `Kelas ${found.nama_kelas} (Fase ${found.fase})` : 'Semua Kelas';
  }, [data, selectedKelasId]);

  const handleSaveWeights = async () => {
    setSavingWeights(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        weights: { bobotAkademik: number; bobotKepesantrenan: number };
        message: string;
      }>('/api/ranking/weights', {
        method: 'PUT',
        body: JSON.stringify({ bobot_akademik: bobotAkademik }),
      });
      setSavedBobotAkademik(res.weights.bobotAkademik);
      setBobotAkademik(res.weights.bobotAkademik);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan bobot peringkat.', 'error');
    } finally {
      setSavingWeights(false);
    }
  };

  const handleSaveCriteria = async () => {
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
      setSavedCriteria(res.criteria);
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan syarat kenaikan kelas.', 'error');
    } finally {
      setSavingCriteria(false);
    }
  };

  const handleExportExcel = () => {
    if (computedRankings.length === 0) {
      onFlash('Belum ada data santri untuk diekspor.', 'error');
      return;
    }

    const headerMeta = [
      ['LEGER PERINGKAT & STATUS KENAIKAN KELAS SANTRI TERPADU'],
      ['Madrasah / Pesantren', sekolah.nama_madrasah],
      ['Tahun Ajaran / Semester', `${sekolah.tahun_ajaran} · ${sekolah.semester}`],
      ['Cakupan Kelas', selectedKelasLabel],
      ['Komposisi Bobot', `Akademik ${bobotAkademik}% · Kepesantrenan ${bobotKepesantrenan}%`],
      [
        'Syarat Kenaikan Kelas',
        `Rata-rata >= ${criteria.minRataRata} · Kehadiran >= ${criteria.minKehadiranPersen}% · Maks Alpha ${criteria.maksAlpha} hari`,
      ],
      [],
      [
        'Peringkat',
        'Peringkat Kelas',
        'NIS',
        'Nama Santri',
        'Kelas',
        'Kamar Asrama',
        'Rata-rata Akademik',
        'Jumlah Mapel',
        'Skor Kepesantrenan',
        'Capaian Tahfidz',
        'Predikat Tahfidz',
        'Akhlak Asrama',
        'Ibadah / Ubudiyah',
        'Predikat P5RA',
        'Sakit',
        'Izin',
        'Alpha',
        'Kehadiran (%)',
        'Skor Gabungan',
        'Kategori Prestasi',
        'Status Kenaikan Kelas',
        'Catatan Evaluasi Kenaikan',
      ],
    ];

    const bodyRows = computedRankings.map((r) => [
      r.statusKelengkapan === 'belum_dinilai' ? '—' : r.peringkatUmum,
      r.statusKelengkapan === 'belum_dinilai' ? '—' : r.peringkatKelas,
      r.nis || '—',
      r.namaLengkap,
      r.namaKelas,
      r.kamarAsrama || '—',
      r.jumlahMapelDinilai > 0 ? r.skorAkademik : '',
      r.jumlahMapelDinilai,
      r.skorKepesantrenan > 0 ? r.skorKepesantrenan : '',
      r.capaianTahfidz || '—',
      r.predikatTahfidz || '—',
      r.akhlakAsrama || '—',
      r.ibadahUbudiyah || '—',
      r.p5raPredikat || '—',
      r.sakit,
      r.izin,
      r.alpha,
      `${r.persenKehadiran.toFixed(1)}%`,
      r.statusKelengkapan !== 'belum_dinilai' ? r.skorGabungan : '',
      r.kategoriPrestasi,
      r.statusKenaikan,
      r.alasanKenaikan.join('; '),
    ]);

    const wb = XLSX.utils.book_new();
    const wsRanking = XLSX.utils.aoa_to_sheet([...headerMeta, ...bodyRows]);
    wsRanking['!cols'] = [
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
      { wch: 28 },
      { wch: 12 },
      { wch: 18 },
      { wch: 16 },
      { wch: 12 },
      { wch: 18 },
      { wch: 18 },
      { wch: 15 },
      { wch: 14 },
      { wch: 16 },
      { wch: 13 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 14 },
      { wch: 14 },
      { wch: 18 },
      { wch: 24 },
      { wch: 46 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRanking, 'Peringkat & Kenaikan');

    const wsRingkasan = XLSX.utils.aoa_to_sheet([
      ['RINGKASAN METODOLOGI, BOBOT & SYARAT KENAIKAN KELAS'],
      [],
      ['Komponen', 'Keterangan / Nilai'],
      ['Total Santri', liveSummary.totalSantri],
      ['Dinilai Lengkap (Akademik + Kepesantrenan)', liveSummary.dinilaiLengkap],
      ['Naik Kelas (Otomatis)', liveSummary.naikKelasCount],
      ['Pertimbangan Dewan Guru', liveSummary.pertimbanganCount],
      ['Tidak Naik Kelas', liveSummary.tidakNaikCount],
      ['Santri Teladan (Skor >= 90, Alpha = 0)', liveSummary.santriTeladan],
      ['Santri Berprestasi (Skor >= 85)', liveSummary.santriBerprestasi],
      ['Rata-rata Skor Gabungan', liveSummary.rataRataGabungan],
      ['Rata-rata Akademik', liveSummary.rataRataAkademik],
      ['Rata-rata Kepesantrenan', liveSummary.rataRataKepesantrenan],
      [],
      ['Syarat Nilai Rata-rata Minimal', criteria.minRataRata],
      ['Syarat Kehadiran Minimal (%)', `${criteria.minKehadiranPersen}%`],
      ['Hari Efektif Semester', `${criteria.hariEfektif} hari`],
      ['Batas Maksimal Alpha', `${criteria.maksAlpha} hari`],
      [
        'Formula Skor Gabungan',
        `(Rata-rata Akademik × ${bobotAkademik}%) + (Skor Kepesantrenan × ${bobotKepesantrenan}%)`,
      ],
    ]);
    wsRingkasan['!cols'] = [{ wch: 40 }, { wch: 68 }];
    XLSX.utils.book_append_sheet(wb, wsRingkasan, 'Ringkasan & Syarat');

    const safeScope = selectedKelasLabel.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    const fileName = `Ranking_Kenaikan_${safeScope}_${sekolah.tahun_ajaran.replace('/', '-')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    onFlash(`File Excel peringkat & kenaikan kelas (${fileName}) berhasil diunduh.`, 'success');
  };

  const leader = topThree[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ranking Santri &amp; Status Kenaikan Kelas
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pemeringkatan terpadu berbasis nilai akademik dan kepesantrenan, lengkap dengan
            otomatisasi status kenaikan kelas berdasarkan ambang batas nilai dan kehadiran.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCriteriaEditor((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>
              {showCriteriaEditor
                ? 'Tutup Syarat Kenaikan'
                : isAdmin
                ? 'Atur Syarat Kenaikan'
                : 'Lihat Syarat Kenaikan'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowFormula((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{showFormula ? 'Tutup Formula' : 'Formula Ranking'}</span>
          </button>

          <button
            type="button"
            disabled={loading || computedRankings.length === 0}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Syarat Kenaikan Kelas Panel (Collapsible, Live Recalculation) */}
      {showCriteriaEditor && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Pengaturan Syarat Kenaikan Kelas Otomatis
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAdmin
                  ? 'Sesuaikan ambang batas nilai rata-rata dan kehadiran minimal. Status kenaikan kelas pada tabel langsung diperbarui otomatis.'
                  : 'Kebijakan ambang batas kenaikan kelas aktif yang ditetapkan Admin sekolah.'}
                {criteriaDirty && (
                  <span className="text-amber-700 font-semibold">
                    {' '}
                    · Pratinjau simulasi belum disimpan
                  </span>
                )}
              </p>
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={!criteriaDirty || savingCriteria}
                onClick={handleSaveCriteria}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCriteria ? 'Menyimpan...' : 'Simpan Syarat Kenaikan'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Rata-rata Nilai Minimal (40–95)
              </label>
              <input
                type="number"
                min={40}
                max={95}
                step={0.5}
                disabled={!isAdmin}
                value={criteria.minRataRata}
                onChange={(e) =>
                  setCriteria((p) => ({
                    ...p,
                    minRataRata: Math.min(95, Math.max(40, Number(e.target.value) || 40)),
                  }))
                }
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Kehadiran Minimal (%)
              </label>
              <input
                type="number"
                min={50}
                max={100}
                step={1}
                disabled={!isAdmin}
                value={criteria.minKehadiranPersen}
                onChange={(e) =>
                  setCriteria((p) => ({
                    ...p,
                    minKehadiranPersen: Math.min(100, Math.max(50, Number(e.target.value) || 50)),
                  }))
                }
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Hari Efektif Semester
              </label>
              <input
                type="number"
                min={20}
                max={240}
                step={1}
                disabled={!isAdmin}
                value={criteria.hariEfektif}
                onChange={(e) =>
                  setCriteria((p) => ({
                    ...p,
                    hariEfektif: Math.min(240, Math.max(20, Number(e.target.value) || 20)),
                  }))
                }
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Maksimal Alpha (Tanpa Keterangan)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                step={1}
                disabled={!isAdmin}
                value={criteria.maksAlpha}
                onChange={(e) =>
                  setCriteria((p) => ({
                    ...p,
                    maksAlpha: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white disabled:bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-emerald-700">Naik Kelas</strong>: Memenuhi seluruh 3 ambang
              batas
            </span>
            <span>
              <strong className="text-amber-700">Pertimbangan Dewan Guru</strong>: Hanya 1 kriteria
              mendekati batas (selisih ≤ 5 poin / ≤ 2 alpha)
            </span>
            <span>
              <strong className="text-red-700">Tidak Naik Kelas</strong>: Tidak memenuhi 2+
              kriteria atau jauh di bawah batas
            </span>
          </div>
        </section>
      )}

      {/* Collapsible Formula Reference */}
      {showFormula && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-3">
          <div className="font-semibold text-slate-900 text-sm">
            Transparansi Perhitungan Peringkat Santri Terpadu
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            <div>
              <div className="font-semibold text-slate-800">
                1. Skor Akademik ({bobotAkademik}%)
              </div>
              <p className="mt-1 leading-relaxed">
                Rata-rata nilai akhir seluruh mata pelajaran yang telah tersimpan (PAI &amp; Bahasa
                Arab, Mapel Umum, serta Diniyah/Kitab Kuning) pada skala 0–100.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-800">
                2. Skor Kepesantrenan ({bobotKepesantrenan}%)
              </div>
              <p className="mt-1 leading-relaxed">
                Komposit Tahfidz (30%: Mumtaz 96, Jayyid Jiddan 88, Jayyid 80, Maqbul 70), Akhlak
                Asrama (25%), Ibadah Ubudiyah (25%), dan P5RA (20%: SAB 96, BSH 86, SB 76, MB 66),
                dikurangi penalti absensi (Alpha −3, Izin −0,5; maks −15).
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-800">3. Kategori Prestasi</div>
              <p className="mt-1 leading-relaxed">
                <span className="text-emerald-700 font-semibold">Santri Teladan</span>: skor ≥ 90
                &amp; Alpha = 0 ·{' '}
                <span className="text-teal-700 font-semibold">Berprestasi</span>: skor ≥ 85 ·{' '}
                <span className="text-slate-800 font-semibold">Baik</span>: 75–84,9 ·{' '}
                <span className="text-amber-700 font-semibold">Perlu Pembinaan</span>: &lt; 75.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4-Column Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Peringkat 1 ({selectedKelasLabel})
          </div>
          <div className="mt-2 text-base font-bold text-slate-900 truncate">
            {loading ? '—' : leader ? leader.namaLengkap : 'Belum ada nilai'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-emerald-700 font-semibold">
            {loading
              ? '—'
              : leader
              ? `Skor ${leader.skorGabungan.toFixed(1)} · Kelas ${leader.namaKelas}`
              : 'Menunggu input nilai'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Rata-rata Skor Gabungan</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading
              ? '—'
              : liveSummary.rataRataGabungan > 0
              ? liveSummary.rataRataGabungan.toFixed(1)
              : '—'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
            Akademik {liveSummary.rataRataAkademik.toFixed(1)} · Ponpes{' '}
            {liveSummary.rataRataKepesantrenan.toFixed(1)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Naik Kelas (Otomatis)</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {loading ? '—' : `${liveSummary.naikKelasCount} / ${liveSummary.totalSantri}`}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
            Syarat ≥ {criteria.minRataRata} · Hadir ≥ {criteria.minKehadiranPersen}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pertimbangan / Tidak Naik</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {loading
              ? '—'
              : `${liveSummary.pertimbanganCount} / ${liveSummary.tidakNaikCount}`}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
            Santri berprestasi (≥ 85): {liveSummary.santriBerprestasi}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Weight Configuration & Filter Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">
              Komposisi Bobot Akumulasi Nilai
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Akademik {bobotAkademik}% · Kepesantrenan {bobotKepesantrenan}% · Syarat Kenaikan:
              Rata ≥ {criteria.minRataRata}, Hadir ≥ {criteria.minKehadiranPersen}%, Alpha ≤{' '}
              {criteria.maksAlpha}
              {weightsDirty && (
                <span className="text-amber-700 font-sans font-semibold">
                  {' '}
                  · Bobot belum disimpan
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 min-w-[200px]">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Akademik</span>
              <input
                type="range"
                min={20}
                max={85}
                step={5}
                value={bobotAkademik}
                onChange={(e) => setBobotAkademik(Number(e.target.value))}
                aria-label="Bobot nilai akademik"
                className="w-32 accent-emerald-700 cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 w-10 text-right">
                {bobotAkademik}%
              </span>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { label: '50 / 50', val: 50 },
                { label: '60 / 40', val: 60 },
                { label: '70 / 30', val: 70 },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => setBobotAkademik(preset.val)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    bobotAkademik === preset.val
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {canManageWeights && (
              <button
                type="button"
                disabled={!weightsDirty || savingWeights}
                onClick={handleSaveWeights}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingWeights ? 'Menyimpan...' : 'Simpan Bobot'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {data && data.kelasList.length > 0 && (
              <select
                value={selectedKelasId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setSelectedKelasId(nextId);
                  setExpandedId(null);
                  loadRankings(nextId);
                }}
                aria-label="Filter kelas"
                className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {user.role !== 'wali_kelas' && (
                  <option value={0}>Semua Kelas (Lintas Rombel)</option>
                )}
                {data.kelasList.map((k) => (
                  <option key={k.id} value={k.id}>
                    Kelas {k.nama_kelas} (Fase {k.fase})
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { key: 'gabungan' as const, label: 'Skor Gabungan' },
                { key: 'akademik' as const, label: 'Unggul Akademik' },
                { key: 'kepesantrenan' as const, label: 'Unggul Kepesantrenan' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSortMode(tab.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    sortMode === tab.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { key: 'semua', label: 'Semua Status' },
                  { key: 'Naik Kelas', label: `Naik (${liveSummary.naikKelasCount})` },
                  {
                    key: 'Pertimbangan Dewan Guru',
                    label: `Pertimbangan (${liveSummary.pertimbanganCount})`,
                  },
                  { key: 'Tidak Naik Kelas', label: `Tidak Naik (${liveSummary.tidakNaikCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPromotionFilter(tab.key)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    promotionFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full xl:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cari santri, NIS, status..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>
      </section>

      {/* Top 3 Achievers Showcase */}
      {!loading && topThree.length > 0 && promotionFilter === 'semua' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Tiga Besar Santri Berprestasi — {selectedKelasLabel}
            </h2>
            <span className="text-xs text-slate-500">
              Urutan berdasarkan{' '}
              {sortMode === 'gabungan'
                ? `Skor Gabungan (${bobotAkademik}/${bobotKepesantrenan})`
                : sortMode === 'akademik'
                ? 'Rata-rata Akademik'
                : 'Skor Kepesantrenan'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {topThree.map((item, idx) => {
              const displayRank = idx + 1;
              return (
                <div
                  key={item.santriId}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-mono font-bold tabular-nums ${getRankTone(
                            displayRank
                          )}`}
                        >
                          Peringkat #{displayRank}
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                          {item.namaLengkap}
                        </h3>
                        <div className="text-xs text-slate-500 truncate">
                          Kelas {item.namaKelas}
                          {item.kamarAsrama ? ` · ${item.kamarAsrama}` : ''}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                          {item.skorGabungan.toFixed(1)}
                        </div>
                        <div className={`text-[11px] ${getPromotionClass(item.statusKenaikan)}`}>
                          {item.statusKenaikan}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600">
                            Akademik ({item.jumlahMapelDinilai} mapel)
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {item.jumlahMapelDinilai > 0 ? item.skorAkademik.toFixed(1) : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-700 rounded-full"
                            style={{ width: `${Math.min(100, item.skorAkademik)}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600">
                            Kepesantrenan · Hadir {item.persenKehadiran.toFixed(0)}%
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {item.skorKepesantrenan > 0 ? item.skorKepesantrenan.toFixed(1) : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-600 rounded-full"
                            style={{ width: `${Math.min(100, item.skorKepesantrenan)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
                    <span className="text-slate-500 truncate">
                      {item.capaianTahfidz
                        ? `Tahfidz: ${item.capaianTahfidz} (${item.predikatTahfidz || '—'})`
                        : item.nilaiTertinggiMapel
                        ? `Terkuat: ${item.nilaiTertinggiMapel}`
                        : 'Data kepesantrenan belum diisi'}
                    </span>

                    {canPrint && (
                      <button
                        type="button"
                        onClick={() => onPrintSantri(item.santriId)}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Rapor</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Ranking & Promotion Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Leger Peringkat &amp; Evaluasi Kenaikan Kelas Santri
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik baris santri untuk melihat rincian nilai per kelompok mapel, komponen
              kepesantrenan, dan cek syarat kenaikan kelas.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            Menampilkan {visibleRankings.length} dari {computedRankings.length} santri
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-24">Peringkat</th>
                <th className="py-3 px-4">Santri &amp; Asrama</th>
                <th className="py-3 px-4 text-right">Akademik</th>
                <th className="py-3 px-4 text-right">Kepesantrenan</th>
                <th className="py-3 px-4 text-right">Kehadiran</th>
                <th className="py-3 px-4 text-right">Skor Gabungan</th>
                <th className="py-3 px-4">Status Kenaikan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-sm text-slate-500">
                    Menghitung akumulasi peringkat dan evaluasi kenaikan kelas...
                  </td>
                </tr>
              )}

              {!loading && visibleRankings.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center space-y-3">
                    <Trophy className="w-7 h-7 text-slate-300 mx-auto" />
                    <div className="text-sm font-medium text-slate-700">
                      {search || promotionFilter !== 'semua'
                        ? 'Tidak ada santri yang sesuai dengan filter atau pencarian.'
                        : 'Belum ada data santri untuk diperingkatkan.'}
                    </div>
                    {!search && promotionFilter === 'semua' && (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {(user.role === 'admin' || user.role === 'guru_mapel') && (
                          <button
                            type="button"
                            onClick={() => onNavigate('input_nilai')}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                          >
                            Input Nilai Akademik
                          </button>
                        )}
                        {(user.role === 'admin' || user.role === 'wali_kelas') && (
                          <button
                            type="button"
                            onClick={() => onNavigate('ponpes_wali')}
                            className="px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                          >
                            Input Kepesantrenan &amp; P5RA
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )}

              {!loading &&
                visibleRankings.map((item) => {
                  const isExpanded = expandedId === item.santriId;
                  const rankNumber =
                    selectedKelasId > 0 ? item.peringkatKelas : item.peringkatUmum;
                  const isUnrated = item.statusKelengkapan === 'belum_dinilai';

                  return (
                    <React.Fragment key={item.santriId}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : item.santriId)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          {isUnrated ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="flex items-baseline gap-1.5">
                              <span className={`text-sm font-bold ${getRankTone(rankNumber)}`}>
                                #{rankNumber}
                              </span>
                              {selectedKelasId === 0 && (
                                <span className="text-[11px] text-slate-400">
                                  Kls #{item.peringkatKelas}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.namaLengkap}</div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono tabular-nums">{item.nis || '—'}</span>
                            {' · '}Kelas {item.namaKelas}
                            {item.kamarAsrama ? ` · ${item.kamarAsrama}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums font-semibold ${
                              item.jumlahMapelDinilai > 0 && !item.memenuhiNilai
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {item.jumlahMapelDinilai > 0 ? item.skorAkademik.toFixed(1) : '—'}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            {item.jumlahMapelDinilai} mapel
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-slate-900">
                            {item.skorKepesantrenan > 0 ? item.skorKepesantrenan.toFixed(1) : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px] ml-auto">
                            {item.predikatTahfidz
                              ? `${item.predikatTahfidz} · ${item.p5raPredikat || 'P5RA'}`
                              : 'Belum diisi'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums font-semibold ${
                              !item.memenuhiKehadiran || !item.memenuhiAlpha
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {item.persenKehadiran.toFixed(1)}%
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            A: {item.alpha} · I: {item.izin}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div
                            className={`text-base font-bold font-mono tabular-nums ${
                              isUnrated
                                ? 'text-slate-400'
                                : item.skorGabungan >= 85
                                ? 'text-emerald-700'
                                : item.skorGabungan >= 75
                                ? 'text-slate-900'
                                : 'text-amber-700'
                            }`}
                          >
                            {isUnrated ? '—' : item.skorGabungan.toFixed(1)}
                          </div>
                          <div className={`text-[11px] ${getKategoriClass(item.kategoriPrestasi)}`}>
                            {item.kategoriPrestasi}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-xs">
                          <div className={getPromotionClass(item.statusKenaikan)}>
                            {item.statusKenaikan}
                          </div>
                          {item.statusKenaikan !== 'Naik Kelas' &&
                            item.statusKenaikan !== 'Belum Dinilai' && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {item.alasanKenaikan[0]}
                              </div>
                            )}
                        </td>

                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            {canPrint && (
                              <button
                                type="button"
                                onClick={() => onPrintSantri(item.santriId)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Rapor</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : item.santriId)}
                              aria-label="Lihat rincian skor santri"
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="px-5 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
                              <div className="space-y-1.5">
                                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                  <Award className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Rincian Akademik ({item.jumlahMapelDinilai} Mapel)</span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Total Akumulasi Nilai</span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                                    {item.totalNilaiAkademik.toFixed(1)}
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>PAI &amp; Bahasa Arab</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.rataPaiArab !== null ? item.rataPaiArab.toFixed(1) : '—'}
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Mata Pelajaran Umum</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.rataUmum !== null ? item.rataUmum.toFixed(1) : '—'}
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Diniyah / Kitab Kuning</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.rataDiniyah !== null ? item.rataDiniyah.toFixed(1) : '—'}
                                  </span>
                                </div>
                                {item.nilaiTertinggiMapel && (
                                  <div className="flex justify-between text-slate-600 pt-1 border-t border-slate-200/70">
                                    <span>Mapel Tertinggi</span>
                                    <span className="font-semibold text-emerald-700 font-mono tabular-nums">
                                      {item.nilaiTertinggiMapel} ({item.nilaiTertinggiSkor})
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <div className="font-semibold text-slate-900">
                                  Rincian Kepesantrenan &amp; Karakter
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Tahfidz ({item.capaianTahfidz || '—'})</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.predikatTahfidz || '—'} ({item.skorTahfidz})
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Akhlak Asrama</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.akhlakAsrama || '—'} ({item.skorAkhlak})
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>Ibadah / Ubudiyah</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.ibadahUbudiyah || '—'} ({item.skorUbudiyah})
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600">
                                  <span>
                                    P5RA{' '}
                                    {item.jumlahDimensiP5ra > 0
                                      ? `(${item.jumlahDimensiP5ra} dimensi)`
                                      : ''}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.p5raPredikat || '—'} ({item.skorP5ra})
                                  </span>
                                </div>
                                <div className="flex justify-between text-slate-600 pt-1 border-t border-slate-200/70">
                                  <span>Presensi (S / I / A)</span>
                                  <span className="font-mono tabular-nums text-slate-900">
                                    {item.sakit} / {item.izin} / {item.alpha}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                  <GraduationCap className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Evaluasi Syarat Kenaikan Kelas</span>
                                </div>
                                <div className="flex items-center justify-between text-slate-600">
                                  <span className="inline-flex items-center gap-1.5">
                                    {item.memenuhiNilai ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                                    )}
                                    <span>Rata-rata ≥ {criteria.minRataRata}</span>
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                                    {item.jumlahMapelDinilai > 0
                                      ? item.skorAkademik.toFixed(1)
                                      : '—'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-slate-600">
                                  <span className="inline-flex items-center gap-1.5">
                                    {item.memenuhiKehadiran ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                                    )}
                                    <span>Kehadiran ≥ {criteria.minKehadiranPersen}%</span>
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                                    {item.persenKehadiran.toFixed(1)}%
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-slate-600">
                                  <span className="inline-flex items-center gap-1.5">
                                    {item.memenuhiAlpha ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                                    )}
                                    <span>Alpha ≤ {criteria.maksAlpha} hari</span>
                                  </span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                                    {item.alpha} hari
                                  </span>
                                </div>
                                <div className="flex justify-between pt-1 border-t border-slate-200/70">
                                  <span className="font-semibold text-slate-700">Keputusan</span>
                                  <span className={getPromotionClass(item.statusKenaikan)}>
                                    {item.statusKenaikan}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Sumber kehadiran: {item.sumberKehadiran}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
