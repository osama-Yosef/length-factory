/// Centralized constants for the Length Factory application.
///
/// Keeping every "magic string" in one place avoids typos when
/// referencing Firestore field/collection names or enum-like values
/// across the Data, Domain and Presentation layers.
library;

/// Firestore collection names.
class FirestoreCollections {
  FirestoreCollections._();

  static const String users = 'users';
  static const String orders = 'orders';

  // v2 (website + factory)
  static const String models = 'models';
  static const String offers = 'offers';
  static const String carts = 'carts';
  static const String productionOrders = 'productionOrders';
  static const String ledger = 'ledger';
  static const String settings = 'settings';
  static const String stats = 'stats';
  static const String securityEvents = 'securityEvents';
  static const String publicConfig = 'publicConfig';

  // Legacy (read-only after migration)
  static const String products = 'products';
  static const String payments = 'payments';
}

/// User roles stored on the `users` document and used for
/// role-based routing + Firestore security rules.
class UserRole {
  UserRole._();

  static const String admin = 'admin';
  static const String customer = 'customer';
  static const String worker = 'worker';

  static const List<String> all = [admin, customer, worker];
  static const List<String> staff = [admin, worker];
}

/// Order lifecycle status (data-model.md → OrderStatus).
class OrderStatus {
  OrderStatus._();

  // v2
  static const String awaitingApproval = 'awaiting_approval';
  static const String rejected = 'rejected';
  static const String inProduction = 'in_production';
  static const String ready = 'ready';
  static const String delivered = 'delivered';
  static const String cancelled = 'cancelled';

  // Legacy values: only read from old documents (migrate-v2 maps them to v2).
  static const String pending = 'pending';
  static const String preparing = 'preparing';
  static const String completed = 'completed';

  static const List<String> v2 = [awaitingApproval, rejected, inProduction, ready, delivered, cancelled];
  static const List<String> legacy = [pending, preparing, completed];

  /// Statuses whose amount is on the customer's account (packages/shared CHARGED_STATUSES).
  static const List<String> charged = [inProduction, ready, delivered];
  static const List<String> all = [...v2, pending, preparing, completed];

  /// Statuses that are still "active" and therefore visible
  /// on the Worker production queue.
  static const List<String> activeForWorker = [inProduction, pending, preparing];
}

/// Payment status of an order (separate from order production status).
class PaymentStatus {
  PaymentStatus._();

  static const String unpaid = 'unpaid';
  static const String partiallyPaid = 'partially_paid';
  static const String paid = 'paid';

  static const List<String> all = [unpaid, partiallyPaid, paid];
}

/// Cloudinary unsigned-upload configuration (used by the Dio client).
///
/// Create an *unsigned* upload preset named [uploadPreset] from the
/// Cloudinary console (Settings → Upload) and put your cloud name here.
class CloudinaryConfig {
  CloudinaryConfig._();

  static const String cloudName = 'dytgdp642';
  static const String uploadPreset = 'length_factory';
  static const String rootFolder = 'length_factory';
  static const String baseUrl = 'https://api.cloudinary.com/v1_1';
}

/// App-level constants (durations, limits).
class AppConstants {
  AppConstants._();

  static const String appName = 'أجسام البخار الفردوس';
  static const String appNameEn = 'ALFARDOS STEAMBODY';

  /// Customer website (T121): customers order there, not in the app. Set at build time:
  /// `--dart-define=SITE_URL=https://...`. Empty → the screen shows no link button.
  static const String siteUrl = String.fromEnvironment('SITE_URL');

  // Animation
  static const Duration shortAnimation = Duration(milliseconds: 200);
  static const Duration mediumAnimation = Duration(milliseconds: 400);

  // Network
  static const Duration connectTimeout = Duration(seconds: 20);
  static const Duration receiveTimeout = Duration(seconds: 60);

  // Validation
  static const int minPasswordLength = 8;
  static const int phoneLength = 11; // Egyptian mobile numbers (e.g. 01XXXXXXXXX)

  // Inventory
  static const int lowStockThreshold = 5;

  /// How long to wait for a freshly-created auth account's Firestore
  /// profile before treating it as missing.
  static const Duration profileLoadTimeout = Duration(seconds: 8);
}
