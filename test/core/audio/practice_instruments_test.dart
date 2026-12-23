import 'dart:io';

import 'package:dart_melty_soundfont/dart_melty_soundfont.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:swarsadhana/core/audio/practice_instruments.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('every catalog voice renders distinct audio across practice octaves',
      () async {
    final catalog = await PracticeInstrumentCatalog.load(rootBundle);
    expect(catalog.find(catalog.defaultId)?.id, 'harmonium');
    expect(catalog.choices.map((voice) => voice.id).toSet(),
        {'harmonium', 'sitar', 'piano', 'guitar', 'flute'});
    final signatures = <int>{};
    for (final voice in catalog.choices) {
      final synth = Synthesizer.loadByteData(
        await rootBundle.load(voice.asset),
        SynthesizerSettings(sampleRate: 48000),
      )..selectPreset(channel: 0, preset: 0);
      for (final key in [48, 60, 84]) {
        synth.noteOffAll();
        synth.noteOn(channel: 0, key: key, velocity: 100);
        final samples = Float32List(8192);
        synth.renderInterleaved(samples);
        expect(samples.any((sample) => sample.abs() > 0.001), isTrue,
            reason: '${voice.label} at MIDI $key');
        if (key == 60) {
          signatures.add(Object.hashAll(samples));
        }
      }
    }
    expect(signatures.length, catalog.choices.length);
  });

  test('web and Flutter ship identical instrument catalogs', () {
    expect(File('web/assets/soundfonts/instruments.json').readAsStringSync(),
        File('assets/soundfonts/instruments.json').readAsStringSync());
  });
}
