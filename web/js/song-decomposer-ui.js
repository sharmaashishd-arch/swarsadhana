import './song-decomposer.js';

export async function loadSongDecomposer(panel) {
    const response = await fetch(new URL('../decomposer.html', import.meta.url));
    if (!response.ok) throw new Error('The decomposer page could not load.');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    const workspace = page.querySelector('.score-workspace');
    if (!workspace) throw new Error('The decomposer workspace is missing.');
    const title = document.createElement('h2');
    title.className = 'score-title';
    title.textContent = workspace.querySelector('h1').textContent;
    workspace.querySelector('h1').replaceWith(title);
    panel.replaceChildren(...workspace.childNodes);
    setupSongDecomposer(panel);
}

export function setupSongDecomposer(root) {
    const byId = id => root.querySelector('#' + id);
    const form = byId('recording-form');
    const input = byId('recording');
    const status = byId('analysis-status');
    const progress = byId('analysis-progress');
    const player = byId('recording-player');
    const sa = byId('sa');
    const candidates = byId('sa-candidates');
    const taal = byId('score-taal');
    const bpm = byId('score-bpm');
    const sam = byId('sam');
    const notation = byId('notes');
    const pageSize = 30;
    let run = null;
    let mediaUrl = null;
    let track = null;
    let notes = [];
    let currentPage = 0;

    for (const option of Object.values(TAAL_DEFINITIONS)) {
        taal.add(new Option(option.name, option.id));
    }

    function stopJob() {
        run?.worker?.terminate();
        run = null;
        progress.hidden = true;
        byId('cancel').hidden = true;
        byId('analyze').disabled = false;
    }

    function releaseRecording() {
        player.removeAttribute('src');
        player.load();
        player.hidden = true;
        if (mediaUrl) URL.revokeObjectURL(mediaUrl);
        mediaUrl = null;
    }

    function clearResult() {
        track = null;
        byId('review').hidden = true;
        byId('output').hidden = true;
    }

    input.addEventListener('change', () => {
        stopJob();
        releaseRecording();
        clearResult();
        status.textContent = '';
    });

    byId('cancel').addEventListener('click', () => {
        stopJob();
        status.textContent = 'Analysis cancelled.';
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const file = input.files[0];
        if (!file || run) return;
        if (!file.size || file.size > 40 * 1024 * 1024) {
            status.textContent = 'Choose an audio file between 1 byte and 40 MB.';
            return;
        }
        clearResult();
        releaseRecording();
        const job = run = {};
        byId('analyze').disabled = true;
        byId('cancel').hidden = false;
        progress.removeAttribute('value');
        progress.hidden = false;
        status.textContent = 'Decoding recording...';
        try {
            // Decode directly at analysis rate instead of copying a full-rate waveform.
            const decoder = new OfflineAudioContext(1, 1, 12000);
            const audio = await decoder.decodeAudioData(await file.arrayBuffer());
            if (run !== job) return;
            const wholeDuration = audio.duration;
            const length = Math.min(audio.length, Number(byId('excerpt').value) * audio.sampleRate);
            const samples = audio.getChannelData(0).slice(0, length);
            if (audio.numberOfChannels > 1) {
                const channel = audio.getChannelData(1);
                for (let i = 0; i < length; i++) samples[i] = (samples[i] + channel[i]) / 2;
            }
            mediaUrl = URL.createObjectURL(file);
            player.src = mediaUrl;
            player.hidden = false;
            const worker = job.worker = new Worker(new URL('song-decomposer-worker.js', import.meta.url));
            status.textContent = 'Tracking melody...';
            worker.onerror = () => {
                if (run !== job) return;
                stopJob();
                status.textContent = 'Analysis could not finish. Try a shorter recording.';
            };
            worker.onmessage = ({ data }) => {
                if (run !== job) return;
                if (data.type === 'progress') {
                    progress.value = data.value;
                } else if (data.type === 'result') {
                    stopJob();
                    showResult(data, wholeDuration);
                }
            };
            worker.postMessage({ samples, sampleRate: audio.sampleRate }, [samples.buffer]);
        } catch (_) {
            if (run !== job) return;
            stopJob();
            status.textContent = 'Could not process this recording. Try a WAV, MP3, M4A, or FLAC file.';
        }
    });

    function showResult(data, wholeDuration) {
        track = data.track;
        candidates.replaceChildren(new Option('Choose an estimate', ''));
        for (const candidate of data.candidates) {
            const hz = candidate.hz.toFixed(2);
            candidates.add(new Option(hz + ' Hz', hz));
        }
        sa.value = candidates.options[1]?.value ?? '';
        candidates.value = sa.value;
        sam.max = Math.floor(track.duration * 100) / 100;
        if (sam.valueAsNumber > track.duration) sam.value = '';
        byId('review').hidden = false;
        byId('output').hidden = false;
        status.textContent = data.candidates.length
            ? (wholeDuration > track.duration + 0.02 ? `Draft: first ${track.duration.toFixed(0)} seconds.`
                : `Draft: ${track.duration.toFixed(1)} seconds analyzed.`)
            : 'No sustained pitch found.';
        redraw();
    }

    function settings() {
        return { saHz: sa.validity.valid ? sa.valueAsNumber : NaN, taal: TAAL_DEFINITIONS[taal.value],
            bpm: bpm.validity.valid ? bpm.valueAsNumber : NaN,
            samSeconds: sam.validity.valid ? sam.valueAsNumber : NaN };
    }

    function redraw() {
        if (!track) return;
        const { saHz, ...rhythm } = settings();
        notes = SongDecomposer.annotateRecording(track, saHz, rhythm);
        currentPage = 0;
        displayPage();
    }

    function displayPage() {
        const offset = currentPage * pageSize;
        const visible = notes.slice(offset, offset + pageSize);
        notation.replaceChildren(...visible.map(note => {
            const row = document.createElement('tr');
            const start = row.insertCell();
            const seek = document.createElement('button');
            seek.type = 'button';
            seek.className = 'note-time';
            seek.textContent = note.startSeconds.toFixed(2) + ' s';
            seek.addEventListener('click', () => {
                player.currentTime = note.startSeconds;
                player.play().catch(() => { status.textContent = 'Recording playback unavailable.'; });
            });
            start.append(seek);
            for (const value of [note.endSeconds.toFixed(2) + ' s', note.swar, note.beat?.cycle,
                note.beat && [note.beat.matra, ...note.beat.marks].join(' ')]) {
                row.insertCell().textContent = value ?? '';
            }
            return row;
        }));
        byId('note-count').textContent = notes.length
            ? `${offset + 1}-${offset + visible.length} of ${notes.length} swaras`
            : 'No swaras to display.';
        byId('previous').disabled = currentPage === 0;
        byId('next').disabled = offset + pageSize >= notes.length;
        byId('export-score').disabled = !notes.length;
    }

    for (const control of [taal, bpm, sam]) control.addEventListener('input', redraw);
    sa.addEventListener('input', () => {
        candidates.value = sa.value;
        if (candidates.selectedIndex < 0) candidates.selectedIndex = 0;
        redraw();
    });
    candidates.addEventListener('change', () => {
        if (candidates.value) sa.value = candidates.value;
        redraw();
    });
    byId('use-playhead').addEventListener('click', () => {
        sam.value = Math.min(player.currentTime, Number(sam.max)).toFixed(2);
        redraw();
    });
    byId('previous').addEventListener('click', () => { currentPage--; displayPage(); });
    byId('next').addEventListener('click', () => { currentPage++; displayPage(); });
    byId('export-score').addEventListener('click', () => {
        const file = new Blob([SongDecomposer.recordingNotation(notes, settings())], { type: 'text/markdown' });
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'draft-swara-notation.md';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
}
