import { describe, expect, it } from 'vitest';
import '../../js/music-constants.js';
import '../../js/taal-definitions.js';
import '../../js/yin-pitch.js';
import '../../js/song-decomposer.js';

const { trackRecordingPitch, suggestRecordingSa, markRecordingMatra,
    annotateRecording, recordingNotation } = globalThis.SongDecomposer;

describe('browser song decomposition', () => {
    it('reuses YIN to find a sung pitch and rejects silence', () => {
        const rate = 12000;
        const samples = Float32Array.from({ length: rate * 2 }, (_, i) =>
            i < rate * .25 ? 0 : .2 * Math.sin(2 * Math.PI * 220 * i / rate));
        const track = trackRecordingPitch(samples, rate);
        expect(track.hz[3]).toBe(0);
        expect(track.hz[30]).toBeCloseTo(220, 0);
        expect(suggestRecordingSa(track)[0].hz).toBeCloseTo(220, 0);
        expect(annotateRecording(track, 220)[0].swar).toBe('Sa');
        expect(annotateRecording(track, 220)[0].startSeconds).toBeCloseTo(.25, 1);
        expect(suggestRecordingSa({ hz: new Float32Array(60) })).toEqual([]);
    });

    it('relabels notes and corrects octaves without changing their time', () => {
        const track = { hz: [110, 110, 110, 220, 220, 220, 440, 440, 440],
            step: .02, duration: .18 };
        const draft = annotateRecording(track, 220);
        const revised = annotateRecording(track, 220 * 2 ** (2 / 12));
        expect(draft.map(n => n.swar)).toEqual(['Sa.', 'Sa', '.Sa']);
        expect(revised.map(n => n.swar)).toEqual(['ni..', 'ni.', 'ni']);
        expect(revised.map(n => n.startSeconds)).toEqual(draft.map(n => n.startSeconds));
    });

    it('keeps Teentaal pickups in the preceding cycle and preserves khali', () => {
        const taal = window.TAAL_DEFINITIONS.teentaal;
        expect(markRecordingMatra(1, taal, 120, 5)).toEqual({
            matra: 9, cycle: -1, marks: ['0'],
        });
        expect(markRecordingMatra(5, taal, 120, 5)).toEqual({
            matra: 1, cycle: 0, marks: ['X'],
        });
        expect(markRecordingMatra(1, taal, NaN, 5)).toBeNull();
        expect(markRecordingMatra(0, window.TAAL_DEFINITIONS.rupak, 90, 0).marks).toEqual(['X', '0']);
    });

    it('exports notation using original times even before Sam', () => {
        const settings = { saHz: 220, taal: window.TAAL_DEFINITIONS.teentaal, bpm: 120, samSeconds: 4 };
        const track = { hz: Float32Array.of(220, 220, 220, 220), step: .02, duration: .08 };
        const result = recordingNotation(annotateRecording(track, 220, settings), settings);
        expect(result).toContain('Sam at 4 s');
        expect(result).toContain('| 0.00 | 0.08 | Sa | -1 | 9 | 0 |');
    });
});
