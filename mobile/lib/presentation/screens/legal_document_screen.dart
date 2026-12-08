import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';

/// Legal document categories bundled offline inside the POS app.
enum LegalDocumentType { terms, privacy }

/// Offline-safe in-app reader for Chryspar's Terms of Service and Privacy Policy.
class LegalDocumentScreen extends StatelessWidget {
  const LegalDocumentScreen({
    super.key,
    this.initialType = LegalDocumentType.privacy,
  });

  final LegalDocumentType initialType;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      initialIndex: initialType == LegalDocumentType.terms ? 0 : 1,
      child: Scaffold(
        backgroundColor: AppTheme.canvas,
        appBar: AppBar(
          backgroundColor: AppTheme.ink,
          foregroundColor: Colors.white,
          elevation: 0,
          title: Text(
            'Dokumen Legal Chryspar',
            style: AppTheme.sectionTitle.copyWith(color: Colors.white),
          ),
          bottom: const TabBar(
            indicatorColor: AppTheme.emeraldLight,
            indicatorWeight: 3,
            labelColor: Colors.white,
            unselectedLabelColor: AppTheme.inkSubtle,
            tabs: [
              Tab(text: 'Syarat & Ketentuan'),
              Tab(text: 'Kebijakan Privasi'),
            ],
          ),
        ),
        body: const TabBarView(
          children: [
            _LegalTabBody(sections: _termsSections, isPrivacy: false),
            _LegalTabBody(sections: _privacySections, isPrivacy: true),
          ],
        ),
      ),
    );
  }
}

class _LegalSectionData {
  const _LegalSectionData({required this.title, required this.paragraphs});

  final String title;
  final List<String> paragraphs;
}

class _LegalTabBody extends StatelessWidget {
  const _LegalTabBody({required this.sections, required this.isPrivacy});

  final List<_LegalSectionData> sections;
  final bool isPrivacy;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: AppTheme.card(
            color: AppTheme.successSoft,
            borderColor: AppTheme.success.withValues(alpha: 0.25),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                isPrivacy ? Icons.privacy_tip_outlined : Icons.description_outlined,
                color: AppTheme.success,
                size: 20,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isPrivacy ? 'Kebijakan Privasi Chryspar' : 'Syarat & Ketentuan Layanan Chryspar',
                      style: AppTheme.row.copyWith(color: AppTheme.ink),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Tersedia offline • Diperbarui Desember 2026',
                      style: AppTheme.meta,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        ...sections.map(
          (section) => Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: AppTheme.card(),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(section.title, style: AppTheme.sectionTitle),
                  const SizedBox(height: 8),
                  ...section.paragraphs.map(
                    (p) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(
                        p,
                        style: AppTheme.body.copyWith(color: AppTheme.ink),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

const List<_LegalSectionData> _privacySections = [
  _LegalSectionData(
    title: '1. Data yang Kami Kumpulkan',
    paragraphs: [
      '• Akun & Autentikasi: Nama lengkap, alamat email, Firebase UID, peran pengguna (Owner, Manager, Cashier), status verifikasi TOTP MFA, serta PIN kasir yang di-hash menggunakan Argon2id.',
      '• Bisnis & Transaksi: Identitas perusahaan (Company), gerai/outlet (Store), katalog produk & kategori, riwayat shift kasir, serta catatan pesanan dan transaksi penjualan (Orders).',
      '• Pengidentifikasi Perangkat: Header X-Device-Fingerprint digunakan untuk mengikat perangkat POS ke gerai tertentu (device binding) dan menjaga keamanan terminal.',
    ],
  ),
  _LegalSectionData(
    title: '2. Izin Aplikasi & Penyimpanan Lokal',
    paragraphs: [
      '• Kamera (CAMERA): Digunakan secara ketat hanya untuk memindai barcode/QR produk saat transaksi atau memindai QR Code saat pairing perangkat POS. Tidak ada perekaman video atau unggah gambar kamera tanpa interaksi pengguna.',
      '• Penyimpanan Lokal Offline: Menggunakan Drift (SQLite) untuk menyimpan katalog, shift, dan antrean transaksi secara offline-first, serta flutter_secure_storage untuk menyimpan token perangkat dan kredensial sesi secara terenkripsi.',
    ],
  ),
  _LegalSectionData(
    title: '3. Pemroses Data Pihak Ketiga',
    paragraphs: [
      '• Firebase Authentication (Google): Autentikasi pengguna (Email/Password & Google Sign-In) serta manajemen token sesi.',
      '• Supabase (PostgreSQL & Storage): Basis data relasional multi-tenant terisolasi serta penyimpanan aset gambar produk.',
      '• Vercel: Hosting aplikasi web Back-Office CMS.',
    ],
  ),
  _LegalSectionData(
    title: '4. Penghapusan Akun & Data',
    paragraphs: [
      'Pemilik akun (Owner) atau pengguna berhak mengajukan penghapusan akun dan data sesuai ketentuan Google Play Store Data Safety.',
      'Kirim email ke privacy@chryspar.com dari email akun terdaftar dengan subjek "Permintaan Penghapusan Akun & Data" beserta nama lengkap dan nama perusahaan/gerai. Permintaan diproses maksimal 14 hari kerja (kecuali data yang wajib disimpan sesuai ketentuan hukum/perpajakan).',
    ],
  ),
];

const List<_LegalSectionData> _termsSections = [
  _LegalSectionData(
    title: '1. Penerimaan Ketentuan',
    paragraphs: [
      'Dengan mendaftar, masuk, atau memasangkan perangkat POS ke Chryspar, Anda menyetujui Syarat & Ketentuan ini serta Kebijakan Privasi Chryspar.',
    ],
  ),
  _LegalSectionData(
    title: '2. Ruang Lingkup Layanan',
    paragraphs: [
      'Chryspar menyediakan layanan SaaS Point of Sale multi-tenant berupa Web Back-Office CMS dan Aplikasi POS Mobile offline-first untuk pencatatan transaksi, pengelolaan produk, shift kasir, dan pelaporan penjualan.',
    ],
  ),
  _LegalSectionData(
    title: '3. Keamanan Akun & Tanggung Jawab Tenant',
    paragraphs: [
      'Pemilik usaha (Owner) bertanggung jawab atas kerahasiaan kredensial, aktivasi TOTP MFA, kode pairing perangkat, dan pengelolaan hak akses staf (Manager & Cashier).',
      'Setiap staf wajib menjaga kerahasiaan PIN masing-masing. Segera cabut akses perangkat melalui Web CMS bila perangkat hilang atau diduga disalahgunakan.',
    ],
  ),
  _LegalSectionData(
    title: '4. Penggunaan yang Diperbolehkan & Mode Offline',
    paragraphs: [
      'Layanan hanya boleh digunakan untuk operasional usaha yang sah. Dilarang melakukan rekayasa balik atau mencoba menembus isolasi antar-tenant.',
      'Transaksi yang dicatat dalam mode offline disimpan secara lokal dan wajib disinkronkan dengan menghubungkan perangkat ke internet secara berkala.',
    ],
  ),
  _LegalSectionData(
    title: '5. Batasan Tanggung Jawab & Hukum Berlaku',
    paragraphs: [
      'Layanan disediakan sebagaimana adanya ("as is"). Ketentuan ini diatur berdasarkan hukum Republik Indonesia. Untuk bantuan hubungi support@chryspar.com.',
    ],
  ),
];
