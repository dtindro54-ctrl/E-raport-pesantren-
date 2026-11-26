import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import type {
  Kelas,
  MonthlyAttendancePoint,
  MonthlyAttendanceTrendData,
  User,
} from '../types';

interface WidgetTrenKehadiranBulananProps {
  user: User;
  initialData: MonthlyAttendanceTrendData | null | undefined;
  kelasList: Kelas[];
  loading: boolean;
  onNavigate: (page: string) => void;
}

type ChartMode = 'persen' | 'komposisi';

type SeriesKey = 'hadir' | 'sakit' | 'izin' | 'alpha';

const SERIES_META: {
  key: SeriesKey;
  label: string;
  color: string;
  barClass: string;
  textClass: string;
}[] = [
  {
    key: 'hadir',
    label: 'Hadir',
    color: '#047857',
    barClass: 'bg-emerald-700',
    textClass: 'text-emerald-700',
  },
  {
    key: 'sakit',
    label: 'Sakit',
    color: '#d97706',
    barClass: 'bg-amber-600',
    textClass: 'text-amber-700',
  },
  {
    key: 'izin',
    label: 'Izin',
    color: '#0284c7',
    barClass: 'bg-sky-600',
    textClass: 'text-sky-700',
  },
  {
    key: 'alpha',
    label: 'Alpha',
    color: '#dc2626',
    barClass: 'bg-red-600',
    textClass: 'text-red-700',
  },
];

const ATTENDANCE_TARGET = 90;

export default function WidgetTrenKehadiranBulanan({
  user,
  initialData,
  kelasList,
  loading,
  onNavigate,
}: WidgetTrenKehadiranBulananProps) {
  const [trend, setTrend] = useState<MonthlyAttendanceTrendData | null>(initialData ?? null);
  const [chartMode, setChartMode] = useState<ChartMode>('persen');
  const [monthsCount, setMonthsCount] = useState<6 | 12>(6);
  const [selectedKelasId, setSelectedKelasId] = useState<number>(0);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('');
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    hadir: true,
    sakit: true,
    izin: true,
    alpha: true,
  });

  useEffect(() => {
    if (initialData && monthsCount === 6 && selectedKelasId === 0) {
      setTrend(initialData);
    }
  }, [initialData, monthsCount, selectedKelasId]);

  const loadTrend = async (nextMonths: 6 | 12, nextKelasId: number) => {
    setFetching(true);
    setFetchError('');
    try {
      const qs = new URLSearchParams();
      qs.set('months', String(nextMonths));
      if (user.role === 'admin' && nextKelasId > 0) {
        qs.set('kelas_id', String(nextKelasId));
      }
      const res = await apiFetch<MonthlyAttendanceTrendData>(
        `/api/presensi/trend-bulanan?${qs.toString()}`
      );
      setTrend(res);
    } catch (err: any) {
      setFetchError(err?.message || 'Gagal memuat tren kehadiran bulanan.');
    } finally {
      setFetching(false);
    }
  };

  const handleRangeChange = (nextMonths: 6 | 12) => {
    if (nextMonths === monthsCount) return;
    setMonthsCount(nextMonths);
    loadTrend(nextMonths, selectedKelasId);
  };

  const handleKelasChange = (nextId: number) => {
    setSelectedKelasId(nextId);
    loadTrend(monthsCount, nextId);
  };

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && activeCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const points = trend?.points ?? [];
  const hasRecords = (trend?.summary.totalRecords ?? 0) > 0;

  // Keep selected month focused on latest month with data by default
  useEffect(() => {
    if (points.length === 0) {
      setSelectedMonthKey('');
      return;
    }
    const stillValid = points.some((p) => p.bulan === selectedMonthKey);
    if (stillValid) return;
    const latestActive = [...points].reverse().find((p) => p.total > 0);
    setSelectedMonthKey(latestActive ? latestActive.bulan : points[points.length - 1].bulan);
  }, [points, selectedMonthKey]);

  const activePoint: MonthlyAttendancePoint | null = useMemo(() => {
    if (points.length === 0) return null;
    return points.find((p) => p.bulan === selectedMonthKey) ?? points[points.length - 1];
  }, [points, selectedMonthKey]);

  const handleChartClick = (state: any) => {
    const clickedBulan =
      state?.activePayload?.[0]?.payload?.bulan ??
      (state?.activeLabel
        ? points.find((p) => p.label === state.activeLabel)?.bulan
        : undefined);
    if (clickedBulan) {
      setSelectedMonthKey(clickedBulan);
    }
  };

  const isBusy = loading || fetching;
  const delta = trend?.summary.deltaBulanTerakhir ?? null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              Visualisasi Tren Kehadiran Siswa per Bulan
            </h2>
            {trend && (
              <span className="text-xs font-mono tabular-nums text-slate-500">
                · {trend.namaKelas} · {trend.monthsCount} bulan terakhir
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {chartMode === 'persen'
              ? 'Persentase kehadiran bulanan dari log absensi digital. Garis putus-putus menandai target kehadiran 90%. Klik titik bulan untuk rincian.'
              : 'Komposisi jumlah catatan Hadir, Sakit, Izin, dan Alpha per bulan. Klik tombol status di bawah untuk menyaring seri grafik.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user.role === 'admin' && kelasList.length > 1 && (
            <select
              aria-label="Filter kelas tren kehadiran"
              value={selectedKelasId}
              onChange={(e) => handleKelasChange(Number(e.target.value))}
              className="h-9 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              <option value={0}>Semua Rombel</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  Kelas {k.nama_kelas}
                </option>
              ))}
            </select>
          )}

          {/* Segmented Mode Switch */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setChartMode('persen')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'persen'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tren % Hadir
            </button>
            <button
              type="button"
              onClick={() => setChartMode('komposisi')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === 'komposisi'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Komposisi H/S/I/A
            </button>
          </div>

          {/* Range Switch */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleRangeChange(m)}
                className={`px-2.5 py-1 text-xs font-semibold font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  monthsCount === m
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m} Bln
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ponpes_wali')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Rekap Bulanan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {fetchError && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {fetchError}
        </div>
      )}

      {isBusy && !trend ? (
        <div className="h-72 flex items-center justify-center text-sm text-slate-500">
          Memuat grafik tren kehadiran bulanan...
        </div>
      ) : !hasRecords ? (
        <div className="py-12 px-4 text-center space-y-2.5">
          <CalendarCheck2 className="w-7 h-7 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">
            Belum ada catatan absensi bulanan untuk ditampilkan
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Grafik tren kehadiran siswa per bulan akan terbentuk otomatis segera setelah wali kelas
            atau guru mencatat absensi harian digital maupun QR Code.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('presensi_harian')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Catat Absensi Harian &amp; QR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ponpes_wali')}
              className="px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Buka Modul Wali Kelas
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Recharts Viewport */}
          <div className="lg:col-span-8 space-y-3">
            {chartMode === 'komposisi' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-500">
                  Klik status untuk menampilkan atau menyembunyikan batang:
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SERIES_META.map((s) => {
                    const active = visibleSeries[s.key];
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => toggleSeries(s.key)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white border-slate-300 text-slate-800'
                            : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: active ? s.color : '#cbd5e1' }}
                          aria-hidden="true"
                        />
                        <span>{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'persen' ? (
                  <AreaChart
                    data={points}
                    margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                    onClick={handleChartClick}
                  >
                    <defs>
                      <linearGradient id="attendanceAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#047857" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#047857" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#475569', fontSize: 12 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 90, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={ATTENDANCE_TARGET}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Target 90%',
                        position: 'insideTopRight',
                        fill: '#b45309',
                        fontSize: 11,
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload as MonthlyAttendancePoint;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1.5">
                            <div className="font-semibold text-slate-900">{item.namaBulan}</div>
                            {item.total === 0 ? (
                              <div className="text-slate-500">Belum ada catatan absensi</div>
                            ) : (
                              <>
                                <div className="font-mono tabular-nums font-bold text-emerald-700">
                                  Kehadiran: {item.persenKehadiran?.toFixed(1)}%
                                </div>
                                <div className="font-mono tabular-nums text-slate-600">
                                  H {item.hadir} · S {item.sakit} · I {item.izin} · A {item.alpha}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                  {item.hariAktif} hari aktif · {item.total} catatan sesi
                                </div>
                              </>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="persenKehadiran"
                      name="Persentase Kehadiran"
                      stroke="#047857"
                      strokeWidth={2.5}
                      fill="url(#attendanceAreaFill)"
                      connectNulls
                      dot={{ r: 4, fill: '#047857', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#047857', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                ) : (
                  <BarChart
                    data={points}
                    margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                    barCategoryGap="24%"
                    onClick={handleChartClick}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#475569', fontSize: 12 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.14)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload as MonthlyAttendancePoint;
                        return (
                          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs space-y-1.5">
                            <div className="font-semibold text-slate-900">{item.namaBulan}</div>
                            {item.total === 0 ? (
                              <div className="text-slate-500">Belum ada catatan absensi</div>
                            ) : (
                              <>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono tabular-nums">
                                  <span className="text-emerald-700 font-semibold">
                                    Hadir: {item.hadir}
                                  </span>
                                  <span className="text-amber-700 font-semibold">
                                    Sakit: {item.sakit}
                                  </span>
                                  <span className="text-sky-700 font-semibold">
                                    Izin: {item.izin}
                                  </span>
                                  <span className="text-red-700 font-semibold">
                                    Alpha: {item.alpha}
                                  </span>
                                </div>
                                <div className="pt-1 border-t border-slate-100 text-[11px] font-mono tabular-nums text-slate-500">
                                  Rata kehadiran {item.persenKehadiran?.toFixed(1)}% · {item.hariAktif}{' '}
                                  hari aktif
                                </div>
                              </>
                            )}
                          </div>
                        );
                      }}
                    />
                    {visibleSeries.hadir && (
                      <Bar
                        dataKey="hadir"
                        name="Hadir"
                        stackId="presensi"
                        fill="#047857"
                        radius={[0, 0, 0, 0]}
                        maxBarSize={44}
                      />
                    )}
                    {visibleSeries.sakit && (
                      <Bar
                        dataKey="sakit"
                        name="Sakit"
                        stackId="presensi"
                        fill="#d97706"
                        maxBarSize={44}
                      />
                    )}
                    {visibleSeries.izin && (
                      <Bar
                        dataKey="izin"
                        name="Izin"
                        stackId="presensi"
                        fill="#0284c7"
                        maxBarSize={44}
                      />
                    )}
                    {visibleSeries.alpha && (
                      <Bar
                        dataKey="alpha"
                        name="Alpha"
                        stackId="presensi"
                        fill="#dc2626"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={44}
                      />
                    )}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Interactive Month Selector Strip */}
            <div className="flex flex-wrap items-center gap-1 pt-1">
              {points.map((p) => {
                const isSelected = activePoint?.bulan === p.bulan;
                return (
                  <button
                    key={p.bulan}
                    type="button"
                    onClick={() => setSelectedMonthKey(p.bulan)}
                    className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-700 text-white font-semibold'
                        : p.total > 0
                        ? 'text-slate-600 hover:bg-slate-100'
                        : 'text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Companion Summary & Interactive Month Inspector */}
          <div className="lg:col-span-4 space-y-4 lg:border-l lg:border-slate-100 lg:pl-6">
            <div>
              <div className="text-xs font-semibold text-slate-700">
                Rata-rata Kehadiran Periode
              </div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                  {trend?.summary.rataPersenKehadiran !== null &&
                  trend?.summary.rataPersenKehadiran !== undefined
                    ? `${trend.summary.rataPersenKehadiran.toFixed(1)}%`
                    : '—'}
                </span>
                {delta !== null && (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums font-semibold ${
                      delta > 0
                        ? 'text-emerald-700'
                        : delta < 0
                        ? 'text-red-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {delta > 0 ? (
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    ) : delta < 0 ? (
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                    ) : null}
                    <span>
                      {delta > 0 ? `Naik +${delta}%` : delta < 0 ? `Turun ${delta}%` : 'Stabil'}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {trend?.summary.totalRecords ?? 0} catatan ·{' '}
                {trend?.summary.activeMonthsCount ?? 0} bulan aktif
              </p>
            </div>

            {/* Selected Month Breakdown */}
            {activePoint && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Rincian {activePoint.namaBulan}
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {activePoint.hariAktif} hari aktif
                  </span>
                </div>

                {activePoint.total === 0 ? (
                  <div className="text-xs text-slate-500">
                    Tidak ada catatan presensi pada bulan ini.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {SERIES_META.map((s) => {
                      const val = activePoint[s.key];
                      const pct =
                        activePoint.total > 0
                          ? Math.round((val / activePoint.total) * 1000) / 10
                          : 0;
                      return (
                        <div key={s.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-700 font-medium">{s.label}</span>
                            <span className={`font-mono tabular-nums font-semibold ${s.textClass}`}>
                              {val} ({pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${s.barClass} rounded-full`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Peak & Lowest Months */}
            {trend?.summary.bulanTertinggi && (
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                <div className="flex justify-between gap-2">
                  <span>Kehadiran Tertinggi</span>
                  <strong className="font-mono tabular-nums text-slate-900 text-right">
                    {trend.summary.bulanTertinggi.namaBulan} (
                    {trend.summary.bulanTertinggi.persenKehadiran.toFixed(1)}%)
                  </strong>
                </div>
                {trend.summary.bulanTerendah &&
                  trend.summary.activeMonthsCount > 1 && (
                    <div className="flex justify-between gap-2">
                      <span>Perlu Perhatian</span>
                      <strong className="font-mono tabular-nums text-slate-900 text-right">
                        {trend.summary.bulanTerendah.namaBulan} (
                        {trend.summary.bulanTerendah.persenKehadiran.toFixed(1)}%)
                      </strong>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
