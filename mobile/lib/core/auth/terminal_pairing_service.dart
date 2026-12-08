import '../security/pin_security_service.dart';
import '../../data/local/database.dart';

/// Decides what a terminal keeps when it pairs again (ADR-0003).
///
/// Re-pairing is the only place that may drop another business's data: sign-out
/// is session-only, so the wipe has to happen here, before the new pairing is
/// written.
class TerminalPairingService {
  final PinSecurityService pinSecurity;
  final AppDatabase database;

  TerminalPairingService({
    required this.pinSecurity,
    required this.database,
  });

  /// Discards the previous tenant's caches when [storeId] or [companyName]
  /// differs from the pairing this terminal already holds. Re-pairing to the
  /// same business and outlet keeps everything, including the sync outbox.
  /// Returns true when cached data was discarded.
  Future<bool> discardPreviousTenant({
    required String storeId,
    required String companyName,
  }) async {
    final cached = await pinSecurity.getStoreInfo();
    if (cached == null) {
      return false;
    }

    final sameStore = cached['id'] == storeId;
    final sameCompany = cached['company_name'] == companyName;
    if (sameStore && sameCompany) {
      return false;
    }

    await pinSecurity.clearTenantData();
    await database.clearLocalSessionData();
    return true;
  }
}
