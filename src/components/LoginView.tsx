import React, { useState } from 'react';
import { apiFetch, setSessionTokens } from '../lib/api';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import type { Sekolah, User } from '../types';

interface LoginViewProps {
  sekolah: Sekolah;
  initialMessage?: string;
  onSuccess: (user: User) => void;
  onBackHome: () => void;
}

export default function LoginView({
  sekolah,
  initialMessage,
  onSuccess,
  onBackHome,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        user: User;
        sessionToken: string;
        csrfToken: string;
      }>('/api/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSessionTokens(res.sessionToken, res.csrfToken);
      onSuccess(res.user);
    } catch (err: any) {
      setError(err?.message || 'Email atau password salah!');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-emerald-950 text-white rounded-t-xl px-7 py-6 border border-emerald-900">
          <div className="text-xs font-medium text-emerald-300">
            e-Rapor 2025.2 · Terpadu Pondok Pesantren
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-balance">
            {sekolah.nama_madrasah}
          </h1>
          <div className="mt-1.5 text-xs text-emerald-200/90 font-mono tabular-nums">
            NPSN {sekolah.npsn} · TA {sekolah.tahun_ajaran} ({sekolah.semester})
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border-x border-b border-slate-200 rounded-b-xl px-7 py-7 space-y-5"
        >
          {initialMessage && !error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{initialMessage}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Email Pengguna
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="admin@sekolah.sch.id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Kata Sandi (Password)
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? 'Memeriksa Akun...' : 'Masuk ke Aplikasi'}</span>
          </button>

          <div className="pt-2 text-center border-t border-slate-100">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke halaman depan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
