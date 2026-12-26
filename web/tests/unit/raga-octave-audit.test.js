import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import base from '../../assets/exercises/hindustani_class1.json';
import pack from '../../assets/exercises/raga_scores.json';
import review from '../../../test/fixtures/raga_octave_review.json';
import '../../js/music-constants.js';

function* phrases() {
    for (const exercise of pack.exercises) {
        for (const part of exercise.score.parts) for (const phrase of part.phrases) {
            yield { location: [exercise.id, part.id, phrase.id].join('/'),
                raga: exercise.raga_id, notes: phrase.events.map(event => event[0]) };
        }
    }
    for (const exercise of base.exercises.filter(e => e.category === 'Beginner Ragas')) {
        for (const section of exercise.lesson_sections) {
            for (const part of section.parts || [section]) {
                for (const [index, notes] of part.phrases.entries()) {
                    yield { location: [exercise.id, section.id, part.id, index + 1].join('/'),
                        raga: exercise.raga_mode, notes };
                }
            }
        }
    }
}

test('native and web raga data stay identical', () => {
    for (const file of ['raga_scores.json', 'hindustani_class1.json']) {
        expect(readFileSync(join(__dirname, '../../assets/exercises', file)))
            .toEqual(readFileSync(join(__dirname, '../../../assets/exercises', file)));
    }
});

test('every raga note is valid and belongs to its taught scale', () => {
    const scales = new Map(base.exercises.filter(e => e.category === 'Beginner Ragas').map(e => [
        e.raga_mode, new Set(e.lesson_sections.filter(s => s.id === 'aaroh' || s.id === 'avroh')
            .flatMap(s => s.phrases.flat()).map(s => s.replaceAll('.', '')))
    ]));
    for (const phrase of phrases()) {
        for (const note of phrase.notes.filter(n => n && n !== '-')) {
            expect(Object.hasOwn(window.SWAR_SEMITONES, note), phrase.location + ': ' + note).toBe(true);
            expect(scales.get(phrase.raga)?.has(note.replaceAll('.', '')), phrase.location + ': ' + note).toBe(true);
        }
    }
});

test('large intervals within phrases require explicit review, not automatic octave folding', () => {
    const actual = [];
    for (const phrase of phrases()) {
        const notes = phrase.notes.filter(n => n && n !== '-');
        for (let i = 1; i < notes.length; i++) {
            const from = notes[i - 1], to = notes[i];
            const distance = Math.abs(window.SWAR_SEMITONES[to] - window.SWAR_SEMITONES[from]);
            if (distance >= review.minimum_semitones) {
                actual.push({ location: phrase.location + '/' + (i + 1), from, to });
            }
        }
    }
    expect(actual).toEqual(review.reviewed.map(({ location, from, to }) => ({ location, from, to })));
});
