import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/cubit/load_status.dart';
import '../../../../core/di/injection.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/brand_title.dart';
import '../../../../core/widgets/state_views.dart';
import '../../../auth/presentation/cubit/auth_cubit.dart';
import '../../../auth/presentation/widgets/logout_button.dart';
import '../../data/services/work_order_pdf_service.dart';
import '../../domain/entities/production_order_entity.dart';
import '../cubit/production_queue_cubit.dart';
import '../widgets/production_order_card.dart';

/// T084 — The factory screen (web, Windows, Android): the live queue, oldest first,
/// with no prices. Needs a [ProductionQueueCubit] above it.
class ProductionScreen extends StatelessWidget {
  const ProductionScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final name = context.select<AuthCubit, String>((c) => c.state.user?.name ?? '');
    return BlocListener<ProductionQueueCubit, ProductionQueueState>(
      listenWhen: (p, c) => c.message != null && p.message != c.message,
      listener: (context, state) {
        final m = state.message!;
        UiHelpers.showSnack(context, m.text, isError: m.isError);
      },
      child: Scaffold(
        appBar: AppBar(
          title: BlocSelector<ProductionQueueCubit, ProductionQueueState, int>(
            selector: (s) => s.orders.length,
            builder: (_, count) => BrandTitle(title: Text('شاشة التصنيع ($count)')),
          ),
          actions: [
            if (name.isNotEmpty)
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 4),
                child: Center(
                  child: Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            const LogoutButton(),
          ],
        ),
        body: BlocBuilder<ProductionQueueCubit, ProductionQueueState>(
          buildWhen: (p, c) =>
              p.status != c.status ||
              p.orders != c.orders ||
              p.offline != c.offline ||
              p.pending != c.pending ||
              p.error != c.error,
          builder: (context, state) => Column(
            children: [
              _OfflineBanner(visible: state.offline),
              Expanded(child: _body(context, state)),
            ],
          ),
        ),
        bottomNavigationBar: const _UndoBar(),
      ),
    );
  }

  Widget _body(BuildContext context, ProductionQueueState state) {
    final cubit = context.read<ProductionQueueCubit>();
    switch (state.status) {
      case LoadStatus.loading:
        return const LoadingView();
      case LoadStatus.error:
        return ErrorView(message: state.error ?? 'تعذر تحميل طابور التصنيع', onRetry: cubit.retry);
      case LoadStatus.loaded:
        if (state.orders.isEmpty) {
          return const EmptyView(
            icon: Icons.task_alt_rounded,
            title: 'مفيش طلبات في التصنيع',
            subtitle: 'أول ما طلب يدخل هيظهر هنا على طول',
          );
        }
        return LayoutBuilder(builder: (context, box) {
          // 360 px phone → 1 column … 1920 px factory screen → 4 columns.
          final columns = (box.maxWidth / 460).floor().clamp(1, 4);
          const gap = 12.0;
          final width = (box.maxWidth - gap * (columns + 1)) / columns;
          return SingleChildScrollView(
            padding: const EdgeInsets.all(gap),
            child: Wrap(
              spacing: gap,
              runSpacing: gap,
              children: [
                for (var i = 0; i < state.orders.length; i++)
                  SizedBox(
                    width: width,
                    child: ProductionOrderCard(
                      key: ValueKey(state.orders[i].id),
                      order: state.orders[i],
                      queueNumber: i + 1,
                      busy: state.pending.contains(state.orders[i].id),
                      offline: state.offline,
                      onStep: (step) => cubit.advance(state.orders[i], step),
                      onNote: () => _editNote(context, state.orders[i]),
                      onPrint: () => _print(context, state.orders[i]),
                    ),
                  ),
              ],
            ),
          );
        });
    }
  }

  Future<void> _editNote(BuildContext context, ProductionOrderEntity order) async {
    final cubit = context.read<ProductionQueueCubit>();
    final note = await showDialog<String>(
      context: context,
      builder: (_) => _NoteDialog(initial: order.workerNote ?? ''),
    );
    if (note != null) await cubit.saveNote(order, note);
  }

  Future<void> _print(BuildContext context, ProductionOrderEntity order) async {
    try {
      await sl<WorkOrderPdfService>().print(order);
    } catch (_) {
      if (context.mounted) UiHelpers.showSnack(context, 'تعذر تجهيز أمر التشغيل للطباعة', isError: true);
    }
  }
}

class _OfflineBanner extends StatelessWidget {
  final bool visible;
  const _OfflineBanner({required this.visible});

  @override
  Widget build(BuildContext context) {
    return AnimatedSize(
      duration: const Duration(milliseconds: 250),
      child: visible
          ? Container(
              width: double.infinity,
              color: AppColors.errorSoft,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: const Row(
                children: [
                  Icon(Icons.wifi_off_rounded, color: AppColors.error),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'مفيش اتصال بالإنترنت. اللي ظاهر ممكن يكون قديم، والأزرار مقفولة لحد ما النت يرجع.',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            )
          : const SizedBox(width: double.infinity),
    );
  }
}

/// "تراجع" for 5 minutes after this device recorded a step.
class _UndoBar extends StatelessWidget {
  const _UndoBar();

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ProductionQueueCubit, ProductionQueueState>(
      buildWhen: (p, c) => p.undo != c.undo || p.now != c.now || p.pending != c.pending || p.offline != c.offline,
      builder: (context, state) {
        final undo = state.undo;
        if (undo == null) return const SizedBox.shrink();
        final left = state.undoRemaining;
        final mm = left.inMinutes.toString();
        final ss = (left.inSeconds % 60).toString().padLeft(2, '0');
        final busy = state.pending.contains(undo.orderId);
        return SafeArea(
          child: Material(
            color: AppColors.textPrimary,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Row(
                children: [
                  const Icon(Icons.check_circle_rounded, color: AppColors.success),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      '${undo.step.doneLabel} · طلب ${undo.orderNumber}',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text('$mm:$ss',
                      style: const TextStyle(color: Colors.white70, fontFeatures: [FontFeature.tabularFigures()])),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: AppColors.warning,
                      minimumSize: const Size(120, 48),
                    ),
                    onPressed: state.canUndo && !busy ? context.read<ProductionQueueCubit>().undoLast : null,
                    icon: busy
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.undo_rounded),
                    label: const Text('تراجع'),
                  ),
                  IconButton(
                    tooltip: 'إخفاء',
                    onPressed: context.read<ProductionQueueCubit>().dismissUndo,
                    icon: const Icon(Icons.close_rounded, color: Colors.white70),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _NoteDialog extends StatefulWidget {
  final String initial;
  const _NoteDialog({required this.initial});

  @override
  State<_NoteDialog> createState() => _NoteDialogState();
}

class _NoteDialogState extends State<_NoteDialog> {
  late final TextEditingController _ctrl = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('ملاحظة المصنع'),
      content: TextField(
        controller: _ctrl,
        autofocus: true,
        maxLength: 500,
        maxLines: 4,
        decoration: const InputDecoration(hintText: 'مثلاً: اللون خلص، مستنيين شحنة'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('إلغاء')),
        FilledButton(onPressed: () => Navigator.of(context).pop(_ctrl.text), child: const Text('حفظ')),
      ],
    );
  }
}
