import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/local/database.dart';
import '../../data/repositories/profile_repository.dart';
import '../providers/app_providers.dart';

final profileRepositoryProvider = Provider<ProfileRepository>((ref) {
  return ProfileRepository(
    database: ref.read(databaseProvider),
    pinSecurity: ref.read(pinSecurityProvider),
  );
});

final userProfileStreamProvider =
    StreamProvider.family<LocalUserProfile?, String>((ref, userId) {
  return ref.watch(profileRepositoryProvider).watchProfile(userId);
});

final serverUrlFutureProvider = FutureProvider<String>((ref) {
  return ref.read(profileRepositoryProvider).getServerUrl();
});
