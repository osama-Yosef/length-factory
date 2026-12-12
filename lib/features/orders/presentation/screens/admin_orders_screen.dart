import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../../../core/widgets/state_views.dart';
import '../cubit/orders_cubit.dart';
import '../widgets/order_card.dart';
import 'order_details_screen.dart';

class AdminOrdersScreen extends StatelessWidget {
  const AdminOrdersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('الطلبات'),
        actions: [
          BlocBuilder<OrdersCubit, OrdersState>(
            buildWhen: (a, b) => a.from != b.from || a.to != b.to,
            builder: (context, state) => IconButton(
              tooltip: 'فلترة بالتاريخ',
              onPressed: () => _pickRange(context, state),
              icon: Icon(state.hasDateRange ? Icons.event_available : Icons.date_range_outlined),
            ),
          ),
        ],
      ),
      body: BlocBuilder<OrdersCubit, OrdersState>(
        builder: (context, state) {
          final cubit = context.read<OrdersCubit>();
          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
                child: AppSearchField(
                  hint: 'بحث بالعميل، الهاتف، رقم الطلب أو المنتج...',
                  onChanged: cubit.search,
                ),
              ),
              OrderStatusFilterBar(
                selected: state.statusFilter,
                countOf: state.countOf,
                onSelected: cubit.setStatusFilter,
                statuses: _filterStatuses(state),
              ),
              if (state.statusFilter == OrderStatus.inProduction) _StageBar(state: state),
              if (state.hasDateRange)
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: InputChip(
                      avatar: const Icon(Icons.date_range, size: 18),
                      label: Text(_rangeLabel(state)),
                      onDeleted: () => cubit.setDateRange(null, null),
                    ),
                  ),
                ),
              if (state.status == LoadStatus.loaded &&
                  state.statusFilter != OrderStatus.awaitingApproval &&
                  state.countOf(OrderStatus.awaitingApproval) > 0)
                _AwaitingBanner(
                  count: state.countOf(OrderStatus.awaitingApproval),
                  onTap: () => cubit.setStatusFilter(OrderStatus.awaitingApproval),
                ),
              Expanded(child: _body(context, state)),
            ],
          );
        },
      ),
    );
  }

  static String _rangeLabel(OrdersState s) {
    if (s.from != null && s.to != null) {
      return s.from == s.to ? FormatUtils.date(s.from!) : '${FormatUtils.date(s.from!)} ← ${FormatUtils.date(s.to!)}';
    }
    return s.from != null ? 'من ${FormatUtils.date(s.from!)}' : 'لحد ${FormatUtils.date(s.to!)}';
  }

  Future<void> _pickRange(BuildContext context, OrdersState state) async {
    final cubit = context.read<OrdersCubit>();
    final now = DateTime.now();
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime(now.year, now.month, now.day),
      initialDateRange:
          state.from != null && state.to != null ? DateTimeRange(start: state.from!, end: state.to!) : null,
      helpText: 'الطلبات في الفترة',
      saveText: 'تطبيق',
    );
    if (picked != null) cubit.setDateRange(picked.start, picked.end);
  }

  /// v2 statuses first; legacy ones only while old orders still exist.
  static List<String?> _filterStatuses(OrdersState state) => [
        null,
        OrderStatus.awaitingApproval,
        OrderStatus.inProduction,
        OrderStatus.ready,
        OrderStatus.delivered,
        OrderStatus.rejected,
        OrderStatus.cancelled,
        for (final s in OrderStatus.legacy)
          if (state.countOf(s) > 0) s,
      ];

  Widget _body(BuildContext context, OrdersState state) {
    switch (state.status) {
      case LoadStatus.loading:
        return const LoadingView();
      case LoadStatus.error:
        return ErrorView(
          message: state.error ?? 'تعذر تحميل الطلبات',
          onRetry: context.read<OrdersCubit>().retry,
        );
      case LoadStatus.loaded:
        final orders = state.visible;
        if (orders.isEmpty) {
          return const EmptyView(icon: Icons.receipt_long_outlined, title: 'لا توجد طلبات');
        }
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
          itemCount: orders.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (context, i) => OrderCard(
            order: orders[i],
            isNew: state.isNew(orders[i]),
            onTap: () {
              context.read<OrdersCubit>().markOpened(orders[i].id);
              OrderDetailsScreen.open(context, orders[i].id, isAdmin: true);
            },
          ),
        );
    }
  }
}

/// T076 — "بانتظار الموافقة": new website customers' orders need the admin first.
class _AwaitingBanner extends StatelessWidget {
  final int count;
  final VoidCallback onTap;
  const _AwaitingBanner({required this.count, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      child: Material(
        color: AppColors.warningSoft,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                const Icon(Icons.hourglass_top_rounded, color: AppColors.warning),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    count == 1 ? 'طلب واحد بانتظار موافقتك' : '$count طلبات بانتظار موافقتك',
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                ),
                const Icon(Icons.chevron_left_rounded, color: AppColors.warning),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Production stage chips (only under "في التصنيع").
class _StageBar extends StatelessWidget {
  final OrdersState state;
  const _StageBar({required this.state});

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<OrdersCubit>();
    return SizedBox(
      height: 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        children: [
          for (final s in ProductionStage.values)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 8),
              child: FilterChip(
                label: Text('${s.label} (${state.countOfStage(s)})'),
                selected: state.stage == s,
                onSelected: (on) => cubit.setStage(on ? s : null),
              ),
            ),
        ],
      ),
    );
  }
}
