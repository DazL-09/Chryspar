import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';

export const TermsPage: React.FC = () => {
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
              <p className="text-xs text-[#A1A1AA]">Syarat &amp; Ketentuan</p>
            </div>
          </div>
          <div className="flex items-center space-x-4 text-sm">
            <Link
              to="/privacy"
              className="text-[#A1A1AA] hover:text-white transition-colors"
            >
              Kebijakan Privasi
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
              <FileText className="w-3.5 h-3.5" />
              <span>Ketentuan Layanan</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Syarat &amp; Ketentuan Layanan Chryspar
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Diperbarui Desember 2026 &bull; Berlaku untuk seluruh pengguna Web CMS dan Aplikasi Kasir Chryspar.
            </p>
          </div>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">1. Persetujuan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Saat Anda mendaftar, masuk, atau menghubungkan perangkat kasir ke Chryspar, Anda menyetujui Syarat &amp; Ketentuan ini dan{' '}
              <Link to="/privacy" className="text-emerald-600 font-semibold hover:underline">
                Kebijakan Privasi Chryspar
              </Link>
              . Jika Anda mendaftar atas nama perusahaan, Anda memastikan berhak mewakili perusahaan tersebut.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">2. Layanan Chryspar</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Chryspar menyediakan aplikasi kasir mobile dan Web CMS untuk mencatat penjualan, mengelola katalog produk, memantau stok, mengatur shift kasir, dan menyusun laporan usaha.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">3. Akun &amp; Keamanan</h3>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                Pemilik usaha menjaga kerahasiaan kata sandi, kode verifikasi dua langkah, kode hubung perangkat, serta hak akses Manager dan Kasir.
              </li>
              <li>
                Setiap staf menjaga kerahasiaan PIN kasir masing-masing. Kami mencatat seluruh aktivitas dari perangkat yang terhubung sebagai tindakan resmi usaha Anda.
              </li>
              <li>
                Segera hapus akses perangkat atau ubah kata sandi bila perangkat hilang atau muncul dugaan akses tidak sah.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">4. Batasan Penggunaan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gunakan Chryspar hanya untuk kegiatan usaha yang sah. Anda dilarang membongkar kode program, mencoba mengakses data usaha lain, menyalahgunakan API, atau mengunggah konten yang melanggar hukum.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">5. Mode Offline &amp; Sinkronisasi</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Aplikasi kasir tetap mencatat transaksi saat koneksi internet terputus. Hubungkan perangkat ke internet secara rutin agar data shift dan pesanan terkirim ke server.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">6. Hak Milik</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Perangkat lunak, tampilan, nama, dan logo Chryspar merupakan milik Chryspar. Data usaha, katalog produk, dan riwayat transaksi yang Anda masukkan tetap menjadi milik Anda.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">7. Tanggung Jawab</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Chryspar menyediakan layanan sesuai kondisi operasional yang tersedia. Kami tidak menanggung kerugian usaha akibat gangguan internet Anda, kerusakan perangkat lokal, atau kelalaian menjaga akses akun.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">8. Perubahan &amp; Hukum</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Kami dapat memperbarui ketentuan ini dan memberi tahu Anda lewat aplikasi atau Web CMS. Hukum Republik Indonesia mengatur dan menafsirkan ketentuan ini.
            </p>
          </section>

          <section className="pt-4 border-t border-slate-100 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span>Kontak dukungan: support@chryspar.com</span>
            <Link to="/privacy" className="text-emerald-600 font-semibold hover:underline">
              Baca Kebijakan Privasi &rarr;
            </Link>
          </section>
        </div>
      </main>
    </div>
  );
};
