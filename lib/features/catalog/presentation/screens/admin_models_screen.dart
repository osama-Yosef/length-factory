import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/utils/ui_helpers.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../../../core/widgets/state_views.dart';
import '../../../../core/widgets/status_badge.dart';
import '../../../products/presentation/cubit/products_cubit.dart';
import '../../../products/presentation/screens/admin_products_screen.dart';
import '../../domain/entities/catalog_entities.dart';
import '../cubit/admin_models_cubit.dart';
import '../cubit/model_actions_cubit.dart';
import '../widgets/catalog_image.dart';
import '../widgets/hex_color_field.dart';
import 'color_library_screen.dart';
import 'model_editor_screen.dart';
import 'price_list_screen.dart';

/// T101 — The catalog tab: every model with its status, search and status filter.
/// Needs [AdminModelsCubit] and [ModelActionsCubit] above it.
class AdminModelsScreen extends StatelessWidget {
  const AdminModelsScreen({super.key});

  static const _filters = <ModelStatus?, String>{
    null: 'الكل',
    ModelStatus.published: 'منشور',
    ModelStatus.draft: 'مسودة',
    ModelStatus.hidden: 'مخفي',
  };

  void _openEditor(BuildContext context, [ModelEntity? model]) {
    final models = context.read<AdminModelsCubit>().state.models;
    final nextSort = models.isEmpty ? 0 : models.map((m) => m.sortOrder).reduce((a, b) => a > b ? a : b) + 1;
    UiHelpers.push(context, ModelEditorScreen(existing: model, nextSortOrder: nextSort));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('الكتالوج'),
        actions: [
          TextButton.icon(
            onPressed: () => UiHelpers.push(
              context,
              BlocProvider.value(value: context.read<AdminModelsCubit>(), child: const PriceListScreen()),
            ),
            icon: const Icon(Icons.request_quote_outlined, size: 18),
            label: const Text('قايمة الأسعار'),
          ),
          TextButton.icon(
            onPressed: () => UiHelpers.push(context, const ColorLibraryScreen()),
            icon: const Icon(Icons.palette_outlined, size: 18),
            label: const Text('ألوان المصنع'),
          ),
          TextButton.icon(
            onPressed: () => UiHelpers.push(
              context,
              BlocProvider.value(
                value: context.read<ProductsCubit>(),
                child: const AdminProductsScreen(readOnly: true),
              ),
            ),
            icon: const Icon(Icons.history, size: 18),
            label: const Text('المنتجات القديمة'),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openEditor(context),
        icon: const Icon(Icons.add),
        label: const Text('موديل جديد'),
      ),
      body: BlocBuilder<AdminModelsCubit, AdminModelsState>(
        builder: (context, state) {
          final cubit = context.read<AdminModelsCubit>();
          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
                child: AppSearchField(hint: 'دوّر بالاسم أو النوع...', onChanged: cubit.search),
              ),
              SizedBox(
                height: 50,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  children: [
                    for (final e in _filters.entries) ...[
                      ChoiceChip(
                        label: Text('${e.value} (${state.countOf(e.key)})'),
                        selected: state.filter == e.key,
                        onSelected: (_) => cubit.setFilter(e.key),
                      ),
                      const SizedBox(width: 8),
                    ],
                  ],
                ),
              ),
              Expanded(child: _body(context, state)),
            ],
          );
        },
      ),
    );
  }

  Widget _body(BuildContext context, AdminModelsState state) {
    switch (state.status) {
      case LoadStatus.loading:
        return const LoadingView();
      case LoadStatus.error:
        return ErrorView(
            message: state.error ?? 'تعذر تحميل الموديلات', onRetry: context.read<AdminModelsCubit>().watch);
      case LoadStatus.loaded:
        final list = state.visible;
        if (list.isEmpty) {
          return EmptyView(
            icon: Icons.category_outlined,
            title: state.models.isEmpty ? 'لسه مفيش موديلات' : 'مفيش نتايج',
            action: state.models.isEmpty
                ? ElevatedButton.icon(
                    onPressed: () => _openEditor(context),
                    icon: const Icon(Icons.add),
                    label: const Text('ضيف أول موديل'),
                  )
                : null,
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 96),
          itemCount: list.length,
          separatorBuilder: (_, __) => const SizedBox(height: 10),
          itemBuilder: (_, i) => _ModelTile(model: list[i], onOpen: () => _openEditor(context, list[i])),
        );
    }
  }
}

class ModelStatusBadge extends StatelessWidget {
  final ModelStatus status;
  const ModelStatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) => switch (status) {
        ModelStatus.published => const AppBadge(
            label: 'منشور', foreground: AppColors.success, background: AppColors.successSoft, icon: Icons.public),
        ModelStatus.draft => const AppBadge(
            label: 'مسودة', foreground: AppColors.warning, background: AppColors.warningSoft, icon: Icons.edit_note),
        ModelStatus.hidden => const AppBadge(
            label: 'مخفي',
            foreground: AppColors.textSecondary,
            background: AppColors.surfaceMuted,
            icon: Icons.visibility_off_outlined),
      };
}

class _ModelTile extends StatelessWidget {
  final ModelEntity model;
  final VoidCallback onOpen;
  const _ModelTile({required this.model, required this.onOpen});

  Future<void> _setStatus(BuildContext context, ModelStatus s) async {
    final actions = context.read<ModelActionsCubit>();
    if (s == ModelStatus.hidden) {
      final ok = await UiHelpers.confirm(
        context,
        title: 'إخفاء الموديل',
        message: '"${model.name}" هيختفي من الموقع. الطلبات القديمة مش هتتأثر. نكمل؟',
        confirmLabel: 'إخفاء',
        destructive: true,
        icon: Icons.visibility_off_outlined,
      );
      if (!ok) return;
    }
    actions.setStatus(model, s);
  }

  @override
  Widget build(BuildContext context) {
    final from = model.fromPriceCents;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: CatalogImage(image: model.baseImage, width: 72, height: 72),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(model.name.isEmpty ? '(بدون اسم)' : model.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15.5)),
                    Text(
                      [model.type, if (from != null) 'من ${FormatUtils.currency(from / 100)}']
                          .where((s) => s.isNotEmpty)
                          .join(' · '),
                      style: const TextStyle(color: AppColors.textSecondary, fontSize: 13),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        ModelStatusBadge(status: model.status),
                        Text('${model.thicknesses.where((t) => t.isActive).length} تخانات',
                            style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                        for (final c in model.bodyColors.where((c) => c.isActive).take(6))
                          Container(
                            width: 14,
                            height: 14,
                            decoration: BoxDecoration(
                              color: colorFromHex(c.hex),
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.black26),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              PopupMenuButton<ModelStatus>(
                tooltip: 'خيارات',
                onSelected: (s) => _setStatus(context, s),
                itemBuilder: (_) => [
                  if (model.status != ModelStatus.published)
                    const PopupMenuItem(
                      value: ModelStatus.published,
                      child: ListTile(
                          leading: Icon(Icons.public, color: AppColors.success), title: Text('نشر على الموقع')),
                    ),
                  if (model.status != ModelStatus.hidden)
                    const PopupMenuItem(
                      value: ModelStatus.hidden,
                      child: ListTile(
                          leading: Icon(Icons.visibility_off_outlined, color: AppColors.error),
                          title: Text('إخفاء من الموقع')),
                    ),
                  if (model.status != ModelStatus.draft)
                    const PopupMenuItem(
                      value: ModelStatus.draft,
                      child: ListTile(leading: Icon(Icons.edit_note), title: Text('رجّعه مسودة')),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
