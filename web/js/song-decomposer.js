const mod = (value, modulus) => ((value % modulus) + modulus) % modulus;
const midi = hz => 69 + 12 * Math.log2(hz / 440);
const frequency = note => 440 * 2 ** ((note - 69) / 12);

function trackRecordingPitch(samples, sampleRate, progress = () => {}) {
    const hop = Math.round(sampleRate * 0.02);
    const width = 2 * Math.round(sampleRate * 0.032);
    const duration = samples.length / sampleRate;
    const hz = new Float32Array(Math.ceil(samples.length / hop));
    const padded = new Float32Array(samples.length + width);
    padded.set(samples, width / 2);
    for (let index = 0; index < hz.length; index++) {
        const start = index * hop;
        const pitch = yinPitch(padded.subarray(start, start + width), sampleRate,
            { minHz: 65, maxHz: 1100, minRms: 0.005 });
        hz[index] = pitch >= 65 && pitch <= 1100 ? pitch : 0;
        if (index % 100 === 0) progress(index / hz.length);
    }
    return { hz, duration, step: hop / sampleRate };
}

function suggestRecordingSa(track) {
    const bins = Array.from({ length: 12 }, () => []);
    const notes = [];
    for (const hz of track.hz) {
        if (hz <= 0) continue;
        const note = midi(hz);
        notes.push(note);
        bins[mod(Math.round(note), 12)].push(note - Math.round(note));
    }
    if (notes.length < 4) return [];
    notes.sort((a, b) => a - b);
    const middle = notes[Math.floor(notes.length / 2)];
    return bins.map((bin, semitone) => {
        bin.sort((a, b) => a - b);
        const octave = Math.round((middle - semitone) / 12);
        return { count: bin.length, hz: frequency(12 * octave + semitone + (bin[Math.floor(bin.length / 2)] || 0)) };
    }).sort((a, b) => b.count - a.count).filter(bin => bin.count >= 4).slice(0, 3);
}

function markRecordingMatra(seconds, taal, bpm, samSeconds) {
    if (!taal || !Number.isFinite(bpm) || bpm <= 0 || !Number.isFinite(samSeconds)) return null;
    const beat = (seconds - samSeconds) * bpm / 60;
    const index = Math.floor(beat + 1e-8) + (taal.sam - 1);
    const matra = mod(index, taal.beats) + 1;
    const marks = [];
    if (matra === taal.sam) marks.push('X');
    else if (taal.talis.includes(matra)) marks.push(String(taal.talis.indexOf(matra) + 1));
    if (taal.khalis.includes(matra)) marks.push('0');
    return { cycle: Math.floor(index / taal.beats), matra, marks };
}

function annotateRecording(track, saHz, { taal = null, bpm = null, samSeconds = null } = {}) {
    if (!Number.isFinite(saHz) || saHz <= 0) return [];
    const offsets = Array.from(track.hz, hz => hz > 0 ? Math.round(12 * Math.log2(hz / saHz)) : null);
    const notes = [];
    let start = 0;
    for (let end = 1; end <= offsets.length; end++) {
        const offset = offsets[start];
        if (offsets[end] === offset) continue;
        const startSeconds = start * track.step;
        const endSeconds = Math.min(end * track.step, track.duration);
        if (offset !== null && endSeconds - startSeconds >= 0.059) {
            const octave = Math.floor(offset / 12);
            const swar = '.'.repeat(Math.max(0, octave)) + SWAR_LIST[mod(offset, 12)]
                + '.'.repeat(Math.max(0, -octave));
            notes.push({ swar, startSeconds, endSeconds,
                beat: markRecordingMatra(startSeconds, taal, bpm, samSeconds) });
        }
        start = end;
    }
    return notes;
}

function recordingNotation(notes, settings) {
    const rows = notes.map(note => {
        const beat = note.beat;
        return `| ${note.startSeconds.toFixed(2)} | ${note.endSeconds.toFixed(2)} | ${note.swar} | ${beat?.cycle ?? ''} | ${beat?.matra ?? ''} | ${beat?.marks.join('/') ?? ''} |`;
    });
    const lines = ['# Draft swara notation', '', `Sa: ${settings.saHz} Hz`];
    if (settings.taal && Number.isFinite(settings.bpm) && Number.isFinite(settings.samSeconds)) {
        lines.push(`Taal: ${settings.taal.name}; ${settings.bpm} BPM; Sam at ${settings.samSeconds} s`);
    }
    lines.push('', '| Start (s) | End (s) | Swara | Cycle | Matra | Marker |',
        '| ---: | ---: | --- | ---: | ---: | --- |', ...rows);
    return lines.join('\n') + '\n';
}

globalThis.SongDecomposer = Object.freeze({
    trackRecordingPitch, suggestRecordingSa, markRecordingMatra, annotateRecording, recordingNotation,
});
