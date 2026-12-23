import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import data from '../../assets/exercises/ear_practice.json';
import '../../js/ear-practice.js';

const catalog = new EarPracticeCatalog(data);

test('both builds use the same ear practice data', () => {
    const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(read('../../assets/exercises/ear_practice.json'))
        .toBe(read('../../../assets/exercises/ear_practice.json'));
});

test('Bilawal is the default and every supplied note set can generate 1–8 swars', () => {
    expect(catalog.defaultId).toBe('bilawal');
    expect(catalog.sets[0].keys).toEqual(['Sa', 'Re', 'Ga', 'Ma', 'Pa', 'Dha', 'Ni']);
    for (const set of catalog.sets) {
        expect(catalog.maxLength(set)).toBe(8);
        for (let length = 1; length <= 8; length++) {
            const first = catalog.generate(set, length, [], () => 0);
            const next = catalog.generate(set, length, first, () => 0);
            expect(first).toHaveLength(length);
            expect(next).not.toEqual(first);
            expect(next.every(swar => set.keys.includes(swar) && data.shuddha_swars.includes(swar))).toBe(true);
        }
    }
});

test('raga generation stays in the supplied phrases and never bridges altered swars', () => {
    const custom = new EarPracticeCatalog({
        ...data, ragas: [{ id: 'custom', label: 'Custom', phrases: [['Sa', 'Re', 'ga', 'Ma', 'Dha']] }]
    });
    const set = custom.sets.at(-1);
    expect(custom.maxLength(set)).toBe(2);
    expect(custom.generate(set, 2, [], () => 0)).toEqual(['Sa', 'Re']);
    expect(custom.generate(set, 2, ['Sa', 'Re'], () => 0)).toEqual(['Ma', 'Dha']);
    expect(() => custom.generate(set, 3)).toThrow(RangeError);
});
