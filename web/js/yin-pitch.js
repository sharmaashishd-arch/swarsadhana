// Shared YIN detector for the microphone and the offline transcription worker.
function yinPitch(buffer, sampleRate, {
    threshold = 0.1, minHz = 0, maxHz = Infinity, minRms = 0.01,
} = {}) {
    const half = buffer.length >> 1;
    const first = Math.max(2, Math.floor(sampleRate / maxHz));
    const last = Math.min(half - 1, Math.ceil(sampleRate / minHz));
    let power = 0;
    for (const sample of buffer) power += sample * sample;
    if (Math.sqrt(power / buffer.length) < minRms || first > last) return -1;

    // A first trough below the threshold is enough; later lags cannot improve it.
    let total = 0;
    let before = 1;
    let previous = 1;
    for (let lag = 1; lag <= last; lag++) {
        let sum = 0;
        for (let i = 0; i < half; i++) {
            const difference = buffer[i] - buffer[i + lag];
            sum += difference * difference;
        }
        total += sum;
        const current = total ? sum * lag / total : 1;
        if (lag > first && previous < threshold && current >= previous) {
            const curve = 2 * (2 * previous - current - before);
            return sampleRate / (lag - 1 + (curve ? (current - before) / curve : 0));
        }
        if (lag === last && current < threshold && current < previous) return sampleRate / lag;
        before = previous;
        previous = current;
    }
    return -1;
}

globalThis.yinPitch = yinPitch;
