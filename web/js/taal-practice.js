export function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
}

export function ratio(p, q) {
    if (!Number.isInteger(p) || !Number.isInteger(q) || p < 1 || q < 1 ||
        p > 16 || q > 16 || p / q < 0.25 || p / q > 8) {
        throw new RangeError('Enter a ratio from 1/4 to 8, using integers 1–16.');
    }
    const divisor = gcd(p, q);
    return { p: p / divisor, q: q / divisor };
}

export function fraction(n, d) {
    const divisor = gcd(n, d);
    return n === 0 ? '0' : d === divisor ? String(n / divisor) : `${n / divisor}/${d / divisor}`;
}

export function handPattern(taal) {
    let clap = 0;
    return taal.vibhag.flatMap((size, i) => Array.from({ length: size }, (_, j) => {
        const gesture = j ? 'finger' : taal.gestures[i];
        return { gesture, marker: j ? '' : gesture === 'wave' ? '0' : (++clap, i === 0 ? 'X' : String(clap)),
            division: i, count: j + 1, sam: i === 0 && j === 0 };
    }));
}

export function validateCatalog(data) {
    const ratioIds = new Set();
    for (const entry of data.ratios) {
        ratio(entry.p, entry.q);
        if (ratioIds.has(entry.id)) throw new Error('Duplicate layakari ratio');
        ratioIds.add(entry.id);
    }
    if (!data.challenge.length || data.challenge.some(id => !ratioIds.has(id))) throw new Error('Unknown challenge ratio');
    const ids = new Set();
    for (const taal of data.taals) {
        if (ids.has(taal.id) || taal.vibhag.length !== taal.gestures.length ||
            taal.vibhag.some(n => !Number.isInteger(n) || n < 1) ||
            taal.vibhag.reduce((a, b) => a + b, 0) !== taal.bols.length ||
            taal.gestures.some(g => !['clap', 'wave'].includes(g))) {
            throw new Error('Invalid taal: ' + taal.id);
        }
        ids.add(taal.id);
        for (const bol of taal.bols) {
            if (bol !== '-' && !data.strokes[bol] && !data.compounds[bol]) throw new Error('Unknown bol: ' + bol);
        }
    }
    for (const compound of Object.values(data.compounds)) {
        if (!compound.atoms.length || compound.atoms.some(a => !data.strokes[a])) throw new Error('Invalid compound bol');
    }
    return data;
}

// Every event is represented in integer ticks. No rounding at beat or vibhag boundaries.
export function makePlan(catalog, taal, requestedRatio, alignment = 'continuous') {
    const { p, q } = ratio(requestedRatio.p, requestedRatio.q);
    const hands = handPattern(taal);
    const beats = hands.length;
    const resolution = taal.bols.reduce((lcm, bol) => {
        const n = catalog.compounds[bol]?.atoms.length || 1;
        return lcm * n / gcd(lcm, n);
    }, 1);
    const ticksPerMatra = p * resolution;
    const groupTicks = q * resolution;
    const cycleTicks = beats * ticksPerMatra;
    const phraseTicks = beats * groupTicks;
    if (alignment === 'pickup' && p < q) throw new RangeError('A slower phrase cannot fit within one avartan.');
    const cycles = alignment === 'pickup' ? 1 : q;
    const duration = cycles * cycleTicks;
    const offset = alignment === 'pickup' ? cycleTicks - phraseTicks : 0;
    const events = [];
    const groups = [];
    for (let tick = 0; tick < duration; tick += ticksPerMatra) {
        const beat = (tick / ticksPerMatra) % beats;
        events.push({ tick, type: 'hand', beat, cycle: Math.floor(tick / cycleTicks), ...hands[beat] });
    }
    const groupCount = alignment === 'pickup' ? beats : p * beats;
    for (let i = 0; i < groupCount; i++) {
        const tick = offset + i * groupTicks;
        const bol = taal.bols[i % beats];
        const group = { tick, end: tick + groupTicks, type: 'group', bol, index: i % beats };
        groups.push(group);
        events.push(group);
        const atoms = bol === '-' ? [] : catalog.compounds[bol]?.atoms || [bol];
        atoms.forEach((atom, j) => events.push({ type: 'stroke', tick: tick + j * groupTicks / atoms.length,
            duration: groupTicks / atoms.length, atom, ...catalog.strokes[atom] }));
    }
    events.sort((a, b) => a.tick - b.tick);
    return { p, q, beats, hands, cycles, ticksPerMatra, cycleTicks, duration, offset, events, groups };
}

export function notation(plan, cycle) {
    return plan.hands.map((hand, beat) => {
        const start = cycle * plan.cycleTicks + beat * plan.ticksPerMatra;
        const end = start + plan.ticksPerMatra;
        const entries = plan.groups.filter(g => g.tick < end && g.end > start).map(g => ({
            bol: g.bol, continued: g.tick < start, offset: fraction(Math.max(0, g.tick - start), plan.ticksPerMatra),
            index: g.index, tick: g.tick
        }));
        return { ...hand, beat, entries };
    });
}
