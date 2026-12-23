/** Compile a monophonic score in integer ticks. Null swars are rests. */
class RagaScore {
    constructor(score, taal, countIn = 4) {
        const { ticks_per_matra: unit, parts } = score;
        if (!Number.isSafeInteger(unit) || unit < 1 || !parts?.length ||
            !Number.isSafeInteger(countIn) || countIn < 0) {
            throw new Error('Invalid score resolution or parts');
        }
        this.unit = unit;
        this.cycle = (taal?.beats || 0) * unit;
        this.countIn = this.cycle ? countIn * unit : 0;
        this.events = [];
        this.scopes = new Map();
        this.scopes.set('full', { id: 'full', label: 'Full composition', start: 0, end: 0 });
        let cursor = 0;
        const align = entry => {
            if (entry == null) return;
            if (!Number.isInteger(entry) || entry < 1 || entry > (taal?.beats || 0)) {
                throw new Error('Invalid entry matra');
            }
            cursor += ((entry - 1) * unit - cursor % this.cycle + this.cycle) % this.cycle;
        };
        const addScope = (id, label) => {
            if (this.scopes.has(id)) throw new Error('Duplicate score scope: ' + id);
            const scope = { id, label, start: cursor };
            if (this.cycle) scope.start_beat = Math.floor(cursor % this.cycle / unit) + 1;
            this.scopes.set(id, scope);
            return scope;
        };
        const validId = id => typeof id === 'string' && /^[a-z0-9_-]+$/i.test(id);
        for (const [index, part] of parts.entries()) {
            if (!validId(part.id) || !part.label || !part.phrases?.length) throw new Error('Invalid score part');
            align(part.entry_matra ?? (index === 0 ? score.entry_matra : null));
            align(part.phrases[0].entry_matra);
            const section = addScope(part.id, part.label);
            for (const phrase of part.phrases) {
                if (!validId(phrase.id) || !phrase.label) throw new Error('Invalid score phrase');
                align(phrase.entry_matra);
                const scope = addScope(part.id + ':' + phrase.id, part.label + ' / ' + phrase.label);
                if (!phrase.events?.length) throw new Error('Empty score phrase');
                for (const [swar, duration, lyric] of phrase.events) {
                    if (!Number.isSafeInteger(duration) || duration < 1 ||
                        (swar !== null && !Object.hasOwn(SWAR_SEMITONES, swar))) {
                        throw new Error('Invalid score event');
                    }
                    this.events.push({ swar, start: cursor, duration, lyric, direction: scope.id });
                    cursor += duration;
                }
                scope.end = cursor;
            }
            section.end = cursor;
        }
        const full = this.scopes.get('full');
        full.start = this.events[0].start;
        full.end = cursor;
    }

    timeline(id = 'full') {
        const scope = this.scopes.get(id);
        if (!scope) throw new Error('Unknown score scope: ' + id);
        const phase = this.cycle ? scope.start % this.cycle : 0;
        const entry = this.cycle
            ? this.countIn + (phase - this.countIn % this.cycle + this.cycle) % this.cycle
            : 0;
        const duration = scope.end - scope.start;
        const events = this.events.filter(event => event.start >= scope.start && event.start < scope.end)
            .map(event => ({
                ...event,
                tick: entry + event.start - scope.start,
                beatIndex: (entry + event.start - scope.start) / this.unit,
                durationMatras: event.duration / this.unit
            }));
        const period = this.cycle ? Math.ceil(duration / this.cycle) * this.cycle : duration;
        return {
            events,
            unit: this.unit,
            entryTick: entry,
            periodTicks: period,
            entry: entry / this.unit,
            duration: duration / this.unit,
            period: period / this.unit
        };
    }
}

globalThis.RagaScore = RagaScore;
