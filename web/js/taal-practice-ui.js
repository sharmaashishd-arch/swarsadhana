import { ratio, makePlan, notation, validateCatalog, fraction } from './taal-practice.js';
import { TaalPracticePlayer } from './taal-practice-player.js';

export class TaalPracticeUI {
    constructor(host, container) {
        this.host = host;
        this.container = container;
        this.cycle = 0;
        this.running = false;
    }

    async open() {
        const response = await fetch('assets/exercises/taal_practice.json');
        if (!response.ok) throw new Error('Taal catalog unavailable.');
        this.catalog = validateCatalog(await response.json());
        this.player = new TaalPracticePlayer(this.host, this.catalog, event => this.onEvent(event), error => {
            this.close();
            this.el('status').textContent = error.message;
        });
        this.render();
        this.refresh();
    }

    el(name) { return this.container.querySelector(`[data-laya="${name}"]`); }

    render() {
        this.container.innerHTML = `
            <section class="laya-practice" aria-labelledby="laya-heading">
              <div class="laya-title"><h2 id="laya-heading">Taal &amp; Laya Practice</h2><span data-laya="detail"></span></div>
              <div class="laya-layout">
                <div class="laya-main">
                  <div class="laya-transport">
                    <button type="button" class="laya-primary" data-laya="play">▶ Start</button>
                    <div class="laya-state"><strong data-laya="phase">Ready</strong><small data-laya="active"></small></div>
                    <span data-laya="rate"></span>
                  </div>
                  <p class="laya-status" role="status" data-laya="status"></p>
                  <div class="laya-live">
                    <div><span>Hand · Matra</span><div class="laya-hand"><strong data-laya="hand">1</strong><span data-laya="hand-icon" aria-hidden="true">👏</span></div><small data-laya="gesture">Sam · Clap</small></div>
                    <div><span>Recite · Bol</span><strong data-laya="bol">—</strong><small data-laya="bol-hi"></small></div>
                  </div>
                  <div class="laya-notes-heading"><h3>Layakari notation</h3>
                    <div class="laya-pages"><button data-laya="prev" aria-label="Previous avartan">‹</button><span data-laya="page"></span><button data-laya="next" aria-label="Next avartan">›</button></div>
                  </div>
                  <div class="laya-grid" data-laya="grid"></div>
                  <p class="laya-summary" data-laya="summary"></p>
                </div>
                <details class="laya-settings" data-laya="settings">
                  <summary>Practice settings</summary>
                  <div class="laya-settings-body">
                  <label>Taal<select aria-label="Taal" data-laya="taal"></select></label>
                  <label>Mode<select aria-label="Mode" data-laya="mode"><option value="demo">Demonstration</option><option value="along" selected>Speak Along</option><option value="repeat">Repeat After Teacher</option><option value="independent">Independent</option><option value="challenge">Laya Challenge</option></select></label>
                  <label>Hand tempo (BPM)<div class="laya-tempo"><input aria-label="Hand tempo (BPM)" data-laya="bpm" type="number" min="30" max="180" step="1" value="60"><input aria-label="Hand tempo slider" data-laya="tempo" type="range" min="30" max="180" value="60"></div></label>
                  <label>Layakari<select aria-label="Layakari" data-laya="ratio"></select></label>
                  <div class="laya-custom" data-laya="custom" hidden><label>Bol units<input type="number" min="1" max="16" value="3" data-laya="p"></label><span>:</span><label>Matras<input type="number" min="1" max="16" value="2" data-laya="q"></label></div>
                  <label>Alignment<select aria-label="Alignment" data-laya="alignment"><option value="continuous">Continuous from Sam</option><option value="pickup">Single avartan · return to Sam</option></select></label>
                  <fieldset><legend>Audio mix</legend>
                    ${[['voice','Spoken guide',80],['tabla','Tabla',45],['pulse','Hand pulse',35]].map(([key,label,value]) => `<label class="laya-level">${label}<input type="range" data-level="${key}" min="0" max="100" value="${value}"><output>${value}%</output></label>`).join('')}
                  </fieldset>
                  <small data-laya="instrument"></small>
                  </div>
                </details>
              </div>
            </section>`;
        for (const taal of this.catalog.taals) this.el('taal').append(new Option(taal.name + ' · ' + taal.bols.length + ' matras', taal.id));
        this.el('taal').value = 'teentaal';
        for (const r of this.catalog.ratios) this.el('ratio').append(new Option(`${r.label} · ${r.p}/${r.q}`, r.id));
        this.el('ratio').append(new Option('Custom ratio', 'custom'));
        this.el('ratio').value = '1/1';
        this.el('settings').open = window.matchMedia('(min-width: 760px)').matches;
        this.el('play').onclick = () => this.running ? this.close() : this.start();
        this.el('prev').onclick = () => { if (this.cycle > 0) { this.cycle--; this.draw(); } };
        this.el('next').onclick = () => { if (this.cycle + 1 < this.plan.cycles) { this.cycle++; this.draw(); } };
        for (const key of ['taal','mode','bpm','ratio','p','q','alignment','tempo']) {
            this.el(key).onchange = () => {
                if (key === 'tempo') this.el('bpm').value = this.el('tempo').value;
                if (key === 'bpm') this.el('tempo').value = this.el('bpm').value;
                this.refresh();
            };
        }
        this.el('tempo').oninput = () => { this.el('bpm').value = this.el('tempo').value; };
        for (const input of this.container.querySelectorAll('[data-level]')) {
            input.oninput = () => {
                input.nextElementSibling.textContent = input.value + '%';
                this.player.setLevel(input.dataset.level, Number(input.value) / 100);
            };
        }
    }

    config() {
        const bpm = Number(this.el('bpm').value);
        if (!Number.isFinite(bpm) || bpm < 30 || bpm > 180) throw new RangeError('Hand tempo must be 30–180 BPM.');
        const taal = this.catalog.taals.find(t => t.id === this.el('taal').value);
        const mode = this.el('mode').value;
        const r = this.el('ratio').value === 'custom' ? ratio(Number(this.el('p').value), Number(this.el('q').value)) :
            this.catalog.ratios.find(r => r.id === this.el('ratio').value);
        return { taal, bpm, ratio: mode === 'challenge' ? { p: 1, q: 1 } : r, mode,
            alignment: mode === 'challenge' ? 'continuous' : this.el('alignment').value };
    }

    refresh() {
        this.el('custom').hidden = this.el('ratio').value !== 'custom';
        const challenge = this.el('mode').value === 'challenge';
        this.el('ratio').disabled = challenge;
        this.el('alignment').disabled = challenge || this.running;
        this.el('p').disabled = this.el('q').disabled = challenge;
        try {
            const config = this.config();
            const plan = makePlan(this.catalog, config.taal, config.ratio, config.alignment);
            this.el('detail').textContent = `${config.taal.name} · ${config.taal.bols.length} matras · ${config.taal.vibhag.join(' + ')}`;
            this.el('instrument').textContent = config.taal.instrument ? 'Pakhawaj bols: tabla sound approximation.' : 'Synthetic Hindi spoken guide.';
            this.el('play').disabled = false;
            if (this.running) {
                this.player.queue(config);
                this.el('status').textContent = config.mode === 'repeat' ? 'Change queued after the teacher and response round.' : 'Change queued for the next shared Sam.';
                return;
            }
            this.plan = plan;
            this.cycle = 0;
            this.activeGroupTick = null;
            this.el('status').textContent = '';
            this.el('active').textContent = `${plan.p}/${plan.q} · ${config.bpm} BPM`;
            this.el('rate').textContent = `${+(config.bpm * plan.p / plan.q).toFixed(1)} units/min`;
            this.el('phase').textContent = 'Ready';
            this.el('hand').textContent = '1';
            this.el('gesture').textContent = 'Sam · ' + (plan.hands[0].gesture === 'wave' ? 'Wave' : 'Clap');
            this.el('hand-icon').textContent = plan.hands[0].gesture === 'wave' ? '👋' : '👏';
            this.el('bol').textContent = '—';
            this.el('bol-hi').textContent = '';
            this.draw();
        } catch (error) {
            this.el('status').textContent = error.message;
            this.el('play').disabled = !this.running;
        }
    }

    draw() {
        const cells = notation(this.plan, this.cycle);
        const grid = this.el('grid');
        grid.replaceChildren();
        let division;
        for (const cell of cells) {
            if (cell.count === 1) {
                division = document.createElement('div');
                division.className = 'laya-division';
                division.style.setProperty('--matras', cells.filter(c => c.division === cell.division).length);
                grid.append(division);
            }
            const box = document.createElement('div');
            box.className = 'laya-cell' + (cell.count === 1 ? ' division-start' : '') + (cell.sam ? ' sam' : '');
            box.dataset.beat = cell.beat;
            box.innerHTML = `<div class="laya-matra"><b>${cell.beat + 1}</b><span>${cell.marker || '·'}</span></div><div class="laya-entries"></div>`;
            const entries = box.lastElementChild;
            for (const entry of cell.entries) {
                const row = document.createElement('div');
                row.dataset.tick = entry.tick;
                const label = entry.bol === '-' ? 'Rest' : entry.bol;
                const hi = this.catalog.strokes[entry.bol]?.hi || this.catalog.compounds[entry.bol]?.hi || '–';
                row.className = 'laya-entry' + (entry.continued ? ' continued' : '');
                row.classList.toggle('active', this.running && entry.tick === this.activeGroupTick);
                row.innerHTML = `<span>${entry.continued ? '↳ ' : ''}${label} <small>${hi}</small></span><small>${!entry.continued && entry.offset !== '0' ? '+' + entry.offset : ''}</small>`;
                entries.append(row);
            }
            if (!cell.entries.length) entries.textContent = '—';
            division.append(box);
        }
        this.el('page').textContent = `${this.cycle + 1} / ${this.plan.cycles}`;
        this.el('prev').disabled = this.running || this.cycle === 0;
        this.el('next').disabled = this.running || this.cycle + 1 >= this.plan.cycles;
        const pickupBeat = 1 + Math.floor(this.plan.offset / this.plan.ticksPerMatra);
        const pickupFraction = this.plan.offset % this.plan.ticksPerMatra;
        this.el('summary').textContent = this.plan.offset ?
            `Pickup at matra ${pickupBeat}${pickupFraction ? ' + ' + fraction(pickupFraction, this.plan.ticksPerMatra) : ''} · one phrase returns to Sam.` :
            `${this.plan.cycles} avartan${this.plan.cycles === 1 ? '' : 's'} · ${this.plan.groups.length} bol units · shared Sam at the end.`;
    }

    async start() {
        let config;
        try { config = this.config(); makePlan(this.catalog, config.taal, config.ratio, config.alignment); }
        catch (error) { this.el('status').textContent = error.message; return; }
        const token = this.token = {};
        this.running = true;
        this.setRunning();
        this.el('phase').textContent = 'Loading audio';
        try {
            if (await this.player.start(config) && this.token === token) this.el('phase').textContent = 'Get ready';
        } catch (error) {
            if (this.token === token) { this.close(); this.el('status').textContent = error.message; }
        }
    }

    setRunning() {
        this.el('play').textContent = this.running ? '■ Stop' : '▶ Start';
        for (const key of ['taal','mode','alignment']) this.el(key).disabled = this.running || (key === 'alignment' && this.el('mode').value === 'challenge');
        this.el('prev').disabled = this.running || this.cycle === 0;
        this.el('next').disabled = this.running || !this.plan || this.cycle + 1 >= this.plan.cycles;
    }

    onEvent(event) {
        if (event.type === 'block') {
            this.plan = event.plan;
            this.cycle = 0;
            this.activeGroupTick = null;
            this.el('bol').textContent = event.plan.offset ? 'Rest' : '—';
            this.el('bol-hi').textContent = '';
            this.el('active').textContent = `${event.plan.p}/${event.plan.q} · ${event.bpm} BPM`;
            this.el('rate').textContent = `${+(event.bpm * event.plan.p / event.plan.q).toFixed(1)} units/min`;
            this.el('phase').textContent = event.response || event.mode === 'independent' ? 'Your turn' : event.mode === 'repeat' || event.mode === 'demo' ? 'Listen' : 'Speak along';
            this.el('status').textContent = event.pending ? 'Change queued after this response.' : '';
            this.draw();
        } else if (event.type === 'hand') {
            if (this.cycle !== event.cycle) { this.cycle = event.cycle; this.draw(); }
            this.el('hand').textContent = event.beat + 1;
            this.el('gesture').textContent = (event.sam ? 'Sam · ' : '') + (event.gesture === 'finger' ? `Finger count ${event.count}` : event.gesture === 'wave' ? 'Wave · Khali' : 'Clap · Tali');
            for (const cell of this.el('grid').querySelectorAll('.laya-cell')) cell.classList.toggle('active', Number(cell.dataset.beat) === event.beat);
            const live = this.el('hand-icon');
            live.textContent = event.gesture === 'wave' ? '👋' : event.gesture === 'clap' ? '👏' : '✋';
            live.animate?.([{ opacity: .4 }, { opacity: 1 }], { duration: 160 });
        } else if (event.type === 'group') {
            const bol = event.bol;
            this.activeGroupTick = event.tick;
            this.el('bol').textContent = bol === '-' ? 'Rest' : bol;
            this.el('bol-hi').textContent = this.catalog.strokes[bol]?.hi || this.catalog.compounds[bol]?.hi || '–';
            for (const row of this.el('grid').querySelectorAll('[data-tick]')) {
                row.classList.toggle('active', Number(row.dataset.tick) === event.tick);
            }
        }
    }

    close() {
        this.token = null;
        this.player?.stop();
        this.running = false;
        if (this.el('play')) { this.setRunning(); this.refresh(); }
    }
}
