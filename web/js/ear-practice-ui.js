class EarPracticeUI {
    constructor(host) {
        this.host = host;
        this.length = 1;
        this.pace = 1;
        this.target = [];
        this.answer = [];
        this.checked = false;
        this.run = null;
        this.droneRequested = false;
    }

    async open(container) {
        this.container = container;
        container.innerHTML = '<div class="ear-practice"><p role="status">Loading ear practice…</p></div>';
        try {
            const response = await fetch('/assets/exercises/ear_practice.json');
            if (!response.ok) throw new Error('Content unavailable');
            const catalog = new EarPracticeCatalog(await response.json());
            if (this.host.earPractice !== this) return;
            this.catalog = catalog;
            this.set = catalog.sets.find(set => set.id === catalog.defaultId);
            this.render();
            this.next();
        } catch (_) {
            if (this.host.earPractice === this) {
                container.querySelector('[role="status"]').textContent = 'Ear practice could not load.';
            }
        }
    }

    render() {
        this.container.innerHTML = `
            <section class="ear-practice" aria-labelledby="ear-heading">
                <h2 id="ear-heading">Ear Practice</h2>
                <div class="ear-workspace">
                    <details class="ear-settings" data-ear="settings">
                        <summary><span>Practice settings</span><small data-ear="configuration"></small></summary>
                        <div class="ear-settings-body">
                            <label>Note set <select data-ear="set"></select></label>
                            <label>Instrument <select data-ear="instrument" disabled><option>Harmonium</option></select></label>
                            <p role="status" data-ear="instrument-status" hidden></p>
                            <div class="ear-pool" data-ear="pool"></div>
                            <fieldset><legend>Swars per phrase</legend><div class="ear-lengths" data-ear="lengths"></div></fieldset>
                            <label>Speed <select data-ear="pace">
                                <option value="1.5">Slow</option><option value="1" selected>Normal</option>
                            </select></label>
                            <label class="ear-drone">Tanpura <input type="checkbox" data-ear="drone"></label>
                        </div>
                    </details>
                    <div class="ear-round">
                        <section class="ear-listen" aria-labelledby="ear-listen-title">
                            <div class="ear-row"><h3 id="ear-listen-title">Listen</h3><span data-ear="length-label"></span></div>
                            <div class="ear-pulse" data-ear="pulse" aria-hidden="true"></div>
                            <div class="ear-actions">
                                <button type="button" data-ear="play" class="ear-primary">▶ Play phrase</button>
                                <button type="button" data-ear="sa" title="Play reference Sa">♪ Play Sa</button>
                            </div>
                        </section>
                        <section class="ear-answer" aria-labelledby="ear-answer-title">
                            <div class="ear-row">
                                <h3 id="ear-answer-title">Your answer</h3>
                                <div class="ear-edits">
                                    <button type="button" data-ear="undo" aria-label="Undo last swar" title="Undo last swar">↶</button>
                                    <button type="button" data-ear="clear">Clear</button>
                                </div>
                            </div>
                            <div class="ear-slots" data-ear="slots" role="group" aria-label="Entered notes"></div>
                            <div class="ear-keypad" data-ear="keys"></div>
                            <p class="ear-feedback" role="status" data-ear="feedback"></p>
                            <div class="ear-actions ear-submit">
                                <button type="button" data-ear="check" class="ear-primary">Check answer</button>
                                <button type="button" data-ear="next">Next phrase →</button>
                            </div>
                        </section>
                    </div>
                </div>
            </section>`;
        this.el('settings').open = window.matchMedia('(min-width: 760px)').matches;
        const instrumentStatus = this.el('instrument-status');
        this.host.practiceVoices?.bind(this.el('instrument'), {
            canChange: () => this.host.canChangeInstrument(),
            onChange: () => { if (this.target.length) this.next(); },
            onStatus: message => {
                instrumentStatus.textContent = message;
                instrumentStatus.hidden = !message;
            },
        });
        const setSelect = this.el('set');
        for (const kind of ['Thaats', 'Ragas']) {
            const group = document.createElement('optgroup');
            group.label = kind;
            for (const set of this.catalog.sets.filter(item => item.kind === kind)) {
                group.append(new Option(set.label, set.id));
            }
            setSelect.append(group);
        }
        setSelect.value = this.set.id;
        setSelect.onchange = () => {
            this.set = this.catalog.sets.find(set => set.id === setSelect.value);
            this.length = Math.min(this.length, this.catalog.maxLength(this.set));
            this.next();
        };
        this.el('pace').onchange = event => { this.pace = Number(event.target.value); };
        this.el('drone').onchange = event => { this.setDrone(event.target.checked); };
        this.el('sa').onclick = () => this.play(['Sa']);
        this.el('play').onclick = () => this.play(this.target);
        this.el('undo').onclick = () => { this.answer.pop(); this.update(); };
        this.el('clear').onclick = () => { this.answer = []; this.update(); };
        this.el('check').onclick = () => {
            if (this.answer.length !== this.length || this.checked) return;
            this.checked = true;
            this.update();
        };
        this.el('next').onclick = () => this.next(true);
    }

    el(key) { return this.container.querySelector('[data-ear="' + key + '"]'); }

    next(play = false) {
        this.cancelPlayback();
        this.target = this.catalog.generate(this.set, this.length, this.target);
        this.answer = [];
        this.checked = false;
        this.played = false;
        const label = this.length + (this.length === 1 ? ' swar' : ' swars');
        this.el('length-label').textContent = label;
        this.el('configuration').textContent = this.set.label + ' · ' + label;
        this.el('pulse').replaceChildren(...this.target.map(() => document.createElement('span')));
        this.el('pool').textContent = (this.set.subset ? 'Shuddha subset · ' : 'Shuddha swars · ') + this.set.keys.join(' ');
        this.el('lengths').replaceChildren(...Array.from({ length: 8 }, (_, i) => {
            const n = i + 1;
            const button = this.button(String(n), () => { this.length = n; this.next(); });
            button.setAttribute('aria-pressed', String(n === this.length));
            button.setAttribute('aria-label', n + (n === 1 ? ' swar' : ' swars'));
            button.disabled = n > this.catalog.maxLength(this.set);
            return button;
        }));
        this.el('keys').replaceChildren(...this.set.keys.map(swar => {
            const key = this.button(swar, () => {
                if (this.answer.length >= this.length || this.checked || !this.played) return;
                this.answer.push(swar);
                this.update();
            });
            const hindi = this.host.exerciseManager.getSwarInfo(swar)?.hindi;
            if (hindi) {
                const script = document.createElement('small');
                script.lang = 'hi';
                script.setAttribute('aria-hidden', 'true');
                script.textContent = hindi;
                key.append(script);
            }
            key.setAttribute('aria-label', swar);
            return key;
        }));
        this.update();
        if (play) this.play(this.target);
    }

    button(label, activate) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.onclick = activate;
        return button;
    }

    update() {
        this.el('slots').replaceChildren(...this.target.map((swar, i) => {
            const slot = document.createElement('span');
            const guess = this.answer[i];
            slot.className = 'ear-slot';
            slot.textContent = guess || '–';
            if (this.checked) {
                const correct = guess === swar;
                slot.classList.add(correct ? 'correct' : 'incorrect');
                slot.textContent = guess + (correct ? ' ✓' : ' ×');
                slot.setAttribute('aria-label', guess + (correct ? ', correct' : ', should be ' + swar));
            }
            return slot;
        }));
        const full = this.answer.length === this.length;
        for (const key of this.el('keys').children) key.disabled = !this.played || full || this.checked;
        this.el('undo').disabled = this.checked || !this.answer.length;
        this.el('clear').disabled = this.el('undo').disabled;
        this.el('check').disabled = this.checked || !full;
        this.el('play').textContent = this.checked ? '▶ Play answer' : this.played ? '▶ Replay phrase' : '▶ Play phrase';
        const correct = this.answer.filter((swar, i) => swar === this.target[i]).length;
        this.el('feedback').textContent = this.checked
            ? correct + '/' + this.length + ' correct · ' + this.target.join(' ')
            : '';
    }

    async play(notes) {
        if (this.host.practiceVoices?.busy) return;
        this.cancelPlayback();
        if (notes === this.target) {
            for (const bar of this.el('pulse').children) bar.classList.remove('played');
        }
        const run = this.run = {};
        const valid = () => this.run === run;
        try {
            await this.host.audioEngine.init();
            if (!valid()) return;
            const clock = this.host.audioEngine.ctx;
            if (clock.state === 'suspended') await clock.resume();
            if (!valid()) return;
            this.host._syncSaptakToEngines();
            const interval = 0.48 * this.pace;
            const origin = clock.currentTime + 0.025;
            for (let i = 0; i <= notes.length; i++) {
                const when = origin + i * interval;
                while (valid() && (when - clock.currentTime) > (i < notes.length ? 0.025 : 0.004)) {
                    await new Promise(resolve => {
                        const timer = setTimeout(resolve, Math.min(100, (when - clock.currentTime) * 1000));
                        run.cancelWait = () => { clearTimeout(timer); resolve(); };
                    });
                    run.cancelWait = null;
                }
                if (!valid()) return;
                if (i < notes.length) {
                    this.host.swarSynth.playSwar(notes[i], interval * 0.8, when);
                    if (notes === this.target) this.el('pulse').children[i]?.classList.add('played');
                }
            }
            if (notes === this.target) this.played = true;
            this.update();
        } catch (_) {
            if (valid()) this.el('feedback').textContent = 'Audio could not play. Try again.';
        } finally {
            if (valid()) this.run = null;
        }
    }

    cancelPlayback() {
        if (!this.run) return;
        this.run.cancelWait?.();
        this.run = null;
        this.host.swarSynth.stopNote();
    }

    async setDrone(enabled) {
        if (this.droneRequested === enabled) return;
        this.droneRequested = enabled;
        try {
            if (enabled) {
                await this.host.tanpura.start();
                if (this.host.earPractice === this && this.droneRequested && !this.host.tanpura.isPlaying) {
                    throw new Error('Tanpura unavailable');
                }
            } else {
                this.host.tanpura.stop();
            }
        } catch (_) {
            if (this.host.earPractice !== this) return;
            this.droneRequested = false;
            this.el('drone').checked = false;
            this.el('feedback').textContent = 'Tanpura could not start.';
        }
    }

    close() {
        this.cancelPlayback();
        const pulse = this.el('pulse');
        if (pulse) {
            for (const bar of pulse.children) bar.classList.remove('played');
        }
        if (this.droneRequested) {
            this.el('drone').checked = false;
            this.setDrone(false);
        }
    }
}

globalThis.EarPracticeUI = EarPracticeUI;
