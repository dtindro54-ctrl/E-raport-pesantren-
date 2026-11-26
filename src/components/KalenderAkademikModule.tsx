import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  AcademicEvent,
  AcademicEventCategory,
  KalenderAkademikResponse,
  Sekolah,
  User,
} from '../types';

interface KalenderAkademikModuleProps {
  sekolah: Sekolah;
  user: User;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORY_META: Record<
  AcademicEventCategory,
  { label: string; textClass: string; cellClass: string; barClass: string }
> = {
  ujian: {
    label: 'Jadwal Ujian',
    textClass: 'text-amber-700',
    cellClass: 'bg-amber-50 text-amber-900 border-amber-200',
    barClass: 'bg-amber-600',
  },
  libur: {
    label: 'Libur Sekolah',
    textClass: 'text-red-700',
    cellClass: 'bg-red-50 text-red-900 border-red-200',
    barClass: 'bg-red-600',
  },
  kegiatan_pondok: {
    label: 'Kegiatan Pondok',
    textClass: 'text-emerald-700',
    cellClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    barClass: 'bg-emerald-700',
  },
  rapor: {
    label: 'Agenda Rapor',
    textClass: 'text-sky-700',
    cellClass: 'bg-sky-50 text-sky-900 border-sky-200',
    barClass: 'bg-sky-700',
  },
  rapat: {
    label: 'Rapat Dewan Guru',
    textClass: 'text-indigo-700',
    cellClass: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    barClass: 'bg-indigo-700',
  },
};

const SASARAN_OPTIONS = [
  'Semua Santri & Guru',
  'Dewan Guru & Wali Kelas',
  'Seluruh Santri Asrama',
  'Seluruh Santri & Musyrif',
  'Orang Tua / Wali Santri',
];

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDateId(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}

function formatDateRange(start: string, end: string): string {
  if (!end || start === end) return formatDateId(start);
  return `${formatDateId(start)} – ${formatDateId(end)}`;
}

function formatMonthTitle(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, monthIndex, 1));
}

function getRelativeDayLabel(start: string, end: string, today: string): string {
  if (today >= start && today <= end) return 'Berlangsung';
  const [ty, tm, td] = today.split('-').map(Number);
  const [sy, sm, sd] = start.split('-').map(Number);
  const tDate = new Date(ty, tm - 1, td);
  const sDate = new Date(sy, sm - 1, sd);
  const diffDays = Math.round((sDate.getTime() - tDate.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return 'Hari Ini';
  if (diffDays === 1) return 'Besok';
  if (diffDays > 1) return `H-${diffDays}`;
  return 'Selesai';
}

export default function KalenderAkademikModule({
  sekolah,
  user,
  onFlash,
}: KalenderAkademikModuleProps) {
  const isAdmin = user.role === 'admin';
  const todayIso = useMemo(() => getTodayIso(), []);
  const nowDate = useMemo(() => new Date(), []);

  const [viewYear, setViewYear] = useState(nowDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(nowDate.getMonth());
  const [selectedDay, setSelectedDay] = useState<string>('');

  const [data, setData] = useState<KalenderAkademikResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterCat, setFilterCat] = useState<'semua' | AcademicEventCategory>('semua');
  const [search, setSearch] = useState('');

  // Admin form state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [judul, setJudul] = useState('');
  const [kategori, setKategori] = useState<AcademicEventCategory>('ujian');
  const [tanggalMulai, setTanggalMulai] = useState(todayIso);
  const [tanggalSelesai, setTanggalSelesai] = useState(todayIso);
  const [sasaran, setSasaran] = useState(SASARAN_OPTIONS[0]);
  const [lokasi, setLokasi] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<KalenderAkademikResponse>('/api/kalender');
      setData(res);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat kalender akademik.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onFlash]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const events = data?.events ?? [];

  // Build 42-cell (6-week) calendar grid starting Monday
  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Mon=0 ... Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: { iso: string; dayNum: number; inMonth: boolean }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const prevDate = new Date(viewYear, viewMonth - 1, daysInPrevMonth - i);
      cells.push({
        iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
        dayNum: prevDate.getDate(),
        inMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        dayNum: d,
        inMonth: true,
      });
    }

    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      const nextDate = new Date(viewYear, viewMonth + 1, nextDay);
      cells.push({
        iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
        dayNum: nextDay,
        inMonth: false,
      });
      nextDay++;
    }

    return cells;
  }, [viewYear, viewMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, AcademicEvent[]> = {};
    for (const cell of calendarDays) {
      const matched = events.filter(
        (ev) =>
          (filterCat === 'semua' || ev.kategori === filterCat) &&
          cell.iso >= ev.tanggal_mulai &&
          cell.iso <= ev.tanggal_selesai
      );
      if (matched.length > 0) map[cell.iso] = matched;
    }
    return map;
  }, [calendarDays, events, filterCat]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (filterCat !== 'semua' && ev.kategori !== filterCat) return false;
      if (selectedDay && !(selectedDay >= ev.tanggal_mulai && selectedDay <= ev.tanggal_selesai)) {
        return false;
      }
      if (!q) return true;
      return (
        ev.judul.toLowerCase().includes(q) ||
        (ev.lokasi || '').toLowerCase().includes(q) ||
        (ev.sasaran || '').toLowerCase().includes(q) ||
        (ev.deskripsi || '').toLowerCase().includes(q)
      );
    });
  }, [events, filterCat, selectedDay, search]);

  const upcomingEvents = useMemo(
    () => events.filter((ev) => ev.tanggal_selesai >= todayIso).slice(0, 6),
    [events, todayIso]
  );

  const resetForm = () => {
    setEditingId(null);
    setJudul('');
    setKategori('ujian');
    setTanggalMulai(selectedDay || todayIso);
    setTanggalSelesai(selectedDay || todayIso);
    setSasaran(SASARAN_OPTIONS[0]);
    setLokasi('');
    setDeskripsi('');
  };

  const startEdit = (ev: AcademicEvent) => {
    setEditingId(ev.id);
    setJudul(ev.judul);
    setKategori(ev.kategori);
    setTanggalMulai(ev.tanggal_mulai);
    setTanggalSelesai(ev.tanggal_selesai);
    setSasaran(ev.sasaran || SASARAN_OPTIONS[0]);
    setLokasi(ev.lokasi || '');
    setDeskripsi(ev.deskripsi || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim()) {
      onFlash('Judul agenda wajib diisi.', 'error');
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      onFlash('Tanggal selesai tidak boleh sebelum tanggal mulai.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        judul: judul.trim(),
        kategori,
        tanggal_mulai: tanggalMulai,
        tanggal_selesai: tanggalSelesai,
        sasaran,
        lokasi: lokasi.trim(),
        deskripsi: deskripsi.trim(),
      };
      if (editingId) {
        const res = await apiFetch<{ ok: boolean; message: string }>(`/api/kalender/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onFlash(res.message || 'Agenda berhasil diperbarui!', 'success');
      } else {
        const res = await apiFetch<{ ok: boolean; message: string }>('/api/kalender', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onFlash(res.message || 'Agenda berhasil ditambahkan!', 'success');
      }
      resetForm();
      await loadEvents();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menyimpan agenda kalender.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: AcademicEvent) => {
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(`/api/kalender/${ev.id}`, {
        method: 'DELETE',
      });
      if (editingId === ev.id) resetForm();
      onFlash(res.message || 'Agenda dihapus.', 'success');
      await loadEvents();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus agenda.', 'error');
    }
  };

  const handleSeedTemplate = async () => {
    setSeeding(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/kalender/seed-template', {
        method: 'POST',
      });
      onFlash(res.message || 'Template jadwal semester berhasil dimuat!', 'success');
      await loadEvents();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat template jadwal semester.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kalender Akademik &amp; Kegiatan Pondok
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Jadwal ujian, hari libur sekolah, agenda pembagian rapor, dan kegiatan kepesantrenan TA {sekolah.tahun_ajaran} ({sekolah.semester}).
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={handleSeedTemplate}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{seeding ? 'Memuat Template...' : 'Muat Template Jadwal Semester'}</span>
          </button>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Agenda Terjadwal</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {loading && !data ? '—' : data?.summary.total ?? 0}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              · {data?.summary.upcomingCount ?? 0} mendatang
            </span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Jadwal Ujian</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {loading && !data ? '—' : data?.summary.ujian ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Libur Sekolah</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-700">
            {loading && !data ? '—' : data?.summary.libur ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pondok, Rapor &amp; Rapat</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {loading && !data
              ? '—'
              : (data?.summary.kegiatan_pondok ?? 0) +
                (data?.summary.rapor ?? 0) +
                (data?.summary.rapat ?? 0)}
          </div>
        </div>
      </div>

      {/* Main Split: Calendar + List (Left 8 cols) | Admin Form or Upcoming Agenda (Right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Interactive Monthly Calendar */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-emerald-700 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900 capitalize">
                  {formatMonthTitle(viewYear, viewMonth)}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Bulan sebelumnya"
                  className="p-1.5 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-md cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Bulan Ini
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Bulan berikutnya"
                  className="p-1.5 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-md cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Category Legend & Filter */}
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { value: 'semua', label: 'Semua' },
                    { value: 'ujian', label: 'Ujian' },
                    { value: 'rapat', label: 'Rapat Guru' },
                    { value: 'rapor', label: 'Rapor' },
                    { value: 'kegiatan_pondok', label: 'Kegiatan Pondok' },
                    { value: 'libur', label: 'Libur' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setFilterCat(tab.value)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filterCat === tab.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay('')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  <span>Filter tanggal: {formatDateId(selectedDay)}</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 7-column Month Grid */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-500">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-2.5">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarDays.map((cell) => {
                const dayEvents = eventsByDate[cell.iso] ?? [];
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDay;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => {
                      const nextSel = isSelected ? '' : cell.iso;
                      setSelectedDay(nextSel);
                      if (isAdmin && nextSel && !editingId) {
                        setTanggalMulai(nextSel);
                        setTanggalSelesai(nextSel);
                      }
                    }}
                    className={`min-h-[82px] sm:min-h-[92px] p-1.5 text-left align-top flex flex-col gap-1 transition-colors cursor-pointer ${
                      !cell.inMonth ? 'bg-slate-50/70 text-slate-400' : 'bg-white text-slate-900'
                    } ${isSelected ? 'ring-2 ring-inset ring-emerald-700 bg-emerald-50/30' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          isToday
                            ? 'bg-emerald-700 text-white font-bold'
                            : cell.inMonth
                            ? 'font-semibold text-slate-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {dayEvents.length > 2 && (
                        <span className="text-[10px] font-mono tabular-nums text-slate-500">
                          +{dayEvents.length - 2}
                        </span>
                      )}
                    </div>

                    <div className="space-y-0.5 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const meta = CATEGORY_META[ev.kategori];
                        return (
                          <div
                            key={ev.id}
                            title={`${ev.judul} (${meta.label})`}
                            className={`text-[10px] leading-tight px-1.5 py-0.5 rounded border truncate font-medium ${meta.cellClass}`}
                          >
                            {ev.judul}
                          </div>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Filtered Event Directory */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {selectedDay
                    ? `Agenda Tanggal ${formatDateId(selectedDay)}`
                    : 'Daftar Seluruh Agenda Akademik'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Menampilkan {filteredList.length} agenda
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari judul, lokasi, sasaran..."
                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>

            {loading && !data ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Memuat daftar agenda kalender...
              </div>
            ) : filteredList.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CalendarDays className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-700">
                  {selectedDay
                    ? 'Tidak ada agenda pada tanggal ini'
                    : 'Belum ada agenda kalender akademik'}
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {isAdmin
                    ? 'Tambahkan jadwal ujian, libur sekolah, atau kegiatan pondok lewat formulir di samping, atau klik Muat Template Jadwal Semester.'
                    : 'Agenda resmi madrasah dan pondok pesantren yang dijadwalkan Admin akan muncul otomatis di sini.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredList.map((ev) => {
                  const meta = CATEGORY_META[ev.kategori];
                  const statusLabel = getRelativeDayLabel(
                    ev.tanggal_mulai,
                    ev.tanggal_selesai,
                    todayIso
                  );
                  return (
                    <div
                      key={ev.id}
                      className="p-4 sm:px-5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {formatDateRange(ev.tanggal_mulai, ev.tanggal_selesai)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              statusLabel === 'Berlangsung' || statusLabel === 'Hari Ini'
                                ? 'text-emerald-700'
                                : statusLabel === 'Selesai'
                                ? 'text-slate-400'
                                : 'text-slate-700'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="text-sm font-semibold text-slate-900">{ev.judul}</div>

                        {ev.deskripsi && (
                          <p className="text-xs text-slate-600 leading-relaxed">{ev.deskripsi}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            <span>{ev.sasaran}</span>
                          </span>
                          {ev.lokasi && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              <span>{ev.lokasi}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(ev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md whitespace-nowrap cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Admin Event Form OR Upcoming Schedule Panel for Non-Admin */}
        <div className="lg:col-span-4 space-y-6">
          {isAdmin ? (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {editingId ? 'Ubah Agenda Akademik' : 'Tambah Agenda Baru'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Agenda yang disimpan otomatis tampil di Dashboard seluruh guru.
                  </p>
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Batal
                  </button>
                )}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Judul Kegiatan / Agenda *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={judul}
                    onChange={(e) => setJudul(e.target.value)}
                    placeholder="Contoh: Ujian Akhir Semester Genap"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori Agenda *
                  </label>
                  <select
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value as AcademicEventCategory)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  >
                    <option value="ujian">Jadwal Ujian</option>
                    <option value="rapat">Rapat Dewan Guru</option>
                    <option value="rapor">Agenda Rapor / Batas Nilai</option>
                    <option value="kegiatan_pondok">Kegiatan Pondok</option>
                    <option value="libur">Libur Sekolah</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tanggal Mulai *
                    </label>
                    <input
                      type="date"
                      required
                      value={tanggalMulai}
                      onChange={(e) => {
                        setTanggalMulai(e.target.value);
                        if (tanggalSelesai < e.target.value) {
                          setTanggalSelesai(e.target.value);
                        }
                      }}
                      className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tanggal Selesai *
                    </label>
                    <input
                      type="date"
                      required
                      min={tanggalMulai}
                      value={tanggalSelesai}
                      onChange={(e) => setTanggalSelesai(e.target.value)}
                      className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sasaran Peserta
                  </label>
                  <select
                    value={sasaran}
                    onChange={(e) => setSasaran(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  >
                    {SASARAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={lokasi}
                    onChange={(e) => setLokasi(e.target.value)}
                    placeholder="Contoh: Masjid Pondok / Ruang Kelas"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Keterangan Tambahan
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={deskripsi}
                    onChange={(e) => setDeskripsi(e.target.value)}
                    placeholder="Catatan persiapan, ketentuan berpakaian, atau jadwal pelaksanaan..."
                    className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : editingId
                      ? 'Simpan Perubahan Agenda'
                      : 'Simpan ke Kalender'}
                  </span>
                </button>
              </form>
            </section>
          ) : null}

          {/* Upcoming Timeline Summary */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">Agenda Mendatang Terdekat</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Urutan agenda terdekat dari hari ini.
              </p>
            </div>
            {upcomingEvents.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500">
                Belum ada agenda mendatang yang terjadwal.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingEvents.map((ev) => {
                  const meta = CATEGORY_META[ev.kategori];
                  const rel = getRelativeDayLabel(ev.tanggal_mulai, ev.tanggal_selesai, todayIso);
                  return (
                    <div key={ev.id} className="px-5 py-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-700">
                          {rel}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 leading-snug">
                        {ev.judul}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500">
                        {formatDateRange(ev.tanggal_mulai, ev.tanggal_selesai)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
