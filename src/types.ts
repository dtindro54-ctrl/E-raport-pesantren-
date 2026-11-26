export type Jenjang = 'RA' | 'MI' | 'MTs' | 'MA' | 'PESANTREN';
export type Semester = 'Ganjil' | 'Genap';
export type UserRole = 'admin' | 'wali_kelas' | 'guru_mapel' | 'musyrif';
export type Fase = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type KelompokMapel = 'B_PAI_ARAB' | 'A_UMUM' | 'D_DINIYAH';

export interface Sekolah {
  id: number;
  jenjang: Jenjang;
  nama_madrasah: string;
  npsn: string;
  nsm: string;
  alamat: string;
  kabupaten_kota: string;
  provinsi: string;
  kepala_madrasah: string;
  nip_kepala: string;
  tahun_ajaran: string;
  semester: Semester;
  tanggal_rapor: string;
  logo_url?: string;
  tampilkan_predikat_rapor?: number | boolean;
}

export interface User {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: UserRole;
  kelas_id: number | null;
  nama_kelas?: string | null;
}

export interface Kelas {
  id: number;
  nama_kelas: string;
  fase: Fase;
  wali_kelas: string;
  nip_wali: string;
  jumlah_santri?: number;
}

export interface Santri {
  id: number;
  kelas_id: number;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: 'L' | 'P';
  tempat_lahir: string;
  tanggal_lahir: string;
  kamar_asrama: string;
  nama_kelas?: string;
  fase?: Fase;
  wali_kelas?: string;
  nip_wali?: string;
}

export interface Mapel {
  id: number;
  kelompok: KelompokMapel;
  nama_mapel: string;
  urutan: number;
}

export interface GuruMapelAssign {
  id: number;
  user_id: number;
  kelas_id: number;
  mapel_id: number;
  name: string;
  nama_kelas: string;
  nama_mapel: string;
}

export interface TujuanPembelajaran {
  id: number;
  mapel_id: number;
  fase: Fase;
  urutan_atp: number;
  kode_tp: string;
  elemen_cp: string;
  deskripsi_tp: string;
}

export interface NilaiRow {
  id: number;
  santri_id: number;
  mapel_id: number;
  nilai_akhir: number;
  deskripsi_tercapai: string;
  deskripsi_bimbingan: string;
  nama_mapel?: string;
  kelompok?: KelompokMapel;
}

export interface EkskulItem {
  nama: string;
  predikat: string;
  deskripsi: string;
}

export interface NilaiPonpes {
  id?: number;
  santri_id: number;
  capaian_tahfidz: string;
  predikat_tahfidz: string;
  akhlak_asrama: string;
  ibadah_ubudiyah: string;
  sakit: number;
  izin: number;
  alpha: number;
  catatan: string;
  p5ra_tema: string;
  p5ra_judul: string;
  p5ra_nilai_rahmatan: string;
  p5ra_predikat: string;
  p5ra_catatan: string;
  pramuka_predikat?: string;
  pramuka_deskripsi?: string;
  ekskul_lainnya?: EkskulItem[];
}

export type P5raPredikat = 'MB' | 'SB' | 'BSH' | 'SAB';

export interface P5raDimensiRow {
  id?: number;
  santri_id?: number;
  dimensi: string;
  elemen: string;
  sub_elemen: string;
  nilai_rahmatan: string;
  capaian: P5raPredikat;
  deskripsi_progres: string;
  urutan: number;
}

export type KokurikulerJenis =
  | 'Projek Lintas Disiplin / P5RA'
  | 'Pembiasaan (7 Kebiasaan)'
  | 'Kokurikuler Kepesantrenan';

export interface KokurikulerKegiatanRow {
  id?: number;
  santri_id?: number;
  jenis: string;
  judul: string;
  dimensi_profil: string;
  capaian: P5raPredikat;
  deskripsi: string;
  urutan: number;
}

export interface RaporData {
  sekolah: Sekolah;
  santri: Santri;
  nilais: NilaiRow[];
  ponpes: NilaiPonpes | null;
  p5raDimensi?: P5raDimensiRow[];
  kokurikulerKegiatan?: KokurikulerKegiatanRow[];
}

export interface BootstrapResponse {
  installed: boolean;
  sekolah: Sekolah | null;
  user: User | null;
  csrfToken: string;
}

export interface ClassAverageMetric {
  kelasId: number;
  namaKelas: string;
  fase: Fase;
  rataRata: number;
  jumlahSantri: number;
  jumlahNilai: number;
  nilaiTertinggi: number;
  nilaiTerendah: number;
}

export interface SubjectAverageMetric {
  mapelId: number;
  namaMapel: string;
  kelompok: KelompokMapel;
  rataRata: number;
  jumlahDinilai: number;
}

export interface PredikatDistribution {
  A: number;
  B: number;
  C: number;
  D: number;
}

export type BroadcastTargetRole = 'all' | 'guru_mapel' | 'wali_kelas' | 'musyrif' | 'admin';
export type BroadcastPriority = 'normal' | 'penting';

export interface BroadcastMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_role: UserRole;
  target_role: BroadcastTargetRole;
  priority: BroadcastPriority;
  judul: string;
  isi: string;
  created_at: string;
  is_read: boolean;
  read_count: number;
}

export interface DashboardResponse {
  santris: Santri[];
  kelasCetak: Kelas[];
  stats: {
    totalSantri: number;
    totalKelas: number;
    totalMapel: number;
    totalNilaiTersimpan: number;
  };
  classAverages: ClassAverageMetric[];
  subjectAverages: SubjectAverageMetric[];
  predikatDistribution: PredikatDistribution;
  recentBroadcasts: BroadcastMessage[];
  unreadBroadcastCount: number;
  upcomingEvents: AcademicEvent[];
  totalAcademicEvents: number;
  topRankedSantris: SantriRankingItem[];
  rankingWeights: RankingWeights;
  notifications: DashboardNotification[];
  catatanPerkembanganWali: CatatanPerkembanganWaliItem[];
  rekapAlurNilai: SantriRekapAlurItem[];
  rekapAlurKelas: KelasRekapAlurItem[];
  monthlyAttendanceTrend?: MonthlyAttendanceTrendData | null;
  lowAttendanceAlerts?: LowAttendanceAlertSummary | null;
}

export interface LowAttendanceAlertStudent {
  santriId: number;
  nis: string;
  namaLengkap: string;
  kelasId: number;
  namaKelas: string;
  kamarAsrama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  total: number;
  persenKehadiran: number;
  severity: 'kritis' | 'penting';
}

export interface LowAttendanceAlertSummary {
  bulan: string;
  namaBulan: string;
  threshold: number;
  totalSantriTercatat: number;
  kritisCount: number;
  students: LowAttendanceAlertStudent[];
}

export interface MonthlyAttendancePoint {
  bulan: string;
  label: string;
  namaBulan: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  total: number;
  hariAktif: number;
  persenKehadiran: number | null;
}

export interface MonthlyAttendanceTrendData {
  selectedKelasId: number | null;
  namaKelas: string;
  monthsCount: number;
  points: MonthlyAttendancePoint[];
  summary: {
    totalRecords: number;
    totalHadir: number;
    totalSakit: number;
    totalIzin: number;
    totalAlpha: number;
    activeMonthsCount: number;
    rataPersenKehadiran: number | null;
    deltaBulanTerakhir: number | null;
    bulanTertinggi: { namaBulan: string; persenKehadiran: number } | null;
    bulanTerendah: { namaBulan: string; persenKehadiran: number } | null;
  };
}

export type AuditCategory =
  | 'keamanan'
  | 'nilai'
  | 'akun'
  | 'data_sinkron'
  | 'komunikasi'
  | 'sistem';

export type AuditSeverity = 'info' | 'penting' | 'kritis';

export interface ActivityLogItem {
  id: number;
  user_id: number | null;
  actor_name: string;
  actor_role: UserRole | 'system';
  action: string;
  category: AuditCategory;
  severity: AuditSeverity;
  target_entity: string;
  detail: string;
  ip_address: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ActivityLogsResponse {
  logs: ActivityLogItem[];
  total: number;
  limit: number;
  offset: number;
  summary: {
    totalAll: number;
    todayCount: number;
    nilaiChangesCount: number;
    akunChangesCount: number;
    keamananAlertsCount: number;
    sinkronCount: number;
  };
  actors: {
    user_id: number | null;
    actor_name: string;
    actor_role: string;
  }[];
}

export type PresensiStatus = 'H' | 'S' | 'I' | 'A';
export type PresensiMetode = 'qr' | 'manual';

export interface PresensiSession {
  id: number;
  token: string;
  short_code: string;
  kelas_id: number;
  nama_kelas?: string;
  tanggal: string;
  sesi: string;
  created_by: number;
  creator_name?: string;
  expires_at: number;
  is_active: number;
  created_at: string;
  scan_count?: number;
}

export interface PresensiRecord {
  id?: number;
  kelas_id: number;
  santri_id: number;
  tanggal: string;
  sesi: string;
  status: PresensiStatus;
  metode: PresensiMetode;
  session_id?: number | null;
  keterangan: string;
  recorded_at?: string;
}

export interface PresensiHarianResponse {
  kelasList: Kelas[];
  selectedKelasId: number;
  tanggal: string;
  sesi: string;
  activeSession: PresensiSession | null;
  santris: Santri[];
  recordsMap: Record<number, PresensiRecord>;
  summary: {
    totalSantri: number;
    hadir: number;
    hadirQr: number;
    sakit: number;
    izin: number;
    alpha: number;
    belumTercatat: number;
  };
  recentSessions: PresensiSession[];
}

export interface PublicPresensiSessionResponse {
  sekolah: {
    nama_madrasah: string;
    jenjang: string;
    tahun_ajaran: string;
    semester: string;
  };
  session: {
    id: number;
    token: string;
    short_code: string;
    kelas_id: number;
    nama_kelas: string;
    fase: string;
    wali_kelas: string;
    tanggal: string;
    sesi: string;
    expires_at: number;
    is_active: number;
  };
  expired: boolean;
  santris: {
    id: number;
    nis: string;
    nama_lengkap: string;
    kamar_asrama: string;
    status: PresensiStatus | null;
    metode: PresensiMetode | null;
    recorded_at: string | null;
  }[];
}

export type AcademicEventCategory = 'ujian' | 'libur' | 'kegiatan_pondok' | 'rapor' | 'rapat';

export interface AcademicEvent {
  id: number;
  judul: string;
  kategori: AcademicEventCategory;
  tanggal_mulai: string;
  tanggal_selesai: string;
  lokasi: string;
  sasaran: string;
  deskripsi: string;
  created_by: number | null;
  creator_name?: string;
  created_at: string;
}

export interface KalenderAkademikResponse {
  events: AcademicEvent[];
  summary: {
    total: number;
    ujian: number;
    libur: number;
    kegiatan_pondok: number;
    rapor: number;
    rapat?: number;
    upcomingCount: number;
  };
}

export type NotificationType =
  | 'kehadiran_rendah'
  | 'batas_nilai'
  | 'rapat_guru'
  | 'ujian'
  | 'pengumuman';
export type NotificationUrgency = 'kritis' | 'penting' | 'info';

export interface DashboardNotification {
  id: string;
  type: NotificationType;
  urgency: NotificationUrgency;
  title: string;
  message: string;
  dateStart: string;
  dateEnd: string;
  daysRemaining: number;
  countdownLabel: string;
  lokasi?: string;
  actionLabel: string;
  actionPage: string;
  broadcastId?: number;
  metaText?: string;
}

export interface RankingWeights {
  bobotAkademik: number;
  bobotKepesantrenan: number;
}

export interface PromotionCriteria {
  minRataRata: number;
  minKehadiranPersen: number;
  hariEfektif: number;
  maksAlpha: number;
}

export type StatusKenaikanKelas =
  | 'Naik Kelas'
  | 'Pertimbangan Dewan Guru'
  | 'Tidak Naik Kelas'
  | 'Belum Dinilai';

export type RankingKelengkapan = 'lengkap' | 'parsial' | 'belum_dinilai';
export type KategoriPrestasi =
  | 'Santri Teladan'
  | 'Berprestasi'
  | 'Baik'
  | 'Perlu Pembinaan'
  | 'Belum Dinilai';

export interface SantriRankingItem {
  santriId: number;
  kelasId: number;
  nis: string;
  nisn: string;
  namaLengkap: string;
  namaKelas: string;
  fase: Fase;
  waliKelas: string;
  kamarAsrama: string;
  peringkatUmum: number;
  peringkatKelas: number;
  skorAkademik: number;
  totalNilaiAkademik: number;
  jumlahMapelDinilai: number;
  nilaiTertinggiMapel: string;
  nilaiTertinggiSkor: number;
  rataPaiArab: number | null;
  rataUmum: number | null;
  rataDiniyah: number | null;
  skorKepesantrenan: number;
  skorTahfidz: number;
  skorAkhlak: number;
  skorUbudiyah: number;
  skorP5ra: number;
  penaltiAbsensi: number;
  capaianTahfidz: string;
  predikatTahfidz: string;
  akhlakAsrama: string;
  ibadahUbudiyah: string;
  p5raPredikat: string;
  jumlahDimensiP5ra: number;
  sakit: number;
  izin: number;
  alpha: number;
  persenKehadiran: number;
  sumberKehadiran: string;
  presensiTotalSesi: number;
  presensiHadirCount: number;
  statusKenaikan: StatusKenaikanKelas;
  memenuhiNilai: boolean;
  memenuhiKehadiran: boolean;
  memenuhiAlpha: boolean;
  alasanKenaikan: string[];
  skorGabungan: number;
  statusKelengkapan: RankingKelengkapan;
  kategoriPrestasi: KategoriPrestasi;
}

export interface RankingSummary {
  totalSantri: number;
  dinilaiLengkap: number;
  santriTeladan: number;
  santriBerprestasi: number;
  rataRataGabungan: number;
  rataRataAkademik: number;
  rataRataKepesantrenan: number;
  naikKelasCount: number;
  pertimbanganCount: number;
  tidakNaikCount: number;
}

export interface RankingResponse {
  weights: RankingWeights;
  promotionCriteria: PromotionCriteria;
  kelasList: Kelas[];
  selectedKelasId: number;
  rankings: SantriRankingItem[];
  summary: RankingSummary;
}

export type KategoriPerkembanganWali =
  | 'Sangat Baik'
  | 'Baik'
  | 'Perlu Penguatan'
  | 'Perlu Pendampingan'
  | 'Belum Dinilai';

export interface CatatanPerkembanganWaliItem {
  santriId: number;
  kelasId: number;
  nis: string;
  namaLengkap: string;
  namaKelas: string;
  fase: Fase;
  kamarAsrama: string;
  totalNilai: number;
  jumlahMapel: number;
  rataRata: number;
  mapelTertinggi: string;
  nilaiTertinggi: number;
  mapelTerendah: string;
  nilaiTerendah: number;
  kategoriPerkembangan: KategoriPerkembanganWali;
  poinObservasi: string;
  catatanOtomatis: string;
  catatanRaporTersimpan: string;
  isSyncedToRapor: boolean;
}

export type RaporSubmissionStatus =
  | 'belum_dikirim'
  | 'diverifikasi_wali'
  | 'dikirim_ke_admin'
  | 'terverifikasi_admin';

export interface SantriMapelScoreItem {
  mapelId: number;
  namaMapel: string;
  kelompok: KelompokMapel;
  nilaiAkhir: number | null;
}

export interface SantriRekapAlurItem {
  santriId: number;
  kelasId: number;
  nis: string;
  nisn: string;
  namaLengkap: string;
  namaKelas: string;
  fase: Fase;
  kamarAsrama: string;
  targetMapelCount: number;
  filledMapelCount: number;
  missingMapels: string[];
  mapelScores: SantriMapelScoreItem[];
  rataRata: number | null;
  ponpesLengkap: boolean;
  tahfidz: string;
  pramukaPredikat: string;
  pramukaDeskripsi: string;
  sakit: number;
  izin: number;
  alpha: number;
  catatanWali: string;
  p5raPredikat: string;
  isMapelLengkap: boolean;
  isLengkap: boolean;
  submissionStatus: RaporSubmissionStatus;
  waliVerifiedByName: string;
  waliVerifiedAt: string | null;
  submittedByName: string;
  submittedAt: string | null;
  verifiedByName: string;
  verifiedAt: string | null;
  catatanAdmin: string;
}

export interface KelasRekapAlurItem {
  kelasId: number;
  namaKelas: string;
  fase: Fase;
  waliKelas: string;
  totalSantri: number;
  targetMapelCount: number;
  santriMapelLengkapCount: number;
  santriLengkapCount: number;
  santriWaliVerifiedCount: number;
  santriSubmittedCount: number;
  santriVerifiedCount: number;
  allMapelLengkap: boolean;
  allWaliVerified: boolean;
  allSubmitted: boolean;
  allVerified: boolean;
  lastSubmittedAt: string | null;
}




