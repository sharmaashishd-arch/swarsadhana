import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_soloud/flutter_soloud.dart';
import 'package:dart_melty_soundfont/dart_melty_soundfont.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../constants/music_constants.dart';
import 'practice_instruments.dart';

/// Plays individual swar notes using the selected practice SoundFont.
///
/// Pre-renders all swar notes at initialization for instant triggered playback.
/// Renders at 48 kHz / 32-bit float for quality parity with the web engine.
/// Uses dart_melty_soundfont for SF2 synthesis and flutter_soloud for output.
class SwarPlayer {
  static const _instrumentPreference = 'ss_practice_instrument';
  static const int _sampleRate = 48000;
  static const double _maxNoteDuration = 2.0;
  static const int _velocity = 100;
  static const int _channels = 2;

  /// Exposed for tests.
  static int get channelCount => _channels;
  static int get sampleRateHz => _sampleRate;

  final SoLoud _soLoud;
  Synthesizer? _synth;
  RootKey _currentKey = PracticeDefaults.key;
  int _saptakShift = 0;

  final Map<String, AudioSource> _noteCache = {};
  final Map<String, AudioSource> _sustainCache = {};
  final Map<String, double> _sustainSeconds = {};
  bool _isInitialized = false;
  PracticeInstrumentCatalog? _catalog;
  SharedPreferences? _preferences;
  Future<void> _pending = Future.value();
  final _instrument = ValueNotifier<PracticeInstrument?>(null);
  final _changingInstrument = ValueNotifier(false);

  ValueListenable<PracticeInstrument?> get instrument => _instrument;
  ValueListenable<bool> get changingInstrument => _changingInstrument;
  List<PracticeInstrument> get instruments => _catalog?.choices ?? const [];

  /// Swar name → semitone offset from Sa.
  /// Matches the exercise JSON "swaras" definitions.
  static final swarSemitones = swarSemitoneOffsets;

  SwarPlayer(this._soLoud);

  bool get isInitialized => _isInitialized;

  /// Load the SF2 and pre-render all swar notes for the current key.
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      final catalog =
          _catalog = await PracticeInstrumentCatalog.load(rootBundle);
      try {
        _preferences = await SharedPreferences.getInstance();
      } catch (error) {
        debugPrint('Practice instrument preference unavailable: $error');
      }
      final fallback = catalog.find(catalog.defaultId)!;
      final preferred =
          catalog.find(_preferences?.getString(_instrumentPreference));
      if (preferred != null && preferred != fallback) {
        try {
          await _loadInstrument(preferred);
        } catch (error) {
          debugPrint(
              'Could not load practice instrument ${preferred.id}: $error');
          await _loadInstrument(fallback);
        }
      } else {
        await _loadInstrument(fallback);
      }
      _isInitialized = true;
      debugPrint('SwarPlayer initialized with ${_noteCache.length} notes');
    } catch (e) {
      debugPrint('SwarPlayer initialization failed: $e');
      rethrow;
    }
  }

  Future<void> _loadInstrument(PracticeInstrument voice) async {
    final synth = Synthesizer.loadByteData(
      await rootBundle.load(voice.asset),
      SynthesizerSettings(
        sampleRate: _sampleRate,
        blockSize: 64,
        maximumPolyphony: 8,
        enableReverbAndChorus: true,
      ),
    )..selectPreset(channel: 0, preset: 0);
    await _replaceNotes(synth, voice, _currentKey, _saptakShift);
    _synth = synth;
    _instrument.value = voice;
  }

  Future<void> setInstrument(PracticeInstrument voice) async {
    if (!_isInitialized ||
        _changingInstrument.value ||
        _instrument.value == voice) {
      return;
    }
    _changingInstrument.value = true;
    try {
      await _enqueue(() => _loadInstrument(voice));
      try {
        await _preferences?.setString(_instrumentPreference, voice.id);
      } catch (error) {
        debugPrint('Could not save practice instrument: $error');
      }
    } finally {
      _changingInstrument.value = false;
    }
  }

  Future<void> _enqueue(Future<void> Function() operation) {
    final next = _pending.then((_) => operation());
    _pending = next.then((_) {}, onError: (Object _, StackTrace __) {});
    return next;
  }

  /// Change the key and re-render all cached notes.
  Future<void> setKey(RootKey key) =>
      _enqueue(() => _retune(key, _saptakShift));

  /// Set saptak shift in semitones (-12, 0, +12) and re-render.
  Future<void> setSaptak(int semitoneShift) =>
      _enqueue(() => _retune(_currentKey, semitoneShift));

  Future<void> _retune(RootKey key, int semitoneShift) async {
    if (_currentKey == key && _saptakShift == semitoneShift) return;
    if (_isInitialized) {
      await _replaceNotes(_synth!, _instrument.value!, key, semitoneShift);
    }
    _currentKey = key;
    _saptakShift = semitoneShift;
  }

  int get saptakShift => _saptakShift;

  static const int _releaseMs = 50;

  /// Render any longer holds before starting the shared practice clock.
  Future<void> prepareSustains(Map<String, double> durations) =>
      _enqueue(() => _prepareSustains(durations));

  Future<void> _prepareSustains(Map<String, double> durations) async {
    if (!_isInitialized) return;
    for (final entry in durations.entries) {
      if (entry.value <= _maxNoteDuration * 0.8 ||
          entry.value <= (_sustainSeconds[entry.key] ?? 0)) {
        continue;
      }
      final swar = entry.key;
      final bytes = _renderNoteToWav(
          _synth!, swarToMidi(swar), (entry.value + 0.05) / 0.8);
      final source =
          await _soLoud.loadMem('sustain_${swar}_${entry.value}.wav', bytes);
      final previous = _sustainCache[swar];
      _sustainCache[swar] = source;
      _sustainSeconds[swar] = entry.value;
      if (previous != null) await _soLoud.disposeSource(previous);
    }
  }

  /// Play a pre-rendered swar note. Stops after [durationSec] seconds.
  Future<SoundHandle?> playNote(String swarName, {double? durationSec}) async {
    await _pending;
    if (!_isInitialized) return null;
    if (swarName == '-') return null;

    final sustain = durationSec != null && durationSec > _maxNoteDuration * 0.8;
    final source =
        (sustain ? _sustainCache[swarName] : null) ?? _noteCache[swarName];
    if (source == null) {
      debugPrint('SwarPlayer: no cached note for "$swarName"');
      return null;
    }

    final handle = await _soLoud.play(source, volume: _instrument.value!.gain);

    if (durationSec != null) {
      final fadeStart =
          ((durationSec * 1000) - _releaseMs).round().clamp(0, 60000);
      Future.delayed(Duration(milliseconds: fadeStart), () {
        try {
          _soLoud.fadeVolume(
            handle,
            0,
            const Duration(milliseconds: _releaseMs),
          );
          _soLoud.scheduleStop(
            handle,
            const Duration(milliseconds: _releaseMs),
          );
        } catch (_) {}
      });
    }

    return handle;
  }

  /// Stop a playing note handle with a smooth fade-out.
  void stopNote(SoundHandle handle) {
    try {
      _soLoud.fadeVolume(
        handle,
        0,
        const Duration(milliseconds: _releaseMs),
      );
      _soLoud.scheduleStop(
        handle,
        const Duration(milliseconds: _releaseMs),
      );
    } catch (_) {}
  }

  Future<void> dispose() => _enqueue(() async {
        await _disposeCache();
        _synth = null;
        _isInitialized = false;
        _instrument.value = null;
      });

  /// MIDI note for a given swar name at the current key + saptak.
  /// Sa at key C, Madhya saptak = MIDI 60 (C4).
  /// Sa at key C, Mandra saptak = MIDI 48 (C3).
  /// Sa at key C, Taar saptak = MIDI 72 (C5).
  int swarToMidi(String swarName) {
    return _midi(swarName, _currentKey, _saptakShift);
  }

  int _midi(String name, RootKey key, int shift) =>
      60 + key.index + (swarSemitones[name] ?? 0) + shift;

  Future<void> _replaceNotes(Synthesizer synth, PracticeInstrument voice,
      RootKey key, int shift) async {
    final staged = <String, AudioSource>{};
    try {
      for (final name in swarSemitones.keys) {
        final midi = _midi(name, key, shift);
        staged[name] = await _soLoud.loadMem(
          'swar_${voice.id}_${name}_$midi.wav',
          _renderNoteToWav(synth, midi, _maxNoteDuration),
        );
      }
    } catch (_) {
      await _disposeSources(staged.values);
      rethrow;
    }
    await _disposeCache();
    _noteCache.addAll(staged);
  }

  Uint8List _renderNoteToWav(
      Synthesizer synth, int midiNote, double durationSec) {
    final totalFrames = (_sampleRate * durationSec).toInt();

    final attackFrames = (totalFrames * 0.8).toInt();

    synth.noteOffAll();
    synth.noteOn(channel: 0, key: midiNote, velocity: _velocity);

    // Stereo interleaved Float32: L0 R0 L1 R1 …
    final allSamples = Float32List(totalFrames * _channels);

    int rendered = 0;
    while (rendered < attackFrames) {
      final chunkSize = (attackFrames - rendered).clamp(0, 512);
      if (chunkSize <= 0) break;
      final buf = Float32List(chunkSize * _channels);
      synth.renderInterleaved(buf);
      allSamples.setRange(
        rendered * _channels,
        rendered * _channels + chunkSize * _channels,
        buf,
      );
      rendered += chunkSize;
    }

    synth.noteOff(channel: 0, key: midiNote);

    while (rendered < totalFrames) {
      final chunkSize = (totalFrames - rendered).clamp(0, 512);
      if (chunkSize <= 0) break;
      final buf = Float32List(chunkSize * _channels);
      synth.renderInterleaved(buf);
      allSamples.setRange(
        rendered * _channels,
        rendered * _channels + chunkSize * _channels,
        buf,
      );
      rendered += chunkSize;
    }

    return float32ToWav(allSamples, _sampleRate, _channels);
  }

  /// Wrap IEEE Float32 PCM samples into a valid WAV byte buffer (format 3).
  @visibleForTesting
  static Uint8List float32ToWav(
      Float32List samples, int sampleRate, int channels) {
    const bytesPerSample = 4;
    final dataSize = samples.length * bytesPerSample;
    final fileSize = 36 + dataSize;
    final buffer = ByteData(44 + dataSize);

    void writeAscii(int offset, String s) {
      for (int i = 0; i < s.length; i++) {
        buffer.setUint8(offset + i, s.codeUnitAt(i));
      }
    }

    // RIFF header
    writeAscii(0, 'RIFF');
    buffer.setUint32(4, fileSize, Endian.little);
    writeAscii(8, 'WAVE');

    // fmt chunk
    writeAscii(12, 'fmt ');
    buffer.setUint32(16, 16, Endian.little);
    buffer.setUint16(20, 3, Endian.little); // IEEE float format
    buffer.setUint16(22, channels, Endian.little);
    buffer.setUint32(24, sampleRate, Endian.little);
    buffer.setUint32(28, sampleRate * channels * bytesPerSample, Endian.little);
    buffer.setUint16(32, channels * bytesPerSample, Endian.little);
    buffer.setUint16(34, 32, Endian.little);

    // data chunk
    writeAscii(36, 'data');
    buffer.setUint32(40, dataSize, Endian.little);

    for (int i = 0; i < samples.length; i++) {
      buffer.setFloat32(44 + i * bytesPerSample, samples[i], Endian.little);
    }

    return buffer.buffer.asUint8List();
  }

  /// Legacy Int16 WAV encoder — kept for backward compatibility / testing.
  @visibleForTesting
  static Uint8List int16ToWav(Int16List samples, int sampleRate, int channels) {
    final dataSize = samples.length * 2;
    final fileSize = 36 + dataSize;
    final buffer = ByteData(44 + dataSize);

    void writeAscii(int offset, String s) {
      for (int i = 0; i < s.length; i++) {
        buffer.setUint8(offset + i, s.codeUnitAt(i));
      }
    }

    writeAscii(0, 'RIFF');
    buffer.setUint32(4, fileSize, Endian.little);
    writeAscii(8, 'WAVE');

    writeAscii(12, 'fmt ');
    buffer.setUint32(16, 16, Endian.little);
    buffer.setUint16(20, 1, Endian.little); // PCM format
    buffer.setUint16(22, channels, Endian.little);
    buffer.setUint32(24, sampleRate, Endian.little);
    buffer.setUint32(28, sampleRate * channels * 2, Endian.little);
    buffer.setUint16(32, channels * 2, Endian.little);
    buffer.setUint16(34, 16, Endian.little);

    writeAscii(36, 'data');
    buffer.setUint32(40, dataSize, Endian.little);

    for (int i = 0; i < samples.length; i++) {
      buffer.setInt16(44 + i * 2, samples[i], Endian.little);
    }

    return buffer.buffer.asUint8List();
  }

  Future<void> _disposeCache() async {
    await _disposeSources([..._noteCache.values, ..._sustainCache.values]);
    _noteCache.clear();
    _sustainCache.clear();
    _sustainSeconds.clear();
  }

  Future<void> _disposeSources(Iterable<AudioSource> sources) async {
    for (final source in sources) {
      try {
        await _soLoud.disposeSource(source);
      } catch (_) {}
    }
  }
}
