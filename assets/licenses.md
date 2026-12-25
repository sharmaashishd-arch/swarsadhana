# Audio Asset Licenses

## Tanpura Drones

**Source:** [Raga Junglism - Tanpura Samples](https://ragajunglism.org/ragas/tanpuras/)
**Author:** George Howlett (Raga Junglism)
**License:** Open-access ("Like everything on my site, these tanpuras will always remain 100% open-access and ad-free.")
**Note:** No formal SPDX/CC license specified. Contact the author via [ragajunglism.org](https://ragajunglism.org/ragas/feedback/) for explicit redistribution terms before commercial distribution.

### Sa-Pa (Perfect 5th) Drones — Pa-Sa-Sa-Sa tuning

| File | Key | Source URL |
|------|-----|-----------|
| `pa_sa_c.mp3` | C (~130.8 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/c-tanpura-thick.mp3 |
| `pa_sa_db.mp3` | C# (~138.6 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/db-tanpura-thick.mp3 |
| `pa_sa_d.mp3` | D (~146.8 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/d-tanpura-thick.mp3 |
| `pa_sa_eb.mp3` | D# (~155.6 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/eb-tanpura-thick.mp3 |
| `pa_sa_e.mp3` | E (~164.8 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/e-tanpura-thick.mp3 |
| `pa_sa_f.mp3` | F (~174.6 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/f-tanpura-thick.mp3 |
| `pa_sa_gb.mp3` | F# (~92.5 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/gb-tanpura-thick.mp3 |
| `pa_sa_g.mp3` | G (~98 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/g-tanpura-thick.mp3 |
| `pa_sa_ab.mp3` | G# (~103.8 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/ab-tanpura-thick.mp3 |
| `pa_sa_a.mp3` | A (=110 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/a-tanpura-thick.mp3 |
| `pa_sa_bb.mp3` | A# (~116.5 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/bb-tanpura-thick.mp3 |
| `pa_sa_b.mp3` | B (~123.5 Hz) | https://ragajunglism.org/wp-content/uploads/2020/03/b-tanpura-thick.mp3 |

### Sa-Ma (Perfect 4th) Drones — Ma-Sa-Sa-Sa tuning

| File | Key | Source URL |
|------|-----|-----------|
| `ma_sa_c.mp3` | C (~130.8 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/C-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_db.mp3` | C# (~138.6 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/Db-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_d.mp3` | D (~146.8 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/D-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_eb.mp3` | D# (~155.6 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/Eb-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_e.mp3` | E (~164.8 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/E-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_f.mp3` | F (~87.3 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/F-Tanpuras-B5-SaMa-2021.mp3 |
| `ma_sa_gb.mp3` | F# (~92.5 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/Gb-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_g.mp3` | G (~98 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/G-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_ab.mp3` | G# (~103.8 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/Ab-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_a.mp3` | A (=110 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/A-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_bb.mp3` | A# (~116.5 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/Bb-Tanpura-B5-SaMa-2021.mp3 |
| `ma_sa_b.mp3` | B (~123.5 Hz) | https://ragajunglism.org/wp-content/uploads/2021/02/B-Tanpura-B5-SaMa-2021.mp3 |

**Processing applied:** Each 25+ minute source trimmed to 30s loop (extracted from 90s offset), mono 44100Hz, 192kbps MP3, with 2s fade-in and 3s fade-out.

---

## Practice Instruments

- Flutter uses single-program SF2 banks from Frank Wen's [FluidR3 GM](https://packages.debian.org/stable/fluid-soundfont-gm). See the [bundled notices](soundfonts/Licenses.txt).
- Web uses the corresponding sample presets from [WebAudioFont instrument data](https://github.com/surikov/webaudiofontdata) by Srgy Surkv. The data repository uses the MIT license.
- The Harmonium option uses GM accordion, a reed-instrument approximation. The Flute option uses GM concert flute.

To add a voice, add it to `assets/soundfonts/instruments.json`, include its matching WebAudioFont file and mirror the catalog into `web/assets/soundfonts/`. To extract a Flutter SF2 from the full GM bank, run `python3 scripts/extract_swar_soundfonts.py /path/to/FluidR3_GM.sf2 assets/soundfonts <instrument-id>`. Add the web preset to the service worker precache for offline access.

---

## TablaKit One-Shot Samples

**Files:** `assets/audio/tabla/oneshots/<bol>/v1.wav`, `v2.wav` (7 bols × 2 variants = 14 files)
**Source:** [Sonic Pi's CC0 sample collection](https://github.com/sonic-pi-net/sonic-pi/blob/68a38d07b8bd7e261e05649228f365635641b55c/etc/samples/README.md), originally recorded by [mmiron (formerly dio_333) on Freesound](https://freesound.org/people/mmiron/packs/8162/).
**License:** [CC0](https://creativecommons.org/publicdomain/zero/1.0/), no attribution required
**Manifest:** `assets/audio/tabla/manifest.json` (validated by `scripts/validate_tabla_manifest.py`)

| Bol | Type | Description |
|-----|------|-------------|
| dha | Dayan + Bayan | Both drums, deep bass + pitched ring |
| dhin | Dayan + Bayan | Brighter dayan + bayan bass |
| tin | Dayan only | Open Tun recordings approximate the ringing Tin stroke |
| na | Dayan only | Clear pitched stroke |
| ta | Dayan only | Dry Te recordings approximate the shorter treble stroke |
| ge | Bayan only | Deep bass with pitch glide |
| ke | Bayan only | Dry rim hit, short decay |

**Processing:** Two independently recorded strikes per basic bol, with DC removal,
onset trimming, a short tail fade, and peak balancing. Dha and Dhin combine their
respective treble strike with Ge. No synthetic pitch jitter or added noise.
The same WAVs are used by Flutter and the web app.

**Rebuild:** Install `numpy` and `soundfile` in a Python virtual environment, then
run `python scripts/prepare_recorded_tabla.py`. Source recipes are stored separately
in `assets/audio/tabla/recorded_sources.json` and pin the exact upstream revision.
The older synthetic generator remains available for experiments with a separate output directory.

### Legacy Tabla Loops (deprecated)

**Files:** `assets/audio/tabla/teentaal_60bpm.wav`, `keherwa_60bpm.wav`, `dadra_60bpm.wav`
**Source:** [oormicreations/naad](https://github.com/oormicreations/naad) on GitHub
**Author:** Oormi Creations
**License:** [MIT License](https://github.com/oormicreations/naad/blob/master/LICENSE)
**Status:** Replaced by TablaKit one-shots. Kept for reference only.

### Taal & Laya Spoken Guide

The web app bundles isolated Hindi syllables synthesized locally using
[eSpeak NG](https://github.com/espeak-ng/espeak-ng), not sampled from a teacher or
commercial recording. Rebuild with `python3 scripts/prepare_taal_voice.py` with
eSpeak NG installed. The speech engine is a build-time tool only; the deployed
app plays the resulting WAVs with the same Web Audio clock as the tabla.

---

## Excluded Sources

- **Yamaha PSR keyboard sounds:** NOT used. Yamaha sample packs are intended for use on Yamaha instruments only; redistribution rights for third-party apps are unclear.
