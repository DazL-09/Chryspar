import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_id.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('id'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In id, this message translates to:
  /// **'Chryspar'**
  String get appTitle;

  /// No description provided for @commonBack.
  ///
  /// In id, this message translates to:
  /// **'Kembali'**
  String get commonBack;

  /// No description provided for @commonCancel.
  ///
  /// In id, this message translates to:
  /// **'Batal'**
  String get commonCancel;

  /// No description provided for @commonContinue.
  ///
  /// In id, this message translates to:
  /// **'Lanjutkan'**
  String get commonContinue;

  /// No description provided for @commonSave.
  ///
  /// In id, this message translates to:
  /// **'Simpan'**
  String get commonSave;

  /// No description provided for @commonReset.
  ///
  /// In id, this message translates to:
  /// **'Reset'**
  String get commonReset;

  /// No description provided for @commonDelete.
  ///
  /// In id, this message translates to:
  /// **'Hapus'**
  String get commonDelete;

  /// No description provided for @languageLabel.
  ///
  /// In id, this message translates to:
  /// **'Bahasa'**
  String get languageLabel;

  /// No description provided for @languageIndonesian.
  ///
  /// In id, this message translates to:
  /// **'Bahasa Indonesia'**
  String get languageIndonesian;

  /// No description provided for @languageEnglish.
  ///
  /// In id, this message translates to:
  /// **'English'**
  String get languageEnglish;

  /// No description provided for @languageSelectTitle.
  ///
  /// In id, this message translates to:
  /// **'Pilih Bahasa'**
  String get languageSelectTitle;

  /// No description provided for @navHome.
  ///
  /// In id, this message translates to:
  /// **'Beranda'**
  String get navHome;

  /// No description provided for @navHistory.
  ///
  /// In id, this message translates to:
  /// **'Riwayat'**
  String get navHistory;

  /// No description provided for @navInventory.
  ///
  /// In id, this message translates to:
  /// **'Stok'**
  String get navInventory;

  /// No description provided for @navMore.
  ///
  /// In id, this message translates to:
  /// **'Lainnya'**
  String get navMore;

  /// No description provided for @navCashier.
  ///
  /// In id, this message translates to:
  /// **'Kasir'**
  String get navCashier;

  /// No description provided for @navBasket.
  ///
  /// In id, this message translates to:
  /// **'Keranjang'**
  String get navBasket;

  /// No description provided for @setupModeHeadline.
  ///
  /// In id, this message translates to:
  /// **'Sesuaikan\nKebutuhan mu'**
  String get setupModeHeadline;

  /// No description provided for @setupModeSubtitle.
  ///
  /// In id, this message translates to:
  /// **'Mode ini dapat diubah kapan saja\ndi Pengaturan.'**
  String get setupModeSubtitle;

  /// No description provided for @setupModeSoloBadge.
  ///
  /// In id, this message translates to:
  /// **'100% Offline di HP'**
  String get setupModeSoloBadge;

  /// No description provided for @setupModeSoloTitle.
  ///
  /// In id, this message translates to:
  /// **'Solo UMKM'**
  String get setupModeSoloTitle;

  /// No description provided for @setupModeSoloDesc.
  ///
  /// In id, this message translates to:
  /// **'Kelola produk, stok, dan transaksi mandiri tanpa internet.'**
  String get setupModeSoloDesc;

  /// No description provided for @setupModeTeamBadge.
  ///
  /// In id, this message translates to:
  /// **'Sinkronisasi Cloud'**
  String get setupModeTeamBadge;

  /// No description provided for @setupModeTeamTitle.
  ///
  /// In id, this message translates to:
  /// **'Gabung ke Dashboard Pusat'**
  String get setupModeTeamTitle;

  /// No description provided for @setupModeTeamDesc.
  ///
  /// In id, this message translates to:
  /// **'Gunakan perangkat ini sebagai kasir cabang yang terhubung dengan CMS pusat.'**
  String get setupModeTeamDesc;

  /// No description provided for @soloEntryTitle.
  ///
  /// In id, this message translates to:
  /// **'Mode Solo UMKM'**
  String get soloEntryTitle;

  /// No description provided for @soloEntrySubtitle.
  ///
  /// In id, this message translates to:
  /// **'Kelola toko mandiri 100% offline langsung di perangkat ini.'**
  String get soloEntrySubtitle;

  /// No description provided for @soloEntryBullet1.
  ///
  /// In id, this message translates to:
  /// **'Data tersimpan aman di HP (tanpa internet) saja'**
  String get soloEntryBullet1;

  /// No description provided for @soloEntryBullet2.
  ///
  /// In id, this message translates to:
  /// **'Langsung atur produk, stok & kasir'**
  String get soloEntryBullet2;

  /// No description provided for @soloEntryBullet3.
  ///
  /// In id, this message translates to:
  /// **'Ekspor & pulihkan cadangan kapan saja'**
  String get soloEntryBullet3;

  /// No description provided for @soloEntryStartNew.
  ///
  /// In id, this message translates to:
  /// **'Mulai Toko Baru'**
  String get soloEntryStartNew;

  /// No description provided for @soloEntryRestore.
  ///
  /// In id, this message translates to:
  /// **'Pulihkan Data Sebelumnya'**
  String get soloEntryRestore;

  /// No description provided for @soloEntrySwitchMode.
  ///
  /// In id, this message translates to:
  /// **'Ganti Mode'**
  String get soloEntrySwitchMode;

  /// No description provided for @soloSetupTitle.
  ///
  /// In id, this message translates to:
  /// **'Setup Solo UMKM'**
  String get soloSetupTitle;

  /// No description provided for @soloSetupSubtitle.
  ///
  /// In id, this message translates to:
  /// **'Semua data tersimpan lokal di perangkat Anda dan dapat di-backup ke JSON.'**
  String get soloSetupSubtitle;

  /// No description provided for @soloSetupStoreLabel.
  ///
  /// In id, this message translates to:
  /// **'Nama Toko / Usaha'**
  String get soloSetupStoreLabel;

  /// No description provided for @soloSetupOwnerLabel.
  ///
  /// In id, this message translates to:
  /// **'Nama Pemilik / Kasir'**
  String get soloSetupOwnerLabel;

  /// No description provided for @soloSetupPinLabel.
  ///
  /// In id, this message translates to:
  /// **'PIN POS 6-Digit'**
  String get soloSetupPinLabel;

  /// No description provided for @soloSetupConfirmPinLabel.
  ///
  /// In id, this message translates to:
  /// **'Konfirmasi PIN 6-Digit'**
  String get soloSetupConfirmPinLabel;

  /// No description provided for @soloSetupSubmit.
  ///
  /// In id, this message translates to:
  /// **'Mulai Gunakan POS'**
  String get soloSetupSubmit;

  /// No description provided for @soloSetupRequiredError.
  ///
  /// In id, this message translates to:
  /// **'Nama toko dan nama pemilik wajib diisi.'**
  String get soloSetupRequiredError;

  /// No description provided for @soloSetupPinFormatError.
  ///
  /// In id, this message translates to:
  /// **'PIN harus berupa tepat 6 digit angka.'**
  String get soloSetupPinFormatError;

  /// No description provided for @soloSetupPinMismatchError.
  ///
  /// In id, this message translates to:
  /// **'Konfirmasi PIN tidak cocok.'**
  String get soloSetupPinMismatchError;

  /// No description provided for @pinTitle.
  ///
  /// In id, this message translates to:
  /// **'Masukkan PIN Kasir'**
  String get pinTitle;

  /// No description provided for @pinSubtitle.
  ///
  /// In id, this message translates to:
  /// **'Gunakan 6-digit PIN untuk mulai shift.'**
  String get pinSubtitle;

  /// No description provided for @pinSoloLocalBadge.
  ///
  /// In id, this message translates to:
  /// **'Solo Lokal'**
  String get pinSoloLocalBadge;

  /// No description provided for @pinTeamBoundBadge.
  ///
  /// In id, this message translates to:
  /// **'Perangkat Terikat'**
  String get pinTeamBoundBadge;

  /// No description provided for @pinForgotSolo.
  ///
  /// In id, this message translates to:
  /// **'Lupa PIN? Reset PIN'**
  String get pinForgotSolo;

  /// No description provided for @pinForgotTeam.
  ///
  /// In id, this message translates to:
  /// **'Lupa PIN? Hubungi Manager'**
  String get pinForgotTeam;

  /// No description provided for @pinResetButton.
  ///
  /// In id, this message translates to:
  /// **'Reset PIN'**
  String get pinResetButton;

  /// No description provided for @pinSetNewTitle.
  ///
  /// In id, this message translates to:
  /// **'Atur PIN Baru'**
  String get pinSetNewTitle;

  /// No description provided for @pinNewLabel.
  ///
  /// In id, this message translates to:
  /// **'PIN Baru 6-Digit'**
  String get pinNewLabel;

  /// No description provided for @pinConfirmNewLabel.
  ///
  /// In id, this message translates to:
  /// **'Konfirmasi PIN Baru'**
  String get pinConfirmNewLabel;

  /// No description provided for @pinSaveButton.
  ///
  /// In id, this message translates to:
  /// **'Simpan PIN'**
  String get pinSaveButton;

  /// No description provided for @pinUpdatedSuccess.
  ///
  /// In id, this message translates to:
  /// **'PIN berhasil diperbarui.'**
  String get pinUpdatedSuccess;

  /// No description provided for @pinBiometricReason.
  ///
  /// In id, this message translates to:
  /// **'Verifikasi biometrik untuk mengatur ulang PIN toko'**
  String get pinBiometricReason;

  /// No description provided for @pinBiometricFailed.
  ///
  /// In id, this message translates to:
  /// **'Verifikasi biometrik gagal atau dibatalkan.'**
  String get pinBiometricFailed;

  /// No description provided for @pinBiometricUnavailableTitle.
  ///
  /// In id, this message translates to:
  /// **'Biometrik Tidak Tersedia'**
  String get pinBiometricUnavailableTitle;

  /// No description provided for @pinBiometricUnavailableBody.
  ///
  /// In id, this message translates to:
  /// **'Perangkat tidak mendukung biometrik. Untuk membuka kunci tanpa PIN, reset toko dan hapus semua data lokal?'**
  String get pinBiometricUnavailableBody;

  /// No description provided for @pinResetAndWipe.
  ///
  /// In id, this message translates to:
  /// **'Reset & Hapus Data'**
  String get pinResetAndWipe;

  /// No description provided for @moreShiftSection.
  ///
  /// In id, this message translates to:
  /// **'Operasional Kasir'**
  String get moreShiftSection;

  /// No description provided for @moreCloseShift.
  ///
  /// In id, this message translates to:
  /// **'Tutup Shift'**
  String get moreCloseShift;

  /// No description provided for @moreCloseShiftSubtitle.
  ///
  /// In id, this message translates to:
  /// **'Rekap kas akhir sesi'**
  String get moreCloseShiftSubtitle;

  /// No description provided for @moreOpenRegister.
  ///
  /// In id, this message translates to:
  /// **'Buka Kasir'**
  String get moreOpenRegister;

  /// No description provided for @moreBackupSection.
  ///
  /// In id, this message translates to:
  /// **'Backup Lokal (JSON)'**
  String get moreBackupSection;

  /// No description provided for @moreExportBackup.
  ///
  /// In id, this message translates to:
  /// **'Ekspor Backup JSON'**
  String get moreExportBackup;

  /// No description provided for @moreRestoreBackup.
  ///
  /// In id, this message translates to:
  /// **'Pulihkan Backup JSON'**
  String get moreRestoreBackup;

  /// No description provided for @moreHardwareSection.
  ///
  /// In id, this message translates to:
  /// **'Data & Perangkat'**
  String get moreHardwareSection;

  /// No description provided for @moreOfflineQueue.
  ///
  /// In id, this message translates to:
  /// **'Sinkronisasi Data'**
  String get moreOfflineQueue;

  /// No description provided for @moreBackupRestore.
  ///
  /// In id, this message translates to:
  /// **'Backup & Restore (.json)'**
  String get moreBackupRestore;

  /// No description provided for @moreStoreCompanyInfo.
  ///
  /// In id, this message translates to:
  /// **'Informasi Toko & Perusahaan'**
  String get moreStoreCompanyInfo;

  /// No description provided for @moreInfoUser.
  ///
  /// In id, this message translates to:
  /// **'Pengguna'**
  String get moreInfoUser;

  /// No description provided for @moreInfoRole.
  ///
  /// In id, this message translates to:
  /// **'Peran'**
  String get moreInfoRole;

  /// No description provided for @moreInfoEmail.
  ///
  /// In id, this message translates to:
  /// **'Email'**
  String get moreInfoEmail;

  /// No description provided for @moreInfoStore.
  ///
  /// In id, this message translates to:
  /// **'Toko'**
  String get moreInfoStore;

  /// No description provided for @moreInfoStoreId.
  ///
  /// In id, this message translates to:
  /// **'ID Toko'**
  String get moreInfoStoreId;

  /// No description provided for @moreInfoCompany.
  ///
  /// In id, this message translates to:
  /// **'Perusahaan'**
  String get moreInfoCompany;

  /// No description provided for @moreInfoCompanyId.
  ///
  /// In id, this message translates to:
  /// **'ID Perusahaan'**
  String get moreInfoCompanyId;

  /// No description provided for @moreInfoMode.
  ///
  /// In id, this message translates to:
  /// **'Mode'**
  String get moreInfoMode;

  /// No description provided for @moreSynced.
  ///
  /// In id, this message translates to:
  /// **'Tersinkron'**
  String get moreSynced;

  /// No description provided for @moreQueuedCount.
  ///
  /// In id, this message translates to:
  /// **'{count} Antre'**
  String moreQueuedCount(int count);

  /// No description provided for @moreSessionSection.
  ///
  /// In id, this message translates to:
  /// **'Preferensi'**
  String get moreSessionSection;

  /// No description provided for @moreAccountSetting.
  ///
  /// In id, this message translates to:
  /// **'Pengaturan Akun'**
  String get moreAccountSetting;

  /// No description provided for @moreLockScreen.
  ///
  /// In id, this message translates to:
  /// **'Kunci Layar'**
  String get moreLockScreen;

  /// No description provided for @moreSwitchSetupMode.
  ///
  /// In id, this message translates to:
  /// **'Ganti Mode Setup (Solo / Tim)'**
  String get moreSwitchSetupMode;

  /// No description provided for @moreResetDialogTitle.
  ///
  /// In id, this message translates to:
  /// **'Reset Mode Perangkat?'**
  String get moreResetDialogTitle;

  /// No description provided for @moreResetDialogBody.
  ///
  /// In id, this message translates to:
  /// **'Semua data lokal di perangkat ini akan dihapus dan Anda akan kembali ke pemilihan mode Solo / Tim.'**
  String get moreResetDialogBody;

  /// No description provided for @accountTitle.
  ///
  /// In id, this message translates to:
  /// **'Akun'**
  String get accountTitle;

  /// No description provided for @accountTerminalStatus.
  ///
  /// In id, this message translates to:
  /// **'Status Terminal'**
  String get accountTerminalStatus;

  /// No description provided for @accountOutlet.
  ///
  /// In id, this message translates to:
  /// **'Outlet'**
  String get accountOutlet;

  /// No description provided for @accountCompany.
  ///
  /// In id, this message translates to:
  /// **'Perusahaan'**
  String get accountCompany;

  /// No description provided for @accountDeviceId.
  ///
  /// In id, this message translates to:
  /// **'ID Perangkat'**
  String get accountDeviceId;

  /// No description provided for @accountMode.
  ///
  /// In id, this message translates to:
  /// **'Mode'**
  String get accountMode;

  /// No description provided for @accountModeSoloValue.
  ///
  /// In id, this message translates to:
  /// **'Solo UMKM (Lokal)'**
  String get accountModeSoloValue;

  /// No description provided for @accountEditProfile.
  ///
  /// In id, this message translates to:
  /// **'Edit Profil'**
  String get accountEditProfile;

  /// No description provided for @accountRePairDevice.
  ///
  /// In id, this message translates to:
  /// **'Pasang Ulang Perangkat'**
  String get accountRePairDevice;

  /// No description provided for @accountEnterPos.
  ///
  /// In id, this message translates to:
  /// **'Masuk ke POS'**
  String get accountEnterPos;

  /// No description provided for @accountDeleteAllData.
  ///
  /// In id, this message translates to:
  /// **'Hapus Seluruh Data'**
  String get accountDeleteAllData;

  /// No description provided for @accountLogOut.
  ///
  /// In id, this message translates to:
  /// **'Keluar'**
  String get accountLogOut;

  /// No description provided for @accountResetTitle.
  ///
  /// In id, this message translates to:
  /// **'Ganti Mode Setup?'**
  String get accountResetTitle;

  /// No description provided for @accountResetBody.
  ///
  /// In id, this message translates to:
  /// **'Semua data lokal di perangkat ini akan dihapus dan Anda kembali ke pemilihan mode Solo / Tim.'**
  String get accountResetBody;

  /// No description provided for @homeGreeting.
  ///
  /// In id, this message translates to:
  /// **'HALO,'**
  String get homeGreeting;

  /// No description provided for @homeCashLabel.
  ///
  /// In id, this message translates to:
  /// **'Tunai'**
  String get homeCashLabel;

  /// No description provided for @homeQrisLabel.
  ///
  /// In id, this message translates to:
  /// **'QRIS / Transfer'**
  String get homeQrisLabel;

  /// No description provided for @homeLowStockBanner.
  ///
  /// In id, this message translates to:
  /// **'{count, plural, =0{Stok aman} other{{count} produk stok menipis (<= 5)}}'**
  String homeLowStockBanner(int count);

  /// No description provided for @homeLowStockTitle.
  ///
  /// In id, this message translates to:
  /// **'Produk Stok Menipis'**
  String get homeLowStockTitle;

  /// No description provided for @homeSevenDaysSales.
  ///
  /// In id, this message translates to:
  /// **'Penjualan 7 Hari'**
  String get homeSevenDaysSales;

  /// No description provided for @homeWeeklyRevenue.
  ///
  /// In id, this message translates to:
  /// **'Tren Pendapatan Mingguan'**
  String get homeWeeklyRevenue;

  /// No description provided for @homeViewAll.
  ///
  /// In id, this message translates to:
  /// **'Lihat semua'**
  String get homeViewAll;

  /// No description provided for @homeNoLowStock.
  ///
  /// In id, this message translates to:
  /// **'Tidak ada produk stok rendah.'**
  String get homeNoLowStock;

  /// No description provided for @catalogSearchHint.
  ///
  /// In id, this message translates to:
  /// **'Cari produk atau SKU...'**
  String get catalogSearchHint;

  /// No description provided for @catalogScan.
  ///
  /// In id, this message translates to:
  /// **'PINDAI'**
  String get catalogScan;

  /// No description provided for @catalogAll.
  ///
  /// In id, this message translates to:
  /// **'Semua'**
  String get catalogAll;

  /// No description provided for @catalogEmpty.
  ///
  /// In id, this message translates to:
  /// **'Belum ada produk di database lokal.'**
  String get catalogEmpty;

  /// No description provided for @basketTitle.
  ///
  /// In id, this message translates to:
  /// **'Keranjang'**
  String get basketTitle;

  /// No description provided for @basketClear.
  ///
  /// In id, this message translates to:
  /// **'Kosongkan'**
  String get basketClear;

  /// No description provided for @basketEmpty.
  ///
  /// In id, this message translates to:
  /// **'Keranjang masih kosong'**
  String get basketEmpty;

  /// No description provided for @basketTotalProduct.
  ///
  /// In id, this message translates to:
  /// **'Total Produk ({count})'**
  String basketTotalProduct(int count);

  /// No description provided for @basketSelectCustomer.
  ///
  /// In id, this message translates to:
  /// **'Pilih Nama Pelanggan'**
  String get basketSelectCustomer;

  /// No description provided for @basketSelectPayment.
  ///
  /// In id, this message translates to:
  /// **'Pilih Metode Pembayaran'**
  String get basketSelectPayment;

  /// No description provided for @basketSubtotal.
  ///
  /// In id, this message translates to:
  /// **'Subtotal'**
  String get basketSubtotal;

  /// No description provided for @basketTotal.
  ///
  /// In id, this message translates to:
  /// **'TOTAL'**
  String get basketTotal;

  /// No description provided for @basketCheckout.
  ///
  /// In id, this message translates to:
  /// **'BAYAR'**
  String get basketCheckout;

  /// No description provided for @checkoutTitle.
  ///
  /// In id, this message translates to:
  /// **'Pembayaran'**
  String get checkoutTitle;

  /// No description provided for @checkoutTotalDue.
  ///
  /// In id, this message translates to:
  /// **'Total tagihan'**
  String get checkoutTotalDue;

  /// No description provided for @checkoutCashOption.
  ///
  /// In id, this message translates to:
  /// **'Tunai (CASH)'**
  String get checkoutCashOption;

  /// No description provided for @checkoutQrisOption.
  ///
  /// In id, this message translates to:
  /// **'QRIS Statis'**
  String get checkoutQrisOption;

  /// No description provided for @checkoutReceivedLabel.
  ///
  /// In id, this message translates to:
  /// **'Uang diterima'**
  String get checkoutReceivedLabel;

  /// No description provided for @checkoutExactCash.
  ///
  /// In id, this message translates to:
  /// **'Uang Pas'**
  String get checkoutExactCash;

  /// No description provided for @checkoutChangeLabel.
  ///
  /// In id, this message translates to:
  /// **'Kembalian'**
  String get checkoutChangeLabel;

  /// No description provided for @checkoutQrisInstruction.
  ///
  /// In id, this message translates to:
  /// **'Tunjukkan QRIS toko kepada pelanggan. Pastikan dana masuk sebelum menyelesaikan transaksi.'**
  String get checkoutQrisInstruction;

  /// No description provided for @shiftOpenTitle.
  ///
  /// In id, this message translates to:
  /// **'Buka Shift Kasir'**
  String get shiftOpenTitle;

  /// No description provided for @shiftCloseTitle.
  ///
  /// In id, this message translates to:
  /// **'Tutup Shift'**
  String get shiftCloseTitle;

  /// No description provided for @shiftBlindCountNotice.
  ///
  /// In id, this message translates to:
  /// **'Prinsip Blind Count: Masukkan uang kas fisik riil di laci. Estimasi penjualan sistem disembunyikan.'**
  String get shiftBlindCountNotice;

  /// No description provided for @inventoryTitle.
  ///
  /// In id, this message translates to:
  /// **'Stok Produk'**
  String get inventoryTitle;

  /// No description provided for @inventoryAddProduct.
  ///
  /// In id, this message translates to:
  /// **'Produk'**
  String get inventoryAddProduct;

  /// No description provided for @inventoryActiveSkus.
  ///
  /// In id, this message translates to:
  /// **'SKU Aktif'**
  String get inventoryActiveSkus;

  /// No description provided for @inventoryLowStock.
  ///
  /// In id, this message translates to:
  /// **'Stok Menipis'**
  String get inventoryLowStock;

  /// No description provided for @inventoryLowStockCount.
  ///
  /// In id, this message translates to:
  /// **'{count} Item'**
  String inventoryLowStockCount(int count);

  /// No description provided for @inventorySearchHint.
  ///
  /// In id, this message translates to:
  /// **'Cari SKU atau produk...'**
  String get inventorySearchHint;

  /// No description provided for @inventoryFilterAll.
  ///
  /// In id, this message translates to:
  /// **'Semua'**
  String get inventoryFilterAll;

  /// No description provided for @inventoryFilterLowStock.
  ///
  /// In id, this message translates to:
  /// **'Stok Menipis'**
  String get inventoryFilterLowStock;

  /// No description provided for @inventoryEmpty.
  ///
  /// In id, this message translates to:
  /// **'Belum ada produk.'**
  String get inventoryEmpty;

  /// No description provided for @inventoryOnlyLeft.
  ///
  /// In id, this message translates to:
  /// **'Sisa {count} · Restok'**
  String inventoryOnlyLeft(int count);

  /// No description provided for @inventoryUnitReady.
  ///
  /// In id, this message translates to:
  /// **'{count} Unit · Siap'**
  String inventoryUnitReady(int count);

  /// No description provided for @inventoryAdjust.
  ///
  /// In id, this message translates to:
  /// **'Atur'**
  String get inventoryAdjust;

  /// No description provided for @historyTitle.
  ///
  /// In id, this message translates to:
  /// **'Riwayat Transaksi'**
  String get historyTitle;

  /// No description provided for @historyOrdersToday.
  ///
  /// In id, this message translates to:
  /// **'Order Hari Ini'**
  String get historyOrdersToday;

  /// No description provided for @historyTotalSales.
  ///
  /// In id, this message translates to:
  /// **'Total Penjualan'**
  String get historyTotalSales;

  /// No description provided for @historySearchHint.
  ///
  /// In id, this message translates to:
  /// **'Cari invoice atau pembayaran...'**
  String get historySearchHint;

  /// No description provided for @historyEmpty.
  ///
  /// In id, this message translates to:
  /// **'Belum ada transaksi.'**
  String get historyEmpty;

  /// No description provided for @historySynced.
  ///
  /// In id, this message translates to:
  /// **'Tersinkron'**
  String get historySynced;

  /// No description provided for @historyQueued.
  ///
  /// In id, this message translates to:
  /// **'Antre'**
  String get historyQueued;

  /// No description provided for @commonClose.
  ///
  /// In id, this message translates to:
  /// **'Tutup'**
  String get commonClose;

  /// No description provided for @a11yOpenBasket.
  ///
  /// In id, this message translates to:
  /// **'Buka keranjang, {count} item'**
  String a11yOpenBasket(int count);

  /// No description provided for @a11yOpenCatalog.
  ///
  /// In id, this message translates to:
  /// **'Buka katalog kasir'**
  String get a11yOpenCatalog;

  /// No description provided for @a11yPinDots.
  ///
  /// In id, this message translates to:
  /// **'PIN {filled} dari {total} digit terisi'**
  String a11yPinDots(int filled, int total);

  /// No description provided for @a11yClearPin.
  ///
  /// In id, this message translates to:
  /// **'Bersihkan PIN'**
  String get a11yClearPin;

  /// No description provided for @a11yBackspacePin.
  ///
  /// In id, this message translates to:
  /// **'Hapus satu digit'**
  String get a11yBackspacePin;

  /// No description provided for @a11yAddProduct.
  ///
  /// In id, this message translates to:
  /// **'Tambah produk lokal'**
  String get a11yAddProduct;

  /// No description provided for @a11yRemovePhoto.
  ///
  /// In id, this message translates to:
  /// **'Hapus foto produk'**
  String get a11yRemovePhoto;

  /// No description provided for @cashierSelectTitle.
  ///
  /// In id, this message translates to:
  /// **'Pilih Kasir'**
  String get cashierSelectTitle;

  /// No description provided for @cashierEmptyPin.
  ///
  /// In id, this message translates to:
  /// **'Tidak ada kasir dengan PIN yang dapat dipilih di terminal ini.'**
  String get cashierEmptyPin;

  /// No description provided for @cashierPinLabel.
  ///
  /// In id, this message translates to:
  /// **'Masukkan PIN kasir'**
  String get cashierPinLabel;

  /// No description provided for @cashierPinWrongError.
  ///
  /// In id, this message translates to:
  /// **'PIN salah untuk kasir terpilih. Coba lagi.'**
  String get cashierPinWrongError;

  /// No description provided for @cashierVerifyPin.
  ///
  /// In id, this message translates to:
  /// **'Verifikasi PIN'**
  String get cashierVerifyPin;

  /// No description provided for @cashierVerifying.
  ///
  /// In id, this message translates to:
  /// **'Memeriksa...'**
  String get cashierVerifying;

  /// No description provided for @shiftCloseUnauthorized.
  ///
  /// In id, this message translates to:
  /// **'Hanya kasir pemilik shift atau Manager/Owner yang dapat menutup shift ini.'**
  String get shiftCloseUnauthorized;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'id'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'id':
      return AppLocalizationsId();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
