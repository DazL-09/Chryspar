import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { LegalPageShell, type LegalLang } from '@/components/LegalPageShell';

const CONTENT = {
  id: {
    otherLink: 'Syarat & Ketentuan',
    backLink: 'Masuk',
    title: 'Kebijakan Privasi',
    updated: 'Diperbarui Desember 2026. Berlaku untuk Web CMS dan Aplikasi Kasir Chryspar.',
    intro:
      'Dokumen ini menjelaskan data yang kami kumpulkan saat Anda menggunakan Chryspar, alasan penggunaannya, izin perangkat yang diminta, serta cara menghapus akun Anda.',
    sections: [
      {
        heading: '1. Data yang Kami Kumpulkan',
        items: [
          {
            label: 'Data akun dan akses:',
            text: 'Kami menyimpan nama, alamat email, peran pengguna (Owner, Manager, Cashier), status verifikasi dua langkah, dan PIN kasir dalam bentuk terenkripsi. Kami tidak menyimpan PIN dalam teks biasa.',
          },
          {
            label: 'Data usaha dan transaksi:',
            text: 'Kami mencatat nama usaha, daftar cabang, katalog produk, riwayat shift kasir, pesanan penjualan, metode pembayaran, dan log aktivitas staf. Setiap usaha hanya mengakses datanya sendiri.',
          },
          {
            label: 'Identitas perangkat:',
            text: 'Kami mencatat identitas unik perangkat untuk mengikat aplikasi kasir ke cabang tertentu dan mencegah akses dari perangkat yang tidak terdaftar.',
          },
        ],
      },
      {
        heading: '2. Izin Perangkat dan Penyimpanan Lokal',
        items: [
          {
            label: 'Kamera:',
            text: 'Aplikasi meminta izin kamera hanya untuk memindai barcode produk saat transaksi dan QR Code saat menghubungkan perangkat kasir. Kami tidak merekam video atau mengambil foto tanpa perintah Anda.',
          },
          {
            label: 'Penyimpanan perangkat:',
            text: 'Aplikasi menyimpan katalog, data shift, antrean transaksi offline, dan token sesi di penyimpanan lokal terenkripsi agar kasir tetap berjalan saat koneksi internet terputus.',
          },
        ],
      },
      {
        heading: '3. Layanan Pihak Ketiga',
        items: [
          {
            label: 'Autentikasi:',
            text: 'Memproses login Email/Password, login Google, dan token sesi pengguna.',
          },
          {
            label: 'Basis data dan media:',
            text: 'Menyimpan catatan usaha, transaksi, serta foto produk.',
          },
          {
            label: 'Hosting web:',
            text: 'Menyajikan halaman Web CMS kepada pengguna.',
          },
        ],
      },
      {
        heading: '4. Penghapusan Akun dan Data',
        paragraph:
          'Anda dapat menghapus akun langsung melalui menu Pengaturan Akun di Web CMS, atau mengirim permohonan lewat email.',
        steps: [
          'Kirim email ke mabdulazizx30@gmail.com dari alamat email yang terdaftar.',
          'Tulis subjek "Permintaan Penghapusan Akun & Data" beserta nama lengkap dan nama usaha Anda.',
          'Kami memverifikasi kepemilikan akun dan menghapus data akun, token perangkat, serta data usaha maksimal dalam 14 hari kerja, kecuali catatan yang wajib disimpan oleh aturan pajak atau hukum.',
        ],
      },
    ],
    contact: 'Pertanyaan privasi:',
    footerLink: 'Baca Syarat & Ketentuan',
  },
  en: {
    otherLink: 'Terms & Conditions',
    backLink: 'Sign In',
    title: 'Privacy Policy',
    updated: 'Updated December 2026. Applies to Chryspar Web CMS and POS Mobile App.',
    intro:
      'This policy explains what data we collect when you use Chryspar, why we collect it, which device permissions we request, and how you can delete your account.',
    sections: [
      {
        heading: '1. Data We Collect',
        items: [
          {
            label: 'Account and access data:',
            text: 'We store your name, email address, user role (Owner, Manager, Cashier), two-factor status, and encrypted cashier PIN. We never store PINs in plain text.',
          },
          {
            label: 'Business and transaction data:',
            text: 'We record your business name, store branches, product catalog, cashier shift history, sales orders, payment methods, and staff activity logs. Each business accesses only its own records.',
          },
          {
            label: 'Device identifier:',
            text: 'We record a unique device identifier to bind the POS app to a specific branch and block unregistered devices.',
          },
        ],
      },
      {
        heading: '2. Device Permissions and Local Storage',
        items: [
          {
            label: 'Camera:',
            text: 'The app requests camera access only to scan product barcodes during checkout and QR codes during device pairing. We do not record video or capture photos without your action.',
          },
          {
            label: 'Local storage:',
            text: 'The app stores product catalogs, shift records, offline order queues, and session tokens in encrypted local storage so checkout keeps working without internet.',
          },
        ],
      },
      {
        heading: '3. Third-Party Infrastructure',
        items: [
          {
            label: 'Authentication:',
            text: 'Handles Email/Password sign-in, Google sign-in, and session tokens.',
          },
          {
            label: 'Database and media storage:',
            text: 'Stores business records, transactions, and product images.',
          },
          {
            label: 'Web hosting:',
            text: 'Serves the Web CMS application.',
          },
        ],
      },
      {
        heading: '4. Account and Data Deletion',
        paragraph:
          'You can delete your account directly from Account Settings in the Web CMS, or request deletion by email.',
        steps: [
          'Send an email to mabdulazizx30@gmail.com from your registered email address.',
          'Include the subject "Account & Data Deletion Request" along with your full name and business name.',
          'We verify ownership and delete your account, device tokens, and business data within 14 business days, except records required by tax or accounting law.',
        ],
      },
    ],
    contact: 'Privacy inquiries:',
    footerLink: 'Read Terms & Conditions',
  },
} as const;

export const PrivacyPolicyPage: React.FC = () => {
  const [lang, setLang] = useState<LegalLang>('id');
  const copy = CONTENT[lang];

  return (
    <LegalPageShell
      lang={lang}
      onLangChange={setLang}
      otherLinkTo="/terms"
      otherLinkLabel={copy.otherLink}
      backLabel={copy.backLink}
    >
      <article className="space-y-8 text-sm leading-relaxed text-[#3F3F46]">
        <header className="border-b border-[#E5E7EB] pb-6 space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">{copy.title}</h1>
          <p className="text-xs text-[#71717A]">{copy.updated}</p>
        </header>

        <p>{copy.intro}</p>

        {copy.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="text-base font-semibold text-[#18181B]">{section.heading}</h2>

            {'items' in section && (
              <ul className="list-disc pl-5 space-y-2">
                {section.items.map((item) => (
                  <li key={item.label}>
                    <strong className="font-medium text-[#18181B]">{item.label}</strong> {item.text}
                  </li>
                ))}
              </ul>
            )}

            {'paragraph' in section && <p>{section.paragraph}</p>}

            {'steps' in section && (
              <ol className="list-decimal pl-5 space-y-1.5">
                {section.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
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
          <Link to="/terms" className="text-[#18181B] underline underline-offset-4">
            {copy.footerLink}
          </Link>
        </footer>
      </article>
    </LegalPageShell>
  );
};
