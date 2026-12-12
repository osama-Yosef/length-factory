import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/di/injection.dart';
import 'core/services/functions_client.dart';
import 'firebase_options.dart';

/// `flutter run --dart-define=USE_EMULATORS=true` talks to the local Firebase emulators.
const bool useEmulators = bool.fromEnvironment('USE_EMULATORS');

/// reCAPTCHA Enterprise site key for the web build (docs/security-setup.md).
const String recaptchaSiteKey = String.fromEnvironment('RECAPTCHA_SITE_KEY');

/// Project the local emulators run (package.json → `emulators`, the seed, the website).
const String emulatorProjectId = 'demo-length-factory';

/// With the emulators the app must use the same project id as the emulator data;
/// a `demo-` project also guarantees no call ever reaches real Google services.
FirebaseOptions firebaseOptions() {
  final options = DefaultFirebaseOptions.currentPlatform;
  return useEmulators ? options.copyWith(projectId: emulatorProjectId) : options;
}

/// Shared start-up for the main app (lib/main.dart) and the factory app
/// (lib/main_factory.dart): Firebase, App Check, emulators, date symbols and DI.
Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();

  try {
    await Firebase.initializeApp(options: firebaseOptions());
  } catch (_) {
    // Already initialized on the native layer — safe to ignore.
  }

  await activateAppCheck();
  if (useEmulators) await connectEmulators();

  await initializeDateFormatting('ar');
  await initDependencies();
}

/// T052 — App Check: Cloud Functions reject calls without a valid token.
///  - Android: Play Integrity (debug provider in debug builds / on the emulators).
///  - Web: reCAPTCHA Enterprise.
///  - Windows: debug provider. Each office/factory PC has its own token, registered in
///    the Firebase console and stored in the PC's `APP_CHECK_DEBUG_TOKEN` environment
///    variable — never inside the app (docs/security-setup.md).
Future<void> activateAppCheck() async {
  // The emulators do not check App Check, and there is no App Check emulator.
  if (useEmulators) return;
  if (kIsWeb && recaptchaSiteKey.isEmpty) return;
  final platform = defaultTargetPlatform;
  final supported = kIsWeb ||
      platform == TargetPlatform.android ||
      platform == TargetPlatform.iOS ||
      platform == TargetPlatform.windows;
  if (!supported) return;

  try {
    await FirebaseAppCheck.instance.activate(
      providerAndroid: kDebugMode ? const AndroidDebugProvider() : const AndroidPlayIntegrityProvider(),
      providerApple: kDebugMode ? const AppleDebugProvider() : const AppleDeviceCheckProvider(),
      providerWeb: kIsWeb ? ReCaptchaEnterpriseProvider(recaptchaSiteKey) : null,
      providerWindows: const WindowsDebugProvider(),
    );
  } catch (e) {
    // Never block app start; protected calls will fail with a clear error instead.
    debugPrint('App Check activation failed: $e');
  }
}

/// Points Auth, Firestore and Functions at the local emulators.
/// The Android emulator reaches the host machine through 10.0.2.2.
Future<void> connectEmulators() async {
  final host = !kIsWeb && defaultTargetPlatform == TargetPlatform.android ? '10.0.2.2' : '127.0.0.1';
  await FirebaseAuth.instance.useAuthEmulator(host, 9099);
  FirebaseFirestore.instance.useFirestoreEmulator(host, 8080);
  FirebaseFunctions.instanceFor(region: FunctionsClient.region).useFunctionsEmulator(host, 5001);
}
