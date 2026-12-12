import 'package:cloud_functions/cloud_functions.dart';
import 'package:dartz/dartz.dart';

import '../errors/failures.dart';

/// T051 — Single entry point for Cloud Functions calls (region europe-west1).
///
/// Every money and order operation goes through a callable; this client turns
/// the server's `details.reason` into a typed [FunctionFailure] with an Arabic
/// message, so screens never show raw exceptions.
class FunctionsClient {
  static const String region = 'europe-west1';

  final FirebaseFunctions _functions;

  FunctionsClient(this._functions);

  /// Calls [name] with [input] and parses the result with [parse].
  Future<Either<Failure, T>> call<T>(
    String name,
    Map<String, dynamic> input,
    T Function(Object? data) parse,
  ) async {
    try {
      final result = await _functions
          .httpsCallable(name, options: HttpsCallableOptions(timeout: const Duration(seconds: 30)))
          .call<Object?>(input);
      return Right(parse(result.data));
    } on FirebaseFunctionsException catch (e) {
      return Left(mapException(e));
    } catch (_) {
      return Left(FunctionFailure.fromReason('INTERNAL'));
    }
  }

  /// Visible for tests.
  static FunctionFailure mapException(FirebaseFunctionsException e) {
    final details = e.details;
    final reason = details is Map ? details['reason'] as String? : null;
    if (reason == null && (e.code == 'unavailable' || e.code == 'deadline-exceeded')) {
      return FunctionFailure.fromReason('NETWORK');
    }
    return FunctionFailure.fromReason(reason);
  }
}
