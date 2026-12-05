import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import '../data/local/database.dart';
import '../data/repositories/sync_repository.dart';

/// Background connectivity-aware batch sync worker (SPEC Section 8.5).
/// - Listens to connectivity_plus
/// - Chunks SyncOutbox to max 50 records/batch
/// - Orders shifts(OPEN) -> orders -> shifts(CLOSED)
/// - Retries HTTP 429 / 503 with Exponential Backoff with Jitter
class SyncWorker {
  static const int maxBatchSize = 50;
  static const int maxRetries = 5;
  static const int baseDelayMs = 1000;

  final AppDatabase database;
  final SyncRepository syncRepository;
  final Future<String?> Function() tokenProvider;
  final Connectivity _connectivity;
  final Random _random = Random();

  StreamSubscription<List<ConnectivityResult>>? _subscription;
  bool _isFlushing = false;

  SyncWorker({
    required this.database,
    required this.syncRepository,
    required this.tokenProvider,
    Connectivity? connectivity,
  }) : _connectivity = connectivity ?? Connectivity();

  /// Start listening to connectivity changes and flush when online.
  void start() {
    _subscription?.cancel();
    _subscription = _connectivity.onConnectivityChanged.listen((results) {
      final hasConnection = results.any((r) => r != ConnectivityResult.none);
      if (hasConnection) {
        flushOutbox();
      }
    });
  }

  /// Stop listening to connectivity changes.
  Future<void> dispose() async {
    await _subscription?.cancel();
    _subscription = null;
  }

  /// Orders outbox records strictly: shifts(OPEN) -> orders -> shifts(CLOSED).
  List<SyncOutboxData> orderRecords(List<SyncOutboxData> records) {
    final openShifts = <SyncOutboxData>[];
    final orders = <SyncOutboxData>[];
    final closedShifts = <SyncOutboxData>[];

    for (final rec in records) {
      if (rec.recordType == 'SHIFT') {
        try {
          final decoded = jsonDecode(rec.payloadJson) as Map<String, dynamic>;
          final isClosed = decoded['status'] == 'CLOSED' || decoded['actual_cash'] != null;
          if (isClosed) {
            closedShifts.add(rec);
          } else {
            openShifts.add(rec);
          }
        } catch (_) {
          openShifts.add(rec);
        }
      } else {
        orders.add(rec);
      }
    }

    return [...openShifts, ...orders, ...closedShifts];
  }

  /// Compute exponential backoff delay with full jitter for 429 / 503 retries.
  Duration computeBackoffWithJitter(int attempt) {
    final exponentialMs = baseDelayMs * pow(2, attempt).toInt();
    final jitterMs = _random.nextInt(baseDelayMs);
    return Duration(milliseconds: exponentialMs + jitterMs);
  }

  /// Flush all pending SyncOutbox records in chunks of max 50 records.
  Future<SyncResult> flushOutbox() async {
    if (_isFlushing) {
      return SyncResult(success: true, processed: 0);
    }

    _isFlushing = true;
    try {
      final pendingList = await database.getPendingOutbox();
      if (pendingList.isEmpty) {
        return SyncResult(success: true, processed: 0);
      }

      final token = (await tokenProvider()) ?? '';
      if (token.isEmpty) {
        return SyncResult(
          success: false,
          errorMessage: 'Token perangkat tidak tersedia untuk sinkronisasi.',
        );
      }

      final ordered = orderRecords(pendingList);
      final allAccepted = <String>[];
      final allDuplicate = <String>[];
      final allRejected = <Map<String, dynamic>>[];
      int totalProcessed = 0;

      for (var i = 0; i < ordered.length; i += maxBatchSize) {
        final end = (i + maxBatchSize < ordered.length) ? i + maxBatchSize : ordered.length;
        final chunk = ordered.sublist(i, end);

        final chunkResult = await _sendChunkWithRetry(chunk: chunk, token: token);
        if (!chunkResult.success) {
          return chunkResult;
        }

        totalProcessed += chunkResult.processed;
        allAccepted.addAll(chunkResult.accepted);
        allDuplicate.addAll(chunkResult.duplicate);
        allRejected.addAll(chunkResult.rejected);
      }

      return SyncResult(
        success: true,
        processed: totalProcessed,
        accepted: allAccepted,
        duplicate: allDuplicate,
        rejected: allRejected,
      );
    } catch (e) {
      return SyncResult(
        success: false,
        errorMessage: 'Gagal sinkronisasi batch: $e',
      );
    } finally {
      _isFlushing = false;
    }
  }

  Future<SyncResult> _sendChunkWithRetry({
    required List<SyncOutboxData> chunk,
    required String token,
  }) async {
    for (int attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await syncRepository.syncChunk(chunk: chunk, token: token);
      } on DioException catch (e) {
        final statusCode = e.response?.statusCode;
        final isRetryable = statusCode == 429 || statusCode == 503;
        if (isRetryable && attempt < maxRetries) {
          await Future<void>.delayed(computeBackoffWithJitter(attempt));
          continue;
        }
        return SyncResult(
          success: false,
          errorMessage: 'Gagal menghubungi server (${statusCode ?? "network"}): ${e.message}',
        );
      } catch (e) {
        return SyncResult(
          success: false,
          errorMessage: 'Gagal menghubungi server: $e',
        );
      }
    }

    return SyncResult(
      success: false,
      errorMessage: 'Melebihi batas percobaan ulang sinkronisasi.',
    );
  }
}
