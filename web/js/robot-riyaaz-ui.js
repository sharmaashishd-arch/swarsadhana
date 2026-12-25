/**
 * Sadhana UI Components
 * 
 * Handles all UI for:
 * - Exercise Browser
 * - Exercise Detail
 * - Robot Session
 * - Session Report
 */

class RobotRiyaazUI {
    constructor() {
        this.exerciseManager = null;
        this.robotSession = null;
        this.currentView = 'browser'; // browser, detail, session, report
        
        this.selectedExercise = null;
        this.selectedCategory = '';
        this.currentReport = null;
        this.currentSubdivision = 1;
        this.selectedMode = 'singAlong';
        this.selectedScopeId = 'full';
        
        // Audio components (exposed for Guruji)
        this.audioEngine = null;
        this.tanpura = null;
        this.tabla = null;
        this.swarSynth = null;
    }
    
    async init() {
        // Initialize audio components
        window.realisticAudioEngine = new RealisticAudioEngine();
        window.realisticTanpura = new RealisticTanpuraEngine(window.realisticAudioEngine);
        window.realisticTabla = new RealisticTablaEngine(window.realisticAudioEngine);
        window.realisticSwarSynth = new RealisticSwarSynth(window.realisticAudioEngine);
        
        // Store references for Guruji
        this.audioEngine = window.realisticAudioEngine;
        this.tanpura = window.realisticTanpura;
        this.tabla = window.realisticTabla;
        this.swarSynth = window.realisticSwarSynth;
        await this.audioEngine.init();
        try {
            const voices = new PracticeInstruments(this.audioEngine.ctx);
            await voices.init();
            this.practiceVoices = this.audioEngine.practiceVoices = voices;
            const instrument = document.getElementById('practice-instrument');
            const status = document.getElementById('practice-instrument-status');
            if (instrument) this.practiceVoices.bind(instrument, {
                canChange: () => this.canChangeInstrument(),
                onStatus: message => {
                    status.textContent = message;
                    status.hidden = !message;
                },
            });
        } catch (error) {
            console.warn('Practice instruments unavailable', error);
        }
        
        // Sync saptak from global setting
        if (typeof globalSaptak !== 'undefined' && window.SAPTAK) {
            this.audioEngine.setSaptak(globalSaptak);
        }
        
        // Initialize exercise manager
        this.exerciseManager = new ExerciseManager();
        window.exerciseManager = this.exerciseManager;
        
        // Initialize pitch detector
        const pitchDetector = new PitchDetector(window.realisticAudioEngine);
        this.pitchDetector = pitchDetector;
        
        // Initialize robot player
        const robotPlayer = new RobotPlayer(
            window.realisticAudioEngine,
            window.realisticTanpura,
            window.realisticTabla,
            window.realisticSwarSynth
        );
        await robotPlayer.init();
        
        // Initialize robot listener
        const robotListener = new RobotListener(pitchDetector);
        
        // Initialize robot session
        this.robotSession = new RobotSession(this.exerciseManager, robotPlayer, robotListener);
        
        this.robotSession.onStateChange(state => this.onSessionStateChange(state));
        this.robotSession.onSwar((event, index, total) => this.onSwarPlayed(event, index, total));
        this.robotSession.onBeat((beatIndex, swarIndex) => this.onBeatPlayed(beatIndex, swarIndex));
        this.robotSession.onGrade(grade => this.onGrade(grade));
        this.robotSession.onReport(report => this.onReport(report));
        
        // Load exercises
        await this.exerciseManager.loadExercises();
        
        // Render browser
        this.renderExerciseBrowser();
        
        console.log('🕉️ Sadhana UI initialized');
    }
    
    // ============================================
    // EXERCISE BROWSER
    // ============================================
    
    renderExerciseBrowser() {
        const container = document.getElementById('robot-riyaaz-content');
        if (!container) return;
        
        const categories = [...this.exerciseManager.categories];
        const activeCategory = (this.selectedCategory && categories.includes(this.selectedCategory))
            ? this.selectedCategory
            : categories[0];
        this.selectedCategory = activeCategory;
        const ragaIndex = categories.indexOf('Raga Scores');
        categories.splice(ragaIndex < 0 ? categories.length : ragaIndex + 1, 0,
            'Ear Practice', 'Song Decomposer', 'Taal & Laya');
        
        let html = `
            <div class="exercise-browser">
                <div class="browser-header">
                    <h2>📚 Exercise Library</h2>
                    <p>Select an exercise to practice</p>
                </div>
                <div class="category-tabs">
                    ${categories.map(cat => `
                        <button type="button" class="category-tab ${cat === activeCategory ? 'active' : ''}"
                                aria-pressed="${cat === activeCategory}"
                                onclick="robotUI.filterByCategory('${cat}')">
                            ${cat}
                        </button>
                    `).join('')}
                </div>
                <div class="exercise-list" id="exercise-list">
                    ${this.renderExerciseList(activeCategory)}
                </div>
            </div>
        `;
        
        container.innerHTML = html;
        if (!this.earPracticeView) {
            this.earPracticeView = document.createElement('div');
            this.earPracticeView.id = 'ear-practice-view';
            this.earPracticeView.hidden = true;
        }
        if (!this.decomposerView) {
            this.decomposerView = document.createElement('section');
            this.decomposerView.className = 'score-workspace score-workspace-embedded';
            this.decomposerView.hidden = true;
        }
        if (!this.taalPracticeView) {
            this.taalPracticeView = document.createElement('div');
            this.taalPracticeView.id = 'taal-practice-view';
            this.taalPracticeView.hidden = true;
        }
        this.taalPracticeView.hidden = true;
        container.querySelector('.exercise-browser').append(this.earPracticeView, this.decomposerView, this.taalPracticeView);
        this.currentView = 'browser';
    }
    
    renderExerciseList(category) {
        const exercises = this.exerciseManager.getExercisesByCategory(category);
        
        if (exercises.length === 0) {
            return '<p class="no-exercises">No exercises in this category</p>';
        }
        
        return exercises.map(ex => {
            const taal = ex.taal_id ? this.exerciseManager.getTaal(ex.taal_id) : null;
            
            return `
                <div class="exercise-card" onclick="robotUI.openExercise('${ex.id}')">
                    <div class="exercise-card-header">
                        <h3>${ex.title}</h3>
                    </div>
                    <p class="exercise-desc">${ex.description || ''}</p>
                    <div class="exercise-meta">
                        ${ex.raga ? `<span class="raga-tag">Raga ${ex.raga.name}</span>` : ''}
                        ${taal ? `<span class="taal-tag">${taal.name} (${taal.beats} beats)</span>` : ''}
                        ${ex.swars_per_beat > 1 ? `<span class="speed-tag">${ex.swars_per_beat}x</span>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }
    
    filterByCategory(category) {
        const earPractice = category === 'Ear Practice';
        const decomposer = category === 'Song Decomposer';
        const taalPractice = category === 'Taal & Laya';
        if (!earPractice && !this.earPracticeView.hidden) this.earPractice?.close();
        if (!decomposer && !this.decomposerView.hidden) this.decomposerView.querySelector('audio')?.pause();
        if (!taalPractice && !this.taalPracticeView.hidden) this.taalPractice?.close();
        document.querySelectorAll('.category-tab').forEach(tab => {
            const selected = tab.textContent.trim() === category;
            tab.classList.toggle('active', selected);
            tab.setAttribute('aria-pressed', String(selected));
        });

        const exercises = document.getElementById('exercise-list');
        exercises.hidden = earPractice || decomposer || taalPractice;
        this.earPracticeView.hidden = !earPractice;
        this.decomposerView.hidden = !decomposer;
        this.taalPracticeView.hidden = !taalPractice;
        if (earPractice) {
            if (!this.earPractice) {
                this.earPractice = new EarPracticeUI(this);
                this.earPractice.open(this.earPracticeView);
            }
        } else if (decomposer) {
            if (!this.decomposerLoad) {
                const status = document.createElement('p');
                status.setAttribute('role', 'status');
                status.textContent = 'Loading Song Decomposer...';
                this.decomposerView.replaceChildren(status);
                this.decomposerLoad = import('./song-decomposer-ui.js')
                    .then(({ loadSongDecomposer }) => loadSongDecomposer(this.decomposerView))
                    .catch(() => {
                        this.decomposerLoad = null;
                        status.textContent = 'Song Decomposer could not load. Select the tab to retry.';
                        this.decomposerView.replaceChildren(status);
                    });
            }
        } else if (taalPractice) {
            if (!this.taalPracticeLoad) {
                this.taalPracticeView.textContent = 'Loading Taal & Laya…';
                this.taalPracticeLoad = import('./taal-practice-ui.js')
                    .then(async ({ TaalPracticeUI }) => {
                        this.taalPractice = new TaalPracticeUI(this, this.taalPracticeView);
                        await this.taalPractice.open();
                    })
                    .catch(() => {
                        this.taalPracticeLoad = null;
                        this.taalPracticeView.textContent = 'Taal & Laya could not load. Select the tab to retry.';
                    });
            }
        } else {
            this.selectedCategory = category;
            exercises.innerHTML = this.renderExerciseList(category);
        }
    }
    
    // ============================================
    // EXERCISE DETAIL
    // ============================================
    
    openExercise(exerciseId, scopeId = 'full', tempo = null) {
        const { exercise } = this.robotSession.selectExercise(exerciseId, scopeId);
        this.selectedExercise = exercise;
        this.selectedCategory = exercise.category || this.selectedCategory;
        this.selectedScopeId = scopeId;
        if (tempo != null) this.robotSession.setTempo(tempo);
        this.selectedMode = 'singAlong';
        this.currentSubdivision = exercise.swars_per_beat || 1;
        this.robotSession.setSubdivision(this.currentSubdivision);
        
        const container = document.getElementById('robot-riyaaz-content');
        const taal = exercise.taal_id ? this.exerciseManager.getTaal(exercise.taal_id) : null;
        const defaults = this.exerciseManager.getAccompanimentDefaults();
        
        const swarDisplay = this.buildSwarDisplay(exercise);
        const sub = this.currentSubdivision;
        
        let html = `
            <div class="exercise-detail">
                <button class="back-btn" onclick="robotUI.renderExerciseBrowser()">
                    ← Back to Exercises
                </button>
                
                <div class="exercise-header">
                    <h2>${exercise.title}</h2>
                    <p>${exercise.description || ''}</p>
                </div>

                ${exercise.raga ? this.buildRagaInfo(exercise.raga) : ''}
                
                <div class="swar-display-section">
                    <h3>Swar Pattern</h3>
                    <div class="swar-display">
                        ${swarDisplay}
                    </div>
                </div>
                
                ${taal ? `
                <div class="taal-display-section">
                    <h3>${taal.name} (${taal.nameHindi || ''})</h3>
                    <div class="taal-grid" id="taal-grid">
                        ${this.buildTaalGrid(taal)}
                    </div>
                </div>
                ` : ''}

                ${this.buildPracticeScopeSelector(exercise)}
                
                <div class="session-controls">
                    <div class="accompaniment-defaults">
                        <div class="acc-badge ${defaults.tanpuraEnabled ? 'on' : 'off'}">
                            <span class="acc-icon">🎵</span> Tanpura ${defaults.tanpuraEnabled ? 'ON' : 'OFF'}
                        </div>
                        <div class="acc-badge ${defaults.tablaEnabled ? 'on' : 'off'}">
                            <span class="acc-icon">🥁</span> ${taal ? taal.name : 'Tabla'} ${defaults.tablaEnabled ? 'ON' : 'OFF'}
                        </div>
                        <div class="acc-badge on">
                            <span class="acc-icon">🎹</span> Saptak: ${this._getSaptakLabel()}
                        </div>
                    </div>
                    
                    ${exercise.compiledScore ? `
                    <div class="subdivision-control">
                        <label for="session-bpm-slider">Tempo <span id="session-bpm-value">${this.robotSession.tempo}</span> BPM</label>
                        <input id="session-bpm-slider" type="range" min="${PRACTICE_DEFAULTS.minTempo}"
                               max="${PRACTICE_DEFAULTS.maxTempo}" value="${this.robotSession.tempo}"
                               oninput="robotUI.setSessionTempo(this.value)">
                    </div>` : `<div class="subdivision-control">
                        <label>Speed: <span id="subdivision-value">${sub}x</span></label>
                        <div class="subdivision-selector" id="subdivision-selector">
                            <button onclick="robotUI.setSubdivision(1)" class="${sub === 1 ? 'active' : ''}">1x</button>
                            <button onclick="robotUI.setSubdivision(2)" class="${sub === 2 ? 'active' : ''}">2x</button>
                            <button onclick="robotUI.setSubdivision(4)" class="${sub === 4 ? 'active' : ''}">4x</button>
                        </div>
                    </div>`}
                    
                    <div class="mode-selector" id="mode-selector">
                        <button class="mode-btn active" data-mode="singAlong" onclick="robotUI.selectMode('singAlong')">🎶 Sing Along</button>
                        <button class="mode-btn" data-mode="guidedPractice" onclick="robotUI.selectMode('guidedPractice')">${exercise.compiledScore ? 'Repeat After Teacher' : '🎓 Guided'}</button>
                        ${exercise.compiledScore ? '' : `<button class="mode-btn" data-mode="selfPractice" onclick="robotUI.selectMode('selfPractice')">🎧 Self Practice</button>`}
                    </div>
                    
                    <div class="accompaniment-toggles" id="accompaniment-toggles">
                        <button class="acc-chip on" id="tanpura-toggle" onclick="robotUI.toggleTanpura()">🎵 Tanpura ON</button>
                        <button class="acc-chip on" id="tabla-toggle" onclick="robotUI.toggleTabla()">${taal ? '🥁 ' + taal.name : '🥁 Tabla'} ON</button>
                    </div>
                    
                    <div class="action-buttons">
                        <button class="btn-start" onclick="robotUI.startSession()">
                            ▶ Start
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        container.innerHTML = html;
        this.currentView = 'detail';
        
        if (window.robotGurujiUI && !exercise.compiledScore) {
            window.robotGurujiUI.setExercise(exercise);
        }
    }

    buildPracticeScopeSelector(exercise) {
        const scopes = this.exerciseManager.getPracticeScopes(exercise);
        if (scopes.length <= 1) return '';

        return `
            <div class="practice-scope-section">
                <h3>Practice Part</h3>
                <div class="practice-scope-list">
                    ${scopes.map(scope => {
                        const startBeat = scope.start_beat ? ` · matra ${scope.start_beat}` : '';
                        const label = `${scope.label_hindi || scope.label}${startBeat}`;
                        return `
                            <button class="scope-chip ${scope.id === this.selectedScopeId ? 'active' : ''}"
                                    data-scope-id="${scope.id}"
                                    onclick="robotUI.selectPracticeScope('${scope.id}')">
                                ${label}
                            </button>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    selectPracticeScope(scopeId) {
        this.selectedScopeId = scopeId || 'full';
        const events = this.robotSession.selectPracticeScope(this.selectedScopeId);
        document.querySelectorAll('.scope-chip').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.scopeId === this.selectedScopeId);
        });
        if (this.currentView === 'session') {
            this.showSessionView();
        }
        if (this.selectedExercise.compiledScore && this.currentView === 'detail') {
            document.querySelector('.swar-display').innerHTML = this.buildSwarDisplay(this.selectedExercise);
        }
        return events;
    }

    buildRagaInfo(raga) {
        const chips = [
            raga.thaat ? `Thaat: ${raga.thaat}` : '',
            raga.jati ? `Jati: ${raga.jati}` : '',
            raga.time ? `Time: ${raga.time}` : '',
            raga.vadi ? `Vadi: ${raga.vadi}` : '',
            raga.samvadi ? `Samvadi: ${raga.samvadi}` : '',
            raga.nyas?.length ? `Nyas: ${raga.nyas.join(', ')}` : ''
        ].filter(Boolean);

        return `
            <div class="raga-info-section">
                <h3>Raga ${raga.name || ''}</h3>
                <div class="raga-meta">
                    ${chips.map(chip => `<span class="raga-chip">${chip}</span>`).join('')}
                </div>
                ${raga.notes ? `<p class="raga-notes">${raga.notes}</p>` : ''}
            </div>
        `;
    }
    
    buildSwarDisplay(exercise) {
        if (exercise.compiledScore) {
            const score = exercise.compiledScore;
            const groups = new Map();
            for (const event of score.timeline(this.selectedScopeId).events) {
                if (!groups.has(event.direction)) groups.set(event.direction, []);
                groups.get(event.direction).push(event);
            }
            return [...groups].map(([id, events]) => `
                <div class="swar-line">
                    <span class="line-label">${score.scopes.get(id).label}</span>
                    <div class="swars">${events.map(event => `
                        <span class="swar ${event.swar ? '' : 'rest'}">${this.scoreSwar(event)}
                            ${event.durationMatras !== 1 ? `<small>${event.durationMatras}</small>` : ''}
                            ${event.lyric ? `<span class="swar-lyric">${event.lyric}</span>` : ''}
                        </span>`).join('')}</div>
                </div>`).join('');
        }
        let html = '';
        
        const renderSwarLine = (swars, label, direction) => {
            if (!swars) return '';
            
            const swarElements = swars.map(s => {
                if (s === '-') return '<span class="swar rest">-</span>';
                const swarInfo = this.exerciseManager.getSwarInfo(s) || {};
                return `<span class="swar" data-swar="${s}">${swarInfo.hindi || s}</span>`;
            }).join('');
            
            return `
                <div class="swar-line ${direction}">
                    <span class="line-label">${label}</span>
                    <div class="swars">${swarElements}</div>
                </div>
            `;
        };
        
        const renderPhrases = (phrases, label, direction, lyrics) => {
            if (!phrases) return '';

            return `
                <div class="swar-phrases ${direction}">
                    <span class="line-label">${label}</span>
                    <div class="phrases">
                        ${phrases.map((phrase, phraseIdx) => {
                            const phraseLyrics = Array.isArray(lyrics) ? lyrics[phraseIdx] : null;
                            return `
                            <div class="phrase ${phraseLyrics ? 'has-lyrics' : ''}">
                                ${phrase.map((s, swarIdx) => {
                                    const lyric = phraseLyrics ? phraseLyrics[swarIdx] : null;
                                    const lyricHtml = lyric ? `<span class="swar-lyric">${lyric}</span>` : '';
                                    if (s === '-') return `<span class="swar rest">-${lyricHtml}</span>`;
                                    const info = this.exerciseManager.getSwarInfo(s) || {};
                                    return `<span class="swar">${info.hindi || s}${lyricHtml}</span>`;
                                }).join('')}
                            </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        };
        
        // Aaroh
        if (exercise.aaroh) {
            html += renderSwarLine(exercise.aaroh, 'आरोह', 'aaroh');
        }
        if (exercise.aaroh_phrases) {
            html += renderPhrases(exercise.aaroh_phrases, 'आरोह', 'aaroh');
        }
        if (exercise.aaroh_groups) {
            html += renderPhrases(exercise.aaroh_groups, 'आरोह', 'aaroh');
        }
        
        // Avroh
        if (exercise.avroh) {
            html += renderSwarLine(exercise.avroh, 'अवरोह', 'avroh');
        }
        if (exercise.avroh_phrases) {
            html += renderPhrases(exercise.avroh_phrases, 'अवरोह', 'avroh');
        }
        if (exercise.avroh_groups) {
            html += renderPhrases(exercise.avroh_groups, 'अवरोह', 'avroh');
        }

        if (exercise.lesson_sections) {
            exercise.lesson_sections.forEach(section => {
                const startBeat = section.start_beat ? ` · starts matra ${section.start_beat}` : '';
                const taalNote = section.label_note ? ` · ${section.label_note}` : '';
                html += renderPhrases(
                    section.phrases,
                    `${section.label_hindi || section.label || 'Section'}${taalNote}${startBeat}`,
                    section.id || 'section',
                    section.lyrics
                );
                (section.parts || []).forEach(part => {
                    html += renderPhrases(
                        part.phrases,
                        `${section.label_hindi || section.label || 'Section'} - ${part.label_hindi || part.label || 'Part'}${taalNote}${startBeat}`,
                        `${section.id || 'section'}-${part.id || 'part'}`,
                        part.lyrics
                    );
                });
            });
        }
        
        return html;
    }
    
    buildTaalGrid(taal) {
        const beats = taal.beats;
        const talis = taal.tali_beats || taal.talis || [];
        const khalis = taal.khali_beats || taal.khalis || [];
        const bols = taal.bols || [];
        
        let html = '';
        for (let i = 0; i < beats; i++) {
            const beatNum = i + 1;
            const isSam = beatNum === 1;
            const isTali = talis.includes(beatNum);
            const isKhali = khalis.includes(beatNum);
            
            let className = 'taal-beat';
            if (isSam) className += ' sam';
            else if (isTali) className += ' tali';
            else if (isKhali) className += ' khali';
            
            const marker = isKhali ? '०' : (isTali || isSam ? 'X' : '');
            const bol = bols[i] || '';
            
            html += `
                <div class="${className}" data-beat="${i}">
                    <span class="beat-num">${beatNum}</span>
                    <span class="beat-bol">${bol}</span>
                    <span class="beat-marker">${marker}</span>
                </div>
            `;
        }
        
        return html;
    }

    scoreSwar(event) {
        return this.exerciseManager.getSwarInfo(event.swar)?.hindi || event.swar || '-';
    }
    
    setSessionTempo(bpm) {
        bpm = parseInt(bpm);
        this.robotSession.setTempo(bpm);
        
        const tempoValue = document.getElementById('session-tempo-value');
        if (tempoValue) tempoValue.textContent = bpm;
        
        const tempoSlider = document.getElementById('session-tempo-slider');
        if (tempoSlider) tempoSlider.value = bpm;
        
        const bpmValue = document.getElementById('session-bpm-value');
        if (bpmValue) bpmValue.textContent = bpm;
        
        const bpmSlider = document.getElementById('session-bpm-slider');
        if (bpmSlider) bpmSlider.value = bpm;
        
        document.querySelectorAll('.tempo-presets button').forEach(btn => {
            const presetBpm = parseInt(btn.getAttribute('onclick').match(/\d+/)[0]);
            btn.classList.toggle('active', Math.abs(bpm - presetBpm) < 10);
        });
    }
    
    setSubdivision(n) {
        n = parseInt(n);
        if (n !== 1 && n !== 2 && n !== 4) return;
        this.currentSubdivision = n;
        this.robotSession.setSubdivision(n);
        
        document.querySelectorAll('.subdivision-selector button').forEach(btn => {
            btn.classList.toggle('active', btn.textContent.trim() === n + 'x');
        });
        
        const subLabel = document.getElementById('subdivision-value');
        if (subLabel) subLabel.textContent = n + 'x';
        
        if (this.currentView === 'session') {
            this.showSessionView();
        }
    }
    
    // ============================================
    // ROBOT SESSION
    // ============================================
    
    selectMode(mode) {
        this.selectedMode = mode;
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });
    }
    
    toggleTanpura() {
        const enabled = this.robotSession.toggleTanpura();
        const btn = document.getElementById('tanpura-toggle');
        if (btn) {
            btn.classList.toggle('on', enabled);
            btn.classList.toggle('off', !enabled);
            btn.textContent = `🎵 Tanpura ${enabled ? 'ON' : 'OFF'}`;
        }
    }
    
    toggleTabla() {
        const enabled = this.robotSession.toggleTabla();
        const taal = this.selectedExercise?.taal_id
            ? this.exerciseManager.getTaal(this.selectedExercise.taal_id)
            : null;
        const taalName = taal ? taal.name : 'Tabla';
        const btn = document.getElementById('tabla-toggle');
        if (btn) {
            btn.classList.toggle('on', enabled);
            btn.classList.toggle('off', !enabled);
            btn.textContent = `🥁 ${taalName} ${enabled ? 'ON' : 'OFF'}`;
        }
    }
    
    canChangeInstrument() {
        const session = this.robotSession?.state;
        const tutor = window.robotGurujiUI?.tutorSession?.state;
        return !this.earPractice?.run &&
            (!session || session === 'idle' || session === 'complete') &&
            (!tutor || tutor === 'idle' || tutor === 'complete');
    }

    async startSession() {
        if (this.practiceVoices?.busy) return;
        this._syncSaptakToEngines();
        this.showSessionView();
        await this.robotSession.startSession(this.selectedMode);
    }
    
    _getSaptakLabel() {
        const saptak = (typeof globalSaptak !== 'undefined') ? globalSaptak : PRACTICE_DEFAULTS.saptak;
        const labels = { MANDRA: 'Mandra', MADHYA: 'Madhya', TAAR: 'Taar' };
        return labels[saptak] || 'Madhya';
    }
    
    _syncSaptakToEngines() {
        const saptak = (typeof globalSaptak !== 'undefined') ? globalSaptak : PRACTICE_DEFAULTS.saptak;
        if (this.audioEngine) {
            this.audioEngine.setSaptak(saptak);
        }
        if (this.pitchDetector && typeof window.saptakToSemitones === 'function') {
            this.pitchDetector.setSaptak(window.saptakToSemitones(saptak));
        }
    }
    
    stopSession() {
        this.robotSession.stop();
        this.openExercise(this.selectedExercise.id, this.selectedScopeId, this.robotSession.tempo);
    }
    
    async runSelfTest() {
        if (!window.robotGurujiUI) {
            console.error('Guruji not initialized');
            return;
        }
        
        // Switch to Guruji content area
        const container = document.getElementById('robot-riyaaz-content');
        container.innerHTML = '<div id="robot-guruji-content"></div>';
        
        // Set the exercise and run self-test
        window.robotGurujiUI.setExercise(this.selectedExercise);
        await window.robotGurujiUI.runSelfTest();
    }
    
    showSessionView() {
        const container = document.getElementById('robot-riyaaz-content');
        const exercise = this.selectedExercise;
        const taal = exercise.taal_id ? this.exerciseManager.getTaal(exercise.taal_id) : null;
        
        const events = this.robotSession?.currentEvents || [];
        const subdivision = this.currentSubdivision;
        const totalTaalBeats = taal ? taal.beats : 16;
        const talis = taal ? (taal.tali_beats || taal.talis || []) : [];
        const khalis = taal ? (taal.khali_beats || taal.khalis || []) : [];
        const bols = taal ? (taal.bols || []) : [];
        
        const score = exercise.compiledScore;
        const timeline = score?.timeline(this.selectedScopeId);
        const totalBeatColumns = Math.max(1, timeline
            ? Math.ceil(timeline.entry + timeline.period)
            : Math.ceil(events.length / subdivision));
        const scoreColumns = new Map();
        if (score) events.forEach((event, i) => {
            const beat = Math.floor(event.beatIndex);
            if (!scoreColumns.has(beat)) scoreColumns.set(beat, []);
            scoreColumns.get(beat).push(i);
        });
        const currentBpm = this.robotSession?.tempo || exercise.tempo_bpm;
        
        let beatColumnsHtml = '';
        for (let b = 0; b < totalBeatColumns; b++) {
            const taalBeatIdx = b % totalTaalBeats;
            const beatNum = taalBeatIdx + 1;
            const isSam = (!score || taal) && beatNum === (taal?.sam_beat || 1);
            const isTali = !isSam && talis.includes(beatNum);
            const isKhali = khalis.includes(beatNum);
            
            let colClass = 'beat-column';
            if (isSam) colClass += ' sam';
            else if (isTali) colClass += ' tali';
            else if (isKhali) colClass += ' khali';
            
            const marker = isSam ? 'X' : isKhali ? '०' : (isTali ? '|' : '');
            const bol = bols[taalBeatIdx] || '';
            
            let subcellsHtml = '';
            const indices = score ? (scoreColumns.get(b) || [])
                : Array.from({ length: subdivision }, (_, s) => b * subdivision + s);
            for (const eventIdx of indices) {
                const event = events[eventIdx];
                const swarLabel = event
                    ? this.scoreSwar(event)
                    : '-';
                const isEmpty = !event;
                
                subcellsHtml += `
                    <div class="swar-subcell ${isEmpty ? 'rest' : 'upcoming'}"
                         data-swar-idx="${eventIdx}">
                        <span class="subcell-swar">${swarLabel}</span>
                    </div>`;
            }
            
            beatColumnsHtml += `
                <div class="${colClass}" data-beat-col="${b}">
                    <div class="beat-cell">
                        <span class="beat-marker">${marker}</span>
                        <span class="beat-num">${score && !taal ? '' : beatNum}</span>
                        <span class="beat-bol">${bol}</span>
                    </div>
                    <div class="swar-group">${subcellsHtml || '<div class="swar-subcell rest">–</div>'}</div>
                </div>`;
        }
        
        let html = `
            <div class="robot-session">
                <div class="session-header">
                    <h2>${exercise.title}</h2>
                    <button class="stop-btn" onclick="robotUI.stopSession()">Stop</button>
                </div>
                
                <div class="session-status" id="session-status">
                    <div class="status-indicator">⏳</div>
                    <div class="status-text">Preparing...</div>
                </div>
                
                ${score ? '' : `<div class="session-controls-bar">
                    <div class="subdivision-compact">
                        <label>Speed</label>
                        <div class="subdivision-selector" id="session-subdivision-selector">
                            <button onclick="robotUI.setSubdivision(1)" class="${subdivision === 1 ? 'active' : ''}">1x</button>
                            <button onclick="robotUI.setSubdivision(2)" class="${subdivision === 2 ? 'active' : ''}">2x</button>
                            <button onclick="robotUI.setSubdivision(4)" class="${subdivision === 4 ? 'active' : ''}">4x</button>
                        </div>
                    </div>
                </div>`}
                
                <div class="dual-strip-container" id="dual-strip-container">
                    <div class="strip-labels">
                        <span class="strip-label">Taal</span>
                        <span class="strip-label">Swar</span>
                    </div>
                    <div class="dual-strip-scroll" id="dual-strip-scroll">
                        ${beatColumnsHtml}
                    </div>
                </div>
                
                <div class="live-swar-display" id="live-swar-display">
                    <div class="current-swar" id="current-swar">-</div>
                    <div class="swar-progress" id="swar-progress"></div>
                </div>
                
                <div class="live-feedback" id="live-feedback">
                    <div class="pitch-indicator">
                        <div class="pitch-bar">
                            <div class="pitch-marker" id="pitch-marker"></div>
                        </div>
                        <div class="pitch-labels">
                            <span>Flat</span>
                            <span>In Tune</span>
                            <span>Sharp</span>
                        </div>
                    </div>
                    <div class="detected-swar" id="detected-swar">-</div>
                </div>
            </div>
        `;
        
        container.innerHTML = html;
        this.currentView = 'session';
    }
    
    onSessionStateChange(state) {
        const statusEl = document.getElementById('session-status');
        if (!statusEl) return;
        
        const states = {
            'idle': { icon: '⏳', text: 'Ready' },
            'counting': { icon: '🎵', text: 'Count in...' },
            'singAlong': { icon: '🎶', text: 'Sing Along...' },
            'demoPhase': { icon: '🕉️', text: 'Watch & Listen...' },
            'demo': { icon: '🕉️', text: 'Watch & Listen' },
            'practice': { icon: '🎤', text: 'Your turn!' },
            'response': { icon: '🎤', text: 'Your turn!' },
            'selfPractice': { icon: '🎵', text: 'Self Practice...' },
            'grading': { icon: '📊', text: 'Analyzing...' },
            'complete': { icon: '✅', text: 'Complete!' }
        };
        
        const info = states[state] || states['idle'];
        statusEl.innerHTML = `
            <div class="status-indicator">${info.icon}</div>
            <div class="status-text">${info.text}</div>
        `;
        
        const feedbackEl = document.getElementById('live-feedback');
        if (feedbackEl) {
            const showFeedback = state === 'practice';
            feedbackEl.classList.toggle('active', showFeedback);
        }
    }
    
    onSwarPlayed(event, index, total) {
        const currentSwarEl = document.getElementById('current-swar');
        if (!event) {
            if (currentSwarEl) currentSwarEl.textContent = '-';
            document.querySelector('.swar-subcell.active')?.classList.remove('active');
            return;
        }
        if (currentSwarEl) {
            const swarInfo = this.exerciseManager.getSwarInfo(event.swar) || {};
            currentSwarEl.textContent = swarInfo.hindi || event.swar || '-';
            currentSwarEl.className = 'current-swar pulse';
            setTimeout(() => currentSwarEl.classList.remove('pulse'), 200);
        }
        
        const allSubcells = document.querySelectorAll('.swar-subcell[data-swar-idx]');
        allSubcells.forEach(cell => {
            const idx = parseInt(cell.dataset.swarIdx);
            if (cell.classList.contains('rest')) return;
            cell.classList.remove('active', 'done', 'upcoming');
            if (idx < index) cell.classList.add('done');
            else if (idx === index) cell.classList.add('active');
            else cell.classList.add('upcoming');
        });
        
        const currentBeatCol = Math.floor(this.selectedExercise.compiledScore
            ? event.beatIndex : index / this.currentSubdivision);
        const beatColumns = document.querySelectorAll('.beat-column');
        beatColumns.forEach((col, i) => {
            col.classList.toggle('current', i === currentBeatCol);
        });
        
        const activeCol = beatColumns[currentBeatCol];
        if (activeCol) {
            activeCol.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
        
        const progressEl = document.getElementById('swar-progress');
        if (progressEl) {
            const pct = ((index + 1) / total) * 100;
            progressEl.style.width = pct + '%';
        }
    }
    
    onBeatPlayed(beatIndex, swarIndex) {
        const beatColumns = document.querySelectorAll('.beat-column');
        beatColumns.forEach((col, i) => {
            col.classList.toggle('current', i === beatIndex);
        });
        if (this.selectedExercise?.compiledScore) {
            beatColumns[beatIndex]?.scrollIntoView({ inline: 'center', block: 'nearest' });
        }
    }
    
    onGrade(grade) {
        const feedbackEl = document.getElementById('live-feedback');
        if (feedbackEl && !feedbackEl.classList.contains('active')) {
            feedbackEl.classList.add('active');
        }
        
        const detectedEl = document.getElementById('detected-swar');
        if (detectedEl) {
            const swarInfo = this.exerciseManager.getSwarInfo(grade.detectedSwar) || {};
            detectedEl.textContent = swarInfo.hindi || grade.detectedSwar;
            detectedEl.className = 'detected-swar ' + (grade.isCorrectSwar ? 'correct' : 'incorrect');
        }
        
        // Update pitch indicator
        const markerEl = document.getElementById('pitch-marker');
        if (markerEl) {
            // Map cents error (-50 to +50) to position (0% to 100%)
            const position = 50 + (grade.centsError / 100) * 50;
            markerEl.style.left = Math.max(0, Math.min(100, position)) + '%';
            markerEl.className = 'pitch-marker ' + (grade.isInTune ? 'in-tune' : 'out-tune');
        }
    }
    
    // ============================================
    // SESSION REPORT
    // ============================================
    
    onReport(report) {
        this.currentReport = report;
        this.showReportView(report);
    }
    
    showReportView(report) {
        const container = document.getElementById('robot-riyaaz-content');
        const exercise = this.selectedExercise;
        
        const getScoreClass = (score) => {
            if (score >= 90) return 'excellent';
            if (score >= 70) return 'good';
            if (score >= 50) return 'fair';
            return 'needs-work';
        };
        
        let html = `
            <div class="session-report">
                <div class="report-header">
                    <h2>📊 Practice Report</h2>
                    <p>${exercise.title}</p>
                </div>
                
                <div class="overall-score ${getScoreClass(report.scores.overall)}">
                    <div class="score-circle">
                        <span class="score-value">${report.scores.overall}</span>
                        <span class="score-label">Overall</span>
                    </div>
                </div>
                
                <div class="score-breakdown">
                    <div class="score-item">
                        <span class="score-name">Pitch Accuracy</span>
                        <div class="score-bar">
                            <div class="score-fill ${getScoreClass(report.scores.pitch)}" 
                                 style="width: ${report.scores.pitch}%"></div>
                        </div>
                        <span class="score-percent">${report.scores.pitch}%</span>
                    </div>
                    <div class="score-item">
                        <span class="score-name">Tuning (Cents)</span>
                        <div class="score-bar">
                            <div class="score-fill ${getScoreClass(report.scores.tuning)}" 
                                 style="width: ${report.scores.tuning}%"></div>
                        </div>
                        <span class="score-percent">${report.scores.tuning}%</span>
                    </div>
                    <div class="score-item">
                        <span class="score-name">Rhythm</span>
                        <div class="score-bar">
                            <div class="score-fill ${getScoreClass(report.scores.rhythm)}" 
                                 style="width: ${report.scores.rhythm}%"></div>
                        </div>
                        <span class="score-percent">${report.scores.rhythm}%</span>
                    </div>
                    <div class="score-item">
                        <span class="score-name">Completion</span>
                        <div class="score-bar">
                            <div class="score-fill ${getScoreClass(report.scores.completion)}" 
                                 style="width: ${report.scores.completion}%"></div>
                        </div>
                        <span class="score-percent">${report.scores.completion}%</span>
                    </div>
                </div>
                
                <div class="recommendation">
                    <h3>💡 Recommendation</h3>
                    <p>${report.recommendation}</p>
                </div>
                
                ${report.mistakes.length > 0 ? `
                <div class="mistakes-section">
                    <h3>⚠️ Areas to Improve</h3>
                    <div class="mistakes-list">
                        ${report.mistakes.slice(0, 5).map(m => `
                            <div class="mistake-item">
                                <span class="mistake-expected">Expected: ${m.expectedSwar}</span>
                                <span class="mistake-detected">Sang: ${m.detectedSwar}</span>
                                ${!m.isInTune ? `<span class="mistake-cents">${m.centsError > 0 ? '+' : ''}${m.centsError}¢</span>` : ''}
                                ${!m.isOnTime ? `<span class="mistake-timing">${m.timingErrorMs > 0 ? 'Late' : 'Early'}</span>` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>
                ` : ''}
                
                <div class="report-actions">
                    <button class="btn-retry" onclick="robotUI.startSession()">
                        🔄 Practice Again
                    </button>
                    <button class="btn-back" onclick="robotUI.renderExerciseBrowser()">
                        ← Back to Exercises
                    </button>
                </div>
            </div>
        `;
        
        container.innerHTML = html;
        this.currentView = 'report';
    }
}

// Export
window.RobotRiyaazUI = RobotRiyaazUI;
