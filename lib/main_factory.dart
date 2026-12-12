import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'bootstrap.dart';
import 'core/constants/app_constants.dart';
import 'core/di/injection.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/state_views.dart';
import 'features/auth/presentation/cubit/auth_cubit.dart';
import 'features/auth/presentation/cubit/auth_state.dart';
import 'features/auth/presentation/screens/login_screen.dart';
import 'features/production/presentation/cubit/production_queue_cubit.dart';
import 'features/production/presentation/screens/production_screen.dart';

/// T086 — The factory screen as its own app (web / Windows / Android):
///   flutter run -t lib/main_factory.dart
///   flutter build web -t lib/main_factory.dart --release
/// Only `worker` and `admin` accounts get in; anyone else is signed out with a message.
Future<void> main() async {
  await bootstrap();
  runApp(const FactoryApp());
}

class FactoryApp extends StatelessWidget {
  const FactoryApp({super.key});

  static const allowedRoles = {'worker', 'admin'};

  @override
  Widget build(BuildContext context) {
    return BlocProvider<AuthCubit>.value(
      value: sl<AuthCubit>(),
      child: MaterialApp(
        title: '${AppConstants.appName} · التصنيع',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        locale: const Locale('ar'),
        supportedLocales: const [Locale('ar'), Locale('en')],
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        home: BlocConsumer<AuthCubit, AuthState>(
          listenWhen: (p, c) => p.user?.uid != c.user?.uid,
          listener: (context, state) {
            final user = state.user;
            if (user != null && !allowedRoles.contains(user.role)) {
              context.read<AuthCubit>().rejectSession('الشاشة دي للمصنع بس. ادخل بحساب عامل أو مدير.');
            }
          },
          builder: (context, state) {
            final user = state.user;
            if (state.status == AuthStatus.unknown) return const Scaffold(body: LoadingView());
            if (user == null || !allowedRoles.contains(user.role)) {
              return const LoginScreen(allowRegister: false);
            }
            return BlocProvider(
              key: ValueKey(user.uid), // a new account gets a fresh queue
              create: (_) => sl<ProductionQueueCubit>()..start(),
              child: const ProductionScreen(),
            );
          },
        ),
      ),
    );
  }
}
