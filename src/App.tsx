import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Mic,
  QrCode,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, clearSessionTokens, setCsrfToken } from './lib/api';
import {
  applyThemePreference,
  getStoredThemePreference,
  subscribeSystemThemeChange,
  type ThemePreference,
} from './lib/theme';
import ThemeSwitcher from './components/ThemeSwitcher';
import InstallWizard from './components/InstallWizard';
import PublicHome from './components/PublicHome';
import LoginView from './components/LoginView';
import RaporPrintView from './components/RaporPrintView';
import DashboardModule from './components/DashboardModule';
import UsersModule from './components/UsersModule';
import KelasModule from './components/KelasModule';
import TpModule from './components/TpModule';
import InputNilaiModule from './components/InputNilaiModule';
import PonpesWaliModule from './components/PonpesWaliModule';
import PengaturanModule from './components/PengaturanModule';
import BroadcastPesanModule from './components/BroadcastPesanModule';
import LogAktivitasModule from './components/LogAktivitasModule';
import PresensiHarianModule from './components/PresensiHarianModule';
import PresensiQrCheckinView from './components/PresensiQrCheckinView';
import KalenderAkademikModule from './components/KalenderAkademikModule';
import RankingSantriModule from './components/RankingSantriModule';
import AdminPemeriksaanModule from './components/AdminPemeriksaanModule';
import VoiceAssistantPanel from './components/VoiceAssistantPanel';
import type { BootstrapResponse, Fase, Sekolah, User } from './types';

type ActivePage =
  | 'dashboard'
  | 'ranking'
  | 'broadcast'
  | 'kalender'
  | 'users'
  | 'kelas'
  | 'tp'
  | 'input_nilai'
  | 'ponpes_wali'
  | 'presensi_harian'
  | 'pemeriksaan_admin'
  | 'pengaturan'
  | 'log_aktivitas';

const PAGE_TITLES: Record<ActivePage, string> = {
  dashboard: 'Dashboard & Cetak Rapor',
  ranking: 'Ranking & Santri Berprestasi',
  broadcast: 'Pengumuman & Pesan',
  kalender: 'Kalender Akademik',
  users: 'Akun Guru & Wali Kelas',
  kelas: 'Data Kelas & Import Santri',
  tp: 'Bank CP, ATP & TP',
  input_nilai: 'Input Nilai Berbasis TP',
  ponpes_wali: 'Modul Wali Kelas & Kepesantrenan',
  presensi_harian: 'Absensi Digital & QR',
  pemeriksaan_admin: 'Pemeriksaan Akhir & Cetak Massal',
  pengaturan: 'Profil Sekolah & Backup',
  log_aktivitas: 'Log Aktivitas & Audit',
};

export default function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [sekolah, setSekolah] = useState<Sekolah | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const [publicView, setPublicView] = useState<'home' | 'login'>('home');
  const [loginNotice, setLoginNotice] = useState('');
  const [page, setPage] = useState<ActivePage>('dashboard');
  const [tpShortcut, setTpShortcut] = useState<{ mapelId?: number; fase?: Fase }>({});
  const [printState, setPrintState] = useState<{ mode: 'santri' | 'kelas'; id: number } | null>(
    null
  );
  const [flash, setFlash] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [unreadBroadcasts, setUnreadBroadcasts] = useState(0);
  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [publicPresensiToken, setPublicPresensiToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('presensi')?.trim() || '';
  });

  useEffect(() => {
    applyThemePreference(themePref);
    if (themePref !== 'auto') return;
    return subscribeSystemThemeChange(() => {
      applyThemePreference('auto');
    });
  }, [themePref]);

  const showFlash = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setFlash({ msg, type });
  }, []);

  const bootstrap = useCallback(async () => {
    setBootLoading(true);
    try {
      const res = await apiFetch<BootstrapResponse>('/api/bootstrap');
      setInstalled(res.installed);
      setSekolah(res.sekolah);
      setUser(res.user);
      if (res.csrfToken) setCsrfToken(res.csrfToken);
    } catch {
      // keep safe state
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(timer);
  }, [flash]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearSessionTokens();
    setUser(null);
    setUnreadBroadcasts(0);
    setPrintState(null);
    setPublicView('login');
    setLoginNotice('Anda telah keluar dari aplikasi.');
  };

  // 0. Halaman Scan QR Presensi Publik (?presensi=<token>) — dapat diakses langsung tanpa login guru
  if (publicPresensiToken) {
    return (
      <PresensiQrCheckinView
        token={publicPresensiToken}
        onExit={() => {
          setPublicPresensiToken('');
          if (typeof window !== 'undefined') {
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, '', cleanUrl);
          }
        }}
      />
    );
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">
          Memuat sistem e-Rapor 2025.2 Terpadu Pondok Pesantren...
        </div>
      </div>
    );
  }

  // 1. Belum terinstal -> Wizard Instalasi
  if (!installed || !sekolah) {
    return (
      <InstallWizard
        onInstalled={async (msg) => {
          setLoginNotice(msg);
          setPublicView('login');
          await bootstrap();
        }}
      />
    );
  }

  // 2. Sudah terinstal tapi belum login -> Halaman Depan atau Login
  if (!user) {
    if (publicView === 'login') {
      return (
        <LoginView
          sekolah={sekolah}
          initialMessage={loginNotice}
          onSuccess={async (loggedInUser) => {
            setUser(loggedInUser);
            setPage('dashboard');
            setLoginNotice('');
            await bootstrap();
          }}
          onBackHome={() => setPublicView('home')}
        />
      );
    }
    return <PublicHome sekolah={sekolah} onGoLogin={() => setPublicView('login')} />;
  }

  // 3. Mode Pratinjau & Cetak Rapor A4 Fullscreen
  if (printState) {
    return (
      <RaporPrintView
        mode={printState.mode}
        targetId={printState.id}
        onClose={() => setPrintState(null)}
      />
    );
  }

  // 4. Dashboard & Modul Terproteksi
  const navTo = (target: ActivePage) => {
    setPage(target);
    setMobileMenuOpen(false);
    setFlash(null);
  };

  const navButtonClass = (active: boolean) =>
    `w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap cursor-pointer ${
      active
        ? 'bg-emerald-700 text-white font-semibold'
        : 'text-emerald-100 hover:bg-emerald-900/70 hover:text-white font-medium'
    }`;

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-emerald-900">
        <div className="flex items-center gap-3">
          {sekolah.logo_url && (
            <div className="logo-white-badge w-10 h-10 rounded-lg bg-white/95 p-1 flex items-center justify-center shrink-0">
              <img
                src={sekolah.logo_url}
                alt={`Logo ${sekolah.nama_madrasah}`}
                className="w-full h-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display text-lg font-bold tracking-tight text-white leading-tight">
              e-Rapor 2025.2
            </div>
            <div className="text-xs text-emerald-200 mt-0.5 leading-snug truncate">
              {sekolah.nama_madrasah}
            </div>
            <div className="text-[11px] font-mono text-emerald-300/90 mt-0.5 tabular-nums">
              NPSN {sekolah.npsn}
            </div>
          </div>
        </div>
      </div>

      <nav className="p-3.5 flex-1 space-y-1 overflow-y-auto">
        <button
          type="button"
          onClick={() => navTo('dashboard')}
          className={navButtonClass(page === 'dashboard')}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span className="truncate">Dashboard &amp; Cetak Rapor</span>
        </button>

        <button
          type="button"
          onClick={() => navTo('ranking')}
          className={navButtonClass(page === 'ranking')}
        >
          <Trophy className="w-4 h-4 shrink-0" />
          <span className="truncate">Ranking Santri</span>
        </button>

        {user.role === 'admin' && (
          <>
            <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-emerald-300/80">
              Master Data Admin
            </div>
            <button
              type="button"
              onClick={() => navTo('pemeriksaan_admin')}
              className={navButtonClass(page === 'pemeriksaan_admin')}
            >
              <FileCheck2 className="w-4 h-4 shrink-0" />
              <span className="truncate">Pemeriksaan Akhir &amp; Cetak</span>
            </button>
            <button
              type="button"
              onClick={() => navTo('users')}
              className={navButtonClass(page === 'users')}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">Akun Guru &amp; Wali Kelas</span>
            </button>
            <button
              type="button"
              onClick={() => navTo('kelas')}
              className={navButtonClass(page === 'kelas')}
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span className="truncate">Data Kelas &amp; Import Santri</span>
            </button>
            <button
              type="button"
              onClick={() => navTo('pengaturan')}
              className={navButtonClass(page === 'pengaturan')}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="truncate">Profil Sekolah &amp; Backup</span>
            </button>
            <button
              type="button"
              onClick={() => navTo('log_aktivitas')}
              className={navButtonClass(page === 'log_aktivitas')}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Log Aktivitas &amp; Audit</span>
            </button>
          </>
        )}

        {(user.role === 'admin' || user.role === 'guru_mapel') && (
          <>
            <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-emerald-300/80">
              Kurikulum &amp; Penilaian
            </div>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  setTpShortcut({});
                  navTo('tp');
                }}
                className={navButtonClass(page === 'tp')}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">Bank CP, ATP &amp; TP</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navTo('input_nilai')}
              className={navButtonClass(page === 'input_nilai')}
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Input Nilai Berbasis TP</span>
            </button>
          </>
        )}

        {(user.role === 'admin' || user.role === 'wali_kelas' || user.role === 'guru_mapel') && (
          <>
            <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-emerald-300/80">
              Presensi &amp; Kepesantrenan
            </div>
            <button
              type="button"
              onClick={() => navTo('presensi_harian')}
              className={navButtonClass(page === 'presensi_harian')}
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="truncate">Absensi Digital &amp; QR</span>
            </button>
            {(user.role === 'admin' || user.role === 'wali_kelas') && (
              <button
                type="button"
                onClick={() => navTo('ponpes_wali')}
                className={navButtonClass(page === 'ponpes_wali')}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">Modul Wali Kelas &amp; Ponpes</span>
              </button>
            )}
          </>
        )}

        <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-emerald-300/80">
          Komunikasi &amp; Agenda
        </div>
        <button
          type="button"
          onClick={() => navTo('broadcast')}
          className={navButtonClass(page === 'broadcast')}
        >
          <Megaphone className="w-4 h-4 shrink-0" />
          <span className="truncate flex-1 text-left">Pengumuman &amp; Pesan</span>
          {unreadBroadcasts > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-amber-300 shrink-0">
              {unreadBroadcasts}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => navTo('kalender')}
          className={navButtonClass(page === 'kalender')}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span className="truncate">Kalender Akademik</span>
        </button>
      </nav>

      <div className="p-4 border-t border-emerald-900 space-y-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-white truncate">{user.name}</div>
          <div className="text-xs text-emerald-300 capitalize">
            {user.role.replace('_', ' ')}
            {user.nama_kelas ? ` · ${user.nama_kelas}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar (Logout)</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-emerald-950 text-white sticky top-0 h-screen">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 bg-emerald-950 text-white h-full shadow-xl">{renderSidebarNav()}</div>
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/50 cursor-pointer"
          />
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Buka navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline truncate">{sekolah.nama_madrasah}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{PAGE_TITLES[page]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span className="hidden xl:inline text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
              TA {sekolah.tahun_ajaran} · {sekolah.semester}
            </span>
            <ThemeSwitcher preference={themePref} onChange={setThemePref} compact />
            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Asisten Suara</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {flash && (
            <div
              className={`flex items-start justify-between gap-3 p-4 rounded-xl border text-sm ${
                flash.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {flash.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                )}
                <span>{flash.msg}</span>
              </div>
              <button
                type="button"
                onClick={() => setFlash(null)}
                aria-label="Tutup pesan"
                className="text-current opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {page === 'dashboard' && (
            <DashboardModule
              sekolah={sekolah}
              user={user}
              onPrintSantri={(id) => setPrintState({ mode: 'santri', id })}
              onPrintKelas={(id) => setPrintState({ mode: 'kelas', id })}
              onNavigate={(p) => navTo(p as ActivePage)}
              onOpenVoiceAssistant={() => setVoiceOpen(true)}
              onUnreadBroadcastChange={setUnreadBroadcasts}
              onSekolahUpdated={(updated) => setSekolah(updated)}
              onFlash={showFlash}
            />
          )}

          {page === 'ranking' && (
            <RankingSantriModule
              sekolah={sekolah}
              user={user}
              onPrintSantri={(id) => setPrintState({ mode: 'santri', id })}
              onNavigate={(p) => navTo(p as ActivePage)}
              onFlash={showFlash}
            />
          )}

          {page === 'broadcast' && (
            <BroadcastPesanModule
              user={user}
              onFlash={showFlash}
              onUnreadChange={setUnreadBroadcasts}
            />
          )}

          {page === 'kalender' && (
            <KalenderAkademikModule sekolah={sekolah} user={user} onFlash={showFlash} />
          )}

          {page === 'users' && user.role === 'admin' && (
            <UsersModule currentUser={user} onFlash={showFlash} />
          )}

          {page === 'kelas' && user.role === 'admin' && <KelasModule onFlash={showFlash} />}

          {page === 'tp' && user.role === 'admin' && (
            <TpModule
              initialMapelId={tpShortcut.mapelId}
              initialFase={tpShortcut.fase}
              onFlash={showFlash}
            />
          )}

          {page === 'input_nilai' && (user.role === 'admin' || user.role === 'guru_mapel') && (
            <InputNilaiModule
              user={user}
              sekolah={sekolah}
              onGoTp={(mapelId, fase) => {
                setTpShortcut({ mapelId, fase });
                navTo('tp');
              }}
              onFlash={showFlash}
            />
          )}

          {page === 'presensi_harian' &&
            (user.role === 'admin' ||
              user.role === 'wali_kelas' ||
              user.role === 'guru_mapel') && (
              <PresensiHarianModule sekolah={sekolah} user={user} onFlash={showFlash} />
            )}

          {page === 'ponpes_wali' && (user.role === 'admin' || user.role === 'wali_kelas') && (
            <PonpesWaliModule onFlash={showFlash} />
          )}

          {page === 'pemeriksaan_admin' && user.role === 'admin' && (
            <AdminPemeriksaanModule
              sekolah={sekolah}
              onPrintSantri={(id) => setPrintState({ mode: 'santri', id })}
              onPrintKelas={(id) => setPrintState({ mode: 'kelas', id })}
              onFlash={showFlash}
            />
          )}

          {page === 'pengaturan' && user.role === 'admin' && (
            <PengaturanModule
              sekolah={sekolah}
              themePreference={themePref}
              onThemePreferenceChange={setThemePref}
              onUpdated={(updated) => setSekolah(updated)}
              onFlash={showFlash}
            />
          )}

          {page === 'log_aktivitas' && user.role === 'admin' && (
            <LogAktivitasModule onFlash={showFlash} />
          )}
        </main>
      </div>

      <VoiceAssistantPanel
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        schoolName={sekolah.nama_madrasah}
      />
    </div>
  );
}
