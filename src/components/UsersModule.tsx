import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { BookOpen, Check, Layers, Plus, Trash2, UserPlus } from 'lucide-react';
import type { Fase, GuruMapelAssign, Kelas, Mapel, User, UserRole } from '../types';

interface UsersModuleProps {
  currentUser: User;
  onFlash: (msg: string, type?: 'success' | 'error') => void;
}

type KelasWithWali = Kelas & {
  wali_user_id?: number | null;
  wali_user_name?: string | null;
};

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Sekolah',
  wali_kelas: 'Wali Kelas',
  guru_mapel: 'Guru Mata Pelajaran',
  musyrif: 'Musyrif Asrama',
};

const KELOMPOK_LABELS: Record<string, string> = {
  B_PAI_ARAB: 'PAI & Bahasa Arab',
  A_UMUM: 'Mapel Umum',
  D_DINIYAH: 'Kepesantrenan / Diniyah',
};

export default function UsersModule({ currentUser, onFlash }: UsersModuleProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [kelasList, setKelasList] = useState<KelasWithWali[]>([]);
  const [mapelList, setMapelList] = useState<Mapel[]>([]);
  const [assigns, setAssigns] = useState<GuruMapelAssign[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPaket, setGeneratingPaket] = useState(false);

  // Add user state
  const [name, setName] = useState('');
  const [nip, setNip] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('guru12345');
  const [role, setRole] = useState<UserRole>('guru_mapel');
  const [kelasId, setKelasId] = useState('');
  const [newKelasNama, setNewKelasNama] = useState('');
  const [newKelasFase, setNewKelasFase] = useState<Fase>('A');

  // Multi-select mapel & kelas langsung saat tambah akun guru_mapel
  const [newGuruMapelIds, setNewGuruMapelIds] = useState<number[]>([]);
  const [newGuruKelasIds, setNewGuruKelasIds] = useState<number[]>([]);

  // Batch assign mapel state (kanan)
  const [assignUserId, setAssignUserId] = useState('');
  const [assignKelasIds, setAssignKelasIds] = useState<number[]>([]);
  const [assignMapelIds, setAssignMapelIds] = useState<number[]>([]);

  const availableKelasForWali = useMemo(
    () => kelasList.filter((k) => !k.wali_user_id),
    [kelasList]
  );

  // Ringkasan mapel & kelas per guru untuk tabel daftar akun
  const guruSummaryMap = useMemo(() => {
    const map = new Map<number, { mapels: string[]; kelas: string[]; total: number }>();
    for (const a of assigns) {
      if (!map.has(a.user_id)) {
        map.set(a.user_id, { mapels: [], kelas: [], total: 0 });
      }
      const entry = map.get(a.user_id)!;
      if (!entry.mapels.includes(a.nama_mapel)) entry.mapels.push(a.nama_mapel);
      if (!entry.kelas.includes(a.nama_kelas)) entry.kelas.push(a.nama_kelas);
      entry.total++;
    }
    return map;
  }, [assigns]);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        users: User[];
        kelasList: KelasWithWali[];
        mapelList: Mapel[];
        assigns: GuruMapelAssign[];
        sekolahJenjang?: string;
      }>('/api/users');
      setUsers(res.users);
      setKelasList(res.kelasList);
      setMapelList(res.mapelList);
      setAssigns(res.assigns);

      const gurus = res.users.filter((u) => u.role === 'guru_mapel');
      setAssignUserId((prev) => {
        if (prev && gurus.some((g) => String(g.id) === prev)) return prev;
        return gurus.length > 0 ? String(gurus[0].id) : '';
      });

      // Default pre-select semua kelas saat pertama kali muat agar admin cukup centang mapel yang diampu
      setNewGuruKelasIds((prev) => {
        const validPrev = prev.filter((id) => res.kelasList.some((k) => k.id === id));
        return validPrev.length > 0 ? validPrev : res.kelasList.map((k) => k.id);
      });
      setAssignKelasIds((prev) => {
        const validPrev = prev.filter((id) => res.kelasList.some((k) => k.id === id));
        return validPrev.length > 0
          ? validPrev
          : res.kelasList.length > 0
          ? [res.kelasList[0].id]
          : [];
      });

      const firstOpen = res.kelasList.find((k) => !k.wali_user_id);
      setKelasId((prev) => {
        if (prev === '__NEW__') return prev;
        if (prev && res.kelasList.some((k) => String(k.id) === prev && !k.wali_user_id)) {
          return prev;
        }
        return firstOpen ? String(firstOpen.id) : '__NEW__';
      });
    } catch (err: any) {
      onFlash(err?.message || 'Gagal memuat data pengguna.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleId = (list: number[], id: number): number[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isCreatingInlineClass = role === 'wali_kelas' && kelasId === '__NEW__';
      if (isCreatingInlineClass && !newKelasNama.trim()) {
        onFlash('Isi nama kelas baru terlebih dahulu (contoh: KELAS 2, KELAS 3, VIII-A).', 'error');
        return;
      }
      if (role === 'guru_mapel' && newGuruMapelIds.length === 0) {
        onFlash(
          'Pilih minimal satu mata pelajaran yang diampu guru (bisa memilih lebih dari satu mapel).',
          'error'
        );
        return;
      }
      if (role === 'guru_mapel' && kelasList.length > 0 && newGuruKelasIds.length === 0) {
        onFlash('Pilih minimal satu kelas yang diajar oleh guru ini.', 'error');
        return;
      }

      const res = await apiFetch<{ message: string }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name,
          nip,
          email,
          password,
          role,
          kelas_id: role === 'wali_kelas' && !isCreatingInlineClass ? kelasId : null,
          new_kelas_nama: isCreatingInlineClass ? newKelasNama.trim() : undefined,
          new_kelas_fase: isCreatingInlineClass ? newKelasFase : undefined,
          mapel_ids: role === 'guru_mapel' ? newGuruMapelIds : undefined,
          kelas_ids: role === 'guru_mapel' ? newGuruKelasIds : undefined,
        }),
      });
      setName('');
      setNip('');
      setEmail('');
      setPassword('guru12345');
      setNewKelasNama('');
      setKelasId('');
      setNewGuruMapelIds([]);
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menambahkan pengguna.', 'error');
    }
  };

  const handleGeneratePaketKelas = async (jenjang: 'MI' | 'MTs' | 'MA' | 'RA') => {
    setGeneratingPaket(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/kelas/generate-paket', {
        method: 'POST',
        body: JSON.stringify({ jenjang }),
      });
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal membuat paket kelas otomatis.', 'error');
    } finally {
      setGeneratingPaket(false);
    }
  };

  const handleDeleteUser = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/users/${id}`, { method: 'DELETE' });
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus pengguna.', 'error');
    }
  };

  const handleAssignMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignUserId || assignKelasIds.length === 0 || assignMapelIds.length === 0) {
      onFlash('Pilih guru, minimal satu kelas, dan minimal satu mata pelajaran.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/guru-mapels', {
        method: 'POST',
        body: JSON.stringify({
          user_id: Number(assignUserId),
          kelas_ids: assignKelasIds,
          mapel_ids: assignMapelIds,
        }),
      });
      setAssignMapelIds([]);
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menugaskan mata pelajaran.', 'error');
    }
  };

  const handleDeleteAssign = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/guru-mapels/${id}`, { method: 'DELETE' });
      onFlash(res.message, 'success');
      await loadData();
    } catch (err: any) {
      onFlash(err?.message || 'Gagal menghapus penugasan.', 'error');
    }
  };

  const guruMapelUsers = users.filter((u) => u.role === 'guru_mapel');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Manajemen Akun Admin, Wali Kelas &amp; Guru Mapel
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola akun pengguna sekaligus pilih mata pelajaran (bisa lebih dari satu mapel) dan kelas yang diampu oleh setiap guru.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Form Tambah Akun */}
        <form onSubmit={handleAddUser} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 pb-2 border-b border-slate-100">
            Tambah Akun Baru
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Nama &amp; Gelar</label>
            <input
              type="text"
              required
              placeholder="Ust. Ahmad Syarif, S.Pd."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">NIP / NIY</label>
              <input
                type="text"
                placeholder="Opsional"
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Email Login</label>
              <input
                type="email"
                required
                placeholder="guru@sekolah.sch.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Password (Min 8 Karakter)
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Role Jabatan</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="guru_mapel">Guru Mata Pelajaran</option>
                <option value="wali_kelas">Wali Kelas</option>
                <option value="musyrif">Musyrif Asrama / Tahfidz</option>
                <option value="admin">Admin Sekolah</option>
              </select>
            </div>
          </div>

          {/* Pilih Multi-Mapel & Multi-Kelas Langsung saat Daftar Guru Mapel */}
          {role === 'guru_mapel' && (
            <div className="space-y-4 p-4 rounded-lg border border-slate-200 bg-slate-50/70">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Mata Pelajaran yang Diampu (Bisa Pilih &gt;1 Mapel)</span>
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                      {newGuruMapelIds.length} dipilih
                    </span>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setNewGuruMapelIds(mapelList.map((m) => m.id))}
                      className="text-emerald-700 hover:underline font-medium cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    {newGuruMapelIds.length > 0 && (
                      <>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setNewGuruMapelIds([])}
                          className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                  {mapelList.map((m) => {
                    const checked = newGuruMapelIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setNewGuruMapelIds((prev) => toggleId(prev, m.id))}
                        className={`flex items-start gap-2 px-2.5 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="block text-xs font-medium truncate">{m.nama_mapel}</span>
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            {KELOMPOK_LABELS[m.kelompok] || m.kelompok}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-800">
                    Kelas yang Diajar
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                      {newGuruKelasIds.length}/{kelasList.length} kelas
                    </span>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => setNewGuruKelasIds(kelasList.map((k) => k.id))}
                      className="text-emerald-700 hover:underline font-medium cursor-pointer"
                    >
                      Semua Kelas
                    </button>
                    {newGuruKelasIds.length > 0 && (
                      <>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setNewGuruKelasIds([])}
                          className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {kelasList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada kelas terdaftar. Anda dapat menugaskan kelas nanti di panel Plotting Mengajar.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {kelasList.map((k) => {
                      const checked = newGuruKelasIds.includes(k.id);
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => setNewGuruKelasIds((prev) => toggleId(prev, k.id))}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                            checked
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{k.nama_kelas}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {newGuruMapelIds.length > 0 && newGuruKelasIds.length > 0 && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 pt-1">
                    Otomatis membuat {newGuruMapelIds.length * newGuruKelasIds.length} plotting
                    mengajar ({newGuruMapelIds.length} mapel × {newGuruKelasIds.length} kelas).
                  </div>
                )}
              </div>
            </div>
          )}

          {role === 'wali_kelas' && (
            <div className="space-y-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Kelas Perwalian (Wajib untuk Wali Kelas)
                </label>
                <span className="text-[11px] font-mono tabular-nums text-emerald-700">
                  {availableKelasForWali.length} kelas tersedia dari {kelasList.length} rombel
                </span>
              </div>

              <select
                required
                value={kelasId}
                onChange={(e) => setKelasId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="">-- Pilih Kelas Perwalian --</option>
                {availableKelasForWali.length > 0 && (
                  <optgroup label="Kelas Tersedia (Belum Ada Wali Kelas)">
                    {availableKelasForWali.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama_kelas} (Fase {k.fase}) — Tersedia
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__NEW__">+ Buat Kelas Baru Langsung di Sini...</option>
                {kelasList.some((k) => Boolean(k.wali_user_id)) && (
                  <optgroup label="Kelas Sudah Memiliki Wali Kelas">
                    {kelasList
                      .filter((k) => Boolean(k.wali_user_id))
                      .map((k) => (
                        <option key={k.id} value={k.id} disabled>
                          {k.nama_kelas} (Fase {k.fase}) — Wali: {k.wali_user_name}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>

              {kelasId === '__NEW__' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nama Kelas Baru *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: KELAS 2, KELAS 3, VIII-A"
                      value={newKelasNama}
                      onChange={(e) => setNewKelasNama(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Fase Kurikulum Merdeka
                    </label>
                    <select
                      value={newKelasFase}
                      onChange={(e) => setNewKelasFase(e.target.value as Fase)}
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    >
                      <option value="A">Fase A (MI Kelas 1–2 / RA)</option>
                      <option value="B">Fase B (MI Kelas 3–4)</option>
                      <option value="C">Fase C (MI Kelas 5–6)</option>
                      <option value="D">Fase D (MTs Kelas VII–IX)</option>
                      <option value="E">Fase E (MA Kelas X)</option>
                      <option value="F">Fase F (MA Kelas XI–XII)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Tombol Cepat Tambah Paket Kelas Lengkap */}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 mr-1">
                  <Layers className="w-3 h-3" />
                  <span>Tambah paket kelas cepat:</span>
                </span>
                {(
                  [
                    { jenjang: 'MI' as const, label: 'MI (Kelas 1–6)' },
                    { jenjang: 'MTs' as const, label: 'MTs (VII–IX)' },
                    { jenjang: 'MA' as const, label: 'MA (X–XII)' },
                  ] as const
                ).map((pkg) => (
                  <button
                    key={pkg.jenjang}
                    type="button"
                    disabled={generatingPaket}
                    onClick={() => handleGeneratePaketKelas(pkg.jenjang)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{pkg.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Simpan Akun</span>
          </button>
        </form>

        {/* Plotting Mengajar Guru Mapel (Multi-Mapel & Multi-Kelas) */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-2 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Tambah Plotting Mengajar Guru Mapel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambahkan beberapa mata pelajaran sekaligus pada satu atau banyak kelas untuk guru yang sudah terdaftar.
            </p>
          </div>

          <form onSubmit={handleAssignMapel} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Pilih Guru Mata Pelajaran
              </label>
              <select
                required
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                <option value="">-- Pilih Guru Mapel --</option>
                {guruMapelUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              {guruMapelUsers.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  Tambahkan akun berstatus Guru Mata Pelajaran terlebih dahulu.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-600">
                  Pilih Kelas ({assignKelasIds.length} dipilih)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setAssignKelasIds(
                      assignKelasIds.length === kelasList.length ? [] : kelasList.map((k) => k.id)
                    )
                  }
                  className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                >
                  {assignKelasIds.length === kelasList.length ? 'Reset Kelas' : 'Pilih Semua Kelas'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {kelasList.map((k) => {
                  const checked = assignKelasIds.includes(k.id);
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setAssignKelasIds((prev) => toggleId(prev, k.id))}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        checked
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {k.nama_kelas}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-600">
                  Pilih Mata Pelajaran ({assignMapelIds.length} dipilih)
                </label>
                {assignMapelIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAssignMapelIds([])}
                    className="text-[11px] text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                  >
                    Reset Mapel
                  </button>
                )}
              </div>
              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {mapelList.map((m) => {
                  const checked = assignMapelIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setAssignMapelIds((prev) => toggleId(prev, m.id))}
                      className={`flex items-center gap-2 px-2.5 py-1.5 text-left text-xs rounded-md border transition-colors cursor-pointer ${
                        checked
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate">{m.nama_mapel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={!assignUserId || assignKelasIds.length === 0 || assignMapelIds.length === 0}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Tugaskan{' '}
              {assignMapelIds.length > 0 && assignKelasIds.length > 0
                ? `(${assignMapelIds.length} Mapel · ${assignKelasIds.length} Kelas)`
                : 'Mapel'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs font-semibold text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3">Guru</th>
                  <th className="py-2 px-3">Kelas</th>
                  <th className="py-2 px-3">Mata Pelajaran</th>
                  <th className="py-2 pl-3 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assigns.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-xs text-slate-500">
                      Belum ada penugasan mengajar guru mapel.
                    </td>
                  </tr>
                ) : (
                  assigns.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{a.name}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{a.nama_kelas}</td>
                      <td className="py-2.5 px-3 text-slate-600">{a.nama_mapel}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteAssign(a.id)}
                          title="Hapus penugasan"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Daftar Seluruh Akun */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Daftar Akun Pengguna Terdaftar</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Nama &amp; Gelar</th>
                <th className="py-3 px-4">NIP / NIY</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Kelas Perwalian / Mapel Diampu</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Memuat akun...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const guruSummary = guruSummaryMap.get(u.id);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{u.name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {u.nip || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{u.email}</td>
                      <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                        {ROLE_LABELS[u.role]}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {u.role === 'wali_kelas' ? (
                          <span className="font-medium text-slate-800">
                            Wali {u.nama_kelas || '—'}
                          </span>
                        ) : u.role === 'guru_mapel' ? (
                          guruSummary && guruSummary.mapels.length > 0 ? (
                            <div className="space-y-0.5">
                              <div className="font-medium text-slate-800">
                                {guruSummary.mapels.join(', ')}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                Kelas: {guruSummary.kelas.join(', ')} ({guruSummary.mapels.length}{' '}
                                mapel)
                              </div>
                            </div>
                          ) : (
                            <span className="text-amber-700">Belum ada mapel diampu</span>
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {u.id === currentUser.id ? (
                          <span className="text-xs text-slate-400">Akun aktif</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
