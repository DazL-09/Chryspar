import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Database, Camera, Server, Trash2 } from 'lucide-react';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-white font-extrabold text-lg">
              C
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Chryspar</h1>
              <p className="text-xs text-slate-400">Kebijakan Privasi</p>
            </div>
          </div>
          <div className="flex items-center space-x-4 text-sm">
            <Link
              to="/terms"
              className="text-slate-300 hover:text-white transition-colors"
            >
              Syarat &amp; Ketentuan
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Login</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-10 space-y-8">
          <div className="border-b border-slate-100 pb-6">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mb-3">
              <Shield className="w-3.5 h-3.5" />
              <span>Dokumen Resmi Privasi &amp; Keamanan Data</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Kebijakan Privasi Chryspar
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Terakhir diperbarui: Desember 2026 &bull; Berlaku untuk Web Back-Office CMS dan Aplikasi POS Mobile Chryspar.
            </p>
          </div>

          <section className="space-y-3">
            <p className="text-sm leading-relaxed text-slate-600">
              Chryspar berkomitmen melindungi privasi dan keamanan data setiap pemilik usaha, manajer, kasir, serta pelanggan yang diproses melalui platform Point of Sale (POS) multi-tenant kami. Kebijakan Privasi ini menjelaskan data apa yang kami kumpulkan, bagaimana kami menggunakannya, izin perangkat yang diperlukan, pemroses pihak ketiga, serta hak Anda terkait penghapusan data.
            </p>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Database className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">1. Data yang Kami Kumpulkan</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-1">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">a. Data Akun &amp; Autentikasi</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Nama lengkap, alamat email, Firebase UID, peran pengguna (Owner, Manager, Cashier), status verifikasi MFA/TOTP, serta PIN akses kasir yang disimpan dalam bentuk hash kriptografis <code className="px-1.5 py-0.5 rounded bg-slate-200/70 text-xs font-mono">Argon2id</code> (tidak pernah disimpan dalam teks biasa).
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">b. Data Bisnis &amp; Transaksi</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Identitas perusahaan (Company), data gerai/outlet (Store), katalog produk &amp; kategori, riwayat shift kasir (pembukaan/penutupan kas), catatan pesanan &amp; transaksi penjualan (Orders), metode pembayaran, serta log audit operasional yang terisolasi per tenant.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">c. Pengidentifikasi Perangkat (Device Identifier)</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Pengidentifikasi perangkat unik melalui header <code className="px-1.5 py-0.5 rounded bg-slate-200/70 text-xs font-mono">X-Device-Fingerprint</code> untuk mengikat perangkat kasir ke gerai tertentu (POS device binding), mencegah akses tidak sah, dan menjaga integritas sinkronisasi offline.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Camera className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">2. Izin Perangkat &amp; Penyimpanan Lokal</h3>
            </div>
            <ul className="space-y-3 text-sm text-slate-600 leading-relaxed list-disc pl-5">
              <li>
                <span className="font-semibold text-slate-800">Izin Kamera (CAMERA):</span> Digunakan secara ketat hanya untuk memindai barcode/QR produk saat transaksi atau memindai QR Code saat proses pairing perangkat POS. Chryspar tidak merekam video atau mengunggah gambar dari kamera secara diam-diam.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Penyimpanan Lokal Offline:</span> Aplikasi mobile menggunakan basis data lokal <code className="px-1.5 py-0.5 rounded bg-slate-200/70 text-xs font-mono">Drift</code> (SQLite) untuk mendukung operasional kasir secara offline-first (katalog, shift, dan antrean transaksi sebelum sinkronisasi), serta <code className="px-1.5 py-0.5 rounded bg-slate-200/70 text-xs font-mono">flutter_secure_storage</code> untuk menyimpan token perangkat dan kredensial sesi secara terenkripsi di perangkat.
              </li>
            </ul>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Server className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">3. Pemroses Data Pihak Ketiga</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Untuk menyediakan layanan yang andal dan aman, Chryspar bekerja sama dengan penyedia infrastruktur terpercaya berikut:
            </p>
            <ul className="space-y-2 text-sm text-slate-600 leading-relaxed list-disc pl-5">
              <li>
                <span className="font-semibold text-slate-800">Firebase Authentication (Google):</span> Mengelola autentikasi akun (Email/Password dan Google Sign-In) serta penerbitan token sesi.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Supabase (PostgreSQL &amp; Storage):</span> Menyimpan basis data relasional bisnis secara terisolasi per tenant serta aset gambar produk.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Vercel:</span> Menyediakan hosting dan pengiriman konten aplikasi web Back-Office CMS.
              </li>
            </ul>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Trash2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">4. Permintaan Penghapusan Akun &amp; Data</h3>
            </div>
            <div className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-sm text-slate-700 leading-relaxed">
              <p>
                Pemilik akun (Owner) atau pengguna berhak mengajukan penghapusan akun beserta data pribadi dan data bisnis yang tersimpan di sistem Chryspar (sesuai standar Google Play Store Data Safety).
              </p>
              <p className="font-semibold text-slate-900">Cara Mengajukan Penghapusan:</p>
              <ol className="list-decimal pl-5 space-y-1">
                <li>
                  Kirim email permohonan ke{' '}
                  <a
                    href="mailto:privacy@chryspar.com?subject=Permintaan%20Penghapusan%20Akun%20%26%20Data%20Chryspar"
                    className="font-semibold text-emerald-700 underline hover:text-emerald-800"
                  >
                    privacy@chryspar.com
                  </a>{' '}
                  dari alamat email yang terdaftar pada akun Anda.
                </li>
                <li>Sertakan subjek <em>&ldquo;Permintaan Penghapusan Akun &amp; Data&rdquo;</em>, nama lengkap, serta nama perusahaan/gerai terkait.</li>
                <li>Tim kami akan memverifikasi kepemilikan akun dan memproses penghapusan permanen data akun, token perangkat, serta data tenant dalam waktu maksimal <strong>14 hari kerja</strong> (kecuali catatan transaksi tertentu yang wajib disimpan sementara sesuai ketentuan hukum/perpajakan yang berlaku).</li>
              </ol>
            </div>
          </section>

          <section className="pt-4 border-t border-slate-100 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span>Pertanyaan terkait privasi? Hubungi privacy@chryspar.com</span>
            <Link to="/terms" className="text-emerald-600 font-semibold hover:underline">
              Baca Syarat &amp; Ketentuan &rarr;
            </Link>
          </section>
        </div>
      </main>
    </div>
  );
};
