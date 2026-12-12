import 'package:bloc_test/bloc_test.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:length_factory/core/routing/app_router.dart';
import 'package:length_factory/features/auth/presentation/cubit/auth_cubit.dart';
import 'package:length_factory/features/auth/presentation/cubit/auth_state.dart';
import 'package:length_factory/features/shell/presentation/order_on_website_screen.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/fixtures.dart';

class MockAuthCubit extends MockCubit<AuthState> implements AuthCubit {}

/// T121 — A customer in the app only gets pointed to the website.
void main() {
  late MockAuthCubit auth;

  setUp(() {
    auth = MockAuthCubit();
    when(() => auth.state).thenReturn(AuthState.authenticated(user()));
    when(() => auth.signOut()).thenAnswer((_) async {});
  });

  Widget wrap(String url) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<AuthCubit>.value(value: auth, child: OrderOnWebsiteScreen(siteUrl: url)),
        ),
      );

  testWidgets('greets the customer, links to the website and signs out', (tester) async {
    await tester.pumpWidget(wrap('https://example.test'));
    expect(find.text('أهلاً أحمد'), findsOneWidget);
    expect(find.text('اطلب من الموقع'), findsOneWidget);
    await tester.tap(find.text('تسجيل الخروج'));
    verify(() => auth.signOut()).called(1);
  });

  testWidgets('no link button when no website is configured', (tester) async {
    await tester.pumpWidget(wrap(''));
    expect(find.text('اطلب من الموقع'), findsNothing);
    expect(find.text('تسجيل الخروج'), findsOneWidget);
  });

  test('customers are routed to the website screen only', () {
    final customer = AuthState.authenticated(user());
    expect(AppRouter.redirectFor(customer, AppRoutes.adminHome), AppRoutes.customerHome);
    expect(AppRouter.redirectFor(customer, AppRoutes.customerHome), isNull);
  });
}
