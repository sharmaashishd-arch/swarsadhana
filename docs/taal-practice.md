# Taal & Laya Practice

The web/PWA tab reads `web/assets/exercises/taal_practice.json`. This is a
pedagogical theka catalog, separate from the older accompaniment registry:
it includes explicit rests and compound strokes, plus hand gestures at each
vibhag. A teacher may use a different prakar; change the catalog, not the
timing engine.

The timing engine uses reduced rational ratios p/q (bol units per hand matra).
For a taal of N matras, continuous practice has p complete recitations in q
hand avartans. Compound strokes divide their allotted unit by the number of
atoms. Integer ticks preserve offsets exactly; conversion to seconds happens
only when scheduling audio. Single-avartan pickup mode fits one complete
phrase before the next Sam, with preceding silence if necessary. A ratio
below one cannot fit in a single avartan.

In Repeat After Teacher, the response retains the hand pulse while both
recited guide and tabla are silent. Changes to tempo or ratio take effect at
the next shared Sam (after the response if repeating). Challenge mode moves
through the data-defined ratio list. The spoken guide is synthetic Hindi
speech; compressed syllables can become difficult to understand at very
high ratios. Pakhawaj bols are approximated using the existing tabla kit.

## Reference material

- [University of Delhi Hindustani vocal syllabus](https://www.dr.du.ac.in/sites/default/files/2025-07/BA%20HONS_Hindustani%20Music.pdf): padhant with tali and khali.
- [University of Delhi percussion syllabus](https://www.du.ac.in/uploads/new-web/31072025-ugcf-pgcf-Faculty%20of%20Music-%20Fine%20Arts%20BA-Sem-VII-%20VIII-MA%20%28Sem-I-%20II.pdf): thah, dugun, tigun, chaugun, aad, kuad and biad ratios.
- [Gandharva Mahavidyalaya Madhyama Poorna tabla assessment](https://abgmvm.org/wp-content/uploads/2005/05/Madhyama-Poorna-Tabla.pdf): single-avartan layakari notation.
- [David Courtney's tala index](https://chandrakantha.com/music-and-dance/i-class-music/index-of-tals/): taal structures and common variants.
- [Dhamar notation](https://www.swaranjalimusicschool.com/vishaarad1-Theory/Theory-VisharadPratham-Paper1-Chapter4-Taal.pdf), [Sooltaal notation](https://www.swaranjalimusicschool.com/vishaarad2-Theory/Theory-VisharadPoorna-Paper1-Chapter3-Taal.pdf).
