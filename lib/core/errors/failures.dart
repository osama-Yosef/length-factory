import 'package:equatable/equatable.dart';

/// Domain-level error returned inside `Left` of an `Either`.
///
/// Cubits only ever deal with [Failure]s and show [message] to the user.
abstract class Failure extends Equatable implements Exception {
  final String message;
  const Failure(this.message);

  @override
  List<Object?> get props => [message];

  @override
  String toString() => message;
}

class AuthFailure extends Failure {
  const AuthFailure(super.message);
}

class DatabaseFailure extends Failure {
  const DatabaseFailure(super.message);
}

class ServerFailure extends Failure {
  const ServerFailure(super.message);
}

class ValidationFailure extends Failure {
  const ValidationFailure(super.message);
}

class UnexpectedFailure extends Failure {
  const UnexpectedFailure([super.message = 'حدث خطأ غير متوقع، حاول مرة أخرى']);
}

/// Error returned by a Cloud Function, carrying the fixed `reason` from
/// specs/001-customer-website-orders/contracts/callable-functions.md.
///
/// Messages mirror `packages/shared/src/messages.ts` so the app and the
/// website show the same wording.
class FunctionFailure extends Failure {
  final String reason;

  const FunctionFailure(this.reason, super.message);

  factory FunctionFailure.fromReason(String? reason) {
    final key = reason != null && messagesAr.containsKey(reason) ? reason : 'INTERNAL';
    return FunctionFailure(key, messagesAr[key]!);
  }

  static const Map<String, String> messagesAr = {
    'UNAUTHENTICATED': 'لازم تسجّل دخول الأول.',
    'FORBIDDEN': 'مش مسموح لك بالعملية دي.',
    'ACCOUNT_SUSPENDED': 'الحساب موقوف. تواصل مع المصنع.',
    'INVALID_INPUT': 'البيانات المدخلة مش صحيحة.',
    'RATE_LIMITED': 'محاولات كتير. استنى شوية وجرّب تاني.',
    'NOT_FOUND': 'العنصر المطلوب مش موجود.',
    'OPTION_UNAVAILABLE': 'اختيار من اختياراتك مابقاش متاح.',
    'OFFER_EXPIRED': 'العرض ده خلص.',
    'PRICE_CHANGED': 'الأسعار اتغيّرت. راجع السلة قبل التأكيد.',
    'INVALID_TRANSITION': 'الحالة الحالية للطلب مابتسمحش بالخطوة دي.',
    'STEP_OUT_OF_ORDER': 'لازم المرحلة اللي قبلها تخلص الأول.',
    'UNDO_WINDOW_EXPIRED': 'فاتت فترة التراجع.',
    'WEAK_PASSWORD': 'كلمة المرور ضعيفة. استخدم 8 حروف على الأقل.',
    'BREACHED_PASSWORD': 'كلمة المرور دي ظهرت في تسريبات قبل كده. اختار واحدة تانية.',
    'EMAIL_IN_USE_OR_INVALID': 'مش قادرين نعمل الحساب بالبيانات دي.',
    'INTERNAL': 'حصلت مشكلة. جرّب تاني بعد شوية.',
    'NETWORK': 'مفيش اتصال بالإنترنت. اتأكد من النت وجرّب تاني.',
  };

  @override
  List<Object?> get props => [reason, message];
}
