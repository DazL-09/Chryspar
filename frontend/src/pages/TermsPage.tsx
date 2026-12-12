import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { LegalPageShell, type LegalLang } from '@/components/LegalPageShell';

const CONTENT = {
  id: {
    otherLink: 'Kebijakan Privasi',
    backLink: 'Masuk',
    title: 'Syarat & Ketentuan',
    updated: 'Diperbarui Desember 2026. Berlaku untuk Web CMS dan Aplikasi Kasir Chryspar.',
    sections: [
      {
        heading: '1. Persetujuan',
        body: 'Saat Anda mendaftar, masuk, atau menghubungkan perangkat kasir ke Chryspar, Anda menyetujui Syarat & Ketentuan ini dan Kebijakan Privasi Chryspar. Jika Anda mendaftar atas nama perusahaan, Anda memastikan berhak mewakili perusahaan tersebut.',
      },
      {
        heading: '2. Layanan Chryspar',
        body: 'Chryspar menyediakan aplikasi kasir mobile dan Web CMS untuk mencatat penjualan, mengelola katalog produk, memantau stok, mengatur shift kasir, dan menyusun laporan usaha.',
      },
      {
        heading: '3. Akun dan Keamanan',
        list: [
          'Pemilik usaha menjaga kerahasiaan kata sandi, kode verifikasi dua langkah, kode hubung perangkat, serta hak akses Manager dan Kasir.',
          'Setiap staf menjaga kerahasiaan PIN kasir masing-masing. Kami mencatat seluruh aktivitas dari perangkat yang terhubung sebagai tindakan resmi usaha Anda.',
          'Segera hapus akses perangkat atau ubah kata sandi bila perangkat hilang atau muncul dugaan akses tidak sah.',
        ],
      },
      {
        heading: '4. Batasan Penggunaan',
        body: 'Gunakan Chryspar hanya untuk kegiatan usaha yang sah. Anda dilarang membongkar kode program, mencoba mengakses data usaha lain, menyalahgunakan API, atau mengunggah konten yang melanggar hukum.',
      },
      {
        heading: '5. Mode Offline dan Sinkronisasi',
        body: 'Aplikasi kasir tetap mencatat transaksi saat koneksi internet terputus. Hubungkan perangkat ke internet secara rutin agar data shift dan pesanan terkirim ke server.',
      },
      {
        heading: '6. Hak Milik',
        body: 'Perangkat lunak, tampilan, nama, dan logo Chryspar merupakan milik Chryspar. Data usaha, katalog produk, dan riwayat transaksi yang Anda masukkan tetap menjadi milik Anda.',
      },
      {
        heading: '7. Tanggung Jawab',
        body: 'Chryspar menyediakan layanan sesuai kondisi operasional yang tersedia. Kami tidak menanggung kerugian usaha akibat gangguan internet Anda, kerusakan perangkat lokal, atau kelalaian menjaga akses akun.',
      },
      {
        heading: '8. Perubahan dan Hukum',
        body: 'Kami dapat memperbarui ketentuan ini dan memberi tahu Anda lewat aplikasi atau Web CMS. Hukum Republik Indonesia mengatur dan menafsirkan ketentuan ini.',
      },
    ],
    contact: 'Dukungan:',
    footerLink: 'Baca Kebijakan Privasi',
  },
  en: {
    otherLink: 'Privacy Policy',
    backLink: 'Sign In',
    title: 'Terms & Conditions',
    updated: 'Updated December 2026. Applies to Chryspar Web CMS and POS Mobile App.',
    sections: [
      {
        heading: '1. Acceptance',
        body: 'When you register, sign in, or pair a POS device with Chryspar, you agree to these Terms & Conditions and the Chryspar Privacy Policy. If you sign up on behalf of a company, you confirm that you have authority to bind that company.',
      },
      {
        heading: '2. Scope of Service',
        body: 'Chryspar provides a mobile POS app and Web CMS to record sales, manage product catalogs, track inventory, run cashier shifts, and view business reports.',
      },
      {
        heading: '3. Accounts and Security',
        list: [
          'The business owner is responsible for keeping passwords, two-factor codes, device pairing codes, and Manager/Cashier permissions secure.',
          'Each staff member must keep their cashier PIN private. All actions from a paired device count as authorized actions of your business.',
          'Revoke device access or change your password right away if a device is lost or unauthorized access is suspected.',
        ],
      },
      {
        heading: '4. Acceptable Use',
        body: 'Use Chryspar only for lawful business operations. Do not reverse engineer the software, attempt to access another business tenant, abuse the API, or upload illegal content.',
      },
      {
        heading: '5. Offline Mode and Sync',
        body: 'The POS app records sales when internet drops. Connect your device to the internet regularly so shift records and orders sync to the server.',
      },
      {
        heading: '6. Intellectual Property',
        body: 'The Chryspar software, interface, name, and logo belong to Chryspar. All business data, product catalogs, and transaction records you enter remain yours.',
      },
      {
        heading: '7. Limitation of Liability',
        body: 'We provide the service on an available basis. We are not liable for business losses caused by your internet outage, local hardware failure, or failure to protect account credentials.',
      },
      {
        heading: '8. Updates and Governing Law',
        body: 'We may update these terms and notify you via the app or Web CMS. The laws of the Republic of Indonesia govern these terms.',
      },
    ],
    contact: 'Support:',
    footerLink: 'Read Privacy Policy',
  },
} as const;

export const TermsPage: React.FC = () => {
  const [lang, setLang] = useState<LegalLang>('id');
  const copy = CONTENT[lang];

  return (
    <LegalPageShell
      lang={lang}
      onLangChange={setLang}
      otherLinkTo="/privacy"
      otherLinkLabel={copy.otherLink}
      backLabel={copy.backLink}
    >
      <article className="space-y-8 text-sm leading-relaxed text-[#3F3F46]">
        <header className="border-b border-[#E5E7EB] pb-6 space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">{copy.title}</h1>
          <p className="text-xs text-[#71717A]">{copy.updated}</p>
        </header>

        {copy.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="text-base font-semibold text-[#18181B]">{section.heading}</h2>
            {'body' in section && <p>{section.body}</p>}
            {'list' in section && (
              <ul className="list-disc pl-5 space-y-2">
                {section.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <footer className="pt-6 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717A]">
          <span>
            {copy.contact}{' '}
            <a href="mailto:mabdulazizx30@gmail.com" className="text-[#18181B] underline underline-offset-4">
              mabdulazizx30@gmail.com
            </a>
          </span>
          <Link to="/privacy" className="text-[#18181B] underline underline-offset-4">
            {copy.footerLink}
          </Link>
        </footer>
      </article>
    </LegalPageShell>
  );
};
