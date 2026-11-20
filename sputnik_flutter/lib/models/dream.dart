/// Мечта (Dreams)
class Dream {
  final String id;
  final String title;
  final String description;
  final String details;
  final String materials;
  final String image;
  final String createdAt;

  const Dream({
    required this.id,
    this.title = '',
    this.description = '',
    this.details = '',
    this.materials = '',
    this.image = '',
    this.createdAt = '',
  });

  factory Dream.fromJson(Map<String, dynamic> json) => Dream(
        id: json['id'] as String? ?? '',
        title: json['title'] as String? ?? '',
        description: json['description'] as String? ?? '',
        details: json['details'] as String? ?? '',
        materials: json['materials'] as String? ?? '',
        image: json['image'] as String? ?? '',
        createdAt: json['createdAt'] as String? ?? '',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'description': description,
        'details': details,
        'materials': materials,
        'image': image,
        'createdAt': createdAt,
      };
}
