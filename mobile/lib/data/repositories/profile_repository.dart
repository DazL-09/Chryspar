import '../../core/constants/api_constants.dart';
import '../../core/security/pin_security_service.dart';
import '../local/database.dart';

class ProfileRepository {
  const ProfileRepository({
    required this.database,
    required this.pinSecurity,
  });

  final AppDatabase database;
  final PinSecurityService pinSecurity;

  Stream<LocalUserProfile?> watchProfile(String userId) {
    if (userId.isEmpty) return Stream.value(null);
    return database.watchUserProfile(userId);
  }

  Future<String> getServerUrl() async {
    final url = await pinSecurity.getServerUrl();
    return (url != null && url.isNotEmpty) ? url : ApiConstants.defaultBaseUrl;
  }
}
