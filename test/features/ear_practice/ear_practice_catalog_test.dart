import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:swarsadhana/features/ear_practice/ear_practice_catalog.dart';

void main() {
  final data =
      jsonDecode(File('assets/exercises/ear_practice.json').readAsStringSync())
          as Map<String, dynamic>;
  final catalog = EarPracticeCatalog.fromJson(data);

  test('all note sets generate shuddha-only phrases at every available length',
      () {
    expect(catalog.defaultId, 'bilawal');
    expect(
        catalog.thaats.first.keys, ['Sa', 'Re', 'Ga', 'Ma', 'Pa', 'Dha', 'Ni']);
    for (final set in [...catalog.thaats, ...catalog.ragas]) {
      expect(set.maxLength, 8);
      for (var length = 1; length <= 8; length++) {
        final first = set.generate(length, random: Random(17));
        final next = set.generate(length, previous: first, random: Random(17));
        expect(next, isNot(first));
        expect(next, hasLength(length));
        expect(next.every(set.keys.contains), isTrue);
        expect(next.every((data['shuddha_swars'] as List).contains), isTrue);
      }
    }
  });

  test('raga drills do not join notes across an excluded swar', () {
    final set = EarNoteSet('custom', 'Custom', [
      'Sa',
      'Re',
      'Ma',
      'Dha'
    ], phrases: [
      ['Sa', 'Re', 'ga', 'Ma', 'Dha']
    ]);
    expect(set.maxLength, 2);
    expect(set.generate(2, previous: ['Sa', 'Re']), ['Ma', 'Dha']);
    expect(() => set.generate(3), throwsRangeError);
  });
}
