import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_soloud/flutter_soloud.dart';
import 'package:provider/provider.dart';

import '../../core/audio/audio_engine.dart';
import '../../core/audio/swar_player.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/practice_instrument_picker.dart';
import '../tanpura/providers/tanpura_provider.dart';
import 'ear_practice_catalog.dart';

class EarPracticeScreen extends StatefulWidget {
  final bool embedded;
  final bool active;

  const EarPracticeScreen(
      {super.key, this.embedded = false, this.active = true});

  @override
  State<EarPracticeScreen> createState() => _EarPracticeScreenState();
}

class _EarPracticeScreenState extends State<EarPracticeScreen> {
  late final SwarPlayer _player;
  late final TanpuraProvider _tanpura;
  late final AudioEngine _audio;
  EarPracticeCatalog? _catalog;
  EarNoteSet? _set;
  int _length = 1;
  double _pace = 1;
  List<String> _target = [];
  final List<String> _answer = [];
  bool _played = false;
  bool _checked = false;
  bool _drone = false;
  bool _ownsDrone = false;
  bool _changingDrone = false;
  bool _loadingFailed = false;
  String? _audioError;
  int _run = 0;
  int _heard = 0;
  SoundHandle? _handle;
  Timer? _timer;
  Completer<void>? _waiting;
  Future<void> _prepare = Future.value();

  @override
  void initState() {
    super.initState();
    _player = context.read<SwarPlayer>();
    _player.instrument.addListener(_onInstrumentChanged);
    _player.changingInstrument.addListener(_onInstrumentLoading);
    _tanpura = context.read<TanpuraProvider>();
    _audio = context.read<AudioEngine>();
    _load();
  }

  Future<void> _load() async {
    try {
      final content =
          await rootBundle.loadString('assets/exercises/ear_practice.json');
      final catalog = EarPracticeCatalog.fromJson(json.decode(content));
      if (!mounted) return;
      _catalog = catalog;
      _set = catalog.thaats.firstWhere((set) => set.id == catalog.defaultId);
      _next();
    } catch (_) {
      if (mounted) setState(() => _loadingFailed = true);
    }
  }

  void _next({bool autoplay = false}) {
    _cancel();
    setState(() {
      _target = _set!.generate(_length, previous: _target);
      _answer.clear();
      _played = false;
      _heard = 0;
      _checked = false;
      _audioError = null;
    });
    if (autoplay) unawaited(_play(_target));
  }

  void _cancel() {
    _run++;
    _timer?.cancel();
    _timer = null;
    final waiting = _waiting;
    _waiting = null;
    if (waiting != null && !waiting.isCompleted) waiting.complete();
    final handle = _handle;
    _handle = null;
    if (handle != null) _player.stopNote(handle);
  }

  Future<void> _play(List<String> notes) async {
    if (_player.changingInstrument.value) return;
    _cancel();
    final run = _run;
    bool current() => mounted && widget.active && _run == run;
    setState(() {
      _audioError = null;
      if (identical(notes, _target)) _heard = 0;
    });
    try {
      // Key changes rebuild the shared SoundFont cache.
      final pending = _prepare;
      _prepare = () async {
        await pending;
        if (current()) await _player.setKey(_audio.globalKey);
      }();
      await _prepare;
      if (!current()) return;
      final intervalMs = (480 * _pace).round();
      final clock = Stopwatch()..start();
      for (var i = 0; i < notes.length; i++) {
        final handle =
            await _player.playNote(notes[i], durationSec: intervalMs * .0008);
        if (!current()) {
          if (handle != null) _player.stopNote(handle);
          return;
        }
        if (handle == null) throw StateError('SoundFont unavailable');
        _handle = handle;
        if (identical(notes, _target)) setState(() => _heard = i + 1);
        final wait = (i + 1) * intervalMs - clock.elapsedMilliseconds;
        if (wait > 0) {
          final gate = _waiting = Completer<void>();
          _timer = Timer(Duration(milliseconds: wait), gate.complete);
          await gate.future;
          if (!current()) return;
          _waiting = null;
          _timer = null;
        }
      }
      _handle = null;
      if (identical(notes, _target)) setState(() => _played = true);
    } catch (_) {
      if (current()) {
        _prepare = Future.value();
        setState(() => _audioError = 'Audio could not play. Try again.');
      }
    }
  }

  Future<void> _setDrone(bool enabled) async {
    setState(() {
      _changingDrone = true;
      _audioError = null;
    });
    try {
      if (enabled && !_tanpura.isPlaying1) {
        _ownsDrone = true;
        await _tanpura.play1();
      } else if (!enabled && _ownsDrone) {
        await _tanpura.stop1();
        _ownsDrone = false;
      }
      if (!mounted || !widget.active) {
        if (_ownsDrone) await _tanpura.stop1();
        _ownsDrone = false;
        return;
      }
      if (enabled && !_tanpura.isPlaying1) {
        _ownsDrone = false;
        throw StateError('Tanpura unavailable');
      }
      setState(() => _drone = enabled);
    } catch (_) {
      if (mounted) setState(() => _audioError = 'Tanpura could not start.');
    } finally {
      if (mounted) setState(() => _changingDrone = false);
    }
  }

  @override
  void didUpdateWidget(covariant EarPracticeScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active && !widget.active) {
      _cancel();
      _heard = 0;
      _drone = false;
      if (_ownsDrone && !_changingDrone) {
        _ownsDrone = false;
        unawaited(_tanpura.stop1());
      }
    }
  }

  void _onInstrumentLoading() {
    if (_player.changingInstrument.value) _cancel();
  }

  void _onInstrumentChanged() {
    if (_set != null) _next();
  }

  @override
  void dispose() {
    _player.instrument.removeListener(_onInstrumentChanged);
    _player.changingInstrument.removeListener(_onInstrumentLoading);
    _cancel();
    if (_ownsDrone) unawaited(_tanpura.stop1());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final catalog = _catalog;
    final set = _set;
    final content = Material(
      type: MaterialType.transparency,
      child: catalog == null || set == null
          ? Center(
              child: _loadingFailed
                  ? const Text('Ear practice could not load.')
                  : const CircularProgressIndicator())
          : LayoutBuilder(builder: (context, constraints) {
              final wide = constraints.maxWidth >= 760;
              final settings = _settings(catalog, set, wide: wide);
              final round = _round(context, set);
              return ListView(
                padding: EdgeInsets.all(wide ? 24 : 16),
                children: [
                  Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 980),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (widget.embedded) ...[
                            Text('Ear Practice',
                                style: Theme.of(context)
                                    .textTheme
                                    .displayMedium
                                    ?.copyWith(color: AppTheme.gold)),
                            const SizedBox(height: 12),
                          ],
                          if (wide)
                            Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Expanded(child: round),
                                  const SizedBox(width: 24),
                                  SizedBox(width: 246, child: settings),
                                ])
                          else ...[
                            settings,
                            const SizedBox(height: 12),
                            round,
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
              );
            }),
    );
    if (widget.embedded) return content;
    return Scaffold(
        appBar: AppBar(title: const Text('Ear Practice')),
        body: SafeArea(child: content));
  }

  Widget _settings(EarPracticeCatalog catalog, EarNoteSet set,
      {required bool wide}) {
    return ExpansionTile(
      key: const PageStorageKey('ear-settings'),
      initiallyExpanded: wide,
      tilePadding: EdgeInsets.zero,
      shape: const Border(
        top: BorderSide(color: AppTheme.surfaceLight),
        bottom: BorderSide(color: AppTheme.surfaceLight),
      ),
      collapsedShape: const Border(
        top: BorderSide(color: AppTheme.surfaceLight),
        bottom: BorderSide(color: AppTheme.surfaceLight),
      ),
      title: const Text('Practice settings'),
      subtitle: Text(
          '${set.label} · $_length ${_length == 1 ? 'swar' : 'swars'}',
          style: const TextStyle(color: AppTheme.textSecondary)),
      childrenPadding: const EdgeInsets.only(bottom: 12),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DropdownButtonFormField<EarNoteSet>(
          initialValue: set,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Note set'),
          items: [
            for (final choice in catalog.thaats)
              DropdownMenuItem(
                  value: choice,
                  child: Text('Thaat · ${choice.label}',
                      overflow: TextOverflow.ellipsis)),
            for (final choice in catalog.ragas)
              DropdownMenuItem(
                  value: choice,
                  child: Text('Raga · ${choice.label}',
                      overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (choice) {
            if (choice == null) return;
            _set = choice;
            _length = _length.clamp(1, choice.maxLength);
            _next();
          },
        ),
        const SizedBox(height: 8),
        Text(
            '${set.subset ? 'Shuddha subset' : 'Shuddha swars'} · ${set.keys.join(' ')}',
            style: const TextStyle(color: AppTheme.textSecondary)),
        const SizedBox(height: 12),
        const PracticeInstrumentPicker(),
        const SizedBox(height: 12),
        const Text('Swars per phrase'),
        Wrap(
          spacing: 6,
          children: [
            for (var size = 1; size <= 8; size++)
              ChoiceChip(
                label: Text('$size'),
                selected: size == _length,
                onSelected: size > set.maxLength
                    ? null
                    : (_) {
                        _length = size;
                        _next();
                      },
              ),
          ],
        ),
        Wrap(
          spacing: 16,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            DropdownButton<double>(
              value: _pace,
              items: const [
                DropdownMenuItem(value: 1, child: Text('Normal speed')),
                DropdownMenuItem(value: 1.5, child: Text('Slow speed')),
              ],
              onChanged: (value) => setState(() => _pace = value!),
            ),
            FilterChip(
                label: const Text('Tanpura'),
                selected: _drone,
                onSelected: _changingDrone ? null : _setDrone),
          ],
        ),
      ],
    );
  }

  Widget _round(BuildContext context, EarNoteSet set) {
    final heading = Theme.of(context).textTheme.titleMedium;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppTheme.surfaceDark,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: AppTheme.surfaceLight),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text('Listen', style: heading),
                Text('$_length ${_length == 1 ? 'swar' : 'swars'}',
                    style: const TextStyle(color: AppTheme.textSecondary)),
              ]),
              const SizedBox(height: 14),
              ExcludeSemantics(
                child: Row(children: [
                  for (var i = 0; i < _length; i++)
                    Expanded(
                        child: Container(
                      height: 5,
                      margin: EdgeInsets.only(right: i == _length - 1 ? 0 : 5),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(3),
                        color:
                            i < _heard ? AppTheme.gold : AppTheme.surfaceLight,
                      ),
                    )),
                ]),
              ),
              const SizedBox(height: 14),
              Wrap(spacing: 8, runSpacing: 6, children: [
                FilledButton.icon(
                  onPressed: () => _play(_target),
                  icon: const Icon(Icons.play_arrow),
                  label: Text(_checked
                      ? 'Play answer'
                      : _played
                          ? 'Replay phrase'
                          : 'Play phrase'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _play(const ['Sa']),
                  icon: const Icon(Icons.music_note),
                  label: const Text('Play Sa'),
                ),
              ]),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: Text('Your answer', style: heading)),
          IconButton(
            tooltip: 'Undo last swar',
            onPressed: _checked || _answer.isEmpty
                ? null
                : () => setState(_answer.removeLast),
            icon: const Icon(Icons.undo),
          ),
          TextButton(
            onPressed: _checked || _answer.isEmpty
                ? null
                : () => setState(_answer.clear),
            child: const Text('Clear'),
          ),
        ]),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (var i = 0; i < _length; i++) _slot(context, i),
        ]),
        const SizedBox(height: 12),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final swar in set.keys)
            OutlinedButton(
              onPressed: _played && !_checked && _answer.length < _length
                  ? () => setState(() => _answer.add(swar))
                  : null,
              style: OutlinedButton.styleFrom(
                  minimumSize: const Size(56, 48), padding: EdgeInsets.zero),
              child: Text(swar),
            ),
        ]),
        if (_checked || _audioError != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Semantics(
                liveRegion: true,
                child: Text(_audioError ?? _result,
                    style: const TextStyle(color: AppTheme.goldLight))),
          ),
        const Divider(height: 24),
        Wrap(spacing: 8, runSpacing: 6, children: [
          FilledButton(
            onPressed: _checked || _answer.length != _length
                ? null
                : () => setState(() => _checked = true),
            child: const Text('Check answer'),
          ),
          TextButton.icon(
            onPressed: () => _next(autoplay: true),
            icon: const Icon(Icons.arrow_forward),
            label: const Text('Next phrase'),
          ),
        ]),
      ],
    );
  }

  String get _result {
    final count = _answer
        .asMap()
        .entries
        .where((entry) => entry.value == _target[entry.key])
        .length;
    return '$count/$_length correct · ${_target.join(' ')}';
  }

  Widget _slot(BuildContext context, int i) {
    final guess = i < _answer.length ? _answer[i] : '–';
    final correct = _checked && guess == _target[i];
    final resultColor = correct ? AppTheme.success : AppTheme.error;
    return Semantics(
      label: _checked
          ? (correct ? '$guess, correct' : '$guess, should be ${_target[i]}')
          : 'Slot ${i + 1}: $guess',
      excludeSemantics: true,
      child: Container(
        constraints: const BoxConstraints(minWidth: 46, minHeight: 44),
        padding: const EdgeInsets.symmetric(horizontal: 6),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(6),
          color: _checked
              ? Color.alphaBlend(
                  resultColor.withValues(alpha: 0.18), AppTheme.surfaceDark)
              : null,
          border:
              Border.all(color: _checked ? resultColor : AppTheme.textMuted),
        ),
        // A Wrap needs an intrinsic width rather than an expanding alignment.
        width: 56,
        child: Text(_checked ? '$guess ${correct ? '✓' : '×'}' : guess),
      ),
    );
  }
}
