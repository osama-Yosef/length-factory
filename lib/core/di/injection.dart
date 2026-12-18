import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:get_it/get_it.dart';
import 'package:uuid/uuid.dart';

import '../../features/accounts/data/datasources/accounts_remote_data_source.dart';
import '../../features/accounts/data/repositories/accounts_repository_impl.dart';
import '../../features/accounts/domain/repositories/accounts_repository.dart';
import '../../features/accounts/domain/usecases/accounts_usecases.dart';
import '../../features/accounts/presentation/cubit/account_actions_cubit.dart';
import '../../features/accounts/presentation/cubit/payments_cubit.dart';
import '../../features/accounts/presentation/cubit/users_cubit.dart';
import '../../features/auth/data/datasources/auth_remote_data_source.dart';
import '../../features/auth/data/repositories/auth_repository_impl.dart';
import '../../features/auth/domain/repositories/auth_repository.dart';
import '../../features/auth/domain/usecases/auth_usecases.dart';
import '../../features/auth/presentation/cubit/auth_cubit.dart';
import '../../features/auth/presentation/cubit/auth_form_cubit.dart';
import '../../features/dashboard/data/production_stats_source.dart';
import '../../features/dashboard/domain/usecases/watch_dashboard_stats.dart';
import '../../features/dashboard/presentation/cubit/dashboard_cubit.dart';
import '../../features/offers/data/datasources/offers_remote_data_source.dart';
import '../../features/offers/data/repositories/offers_repository_impl.dart';
import '../../features/offers/domain/repositories/offers_repository.dart';
import '../../features/offers/domain/usecases/offer_usecases.dart';
import '../../features/offers/presentation/cubit/offer_actions_cubit.dart';
import '../../features/offers/presentation/cubit/offers_cubit.dart';
import '../../features/orders/data/datasources/order_remote_data_source.dart';
import '../../features/orders/data/repositories/order_repository_impl.dart';
import '../../features/orders/data/services/invoice_pdf_service.dart';
import '../../features/orders/domain/repositories/order_repository.dart';
import '../../features/orders/domain/usecases/order_usecases.dart';
import '../../features/orders/presentation/cubit/order_actions_cubit.dart';
import '../../features/orders/presentation/cubit/orders_cubit.dart';
import '../../features/production/data/datasources/production_remote_data_source.dart';
import '../../features/production/data/repositories/production_repository_impl.dart';
import '../../features/production/data/services/work_order_pdf_service.dart';
import '../../features/production/domain/repositories/production_repository.dart';
import '../../features/production/domain/usecases/production_usecases.dart';
import '../../features/production/presentation/cubit/production_queue_cubit.dart';
import '../../features/products/data/datasources/product_remote_data_source.dart';
import '../../features/products/data/repositories/product_repository_impl.dart';
import '../../features/products/domain/repositories/product_repository.dart';
import '../../features/products/domain/usecases/product_usecases.dart';
import '../../features/products/presentation/cubit/product_actions_cubit.dart';
import '../../features/products/presentation/cubit/products_cubit.dart';
import '../../features/accounts/presentation/cubit/ledger_cubit.dart';
import '../../features/catalog/data/datasources/catalog_remote_data_source.dart';
import '../../features/catalog/data/repositories/catalog_repository_impl.dart';
import '../../features/catalog/domain/repositories/catalog_repository.dart';
import '../../features/catalog/domain/usecases/catalog_usecases.dart';
import '../../features/catalog/presentation/cubit/admin_models_cubit.dart';
import '../../features/catalog/presentation/cubit/model_actions_cubit.dart';
import '../network/dio_client.dart';
import '../services/orders_seen_store.dart';
import '../../features/catalog/data/catalog_publisher.dart';
import '../../features/orders/domain/auto_approver.dart';
import '../services/operations_client.dart';
import '../services/image_upload_service.dart';
import '../../features/catalog/data/services/auto_masker.dart';

/// Global service locator.
final GetIt sl = GetIt.instance;

/// Registers every dependency: External → Data → Domain → Presentation.
///
/// Singletons: stateless services/repositories and app-wide Cubits
/// (session). Factories: screen-scoped Cubits (a fresh instance
/// per screen, closed automatically by `BlocProvider`).
Future<void> initDependencies() async {
  // ───────────── External ─────────────
  sl
    ..registerLazySingleton<FirebaseAuth>(() => FirebaseAuth.instance)
    ..registerLazySingleton<FirebaseFirestore>(() => FirebaseFirestore.instance)
    ..registerLazySingleton<Dio>(DioClient.create)
    ..registerLazySingleton<Uuid>(() => const Uuid());

  // ───────────── Core services ─────────────
  sl
    ..registerLazySingleton<OperationsClient>(() => OperationsClient(sl(), sl(), dio: sl()))
    ..registerLazySingleton<ImageUploadService>(() => CloudinaryImageUploadService(sl()))
    ..registerLazySingleton(() => SignedImageUploader(sl(), sl()))
    ..registerLazySingleton(() => AutoMasker(sl(), sl()))
    ..registerLazySingleton<InvoicePdfService>(InvoicePdfService.new)
    ..registerLazySingleton<OrdersSeenStore>(OrdersSeenStore.new)
    ..registerLazySingleton(() => AutoApprover(sl(), sl()));

  // ───────────── Data sources ─────────────
  sl
    ..registerLazySingleton<AuthRemoteDataSource>(() => AuthRemoteDataSourceImpl(sl(), sl()))
    ..registerLazySingleton<ProductRemoteDataSource>(() => ProductRemoteDataSourceImpl(sl(), sl()))
    ..registerLazySingleton<OrderRemoteDataSource>(() => OrderRemoteDataSourceImpl(sl()))
    ..registerLazySingleton<AccountsRemoteDataSource>(() => AccountsRemoteDataSourceImpl(sl(), firebaseSecondaryAuth));

  // ───────────── Repositories ─────────────
  sl
    ..registerLazySingleton<AuthRepository>(() => AuthRepositoryImpl(sl()))
    ..registerLazySingleton<ProductRepository>(() => ProductRepositoryImpl(sl()))
    ..registerLazySingleton<OrderRepository>(() => OrderRepositoryImpl(sl()))
    ..registerLazySingleton<AccountsRepository>(() => AccountsRepositoryImpl(sl(), sl()))
    ..registerLazySingleton(() => CatalogPublisher(sl(), sl()))
    ..registerLazySingleton(() => CatalogRemoteDataSource(sl(), sl()))
    ..registerLazySingleton<CatalogRepository>(() => CatalogRepositoryImpl(sl()));

  // ───────────── Use cases ─────────────
  sl
    // auth
    ..registerLazySingleton(() => WatchSessionUseCase(sl()))
    ..registerLazySingleton(() => SignInUseCase(sl()))
    ..registerLazySingleton(() => RegisterCustomerUseCase(sl()))
    ..registerLazySingleton(() => SendPasswordResetUseCase(sl()))
    ..registerLazySingleton(() => SignOutUseCase(sl()))
    // products
    ..registerLazySingleton(() => WatchProductsUseCase(sl()))
    ..registerLazySingleton(() => AddProductUseCase(sl()))
    ..registerLazySingleton(() => UpdateProductUseCase(sl()))
    ..registerLazySingleton(() => SetProductActiveUseCase(sl()))
    // orders
    ..registerLazySingleton(() => WatchOrdersUseCase(sl()))
    ..registerLazySingleton(() => SetWorkerNoteUseCase(sl()))
    ..registerLazySingleton(() => CancelOrderUseCase(sl()))
    ..registerLazySingleton(() => MarkDeliveredUseCase(sl()))
    ..registerLazySingleton(() => ProductionRemoteDataSource(sl()))
    ..registerLazySingleton<ProductionRepository>(() => ProductionRepositoryImpl(sl(), sl()))
    ..registerLazySingleton(() => WorkOrderPdfService())
    ..registerLazySingleton(() => WatchProductionQueueUseCase(sl()))
    ..registerLazySingleton(() => AdvanceProductionStepUseCase(sl()))
    ..registerLazySingleton(() => UndoProductionStepUseCase(sl()))
    ..registerLazySingleton(() => SetProductionNoteUseCase(sl()))
    ..registerLazySingleton(() => ApproveOrderUseCase(sl()))
    ..registerLazySingleton(() => RejectOrderUseCase(sl()))
    // accounts
    ..registerLazySingleton(() => WatchCustomersUseCase(sl()))
    ..registerLazySingleton(() => WatchStaffUseCase(sl()))
    ..registerLazySingleton(() => WatchPaymentsUseCase(sl()))
    ..registerLazySingleton(() => RecordPaymentUseCase(sl()))
    ..registerLazySingleton(() => SetUserActiveUseCase(sl()))
    ..registerLazySingleton(() => CreateStaffAccountUseCase(sl()))
    ..registerLazySingleton(() => UpdateProfileUseCase(sl()))
    ..registerLazySingleton(() => WatchLedgerUseCase(sl()))
    ..registerLazySingleton(() => AdjustBalanceUseCase(sl()))
    ..registerLazySingleton(() => SetCustomerVerifiedUseCase(sl()))
    // catalog
    ..registerLazySingleton(() => WatchModelsUseCase(sl()))
    ..registerLazySingleton(() => SaveModelUseCase(sl()))
    ..registerLazySingleton(() => SetModelStatusUseCase(sl()))
    // dashboard
    ..registerLazySingleton(() => WatchDashboardStatsUseCase(sl(), sl(), sl()))
    ..registerLazySingleton(() => ProductionStatsSource(sl()))
    ..registerLazySingleton(() => OffersRemoteDataSource(sl(), sl()))
    ..registerLazySingleton<OffersRepository>(() => OffersRepositoryImpl(sl()))
    ..registerLazySingleton(() => WatchOffersUseCase(sl()))
    ..registerLazySingleton(() => SaveOfferUseCase(sl()))
    ..registerLazySingleton(() => SetOfferActiveUseCase(sl()))
    ..registerLazySingleton(() => DeleteOfferUseCase(sl()))
    ..registerFactory(() => OffersCubit(sl()))
    ..registerFactory(() => OfferActionsCubit(sl(), sl()));

  // ───────────── Cubits ─────────────
  sl
    // app-wide
    ..registerLazySingleton(() => AuthCubit(sl(), sl()))
    // screen-scoped
    ..registerFactory(() => AuthFormCubit(sl(), sl(), sl()))
    ..registerFactory(() => ProductsCubit(sl()))
    ..registerFactory(() => ProductActionsCubit(sl(), sl(), sl()))
    ..registerFactory(() => OrdersCubit(sl(), seenStore: sl()))
    ..registerFactory(() => OrderActionsCubit(sl(), sl(), sl(), sl(), sl()))
    ..registerFactory(() => UsersCubit(sl(), sl()))
    ..registerFactory(() => PaymentsCubit(sl()))
    ..registerFactory(() => LedgerCubit(sl()))
    ..registerFactory(() => AccountActionsCubit(sl(), sl(), sl(), sl(), sl(), sl()))
    ..registerFactory(() => DashboardCubit(sl(), sl()))
    ..registerFactory(() => ProductionQueueCubit(sl(), sl(), sl(), sl()))
    ..registerFactory(() => AdminModelsCubit(sl()))
    ..registerFactory(() => ModelActionsCubit(sl()));
}
