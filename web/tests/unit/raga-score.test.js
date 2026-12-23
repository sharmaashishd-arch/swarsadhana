import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import base from '../../assets/exercises/hindustani_class1.json';
import pack from '../../assets/exercises/raga_scores.json';
import fixture from '../../../test/fixtures/raga_timeline.json';
import '../../js/music-constants.js';
import '../../js/practice-defaults.js';
import '../../js/raga-score.js';
import '../../js/robot-riyaaz.js';

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

async function load(packData = pack) {
    vi.stubGlobal('fetch', async path => ({
        ok: true,
        json: async () => structuredClone(path.endsWith('raga_scores.json') ? packData : base)
    }));
    const manager = new window.ExerciseManager();
    await manager.loadExercises();
    return manager;
}

describe('raga score library and playback', () => {
    test('the web pack matches the canonical content', () => {
        const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
        expect(read('../../assets/exercises/raga_scores.json'))
            .toBe(read('../../../assets/exercises/raga_scores.json'));
    });

    test('runs the shared timeline vectors with a third raga added through JSON', async () => {
        const library = await load({ ...pack, exercises: [...pack.exercises, fixture.exercise] });
        const score = library.getExerciseById(fixture.exercise.id).compiledScore;
        expect(library.categories).toContain('Raga Scores');
        for (const vector of fixture.vectors) {
            const t = score.timeline(vector.scope);
            expect([t.entry, t.duration, t.period].map(value => value * score.unit))
                .toEqual([vector.entry, vector.duration, vector.period]);
            expect(t.events.map(event => event.beatIndex * score.unit)).toEqual(vector.ticks);
        }
    });

    test.each([
        ['bhupali_tum', 48, 4, 96, 1],
        ['durga_devi', 32, 2, 127, 8],
    ])('loads one complete bandish with Aalap and Taans in %s', async (id, partDuration, phraseCount, aalapDuration, taanCount) => {
        const library = await load();
        const score = library.getExerciseById(id).compiledScore;
        const full = score.timeline();
        expect(full.entry).toBe(8);
        for (const scope of ['sthayi', 'antara']) {
            const part = score.timeline(scope);
            expect(part.entry).toBe(8);
            expect(part.duration).toBe(partDuration);
            expect(part.events.some(event => event.durationMatras > 1)).toBe(true);
            expect([...score.scopes.keys()].filter(key => key.startsWith(scope + ':')))
                .toHaveLength(phraseCount);
        }
        expect(score.timeline('alaap').duration).toBe(aalapDuration);
        expect([...score.scopes.keys()].filter(key => key.startsWith('taans:'))).toHaveLength(taanCount);
        expect(score.timeline('taans').events.some(event => event.durationMatras === 0.5)).toBe(true);
        expect(full.events).toHaveLength(['sthayi', 'antara', 'alaap', 'taans']
            .reduce((total, scope) => total + score.timeline(scope).events.length, 0));
        expect(library.getExerciseById('durga_devi_taan')).toBeUndefined();
    });

    test.each([60, 120])('plays matra 9 from tabla sam at %i BPM and leaves the response silent', async bpm => {
        vi.useFakeTimers();
        vi.setSystemTime(0);
        const library = await load();
        window.exerciseManager = library;
        const exercise = library.getExerciseById('bhupali_geet_2');
        const timeline = exercise.compiledScore.timeline('sthayi:line_1');
        const ctx = { get currentTime() { return 100 + Date.now() / 1000; } };
        const tabla = { start: vi.fn(async () => ctx.currentTime), setVolume() {}, setTempo() {}, stop() {} };
        const synth = { playSwar: vi.fn(), stopNote: vi.fn() };
        const player = new window.RobotPlayer({ ctx, init: async () => {} }, null, tabla, synth);
        player._tanpuraEnabled = false;
        player.setExercise(exercise, timeline.events);
        player.setTempo(bpm);
        const phase = vi.fn();
        const cursor = vi.fn();
        player.onBeat(cursor);
        const run = player.playScore(timeline, true, phase);
        const ms = 60000 / bpm;
        await vi.advanceTimersByTimeAsync(8 * ms);
        expect(synth.playSwar.mock.calls[0]).toEqual(['.Sa', ms / 1000, 100 + 8 * ms / 1000]);
        expect(cursor).toHaveBeenCalledWith(8, null);
        await vi.advanceTimersByTimeAsync(16 * ms);
        expect(cursor).toHaveBeenCalledWith(16, null);
        expect(phase).toHaveBeenCalledWith('response');
        const count = synth.playSwar.mock.calls.length;
        await vi.advanceTimersByTimeAsync(4 * ms);
        expect(synth.playSwar).toHaveBeenCalledTimes(count);
        player.stop();
        await run;
        expect(synth.stopNote).toHaveBeenCalled();
    });
});
