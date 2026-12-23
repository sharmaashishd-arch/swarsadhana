import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_soloud/flutter_soloud.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:swarsadhana/core/audio/audio_engine.dart';
import 'package:swarsadhana/core/audio/swar_player.dart';
import 'package:swarsadhana/features/ear_practice/ear_practice_screen.dart';
import 'package:swarsadhana/features/robot_riyaaz/providers/robot_riyaaz_provider.dart';
import 'package:swarsadhana/features/robot_riyaaz/screens/robot_riyaaz_screen.dart';
import 'package:swarsadhana/features/tabla/providers/tabla_provider.dart';
import 'package:swarsadhana/features/tanpura/providers/tanpura_provider.dart';

void main() {
  void useEarCatalog(WidgetTester tester) {
    const key = 'assets/exercises/ear_practice.json';
    final data = ByteData.sublistView(File(key).readAsBytesSync());
    rootBundle.evict(key);
    addTearDown(() => rootBundle.evict(key));
    tester.binding.defaultBinaryMessenger.setMockMessageHandler(
      'flutter/assets',
      (message) async => const StringCodec().decodeMessage(message) == key
          ? data
          : null,
    );
  }

  testWidgets('Ear Practice follows Raga Scores and preserves its settings',
      (tester) async {
    final audio = AudioEngine();
    final player = SwarPlayer(SoLoud.instance);
    final tanpura = TanpuraProvider(audio);
    final tabla = TablaProvider(audio);
    final library = RobotRiyaazProvider(player, tanpura, tabla);
    addTearDown(tanpura.dispose);
    addTearDown(tabla.dispose);
    addTearDown(library.dispose);
    await tester.runAsync(library.loadExercises);
    useEarCatalog(tester);
    await tester.pumpWidget(MultiProvider(
      providers: [
        Provider<AudioEngine>.value(value: audio),
        Provider<SwarPlayer>.value(value: player),
        ChangeNotifierProvider<TanpuraProvider>.value(value: tanpura),
        ChangeNotifierProvider<RobotRiyaazProvider>.value(value: library),
      ],
      child: const MaterialApp(home: Scaffold(body: RobotRiyaazScreen())),
    ));
    await tester.pumpAndSettle();

    final ear = find.widgetWithText(FilterChip, 'Ear Practice');
    final ragas = find.widgetWithText(FilterChip, 'Raga Scores');
    final categories = tester
        .widgetList<FilterChip>(find.byType(FilterChip))
        .map((chip) => (chip.label as Text).data)
        .toList();
    expect(categories.indexOf('Raga Scores'), greaterThanOrEqualTo(0));
    expect(categories[categories.indexOf('Raga Scores') + 1], 'Ear Practice');
    await tester.ensureVisible(ear);
    await tester.tap(ear);
    await tester.pumpAndSettle();
    expect(find.byType(EarPracticeScreen), findsOneWidget);
    expect(tester.widget<FilterChip>(ear).selected, isTrue);
    expect(find.text('📚 Exercise Library'), findsOneWidget);
    if (find.widgetWithText(ChoiceChip, '2').evaluate().isEmpty) {
      await tester.tap(find.text('Practice settings'));
      await tester.pumpAndSettle();
    }
    await tester.tap(find.widgetWithText(ChoiceChip, '2'));
    await tester.pumpAndSettle();
    expect(find.text('–'), findsNWidgets(2));

    await tester.ensureVisible(ragas);
    await tester.tap(ragas);
    await tester.pumpAndSettle();
    expect(tester.widget<FilterChip>(ragas).selected, isTrue);
    await tester.ensureVisible(ear);
    await tester.tap(ear);
    await tester.pumpAndSettle();
    expect(find.text('–'), findsNWidgets(2));
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(tester.widget<FilterChip>(ragas).selected, isTrue);
  });

  testWidgets(
      'shows a hidden phrase and updates available swars for the selected set',
      (tester) async {
    useEarCatalog(tester);
    await tester.binding.setSurfaceSize(const Size(375, 812));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final audio = AudioEngine();
    final tanpura = TanpuraProvider(audio);
    addTearDown(tanpura.dispose);
    await tester.pumpWidget(MultiProvider(
      providers: [
        Provider<AudioEngine>.value(value: audio),
        Provider<SwarPlayer>.value(value: SwarPlayer(SoLoud.instance)),
        ChangeNotifierProvider<TanpuraProvider>.value(value: tanpura),
      ],
      child: const MaterialApp(home: EarPracticeScreen()),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Practice settings'));
    await tester.pumpAndSettle();
    expect(find.text('Thaat · Bilawal / Major'), findsOneWidget);
    expect(find.text('–'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, '8'));
    await tester.pumpAndSettle();
    expect(find.text('–'), findsNWidgets(8));
    final dropDown = find.text('Thaat · Bilawal / Major');
    await tester.tap(dropDown);
    await tester.pumpAndSettle();
    final durga = find.text('Raga · Durga');
    await tester.ensureVisible(durga.last);
    await tester.tap(durga.last);
    await tester.pumpAndSettle();
    expect(find.text('Shuddha swars · Sa Re Ma Pa Dha'), findsOneWidget);
    expect(find.text('–'), findsNWidgets(8));
    expect(find.widgetWithText(OutlinedButton, 'Ga'), findsNothing);
    expect(
        tester
            .widget<FilledButton>(
                find.widgetWithText(FilledButton, 'Check answer'))
            .onPressed,
        isNull);
  });
}
