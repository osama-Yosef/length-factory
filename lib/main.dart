import 'package:flutter/material.dart';

import 'app.dart';
import 'bootstrap.dart';

/// Main app: admin, customers and workers (`flutter run`).
/// Factory-only screen: lib/main_factory.dart.
Future<void> main() async {
  await bootstrap();
  runApp(const LengthFactoryApp());
}
