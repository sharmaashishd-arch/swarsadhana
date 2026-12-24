importScripts('yin-pitch.js', 'music-constants.js', 'song-decomposer.js');

self.onmessage = ({ data: { samples, sampleRate } }) => {
    const track = SongDecomposer.trackRecordingPitch(samples, sampleRate,
        value => self.postMessage({ type: 'progress', value }));
    const candidates = SongDecomposer.suggestRecordingSa(track);
    self.postMessage({ type: 'result', track, candidates }, [track.hz.buffer]);
};
