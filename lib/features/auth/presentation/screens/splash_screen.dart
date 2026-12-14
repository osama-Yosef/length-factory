import 'package:flutter/material.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/theme/app_colors.dart';

/// Shown while [AuthCubit] resolves the initial session.
/// The router redirects away automatically once the status is known.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              label: AppConstants.appName,
              image: true,
              child: ExcludeSemantics(
                child: Image.asset('assets/images/logo_full.png', width: 300, filterQuality: FilterQuality.medium),
              ),
            ),
            const SizedBox(height: 14),
            const Text(
              'نظام إدارة المصنع والطلبات',
              style: TextStyle(color: AppColors.textSecondary, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 28),
            const SizedBox(
              width: 28,
              height: 28,
              child: CircularProgressIndicator(strokeWidth: 3),
            ),
          ],
        ),
      ),
    );
  }
}
