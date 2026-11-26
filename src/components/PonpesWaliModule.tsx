import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  FileEdit,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  Wand2,
} from 'lucide-react';
import WaliPresensiBulananPanel from './WaliPresensiBulananPanel';
import type {
  EkskulItem,
  Kelas,
  KelasRekapAlurItem,
  KokurikulerJenis,
  KokurikulerKegiatanRow,
  NilaiPonpes,
  P5raDimensiRow,
  P5raPredikat,
  Santri,
  SantriRekapAlurItem,
} from '../types';

type PresensiAutoSummary = {
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  total: number;
  persen: number;
};

interface PonpesWaliModuleProps {
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

type EditablePonpesRow = {
  capaian_tahfidz: string;
  predikat_tahfidz: string;
  akhlak_asrama: string;
  ibadah_ubudiyah: string;
  sakit: number;
  izin: number;
  alpha: number;
  pramuka_predikat: string;
  pramuka_deskripsi: string;
  ekskul_lainnya: EkskulItem[];
  p5ra_predikat: string;
  p5ra_catatan: string;
  catatan: string;
};

const PRAMUKA_DEFAULT_DESC: Record<string, string> = {
  'Sangat Baik':
    'Sangat aktif, disiplin, dan menunjukkan jiwa kepemimpinan serta kemandirian dalam seluruh kegiatan kepramukaan.',
  Baik:
    'Aktif mengikuti latihan rutin Pramuka, mampu bekerja sama dalam regu, serta memahami materi kepramukaan dengan baik.',
  Cukup:
    'Cukup aktif mengikuti kegiatan Pramuka dan perlu meningkatkan kedisiplinan serta partisipasi dalam latihan regu.',
  'Perlu Bimbingan':
    'Perlu bimbingan dan motivasi lebih lanjut agar lebih aktif mengikuti latihan serta kegiatan kepramukaan.',
};

const STANDARD_P5RA_TEMPLATES: Omit<P5raDimensiRow, 'id' | 'santri_id'>[] = [
  {
    dimensi: 'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia',
    elemen: 'Akhlak kepada Alam',
    sub_elemen: 'Menjaga Lingkungan Alam Sekitar dan Kebersihan Asrama',
    nilai_rahmatan: "Ta'addub (Berkeadaban)",
    capaian: 'BSH',
    deskripsi_progres: '',
    urutan: 1,
  },
  {
    dimensi: 'Bergotong Royong',
    elemen: 'Kolaborasi',
    sub_elemen: 'Kerja Sama dan Kepedulian Sosial dalam Kelompok Projek',
    nilai_rahmatan: 'Tasamuh & Syura',
    capaian: 'BSH',
    deskripsi_progres: '',
    urutan: 2,
  },
  {
    dimensi: 'Mandiri',
    elemen: 'Regulasi Diri',
    sub_elemen: 'Menunjukkan Inisiatif dan Tanggung Jawab Penyelesaian Tugas',
    nilai_rahmatan: 'Qudwah (Keteladanan)',
    capaian: 'BSH',
    deskripsi_progres: '',
    urutan: 3,
  },
  {
    dimensi: 'Bernalar Kritis',
    elemen: 'Memperoleh dan Memproses Informasi',
    sub_elemen: 'Mengidentifikasi Masalah dan Mengusulkan Solusi Ekoteologi',
    nilai_rahmatan: 'Tathawwur wa Ibtikar',
    capaian: 'BSH',
    deskripsi_progres: '',
    urutan: 4,
  },
];

const EKSKUL_PRESETS = [
  'Hadroh / Rebana',
  'Pencak Silat',
  'PMR',
  "Qira'ah / Tilawah",
  'Kaligrafi',
  'Futsal',
  'Drumband',
  'Karya Ilmiah Remaja',
  'English / Arabic Club',
  'Muhadharah / Khitobah',
];

const KOKURIKULER_JENIS_OPTIONS: KokurikulerJenis[] = [
  'Projek Lintas Disiplin / P5RA',
  'Pembiasaan (7 Kebiasaan)',
  'Kokurikuler Kepesantrenan',
];

const DELAPAN_DIMENSI_PROFIL = [
  'Keimanan & Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
];

const STANDARD_KOKURIKULER_TEMPLATES: Omit<KokurikulerKegiatanRow, 'id' | 'santri_id'>[] = [
  {
    jenis: 'Projek Lintas Disiplin / P5RA',
    judul: 'Pesantren Hijau Berbasis Ekoteologi & Pengelolaan Sampah',
    dimensi_profil: 'Kolaborasi',
    capaian: 'BSH',
    deskripsi: '',
    urutan: 1,
  },
  {
    jenis: 'Pembiasaan (7 Kebiasaan)',
    judul: '7 Kebiasaan Anak Indonesia Hebat (Bangun Pagi, Beribadah & Gemar Belajar)',
    dimensi_profil: 'Kemandirian',
    capaian: 'BSH',
    deskripsi: '',
    urutan: 2,
  },
  {
    jenis: 'Kokurikuler Kepesantrenan',
    judul: 'Bahtsul Masail, Muhadharah & Literasi Kitab Kuning',
    dimensi_profil: 'Komunikasi',
    capaian: 'BSH',
    deskripsi: '',
    urutan: 3,
  },
];

const DIMENSI_OPTIONS = [
  'Keimanan & Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
  'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia',
  'Berkebinekaan Global',
  'Bergotong Royong',
  'Mandiri',
  'Bernalar Kritis',
  'Kreatif',
];

const NILAI_RAHMATAN_OPTIONS = [
  "Ta'addub (Berkeadaban)",
  'Qudwah (Keteladanan)',
  'Muwathanah (Kewarganegaraan)',
  'Tawassuth (Mengambil Jalan Tengah)',
  'Tawazun (Berimbang)',
  "I'tidal (Lurus & Tegas)",
  'Musawah (Kesetaraan)',
  'Syura (Musyawarah)',
  'Tasamuh (Toleransi)',
  'Tathawwur wa Ibtikar',
  'Tasamuh & Syura',
];

const CAPAIAN_META: Record<
  P5raPredikat,
  { label: string; score: number; percent: number; barClass: string }
> = {
  MB: { label: 'Mulai Berkembang', score: 1, percent: 25, barClass: 'bg-red-500' },
  SB: { label: 'Sedang Berkembang', score: 2, percent: 50, barClass: 'bg-amber-500' },
  BSH: { label: 'Berkembang Sesuai Harapan', score: 3, percent: 75, barClass: 'bg-teal-600' },
  SAB: { label: 'Sangat Berkembang', score: 4, percent: 100, barClass: 'bg-emerald-700' },
};

function draftDimensiNarasi(
  namaSantri: string,
  subElemen: string,
  nilaiRahmatan: string,
  capaian: P5raPredikat
): string {
  const sub = subElemen.trim() ? subElemen.trim().toLowerCase() : 'kegiatan projek P5RA';
  const nilai = nilaiRahmatan.trim() || "Ta'addub";
  if (capaian === 'SAB') {
    return `Ananda ${namaSantri} sangat berkembang dan menjadi teladan dalam ${sub}, serta secara konsisten mengamalkan nilai ${nilai} sepanjang pelaksanaan projek.`;
  }
  if (capaian === 'BSH') {
    return `Ananda ${namaSantri} berkembang sesuai harapan dalam ${sub} dengan menerapkan nilai ${nilai} secara baik dan teratur selama projek berlangsung.`;
  }
  if (capaian === 'SB') {
    return `Ananda ${namaSantri} sedang berkembang dalam ${sub} serta mulai membiasakan penerapan nilai ${nilai} dengan arahan dari wali kelas dan kelompok.`;
  }
  return `Ananda ${namaSantri} mulai berkembang dalam ${sub} dan memerlukan pendampingan lebih lanjut untuk menumbuhkan pembiasaan nilai ${nilai}.`;
}

function draftKokurikulerNarasi(
  namaSantri: string,
  jenis: string,
  judul: string,
  dimensiProfil: string,
  capaian: P5raPredikat
): string {
  const act = judul.trim() || jenis || 'kegiatan kokurikuler';
  const dim = dimensiProfil.trim() || 'Kolaborasi';
  if (capaian === 'SAB') {
    return `Ananda ${namaSantri} sangat berkembang dan menjadi teladan pada kegiatan ${act}, khususnya dalam menguatkan dimensi ${dim} secara konsisten.`;
  }
  if (capaian === 'BSH') {
    return `Ananda ${namaSantri} berkembang sesuai harapan dalam kegiatan ${act} serta menunjukkan penguatan dimensi ${dim} dengan baik sepanjang semester.`;
  }
  if (capaian === 'SB') {
    return `Ananda ${namaSantri} sedang berkembang dalam mengikuti kegiatan ${act} dan mulai menunjukkan kebiasaan positif pada dimensi ${dim} dengan bimbingan guru.`;
  }
  return `Ananda ${namaSantri} mulai berkembang pada kegiatan ${act} serta memerlukan pendampingan lebih lanjut untuk menguatkan dimensi ${dim}.`;
}

function computeRecommendedPredikat(items: P5raDimensiRow[]): P5raPredikat {
  if (items.length === 0) return 'BSH';
  const total = items.reduce((sum, it) => sum + (CAPAIAN_META[it.capaian]?.score ?? 3), 0);
  const avg = total / items.length;
  if (avg >= 3.5) return 'SAB';
  if (avg >= 2.5) return 'BSH';
  if (avg >= 1.5) return 'SB';
  return 'MB';
}

export default function PonpesWaliModule({ onFlash }: PonpesWaliModuleProps) {
  const [activeTab, setActiveTab] = useState<
    'verifikasi_nilai' | 'presensi_bulanan' | 'ringkasan' | 'p5ra_detail'
  >('verifikasi_nilai');
  const [kelasList, setKelasList] = useState<Kelas[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [santris, setSantris] = useState<Santri[]>([]);
  const [rekapAlurNilai, setRekapAlurNilai] = useState<SantriRekapAlurItem[]>([]);
  const [rekapKelas, setRekapKelas] = useState<KelasRekapAlurItem | null>(null);
  const [presensiAutoMap, setPresensiAutoMap] = useState<Record<number, PresensiAutoSummary>>({});
  const [expandedSantriId, setExpandedSantriId] = useState<number | null>(null);
  const [workflowBusyKey, setWorkflowBusyKey] = useState<string | null>(null);
  const [p5raHeader, setP5raHeader] = useState({
    p5ra_tema: 'Kearifan Lokal & Hidup Berkelanjutan',
    p5ra_judul: 'Pesantren Hijau Berbasis Ekoteologi',
    p5ra_nilai_rahmatan: "Ta'addub & Qudwah",
  });
  const [rows, setRows] = useState<Record<number, EditablePonpesRow>>({});
  const [dimensiMap, setDimensiMap] = useState<Record<number, P5raDimensiRow[]>>({});
  const [kokurikulerMap, setKokurikulerMap] = useState<Record<number, KokurikulerKegiatanRow[]>>({});
  const [selectedSantriId, setSelectedSantriId] = useState<number>(0);
  const [editingDimensi, setEditingDimensi] = useState<P5raDimensiRow[]>([]);
  const [editingKokurikuler, setEditingKokurikuler] = useState<KokurikulerKegiatanRow[]>([]);
  const [kokurikulerSubTab, setKokurikulerSubTab] = useState<'kegiatan' | 'p5ra_dimensi'>('kegiatan');
  const [syncOverallOnSave, setSyncOverallOnSave] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingDimensi, setSavingDimensi] = useState(false);
  const [savingKokurikuler, setSavingKokurikuler] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  const loadData = async (kId?: number, keepSantriId?: number) => {
    setLoading(true);
    try {
      const qs = kId ? `?kelas_id=${kId}` : '';
      const res = await apiFetch<{
        kelasList: Kelas[];
        selectedKelasId: number;
        santris: Santri[];
        ponpesMap: Record<number, NilaiPonpes>;
        presensiAutoMap?: Record<number, PresensiAutoSummary>;
        p5raDimensiMap: Record<number, P5raDimensiRow[]>;
        kokurikulerMap?: Record<number, KokurikulerKegiatanRow[]>;
        p5raHeader: typeof p5raHeader;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapKelas: KelasRekapAlurItem | null;
      }>(`/api/ponpes-wali${qs}`);

      setKelasList(res.kelasList);
      setSelectedKelasId(res.selectedKelasId);
      setSantris(res.santris);
      setP5raHeader(res.p5raHeader);
      setDimensiMap(res.p5raDimensiMap || {});
      setKokurikulerMap(res.kokurikulerMap || {});
      setRekapAlurNilai(res.rekapAlurNilai || []);
      setRekapKelas(res.rekapKelas || null);
      const autoMap = res.presensiAutoMap || {};
      setPresensiAutoMap(autoMap);

      const initialRows: Record<number, EditablePonpesRow> = {};
      for (const s of res.santris) {
        const np = res.ponpesMap?.[s.id];
        const auto = autoMap[s.id];
        const hasRealPresensi = Boolean(auto && auto.total > 0);
        initialRows[s.id] = {
          capaian_tahfidz: np?.capaian_tahfidz ?? 'Juz 30',
          predikat_tahfidz: np?.predikat_tahfidz ?? 'Mumtaz',
          akhlak_asrama: np?.akhlak_asrama ?? 'Sangat Baik',
          ibadah_ubudiyah: np?.ibadah_ubudiyah ?? 'Sangat Baik',
          sakit: hasRealPresensi ? auto.sakit : np?.sakit ?? 0,
          izin: hasRealPresensi ? auto.izin : np?.izin ?? 0,
          alpha: hasRealPresensi ? auto.alpha : np?.alpha ?? 0,
          pramuka_predikat: np?.pramuka_predikat || 'Baik',
          pramuka_deskripsi:
            np?.pramuka_deskripsi ||
            PRAMUKA_DEFAULT_DESC[np?.pramuka_predikat || 'Baik'] ||
            PRAMUKA_DEFAULT_DESC.Baik,
          ekskul_lainnya: Array.isArray(np?.ekskul_lainnya)
            ? np.ekskul_lainnya.map((ex) => ({
                nama: ex.nama || '',
                predikat: ex.predikat || 'Baik',
                deskripsi: ex.deskripsi || '',
              }))
            : [],
          p5ra_predikat: np?.p5ra_predikat ?? 'BSH',
          p5ra_catatan:
            np?.p5ra_catatan ??
            'Ananda aktif dan bekerja sama dengan baik selama projek berlangsung.',
          catatan: np?.catatan ?? 'Pertahankan prestasi dan hafalan.',
        };
      }
      setRows(initialRows);

      const nextSantriId =
        keepSantriId && res.santris.some((s) => s.id === keepSantriId)
          ? keepSantriId
          : res.santris[0]?.id ?? 0;
      setSelectedSantriId(nextSantriId);
      setEditingDimensi(
        nextSantriId ? [...(res.p5raDimensiMap?.[nextSantriId] || [])] : []
      );
      setEditingKokurikuler(
        nextSantriId ? [...(res.kokurikulerMap?.[nextSantriId] || [])] : []
      );
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat data modul wali kelas.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const rekapBySantriId = useMemo(() => {
    const map = new Map<number, SantriRekapAlurItem>();
    for (const r of rekapAlurNilai) map.set(r.santriId, r);
    return map;
  }, [rekapAlurNilai]);

  const handleWaliVerifyProcess = async (santriIds?: number[]) => {
    if (!selectedKelasId) return;
    const key = santriIds?.length === 1 ? `verify-${santriIds[0]}` : 'verify-all';
    setWorkflowBusyKey(key);
    try {
      const res = await apiFetch<{
        ok: boolean;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapAlurKelas: KelasRekapAlurItem[];
        message: string;
      }>('/api/wali/verify-process', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          santri_ids: santriIds,
        }),
      });
      setRekapAlurNilai(
        (res.rekapAlurNilai || []).filter((it) => it.kelasId === selectedKelasId)
      );
      setRekapKelas(
        (res.rekapAlurKelas || []).find((k) => k.kelasId === selectedKelasId) || null
      );
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memverifikasi & memproses nilai santri.', 'error');
    } finally {
      setWorkflowBusyKey(null);
    }
  };

  const handleSendToAdmin = async (santriIds?: number[]) => {
    if (!selectedKelasId) return;
    const key = santriIds?.length === 1 ? `send-${santriIds[0]}` : 'send-all';
    setWorkflowBusyKey(key);
    try {
      const res = await apiFetch<{
        ok: boolean;
        rekapAlurNilai: SantriRekapAlurItem[];
        rekapAlurKelas: KelasRekapAlurItem[];
        message: string;
      }>('/api/dashboard/submit-to-admin', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          santri_ids: santriIds,
          require_wali_verified: true,
        }),
      });
      setRekapAlurNilai(
        (res.rekapAlurNilai || []).filter((it) => it.kelasId === selectedKelasId)
      );
      setRekapKelas(
        (res.rekapAlurKelas || []).find((k) => k.kelasId === selectedKelasId) || null
      );
      onFlash(res.message, 'success');
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengirimkan data nilai ke Modul Admin.', 'error');
    } finally {
      setWorkflowBusyKey(null);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedSantri = useMemo(
    () => santris.find((s) => s.id === selectedSantriId) || null,
    [santris, selectedSantriId]
  );

  const selectSantriForDetail = (santriId: number) => {
    setSelectedSantriId(santriId);
    setEditingDimensi([...(dimensiMap[santriId] || [])]);
    setEditingKokurikuler([...(kokurikulerMap[santriId] || [])]);
  };

  const openSantriP5raDetail = (santriId: number) => {
    selectSantriForDetail(santriId);
    setActiveTab('p5ra_detail');
  };

  const updateRow = <K extends keyof EditablePonpesRow>(
    santriId: number,
    key: K,
    value: EditablePonpesRow[K]
  ) => {
    setRows((prev) => ({
      ...prev,
      [santriId]: {
        ...prev[santriId],
        [key]: value,
      },
    }));
  };

  const addEkskulItem = (santriId: number) => {
    setRows((prev) => {
      const current = prev[santriId];
      if (!current || current.ekskul_lainnya.length >= 6) return prev;
      return {
        ...prev,
        [santriId]: {
          ...current,
          ekskul_lainnya: [
            ...current.ekskul_lainnya,
            {
              nama: '',
              predikat: 'Baik',
              deskripsi: '',
            },
          ],
        },
      };
    });
  };

  const updateEkskulItem = <K extends keyof EkskulItem>(
    santriId: number,
    idx: number,
    key: K,
    value: EkskulItem[K]
  ) => {
    setRows((prev) => {
      const current = prev[santriId];
      if (!current) return prev;
      const nextList = current.ekskul_lainnya.map((item, i) =>
        i === idx ? { ...item, [key]: value } : item
      );
      return {
        ...prev,
        [santriId]: {
          ...current,
          ekskul_lainnya: nextList,
        },
      };
    });
  };

  const removeEkskulItem = (santriId: number, idx: number) => {
    setRows((prev) => {
      const current = prev[santriId];
      if (!current) return prev;
      return {
        ...prev,
        [santriId]: {
          ...current,
          ekskul_lainnya: current.ekskul_lainnya.filter((_, i) => i !== idx),
        },
      };
    });
  };

  const handleSaveRingkasan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKelasId) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/ponpes-wali', {
        method: 'POST',
        body: JSON.stringify({
          kelas_id: selectedKelasId,
          ...p5raHeader,
          ponpes: rows,
        }),
      });
      onFlash(res.message, 'success');
      await loadData(selectedKelasId, selectedSantriId);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan data kepesantrenan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyStandardDimensi = () => {
    if (!selectedSantri) return;
    const existingKeys = new Set(editingDimensi.map((d) => `${d.dimensi}|${d.sub_elemen}`));
    const additions: P5raDimensiRow[] = [];
    for (const tpl of STANDARD_P5RA_TEMPLATES) {
      const key = `${tpl.dimensi}|${tpl.sub_elemen}`;
      if (!existingKeys.has(key)) {
        additions.push({
          ...tpl,
          deskripsi_progres: draftDimensiNarasi(
            selectedSantri.nama_lengkap,
            tpl.sub_elemen,
            tpl.nilai_rahmatan,
            tpl.capaian
          ),
          urutan: editingDimensi.length + additions.length + 1,
        });
      }
    }
    if (additions.length === 0) {
      onFlash('Keempat dimensi standar P5RA sudah ada pada daftar santri ini.', 'success');
      return;
    }
    setEditingDimensi((prev) => [...prev, ...additions]);
  };

  const handleAddCustomDimensi = () => {
    if (!selectedSantri) return;
    setEditingDimensi((prev) => [
      ...prev,
      {
        dimensi: DIMENSI_OPTIONS[0],
        elemen: '',
        sub_elemen: '',
        nilai_rahmatan: NILAI_RAHMATAN_OPTIONS[0],
        capaian: 'BSH',
        deskripsi_progres: '',
        urutan: prev.length + 1,
      },
    ]);
  };

  const updateDimensiItem = <K extends keyof P5raDimensiRow>(
    index: number,
    key: K,
    value: P5raDimensiRow[K]
  ) => {
    setEditingDimensi((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [key]: value } : item))
    );
  };

  const removeDimensiItem = (index: number) => {
    setEditingDimensi((prev) =>
      prev.filter((_, idx) => idx !== index).map((item, idx) => ({ ...item, urutan: idx + 1 }))
    );
  };

  const handleDraftNarasi = (index: number) => {
    if (!selectedSantri) return;
    const item = editingDimensi[index];
    if (!item) return;
    const generated = draftDimensiNarasi(
      selectedSantri.nama_lengkap,
      item.sub_elemen,
      item.nilai_rahmatan,
      item.capaian
    );
    updateDimensiItem(index, 'deskripsi_progres', generated);
  };

  const recommendedPredikat = useMemo(
    () => computeRecommendedPredikat(editingDimensi),
    [editingDimensi]
  );

  const handleSaveDimensi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSantri) return;
    setSavingDimensi(true);
    try {
      const summaryCatatan =
        editingDimensi.length > 0
          ? `Ananda ${selectedSantri.nama_lengkap} menyelesaikan ${editingDimensi.length} dimensi P5RA dengan capaian dominan ${recommendedPredikat} (${CAPAIAN_META[recommendedPredikat].label}).`
          : '';

      const res = await apiFetch<{ message: string }>(
        `/api/ponpes-wali/dimensi/${selectedSantri.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            dimensiList: editingDimensi,
            sync_overall: syncOverallOnSave && editingDimensi.length > 0,
            p5ra_predikat: recommendedPredikat,
            p5ra_catatan: summaryCatatan,
            ...p5raHeader,
          }),
        }
      );
      onFlash(res.message, 'success');
      await loadData(selectedKelasId, selectedSantri.id);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan dimensi P5RA.', 'error');
    } finally {
      setSavingDimensi(false);
    }
  };

  const handleApplyTemplateToClass = async () => {
    if (!selectedKelasId) return;
    setApplyingTemplate(true);
    try {
      if (kokurikulerSubTab === 'kegiatan') {
        const sourceList =
          editingKokurikuler.length > 0 ? editingKokurikuler : STANDARD_KOKURIKULER_TEMPLATES;
        const res = await apiFetch<{ message: string }>(
          '/api/ponpes-wali/kokurikuler-template',
          {
            method: 'POST',
            body: JSON.stringify({
              kelas_id: selectedKelasId,
              kegiatanList: sourceList,
            }),
          }
        );
        onFlash(res.message, 'success');
      } else {
        const sourceList = editingDimensi.length > 0 ? editingDimensi : STANDARD_P5RA_TEMPLATES;
        const res = await apiFetch<{ message: string }>('/api/ponpes-wali/dimensi-template', {
          method: 'POST',
          body: JSON.stringify({
            kelas_id: selectedKelasId,
            dimensiList: sourceList,
          }),
        });
        onFlash(res.message, 'success');
      }
      await loadData(selectedKelasId, selectedSantriId);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menerapkan struktur ke kelas.', 'error');
    } finally {
      setApplyingTemplate(false);
    }
  };

  const handleApplyStandardKokurikuler = () => {
    if (!selectedSantri) return;
    const existingKeys = new Set(editingKokurikuler.map((k) => `${k.jenis}|${k.judul}`));
    const additions: KokurikulerKegiatanRow[] = [];
    for (const tpl of STANDARD_KOKURIKULER_TEMPLATES) {
      const key = `${tpl.jenis}|${tpl.judul}`;
      if (!existingKeys.has(key)) {
        additions.push({
          ...tpl,
          deskripsi: draftKokurikulerNarasi(
            selectedSantri.nama_lengkap,
            tpl.jenis,
            tpl.judul,
            tpl.dimensi_profil,
            tpl.capaian
          ),
          urutan: editingKokurikuler.length + additions.length + 1,
        });
      }
    }
    if (additions.length === 0) {
      onFlash('Paket 3 kegiatan standar kokurikuler sudah ada pada santri ini.', 'success');
      return;
    }
    setEditingKokurikuler((prev) => [...prev, ...additions]);
  };

  const handleAddCustomKokurikuler = () => {
    if (!selectedSantri) return;
    setEditingKokurikuler((prev) => [
      ...prev,
      {
        jenis: KOKURIKULER_JENIS_OPTIONS[0],
        judul: '',
        dimensi_profil: DELAPAN_DIMENSI_PROFIL[0],
        capaian: 'BSH',
        deskripsi: '',
        urutan: prev.length + 1,
      },
    ]);
  };

  const updateKokurikulerItem = <K extends keyof KokurikulerKegiatanRow>(
    index: number,
    key: K,
    value: KokurikulerKegiatanRow[K]
  ) => {
    setEditingKokurikuler((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [key]: value } : item))
    );
  };

  const removeKokurikulerItem = (index: number) => {
    setEditingKokurikuler((prev) =>
      prev.filter((_, idx) => idx !== index).map((item, idx) => ({ ...item, urutan: idx + 1 }))
    );
  };

  const handleDraftKokurikulerNarasi = (index: number) => {
    if (!selectedSantri) return;
    const item = editingKokurikuler[index];
    if (!item) return;
    const generated = draftKokurikulerNarasi(
      selectedSantri.nama_lengkap,
      item.jenis,
      item.judul,
      item.dimensi_profil,
      item.capaian
    );
    updateKokurikulerItem(index, 'deskripsi', generated);
  };

  const handleSaveKokurikuler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSantri) return;
    setSavingKokurikuler(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/ponpes-wali/kokurikuler/${selectedSantri.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            kegiatanList: editingKokurikuler,
          }),
        }
      );
      onFlash(res.message, 'success');
      await loadData(selectedKelasId, selectedSantri.id);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan kegiatan kokurikuler.', 'error');
    } finally {
      setSavingKokurikuler(false);
    }
  };

  const dimensiBreakdown = useMemo(() => {
    const counts: Record<P5raPredikat, number> = { MB: 0, SB: 0, BSH: 0, SAB: 0 };
    for (const d of editingDimensi) {
      if (counts[d.capaian] !== undefined) counts[d.capaian]++;
    }
    return counts;
  }, [editingDimensi]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Modul Wali Kelas — Integrasi Nilai Mapel, Kepesantrenan &amp; P5RA
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Nilai dari Guru Mapel otomatis masuk ke modul ini. Lengkapi Tahfidz, Pramuka, Absensi,
            lakukan verifikasi &amp; proses wali, lalu kirimkan ke Modul Admin sebelum cetak massal.
          </p>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveTab('verifikasi_nilai')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'verifikasi_nilai'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Nilai Mapel &amp; Kirim Admin
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('presensi_bulanan')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'presensi_bulanan'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Absensi &amp; Rekap Bulanan
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ringkasan')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'ringkasan'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tahfidz, Ekskul &amp; Absensi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('p5ra_detail')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'p5ra_detail'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kokurikuler &amp; P5RA
          </button>
        </div>
      </div>

      {/* Filter Kelas & Identitas Projek P5RA */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Pilih Kelas:
            </label>
            <select
              value={selectedKelasId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedKelasId(nextId);
                loadData(nextId);
              }}
              className="w-60 h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {kelasList.length === 0 && <option value={0}>Belum ada kelas</option>}
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas} (Fase {k.fase})
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {santris.length} santri ·{' '}
            {santris.filter((s) => (dimensiMap[s.id]?.length || 0) > 0).length} santri memiliki laporan dimensi P5RA
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Tema Projek P5RA
            </label>
            <input
              type="text"
              value={p5raHeader.p5ra_tema}
              onChange={(e) => setP5raHeader((p) => ({ ...p, p5ra_tema: e.target.value }))}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Judul Projek P5RA
            </label>
            <input
              type="text"
              value={p5raHeader.p5ra_judul}
              onChange={(e) => setP5raHeader((p) => ({ ...p, p5ra_judul: e.target.value }))}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Nilai Rahmatan lil Alamin Utama
            </label>
            <input
              type="text"
              value={p5raHeader.p5ra_nilai_rahmatan}
              onChange={(e) =>
                setP5raHeader((p) => ({ ...p, p5ra_nilai_rahmatan: e.target.value }))
              }
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Memuat data integrasi nilai &amp; kepesantrenan kelas...
        </div>
      ) : activeTab === 'presensi_bulanan' ? (
        <WaliPresensiBulananPanel
          kelasId={selectedKelasId}
          kelasName={kelasList.find((k) => k.id === selectedKelasId)?.nama_kelas}
          onPresensiSynced={() => loadData(selectedKelasId, selectedSantriId)}
          onFlash={onFlash}
        />
      ) : activeTab === 'verifikasi_nilai' ? (
        /* TAB 0: REKAP OTOMATIS NILAI GURU MAPEL -> VERIFIKASI & PROSES WALI -> KIRIM KE MODUL ADMIN */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900">
                <ClipboardCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <h2 className="text-base font-semibold">
                  Integrasi Otomatis Nilai Guru Mapel &amp; Pengiriman ke Modul Admin
                </h2>
              </div>
              <p className="text-xs text-slate-600 max-w-2xl">
                Tahap 1: Nilai dari Guru Mapel masuk otomatis · Tahap 2: Verifikasi &amp; Proses
                Wali Kelas · Tahap 3: Kirim ke Modul Admin untuk pemeriksaan akhir sebelum cetak
                massal.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => loadData(selectedKelasId, selectedSantriId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang Nilai</span>
              </button>
              <button
                type="button"
                disabled={
                  workflowBusyKey !== null ||
                  (rekapKelas?.santriMapelLengkapCount ?? 0) === 0
                }
                onClick={() => handleWaliVerifyProcess()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {workflowBusyKey === 'verify-all'
                    ? 'Memproses...'
                    : `Verifikasi & Proses Kelas (${rekapKelas?.santriMapelLengkapCount ?? 0})`}
                </span>
              </button>
              <button
                type="button"
                disabled={
                  workflowBusyKey !== null ||
                  (rekapKelas?.santriWaliVerifiedCount ?? 0) === 0
                }
                onClick={() => handleSendToAdmin()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {workflowBusyKey === 'send-all'
                    ? 'Mengirim...'
                    : `Kirim ke Modul Admin (${rekapKelas?.santriWaliVerifiedCount ?? 0})`}
                </span>
              </button>
            </div>
          </div>

          {/* 4-Stage Progress Bar */}
          {rekapKelas && (
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">1. Mapel Lengkap (Guru)</div>
                <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-slate-900">
                  {rekapKelas.santriMapelLengkapCount} / {rekapKelas.totalSantri} santri
                </div>
              </div>
              <div>
                <div className="text-slate-500">2. Terverifikasi Wali</div>
                <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-teal-700">
                  {rekapKelas.santriWaliVerifiedCount} / {rekapKelas.totalSantri} santri
                </div>
              </div>
              <div>
                <div className="text-slate-500">3. Dikirim ke Modul Admin</div>
                <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-sky-700">
                  {rekapKelas.santriSubmittedCount} / {rekapKelas.totalSantri} santri
                </div>
              </div>
              <div>
                <div className="text-slate-500">4. Disahkan Admin</div>
                <div className="mt-0.5 font-mono tabular-nums text-sm font-bold text-emerald-700">
                  {rekapKelas.santriVerifiedCount} / {rekapKelas.totalSantri} santri
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Santri &amp; NIS</th>
                  <th className="py-3 px-4">Progres Nilai Guru Mapel</th>
                  <th className="py-3 px-4">Kepesantrenan &amp; Pramuka</th>
                  <th className="py-3 px-4">Status Alur</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi Wali Kelas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rekapAlurNilai.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      Belum ada santri di kelas ini.
                    </td>
                  </tr>
                ) : (
                  rekapAlurNilai.map((item) => {
                    const isExpanded = expandedSantriId === item.santriId;
                    const pct =
                      item.targetMapelCount > 0
                        ? Math.min(
                            100,
                            Math.round((item.filledMapelCount / item.targetMapelCount) * 100)
                          )
                        : 0;

                    return (
                      <React.Fragment key={item.santriId}>
                        <tr className="hover:bg-slate-50/70 transition-colors align-middle">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSantriId(isExpanded ? null : item.santriId)
                              }
                              className="text-left flex items-start gap-2 group cursor-pointer"
                            >
                              <span className="mt-0.5 text-slate-400 group-hover:text-emerald-700">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </span>
                              <div>
                                <div className="font-semibold text-slate-900 group-hover:text-emerald-800">
                                  {item.namaLengkap}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                  NIS {item.nis || '—'} · Klik untuk rincian mapel
                                </div>
                              </div>
                            </button>
                          </td>

                          <td className="py-3 px-4 min-w-[180px]">
                            <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                              <span
                                className={
                                  item.isMapelLengkap
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {item.filledMapelCount}/{item.targetMapelCount} Mapel
                              </span>
                              <span className="text-slate-700">
                                Rata: {item.rataRata !== null ? item.rataRata.toFixed(1) : '—'}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  item.isMapelLengkap ? 'bg-emerald-600' : 'bg-amber-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {!item.isMapelLengkap && item.missingMapels.length > 0 && (
                              <div className="mt-1 text-[11px] text-slate-500 truncate max-w-[210px]">
                                Menunggu: {item.missingMapels.slice(0, 2).join(', ')}
                                {item.missingMapels.length > 2
                                  ? ` +${item.missingMapels.length - 2}`
                                  : ''}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-xs">
                            <div className="text-slate-700">
                              Tahfidz:{' '}
                              <span className="font-medium text-slate-900">
                                {item.tahfidz || 'Belum'}
                              </span>{' '}
                              · Pramuka:{' '}
                              <span
                                className={
                                  item.pramukaPredikat
                                    ? 'font-semibold text-emerald-700'
                                    : 'font-medium text-amber-700'
                                }
                              >
                                {item.pramukaPredikat || 'Belum'}
                              </span>
                            </div>
                            {(() => {
                              const auto = presensiAutoMap[item.santriId];
                              if (auto && auto.total > 0) {
                                return (
                                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                                    Presensi: H {auto.hadir} · S {auto.sakit} · I {auto.izin} · A{' '}
                                    {auto.alpha} ({auto.persen}%)
                                  </div>
                                );
                              }
                              return (
                                <div className="mt-0.5 text-[11px] text-slate-400">
                                  Belum ada absensi harian tercatat
                                </div>
                              );
                            })()}
                            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setActiveTab('ringkasan')}
                                className="text-[11px] text-emerald-700 hover:underline font-medium cursor-pointer"
                              >
                                Edit Tahfidz &amp; Pramuka
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveTab('presensi_bulanan')}
                                className="text-[11px] text-sky-700 hover:underline font-medium cursor-pointer"
                              >
                                Buka Absensi Bulanan
                              </button>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-xs">
                            {item.submissionStatus === 'terverifikasi_admin' ? (
                              <div className="text-emerald-700 font-semibold">
                                Disahkan Admin · Siap Cetak
                              </div>
                            ) : item.submissionStatus === 'dikirim_ke_admin' ? (
                              <div className="text-sky-700 font-semibold">
                                Dikirim ke Admin · Menunggu Pemeriksaan
                              </div>
                            ) : item.submissionStatus === 'diverifikasi_wali' ? (
                              <div className="text-teal-700 font-semibold">
                                Terverifikasi Wali · Siap Kirim Admin
                              </div>
                            ) : item.isMapelLengkap ? (
                              <div className="text-amber-700 font-semibold">
                                Mapel Lengkap · Siap Diverifikasi Wali
                              </div>
                            ) : (
                              <div className="text-slate-500 font-medium">
                                Menunggu Nilai Guru Mapel
                              </div>
                            )}
                            {item.catatanAdmin && item.submissionStatus === 'belum_dikirim' && (
                              <div className="mt-1 inline-flex items-start gap-1 text-[11px] text-amber-800 font-medium">
                                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                                <span>Catatan Admin: {item.catatanAdmin}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!item.isMapelLengkap ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSantriId(isExpanded ? null : item.santriId)
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                              >
                                Cek Mapel Kurang
                              </button>
                            ) : item.submissionStatus === 'belum_dikirim' ? (
                              <button
                                type="button"
                                disabled={workflowBusyKey !== null}
                                onClick={() => handleWaliVerifyProcess([item.santriId])}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {workflowBusyKey === `verify-${item.santriId}`
                                    ? 'Memproses...'
                                    : 'Verifikasi & Proses'}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={workflowBusyKey !== null}
                                onClick={() => handleSendToAdmin([item.santriId])}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                                  item.submissionStatus === 'diverifikasi_wali'
                                    ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                                    : 'text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200'
                                }`}
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>
                                  {workflowBusyKey === `send-${item.santriId}`
                                    ? 'Mengirim...'
                                    : item.submissionStatus === 'diverifikasi_wali'
                                    ? 'Kirim ke Admin'
                                    : 'Kirim Ulang'}
                                </span>
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={5} className="px-5 py-4 border-t border-slate-100">
                              <div className="space-y-2.5">
                                <div className="text-xs font-semibold text-slate-800">
                                  Daftar Nilai Otomatis dari Guru Mapel — {item.namaLengkap}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                  {item.mapelScores.map((ms) => (
                                    <div
                                      key={ms.mapelId}
                                      className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                        ms.nilaiAkhir !== null
                                          ? 'bg-white border-slate-200'
                                          : 'bg-amber-50/70 border-amber-200'
                                      }`}
                                    >
                                      <span
                                        className="text-slate-700 truncate"
                                        title={ms.namaMapel}
                                      >
                                        {ms.namaMapel}
                                      </span>
                                      {ms.nilaiAkhir !== null ? (
                                        <span className="font-mono tabular-nums font-bold text-emerald-700 shrink-0">
                                          {Math.round(ms.nilaiAkhir)}
                                        </span>
                                      ) : (
                                        <span className="text-[11px] font-medium text-amber-700 shrink-0">
                                          Belum diinput
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'ringkasan' ? (
        /* TAB 1: RINGKASAN TAHFIDZ, ADAB, ABSENSI & P5RA */
        <form
          onSubmit={handleSaveRingkasan}
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-3 min-w-[185px]">Nama Santri &amp; Nilai Mapel</th>
                  <th className="py-3 px-2 min-w-[140px]">Capaian Tahfidz</th>
                  <th className="py-3 px-2 w-28">Predikat</th>
                  <th className="py-3 px-2 w-28">Akhlak</th>
                  <th className="py-3 px-2 w-28">Ubudiyah</th>
                  <th className="py-3 px-2 w-36 text-center">S / I / A</th>
                  <th className="py-3 px-2 min-w-[260px]">Ekstrakurikuler (Pramuka + Pilihan)</th>
                  <th className="py-3 px-2 min-w-[220px]">Ringkasan P5RA</th>
                  <th className="py-3 px-2 min-w-[170px]">Catatan Wali</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Kokurikuler &amp; P5RA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {santris.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                      Belum ada santri di kelas ini.
                    </td>
                  </tr>
                ) : (
                  santris.map((s) => {
                    const row = rows[s.id];
                    if (!row) return null;
                    const dimCount = dimensiMap[s.id]?.length || 0;
                    const kegCount = kokurikulerMap[s.id]?.length || 0;
                    const rekap = rekapBySantriId.get(s.id);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/50 align-top">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900 text-sm">
                            {s.nama_lengkap}
                          </div>
                          {rekap && (
                            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                              <span
                                className={
                                  rekap.isMapelLengkap
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {rekap.filledMapelCount}/{rekap.targetMapelCount} mapel
                              </span>
                              {rekap.rataRata !== null ? ` · Rata ${rekap.rataRata.toFixed(1)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            value={row.capaian_tahfidz}
                            onChange={(e) => updateRow(s.id, 'capaian_tahfidz', e.target.value)}
                            className="w-full h-9 px-2 text-xs border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={row.predikat_tahfidz}
                            onChange={(e) => updateRow(s.id, 'predikat_tahfidz', e.target.value)}
                            className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            {['Mumtaz', 'Jayyid Jiddan', 'Jayyid', 'Maqbul'].map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={row.akhlak_asrama}
                            onChange={(e) => updateRow(s.id, 'akhlak_asrama', e.target.value)}
                            className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            {['Sangat Baik', 'Baik', 'Cukup'].map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={row.ibadah_ubudiyah}
                            onChange={(e) => updateRow(s.id, 'ibadah_ubudiyah', e.target.value)}
                            className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            {['Sangat Baik', 'Baik', 'Cukup'].map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2">
                          {(() => {
                            const auto = presensiAutoMap[s.id];
                            const locked = Boolean(auto && auto.total > 0);
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center justify-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={365}
                                    title={
                                      locked
                                        ? 'Otomatis dari presensi harian digital (terkunci agar transparan)'
                                        : 'Sakit'
                                    }
                                    disabled={locked}
                                    value={locked ? auto.sakit : row.sakit}
                                    onChange={(e) =>
                                      updateRow(s.id, 'sakit', Math.max(0, Number(e.target.value)))
                                    }
                                    className={`w-11 h-9 px-1 text-center font-mono tabular-nums text-xs border rounded-md ${
                                      locked
                                        ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                                        : 'border-slate-300'
                                    }`}
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={365}
                                    title={
                                      locked
                                        ? 'Otomatis dari presensi harian digital (terkunci agar transparan)'
                                        : 'Izin'
                                    }
                                    disabled={locked}
                                    value={locked ? auto.izin : row.izin}
                                    onChange={(e) =>
                                      updateRow(s.id, 'izin', Math.max(0, Number(e.target.value)))
                                    }
                                    className={`w-11 h-9 px-1 text-center font-mono tabular-nums text-xs border rounded-md ${
                                      locked
                                        ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                                        : 'border-slate-300'
                                    }`}
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={365}
                                    title={
                                      locked
                                        ? 'Otomatis dari presensi harian digital (terkunci agar transparan)'
                                        : 'Alpha'
                                    }
                                    disabled={locked}
                                    value={locked ? auto.alpha : row.alpha}
                                    onChange={(e) =>
                                      updateRow(s.id, 'alpha', Math.max(0, Number(e.target.value)))
                                    }
                                    className={`w-11 h-9 px-1 text-center font-mono tabular-nums text-xs border rounded-md ${
                                      locked
                                        ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                                        : 'border-slate-300'
                                    }`}
                                  />
                                </div>
                                {locked ? (
                                  <div className="text-center space-y-0.5">
                                    <div className="inline-flex items-center justify-center gap-1 text-[10px] font-mono tabular-nums text-emerald-700 font-semibold">
                                      <Lock className="w-2.5 h-2.5 shrink-0" />
                                      <span>
                                        Auto (H:{auto.hadir} · {auto.persen}%)
                                      </span>
                                    </div>
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('presensi_bulanan')}
                                        className="text-[10px] text-sky-700 hover:underline font-medium cursor-pointer"
                                      >
                                        Kelola di Absensi
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-center">
                                    <button
                                      type="button"
                                      onClick={() => setActiveTab('presensi_bulanan')}
                                      className="text-[10px] text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer"
                                    >
                                      Isi Absensi Harian
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="space-y-2">
                            <div className="space-y-1">
                              <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                1. Pramuka (Wajib)
                              </div>
                              <select
                                value={row.pramuka_predikat}
                                aria-label="Predikat Pramuka"
                                onChange={(e) => {
                                  const nextPred = e.target.value;
                                  const isDefaultOrEmpty =
                                    !row.pramuka_deskripsi.trim() ||
                                    Object.values(PRAMUKA_DEFAULT_DESC).includes(
                                      row.pramuka_deskripsi.trim()
                                    );
                                  setRows((prev) => ({
                                    ...prev,
                                    [s.id]: {
                                      ...prev[s.id],
                                      pramuka_predikat: nextPred,
                                      pramuka_deskripsi: isDefaultOrEmpty
                                        ? PRAMUKA_DEFAULT_DESC[nextPred] || ''
                                        : prev[s.id].pramuka_deskripsi,
                                    },
                                  }));
                                }}
                                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md"
                              >
                                {['Sangat Baik', 'Baik', 'Cukup', 'Perlu Bimbingan'].map((pr) => (
                                  <option key={pr} value={pr}>
                                    {pr}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={row.pramuka_deskripsi}
                                placeholder="Deskripsi kegiatan Pramuka..."
                                aria-label="Deskripsi Ekstrakurikuler Pramuka"
                                onChange={(e) =>
                                  updateRow(s.id, 'pramuka_deskripsi', e.target.value)
                                }
                                className="w-full h-8 px-2 text-[11px] border border-slate-300 rounded-md"
                              />
                            </div>

                            {row.ekskul_lainnya.map((ex, exIdx) => (
                              <div
                                key={exIdx}
                                className="pt-2 border-t border-slate-200 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">
                                    {exIdx + 2}. Ekskul Pilihan
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeEkskulItem(s.id, exIdx)}
                                    title="Hapus ekstrakurikuler ini"
                                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                                <div className="flex gap-1">
                                  <input
                                    type="text"
                                    list="ekskul-preset-list"
                                    value={ex.nama}
                                    placeholder="Nama ekskul (mis. Hadroh)"
                                    onChange={(e) =>
                                      updateEkskulItem(s.id, exIdx, 'nama', e.target.value)
                                    }
                                    className="flex-1 min-w-0 h-8 px-2 text-[11px] border border-slate-300 rounded-md"
                                  />
                                  <select
                                    value={ex.predikat}
                                    onChange={(e) =>
                                      updateEkskulItem(s.id, exIdx, 'predikat', e.target.value)
                                    }
                                    className="w-24 h-8 px-1.5 text-[11px] bg-white border border-slate-300 rounded-md shrink-0"
                                  >
                                    {['Sangat Baik', 'Baik', 'Cukup', 'Perlu Bimbingan'].map(
                                      (pr) => (
                                        <option key={pr} value={pr}>
                                          {pr}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>
                                <input
                                  type="text"
                                  value={ex.deskripsi}
                                  placeholder="Keterangan singkat capaian..."
                                  onChange={(e) =>
                                    updateEkskulItem(s.id, exIdx, 'deskripsi', e.target.value)
                                  }
                                  className="w-full h-7 px-2 text-[11px] border border-slate-300 rounded-md"
                                />
                              </div>
                            ))}

                            {row.ekskul_lainnya.length < 6 && (
                              <button
                                type="button"
                                onClick={() => addEkskulItem(s.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Tambah Ekskul Pilihan</span>
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex gap-1.5">
                            <select
                              value={row.p5ra_predikat}
                              onChange={(e) => updateRow(s.id, 'p5ra_predikat', e.target.value)}
                              className="w-16 h-9 px-1 text-xs font-mono bg-white border border-slate-300 rounded-md shrink-0"
                            >
                              {['SAB', 'BSH', 'SB', 'MB'].map((p5) => (
                                <option key={p5} value={p5}>
                                  {p5}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={row.p5ra_catatan}
                              aria-label="Catatan P5RA"
                              onChange={(e) => updateRow(s.id, 'p5ra_catatan', e.target.value)}
                              className="flex-1 min-w-0 h-9 px-2 text-xs border border-slate-300 rounded-md"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            value={row.catatan}
                            onChange={(e) => updateRow(s.id, 'catatan', e.target.value)}
                            className="w-full h-9 px-2 text-xs border border-slate-300 rounded-md"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openSantriP5raDetail(s.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <FileEdit className="w-3.5 h-3.5" />
                            <span className="font-mono tabular-nums">
                              {kegCount > 0 || dimCount > 0
                                ? `${kegCount} Keg · ${dimCount} Dim`
                                : 'Isi Kokurikuler'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <datalist id="ekskul-preset-list">
            {EKSKUL_PRESETS.map((preset) => (
              <option key={preset} value={preset} />
            ))}
          </datalist>

          {santris.length > 0 && (
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Semua Data Ringkasan'}</span>
              </button>
            </div>
          )}
        </form>
      ) : (
        /* TAB 4: KOKURIKULER (MULTI-KEGIATAN & 8 DIMENSI) + RINCIAN DIMENSI P5RA */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Daftar Santri Kelas */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Pilih Santri</h2>
              <button
                type="button"
                disabled={applyingTemplate || santris.length === 0}
                onClick={handleApplyTemplateToClass}
                title={
                  kokurikulerSubTab === 'kegiatan'
                    ? 'Salin daftar kegiatan kokurikuler ke seluruh santri kelas yang belum terisi'
                    : 'Salin struktur dimensi P5RA ke seluruh santri kelas yang belum terisi'
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{applyingTemplate ? 'Menerapkan...' : 'Terapkan ke Kelas'}</span>
              </button>
            </div>

            {santris.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Belum ada santri pada kelas ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
                {santris.map((s) => {
                  const list = dimensiMap[s.id] || [];
                  const kegList = kokurikulerMap[s.id] || [];
                  const isActive = s.id === selectedSantriId;
                  const overall = rows[s.id]?.p5ra_predikat || '—';
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectSantriForDetail(s.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isActive ? 'bg-emerald-50/90' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isActive ? 'text-emerald-900' : 'text-slate-900'
                          }`}
                        >
                          {s.nama_lengkap}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-700 shrink-0">
                          {overall}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono tabular-nums">NIS {s.nis || '—'}</span>
                        <span className="font-mono tabular-nums">
                          {kegList.length} keg · {list.length} dim
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Editor Kokurikuler & Dimensi P5RA per Santri */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!selectedSantri ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Pilih santri di sebelah kiri untuk mulai mengisi kegiatan Kokurikuler dan dimensi P5RA.
              </div>
            ) : (
              <div>
                {/* Sub-Tab Switcher di Panel Kanan */}
                <div className="px-5 pt-4 pb-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      Capaian Kokurikuler &amp; P5RA · NIS {selectedSantri.nis || '—'}
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      {selectedSantri.nama_lengkap}
                    </h2>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setKokurikulerSubTab('kegiatan')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        kokurikulerSubTab === 'kegiatan'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Kegiatan Kokurikuler ({editingKokurikuler.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setKokurikulerSubTab('p5ra_dimensi')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        kokurikulerSubTab === 'p5ra_dimensi'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Dimensi P5RA ({editingDimensi.length})
                    </button>
                  </div>
                </div>

                {kokurikulerSubTab === 'kegiatan' ? (
                  <form onSubmit={handleSaveKokurikuler}>
                    <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-slate-600 max-w-lg leading-relaxed">
                        Catat beberapa kegiatan kokurikuler dalam satu semester (Projek Lintas Disiplin / P5RA, Pembiasaan 7 Kebiasaan, atau Kokurikuler Kepesantrenan) selaras dengan <strong>8 Dimensi Profil Lulusan</strong>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleApplyStandardKokurikuler}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <BookOpenCheck className="w-3.5 h-3.5" />
                          <span>Muat 3 Kegiatan Standar</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleAddCustomKokurikuler}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah Kegiatan</span>
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200">
                      {editingKokurikuler.length === 0 ? (
                        <div className="py-12 px-6 text-center space-y-3">
                          <BookOpenCheck className="w-7 h-7 text-slate-300 mx-auto" />
                          <div className="text-sm font-semibold text-slate-800">
                            Belum ada daftar kegiatan kokurikuler untuk {selectedSantri.nama_lengkap}
                          </div>
                          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                            Muat paket 3 kegiatan standar (Projek Lintas Disiplin, Pembiasaan 7 Kebiasaan, dan Kokurikuler Kepesantrenan) atau tambahkan kegiatan khusus yang akan tampil di Halaman 2 Rapor A4.
                          </p>
                          <button
                            type="button"
                            onClick={handleApplyStandardKokurikuler}
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Mulai dengan 3 Kegiatan Standar Kokurikuler</span>
                          </button>
                        </div>
                      ) : (
                        editingKokurikuler.map((item, idx) => {
                          const meta = CAPAIAN_META[item.capaian] || CAPAIAN_META.BSH;
                          return (
                            <div key={idx} className="p-5 space-y-4">
                              <div className="flex items-center justify-between gap-3">
                                <div className="text-xs font-semibold text-slate-500 font-mono">
                                  Kegiatan {String(idx + 1).padStart(2, '0')}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeKokurikulerItem(idx)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                <div>
                                  <label className="block text-xs font-medium text-slate-600 mb-1">
                                    Jenis Kegiatan Kokurikuler
                                  </label>
                                  <select
                                    value={
                                      KOKURIKULER_JENIS_OPTIONS.includes(
                                        item.jenis as KokurikulerJenis
                                      )
                                        ? item.jenis
                                        : KOKURIKULER_JENIS_OPTIONS[0]
                                    }
                                    onChange={(e) =>
                                      updateKokurikulerItem(idx, 'jenis', e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                                  >
                                    {KOKURIKULER_JENIS_OPTIONS.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-slate-600 mb-1">
                                    Dimensi Profil Lulusan (8 Dimensi)
                                  </label>
                                  <select
                                    value={
                                      DELAPAN_DIMENSI_PROFIL.includes(item.dimensi_profil)
                                        ? item.dimensi_profil
                                        : DELAPAN_DIMENSI_PROFIL[0]
                                    }
                                    onChange={(e) =>
                                      updateKokurikulerItem(idx, 'dimensi_profil', e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                                  >
                                    {DELAPAN_DIMENSI_PROFIL.map((dim) => (
                                      <option key={dim} value={dim}>
                                        {dim}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="md:col-span-2">
                                  <label className="block text-xs font-medium text-slate-600 mb-1">
                                    Nama / Judul Kegiatan Kokurikuler *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    placeholder="Contoh: Pesantren Hijau Berbasis Ekoteologi / 7 Kebiasaan Anak Indonesia Hebat"
                                    value={item.judul}
                                    onChange={(e) =>
                                      updateKokurikulerItem(idx, 'judul', e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                                  />
                                </div>
                              </div>

                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="text-xs font-medium text-slate-600">
                                    Tingkat Capaian ({meta.label})
                                  </label>
                                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                                    {(['MB', 'SB', 'BSH', 'SAB'] as P5raPredikat[]).map((code) => (
                                      <button
                                        key={code}
                                        type="button"
                                        onClick={() => updateKokurikulerItem(idx, 'capaian', code)}
                                        className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                                          item.capaian === code
                                            ? 'bg-emerald-700 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        {code}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${meta.barClass} rounded-full transition-all duration-200`}
                                    style={{ width: `${meta.percent}%` }}
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <label className="text-xs font-medium text-slate-600">
                                    Deskripsi Capaian Kokurikuler *
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => handleDraftKokurikulerNarasi(idx)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                                  >
                                    <Wand2 className="w-3.5 h-3.5" />
                                    <span>Susun Narasi Otomatis</span>
                                  </button>
                                </div>
                                <textarea
                                  rows={2}
                                  required
                                  placeholder="Tuliskan deskripsi capaian santri pada kegiatan kokurikuler ini..."
                                  value={item.deskripsi}
                                  onChange={(e) =>
                                    updateKokurikulerItem(idx, 'deskripsi', e.target.value)
                                  }
                                  className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        Tampil pada bagian <strong>CAPAIAN KOKURIKULER</strong> Halaman 2 Rapor A4.
                      </span>
                      <button
                        type="submit"
                        disabled={savingKokurikuler}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {savingKokurikuler ? 'Menyimpan...' : 'Simpan Kegiatan Kokurikuler'}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleSaveDimensi}>
                    <div className="p-5 border-b border-slate-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-slate-600">
                          Rincian dimensi, elemen, sub-elemen &amp; nilai Rahmatan lil Alamin untuk projek P5RA.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleApplyStandardDimensi}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <BookOpenCheck className="w-3.5 h-3.5" />
                            <span>Muat 4 Dimensi Standar</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleAddCustomDimensi}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Dimensi</span>
                          </button>
                        </div>
                      </div>

                  {/* Ringkasan Progres Dimensi Santri */}
                  {editingDimensi.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-600">
                        <span>SAB: {dimensiBreakdown.SAB}</span>
                        <span>BSH: {dimensiBreakdown.BSH}</span>
                        <span>SB: {dimensiBreakdown.SB}</span>
                        <span>MB: {dimensiBreakdown.MB}</span>
                      </div>
                      <div className="text-slate-700">
                        Rekomendasi Capaian Akhir:{' '}
                        <strong className="font-mono text-emerald-800">
                          {recommendedPredikat} ({CAPAIAN_META[recommendedPredikat].label})
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                {/* Daftar Dimensi */}
                <div className="divide-y divide-slate-200">
                  {editingDimensi.length === 0 ? (
                    <div className="py-12 px-6 text-center space-y-3">
                      <BookOpenCheck className="w-7 h-7 text-slate-300 mx-auto" />
                      <div className="text-sm font-semibold text-slate-800">
                        Belum ada dimensi P5RA tercatat untuk {selectedSantri.nama_lengkap}
                      </div>
                      <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                        Gunakan 4 dimensi standar P5RA Kemenag atau tambahkan dimensi khusus untuk mencatat perkembangan karakter dan nilai Rahmatan lil Alamin santri secara rinci.
                      </p>
                      <button
                        type="button"
                        onClick={handleApplyStandardDimensi}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Mulai dengan 4 Dimensi Standar P5RA</span>
                      </button>
                    </div>
                  ) : (
                    editingDimensi.map((item, idx) => {
                      const meta = CAPAIAN_META[item.capaian];
                      return (
                        <div key={idx} className="p-5 space-y-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-xs font-semibold text-slate-500 font-mono">
                              Dimensi {String(idx + 1).padStart(2, '0')}
                            </div>
                            <button
                              type="button"
                              onClick={() => removeDimensiItem(idx)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Dimensi Profil Pelajar Pancasila
                              </label>
                              <select
                                value={
                                  DIMENSI_OPTIONS.includes(item.dimensi)
                                    ? item.dimensi
                                    : DIMENSI_OPTIONS[0]
                                }
                                onChange={(e) => updateDimensiItem(idx, 'dimensi', e.target.value)}
                                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                              >
                                {DIMENSI_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Nilai Rahmatan lil Alamin
                              </label>
                              <input
                                type="text"
                                list={`rahmatan-list-${idx}`}
                                required
                                placeholder="Ta'addub (Berkeadaban)"
                                value={item.nilai_rahmatan}
                                onChange={(e) =>
                                  updateDimensiItem(idx, 'nilai_rahmatan', e.target.value)
                                }
                                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                              />
                              <datalist id={`rahmatan-list-${idx}`}>
                                {NILAI_RAHMATAN_OPTIONS.map((nr) => (
                                  <option key={nr} value={nr} />
                                ))}
                              </datalist>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Elemen
                              </label>
                              <input
                                type="text"
                                placeholder="Contoh: Kolaborasi / Akhlak kepada Alam"
                                value={item.elemen}
                                onChange={(e) => updateDimensiItem(idx, 'elemen', e.target.value)}
                                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Target Sub-Elemen Capaian *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="Contoh: Menjaga Lingkungan Alam Sekitar"
                                value={item.sub_elemen}
                                onChange={(e) =>
                                  updateDimensiItem(idx, 'sub_elemen', e.target.value)
                                }
                                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                              />
                            </div>
                          </div>

                          {/* 4-Stage Progress Selector */}
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="text-xs font-medium text-slate-600">
                                Tingkat Capaian Perkembangan ({meta.label})
                              </label>
                              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                                {(['MB', 'SB', 'BSH', 'SAB'] as P5raPredikat[]).map((code) => (
                                  <button
                                    key={code}
                                    type="button"
                                    onClick={() => updateDimensiItem(idx, 'capaian', code)}
                                    className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                                      item.capaian === code
                                        ? 'bg-emerald-700 text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    {code}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${meta.barClass} rounded-full transition-all duration-200`}
                                style={{ width: `${meta.percent}%` }}
                              />
                            </div>
                          </div>

                          {/* Deskripsi Capaian Dimensi */}
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="text-xs font-medium text-slate-600">
                                Deskripsi Progres Capaian Santri *
                              </label>
                              <button
                                type="button"
                                onClick={() => handleDraftNarasi(idx)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                              >
                                <Wand2 className="w-3.5 h-3.5" />
                                <span>Susun Narasi Otomatis</span>
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              required
                              placeholder="Tuliskan deskripsi observasi perkembangan santri pada dimensi ini..."
                              value={item.deskripsi_progres}
                              onChange={(e) =>
                                updateDimensiItem(idx, 'deskripsi_progres', e.target.value)
                              }
                              className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Footer Save Controls */}
                <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncOverallOnSave}
                      onChange={(e) => setSyncOverallOnSave(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>
                      Sinkronkan predikat akhir P5RA ({recommendedPredikat}) ke ringkasan rapor santri
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={savingDimensi}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {savingDimensi ? 'Menyimpan...' : 'Simpan Progres Dimensi P5RA'}
                    </span>
                  </button>
                </div>
              </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
