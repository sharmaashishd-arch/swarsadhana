import { makePlan } from './taal-practice.js';

export class TaalPracticePlayer {
    constructor(host, catalog, onEvent, onError) {
        this.host = host;
        this.catalog = catalog;
        this.onEvent = onEvent;
        this.onError = onError;
        this.voiceBuffers = new Map();
        this.levels = { tabla: .45, voice: .8, pulse: .35 };
    }

    async prepare() {
        await this.host.audioEngine.init();
        this.ctx = this.host.audioEngine.ctx;
        await this.ctx.resume();
        if (!this.loading) {
            this.loading = Promise.all([
                this.host.tabla._loadSamples(),
                ...Object.keys(this.catalog.strokes).map(async atom => {
                    const response = await fetch(`assets/audio/taal-voice/${atom}.wav`);
                    if (!response.ok) throw new Error('Spoken guide unavailable: ' + atom);
                    this.voiceBuffers.set(atom, await this.ctx.decodeAudioData(await response.arrayBuffer()));
                })
            ]).catch(error => { this.loading = null; throw error; });
        }
        await this.loading;
        if (!Object.keys(this.host.tabla.sampleBuffers).length) throw new Error('Tabla samples unavailable.');
    }

    async start(config) {
        this.stop();
        const token = this.token = {};
        await this.prepare();
        if (this.token !== token) return false;
        this.buses = {};
        for (const [key, level] of Object.entries(this.levels)) {
            const gain = this.ctx.createGain();
            gain.gain.value = level;
            gain.connect(this.host.audioEngine.dryGain);
            this.buses[key] = gain;
        }
        this.config = config;
        this.visual = [];
        this.blockNumber = 0;
        this.challengeIndex = 0;
        this.newBlock(this.ctx.currentTime + .12);
        this.timer = setInterval(() => {
            try { this.pump(); }
            catch (error) { this.stop(); this.onError(error); }
        }, 25);
        this.pump();
        const frame = () => {
            if (this.token !== token) return;
            while (this.visual.length && this.visual[0].time <= this.ctx.currentTime) {
                this.onEvent(this.visual.shift().event);
            }
            this.frame = requestAnimationFrame(frame);
        };
        this.frame = requestAnimationFrame(frame);
        return true;
    }

    setLevel(key, value) {
        this.levels[key] = value;
        this.buses?.[key]?.gain.setTargetAtTime(value, this.ctx.currentTime, .02);
    }

    queue(config) { this.pending = config; }

    newBlock(origin) {
        if (this.pending && !(this.config.mode === 'repeat' && this.blockNumber % 2 === 1)) {
            this.config = this.pending;
            this.pending = null;
        }
        const { taal, bpm, mode, alignment } = this.config;
        let challengeRatio = this.config.ratio;
        if (mode === 'challenge') {
            const id = this.catalog.challenge[this.challengeIndex++ % this.catalog.challenge.length];
            challengeRatio = this.catalog.ratios.find(r => r.id === id);
        }
        const plan = makePlan(this.catalog, taal, challengeRatio, alignment);
        const response = mode === 'repeat' && this.blockNumber % 2 === 1;
        const guided = mode !== 'independent' && !response;
        this.block = { origin, plan, index: 0, secondsPerTick: 60 / bpm / plan.ticksPerMatra, guided };
        this.block.end = origin + plan.duration * this.block.secondsPerTick;
        this.blockNumber++;
        this.visual.push({ time: origin, event: { type: 'block', plan, bpm, response, mode, guided, pending: Boolean(this.pending) } });
    }

    pump() {
        const now = this.ctx.currentTime;
        const horizon = now + .1;
        // Do not race through missed cycles after the browser suspends audio.
        if (now > this.block.end + 1) {
            this.stop();
            this.onError(new Error('Playback paused while the browser was inactive.'));
            return;
        }
        while (this.block) {
            const block = this.block;
            const { plan, origin, secondsPerTick } = block;
            while (block.index < plan.events.length) {
                const event = plan.events[block.index];
                const time = origin + event.tick * secondsPerTick;
                if (time > horizon) return;
                block.index++;
                if (time < now - .05) continue;
                if (event.type !== 'stroke') this.visual.push({ time, event });
                if (event.type === 'hand') this.click(event, Math.max(time, now));
                if (event.type === 'stroke' && block.guided) {
                    this.host.tabla.scheduleSample(event.sample, Math.max(time, now), this.buses.tabla);
                    this.speak(event, Math.max(time, now), event.duration * secondsPerTick);
                }
            }
            if (block.end > horizon) return;
            this.newBlock(block.end);
        }
    }

    click(event, time) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.frequency.value = event.sam ? 1050 : event.gesture === 'clap' ? 830 : event.gesture === 'wave' ? 440 : 610;
        gain.gain.setValueAtTime(.22, time);
        gain.gain.exponentialRampToValueAtTime(.001, time + .035);
        osc.connect(gain);
        gain.connect(this.buses.pulse);
        osc.start(time);
        osc.stop(time + .04);
    }

    speak(event, time, duration) {
        const buffer = this.voiceBuffers.get(event.atom);
        if (!buffer) return;
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        // Compress short syllables only when necessary, never queue them late.
        source.playbackRate.value = Math.max(1, buffer.duration / (duration * .92));
        source.connect(this.buses.voice);
        source.start(time);
    }

    stop() {
        this.token = null;
        clearInterval(this.timer);
        cancelAnimationFrame(this.frame);
        this.block = null;
        this.pending = null;
        this.visual = [];
        for (const bus of Object.values(this.buses || {})) bus.disconnect();
        this.buses = null;
    }
}
