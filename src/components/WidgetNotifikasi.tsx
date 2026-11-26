import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Megaphone,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import type {
  DashboardNotification,
  NotificationType,
  NotificationUrgency,
  User,
} from '../types';

interface WidgetNotifikasiProps {
  user: User;
  notifications: DashboardNotification[];
  loading: boolean;
  onNavigate: (page: string) => void;
  onMarkBroadcastRead?: (broadcastId: number) => Promise<void>;
}

type FilterTab = 'semua' | 'kehadiran_rendah' | 'batas_nilai' | 'rapat_guru' | 'lainnya';

const TYPE_META: Record<NotificationType, { label: string; textClass: string }> = {
  kehadiran_rendah: { label: 'Kehadiran <80%', textClass: 'text-red-700' },
  batas_nilai: { label: 'Batas Input Nilai', textClass: 'text-amber-700' },
  rapat_guru: { label: 'Rapat Dewan Guru', textClass: 'text-sky-700' },
  ujian: { label: 'Jadwal Ujian', textClass: 'text-emerald-700' },
  pengumuman: { label: 'Pengumuman Penting', textClass: 'text-red-700' },
};

const URGENCY_META: Record<NotificationUrgency, { label: string; textClass: string }> = {
  kritis: { label: 'Mendesak', textClass: 'text-red-700 font-semibold' },
  penting: { label: 'Segera', textClass: 'text-amber-700 font-semibold' },
  info: { label: 'Terjadwal', textClass: 'text-emerald-700 font-semibold' },
};

function formatDateRangeShort(start: string, end: string): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(y, m - 1, d));
  };
  if (!start) return '—';
  if (!end || start === end) return fmt(start);
  return `${fmt(start)} – ${fmt(end)}`;
}

function getStorageKey(userId: number): string {
  const today = new Date().toISOString().slice(0, 10);
  return `erapor_dismissed_notif_${userId}_${today}`;
}

function loadDismissed(userId: number): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export default function WidgetNotifikasi({
  user,
  notifications,
  loading,
  onNavigate,
  onMarkBroadcastRead,
}: WidgetNotifikasiProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab>('semua');
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => loadDismissed(user.id));
  const [markingId, setMarkingId] = useState<number | null>(null);

  const persistDismissed = (next: string[]) => {
    setDismissedIds(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(getStorageKey(user.id), JSON.stringify(next));
      } catch {
        // ignore storage quota issues
      }
    }
  };

  const handleDismiss = (id: string) => {
    if (dismissedIds.includes(id)) return;
    persistDismissed([...dismissedIds, id]);
  };

  const handleRestoreAll = () => {
    persistDismissed([]);
  };

  const activeNotifications = useMemo(
    () => notifications.filter((n) => !dismissedIds.includes(n.id)),
    [notifications, dismissedIds]
  );

  const hiddenCount = notifications.length - activeNotifications.length;

  const counts = useMemo(() => {
    let kehadiranRendah = 0;
    let batasNilai = 0;
    let rapatGuru = 0;
    let lainnya = 0;
    let urgent = 0;
    for (const n of activeNotifications) {
      if (n.type === 'kehadiran_rendah') kehadiranRendah++;
      else if (n.type === 'batas_nilai') batasNilai++;
      else if (n.type === 'rapat_guru') rapatGuru++;
      else lainnya++;
      if (n.urgency === 'kritis') urgent++;
    }
    return {
      semua: activeNotifications.length,
      kehadiranRendah,
      batasNilai,
      rapatGuru,
      lainnya,
      urgent,
    };
  }, [activeNotifications]);

  const visibleItems = useMemo(() => {
    if (activeFilter === 'semua') return activeNotifications;
    if (activeFilter === 'kehadiran_rendah') {
      return activeNotifications.filter((n) => n.type === 'kehadiran_rendah');
    }
    if (activeFilter === 'batas_nilai') {
      return activeNotifications.filter((n) => n.type === 'batas_nilai');
    }
    if (activeFilter === 'rapat_guru') {
      return activeNotifications.filter((n) => n.type === 'rapat_guru');
    }
    return activeNotifications.filter(
      (n) =>
        n.type !== 'kehadiran_rendah' && n.type !== 'batas_nilai' && n.type !== 'rapat_guru'
    );
  }, [activeNotifications, activeFilter]);

  const renderTypeIcon = (type: NotificationType) => {
    if (type === 'kehadiran_rendah') {
      return <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />;
    }
    if (type === 'batas_nilai') {
      return <ClipboardCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />;
    }
    if (type === 'rapat_guru') {
      return <Users className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />;
    }
    if (type === 'ujian') {
      return <CalendarClock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />;
    }
    return <Megaphone className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />;
  };

  const handleMarkRead = async (broadcastId: number) => {
    if (!onMarkBroadcastRead) return;
    setMarkingId(broadcastId);
    try {
      await onMarkBroadcastRead(broadcastId);
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Bell className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Widget Notifikasi &amp; Pengingat Otomatis
              </h2>
              {!loading && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  · {counts.semua} aktif
                  {counts.urgent > 0 && (
                    <span className="text-red-700 font-semibold"> · {counts.urgent} mendesak</span>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pemantauan otomatis peringatan kehadiran santri &lt;80%, tenggat penginputan nilai,
              jadwal rapat dewan guru, dan pengingat penting.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={handleRestoreAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Tampilkan {hiddenCount} disembunyikan</span>
            </button>
          )}

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { key: 'semua', label: 'Semua', count: counts.semua },
                ...(user.role === 'wali_kelas' || user.role === 'admin'
                  ? [
                      {
                        key: 'kehadiran_rendah' as const,
                        label: 'Kehadiran <80%',
                        count: counts.kehadiranRendah,
                      },
                    ]
                  : []),
                { key: 'batas_nilai', label: 'Batas Nilai', count: counts.batasNilai },
                { key: 'rapat_guru', label: 'Rapat Guru', count: counts.rapatGuru },
                { key: 'lainnya', label: 'Lainnya', count: counts.lainnya },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveFilter(tab.key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {tab.count > 0 && (
                  <span className="ml-1 font-mono tabular-nums text-[11px] opacity-75">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Notification List Body */}
      {loading ? (
        <div className="px-5 py-6 text-xs text-slate-500">
          Memeriksa batas waktu penginputan nilai dan jadwal rapat dewan guru...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600">
              <div className="font-semibold text-slate-900">
                {activeFilter === 'semua'
                  ? 'Semua jadwal & tenggat dalam kondisi terkendali'
                  : 'Tidak ada pengingat pada kategori ini'}
              </div>
              <p className="mt-0.5 text-slate-500">
                {activeFilter === 'semua'
                  ? 'Belum ada batas waktu penginputan nilai atau jadwal rapat dewan guru yang mendekat dalam 14 hari ke depan.'
                  : 'Pilih tab "Semua" untuk melihat pengingat kategori lainnya.'}
              </p>
            </div>
          </div>

          {user.role === 'admin' && activeFilter === 'semua' && (
            <button
              type="button"
              onClick={() => onNavigate('kalender')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              <span>Atur Jadwal di Kalender</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visibleItems.map((item) => {
            const typeMeta = TYPE_META[item.type];
            const urgencyMeta = URGENCY_META[item.urgency];
            const isCritical = item.urgency === 'kritis';

            return (
              <div
                key={item.id}
                className={`px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                  isCritical ? 'bg-red-50/30 hover:bg-red-50/50' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {renderTypeIcon(item.type)}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className={urgencyMeta.textClass}>{urgencyMeta.label}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className={`font-semibold ${typeMeta.textClass}`}>
                        {typeMeta.label}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {item.countdownLabel}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatDateRangeShort(item.dateStart, item.dateEnd)}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {item.message}
                    </p>

                    {(item.lokasi || item.metaText) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                        {item.metaText && <span>{item.metaText}</span>}
                        {item.lokasi && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>{item.lokasi}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 pl-7 md:pl-0">
                  {item.broadcastId && onMarkBroadcastRead && (
                    <button
                      type="button"
                      disabled={markingId === item.broadcastId}
                      onClick={() => handleMarkRead(item.broadcastId!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{markingId === item.broadcastId ? 'Menandai...' : 'Tandai Dibaca'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigate(item.actionPage)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isCritical
                        ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                        : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                    }`}
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  {!item.broadcastId && (
                    <button
                      type="button"
                      onClick={() => handleDismiss(item.id)}
                      aria-label="Sembunyikan notifikasi hari ini"
                      title="Sembunyikan hari ini"
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
