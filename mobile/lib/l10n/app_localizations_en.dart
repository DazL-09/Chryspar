// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'Chryspar';

  @override
  String get commonBack => 'Back';

  @override
  String get commonCancel => 'Cancel';

  @override
  String get commonContinue => 'Continue';

  @override
  String get commonSave => 'Save';

  @override
  String get commonReset => 'Reset';

  @override
  String get commonDelete => 'Delete';

  @override
  String get languageLabel => 'Language';

  @override
  String get languageIndonesian => 'Bahasa Indonesia';

  @override
  String get languageEnglish => 'English';

  @override
  String get languageSelectTitle => 'Select Language';

  @override
  String get navHome => 'Home';

  @override
  String get navHistory => 'History';

  @override
  String get navInventory => 'Inventory';

  @override
  String get navMore => 'More';

  @override
  String get navCashier => 'POS';

  @override
  String get navBasket => 'Basket';

  @override
  String get setupModeHeadline => 'Choose Your\nStore Mode';

  @override
  String get setupModeSubtitle =>
      'You can change this mode anytime\nin Settings.';

  @override
  String get setupModeSoloBadge => '100% Offline on Device';

  @override
  String get setupModeSoloTitle => 'Solo UMKM';

  @override
  String get setupModeSoloDesc =>
      'Manage products, stock, and sales locally without internet.';

  @override
  String get setupModeTeamBadge => 'Cloud Sync';

  @override
  String get setupModeTeamTitle => 'Join Central Dashboard';

  @override
  String get setupModeTeamDesc =>
      'Use this device as a branch cashier connected to central CMS.';

  @override
  String get soloEntryTitle => 'Solo UMKM Mode';

  @override
  String get soloEntrySubtitle =>
      'Run your store 100% offline directly on this device.';

  @override
  String get soloEntryBullet1 =>
      'Data stays safely on this phone (no internet needed)';

  @override
  String get soloEntryBullet2 => 'Manage products, stock & cashier right away';

  @override
  String get soloEntryBullet3 => 'Export & restore JSON backups anytime';

  @override
  String get soloEntryStartNew => 'Start New Store';

  @override
  String get soloEntryRestore => 'Restore Previous Data';

  @override
  String get soloEntrySwitchMode => 'Switch Mode';

  @override
  String get soloSetupTitle => 'Solo UMKM Setup';

  @override
  String get soloSetupSubtitle =>
      'All data is stored locally on your device and can be backed up to JSON.';

  @override
  String get soloSetupStoreLabel => 'Store / Business Name';

  @override
  String get soloSetupOwnerLabel => 'Owner / Cashier Name';

  @override
  String get soloSetupPinLabel => '6-Digit POS PIN';

  @override
  String get soloSetupConfirmPinLabel => 'Confirm 6-Digit PIN';

  @override
  String get soloSetupSubmit => 'Start Using POS';

  @override
  String get soloSetupRequiredError =>
      'Store name and owner name are required.';

  @override
  String get soloSetupPinFormatError => 'PIN must be exactly 6 numeric digits.';

  @override
  String get soloSetupPinMismatchError => 'PIN confirmation does not match.';

  @override
  String get pinTitle => 'Enter Cashier PIN';

  @override
  String get pinSubtitle => 'Use your 6-digit PIN to start the shift.';

  @override
  String get pinSoloLocalBadge => 'Solo Local';

  @override
  String get pinTeamBoundBadge => 'Device Bound';

  @override
  String get pinForgotSolo => 'Forgot PIN? Reset PIN';

  @override
  String get pinForgotTeam => 'Forgot your PIN? Contact Manager';

  @override
  String get pinResetButton => 'Reset PIN';

  @override
  String get pinSetNewTitle => 'Set New PIN';

  @override
  String get pinNewLabel => 'New 6-Digit PIN';

  @override
  String get pinConfirmNewLabel => 'Confirm New PIN';

  @override
  String get pinSaveButton => 'Save PIN';

  @override
  String get pinUpdatedSuccess => 'PIN updated successfully.';

  @override
  String get pinBiometricReason =>
      'Verify biometrics to reset your Solo store PIN';

  @override
  String get pinBiometricFailed =>
      'Biometric verification failed or cancelled.';

  @override
  String get pinBiometricUnavailableTitle => 'Biometrics Unavailable';

  @override
  String get pinBiometricUnavailableBody =>
      'This device does not support biometrics. To unlock without PIN, reset the store and erase all local data?';

  @override
  String get pinResetAndWipe => 'Reset & Erase Data';

  @override
  String get moreShiftSection => 'Cashier Operations';

  @override
  String get moreCloseShift => 'Close Shift';

  @override
  String get moreCloseShiftSubtitle => 'End-of-session cash recap';

  @override
  String get moreOpenRegister => 'Open Register';

  @override
  String get moreBackupSection => 'Local Backup (JSON)';

  @override
  String get moreExportBackup => 'Export JSON Backup';

  @override
  String get moreRestoreBackup => 'Restore JSON Backup';

  @override
  String get moreHardwareSection => 'Data & Devices';

  @override
  String get moreOfflineQueue => 'Data Sync';

  @override
  String get moreBackupRestore => 'Backup & Restore (.json)';

  @override
  String get moreStoreCompanyInfo => 'Store & Company Information';

  @override
  String get moreInfoUser => 'User';

  @override
  String get moreInfoRole => 'Role';

  @override
  String get moreInfoEmail => 'Email';

  @override
  String get moreInfoStore => 'Store';

  @override
  String get moreInfoStoreId => 'Store ID';

  @override
  String get moreInfoCompany => 'Company';

  @override
  String get moreInfoCompanyId => 'Company ID';

  @override
  String get moreInfoMode => 'Mode';

  @override
  String get moreSynced => 'Synced';

  @override
  String moreQueuedCount(int count) {
    return '$count Queued';
  }

  @override
  String get moreSessionSection => 'Preferences';

  @override
  String get moreAccountSetting => 'Account Settings';

  @override
  String get moreLockScreen => 'Lock Screen';

  @override
  String get moreSwitchSetupMode => 'Switch Setup Mode (Solo / Team)';

  @override
  String get moreResetDialogTitle => 'Reset Device Mode?';

  @override
  String get moreResetDialogBody =>
      'All local data on this device will be erased and you will return to Solo / Team mode selection.';

  @override
  String get accountTitle => 'Account';

  @override
  String get accountTerminalStatus => 'Terminal Status';

  @override
  String get accountOutlet => 'Outlet';

  @override
  String get accountCompany => 'Company';

  @override
  String get accountDeviceId => 'Device ID';

  @override
  String get accountMode => 'Mode';

  @override
  String get accountModeSoloValue => 'Solo UMKM (Local)';

  @override
  String get accountEditProfile => 'Edit Profile';

  @override
  String get accountRePairDevice => 'Re-Pair Device';

  @override
  String get accountEnterPos => 'Enter POS';

  @override
  String get accountDeleteAllData => 'Erase All Data';

  @override
  String get accountLogOut => 'Log Out';

  @override
  String get accountResetTitle => 'Switch Setup Mode?';

  @override
  String get accountResetBody =>
      'All local data on this device will be erased and you will return to Solo / Team mode selection.';

  @override
  String get homeGreeting => 'HELLO,';

  @override
  String get homeCashLabel => 'Cash';

  @override
  String get homeQrisLabel => 'QRIS / Transfer';

  @override
  String homeLowStockBanner(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count products low on stock (<= 5)',
      one: '1 product low on stock (<= 5)',
      zero: 'Stock healthy',
    );
    return '$_temp0';
  }

  @override
  String get homeLowStockTitle => 'Low Stock Products';

  @override
  String get homeSevenDaysSales => '7 Days Sales';

  @override
  String get homeWeeklyRevenue => 'Weekly Revenue Trend';

  @override
  String get homeViewAll => 'View all';

  @override
  String get homeNoLowStock => 'No low stock products.';

  @override
  String get catalogSearchHint => 'Search product or SKU...';

  @override
  String get catalogScan => 'SCAN';

  @override
  String get catalogAll => 'All';

  @override
  String get catalogEmpty => 'No products in local database yet.';

  @override
  String get basketTitle => 'Basket';

  @override
  String get basketClear => 'Clear';

  @override
  String get basketEmpty => 'Basket is empty';

  @override
  String basketTotalProduct(int count) {
    return 'Total Products ($count)';
  }

  @override
  String get basketSelectCustomer => 'Select Customer Name';

  @override
  String get basketSelectPayment => 'Select Payment Method';

  @override
  String get basketSubtotal => 'Subtotal';

  @override
  String get basketTotal => 'TOTAL';

  @override
  String get basketCheckout => 'CHECK OUT';

  @override
  String get checkoutTitle => 'Payment';

  @override
  String get checkoutTotalDue => 'Total due';

  @override
  String get checkoutCashOption => 'Cash';

  @override
  String get checkoutQrisOption => 'Static QRIS';

  @override
  String get checkoutReceivedLabel => 'Cash received';

  @override
  String get checkoutExactCash => 'Exact Cash';

  @override
  String get checkoutChangeLabel => 'Change';

  @override
  String get checkoutQrisInstruction =>
      'Show the store QRIS to the customer. Verify payment before completing the order.';

  @override
  String get shiftOpenTitle => 'Open Cashier Shift';

  @override
  String get shiftCloseTitle => 'Close Shift';

  @override
  String get shiftBlindCountNotice =>
      'Blind Count Rule: Enter the actual physical cash in drawer. System sales estimate is hidden.';

  @override
  String get inventoryTitle => 'Inventory';

  @override
  String get inventoryAddProduct => 'Product';

  @override
  String get inventoryActiveSkus => 'Active SKUs';

  @override
  String get inventoryLowStock => 'Low Stock';

  @override
  String inventoryLowStockCount(int count) {
    return '$count Items';
  }

  @override
  String get inventorySearchHint => 'Search SKU or product...';

  @override
  String get inventoryFilterAll => 'All';

  @override
  String get inventoryFilterLowStock => 'Low Stock';

  @override
  String get inventoryEmpty => 'No products yet.';

  @override
  String inventoryOnlyLeft(int count) {
    return 'Only $count Left · Reorder';
  }

  @override
  String inventoryUnitReady(int count) {
    return '$count Unit · Ready';
  }

  @override
  String get inventoryAdjust => 'Adjust';

  @override
  String get historyTitle => 'Transaction History';

  @override
  String get historyOrdersToday => 'Orders Today';

  @override
  String get historyTotalSales => 'Total Sales';

  @override
  String get historySearchHint => 'Search invoice or payment...';

  @override
  String get historyEmpty => 'No transactions yet.';

  @override
  String get historySynced => 'Synced';

  @override
  String get historyQueued => 'Queued';

  @override
  String get commonClose => 'Close';

  @override
  String a11yOpenBasket(int count) {
    return 'Open basket, $count items';
  }

  @override
  String get a11yOpenCatalog => 'Open POS catalog';

  @override
  String a11yPinDots(int filled, int total) {
    return 'PIN $filled of $total digits entered';
  }

  @override
  String get a11yClearPin => 'Clear PIN';

  @override
  String get a11yBackspacePin => 'Delete one digit';

  @override
  String get a11yAddProduct => 'Add local product';

  @override
  String get a11yRemovePhoto => 'Remove product photo';

  @override
  String get cashierSelectTitle => 'Select Cashier';

  @override
  String get cashierEmptyPin =>
      'No cashier with a PIN can be selected on this terminal.';

  @override
  String get cashierPinLabel => 'Enter cashier PIN';

  @override
  String get cashierPinWrongError =>
      'Incorrect PIN for selected cashier. Try again.';

  @override
  String get cashierVerifyPin => 'Verify PIN';

  @override
  String get cashierVerifying => 'Checking...';

  @override
  String get shiftCloseUnauthorized =>
      'Only the shift owner cashier or a Manager/Owner can close this shift.';
}
