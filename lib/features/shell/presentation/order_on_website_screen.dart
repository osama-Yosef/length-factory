import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../bootstrap.dart' show useEmulators;
import '../../../core/constants/app_constants.dart';
import '../../../core/theme/app_colors.dart';
import '../../auth/presentation/cubit/auth_cubit.dart';

/// T121 — Customers order from the website now. A customer who signs in to the app sees
/// this screen only: a link to the website (same account) and sign out.
class OrderOnWebsiteScreen extends StatelessWidget {
  /// Overridable in tests; defaults to the build-time `SITE_URL` (the local site in
  /// emulator builds, reachable from the Android emulator at 10.0.2.2).
  final String? siteUrl;

  const OrderOnWebsiteScreen({super.key, this.siteUrl});

  String get _url {
    if (siteUrl != null) return siteUrl!;
    if (AppConstants.siteUrl.isNotEmpty) return AppConstants.siteUrl;
    return useEmulators ? 'http://10.0.2.2:3000' : '';
  }

  @override
  Widget build(BuildContext context) {
    final url = _url;
    final name = context.select<AuthCubit, String>((c) => c.state.user?.name ?? '');
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Image.asset('assets/images/app_icon.png', width: 96, height: 96),
                  const SizedBox(height: 24),
                  Text(
                    name.isEmpty ? 'أهلاً بيك' : 'أهلاً $name',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: AppColors.textPrimary),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'الطلبات بقت من الموقع. ادخل بنفس الحساب، واختار الموديل والتخانة والألوان، '
                    'وتابع طلباتك وحسابك من هناك.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 15, height: 1.6, color: AppColors.textSecondary),
                  ),
                  const SizedBox(height: 28),
                  if (url.isNotEmpty)
                    FilledButton.icon(
                      onPressed: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.open_in_new),
                      label: const Text('اطلب من الموقع'),
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                    ),
                  const SizedBox(height: 12),
                  TextButton.icon(
                    onPressed: () => context.read<AuthCubit>().signOut(),
                    icon: const Icon(Icons.logout),
                    label: const Text('تسجيل الخروج'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
