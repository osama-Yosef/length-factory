import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:uuid/uuid.dart';

import '../../../../core/cubit/submission_state.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/widgets/primary_button.dart';
import '../../../auth/domain/entities/user_entity.dart';
import '../../domain/usecases/accounts_usecases.dart';
import '../cubit/account_actions_cubit.dart';

/// T108 — "تسوية": a correction to the balance in either direction, always with a
/// written reason (callable `adjustBalance`, Acceptance 6.3). Requires [AccountActionsCubit].
class AdjustBalanceSheet extends StatefulWidget {
  final UserEntity customer;
  const AdjustBalanceSheet({super.key, required this.customer});

  static Future<void> show(BuildContext context, UserEntity customer) {
    return showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => BlocProvider.value(
        value: context.read<AccountActionsCubit>(),
        child: AdjustBalanceSheet(customer: customer),
      ),
    );
  }

  @override
  State<AdjustBalanceSheet> createState() => _AdjustBalanceSheetState();
}

class _AdjustBalanceSheetState extends State<AdjustBalanceSheet> {
  final _formKey = GlobalKey<FormState>();
  final _amountCtrl = TextEditingController();
  final _reasonCtrl = TextEditingController();
  // One key per opened sheet: a retry never records the adjustment twice.
  final _idempotencyKey = const Uuid().v4();

  /// true = reduce what the customer owes (discount, return); false = add to it.
  bool _reduce = true;
  bool _submitted = false;

  double get _amount => double.tryParse(_amountCtrl.text.trim()) ?? 0;
  double get _signed => _reduce ? -_amount : _amount;

  @override
  void dispose() {
    _amountCtrl.dispose();
    _reasonCtrl.dispose();
    super.dispose();
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    _submitted = true;
    context.read<AccountActionsCubit>().adjustBalance(AdjustBalanceParams(
          customerId: widget.customer.uid,
          amount: _signed,
          reason: _reasonCtrl.text,
          idempotencyKey: _idempotencyKey,
        ));
  }

  @override
  Widget build(BuildContext context) {
    final balance = widget.customer.balance;
    final after = balance + _signed;
    return BlocConsumer<AccountActionsCubit, SubmissionState>(
      listener: (context, state) {
        if (_submitted && state is SubmissionSuccess) Navigator.of(context).pop();
      },
      builder: (context, state) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('تسوية — ${widget.customer.name}',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                const SizedBox(height: 4),
                const Text(
                  'التسوية بتتسجل في سجل الحساب بسببها ومبتتمسحش. لو غلطت، اعمل تسوية عكسها.',
                  style: TextStyle(color: AppColors.textMuted, fontSize: 12.5),
                ),
                const SizedBox(height: 14),
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(value: true, icon: Icon(Icons.remove), label: Text('خصم من الحساب')),
                    ButtonSegment(value: false, icon: Icon(Icons.add), label: Text('زيادة على الحساب')),
                  ],
                  selected: {_reduce},
                  onSelectionChanged: (v) => setState(() => _reduce = v.first),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _amountCtrl,
                  autofocus: true,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'المبلغ (ج.م) *',
                    prefixIcon: Icon(Icons.tune),
                  ),
                  validator: (v) {
                    final n = double.tryParse((v ?? '').trim());
                    if (n == null || n <= 0) return 'اكتب مبلغ أكبر من صفر';
                    if ((n * 100).round() == 0) return 'المبلغ صغير جدًا';
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _reasonCtrl,
                  maxLength: AdjustBalanceUseCase.maxReason,
                  minLines: 2,
                  maxLines: 4,
                  decoration: const InputDecoration(
                    labelText: 'السبب *',
                    hintText: 'مثال: خصم كمية / مرتجع / مصاريف شحن',
                    alignLabelWithHint: true,
                    prefixIcon: Icon(Icons.edit_note),
                  ),
                  validator: (v) => (v ?? '').trim().length < AdjustBalanceUseCase.minReason
                      ? 'السبب إجباري (3 حروف على الأقل)'
                      : null,
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Column(
                    children: [
                      _Row('الرصيد دلوقتي', FormatUtils.currency(balance)),
                      if (_amount > 0) ...[
                        const SizedBox(height: 4),
                        _Row('الرصيد بعد التسوية', FormatUtils.currency(after),
                            color: after > 0 ? AppColors.error : AppColors.success),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                PrimaryButton(
                  label: 'تأكيد التسوية',
                  icon: Icons.check_circle_outline,
                  isLoading: state is SubmissionLoading,
                  onPressed: _submit,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Row extends StatelessWidget {
  final String label;
  final String value;
  final Color? color;
  const _Row(this.label, this.value, {this.color});

  @override
  Widget build(BuildContext context) => Row(
        children: [
          Text(label, style: const TextStyle(color: AppColors.textSecondary)),
          const Spacer(),
          Text(value, style: TextStyle(fontWeight: FontWeight.w900, color: color ?? AppColors.textPrimary)),
        ],
      );
}
