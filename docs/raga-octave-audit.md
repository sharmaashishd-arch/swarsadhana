# Raga octave audit (2026-12-26)

Scope: ten Raga Scores and five Beginner Ragas, plus their native and web playback mappings. App notation uses a leading dot for taar saptak and a trailing dot for mandra saptak. The teacher's Word mockup uses the reverse convention. Both playback implementations agree on the app convention; events and their octave offsets reach the synthesizer unchanged.

## Corrections

Only octave markers were changed. Durations, underlying swara names, lyrics and entry matras are unchanged.

| Location | Correction and evidence |
|---|---|
| Tum Hum Sang Jeena, Sthayi / Na milawat | Sa on "ho" to upper Sa. The document lacks a dot; the local recording near 590.3–591.0 s shows a strong approximately 275–278 Hz component and its harmonics, consistent with upper Sa relative to the approximately 138 Hz middle tonic. |
| Tum Hum Sang Jeena, Antara / Kari karoo and repeated Aalap lead-in | Sa on the second "ka" to upper Sa. Around 594.5–594.8 s the local recording has similar upper-Sa evidence. Candidate alignment is approximate. |
| Tum Hum Sang Jeena, Aalap variations 1 and 2 and return to mukhda | Four undotted Dha entries to mandra Dha; surrounding mandra Pa, middle Sa and the parallel beginner Aalap establish the lower-register movement. The Word mockup omits the dots. |
| Devi Bhajo, Antara / Sharanagata; Aalap / Antara 2; Taans / Antara 3 and Sampoorna | Ma between upper Re notes to upper Ma. The handwritten pages 5–7 omit the dot; the parallel beginner Aalap already uses upper Ma. Local recording at about 937–937.5 s and 996.2 s has prominent 368–371 Hz and 730–740 Hz components in the upper-register passages, consistent with upper Ma. Taan changes are editorial consistency corrections, not independently audio-aligned. |
| Beginner Bhoop | Corrected missing upper Sa/Re/Ga and lower Dha markers in Swara Geet, Lakshana Geet, Chota Khayal and Taans. Compared handwritten Bhupali pages 2–4, Word mockup, and typed source pages 3–7. The typed source itself omits several expected upper dots. |
| Beginner Durga | Applied the upper-Ma correction to overlapping Swara Geet, Chota Khayal and Taan practice. |
| Beginner Yaman and Kafi | Lowered isolated Ni/komal ni in the low-register pakad and repeated practice phrases. These are register-continuity corrections to the existing instructional exercises, not recording transcriptions. |

The audio checks use the user's local recordings only. Pitch tracking in mixed voice, harmonium and tabla can pick up harmonics or accompaniment, so timing and register findings are corroborative, not a claim of a complete verified transcription.

## Remaining review points

Seven intra-phrase intervals of at least nine semitones remain. Their exact locations and reasons are in `test/fixtures/raga_octave_review.json`. Do not mechanically transpose them: several are explicitly written or return to a refrain. The Durga Madhyalaya simplified lesson drops an intervening stroke from the grouped notation; resolving that requires a separate rhythm/transcription review. The transition from Durga Antara Taan 3 to Sampoorna begins a distinct written exercise at middle Sa and is not a note error.

The audit test checks valid swaras, the raga's taught note set, mirrored asset parity and large intra-phrase interval review. A future large leap must be reviewed explicitly rather than silently folded into the closest octave. Inter-phrase transitions are not constrained by the test, since scopes may start in different registers.
