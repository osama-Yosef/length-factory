import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../offers/presentation/cubit/offer_actions_cubit.dart';
import '../../offers/presentation/cubit/offers_cubit.dart';
import '../../offers/presentation/screens/offers_screen.dart';
import '../../../core/di/injection.dart';
import '../../../core/widgets/submission_listener.dart';
import '../../accounts/presentation/cubit/account_actions_cubit.dart';
import '../../catalog/presentation/cubit/admin_models_cubit.dart';
import '../../catalog/presentation/cubit/model_actions_cubit.dart';
import '../../catalog/presentation/screens/admin_models_screen.dart';
import '../../accounts/presentation/cubit/users_cubit.dart';
import '../../accounts/presentation/screens/customers_screen.dart';
import '../../accounts/presentation/screens/staff_screen.dart';
import '../../dashboard/presentation/cubit/dashboard_cubit.dart';
import '../../dashboard/presentation/screens/dashboard_screen.dart';
import '../../orders/domain/auto_approver.dart';
import '../../orders/domain/usecases/order_usecases.dart';
import '../../orders/presentation/cubit/order_actions_cubit.dart';
import '../../orders/presentation/cubit/orders_cubit.dart';
import '../../orders/presentation/screens/admin_orders_screen.dart';
import '../../products/presentation/cubit/product_actions_cubit.dart';
import '../../products/presentation/cubit/products_cubit.dart';

/// Admin area: Dashboard · Products · Orders · Customers · Staff.
///
/// Provides the admin-wide Cubits once so every tab (and every pushed
/// details page) shares the same live data.
class AdminShell extends StatefulWidget {
  const AdminShell({super.key});

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  // T136 — verified customers' orders are approved while this screen is open.
  final _autoApprover = sl<AutoApprover>();

  @override
  void initState() {
    super.initState();
    _autoApprover.start();
  }

  @override
  void dispose() {
    _autoApprover.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider(create: (_) => sl<DashboardCubit>()..watch()),
        BlocProvider(create: (_) => sl<ProductsCubit>()..watch(activeOnly: false)),
        BlocProvider(
            create: (_) => sl<OrdersCubit>()
              ..watch(const AllOrdersQuery())
              ..trackNewOrders()),
        BlocProvider(create: (_) => sl<UsersCubit>()..watchCustomers()),
        BlocProvider(create: (_) => sl<ProductActionsCubit>()),
        BlocProvider(create: (_) => sl<OrderActionsCubit>()),
        BlocProvider(create: (_) => sl<AccountActionsCubit>()),
        BlocProvider(create: (_) => sl<AdminModelsCubit>()..watch()),
        BlocProvider(create: (_) => sl<ModelActionsCubit>()),
        BlocProvider(create: (_) => sl<OffersCubit>()..watch()),
        BlocProvider(create: (_) => sl<OfferActionsCubit>()),
      ],
      child: const SubmissionListener<ProductActionsCubit>(
        child: SubmissionListener<OrderActionsCubit>(
          child: SubmissionListener<AccountActionsCubit>(
            child: SubmissionListener<ModelActionsCubit>(
              child: SubmissionListener<OfferActionsCubit>(child: _AdminTabs()),
            ),
          ),
        ),
      ),
    );
  }
}

class _AdminTabs extends StatefulWidget {
  const _AdminTabs();

  @override
  State<_AdminTabs> createState() => _AdminTabsState();
}

class _AdminTabsState extends State<_AdminTabs> {
  int _index = 0;

  void _go(int i) => setState(() => _index = i);

  @override
  Widget build(BuildContext context) {
    final pending = context.select<OrdersCubit, int>((c) => c.state.attentionCount);

    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          DashboardScreen(
            onOpenTab: _go,
            onOpenOrders: (status) {
              context.read<OrdersCubit>().setStatusFilter(status);
              _go(3);
            },
          ),
          const AdminModelsScreen(),
          const OffersScreen(),
          const AdminOrdersScreen(),
          const CustomersScreen(),
          const StaffScreen(),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: Color(0xFFD5DCE6))),
        ),
        child: NavigationBar(
          selectedIndex: _index,
          onDestinationSelected: _go,
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.space_dashboard_outlined),
              selectedIcon: Icon(Icons.space_dashboard),
              label: 'الرئيسية',
            ),
            const NavigationDestination(
              icon: Icon(Icons.category_outlined),
              selectedIcon: Icon(Icons.category),
              label: 'الكتالوج',
            ),
            const NavigationDestination(
              icon: Icon(Icons.local_offer_outlined),
              selectedIcon: Icon(Icons.local_offer),
              label: 'العروض',
            ),
            NavigationDestination(
              icon: Badge(
                isLabelVisible: pending > 0,
                label: Text('$pending'),
                child: const Icon(Icons.receipt_long_outlined),
              ),
              selectedIcon: Badge(
                isLabelVisible: pending > 0,
                label: Text('$pending'),
                child: const Icon(Icons.receipt_long),
              ),
              label: 'الطلبات',
            ),
            const NavigationDestination(
              icon: Icon(Icons.people_outline),
              selectedIcon: Icon(Icons.people),
              label: 'العملاء',
            ),
            const NavigationDestination(
              icon: Icon(Icons.badge_outlined),
              selectedIcon: Icon(Icons.badge),
              label: 'الفريق',
            ),
          ],
        ),
      ),
    );
  }
}
