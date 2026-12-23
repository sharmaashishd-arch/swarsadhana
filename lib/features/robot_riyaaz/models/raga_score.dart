import '../../../core/constants/music_constants.dart';

/// A resolved score event and its exact duration in score ticks.
class ScoreEvent {
  final String? swar;
  final int tick;
  final int duration;
  final String scopeId;
  final String? lyric;

  const ScoreEvent(
      this.swar, this.tick, this.duration, this.scopeId, this.lyric);
}

class ScoreScope {
  final String id;
  final String label;
  final int start;
  final int end;

  const ScoreScope(this.id, this.label, this.start, this.end);
}

class ScoreTimeline {
  final List<ScoreEvent> events;
  final int unit;
  final int entry;
  final int duration;
  final int period;

  const ScoreTimeline(
      this.events, this.unit, this.entry, this.duration, this.period);
}

class RagaScore {
  final int unit;
  final int cycle;
  final int countIn;
  final List<ScoreEvent> events;
  final Map<String, ScoreScope> scopes;

  const RagaScore._(
      this.unit, this.cycle, this.countIn, this.events, this.scopes);

  factory RagaScore.fromJson(
      Map<String, dynamic> json, int? beats, int countIn) {
    final unit = json['ticks_per_matra'] as int;
    final parts = json['parts'] as List;
    if (unit < 1 || parts.isEmpty || countIn < 0) {
      throw const FormatException('Invalid score');
    }
    final cycle = (beats ?? 0) * unit;
    var cursor = 0;
    final events = <ScoreEvent>[];
    final scopes = <String, ScoreScope>{};
    final validId = RegExp(r'^[a-zA-Z0-9_-]+$');

    void align(int? entry) {
      if (entry == null) return;
      if (entry < 1 || entry > (beats ?? 0)) {
        throw const FormatException('Invalid entry matra');
      }
      cursor += ((entry - 1) * unit - cursor) % cycle;
    }

    void addScope(String id, String label, int start) {
      if (id == 'full' || scopes.containsKey(id)) {
        throw FormatException('Duplicate score scope: $id');
      }
      scopes[id] = ScoreScope(id, label, start, cursor);
    }

    for (final (index, part) in parts.indexed) {
      align((part['entry_matra'] ?? (index == 0 ? json['entry_matra'] : null))
          as int?);
      final partId = part['id'] as String;
      final label = part['label'] as String;
      final phrases = part['phrases'] as List;
      if (!validId.hasMatch(partId) || label.isEmpty || phrases.isEmpty) {
        throw const FormatException('Invalid score part');
      }
      align(phrases.first['entry_matra'] as int?);
      final partStart = cursor;
      addScope(partId, label, partStart);
      for (final phrase in phrases) {
        align(phrase['entry_matra'] as int?);
        final start = cursor;
        final phraseId = phrase['id'] as String;
        final phraseLabel = phrase['label'] as String;
        if (!validId.hasMatch(phraseId) || phraseLabel.isEmpty) {
          throw const FormatException('Invalid score phrase');
        }
        final id = '$partId:$phraseId';
        final cells = phrase['events'] as List;
        if (cells.isEmpty) throw const FormatException('Empty score phrase');
        for (final cell in cells) {
          final swar = cell[0] as String?;
          final duration = cell[1] as int;
          if (duration < 1 ||
              (swar != null && !swarSemitoneOffsets.containsKey(swar))) {
            throw const FormatException('Invalid score event');
          }
          events.add(ScoreEvent(swar, cursor, duration, id,
              cell.length > 2 ? cell[2] as String? : null));
          cursor += duration;
        }
        addScope(id, '$label / $phraseLabel', start);
      }
      scopes[partId] = ScoreScope(partId, label, partStart, cursor);
    }
    return RagaScore._(
        unit,
        cycle,
        cycle == 0 ? 0 : countIn * unit,
        List.unmodifiable(events),
        Map.unmodifiable({
          'full':
              ScoreScope('full', 'Full composition', events.first.tick, cursor),
          ...scopes,
        }));
  }

  ScoreTimeline timeline(String id) {
    final scope = scopes[id]!;
    final entry = cycle == 0 ? 0 : countIn + (scope.start - countIn) % cycle;
    final duration = scope.end - scope.start;
    final period =
        cycle == 0 ? duration : ((duration + cycle - 1) ~/ cycle) * cycle;
    return ScoreTimeline([
      for (final event in events)
        if (event.tick >= scope.start && event.tick < scope.end)
          ScoreEvent(event.swar, entry + event.tick - scope.start,
              event.duration, event.scopeId, event.lyric),
    ], unit, entry, duration, period);
  }
}
