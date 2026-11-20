/// Данные вехи по возрасту (This is the Way)
/// spherePaths: описание пути для каждой сферы жизни (sphereId -> text)
class MilestoneData {
  final String title;
  final String text;
  final List<String> images;
  final List<String> videos;
  final List<String> audios;
  /// Описание пути по сферам: sphereId -> текст
  final Map<String, String> spherePaths;

  const MilestoneData({
    this.title = '',
    this.text = '',
    this.images = const [],
    this.videos = const [],
    this.audios = const [],
    this.spherePaths = const {},
  });

  factory MilestoneData.fromJson(Map<String, dynamic> json) {
    final spherePaths = <String, String>{};
    final raw = json['spherePaths'];
    if (raw is Map) {
      for (final e in (raw as Map<String, dynamic>).entries) {
        spherePaths[e.key] = e.value?.toString() ?? '';
      }
    }
    return MilestoneData(
      title: json['title'] as String? ?? '',
      text: json['text'] as String? ?? '',
      images: (json['images'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
      videos: (json['videos'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
      audios: (json['audios'] as List<dynamic>? ?? []).map((e) => e.toString()).toList(),
      spherePaths: spherePaths,
    );
  }

  Map<String, dynamic> toJson() => {
        'title': title,
        'text': text,
        'images': images,
        'videos': videos,
        'audios': audios,
        'spherePaths': spherePaths,
      };

  MilestoneData copyWith({
    String? title,
    String? text,
    List<String>? images,
    List<String>? videos,
    List<String>? audios,
    Map<String, String>? spherePaths,
  }) =>
      MilestoneData(
        title: title ?? this.title,
        text: text ?? this.text,
        images: images ?? this.images,
        videos: videos ?? this.videos,
        audios: audios ?? this.audios,
        spherePaths: spherePaths ?? this.spherePaths,
      );
}
