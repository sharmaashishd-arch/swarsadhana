import 'dart:convert';

import 'package:flutter/services.dart';

class PracticeInstrument {
  const PracticeInstrument(this.id, this.label, this.asset, this.gain);

  final String id;
  final String label;
  final String asset;
  final double gain;
}

class PracticeInstrumentCatalog {
  PracticeInstrumentCatalog._(this.defaultId, this.choices);

  static const _directory = 'assets/soundfonts';
  final String defaultId;
  final List<PracticeInstrument> choices;

  PracticeInstrument? find(String? id) {
    for (final voice in choices) {
      if (voice.id == id) return voice;
    }
    return null;
  }

  static Future<PracticeInstrumentCatalog> load(AssetBundle bundle) async {
    final data =
        jsonDecode(await bundle.loadString('$_directory/instruments.json'))
            as Map<String, dynamic>;
    return PracticeInstrumentCatalog._(
      data['default'] as String,
      List.unmodifiable([
        for (final voice in data['instruments'] as List<dynamic>)
          PracticeInstrument(
            voice['id'] as String,
            voice['label'] as String,
            '$_directory/${voice['sf2']}',
            (voice['gain'] as num).toDouble(),
          ),
      ]),
    );
  }
}
