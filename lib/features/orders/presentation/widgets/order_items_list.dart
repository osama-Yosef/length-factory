import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/format_utils.dart';
import '../../../../core/widgets/app_widgets.dart';
import '../../domain/entities/order_entity.dart';

/// Line items of an order. Prices are hidden for Workers.
///
/// T077 — website (v2) lines show the thickness, both colors (swatch + name),
/// bundle contents and the line note; legacy lines keep the old layout.
class OrderItemsList extends StatelessWidget {
  final List<OrderItemEntity> items;
  final bool showPrices;

  const OrderItemsList({super.key, required this.items, this.showPrices = true});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final item in items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _Thumb(item: item),
                const SizedBox(width: 12),
                Expanded(child: _Details(item: item, showPrices: showPrices)),
                _QtyChip(quantity: item.quantity),
                if (showPrices) ...[
                  const SizedBox(width: 12),
                  SizedBox(
                    width: 92,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        if ((item.discountCents ?? 0) > 0)
                          Text(
                            FormatUtils.currency(item.unitPrice * item.quantity),
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.textSecondary,
                              decoration: TextDecoration.lineThrough,
                            ),
                          ),
                        Text(
                          FormatUtils.currency(item.lineTotal),
                          textAlign: TextAlign.end,
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}

class _Thumb extends StatelessWidget {
  final OrderItemEntity item;
  const _Thumb({required this.item});

  @override
  Widget build(BuildContext context) {
    // v2 lines store a Cloudinary publicId, not a URL: show the chosen colors instead.
    final body = item.bodyColor ?? (item.bundleItems.isNotEmpty ? item.bundleItems.first.bodyColor : null);
    final acc = item.accessoryColor ?? (item.bundleItems.isNotEmpty ? item.bundleItems.first.accessoryColor : null);
    if (body != null && acc != null) {
      return Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(10),
          gradient: LinearGradient(
            begin: Alignment.topRight,
            end: Alignment.bottomLeft,
            stops: const [0.62, 0.62],
            colors: [_hex(body.hex), _hex(acc.hex)],
          ),
          border: Border.all(color: AppColors.border),
        ),
        child: item.isBundle ? const Icon(Icons.inventory_2_outlined, color: Colors.white, size: 20) : null,
      );
    }
    return ProductImage(url: item.productImage, width: 48, height: 48, radius: 10, iconSize: 22);
  }
}

class _Details extends StatelessWidget {
  final OrderItemEntity item;
  final bool showPrices;
  const _Details({required this.item, required this.showPrices});

  @override
  Widget build(BuildContext context) {
    const muted = TextStyle(fontSize: 12.5, color: AppColors.textSecondary);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          item.isBundle ? (item.offerTitle ?? item.productName) : item.productName,
          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5),
        ),
        if (item.hasOptions) ...[
          const SizedBox(height: 2),
          _OptionsLine(
            thickness: item.thickness!,
            body: item.bodyColor!,
            accessory: item.accessoryColor!,
          ),
        ],
        for (final b in item.bundleItems)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: _OptionsLine(
              prefix: '${b.quantity} × ${b.modelName}',
              thickness: b.thickness,
              body: b.bodyColor,
              accessory: b.accessoryColor,
            ),
          ),
        if (!item.isBundle && item.offerTitle != null)
          Text(item.offerTitle!, style: const TextStyle(fontSize: 12, color: AppColors.success)),
        if (showPrices)
          Text('${FormatUtils.currency(item.unitPrice)} ${item.isBundle ? 'للباكدج' : 'للوحدة'}', style: muted),
        if (item.note != null && item.note!.trim().isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text('ملاحظة: ${item.note}', style: muted.copyWith(color: AppColors.info)),
          ),
      ],
    );
  }
}

class _OptionsLine extends StatelessWidget {
  final String? prefix;
  final ThicknessSnapshot thickness;
  final ColorSnapshot body;
  final ColorSnapshot accessory;

  const _OptionsLine({this.prefix, required this.thickness, required this.body, required this.accessory});

  @override
  Widget build(BuildContext context) {
    const style = TextStyle(fontSize: 12.5, color: AppColors.textSecondary);
    return Wrap(
      spacing: 6,
      runSpacing: 2,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (prefix != null) Text(prefix!, style: style.copyWith(color: AppColors.textPrimary)),
        Text(thickness.label, style: style),
        _Swatch(hex: body.hex),
        Text('جسم ${body.name}', style: style),
        _Swatch(hex: accessory.hex),
        Text('كماليات ${accessory.name}', style: style),
      ],
    );
  }
}

class _Swatch extends StatelessWidget {
  final String hex;
  const _Swatch({required this.hex});

  @override
  Widget build(BuildContext context) => Container(
        width: 12,
        height: 12,
        decoration: BoxDecoration(
          color: _hex(hex),
          shape: BoxShape.circle,
          border: Border.all(color: AppColors.border),
        ),
      );
}

class _QtyChip extends StatelessWidget {
  final int quantity;
  const _QtyChip({required this.quantity});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        decoration: BoxDecoration(
          color: AppColors.secondarySoft,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppColors.secondary.withValues(alpha: 0.5)),
        ),
        child: Text(
          '× $quantity',
          style: const TextStyle(color: AppColors.secondaryDark, fontWeight: FontWeight.w900, fontSize: 14),
        ),
      );
}

Color _hex(String hex) {
  final v = int.tryParse(hex.replaceFirst('#', ''), radix: 16);
  return v == null ? AppColors.border : Color(0xFF000000 | v);
}
