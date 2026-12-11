import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import '../data/local/database.dart';
import '../data/repositories/sync_repository.dart';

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
  Timer? _periodicTimer;
  Future<SyncResult>? _inFlightFlush;

  SyncWorker({
    required this.database,
    required this.syncRepository,
    required this.tokenProvider,
    Connectivity? connectivity,
  }) : _connectivity = connectivity ?? Connectivity();

  void start() {
    _subscription?.cancel();
    _subscription = _connectivity.onConnectivityChanged.listen((results) {
      final hasConnection = results.any((r) => r != ConnectivityResult.none);
      if (hasConnection) {
        flushOutbox();
      }
    });
    _periodicTimer?.cancel();
    _periodicTimer = Timer.periodic(const Duration(minutes: 3), (_) async {
      final pending = await database.getPendingOutbox();
      if (pending.isNotEmpty) {
        await flushOutbox();
      }
    });
  }

  Future<void> dispose() async {
    _periodicTimer?.cancel();
    _periodicTimer = null;
    await _subscription?.cancel();
    _subscription = null;
  }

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

  Duration computeBackoffWithJitter(int attempt) {
    final exponentialMs = baseDelayMs * pow(2, attempt).toInt();
    final jitterMs = _random.nextInt(baseDelayMs);
    return Duration(milliseconds: exponentialMs + jitterMs);
  }

  Future<SyncResult> flushOutbox() {
    final existing = _inFlightFlush;
    if (existing != null) {
      return existing;
    }
    final future = _performFlush();
    _inFlightFlush = future;
    future.whenComplete(() {
      if (identical(_inFlightFlush, future)) {
        _inFlightFlush = null;
      }
    });
    return future;
  }

  Future<SyncResult> _performFlush() async {
    try {
      await syncRepository.requeueOrphanedUnsyncedRecords();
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
    }
  }

  Future<SyncResult> _failWithBackoff(List<SyncOutboxData> chunk, SyncResult result) async {
    try {
      await syncRepository.persistRetryBackoff(chunk.map((c) => c.id).toList());
    } catch (_) {}
    return result;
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
        return _failWithBackoff(
          chunk,
          SyncResult(
            success: false,
            errorMessage: 'Gagal menghubungi server (${statusCode ?? "network"}): ${e.message}',
          ),
        );
      } catch (e) {
        return _failWithBackoff(
          chunk,
          SyncResult(
            success: false,
            errorMessage: 'Gagal menghubungi server: $e',
          ),
        );
      }
    }

    return _failWithBackoff(
      chunk,
      SyncResult(
        success: false,
        errorMessage: 'Melebihi batas percobaan ulang sinkronisasi.',
      ),
    );
  }
}
