class ApiConstants {
  static const String defaultBaseUrl = 'https://chryspar.vercel.app';
  static const String apiPrefix = '/api/v1';

  static const String onboard = '$apiPrefix/auth/onboard';
  static const String logout = '$apiPrefix/auth/logout';
  static const String me = '$apiPrefix/auth/me';
  static const String mfaSetup = '$apiPrefix/auth/mfa/setup';
  static const String mfaVerify = '$apiPrefix/auth/mfa/verify';
  static const String loginOwner = '$apiPrefix/auth/login';
  static const String loginCashier = '$apiPrefix/auth/login-cashier';
  static const String storeSyncProfile = '$apiPrefix/auth/store-sync-profile';
  static const String devicesBind = '$apiPrefix/devices/bind';
  static const String devicesPair = '$apiPrefix/devices/pair';
  static const String devicesPairDemo = '$apiPrefix/devices/pair-demo';
  static const String devicesSetupStaffPin = '$apiPrefix/devices/setup-staff-pin';
  static const String reviewerDemoEmail = String.fromEnvironment(
    'REVIEWER_DEMO_EMAIL',
    defaultValue: 'reviewer@chryspar.app',
  );
  static String storeStaff(String storeId) => '$apiPrefix/stores/$storeId/staff';
  static const String setMyPin = '$apiPrefix/users/me/pin';
  static const String usersMe = '$apiPrefix/users/me';
  static String userById(String userId) => '$apiPrefix/users/$userId';
  static const String syncBatch = '$apiPrefix/sync/batch';
  static const String orders = '$apiPrefix/orders';
  static const String shifts = '$apiPrefix/shifts';
  static const String mediaUpload = '$apiPrefix/media/upload';
  static const String products = '$apiPrefix/products';
  static const String categories = '$apiPrefix/categories';
  static const String inventoryStock = '$apiPrefix/inventory/stock';
  static const String inventoryRestock = '$apiPrefix/inventory/restock';
  static const String inventoryAdjustments = '$apiPrefix/inventory/adjustments';
  static const String reportsSummary = '$apiPrefix/reports/summary';
}
