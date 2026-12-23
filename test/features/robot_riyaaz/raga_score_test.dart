import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_soloud/flutter_soloud.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:swarsadhana/core/audio/audio_engine.dart';
import 'package:swarsadhana/core/audio/swar_player.dart';
import 'package:swarsadhana/features/robot_riyaaz/models/exercise.dart';
import 'package:swarsadhana/features/robot_riyaaz/models/grading.dart';
import 'package:swarsadhana/features/robot_riyaaz/models/raga_score.dart';
import 'package:swarsadhana/features/robot_riyaaz/providers/robot_riyaaz_provider.dart';
import 'package:swarsadhana/features/robot_riyaaz/screens/robot_riyaaz_screen.dart';
import 'package:swarsadhana/features/tabla/providers/tabla_provider.dart';
import 'package:swarsadhana/features/tanpura/providers/tanpura_provider.dart';

Map<String, dynamic> readJson(String path) =>
    json.decode(File(path).readAsStringSync()) as Map<String, dynamic>;

void main() {
  final base = readJson('assets/exercises/hindustani_class1.json');
  final pack = readJson('assets/exercises/raga_scores.json');
  final fixture = readJson('test/fixtures/raga_timeline.json');

  test('the library discovers a third raga from score data', () {
    final library = ExerciseLibrary.fromJson(base, scorePack: {
      ...pack,
      'exercises': [...pack['exercises'], fixture['exercise']],
    });
    expect(library.categories, contains('Raga Scores'));
    final score = library.exercises.last.score!;
    for (final vector in fixture['vectors']) {
      final timeline = score.timeline(vector['scope']);
      expect(timeline.entry, vector['entry']);
      expect(timeline.duration, vector['duration']);
      expect(timeline.period, vector['period']);
      expect(timeline.events.map((event) => event.tick), vector['ticks']);
    }
    final notes = score.timeline('opening:turn').events;
    expect(notes.map((event) => event.swar), ['Ni.', null, 'Re', 'Ga']);
    expect(notes.first.duration, 3);
  });

  test('Bhupali enters at khali at either playback tempo', () {
    final library = ExerciseLibrary.fromJson(base, scorePack: pack);
    final exercise =
        library.exercises.firstWhere((ex) => ex.id == 'bhupali_geet_2');
    final score = exercise.score!;
    for (final scope in ['sthayi', 'antara', 'sthayi:line_1']) {
      final t = score.timeline(scope);
      expect(t.events.first.tick, 8);
      expect(t.events.first.tick / t.unit * 60 / 60, 8);
      expect(t.events.first.tick / t.unit * 60 / 120, 4);
      expect(t.period % score.cycle, 0);
    }
  });

  test('untimed phrases enter immediately and repeat at their own length', () {
    final source = fixture['exercise']['score'] as Map<String, dynamic>;
    final part = source['parts'][0] as Map<String, dynamic>;
    final phrase = part['phrases'][0] as Map<String, dynamic>;
    final score = RagaScore.fromJson({
      ...source,
      'parts': [
        {
          ...part,
          'phrases': [
            {...phrase, 'entry_matra': null}
          ]
        }
      ]
    }, null, 4);
    final t = score.timeline('full');
    expect(t.entry, 0);
    expect(t.period, t.duration);
  });

  test('the selected data-only scope drives the native playback adapters',
      () async {
    final tabla = _ClockTabla();
    final guide = _TracingGuide(tabla);
    final provider =
        RobotRiyaazProvider(guide, TanpuraProvider(AudioEngine()), tabla);
    provider.toggleTanpura();
    await provider.loadExercises(
        bundle: _ScoreBundle(base, {
      ...pack,
      'exercises': [...pack['exercises'], fixture['exercise']],
    }));
    expect(provider.error, isNull);
    final third = provider.getExercisesByCategory('Raga Scores').last;
    provider.selectExercise(third.id);
    provider.selectPracticeScope('opening:turn');
    provider.setTempo(200);
    final heardFirst = guide.notes.first;
    final singAlong = provider.startSession(PracticeMode.singAlong);
    final first = await heardFirst.timeout(const Duration(seconds: 5));
    expect(first.$1, 'Ni.');
    expect(first.$2, closeTo(1.5, 0.10));
    expect(first.$3, closeTo(0.45, 0.001));
    provider.stopSession();
    await singAlong;

    var responseCount = -1;
    final responseStarted = Completer<void>();
    provider.addListener(() {
      if (provider.sessionState == RobotSessionState.practice &&
          !responseStarted.isCompleted) {
        responseCount = guide.count;
        responseStarted.complete();
      }
    });
    final repeat = provider.startSession(PracticeMode.guidedPractice);
    await responseStarted.future.timeout(const Duration(seconds: 6));
    await Future<void>.delayed(const Duration(milliseconds: 700));
    expect(guide.count, responseCount);
    expect(provider.currentBeatIndex, greaterThanOrEqualTo(6));
    provider.stopSession();
    await repeat;
    provider.dispose();
    await guide.close();
  });

  testWidgets('a data-only raga is selectable in the native practice library',
      (tester) async {
    final tabla = _ClockTabla();
    final guide = _TracingGuide(tabla);
    final provider =
        RobotRiyaazProvider(guide, TanpuraProvider(AudioEngine()), tabla);
    await provider.loadExercises(
        bundle: _ScoreBundle(base, {
      ...pack,
      'exercises': [fixture['exercise']],
    }));
    await tester.pumpWidget(ChangeNotifierProvider.value(
      value: provider,
      child: const MaterialApp(home: Scaffold(body: RobotRiyaazScreen())),
    ));
    final category = find.text('Raga Scores');
    await tester.ensureVisible(category);
    await tester.tap(category);
    await tester.pumpAndSettle();
    await tester.tap(find.text(fixture['exercise']['title'] as String));
    await tester.pumpAndSettle();
    final scope =
        find.widgetWithText(ChoiceChip, 'Opening movement / Turn · matra 6');
    await tester.ensureVisible(scope);
    await tester.tap(scope);
    await tester.pumpAndSettle();
    expect(provider.selectedScopeId, 'opening:turn');
    final repeat = find.text('Repeat After Teacher');
    await tester.ensureVisible(repeat);
    await tester.tap(repeat);
    await tester.pumpAndSettle();
    expect(provider.currentMode, PracticeMode.guidedPractice);
    await tester.pumpWidget(const SizedBox.shrink());
    provider.dispose();
    await guide.close();
  });
}

class _ScoreBundle extends CachingAssetBundle {
  final Map<String, dynamic> base;
  final Map<String, dynamic> pack;
  _ScoreBundle(this.base, this.pack);

  @override
  Future<ByteData> load(String key) async => ByteData.sublistView(
        Uint8List.fromList(utf8.encode(
            json.encode(key.endsWith('raga_scores.json') ? pack : base))),
      );
}

class _ClockTabla extends TablaProvider {
  Stopwatch? clock;
  _ClockTabla() : super(AudioEngine());

  @override
  Future<void> play({Stopwatch? sessionClock}) async {
    clock = sessionClock?..start();
  }
}

class _TracingGuide extends SwarPlayer {
  final _ClockTabla tabla;
  final _notes = StreamController<(String, double, double)>.broadcast();
  int count = 0;
  _TracingGuide(this.tabla) : super(SoLoud.instance);

  Stream<(String, double, double)> get notes => _notes.stream;
  Future<void> close() => _notes.close();

  @override
  Future<void> setSaptak(int semitoneShift) async {}
  @override
  Future<void> prepareSustains(Map<String, double> durations) async {}
  @override
  Future<SoundHandle?> playNote(String swarName, {double? durationSec}) async {
    count++;
    _notes.add(
        (swarName, tabla.clock!.elapsedMicroseconds / 1000000, durationSec!));
    return null;
  }
}
