# SwarSadhana (स्वर साधना)

Professional Indian Classical Music Accompaniment App for Web, iOS, and Android.

![Flutter](https://img.shields.io/badge/Flutter-3.0+-blue.svg)
![Web](https://img.shields.io/badge/Web-Audio%20API-orange.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)

## Quick Start

```bash
# Web (no dependencies beyond Python 3)
make setup-web && make web    # http://localhost:8080

# Flutter mobile
make setup-flutter && make flutter-run
```

## Overview

SwarSadhana is a professional-grade music accompaniment app designed for Indian Classical Music practice (Hindustani & Carnatic). The web version uses real-time audio synthesis via Web Audio API, while the mobile apps use high-quality audio samples with DSP processing.

### Key Features

- 🎵 **Tanpura** - Dual tanpura tracks with Pa-Sa, Ma-Sa, Ni-Sa configurations
  - Authentic Jivari (buzz) effect with adjustable intensity
  - Fine-tuning control in cents
- 🥁 **Tabla** - Multiple Taals (Teentaal, Jhaptaal, Ektaal, Rupak, Keherwa, Dadra)
  - Real-time beat visualization with Sam/Tali/Khali markers
  - Bol display in Devanagari script
  - Laya indicators (Vilambit/Madhya/Drut)
- 🕉️ **Sadhana** - Automated practice system
  - Structured exercise library (Sargam, Janti, Alankar)
  - Robot Player: Auto-play exercises with tanpura + tabla + swar
  - Robot Listener: Pitch detection and grading
  - Session flow: Demo → Practice → Score → Recommendation
- 🎓 **Guruji** - AI Tutor Mode
  - Robot sings exercises with voice-like synthesis
  - Demo → User Repeat → Grade workflow
  - Per-swar analysis with cents error and timing drift
  - Self-test harness for automated testing (robot grades itself)
- 🎻 **Swarmandal** - Background arpeggios (Pro)
- 🎹 **Harmonium/Lehra** - Melodic accompaniment (Pro)
- 🎤 **Pitch Monitor** - Real-time voice tuning with Swara mapping (Pro)
- 🎙️ **Recording** - Record your practice sessions (Pro)

### Audio Capabilities

- **Real-time synthesis** - Tanpura and Tabla sounds generated using Web Audio API oscillators
- **Authentic Jivari effect** - LFO modulation and harmonic layering for characteristic tanpura buzz
- **Zero-latency looping** for percussion
- **Time-stretching** - Change tempo without changing pitch
- **Pitch-shifting** - Change key without changing tempo (all 12 keys supported)
- **Real-time mixing** with independent volume controls

## Architecture

### Web Version
```
web/
├── index.html          # Main app UI with embedded audio engine
├── app.js              # Application logic & state management
├── audio-engine.js     # Web Audio API synthesis engine
└── styles.css          # Modern responsive styling
```

### Flutter Version (iOS/Android)
```
lib/
├── core/
│   ├── audio/          # Audio engine with SoLoud integration
│   ├── constants/      # Indian music constants (Swaras, Taals)
│   ├── theme/          # Traditional Indian UI theme
│   └── utils/          # Utility functions
├── features/
│   ├── tanpura/        # Tanpura instrument module
│   ├── tabla/          # Tabla instrument module
│   ├── swarmandal/     # Swarmandal module
│   ├── harmonium/      # Harmonium/Lehra module
│   ├── pitch_monitor/  # Voice tuning module
│   ├── presets/        # Preset management
│   └── settings/       # App settings
├── screens/            # Main app screens
├── shared/
│   └── widgets/        # Reusable UI components
└── services/           # Backend services
```

## Getting Started

### Web Version (Quickest)

No installation required! The web version uses synthesized audio via Web Audio API.

1. Clone the repository:
```bash
git clone https://github.com/yourusername/swarsadhana.git
cd swarsadhana
```

2. Start a local server:
```bash
cd web && python3 -m http.server 8080
```

3. Open http://localhost:8080 in your browser

### Flutter Version (iOS/Android)

#### Prerequisites

- Flutter SDK 3.0+
- Xcode (for iOS)
- Android Studio (for Android)

#### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/swarsadhana.git
cd swarsadhana
```

2. Install dependencies:
```bash
flutter pub get
```

3. Add audio assets to `assets/audio/`:
   - `tanpura/tanpura_pa_sa.wav`
   - `tanpura/tanpura_ma_sa.wav`
   - `tanpura/tanpura_ni_sa.wav`
   - `tabla/teentaal_60bpm.wav`
   - `tabla/jhaptaal_60bpm.wav`
   - etc.

4. Run the app:
```bash
flutter run
```

## Song Decomposer

Open **Song Decomposer** in the web Exercise Library for on-device swara
transcription. The [Python Song Decomposer](docs/song-decomposer.md) analyzes a recording
and exports aligned WAV layers, draft swara notation, and GarageBand-ready MIDI.

## Ear Practice

In the Exercise Library, select **Ear Practice** next to **Raga Scores**. Play Sa, listen to a generated
phrase of 1–8 swars, and enter what you heard in order. The answer stays hidden
until you check it. Bilawal is the default. Other thaats use their shuddha subset,
and Bhupali and Durga draw contiguous passages from authored examples.

Add note sets and phrase examples in `assets/exercises/ear_practice.json`. Copy
the file to `web/assets/exercises/ear_practice.json` for web packaging. The test
suite verifies that the copies match. Altered or octave-marked notes never enter
the keypad, and a raga window cannot cross an excluded note.

## Raga Scores

Open **Raga Scores** in the practice library. Choose a composition, part, or
phrase, then set the tabla tempo and choose Sing Along or Repeat After Teacher.
Both modes loop at the selected entry phase. Change tempo from the practice
setup before starting a new run.

Add compositions in `assets/exercises/raga_scores.json`. Each record has a
stable `id`, `raga_id`, title, category, optional `taal_id`, and a `score`.
The score contains labeled parts and phrases with stable IDs. Event cells use
`[swar, durationInTicks, optionalLyric]`. For example, with two ticks per matra,
`[".Sa", 4]` holds upper Sa for two matras, `[null, 2]` is a one-matra rest,
and two successive one-tick notes share a matra. A leading dot marks taar saptak
and a trailing dot marks mandra saptak. Keep rearticulations as separate events.

`entry_matra` is 1-based and can be specified on the score, part, or phrase.
A scope without an explicit entry follows the preceding score timing. Leave
`taal_id` and entry markers out for a guide-paced phrase without tabla. Keep
alternate renditions as separate records. Store document,
page, audio cue, and review status in `source` beside the transcription.

Mirror the score asset for the web build with
`cp assets/exercises/raga_scores.json web/assets/exercises/raga_scores.json`.
The web tests check the mirror against the canonical file. The shared test
fixture in `test/fixtures/raga_timeline.json` exercises a third raga in Dadra
without extending either player. The included teacher examples mix complete
Swara Geets and labeled excerpts. Recording cues are candidate matches.

## Audio Assets (Flutter Version Only)

The web version uses synthesized audio and doesn't require audio files. For the Flutter version, audio samples should be:
- Format: WAV or MP3
- Sample Rate: 44100 Hz or 48000 Hz
- Recorded at 60 BPM (for Tabla) - will be time-stretched dynamically
- Recorded in key of C - will be pitch-shifted dynamically

## Monetization

### Free Features
- Basic Tanpura (1 track)
- Teentaal, Keherwa, Dadra

### Pro Features (Subscription)
- Dual Tanpura
- All Taals (Jhaptaal, Ektaal, Rupak, Deepchandi, Tilwada)
- Swarmandal
- Harmonium/Lehra
- Pitch Monitor
- Recording

Payment is handled via **Razorpay** with UPI support.

## Technical Stack

### Web Version
| Component | Technology |
|-----------|------------|
| Audio Engine | Web Audio API (oscillators, filters, envelopes) |
| UI | Vanilla HTML/CSS/JavaScript |
| Fonts | Google Fonts (Poppins, Noto Sans Devanagari) |

### Flutter Version (iOS/Android)
| Component | Technology |
|-----------|------------|
| Framework | Flutter |
| Audio Engine | flutter_soloud (SoLoud C++) |
| State Management | Provider |
| Local Storage | Hive + SharedPreferences |
| Payments | Razorpay Flutter |
| Analytics | Firebase Analytics |

## Indian Music Theory

### Swaras (Notes)
| Swara | Western | Hindi |
|-------|---------|-------|
| Sa | C | सा |
| Re (komal) | Db | रे॒ |
| Re | D | रे |
| Ga (komal) | Eb | ग॒ |
| Ga | E | ग |
| Ma | F | म |
| Ma (tivra) | F# | म॑ |
| Pa | G | प |
| Dha (komal) | Ab | ध॒ |
| Dha | A | ध |
| Ni (komal) | Bb | नि॒ |
| Ni | B | नि |

### Taals (Rhythmic Cycles)
- **Teentaal** - 16 beats (4+4+4+4)
- **Jhaptaal** - 10 beats (2+3+2+3)
- **Ektaal** - 12 beats (2+2+2+2+2+2)
- **Rupak** - 7 beats (3+2+2)
- **Keherwa** - 8 beats (4+4)
- **Dadra** - 6 beats (3+3)

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Inspired by [iShala](https://ishala.in/) - the gold standard in Indian music accompaniment
- SoLoud audio engine by Jari Komppa
- Indian classical music theory resources from NCERT and Sangeet Natak Akademi

---

Made with ❤️ for the Indian Classical Music community

