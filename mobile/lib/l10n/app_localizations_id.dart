// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Indonesian (`id`).
class AppLocalizationsId extends AppLocalizations {
  AppLocalizationsId([String locale = 'id']) : super(locale);

  @override
  String get appTitle => 'Chryspar';

  @override
  String get commonBack => 'Kembali';

  @override
  String get commonCancel => 'Batal';

  @override
  String get commonContinue => 'Lanjutkan';

  @override
  String get commonSave => 'Simpan';

  @override
  String get commonReset => 'Reset';

  @override
  String get commonDelete => 'Hapus';

  @override
  String get languageLabel => 'Bahasa';

  @override
  String get languageIndonesian => 'Bahasa Indonesia';

  @override
  String get languageEnglish => 'English';

  @override
  String get languageSelectTitle => 'Pilih Bahasa';

  @override
  String get navHome => 'Beranda';

  @override
  String get navHistory => 'Riwayat';

  @override
  String get navInventory => 'Stok';

  @override
  String get navMore => 'Lainnya';

  @override
  String get navCashier => 'Kasir';

  @override
  String get navBasket => 'Keranjang';

  @override
  String get setupModeHeadline => 'Sesuaikan\nKebutuhan mu';

  @override
  String get setupModeSubtitle =>
      'Mode ini dapat diubah kapan saja\ndi Pengaturan.';

  @override
  String get setupModeSoloBadge => '100% Offline di HP';

  @override
  String get setupModeSoloTitle => 'Solo UMKM';

  @override
  String get setupModeSoloDesc =>
      'Kelola produk, stok, dan transaksi mandiri tanpa internet.';

  @override
  String get setupModeTeamBadge => 'Sinkronisasi Cloud';

  @override
  String get setupModeTeamTitle => 'Gabung ke Dashboard Pusat';

  @override
  String get setupModeTeamDesc =>
      'Gunakan perangkat ini sebagai kasir cabang yang terhubung dengan CMS pusat.';

  @override
  String get soloEntryTitle => 'Mode Solo UMKM';

  @override
  String get soloEntrySubtitle =>
      'Kelola toko mandiri 100% offline langsung di perangkat ini.';

  @override
  String get soloEntryBullet1 =>
      'Data tersimpan aman di HP (tanpa internet) saja';

  @override
  String get soloEntryBullet2 => 'Langsung atur produk, stok & kasir';

  @override
  String get soloEntryBullet3 => 'Ekspor & pulihkan cadangan kapan saja';

  @override
  String get soloEntryStartNew => 'Mulai Toko Baru';

  @override
  String get soloEntryRestore => 'Pulihkan Data Sebelumnya';

  @override
  String get soloEntrySwitchMode => 'Ganti Mode';

  @override
  String get soloSetupTitle => 'Setup Solo UMKM';

  @override
  String get soloSetupSubtitle =>
      'Semua data tersimpan lokal di perangkat Anda dan dapat di-backup ke JSON.';

  @override
  String get soloSetupStoreLabel => 'Nama Toko / Usaha';

  @override
  String get soloSetupOwnerLabel => 'Nama Pemilik / Kasir';

  @override
  String get soloSetupPinLabel => 'PIN POS 6-Digit';

  @override
  String get soloSetupConfirmPinLabel => 'Konfirmasi PIN 6-Digit';

  @override
  String get soloSetupSubmit => 'Mulai Gunakan POS';

  @override
  String get soloSetupRequiredError =>
      'Nama toko dan nama pemilik wajib diisi.';

  @override
  String get soloSetupPinFormatError => 'PIN harus berupa tepat 6 digit angka.';

  @override
  String get soloSetupPinMismatchError => 'Konfirmasi PIN tidak cocok.';

  @override
  String get pinTitle => 'Masukkan PIN Kasir';

  @override
  String get pinSubtitle => 'Gunakan 6-digit PIN untuk mulai shift.';

  @override
  String get pinSoloLocalBadge => 'Solo Lokal';

  @override
  String get pinTeamBoundBadge => 'Perangkat Terikat';

  @override
  String get pinForgotSolo => 'Lupa PIN? Reset PIN';

  @override
  String get pinForgotTeam => 'Lupa PIN? Hubungi Manager';

  @override
  String get pinResetButton => 'Reset PIN';

  @override
  String get pinSetNewTitle => 'Atur PIN Baru';

  @override
  String get pinNewLabel => 'PIN Baru 6-Digit';

  @override
  String get pinConfirmNewLabel => 'Konfirmasi PIN Baru';

  @override
  String get pinSaveButton => 'Simpan PIN';

  @override
  String get pinUpdatedSuccess => 'PIN berhasil diperbarui.';

  @override
  String get pinBiometricReason =>
      'Verifikasi biometrik untuk mengatur ulang PIN toko';

  @override
  String get pinBiometricFailed =>
      'Verifikasi biometrik gagal atau dibatalkan.';

  @override
  String get pinBiometricUnavailableTitle => 'Biometrik Tidak Tersedia';

  @override
  String get pinBiometricUnavailableBody =>
      'Perangkat tidak mendukung biometrik. Untuk membuka kunci tanpa PIN, reset toko dan hapus semua data lokal?';

  @override
  String get pinResetAndWipe => 'Reset & Hapus Data';

  @override
  String get moreShiftSection => 'Operasional Kasir';

  @override
  String get moreCloseShift => 'Tutup Shift';

  @override
  String get moreCloseShiftSubtitle => 'Rekap kas akhir sesi';

  @override
  String get moreOpenRegister => 'Buka Kasir';

  @override
  String get moreBackupSection => 'Backup Lokal (JSON)';

  @override
  String get moreExportBackup => 'Ekspor Backup JSON';

  @override
  String get moreRestoreBackup => 'Pulihkan Backup JSON';

  @override
  String get moreHardwareSection => 'Data & Perangkat';

  @override
  String get moreOfflineQueue => 'Sinkronisasi Data';

  @override
  String get moreBackupRestore => 'Backup & Restore (.json)';

  @override
  String get moreStoreCompanyInfo => 'Informasi Toko & Perusahaan';

  @override
  String get moreInfoUser => 'Pengguna';

  @override
  String get moreInfoRole => 'Peran';

  @override
  String get moreInfoEmail => 'Email';

  @override
  String get moreInfoStore => 'Toko';

  @override
  String get moreInfoStoreId => 'ID Toko';

  @override
  String get moreInfoCompany => 'Perusahaan';

  @override
  String get moreInfoCompanyId => 'ID Perusahaan';

  @override
  String get moreInfoMode => 'Mode';

  @override
  String get moreSynced => 'Tersinkron';

  @override
  String moreQueuedCount(int count) {
    return '$count Antre';
  }

  @override
  String get moreSessionSection => 'Preferensi';

  @override
  String get moreAccountSetting => 'Pengaturan Akun';

  @override
  String get moreLockScreen => 'Kunci Layar';

  @override
  String get moreSwitchSetupMode => 'Ganti Mode Setup (Solo / Tim)';

  @override
  String get moreResetDialogTitle => 'Reset Mode Perangkat?';

  @override
  String get moreResetDialogBody =>
      'Semua data lokal di perangkat ini akan dihapus dan Anda akan kembali ke pemilihan mode Solo / Tim.';

  @override
  String get accountTitle => 'Akun';

  @override
  String get accountTerminalStatus => 'Status Terminal';

  @override
  String get accountOutlet => 'Outlet';

  @override
  String get accountCompany => 'Perusahaan';

  @override
  String get accountDeviceId => 'ID Perangkat';

  @override
  String get accountMode => 'Mode';

  @override
  String get accountModeSoloValue => 'Solo UMKM (Lokal)';

  @override
  String get accountEditProfile => 'Edit Profil';

  @override
  String get accountRePairDevice => 'Pasang Ulang Perangkat';

  @override
  String get accountEnterPos => 'Masuk ke POS';

  @override
  String get accountDeleteAllData => 'Hapus Seluruh Data';

  @override
  String get accountLogOut => 'Keluar';

  @override
  String get accountResetTitle => 'Ganti Mode Setup?';

  @override
  String get accountResetBody =>
      'Semua data lokal di perangkat ini akan dihapus dan Anda kembali ke pemilihan mode Solo / Tim.';

  @override
  String get homeGreeting => 'HALO,';

  @override
  String get homeCashLabel => 'Tunai';

  @override
  String get homeQrisLabel => 'QRIS / Transfer';

  @override
  String homeLowStockBanner(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count produk stok menipis (<= 5)',
      zero: 'Stok aman',
    );
    return '$_temp0';
  }

  @override
  String get homeLowStockTitle => 'Produk Stok Menipis';

  @override
  String get homeSevenDaysSales => 'Penjualan 7 Hari';

  @override
  String get homeWeeklyRevenue => 'Tren Pendapatan Mingguan';

  @override
  String get homeViewAll => 'Lihat semua';

  @override
  String get homeNoLowStock => 'Tidak ada produk stok rendah.';

  @override
  String get catalogSearchHint => 'Cari produk atau SKU...';

  @override
  String get catalogScan => 'PINDAI';

  @override
  String get catalogAll => 'Semua';

  @override
  String get catalogEmpty => 'Belum ada produk di database lokal.';

  @override
  String get basketTitle => 'Keranjang';

  @override
  String get basketClear => 'Kosongkan';

  @override
  String get basketEmpty => 'Keranjang masih kosong';

  @override
  String basketTotalProduct(int count) {
    return 'Total Produk ($count)';
  }

  @override
  String get basketSelectCustomer => 'Pilih Nama Pelanggan';

  @override
  String get basketSelectPayment => 'Pilih Metode Pembayaran';

  @override
  String get basketSubtotal => 'Subtotal';

  @override
  String get basketTotal => 'TOTAL';

  @override
  String get basketCheckout => 'BAYAR';

  @override
  String get checkoutTitle => 'Pembayaran';

  @override
  String get checkoutTotalDue => 'Total tagihan';

  @override
  String get checkoutCashOption => 'Tunai (CASH)';

  @override
  String get checkoutQrisOption => 'QRIS Statis';

  @override
  String get checkoutReceivedLabel => 'Uang diterima';

  @override
  String get checkoutExactCash => 'Uang Pas';

  @override
  String get checkoutChangeLabel => 'Kembalian';

  @override
  String get checkoutQrisInstruction =>
      'Tunjukkan QRIS toko kepada pelanggan. Pastikan dana masuk sebelum menyelesaikan transaksi.';

  @override
  String get shiftOpenTitle => 'Buka Shift Kasir';

  @override
  String get shiftCloseTitle => 'Tutup Shift';

  @override
  String get shiftBlindCountNotice =>
      'Prinsip Blind Count: Masukkan uang kas fisik riil di laci. Estimasi penjualan sistem disembunyikan.';

  @override
  String get inventoryTitle => 'Stok Produk';

  @override
  String get inventoryAddProduct => 'Produk';

  @override
  String get inventoryActiveSkus => 'SKU Aktif';

  @override
  String get inventoryLowStock => 'Stok Menipis';

  @override
  String inventoryLowStockCount(int count) {
    return '$count Item';
  }

  @override
  String get inventorySearchHint => 'Cari SKU atau produk...';

  @override
  String get inventoryFilterAll => 'Semua';

  @override
  String get inventoryFilterLowStock => 'Stok Menipis';

  @override
  String get inventoryEmpty => 'Belum ada produk.';

  @override
  String inventoryOnlyLeft(int count) {
    return 'Sisa $count · Restok';
  }

  @override
  String inventoryUnitReady(int count) {
    return '$count Unit · Siap';
  }

  @override
  String get inventoryAdjust => 'Atur';

  @override
  String get historyTitle => 'Riwayat Transaksi';

  @override
  String get historyOrdersToday => 'Order Hari Ini';

  @override
  String get historyTotalSales => 'Total Penjualan';

  @override
  String get historySearchHint => 'Cari invoice atau pembayaran...';

  @override
  String get historyEmpty => 'Belum ada transaksi.';

  @override
  String get historySynced => 'Tersinkron';

  @override
  String get historyQueued => 'Antre';

  @override
  String get commonClose => 'Tutup';

  @override
  String a11yOpenBasket(int count) {
    return 'Buka keranjang, $count item';
  }

  @override
  String get a11yOpenCatalog => 'Buka katalog kasir';

  @override
  String a11yPinDots(int filled, int total) {
    return 'PIN $filled dari $total digit terisi';
  }

  @override
  String get a11yClearPin => 'Bersihkan PIN';

  @override
  String get a11yBackspacePin => 'Hapus satu digit';

  @override
  String get a11yAddProduct => 'Tambah produk lokal';

  @override
  String get a11yRemovePhoto => 'Hapus foto produk';

  @override
  String get cashierSelectTitle => 'Pilih Kasir';

  @override
  String get cashierEmptyPin =>
      'Tidak ada kasir dengan PIN yang dapat dipilih di terminal ini.';

  @override
  String get cashierPinLabel => 'Masukkan PIN kasir';

  @override
  String get cashierPinWrongError =>
      'PIN salah untuk kasir terpilih. Coba lagi.';

  @override
  String get cashierVerifyPin => 'Verifikasi PIN';

  @override
  String get cashierVerifying => 'Memeriksa...';

  @override
  String get shiftCloseUnauthorized =>
      'Hanya kasir pemilik shift atau Manager/Owner yang dapat menutup shift ini.';
}
