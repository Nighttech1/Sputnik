// Одноразовая миграция: сдвиг месячных целей сферы «Работа» на N месяцев вправо.
// Запуск: dart run tool/shift_work_sphere_monthly_goals.dart [months] [--dry-run]
import 'dart:convert';
import 'dart:io';

import 'package:sputnik_flutter/models/sphere.dart';
import 'package:sputnik_flutter/utils/monthly_goals_shift.dart';

const _apiUrl = 'https://sputnik.nighttech.ru/api/sync';
const _apiPassword = 'REPLACE_WITH_SYNC_PASSWORD';
const _sphereId = 'work';

Future<void> main(List<String> args) async {
  final shiftMonths = int.tryParse(args.firstWhere((a) => !a.startsWith('--'), orElse: () => '2')) ?? 2;
  final dryRun = args.contains('--dry-run');

  stdout.writeln('Fetching sync data...');
  final data = await _fetchSync();

  final backupPath =
      'tool/backups/sync-before-shift-work-${DateTime.now().toIso8601String().replaceAll(':', '-').split('.').first}.json';
  await Directory('tool/backups').create(recursive: true);
  await File(backupPath).writeAsString(const JsonEncoder.withIndent('  ').convert(data));
  stdout.writeln('Backup saved: $backupPath');

  final spheresRaw = data['spheres'] as List<dynamic>;
  final spheres = spheresRaw.map((s) => Sphere.fromJson(Map<String, dynamic>.from(s as Map))).toList();

  final idx = spheres.indexWhere((s) => s.id == _sphereId);
  if (idx < 0) {
    stderr.writeln('Sphere $_sphereId not found');
    exit(1);
  }

  final before = spheres[idx];
  stdout.writeln('Sphere: ${before.name} (${before.id})');
  stdout.writeln('Shifting monthly goals by $shiftMonths month(s) to the right...');

  final after = shiftSphereMonthlyGoals(before, shiftMonths);
  spheres[idx] = after;

  if (dryRun) {
    stdout.writeln('[dry-run] Would update ${before.months.entries.where((e) => e.value.goals.isNotEmpty).length} months');
    for (final e in after.months.entries) {
      if (e.value.goals.isEmpty) continue;
      stdout.writeln('  ${e.key}: ${e.value.goals.length} goal(s)');
    }
    return;
  }

  data['spheres'] = spheres.map((s) => s.toJson()).toList();
  await _putSync(data);
  stdout.writeln('Sync data updated on server.');
}

Future<Map<String, dynamic>> _fetchSync() async {
  final client = HttpClient();
  final req = await client.getUrl(Uri.parse(_apiUrl));
  req.headers.set('x-api-password', _apiPassword);
  final res = await req.close();
  final body = await res.transform(utf8.decoder).join();
  if (res.statusCode != 200) {
    throw HttpException('GET failed: ${res.statusCode} $body');
  }
  return Map<String, dynamic>.from(jsonDecode(body) as Map);
}

Future<void> _putSync(Map<String, dynamic> data) async {
  final client = HttpClient();
  final req = await client.putUrl(Uri.parse(_apiUrl));
  req.headers.set('x-api-password', _apiPassword);
  req.headers.contentType = ContentType.json;
  req.write(jsonEncode(data));
  final res = await req.close();
  final body = await res.transform(utf8.decoder).join();
  if (res.statusCode != 200) {
    throw HttpException('PUT failed: ${res.statusCode} $body');
  }
  stdout.writeln('PUT response: $body');
}
