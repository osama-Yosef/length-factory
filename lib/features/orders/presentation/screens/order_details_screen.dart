import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../core/constants/app_constants.dart';
import '../../../../core/cubit/submission_state.dart';
import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../../../core/widgets/state_views.dart';
import '../../../../core/widgets/status_badge.dart';
import '../../data/services/invoice_pdf_service.dart';
import '../../domain/entities/order_entity.dart';
import '../../domain/whatsapp_message.dart';
import '../cubit/order_actions_cubit.dart';
import '../cubit/orders_cubit.dart';
import '../widgets/order_items_list.dart';

/// Live order details.
///
/// Requires an [OrdersCubit] above it; when [isAdmin] also an
/// [OrderActionsCubit] (status / payment / delete actions).
class OrderDetailsScreen extends StatelessWidget {
  final String orderId;
  final bool isAdmin;

  const OrderDetailsScreen({super.key, required this.orderId, this.isAdmin = false});

  /// Opens the screen re-providing the caller's Cubits.
  static Future<void> open(BuildContext context, String orderId, {bool isAdmin = false}) {
    return UiHelpers.push(
      context,
      MultiBlocProvider(
        providers: [
          BlocProvider.value(value: context.read<OrdersCubit>()),
          if (isAdmin) BlocProvider.value(value: context.read<OrderActionsCubit>()),
        ],
        child: OrderDetailsScreen(orderId: orderId, isAdmin: isAdmin),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final order = context.select<OrdersCubit, OrderEntity?>((c) => c.state.byId(orderId));

    if (order == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('تفاصيل الطلب')),
        body: const EmptyView(
          icon: Icons.receipt_long_outlined,
          title: 'الطلب غير موجود',
          subtitle: 'ربما تم حذفه',
        ),
      );
    }

    final body = ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        _HeaderCard(order: order),
        const SizedBox(height: 12),
        if (isAdmin) ...[
          _CustomerCard(order: order),
          const SizedBox(height: 12),
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SectionTitle('المنتجات (${order.totalItemsCount} قطعة)', icon: Icons.inventory_2_outlined),
                OrderItemsList(items: order.items),
                const Divider(height: 24),
                InfoRow(
                  label: 'إجمالي الطلب',
                  value: FormatUtils.currency(order.totalPrice),
                  valueColor: AppColors.primary,
                  bold: true,
                ),
              ],
            ),
          ),
        ),
        if (order.hasCustomerNote) ...[
          const SizedBox(height: 12),
          _NoteBox(
            title: 'ملاحظة العميل',
            text: order.customerNote!,
            color: AppColors.info,
            background: AppColors.infoSoft,
            icon: Icons.chat_bubble_outline,
          ),
        ],
        if (isAdmin && order.hasWorkerNote) ...[
          const SizedBox(height: 12),
          _NoteBox(
            title: 'ملاحظة العامل',
            text: order.workerNote!,
            color: AppColors.warning,
            background: AppColors.warningSoft,
            icon: Icons.engineering_outlined,
          ),
        ],
        if (order.rejectionReason != null && order.isRejected) ...[
          const SizedBox(height: 12),
          _NoteBox(
            title: 'سبب الرفض',
            text: order.rejectionReason!,
            color: AppColors.error,
            background: AppColors.errorSoft,
            icon: Icons.block_outlined,
          ),
        ],
        if (order.cancelReason != null && order.isCancelled) ...[
          const SizedBox(height: 12),
          _NoteBox(
            title: 'سبب الإلغاء',
            text: order.cancelReason!,
            color: AppColors.error,
            background: AppColors.errorSoft,
            icon: Icons.cancel_outlined,
          ),
        ],
        if (isAdmin && order.status == OrderStatus.awaitingApproval) ...[
          const SizedBox(height: 12),
          _ApprovalCard(order: order),
        ],
        if (isAdmin) ...[
          const SizedBox(height: 12),
          _AdminActions(order: order),
        ],
        const SizedBox(height: 16),
        _ShareActions(order: order, isAdmin: isAdmin),
      ],
    );

    return Scaffold(
      appBar: AppBar(title: Text('طلب #${order.orderNumber}')),
      body: body,
    );
  }
}

class _HeaderCard extends StatelessWidget {
  final OrderEntity order;
  const _HeaderCard({required this.order});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'طلب #${order.orderNumber}',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                  ),
                ),
                StatusBadge(status: order.status),
              ],
            ),
            const SizedBox(height: 8),
            InfoRow(
              icon: Icons.calendar_today_outlined,
              label: 'تاريخ الطلب',
              value: FormatUtils.dateTime(order.createdAt),
            ),
            if (order.completedAt != null)
              InfoRow(
                icon: Icons.task_alt,
                label: 'تاريخ الإنجاز',
                value: FormatUtils.dateTime(order.completedAt!),
                valueColor: AppColors.success,
              ),
            Row(
              children: [
                const Icon(Icons.payments_outlined, size: 18, color: AppColors.textSecondary),
                const SizedBox(width: 8),
                const Text(
                  'حالة الدفع',
                  style: TextStyle(color: AppColors.textSecondary, fontWeight: FontWeight.w600),
                ),
                const Spacer(),
                StatusBadge(status: order.paymentStatus, isPayment: true),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _CustomerCard extends StatelessWidget {
  final OrderEntity order;
  const _CustomerCard({required this.order});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            const SectionTitle('بيانات العميل', icon: Icons.person_outline),
            InfoRow(label: 'الاسم', value: order.customerName),
            InfoRow(label: 'الهاتف', value: order.customerPhone),
          ],
        ),
      ),
    );
  }
}

class _NoteBox extends StatelessWidget {
  final String title;
  final String text;
  final Color color;
  final Color background;
  final IconData icon;

  const _NoteBox({
    required this.title,
    required this.text,
    required this.color,
    required this.background,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.5)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: TextStyle(color: color, fontWeight: FontWeight.w900)),
                const SizedBox(height: 4),
                Text(text, style: const TextStyle(color: AppColors.textPrimary, height: 1.5)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// T110 — Admin actions after approval: deliver a ready order, or cancel with a reason
/// (the server reverses the charge and frees the factory slot).
class _AdminActions extends StatelessWidget {
  final OrderEntity order;
  const _AdminActions({required this.order});

  Future<void> _cancel(BuildContext context) async {
    final cubit = context.read<OrderActionsCubit>();
    final charged = order.isPreparing || order.isReady;
    final reason = await showDialog<String>(
      context: context,
      builder: (_) => _ReasonDialog(
        title: 'إلغاء الطلب #${order.orderNumber}',
        label: 'سبب الإلغاء (هيظهر للعميل)',
        confirmLabel: 'إلغاء الطلب',
        hint: charged
            ? 'هيرجع ${FormatUtils.currency(order.totalPrice)} لحساب ${order.customerName} '
                '(قيد عكسي في سجل الحساب)${order.isPreparing ? '، والطلب هيتشال من شاشة التصنيع' : ''}.'
            : 'الطلب لسه ماتحسبش على العميل، فمفيش أي حركة على حسابه.',
      ),
    );
    if (reason != null) await cubit.cancel(order, reason);
  }

  Future<void> _deliver(BuildContext context) async {
    final cubit = context.read<OrderActionsCubit>();
    final ok = await UiHelpers.confirm(
      context,
      title: 'تسليم الطلب',
      message: 'الطلب #${order.orderNumber} اتسلّم لـ ${order.customerName}؟',
      confirmLabel: 'تم التسليم',
      icon: Icons.local_shipping_outlined,
    );
    if (ok) await cubit.markDelivered(order);
  }

  @override
  Widget build(BuildContext context) {
    final loading = context.watch<OrderActionsCubit>().state is SubmissionLoading;
    final canDeliver = order.status == OrderStatus.ready;
    // Awaiting approval has its own card (approve / reject / cancel there via reject).
    final canCancel = !order.legacy &&
        order.status != OrderStatus.awaitingApproval &&
        OrderStatusFlow.canMove(order.status, OrderStatus.cancelled);
    if (!canDeliver && !canCancel) return const SizedBox.shrink();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SectionTitle('إدارة الطلب', icon: Icons.tune),
            if (loading) ...[const LinearProgressIndicator(), const SizedBox(height: 8)],
            if (canDeliver)
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: AppColors.success),
                onPressed: loading ? null : () => _deliver(context),
                icon: const Icon(Icons.local_shipping_outlined),
                label: const Text('تم التسليم'),
              ),
            if (canDeliver && canCancel) const SizedBox(height: 8),
            if (canCancel)
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.error,
                  side: const BorderSide(color: AppColors.error),
                ),
                onPressed: loading ? null : () => _cancel(context),
                icon: const Icon(Icons.cancel_outlined),
                label: const Text('إلغاء الطلب'),
              ),
          ],
        ),
      ),
    );
  }
}

/// T113/T114 — WhatsApp (with or without prices) and the two printouts.
class _ShareActions extends StatelessWidget {
  final OrderEntity order;
  final bool isAdmin;
  const _ShareActions({required this.order, required this.isAdmin});

  Future<T?> _pick<T>(BuildContext context, String title, List<(T, IconData, String, String)> options) {
    return showModalBottomSheet<T>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            ),
            for (final (value, icon, label, sub) in options)
              ListTile(
                leading: Icon(icon, color: AppColors.primary),
                title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(sub),
                onTap: () => Navigator.of(ctx).pop(value),
              ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Future<OrderDocument?> _pickDocument(BuildContext context, String title) => isAdmin
      ? _pick(context, title, const [
          (OrderDocument.invoice, Icons.receipt_long_outlined, 'فاتورة', 'بالأسعار والإجمالي — للعميل'),
          (OrderDocument.workOrder, Icons.engineering_outlined, 'أمر شغل', 'من غير أسعار، والألوان كبيرة — للمصنع'),
        ])
      : Future.value(OrderDocument.invoice);

  Future<void> _whatsApp(BuildContext context) async {
    final withPrices = await _pick(context, 'إرسال على واتساب', const [
      (true, Icons.payments_outlined, 'بالأسعار', 'للعميل: سعر كل صنف والإجمالي'),
      (false, Icons.money_off_outlined, 'من غير أسعار', 'للمصنع أو السواق: الموديلات والألوان والكميات'),
    ]);
    if (withPrices == null) return;
    final ok =
        await launchUrl(WhatsAppMessage.link(order, withPrices: withPrices), mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) {
      UiHelpers.showSnack(context, 'تعذر فتح واتساب', isError: true);
    }
  }

  Future<void> _pdf(BuildContext context, {required bool share}) async {
    final kind = await _pickDocument(context, share ? 'مشاركة PDF' : 'طباعة');
    if (kind == null) return;
    final svc = sl<InvoicePdfService>();
    try {
      await (share ? svc.shareDocument(order, kind) : svc.printDocument(order, kind));
    } catch (_) {
      if (context.mounted) {
        UiHelpers.showSnack(context, 'تعذر إنشاء الملف، تحقق من اتصالك بالإنترنت', isError: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (isAdmin) ...[
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFF25D366)),
            onPressed: () => _whatsApp(context),
            icon: const Icon(Icons.chat_outlined),
            label: const Text('إرسال على واتساب'),
          ),
          const SizedBox(height: 10),
        ],
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _pdf(context, share: false),
                icon: const Icon(Icons.print_outlined),
                label: Text(isAdmin ? 'طباعة' : 'طباعة الفاتورة'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _pdf(context, share: true),
                icon: const Icon(Icons.share_outlined),
                label: const Text('مشاركة PDF'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// T076 — Approve or reject a website order from a new customer.
class _ApprovalCard extends StatelessWidget {
  final OrderEntity order;
  const _ApprovalCard({required this.order});

  Future<void> _approve(BuildContext context) async {
    final cubit = context.read<OrderActionsCubit>();
    final ok = await UiHelpers.confirm(
      context,
      title: 'الموافقة على الطلب',
      message: 'الطلب #${order.orderNumber} هيدخل التصنيع، وهيتضاف '
          '${FormatUtils.currency(order.totalPrice)} على حساب ${order.customerName}، '
          'والعميل هيبقى موثّق وطلباته الجاية تدخل التصنيع على طول.',
      confirmLabel: 'موافقة',
      icon: Icons.verified_outlined,
    );
    if (ok) await cubit.approve(order);
  }

  Future<void> _reject(BuildContext context) async {
    final cubit = context.read<OrderActionsCubit>();
    final reason = await showDialog<String>(
      context: context,
      builder: (_) => const _ReasonDialog(
        title: 'رفض الطلب',
        label: 'سبب الرفض (هيظهر للعميل)',
        confirmLabel: 'رفض الطلب',
      ),
    );
    if (reason != null) await cubit.reject(order, reason);
  }

  @override
  Widget build(BuildContext context) {
    final loading = context.watch<OrderActionsCubit>().state is SubmissionLoading;
    return Card(
      color: AppColors.warningSoft,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: AppColors.warning.withValues(alpha: 0.6)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Row(
              children: [
                Icon(Icons.hourglass_top_rounded, color: AppColors.warning),
                SizedBox(width: 8),
                Expanded(
                  child: Text('بانتظار موافقتك', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            const Text(
              'ده أول طلب للعميل من الموقع. راجع البيانات وبعدين وافق أو ارفض.',
              style: TextStyle(color: AppColors.textSecondary),
            ),
            if (loading) ...[
              const SizedBox(height: 10),
              const LinearProgressIndicator(),
            ],
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(backgroundColor: AppColors.success),
                    onPressed: loading ? null : () => _approve(context),
                    icon: const Icon(Icons.check_rounded),
                    label: const Text('موافقة'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppColors.error,
                      side: const BorderSide(color: AppColors.error),
                    ),
                    onPressed: loading ? null : () => _reject(context),
                    icon: const Icon(Icons.close_rounded),
                    label: const Text('رفض'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ReasonDialog extends StatefulWidget {
  final String title;
  final String label;
  final String confirmLabel;
  final String? hint;
  const _ReasonDialog({required this.title, required this.label, required this.confirmLabel, this.hint});

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final _ctrl = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _ctrl.text.trim();
    if (text.length < 3) {
      setState(() => _error = 'اكتب سبب واضح (3 حروف على الأقل)');
      return;
    }
    Navigator.of(context).pop(text);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (widget.hint != null) ...[
            Text(widget.hint!, style: const TextStyle(color: AppColors.textSecondary, height: 1.5)),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _ctrl,
            autofocus: true,
            maxLength: 300,
            maxLines: 3,
            decoration: InputDecoration(labelText: widget.label, errorText: _error),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('تراجع')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: AppColors.error),
          onPressed: _submit,
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}
