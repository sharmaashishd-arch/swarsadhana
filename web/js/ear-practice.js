/** Data-driven shuddha swar drills. Raga drills draw contiguous phrases. */
class EarPracticeCatalog {
    constructor(data) {
        const shuddha = data.shuddha_swars;
        this.sets = [
            ...data.thaats.map(set => ({
                ...set, kind: 'Thaats',
                keys: shuddha.filter(swar => set.swars.includes(swar)),
                subset: set.swars.some(swar => !shuddha.includes(swar))
            })),
            ...data.ragas.map(set => ({
                ...set, kind: 'Ragas',
                keys: shuddha.filter(swar => set.phrases.some(phrase => phrase.includes(swar)))
            }))
        ];
        this.defaultId = data.default_set;
    }

    generate(set, length, previous = [], random = Math.random) {
        if (!Number.isInteger(length) || length < 1 || length > this.maxLength(set)) {
            throw new RangeError('Unsupported phrase length');
        }
        const pick = items => items[Math.floor(random() * items.length)];
        const same = notes => notes.length === previous.length &&
            notes.every((swar, index) => swar === previous[index]);
        if (set.phrases) {
            const windows = new Map();
            for (const phrase of set.phrases) {
                for (let start = 0; start <= phrase.length - length; start++) {
                    const notes = phrase.slice(start, start + length);
                    if (notes.every(note => set.keys.includes(note))) windows.set(notes.join(' '), notes);
                }
            }
            const choices = [...windows.values()];
            const fresh = choices.filter(notes => !same(notes));
            return pick(fresh.length ? fresh : choices);
        }
        const notes = [pick(set.keys)];
        while (notes.length < length) {
            const last = set.keys.indexOf(notes.at(-1));
            const nearby = set.keys.filter((_, index) => Math.abs(index - last) <= 2);
            notes.push(pick(length <= 3 && random() < 0.75 ? nearby : set.keys));
        }
        if (same(notes) && set.keys.length > 1) {
            const last = notes.at(-1);
            notes[notes.length - 1] = set.keys[(set.keys.indexOf(last) + 1) % set.keys.length];
        }
        return notes;
    }

    maxLength(set) {
        if (!set.phrases) return set.keys.length ? 8 : 0;
        let longest = 0;
        for (const phrase of set.phrases) {
            let run = 0;
            for (const note of phrase) {
                run = set.keys.includes(note) ? run + 1 : 0;
                longest = Math.max(longest, run);
            }
        }
        return Math.min(8, longest);
    }
}

globalThis.EarPracticeCatalog = EarPracticeCatalog;
