import { expect, test } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import data from '../../assets/exercises/taal_practice.json';
import { ratio, validateCatalog, makePlan, notation, handPattern } from '../../js/taal-practice.js';
import { TaalPracticePlayer } from '../../js/taal-practice-player.js';

const catalog = validateCatalog(data);
const taal = id => catalog.taals.find(t => t.id === id);
const plan = (id, p, q, alignment) => makePlan(catalog, taal(id), { p, q }, alignment);

test('every taal and preset has integer, bounded event times and complete cycles', () => {
    expect(catalog.taals).toHaveLength(11);
    for (const t of catalog.taals) for (const r of catalog.ratios) {
        const p = makePlan(catalog, t, r);
        expect(p.events.every(e => Number.isInteger(e.tick) && e.tick >= 0 && e.tick < p.duration)).toBe(true);
        expect(p.events.filter(e => e.type === 'hand')).toHaveLength(t.bols.length * p.q);
        expect(p.groups).toHaveLength(t.bols.length * p.p);
        expect(p.groups.at(-1).end).toBe(p.duration);
        expect(p.duration % p.cycleTicks).toBe(0);
    }
});

test('Jhaptaal dugun maintains asymmetrical hand groups and repeats the complete theka twice', () => {
    const p = plan('jhaptaal', 2, 1);
    const cells = notation(p, 0);
    expect(cells.map(c => c.marker)).toEqual(['X','','2','','','0','','3','','']);
    expect(cells.map(c => c.entries.map(e => e.bol))).toEqual([
        ['Dhi','Na'],['Dhi','Dhi'],['Na','Ti'],['Na','Dhi'],['Dhi','Na'],
        ['Dhi','Na'],['Dhi','Dhi'],['Na','Ti'],['Na','Dhi'],['Dhi','Na']
    ]);
    expect(cells[0].entries[1].offset).toBe('1/2');
});

test('half speed Rupak carries the bol across Sam without restarting or inventing a stroke', () => {
    const p = plan('rupak', 1, 2);
    expect(p.cycles).toBe(2);
    expect(notation(p, 0).filter(c => c.entries.some(e => !e.continued)).map(c => c.beat + 1)).toEqual([1,3,5,7]);
    expect(notation(p, 1).filter(c => c.entries.some(e => !e.continued)).map(c => c.beat + 1)).toEqual([2,4,6]);
    expect(notation(p, 1)[0].entries[0]).toMatchObject({ bol:'Dhi', continued:true });
    expect(p.hands[0]).toMatchObject({ sam:true, gesture:'wave', marker:'0' });
});

test('Aad splits the beat exactly and compound Tirakita fits inside its allotted unit', () => {
    const p = plan('ektaal', 3, 2);
    expect(p.groups.slice(0, 3).map(g => g.tick / p.ticksPerMatra)).toEqual([0, 2/3, 4/3]);
    const group = p.groups.find(g => g.bol === 'Tirakita');
    const strokes = p.events.filter(e => e.type === 'stroke' && e.tick >= group.tick && e.tick < group.end);
    expect(strokes.map(e => e.atom)).toEqual(['Ti','Ra','Ki','Ta']);
    expect(strokes.at(-1).tick + strokes.at(-1).duration).toBe(group.end);
    expect(handPattern(taal('ektaal')).filter(h => h.gesture === 'wave')).toHaveLength(2);
});

test('single-avartan pickup uses exact start and leaves the hand untouched', () => {
    const p = plan('jhaptaal', 3, 1, 'pickup');
    expect(p.offset / p.ticksPerMatra).toBe(20/3);
    expect(p.groups).toHaveLength(10);
    expect(p.groups.at(-1).end).toBe(p.cycleTicks);
    expect(notation(p, 0)[0].entries).toHaveLength(0);
    expect(() => plan('rupak', 1, 2, 'pickup')).toThrow(RangeError);
});

test('rests occupy time but do not trigger audio; valid custom ratios reduce', () => {
    const p = plan('dhamar', 6, 4);
    expect(ratio(6, 4)).toEqual({p:3,q:2});
    const rest = p.groups.find(g => g.bol === '-');
    expect(p.events.some(e => e.type === 'stroke' && e.tick >= rest.tick && e.tick < rest.end)).toBe(false);
    expect(() => ratio(1, 0)).toThrow(RangeError);
    expect(() => ratio(17, 1)).toThrow(RangeError);
});

test('all guide audio and referenced tabla variants are bundled', () => {
    for (const [atom, stroke] of Object.entries(catalog.strokes)) {
        const wav = readFileSync(join(__dirname, '../../assets/audio/taal-voice', atom + '.wav'));
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect(wav.length).toBeGreaterThan(1000);
        expect(existsSync(join(__dirname, '../../assets/audio/tabla/oneshots', stroke.sample, 'v1.wav'))).toBe(true);
    }
});

function simulatedPlayer(config) {
    const calls = [];
    const player = new TaalPracticePlayer({ tabla: { scheduleSample: (sample, time) => calls.push(['tabla', time]) } }, catalog, () => {}, () => {});
    player.ctx = { currentTime: 0 };
    player.buses = { tabla: {} };
    player.config = config;
    player.blockNumber = 0;
    player.challengeIndex = 0;
    player.visual = [];
    player.click = (event, time) => calls.push(['hand', time]);
    player.speak = (event, time) => calls.push(['voice', time]);
    player.newBlock(.12);
    function advance(to) {
        while (player.ctx.currentTime < to) {
            player.pump();
            player.ctx.currentTime += .025;
        }
        player.pump();
    }
    return { player, calls, advance };
}

test('queued ratio changes preserve the full odd cycle and start on shared Sam', () => {
    const config = { taal: taal('rupak'), ratio: {p:1,q:2}, bpm: 120, mode:'along', alignment:'continuous' };
    const { player, calls, advance } = simulatedPlayer(config);
    const boundary = player.block.end;
    expect(boundary).toBeCloseTo(7.12);
    advance(2);
    player.queue({ ...config, ratio: {p:3,q:2} });
    advance(boundary - .15);
    expect(player.block.plan.p).toBe(1);
    advance(boundary + .2);
    expect(player.block.plan.p).toBe(3);
    expect(player.block.origin).toBeCloseTo(boundary);
    expect(calls.filter(([type,time]) => type === 'voice' && time < boundary)).toHaveLength(7);
    expect(calls.filter(([type,time]) => type === 'hand' && Math.abs(time - boundary) < .0001)).toHaveLength(1);
});

test('repeat mode silences both guide tracks in response and applies changes after the pair', () => {
    const config = { taal: taal('dadra'), ratio: {p:2,q:1}, bpm: 120, mode:'repeat', alignment:'continuous' };
    const { player, calls, advance } = simulatedPlayer(config);
    const boundary = player.block.end;
    advance(1);
    player.queue({ ...config, ratio: {p:3,q:1} });
    advance(boundary + .2);
    expect(player.block.guided).toBe(false);
    expect(player.block.plan.p).toBe(2);
    const responseEnd = player.block.end;
    advance(responseEnd + .2);
    const duringResponse = calls.filter(([,time]) => time >= boundary && time < responseEnd);
    expect(duringResponse.every(([type]) => type === 'hand')).toBe(true);
    expect(duringResponse).toHaveLength(6);
    expect(player.block.guided).toBe(true);
    expect(player.block.plan.p).toBe(3);
});

test('challenge changes ratios at shared Sam without restarting the audio clock', () => {
    const config = { taal: taal('jhaptaal'), ratio: {p:1,q:1}, bpm: 120, mode:'challenge', alignment:'continuous' };
    const { player, advance } = simulatedPlayer(config);
    const boundary = player.block.end;
    expect(player.block.plan.p).toBe(1);
    advance(boundary + .2);
    expect(player.block.plan.p).toBe(2);
    expect(player.block.origin).toBeCloseTo(boundary);
});
