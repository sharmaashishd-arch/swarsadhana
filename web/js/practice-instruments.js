class PracticeInstruments extends EventTarget {
    constructor(ctx) {
        super();
        this.ctx = ctx;
        this.choices = [];
        this.cache = new Map();
        this.busy = false;
    }

    async init() {
        const response = await fetch('/assets/soundfonts/instruments.json');
        if (!response.ok) throw new Error('Instrument catalog unavailable');
        const catalog = await response.json();
        this.choices = catalog.instruments;
        let saved;
        try { saved = localStorage.getItem('ss_practice_instrument'); } catch (_) {}
        const preferred = this.choices.find(item => item.id === saved)?.id ?? catalog.default;
        try {
            await this.select(preferred);
        } catch (error) {
            if (preferred === catalog.default) throw error;
            await this.select(catalog.default);
        }
    }

    async select(id) {
        const voice = this.choices.find(item => item.id === id);
        if (!voice || this.busy || this.current?.id === id) return;
        this.busy = true;
        this.dispatchEvent(new Event('change'));
        try {
            this.preset = await this.load(voice.web_preset);
            this.current = voice;
            try { localStorage.setItem('ss_practice_instrument', id); } catch (_) {}
        } finally {
            this.busy = false;
            this.dispatchEvent(new Event('change'));
        }
    }

    async load(code) {
        if (!this.cache.has(code)) {
            const name = code + '_FluidR3_GM_sf2_file';
            const load = async () => {
                if (!window['_tone_' + name]) {
                    await new Promise((resolve, reject) => {
                        const script = document.createElement('script');
                        script.src = 'js/webaudiofont/' + name + '.js';
                        script.onload = resolve;
                        script.onerror = () => { script.remove(); reject(new Error('Instrument asset unavailable')); };
                        document.head.appendChild(script);
                    });
                }
                const preset = window['_tone_' + name];
                await Promise.all(preset.zones.map(async zone => {
                    zone.delay ??= 0;
                    if (zone.buffer) return;
                    if (zone.file) {
                        const bytes = Uint8Array.from(atob(zone.file), char => char.charCodeAt(0));
                        zone.buffer = await this.ctx.decodeAudioData(bytes.buffer);
                    } else if (zone.sample) {
                        const sample = atob(zone.sample);
                        zone.buffer = this.ctx.createBuffer(1, sample.length / 2, zone.sampleRate);
                        const data = zone.buffer.getChannelData(0);
                        for (let i = 0; i < data.length; i++) {
                            const pcm = sample.charCodeAt(i * 2) | (sample.charCodeAt(i * 2 + 1) << 8);
                            data[i] = (pcm > 32767 ? pcm - 65536 : pcm) / 32768;
                        }
                    } else {
                        throw new Error('Instrument zone has no samples');
                    }
                }));
                return preset;
            };
            this.cache.set(code, load().catch(error => {
                this.cache.delete(code);
                throw error;
            }));
        }
        return this.cache.get(code);
    }

    bind(select, { canChange = () => true, onChange = () => {}, onStatus = () => {} } = {}) {
        select.replaceChildren(...this.choices.map(voice => new Option(voice.label, voice.id)));
        let previous = this.current?.id;
        const sync = () => {
            select.value = this.current?.id ?? '';
            select.disabled = this.busy || !this.current;
            if (this.current?.id !== previous) {
                previous = this.current?.id;
                onChange();
            }
        };
        select.onchange = async () => {
            if (!canChange()) { sync(); onStatus('Finish playback before switching instruments.'); return; }
            onStatus('Loading instrument...');
            try {
                await this.select(select.value);
                onStatus('');
            } catch (_) {
                onStatus('Instrument could not load.');
            }
        };
        this.addEventListener('change', sync);
        sync();
    }
}
