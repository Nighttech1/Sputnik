import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../repositories/sphere_repository.dart';
import 'evolution_tree.dart';
import 'objectives_kanban_modal.dart';

export 'evolution_tree.dart';

/// Compatibility shell: sphere folder opens Annual Goal Context (C-30 Kanban).
class NeuralSynapseModal extends StatelessWidget {
  final Sphere sphere;
  final SphereRepository sphereRepository;
  final VoidCallback onSaved;
  final VoidCallback? onDeleted;

  const NeuralSynapseModal({
    super.key,
    required this.sphere,
    required this.sphereRepository,
    required this.onSaved,
    this.onDeleted,
  });

  @override
  Widget build(BuildContext context) {
    return ObjectivesKanbanModal.fromRepository(
      sphere: sphere,
      sphereRepository: sphereRepository,
      onSaved: onSaved,
      onDeleted: onDeleted,
    );
  }
}
