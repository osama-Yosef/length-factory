import 'package:flutter/material.dart';

import '../constants/app_constants.dart';
import '../theme/app_colors.dart';

/// The brand mark (AF + iron + steam) framed on white, next to a screen title.
class BrandTitle extends StatelessWidget {
  final Widget title;
  const BrandTitle({super.key, required this.title});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          label: AppConstants.appName,
          image: true,
          child: Container(
            height: 36,
            width: 36,
            padding: const EdgeInsets.all(2),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(9),
              border: Border.all(color: AppColors.border),
            ),
            child: ExcludeSemantics(
              child: Image.asset('assets/images/app_icon.png', filterQuality: FilterQuality.medium),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Flexible(child: title),
      ],
    );
  }
}
