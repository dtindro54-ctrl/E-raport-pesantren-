import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { LowAttendanceAlertSummary, User } from '../types';

interface WidgetPeringatanKehadiranProps {
  user: User;
  alerts: LowAttendanceAlertSummary | null | undefined;
  loading: boolean;
  onNavigate: (page: string) => void;
}

export default function WidgetPeringatanKehadiran({
  user,
  alerts,
  loading,
  onNavigate,
}: WidgetPeringatanKehadiranProps) {
  const [expanded, setExpanded] = useState(true);

  if (loading || !alerts || alerts.students.length === 0) {
    return null;
  }

  const isCritical = alerts.kritisCount > 0;
  const totalFlagged = alerts.students.length;

  return (
    <section
      role="alert"
      className={`rounded-xl border overflow-hidden ${
        isCritical
          ? 'bg-red-50/70 border-red-200'
          : 'bg-amber-50/70 border-amber-200'
      }`}
    >
      {/* Alert Header Bar */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              isCritical ? 'text-red-600' : 'text-amber-700'
            }`}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2
                className={`text-sm font-bold ${
                  isCritical ? 'text-red-800' : 'text-amber-900'
                }`}
              >
                Peringatan Otomatis: {totalFlagged} Santri Memiliki Kehadiran di Bawah{' '}
                {alerts.threshold}%
              </h2>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  isCritical ? 'text-red-700' : 'text-amber-800'
                }`}
              >
                · {alerts.namaBulan}
              </span>
            </div>
            <p
              className={`mt-0.5 text-xs leading-relaxed ${
                isCritical ? 'text-red-800/90' : 'text-amber-900/90'
              }`}
            >
              {user.role === 'wali_kelas'
                ? `Terdeteksi ${totalFlagged} dari ${alerts.totalSantriTercatat} santri di kelas perwalian Anda berada di bawah ambang kehadiran ${alerts.threshold}% pada bulan berjalan.`
                : `Terdeteksi ${totalFlagged} dari ${alerts.totalSantriTercatat} santri lintas kelas berada di bawah ambang kehadiran ${alerts.threshold}% pada bulan berjalan.`}
              {alerts.kritisCount > 0 && (
                <span className="font-semibold">
                  {' '}
                  ({alerts.kritisCount} santri berstatus kritis: &lt;60% atau Alpha ≥ 3).
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 lg:pl-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{expanded ? 'Tutup Daftar' : `Lihat ${totalFlagged} Santri`}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('presensi_harian')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarCheck2 className="w-3.5 h-3.5" />
            <span>Absensi Harian</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ponpes_wali')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isCritical
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            <span>Tindak Lanjut di Rekap Bulanan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Expandable Student Alert Table */}
      {expanded && (
        <div className="bg-white border-t border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <th className="py-2.5 px-4">Santri &amp; NIS</th>
                {user.role === 'admin' && <th className="py-2.5 px-3">Kelas</th>}
                <th className="py-2.5 px-3 text-right">Hadir</th>
                <th className="py-2.5 px-3 text-right">Sakit</th>
                <th className="py-2.5 px-3 text-right">Izin</th>
                <th className="py-2.5 px-3 text-right">Alpha</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Tingkat Kehadiran</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status Peringatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {alerts.students.map((st) => {
                const rowCritical = st.severity === 'kritis';
                return (
                  <tr
                    key={st.santriId}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                        {st.namaLengkap}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {st.nis || '—'}
                        {st.kamarAsrama ? ` · ${st.kamarAsrama}` : ''}
                      </div>
                    </td>
                    {user.role === 'admin' && (
                      <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                        {st.namaKelas}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {st.hadir}/{st.total}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                      {st.sakit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-700">
                      {st.izin}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                        st.alpha > 0 ? 'text-red-700' : 'text-slate-500'
                      }`}
                    >
                      {st.alpha}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                          <div
                            className={`h-full rounded-full ${
                              rowCritical ? 'bg-red-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(4, st.persenKehadiran))}%` }}
                          />
                        </div>
                        <span
                          className={`font-mono tabular-nums font-bold ${
                            rowCritical ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {st.persenKehadiran.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          rowCritical ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {rowCritical
                          ? st.persenKehadiran < 60
                            ? 'Kritis (<60%)'
                            : 'Kritis (Alpha ≥ 3)'
                          : 'Perlu Pembinaan (<80%)'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
