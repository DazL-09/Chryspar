import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';

export const TermsPage: React.FC = () => {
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
              <p className="text-xs text-slate-400">Syarat &amp; Ketentuan</p>
            </div>
          </div>
          <div className="flex items-center space-x-4 text-sm">
            <Link
              to="/privacy"
              className="text-slate-300 hover:text-white transition-colors"
            >
              Kebijakan Privasi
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
              <FileText className="w-3.5 h-3.5" />
              <span>Ketentuan Layanan SaaS POS</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Syarat &amp; Ketentuan Layanan Chryspar
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Terakhir diperbarui: Desember 2026 &bull; Berlaku untuk seluruh pengguna Web Back-Office CMS dan Aplikasi POS Mobile Chryspar.
            </p>
          </div>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">1. Penerimaan Ketentuan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Dengan mendaftarkan akun bisnis, masuk, atau memasangkan perangkat kasir ke platform Chryspar, Anda menyatakan telah membaca, memahami, dan menyetujui untuk terikat oleh Syarat &amp; Ketentuan ini serta{' '}
              <Link to="/privacy" className="text-emerald-600 font-semibold hover:underline">
                Kebijakan Privasi Chryspar
              </Link>
              . Jika Anda menggunakan layanan atas nama badan usaha, Anda menyatakan berwenang mewakili badan usaha tersebut.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">2. Ruang Lingkup Layanan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Chryspar menyediakan platform Software-as-a-Service (SaaS) Point of Sale multi-tenant yang terdiri dari portal manajemen Web Back-Office CMS dan aplikasi kasir mobile offline-first untuk pencatatan transaksi, manajemen produk, pengelolaan shift, kontrol staf, serta pelaporan penjualan.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">3. Akun, Keamanan &amp; Tanggung Jawab Tenant</h3>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                Pemilik usaha (Owner) bertanggung jawab penuh atas kerahasiaan kredensial akun, aktivasi TOTP MFA, kode pairing perangkat, serta pengelolaan hak akses staf (Manager dan Cashier).
              </li>
              <li>
                Setiap staf wajib menjaga kerahasiaan PIN kasir masing-masing. Seluruh aktivitas yang terjadi melalui perangkat yang telah dipasangkan dianggap sebagai tindakan sah dari tenant terkait.
              </li>
              <li>
                Anda wajib segera mencabut akses perangkat atau mengubah kredensial apabila terjadi kehilangan perangkat atau dugaan akses tidak sah.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">4. Penggunaan yang Diperbolehkan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Layanan Chryspar hanya boleh digunakan untuk operasional bisnis ritel/F&amp;B/usaha yang sah secara hukum. Pengguna dilarang keras melakukan rekayasa balik (reverse engineering), mencoba menembus isolasi antar-tenant, menyalahgunakan API, atau mengunggah konten yang melanggar hukum.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">5. Mode Offline &amp; Sinkronisasi Data</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Aplikasi POS mobile mendukung pencatatan transaksi secara offline menggunakan penyimpanan lokal terenkripsi. Pengguna bertanggung jawab memastikan perangkat terhubung kembali ke internet secara berkala agar data shift dan pesanan tersinkronisasi penuh ke server pusat.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">6. Kekayaan Intelektual</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Seluruh perangkat lunak, antarmuka, merek dagang, logo, dan dokumentasi Chryspar merupakan milik sah Chryspar dan dilindungi oleh hukum hak cipta yang berlaku. Data bisnis, katalog produk, dan catatan transaksi yang Anda masukkan tetap menjadi milik Anda.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">7. Batasan Tanggung Jawab</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Layanan disediakan sebagaimana adanya (&ldquo;as is&rdquo;). Sepanjang diizinkan oleh hukum yang berlaku, Chryspar tidak bertanggung jawab atas kerugian tidak langsung, kehilangan keuntungan, atau gangguan operasional akibat gangguan jaringan internet pengguna, kerusakan perangkat keras lokal, atau kelalaian menjaga kredensial akun.
            </p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-lg font-bold text-slate-900">8. Perubahan &amp; Hukum yang Berlaku</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Chryspar dapat memperbarui Syarat &amp; Ketentuan ini sewaktu-waktu dengan pemberitahuan melalui aplikasi atau portal web. Ketentuan ini diatur dan ditafsirkan berdasarkan hukum Republik Indonesia.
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
