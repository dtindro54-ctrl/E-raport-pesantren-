import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import {
  AlertTriangle,
  Check,
  Megaphone,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  BroadcastMessage,
  BroadcastPriority,
  BroadcastTargetRole,
  User,
  UserRole,
} from '../types';

interface BroadcastPesanModuleProps {
  user: User;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
  onUnreadChange?: (count: number) => void;
}

const TARGET_LABELS: Record<BroadcastTargetRole, string> = {
  all: 'Semua Akun Guru & Staf',
  guru_mapel: 'Khusus Guru Mata Pelajaran',
  wali_kelas: 'Khusus Wali Kelas',
  musyrif: 'Khusus Musyrif Asrama',
  admin: 'Khusus Admin Sekolah',
};

const ROLE_TEXT: Record<UserRole, string> = {
  admin: 'Admin Sekolah',
  wali_kelas: 'Wali Kelas',
  guru_mapel: 'Guru Mapel',
  musyrif: 'Musyrif Asrama',
};

const QUICK_TEMPLATES = [
  {
    label: 'Batas Input Nilai TP',
    target: 'guru_mapel' as BroadcastTargetRole,
    priority: 'penting' as BroadcastPriority,
    judul: 'Pengingat Batas Akhir Input Nilai Berbasis TP',
    isi: "Assalamu'alaikum Bapak/Ibu Guru Mata Pelajaran. Mohon segera menyelesaikan pengisian seluruh nilai TP pada menu Input Nilai Berbasis TP sebelum rapat verifikasi rapor akhir semester.",
  },
  {
    label: 'Kelengkapan Tahfidz & P5RA',
    target: 'wali_kelas' as BroadcastTargetRole,
    priority: 'penting' as BroadcastPriority,
    judul: 'Kelengkapan Catatan Tahfidz, Absensi & Dimensi P5RA',
    isi: "Mohon Bapak/Ibu Wali Kelas memastikan data capaian Tahfidz Al-Qur'an, akhlak asrama, absensi (S/I/A), serta deskripsi progres dimensi P5RA seluruh santri telah tersimpan sebelum cetak rapor massal.",
  },
  {
    label: 'Rapat Evaluasi Rapor',
    target: 'all' as BroadcastTargetRole,
    priority: 'normal' as BroadcastPriority,
    judul: 'Undangan Rapat Evaluasi dan Finalisasi e-Rapor',
    isi: 'Diberitahukan kepada seluruh Dewan Guru, Wali Kelas, dan Musyrif untuk hadir dalam rapat evaluasi capaian belajar santri serta pemeriksaan akhir draf cetak e-Rapor semester ini.',
  },
];

function formatTimestamp(ts: string): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export default function BroadcastPesanModule({
  user,
  onFlash,
  onUnreadChange,
}: BroadcastPesanModuleProps) {
  const canSend = user.role === 'admin' || user.role === 'wali_kelas';

  const [messages, setMessages] = useState<BroadcastMessage[]>([]);
  const [recipientCounts, setRecipientCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [targetRole, setTargetRole] = useState<BroadcastTargetRole>('guru_mapel');
  const [priority, setPriority] = useState<BroadcastPriority>('normal');
  const [judul, setJudul] = useState('');
  const [isi, setIsi] = useState('');
  const [sending, setSending] = useState(false);

  const [filterTab, setFilterTab] = useState<'semua' | 'belum_dibaca' | 'penting' | 'terkirim'>('semua');
  const [search, setSearch] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        messages: BroadcastMessage[];
        unreadCount: number;
        recipientCounts: Record<string, number>;
      }>('/api/broadcasts');
      setMessages(res.messages);
      setRecipientCounts(res.recipientCounts || {});
      onUnreadChange?.(res.unreadCount);
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat pengumuman internal.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          target_role: targetRole,
          priority,
          judul,
          isi,
        }),
      });
      setJudul('');
      setIsi('');
      setPriority('normal');
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal mengirim pengumuman.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await apiFetch(`/api/broadcasts/${id}/read`, { method: 'POST' });
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === id ? { ...m, is_read: true, read_count: m.is_read ? m.read_count : m.read_count + 1 } : m
        );
        onUnreadChange?.(next.filter((m) => !m.is_read).length);
        return next;
      });
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menandai pesan terbaca.', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/broadcasts/${id}`, { method: 'DELETE' });
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus pengumuman.', 'error');
    }
  };

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (filterTab === 'belum_dibaca' && m.is_read) return false;
      if (filterTab === 'penting' && m.priority !== 'penting') return false;
      if (filterTab === 'terkirim' && m.sender_id !== user.id) return false;
      if (q) {
        return (
          m.judul.toLowerCase().includes(q) ||
          m.isi.toLowerCase().includes(q) ||
          m.sender_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [messages, filterTab, search, user.id]);

  const unreadCount = useMemo(() => messages.filter((m) => !m.is_read).length, [messages]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Pengumuman &amp; Pesan Pengingat Internal
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {canSend
            ? 'Kirim pengumuman atau pengingat jadwal penilaian kepada akun guru, wali kelas, dan musyrif secara terpusat.'
            : 'Pantau pengumuman resmi dan pesan pengingat dari Admin Sekolah serta Wali Kelas.'}
        </p>
      </div>

      <div className={`grid grid-cols-1 ${canSend ? 'lg:grid-cols-12' : ''} gap-6 items-start`}>
        {canSend && (
          <form
            onSubmit={handleSend}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="pb-2 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Kirim Pengumuman / Pengingat
              </h2>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500">Template Pengingat Cepat:</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setTargetRole(tpl.target);
                      setPriority(tpl.priority);
                      setJudul(tpl.judul);
                      setIsi(tpl.isi);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Target Penerima
              </label>
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value as BroadcastTargetRole)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {(Object.keys(TARGET_LABELS) as BroadcastTargetRole[]).map((key) => (
                  <option key={key} value={key}>
                    {TARGET_LABELS[key]} ({recipientCounts[key] ?? 0} akun)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Tingkat Prioritas
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPriority('normal')}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    priority === 'normal'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pengumuman Biasa
                </button>
                <button
                  type="button"
                  onClick={() => setPriority('penting')}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    priority === 'penting'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pengingat Penting
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Judul Pengumuman
              </label>
              <input
                type="text"
                required
                maxLength={160}
                placeholder="Contoh: Batas Akhir Input Nilai TP Semester Ganjil"
                value={judul}
                onChange={(e) => setJudul(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Isi Pesan
              </label>
              <textarea
                rows={4}
                required
                maxLength={2000}
                placeholder="Tuliskan instruksi atau informasi lengkap untuk guru dan wali kelas..."
                value={isi}
                onChange={(e) => setIsi(e.target.value)}
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Mengirim...' : 'Kirim Pengumuman Sekarang'}</span>
            </button>
          </form>
        )}

        <div
          className={`${
            canSend ? 'lg:col-span-7' : ''
          } bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilterTab('semua')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    filterTab === 'semua'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({messages.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab('belum_dibaca')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    filterTab === 'belum_dibaca'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Belum Dibaca ({unreadCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab('penting')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    filterTab === 'penting'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Penting
                </button>
                {canSend && (
                  <button
                    type="button"
                    onClick={() => setFilterTab('terkirim')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filterTab === 'terkirim'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Terkirim oleh Saya
                  </button>
                )}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari pengumuman..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Memuat pengumuman internal...
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <Megaphone className="w-7 h-7 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-700">
                Belum ada pengumuman pada kategori ini
              </div>
              <p className="text-xs text-slate-500">
                {canSend
                  ? 'Gunakan formulir di sebelah kiri untuk mengirim pengumuman atau pengingat ke guru lainnya.'
                  : 'Pengumuman baru dari Admin Sekolah atau Wali Kelas akan muncul di sini.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredMessages.map((msg) => {
                const canDelete = user.role === 'admin' || msg.sender_id === user.id;
                return (
                  <article
                    key={msg.id}
                    className={`p-5 space-y-2.5 ${
                      !msg.is_read ? 'bg-emerald-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {msg.priority === 'penting' && (
                            <>
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Penting
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{TARGET_LABELS[msg.target_role]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTimestamp(msg.created_at)}
                          </span>
                          {!msg.is_read && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-emerald-700">Baru</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 leading-snug">
                          {msg.judul}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!msg.is_read && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(msg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Tandai Dibaca</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(msg.id)}
                            title="Hapus pengumuman"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {msg.isi}
                    </p>

                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        Pengirim: <strong className="text-slate-700">{msg.sender_name}</strong> ({ROLE_TEXT[msg.sender_role]})
                      </span>
                      <span className="font-mono tabular-nums">
                        Dibaca oleh {msg.read_count} akun
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
