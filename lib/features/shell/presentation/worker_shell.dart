import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/di/injection.dart';
import '../../production/presentation/cubit/production_queue_cubit.dart';
import '../../production/presentation/screens/production_screen.dart';

/// Worker area — the factory screen (T085). It reads `productionOrders` only, so a
/// worker's device never receives a price.
class WorkerShell extends StatelessWidget {
  const WorkerShell({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => sl<ProductionQueueCubit>()..start(),
      child: const ProductionScreen(),
    );
  }
}
