import 'dart:math';

class EarNoteSet {
  final String id;
  final String label;
  final List<String> keys;
  final bool subset;
  final List<List<String>>? phrases;

  EarNoteSet(this.id, this.label, this.keys,
      {this.subset = false, this.phrases});

  int get maxLength {
    final source = phrases;
    if (source == null) return keys.isEmpty ? 0 : 8;
    var longest = 0;
    for (final phrase in source) {
      var run = 0;
      for (final note in phrase) {
        run = keys.contains(note) ? run + 1 : 0;
        longest = max(longest, run);
      }
    }
    return min(longest, 8);
  }

  List<String> generate(int length,
      {List<String> previous = const [], Random? random}) {
    if (length < 1 || length > maxLength) {
      throw RangeError('Unsupported phrase length');
    }
    final rng = random ?? Random();
    T pick<T>(List<T> items) => items[rng.nextInt(items.length)];
    final prior = previous.join(' ');
    final source = phrases;
    if (source != null) {
      final windows = <String, List<String>>{};
      for (final phrase in source) {
        for (var start = 0; start <= phrase.length - length; start++) {
          final notes = phrase.sublist(start, start + length);
          if (notes.every(keys.contains)) windows[notes.join(' ')] = notes;
        }
      }
      final fresh = windows.entries
          .where((entry) => entry.key != prior)
          .map((entry) => entry.value)
          .toList();
      return pick(fresh.isNotEmpty ? fresh : windows.values.toList());
    }
    final notes = [pick(keys)];
    while (notes.length < length) {
      final last = keys.indexOf(notes.last);
      final nearby = keys.sublist(max(0, last - 2), min(keys.length, last + 3));
      notes.add(pick(length <= 3 && rng.nextDouble() < .75 ? nearby : keys));
    }
    if (notes.join(' ') == prior && keys.length > 1) {
      notes[length - 1] = keys[(keys.indexOf(notes.last) + 1) % keys.length];
    }
    return notes;
  }
}

class EarPracticeCatalog {
  final String defaultId;
  final List<EarNoteSet> thaats;
  final List<EarNoteSet> ragas;

  const EarPracticeCatalog(this.defaultId, this.thaats, this.ragas);

  factory EarPracticeCatalog.fromJson(Map<String, dynamic> json) {
    final shuddha = (json['shuddha_swars'] as List).cast<String>();
    return EarPracticeCatalog(
      json['default_set'] as String,
      [
        for (final thaat in json['thaats'] as List)
          EarNoteSet(
            thaat['id'] as String,
            thaat['label'] as String,
            shuddha
                .where((swar) => (thaat['swars'] as List).contains(swar))
                .toList(),
            subset:
                (thaat['swars'] as List).any((swar) => !shuddha.contains(swar)),
          ),
      ],
      [
        for (final raga in json['ragas'] as List)
          _raga(raga as Map<String, dynamic>, shuddha),
      ],
    );
  }

  static EarNoteSet _raga(Map<String, dynamic> data, List<String> shuddha) {
    final phrases = (data['phrases'] as List)
        .map((phrase) => (phrase as List).cast<String>())
        .toList();
    return EarNoteSet(
      data['id'] as String,
      data['label'] as String,
      shuddha
          .where((swar) => phrases.any((phrase) => phrase.contains(swar)))
          .toList(),
      phrases: phrases,
    );
  }
}
