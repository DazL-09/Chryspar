import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Database, Camera, Server, Trash2 } from 'lucide-react';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#18181B] flex flex-col">
      <header className="bg-[#18181B] text-white border-b border-[#27272A]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#15803D] flex items-center justify-center text-white font-bold text-lg">
              C
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Chryspar</h1>
              <p className="text-xs text-[#A1A1AA]">Kebijakan Privasi</p>
            </div>
          </div>
          <div className="flex items-center space-x-4 text-sm">
            <Link
              to="/terms"
              className="text-[#A1A1AA] hover:text-white transition-colors"
            >
              Syarat &amp; Ketentuan
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-[#4ADE80] font-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Login</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-6 sm:p-10 space-y-8">
          <div className="border-b border-slate-100 pb-6">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mb-3">
              <Shield className="w-3.5 h-3.5" />
              <span>Privasi &amp; Keamanan Data</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Kebijakan Privasi Chryspar
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Diperbarui Desember 2026 &bull; Berlaku untuk Web CMS dan Aplikasi Kasir Chryspar.
            </p>
          </div>

          <section className="space-y-3">
            <p className="text-sm leading-relaxed text-slate-600">
              Dokumen ini menjelaskan data yang kami kumpulkan saat Anda menggunakan Chryspar, alasan penggunaannya, izin perangkat yang diminta, serta cara menghapus akun Anda.
            </p>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Database className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">1. Data yang Kami Kumpulkan</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-1">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">a. Data Akun &amp; Akses</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Kami menyimpan nama, alamat email, peran pengguna (Owner, Manager, Cashier), status verifikasi dua langkah, dan PIN kasir dalam bentuk terenkripsi. Kami tidak pernah menyimpan PIN dalam teks biasa.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">b. Data Usaha &amp; Transaksi</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Kami mencatat nama usaha, daftar cabang, katalog produk, riwayat shift kasir, pesanan penjualan, metode pembayaran, dan log aktivitas staf. Setiap usaha hanya bisa mengakses datanya sendiri.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <h4 className="text-sm font-semibold text-slate-900">c. Identitas Perangkat</h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Kami mencatat identitas unik perangkat untuk mengikat aplikasi kasir ke cabang tertentu dan mencegah akses dari perangkat yang tidak terdaftar.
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
                <span className="font-semibold text-slate-800">Kamera:</span> Aplikasi meminta izin kamera hanya untuk memindai barcode produk saat transaksi dan QR Code saat menghubungkan perangkat kasir. Kami tidak merekam video atau mengambil foto tanpa perintah Anda.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Penyimpanan Perangkat:</span> Aplikasi menyimpan katalog, data shift, antrean transaksi offline, serta token sesi di penyimpanan lokal terenkripsi agar kasir tetap berjalan saat koneksi internet terputus.
              </li>
            </ul>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Server className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">3. Layanan Pihak Ketiga</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Chryspar memakai penyedia infrastruktur berikut untuk menjalankan autentikasi, penyimpanan data, dan hosting web:
            </p>
            <ul className="space-y-2 text-sm text-slate-600 leading-relaxed list-disc pl-5">
              <li>
                <span className="font-semibold text-slate-800">Layanan Autentikasi:</span> Memproses login Email/Password, login Google, dan token sesi pengguna.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Basis Data &amp; Penyimpanan Media:</span> Menyimpan catatan usaha, transaksi, serta foto produk.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Hosting Web:</span> Menyajikan halaman Web CMS kepada pengguna.
              </li>
            </ul>
          </section>

          <section className="space-y-4">
            <div className="flex items-center space-x-2 text-slate-900">
              <Trash2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <h3 className="text-lg font-bold">4. Penghapusan Akun &amp; Data</h3>
            </div>
            <div className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-sm text-slate-700 leading-relaxed">
              <p>
                Anda dapat menghapus akun langsung melalui menu Pengaturan Akun di Web CMS, atau mengajukan penghapusan seluruh data pribadi dan data usaha lewat email.
              </p>
              <p className="font-semibold text-slate-900">Langkah Pengajuan via Email:</p>
              <ol className="list-decimal pl-5 space-y-1">
                <li>
                  Kirim email ke{' '}
                  <a
                    href="mailto:privacy@chryspar.com?subject=Permintaan%20Penghapusan%20Akun%20%26%20Data%20Chryspar"
                    className="font-semibold text-emerald-700 underline hover:text-emerald-800"
                  >
                    privacy@chryspar.com
                  </a>{' '}
                  dari alamat email yang terdaftar.
                </li>
                <li>Tulis subjek <em>&ldquo;Permintaan Penghapusan Akun &amp; Data&rdquo;</em> beserta nama lengkap dan nama usaha Anda.</li>
                <li>Kami memverifikasi kepemilikan akun dan menghapus data akun, token perangkat, serta data usaha dalam waktu maksimal <strong>14 hari kerja</strong>, kecuali catatan yang wajib disimpan oleh aturan pajak atau hukum.</li>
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
