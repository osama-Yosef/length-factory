import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';

import '../../features/catalog/domain/pricing.dart' show PricingError;
import '../../features/orders/domain/order_pricing.dart';
import '../errors/failures.dart';

/// Thrown inside an operation; becomes a [FunctionFailure] with the same reason the
/// old callables returned, so every screen keeps its Arabic message.
class OperationError implements Exception {
  final String reason;
  const OperationError(this.reason);

  @override
  String toString() => 'OperationError($reason)';
}

/// T135 / T138 — Every order, money and production change (Spark plan: no Cloud Functions).
///
/// Same entry point the app used for callables — `call(name, input, parse)` — but each
/// operation is now ONE Firestore transaction from this device, shaped exactly as
/// `firestore.rules` expects (contracts/client-writes.md). The rules re-check every
/// write on Google's servers: a customer or a worker can never write a price or a
/// balance, and the admin can only move a balance together with its ledger entry.
class OperationsClient {
  final FirebaseFirestore _db;
  final FirebaseAuth _auth;
  final Dio _dio;
  final DateTime Function() _now;

  /// The Cloudflare Worker that signs Cloudinary uploads (research R17).
  final String uploadSignerUrl;

  OperationsClient(
    this._db,
    this._auth, {
    Dio? dio,
    DateTime Function()? now,
    this.uploadSignerUrl = const String.fromEnvironment('UPLOAD_SIGNER_URL'),
  })  : _dio = dio ?? Dio(),
        _now = now ?? DateTime.now;

  static const Duration undoWindow = Duration(minutes: 5);
  static const Duration eventRetention = Duration(days: 365);

  /// Runs operation [name] and parses its result with [parse].
  Future<Either<Failure, T>> call<T>(
    String name,
    Map<String, dynamic> input,
    T Function(Object? data) parse,
  ) async {
    final op = _operations[name];
    if (op == null) return Left(FunctionFailure.fromReason('INTERNAL'));
    try {
      return Right(parse(await op(input)));
    } on OperationError catch (e) {
      return Left(FunctionFailure.fromReason(e.reason));
    } on PricingError catch (e) {
      return Left(FunctionFailure.fromReason(e.reason));
    } on FirebaseException catch (e) {
      return Left(mapException(e));
    } on DioException catch (e) {
      final status = e.response?.statusCode;
      return Left(FunctionFailure.fromReason(status == 401 || status == 403 ? 'FORBIDDEN' : 'NETWORK'));
    } catch (_) {
      return Left(FunctionFailure.fromReason('INTERNAL'));
    }
  }

  /// Visible for tests.
  static FunctionFailure mapException(FirebaseException e) => FunctionFailure.fromReason(switch (e.code) {
        'permission-denied' => 'FORBIDDEN',
        'unauthenticated' => 'UNAUTHENTICATED',
        'unavailable' || 'deadline-exceeded' => 'NETWORK',
        'not-found' => 'NOT_FOUND',
        _ => 'INTERNAL',
      });

  late final Map<String, Future<Object?> Function(Map<String, dynamic>)> _operations = {
    'approveOrder': _approveOrder,
    'rejectOrder': _rejectOrder,
    'cancelOrder': _cancelOrder,
    'markDelivered': _markDelivered,
    'recordPayment': (i) => _ledgerEntry(i, payment: true),
    'adjustBalance': (i) => _ledgerEntry(i, payment: false),
    'setCustomerActive': _setCustomerActive,
    'setCustomerVerified': _setCustomerVerified,
    'advanceProductionStep': _advanceStep,
    'undoProductionStep': _undoStep,
    'setWorkerNote': _setWorkerNote,
    'getUploadSignature': _uploadSignature,
  };

  // ───────────────────────── helpers ─────────────────────────

  String get _uid => _auth.currentUser?.uid ?? (throw const OperationError('UNAUTHENTICATED'));

  DocumentReference<Map<String, dynamic>> _user(String uid) => _db.doc('users/$uid');
  DocumentReference<Map<String, dynamic>> _order(String id) => _db.doc('orders/$id');
  DocumentReference<Map<String, dynamic>> _prod(String id) => _db.doc('productionOrders/$id');
  DocumentReference<Map<String, dynamic>> get _delivery => _db.doc('publicConfig/delivery');

  Future<({String uid, String name, String role})> _me(Transaction tx) async {
    final snap = await tx.get(_user(_uid));
    final d = snap.data() ?? (throw const OperationError('FORBIDDEN'));
    if (d['isActive'] != true) throw const OperationError('ACCOUNT_SUSPENDED');
    return (uid: snap.id, name: '${d['name'] ?? ''}', role: '${d['role'] ?? ''}');
  }

  void _requireAdmin(({String uid, String name, String role}) me) {
    if (me.role != 'admin') throw const OperationError('FORBIDDEN');
  }

  Map<String, dynamic> _event(String type, ({String uid, String name, String role}) me, String targetUid,
          [Map<String, dynamic>? details]) =>
      {
        'type': type,
        'actor': {'uid': me.uid, 'role': me.role},
        'targetUid': targetUid,
        if (details != null) 'details': details,
        'createdAt': FieldValue.serverTimestamp(),
        'expireAt': Timestamp.fromDate(_now().add(eventRetention)),
      };

  static int _int(Object? v) => (v as num?)?.toInt() ?? 0;

  /// The account fields after [amountCents] moves (same split as the old ledger.ts).
  static Map<String, dynamic> _accountAfter(Map<String, dynamic> customer, String type, int amountCents) {
    final charge = type == 'order_reversal' || amountCents > 0;
    return {
      'balanceCents': _int(customer['balanceCents']) + amountCents,
      if (charge) 'totalChargedCents': _int(customer['totalChargedCents']) + amountCents,
      if (!charge) 'totalPaidCents': _int(customer['totalPaidCents']) - amountCents,
    };
  }

  // ───────────────────────── orders (admin) ─────────────────────────

  /// awaiting_approval → in_production, priced now from the catalog.
  /// `auto: true` (AutoApprover) refuses with PRICE_CHANGED when the price differs
  /// from what the customer saw, so the admin decides.
  Future<Object?> _approveOrder(Map<String, dynamic> input) async {
    final orderId = input['orderId'] as String;
    final auto = input['auto'] == true;
    // Queries cannot run inside a transaction; active offers are read just before.
    final offerDocs = await _db.collection('offers').where('isActive', isEqualTo: true).get();
    final offers = {for (final d in offerDocs.docs) d.id: d.data()};

    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final orderSnap = await tx.get(_order(orderId));
      final order = orderSnap.data() ?? (throw const OperationError('NOT_FOUND'));
      if (order['status'] != 'awaiting_approval') throw const OperationError('INVALID_TRANSITION');
      final customerId = order['customerId'] as String;
      final customer = (await tx.get(_user(customerId))).data() ?? (throw const OperationError('NOT_FOUND'));

      final choiceLines = (order['lines'] as List<dynamic>).map((l) => Map<String, dynamic>.from(l as Map)).toList();
      final modelIds = <String>{
        for (final l in choiceLines)
          if (l['kind'] == 'bundle')
            for (final s in (l['selections'] as List<dynamic>? ?? [])) (s as Map)['modelId'] as String
          else
            l['modelId'] as String,
      };
      final models = <String, Map<String, dynamic>>{};
      for (final id in modelIds) {
        final m = (await tx.get(_db.doc('models/$id'))).data();
        if (m == null) throw const OperationError('OPTION_UNAVAILABLE');
        models[id] = m;
      }
      final counterRef = _db.doc('counters/orders');
      final next = _int((await tx.get(counterRef)).data()?['next']);
      final number = next == 0 ? 1001 : next;
      final delivery = (await tx.get(_delivery)).data();
      final openOrders = _int(delivery?['openOrders']);

      final now = _now();
      final priced = priceOrder(choiceLines: choiceLines, models: models, offers: offers, now: now);
      if (auto && priced.totalCents != _int(order['estimatedTotalCents'])) {
        throw const OperationError('PRICE_CHANGED');
      }
      final settings = DeliverySettings.fromMap(delivery);
      final days = estimateDeliveryDays(openOrders, settings);
      final orderNumber = 'LF-$number';
      final charged = priced.totalCents > 0;
      final chargeId = _db.collection('ledger').doc().id;
      final eventId = chargeId;

      tx.update(_order(orderId), {
        'status': 'in_production',
        'orderNumber': orderNumber,
        'lines': priced.lines,
        'subtotalCents': priced.subtotalCents,
        'discountCents': priced.discountCents,
        'totalCents': priced.totalCents,
        'approvedAt': FieldValue.serverTimestamp(),
        'approvedBy': {'uid': me.uid, 'name': me.name},
        if (charged) 'chargeLedgerId': chargeId,
        'estimatedDays': days,
        'estimatedReadyDate': Timestamp.fromDate(DateTime.parse('${estimateReadyDate(now, days, settings)}T10:00:00Z')),
        'production': <String, dynamic>{},
      });
      final account = charged ? _accountAfter(customer, 'order_charge', priced.totalCents) : <String, dynamic>{};
      if (charged) {
        tx.set(_db.doc('ledger/$chargeId'), {
          'customerId': customerId,
          'type': 'order_charge',
          'amountCents': priced.totalCents,
          'orderId': orderId,
          'actor': {'uid': me.uid, 'role': me.role},
          'balanceAfterCents': account['balanceCents'],
          'createdAt': FieldValue.serverTimestamp(),
        });
      }
      final pending = _int(customer['pendingOrders']);
      final verifyNow = customer['verified'] != true;
      final accountUpdate = {
        ...account,
        if (charged) 'lastLedgerId': chargeId,
        if (pending > 0) 'pendingOrders': pending - 1,
        if (verifyNow) 'verified': true,
        if (verifyNow) 'lastEventId': eventId,
      };
      if (accountUpdate.isNotEmpty) tx.update(_user(customerId), accountUpdate);
      tx.set(
        _db.doc('securityEvents/$eventId'),
        _event('order_approved', me, customerId, {'orderId': orderId, 'totalCents': priced.totalCents, 'auto': auto}),
      );
      tx.set(_prod(orderId), {
        'orderNumber': orderNumber,
        'customerName': '${order['customerName'] ?? ''}',
        'lines': priced.productionLines,
        if (order['customerNote'] is String && (order['customerNote'] as String).isNotEmpty)
          'customerNote': order['customerNote'],
        'production': <String, dynamic>{},
        'stage': 'cutting',
        'queuedAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      tx.set(counterRef, {'next': number + 1});
      tx.set(_delivery, {'openOrders': openOrders + 1, 'updatedAt': FieldValue.serverTimestamp()},
          SetOptions(merge: true));
      return {'orderId': orderId, 'orderNumber': orderNumber, 'totalCents': priced.totalCents};
    });
  }

  Future<Object?> _rejectOrder(Map<String, dynamic> input) {
    final orderId = input['orderId'] as String;
    final reason = (input['reason'] as String).trim();
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final order = (await tx.get(_order(orderId))).data() ?? (throw const OperationError('NOT_FOUND'));
      if (order['status'] != 'awaiting_approval') throw const OperationError('INVALID_TRANSITION');
      final customerId = order['customerId'] as String;
      final pending = _int((await tx.get(_user(customerId))).data()?['pendingOrders']);
      tx.update(_order(orderId), {
        'status': 'rejected',
        'rejectionReason': reason,
        'rejectedAt': FieldValue.serverTimestamp(),
        'rejectedBy': {'uid': me.uid, 'name': me.name},
      });
      if (pending > 0) tx.update(_user(customerId), {'pendingOrders': pending - 1});
      tx.set(_db.collection('securityEvents').doc(), _event('order_rejected', me, customerId, {'orderId': orderId}));
      return {'orderId': orderId, 'status': 'rejected'};
    });
  }

  /// Undoes everything the order caused (charge, factory slot, pending count).
  Future<Object?> _cancelOrder(Map<String, dynamic> input) {
    final orderId = input['orderId'] as String;
    final reason = (input['reason'] as String).trim();
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final order = (await tx.get(_order(orderId))).data() ?? (throw const OperationError('NOT_FOUND'));
      final status = order['status'] as String?;
      if (!const ['awaiting_approval', 'in_production', 'ready'].contains(status)) {
        throw const OperationError('INVALID_TRANSITION');
      }
      final customerId = order['customerId'] as String;
      final customer = (await tx.get(_user(customerId))).data() ?? const <String, dynamic>{};
      final openOrders = _int((await tx.get(_delivery)).data()?['openOrders']);
      final total = _int(order['totalCents']);
      final charged = status != 'awaiting_approval' && total > 0;
      final reversalId = _db.collection('ledger').doc().id;

      tx.update(_order(orderId), {
        'status': 'cancelled',
        'cancelReason': reason,
        'cancelledAt': FieldValue.serverTimestamp(),
        'cancelledBy': {'uid': me.uid, 'name': me.name},
        'cancelledFrom': status,
        if (charged) 'reversalLedgerId': reversalId,
      });
      if (charged) {
        final account = _accountAfter(customer, 'order_reversal', -total);
        tx.set(_db.doc('ledger/$reversalId'), {
          'customerId': customerId,
          'type': 'order_reversal',
          'amountCents': -total,
          'orderId': orderId,
          'reason': reason,
          'actor': {'uid': me.uid, 'role': me.role},
          'balanceAfterCents': account['balanceCents'],
          'createdAt': FieldValue.serverTimestamp(),
        });
        tx.update(_user(customerId), {...account, 'lastLedgerId': reversalId});
      } else if (status == 'awaiting_approval' && _int(customer['pendingOrders']) > 0) {
        tx.update(_user(customerId), {'pendingOrders': _int(customer['pendingOrders']) - 1});
      }
      if (status != 'awaiting_approval') tx.delete(_prod(orderId));
      if (status == 'in_production' && openOrders > 0) {
        tx.set(_delivery, {'openOrders': openOrders - 1, 'updatedAt': FieldValue.serverTimestamp()},
            SetOptions(merge: true));
      }
      tx.set(
        _db.doc('securityEvents/${charged ? reversalId : _db.collection('securityEvents').doc().id}'),
        _event('order_cancelled', me, customerId,
            {'orderId': orderId, 'from': status, 'reversedCents': charged ? total : 0}),
      );
      return {'orderId': orderId, 'reversedCents': charged ? total : 0};
    });
  }

  Future<Object?> _markDelivered(Map<String, dynamic> input) {
    final orderId = input['orderId'] as String;
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final order = (await tx.get(_order(orderId))).data() ?? (throw const OperationError('NOT_FOUND'));
      if (order['status'] != 'ready') throw const OperationError('INVALID_TRANSITION');
      tx.update(_order(orderId), {
        'status': 'delivered',
        'deliveredAt': FieldValue.serverTimestamp(),
        'deliveredBy': {'uid': me.uid, 'name': me.name},
      });
      tx.delete(_prod(orderId));
      return {'orderId': orderId, 'status': 'delivered'};
    });
  }

  // ───────────────────────── money (admin) ─────────────────────────

  /// A payment (money received, stored negative) or an adjustment (either sign, with a
  /// reason). The entry id is the idempotency key: a double tap returns the first result.
  Future<Object?> _ledgerEntry(Map<String, dynamic> input, {required bool payment}) {
    final customerId = input['customerId'] as String;
    final key = input['idempotencyKey'] as String;
    final raw = _int(input['amountCents']);
    final amount = payment ? -raw : raw;
    final type = payment ? 'payment' : 'adjustment';
    final reason = (input['reason'] as String?)?.trim();
    final note = (input['note'] as String?)?.trim();
    if (payment ? raw <= 0 : raw == 0) throw const OperationError('INVALID_INPUT');
    if (!payment && (reason == null || reason.length < 3 || reason.length > 300)) {
      throw const OperationError('INVALID_INPUT');
    }
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final entryRef = _db.doc('ledger/$key');
      final existing = await tx.get(entryRef);
      if (existing.exists) return {'balanceAfterCents': _int(existing.data()?['balanceAfterCents'])};
      final customer = (await tx.get(_user(customerId))).data() ?? (throw const OperationError('NOT_FOUND'));
      if (customer['role'] != 'customer') throw const OperationError('INVALID_INPUT');
      final account = _accountAfter(customer, type, amount);
      tx.set(entryRef, {
        'customerId': customerId,
        'type': type,
        'amountCents': amount,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
        if (note != null && note.isNotEmpty) 'note': note,
        'actor': {'uid': me.uid, 'role': me.role},
        'balanceAfterCents': account['balanceCents'],
        'createdAt': FieldValue.serverTimestamp(),
      });
      tx.update(_user(customerId), {...account, 'lastLedgerId': key});
      tx.set(
        _db.doc('securityEvents/$key'),
        _event(payment ? 'payment_recorded' : 'adjustment', me, customerId, {'amountCents': amount}),
      );
      return {'balanceAfterCents': account['balanceCents']};
    });
  }

  Future<Object?> _setCustomerActive(Map<String, dynamic> input) => _customerFlag(
        input['customerId'] as String,
        'isActive',
        input['active'] == true,
        input['active'] == true ? 'customer_reactivated' : 'customer_suspended',
      );

  Future<Object?> _setCustomerVerified(Map<String, dynamic> input) =>
      _customerFlag(input['customerId'] as String, 'verified', input['verified'] == true, 'customer_verified');

  Future<Object?> _customerFlag(String customerId, String field, bool value, String eventType) {
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      _requireAdmin(me);
      final customer = (await tx.get(_user(customerId))).data() ?? (throw const OperationError('NOT_FOUND'));
      if (customer['role'] != 'customer') throw const OperationError('FORBIDDEN');
      if (customer[field] == value) return {'customerId': customerId};
      final eventRef = _db.collection('securityEvents').doc();
      tx.update(_user(customerId), {field: value, 'lastEventId': eventRef.id});
      tx.set(eventRef, _event(eventType, me, customerId, {field: value}));
      return {'customerId': customerId};
    });
  }

  // ───────────────────────── production (worker / admin) ─────────────────────────

  static const _stepField = {'cut': 'cutAt', 'weld': 'weldedAt', 'paint': 'paintedAt'};
  static const _stepBy = {'cut': 'cutBy', 'weld': 'weldedBy', 'paint': 'paintedBy'};

  static String stageOf(Map<String, dynamic> p) => !p.containsKey('cutAt')
      ? 'cutting'
      : !p.containsKey('weldedAt')
          ? 'welding'
          : !p.containsKey('paintedAt')
              ? 'painting'
              : 'done';

  /// Records cut → weld → paint in order. The worker never reads the order (prices):
  /// it updates the order's step fields blind, and the rules check both copies match.
  Future<Object?> _advanceStep(Map<String, dynamic> input) {
    final orderId = input['orderId'] as String;
    final step = input['step'] as String;
    final field = _stepField[step] ?? (throw const OperationError('INVALID_INPUT'));
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      if (me.role != 'worker' && me.role != 'admin') throw const OperationError('FORBIDDEN');
      final prod = (await tx.get(_prod(orderId))).data() ?? (throw const OperationError('NOT_FOUND'));
      final production = Map<String, dynamic>.from(prod['production'] as Map? ?? const {});
      if (production.containsKey(field)) {
        final s = stageOf(production);
        return {'orderId': orderId, 'stage': s == 'done' ? 'ready' : s};
      }
      final allowed = switch (step) {
        'cut' => true,
        'weld' => production.containsKey('cutAt'),
        _ => production.containsKey('weldedAt'),
      };
      if (!allowed) throw const OperationError('STEP_OUT_OF_ORDER');
      final paint = step == 'paint';
      final openOrders = paint ? _int((await tx.get(_delivery)).data()?['openOrders']) : 0;

      final by = {'uid': me.uid, 'name': me.name};
      final next = {...production, field: FieldValue.serverTimestamp(), _stepBy[step]!: by};
      final stage = stageOf({...production, field: true});
      final lastStep = {'step': step, 'at': FieldValue.serverTimestamp(), 'by': by};
      tx.update(_prod(orderId), {
        'production': next,
        'lastStep': lastStep,
        'stage': stage,
        'updatedAt': FieldValue.serverTimestamp(),
      });
      tx.update(_order(orderId), {
        'production': next,
        'lastStep': lastStep,
        if (paint) 'status': 'ready',
        if (paint) 'readyAt': FieldValue.serverTimestamp(),
      });
      if (paint && openOrders > 0) {
        tx.update(_delivery, {'openOrders': openOrders - 1, 'updatedAt': FieldValue.serverTimestamp()});
      }
      return {'orderId': orderId, 'stage': paint ? 'ready' : stage};
    });
  }

  /// The last step only, within 5 minutes, by the worker who recorded it or an admin.
  Future<Object?> _undoStep(Map<String, dynamic> input) {
    final orderId = input['orderId'] as String;
    return _db.runTransaction((tx) async {
      final me = await _me(tx);
      if (me.role != 'worker' && me.role != 'admin') throw const OperationError('FORBIDDEN');
      final prod = (await tx.get(_prod(orderId))).data() ?? (throw const OperationError('NOT_FOUND'));
      final last = prod['lastStep'] as Map?;
      if (last == null) throw const OperationError('INVALID_TRANSITION');
      final at = last['at'];
      if (at is Timestamp && _now().difference(at.toDate()) > undoWindow) {
        throw const OperationError('UNDO_WINDOW_EXPIRED');
      }
      if ((last['by'] as Map?)?['uid'] != me.uid && me.role != 'admin') throw const OperationError('FORBIDDEN');
      final step = last['step'] as String;
      final paint = step == 'paint';
      final openOrders = paint ? _int((await tx.get(_delivery)).data()?['openOrders']) : 0;

      final production = Map<String, dynamic>.from(prod['production'] as Map? ?? const {})
        ..remove(_stepField[step])
        ..remove(_stepBy[step]);
      final stage = stageOf(production);
      tx.update(_prod(orderId), {
        'production': production,
        'lastStep': FieldValue.delete(),
        'stage': stage,
        'updatedAt': FieldValue.serverTimestamp(),
      });
      tx.update(_order(orderId), {
        'production': production,
        'lastStep': FieldValue.delete(),
        if (paint) 'status': 'in_production',
        if (paint) 'readyAt': FieldValue.delete(),
      });
      if (paint) {
        tx.set(_delivery, {'openOrders': openOrders + 1, 'updatedAt': FieldValue.serverTimestamp()},
            SetOptions(merge: true));
      }
      return {'orderId': orderId, 'stage': stage};
    });
  }

  Future<Object?> _setWorkerNote(Map<String, dynamic> input) async {
    final orderId = input['orderId'] as String;
    final note = (input['note'] as String).trim();
    if (note.length > 500) throw const OperationError('INVALID_INPUT');
    final batch = _db.batch()
      ..update(_prod(orderId), {'workerNote': note, 'updatedAt': FieldValue.serverTimestamp()})
      ..update(_order(orderId), {'workerNote': note});
    await batch.commit();
    return {'orderId': orderId};
  }

  // ───────────────────────── uploads (admin) ─────────────────────────

  /// Signature from the Cloudflare Worker (it checks the ID token and the admin role).
  Future<Object?> _uploadSignature(Map<String, dynamic> input) async {
    if (uploadSignerUrl.isEmpty) throw const OperationError('INTERNAL');
    final token = await _auth.currentUser?.getIdToken() ?? (throw const OperationError('UNAUTHENTICATED'));
    final res = await _dio.post<Map<String, dynamic>>(
      '$uploadSignerUrl/sign',
      data: input,
      options: Options(headers: {'Authorization': 'Bearer $token'}),
    );
    return res.data ?? (throw const OperationError('INTERNAL'));
  }
}
