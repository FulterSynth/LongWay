// ===== DAW_MUSIC.JS — FL Studio–стиль KovelDAW 98: Інструменти, Piano Roll, Проєкти (.kdaw), Рендер .WAV (v9.3.0) =====

export const DAW_STEPS = 16;

export const DAW_INSTRUMENTS = [
    {
        id: "piano",
        name: "🎹 Піаніно / Synth",
        wave: "triangle",
        color: "#2e7d32",
        notes: [
            { label: "C5", freq: 523.25 },
            { label: "B4", freq: 493.88 },
            { label: "A4", freq: 440.00 },
            { label: "G4", freq: 392.00 },
            { label: "F4", freq: 349.23 },
            { label: "E4", freq: 329.63 },
            { label: "D4", freq: 293.66 },
            { label: "C4", freq: 261.63 }
        ]
    },
    {
        id: "bass",
        name: "🎸 Sub / Acid Bass",
        wave: "sawtooth",
        color: "#1565c0",
        notes: [
            { label: "C4", freq: 261.63 },
            { label: "A3", freq: 220.00 },
            { label: "G3", freq: 196.00 },
            { label: "F3", freq: 174.61 },
            { label: "E3", freq: 164.81 },
            { label: "D3", freq: 146.83 },
            { label: "C3", freq: 130.81 },
            { label: "A2", freq: 110.00 }
        ]
    },
    {
        id: "pad",
        name: "🔔 Retro Organ / Pad",
        wave: "square",
        color: "#6a1b9a",
        notes: [
            { label: "E5", freq: 659.25 },
            { label: "D5", freq: 587.33 },
            { label: "C5", freq: 523.25 },
            { label: "A4", freq: 440.00 },
            { label: "G4", freq: 392.00 },
            { label: "E4", freq: 329.63 },
            { label: "D4", freq: 293.66 },
            { label: "C4", freq: 261.63 }
        ]
    },
    {
        id: "drums",
        name: "🥁 Ударні (Drum Kit)",
        wave: "drums",
        color: "#c62828",
        notes: [
            { label: "🎩 Hat",   drum: "hat" },
            { label: "👏 Clap",  drum: "clap" },
            { label: "🪘 Snare", drum: "snare" },
            { label: "🥁 Kick",  drum: "kick" }
        ]
    }
];

export function getInstrumentDef(typeId) {
    return DAW_INSTRUMENTS.find(i => i.id === typeId) || DAW_INSTRUMENTS[0];
}

// Порожній проєкт при запуску DAW (як у чистому FL Studio!)
export function createEmptyDawProject() {
    return {
        version: 2,
        title: "Новий проєкт",
        bpm: 120,
        steps: DAW_STEPS,
        channels: [] // { id, type, name, volume, muted, grid: { rowIdx: [0..15] } }
    };
}

export function createDawChannel(typeId) {
    const def = getInstrumentDef(typeId);
    const grid = {};
    def.notes.forEach((_, idx) => { grid[idx] = new Array(DAW_STEPS).fill(0); });
    return {
        id: "ch_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        type: def.id,
        name: def.name,
        volume: 0.85,
        muted: false,
        grid
    };
}

// Конвертація старого формату патернів (v9.1.0) у v2 проєкт для сумісності SoundKovel
export function normalizeToDawProject(input) {
    if (!input) return createEmptyDawProject();
    if (Array.isArray(input.channels)) return input;
    // Legacy pattern { bpm, kick, snare, hat, lead, bass }
    const proj = createEmptyDawProject();
    proj.bpm = Number(input.bpm) || 118;
    const drumCh = createDawChannel("drums");
    if (input.hat) drumCh.grid[0] = [...input.hat];
    if (input.snare) drumCh.grid[2] = [...input.snare];
    if (input.kick) drumCh.grid[3] = [...input.kick];
    proj.channels.push(drumCh);
    if (input.lead) {
        const pCh = createDawChannel("piano");
        input.lead.forEach((v, s) => { if (v) pCh.grid[s % 5][s] = 1; });
        proj.channels.push(pCh);
    }
    if (input.bass) {
        const bCh = createDawChannel("bass");
        input.bass.forEach((v, s) => { if (v) bCh.grid[6][s] = 1; });
        proj.channels.push(bCh);
    }
    return proj;
}

export const STARTER_MUSIC_TRACKS = [
    {
        id: "starter_kovel_98",
        title: "Kovel Night 98 (Demo)",
        author: "DJ_Kovel98",
        likes: 5,
        createdAt: 1763200000000,
        pattern: {
            version: 2,
            bpm: 118,
            steps: 16,
            channels: [
                { id: "d1", type: "drums", name: "🥁 Ударні", volume: 0.9, muted: false, grid: {
                    0: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,1],
                    1: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
                    2: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
                    3: [1,0,0,0,1,0,0,0,1,0,0,0,1,0,1,0]
                }},
                { id: "p1", type: "piano", name: "🎹 Піаніно", volume: 0.75, muted: false, grid: {
                    0: [0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
                    2: [0,0,1,0,0,0,0,0,0,0,1,0,0,0,0,0],
                    3: [0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,0],
                    5: [1,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0],
                    7: [0,0,0,0,1,0,0,0,0,0,0,0,0,0,1,0]
                }}
            ]
        }
    }
];

let audioCtx = null;
let playTimer = null;
let currentStep = -1;
let activePlayId = null;

function getAudioContext() {
    if (!audioCtx && typeof window !== "undefined") {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

export function previewInstrumentNote(typeId, rowIdx, volume = 0.8) {
    const ctx = getAudioContext();
    if (!ctx) return;
    const def = getInstrumentDef(typeId);
    const note = def.notes[rowIdx];
    if (!note) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, Number(volume) || 0.8));

    if (def.wave === "drums") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        if (note.drum === "kick") {
            osc.type = "sine";
            osc.frequency.setValueAtTime(150, now);
            osc.frequency.exponentialRampToValueAtTime(40, now + 0.13);
            g.gain.setValueAtTime(0.35 * vol, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.16);
        } else if (note.drum === "snare") {
            osc.type = "triangle";
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.exponentialRampToValueAtTime(85, now + 0.09);
            g.gain.setValueAtTime(0.24 * vol, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.12);
        } else if (note.drum === "clap") {
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(620, now);
            osc.frequency.exponentialRampToValueAtTime(280, now + 0.07);
            g.gain.setValueAtTime(0.16 * vol, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.10);
        } else {
            osc.type = "square";
            osc.frequency.setValueAtTime(2600, now);
            g.gain.setValueAtTime(0.06 * vol, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(now); osc.stop(now + 0.045);
        }
        return;
    }

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = def.wave;
    osc.frequency.setValueAtTime(note.freq, now);
    const dur = def.id === "pad" ? 0.30 : (def.id === "bass" ? 0.22 : 0.18);
    const amp = def.id === "pad" ? 0.08 : (def.id === "bass" ? 0.14 : 0.18);
    g.gain.setValueAtTime(amp * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(now); osc.stop(now + dur + 0.02);
}

export function triggerProjectStep(project, stepIdx) {
    const proj = normalizeToDawProject(project);
    (proj.channels || []).forEach(ch => {
        if (ch.muted || !ch.grid) return;
        Object.entries(ch.grid).forEach(([rowKey, arr]) => {
            if (Array.isArray(arr) && arr[stepIdx]) {
                previewInstrumentNote(ch.type, Number(rowKey), ch.volume);
            }
        });
    });
}

export function stopPlayback() {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    currentStep = -1;
    activePlayId = null;
}

export function isPlayingId(id) {
    return activePlayId === id && playTimer !== null;
}

export function getActivePlayStep() {
    return currentStep;
}

export function startPatternPlayback(id, project, onStep = null) {
    stopPlayback();
    const proj = normalizeToDawProject(project);
    const bpm = Math.max(70, Math.min(180, Number(proj.bpm) || 120));
    const stepMs = Math.round((60000 / bpm) / 4);
    activePlayId = id;
    currentStep = 0;
    triggerProjectStep(proj, 0);
    if (onStep) onStep(0);
    playTimer = setInterval(() => {
        currentStep = (currentStep + 1) % DAW_STEPS;
        triggerProjectStep(proj, currentStep);
        if (onStep) onStep(currentStep);
    }, stepMs);
}

// Багатоканальний рендер проєкту у справжній .WAV файл (PCM 16-bit mono 22050 Hz)
export function renderPatternToWavBytes(project, loops = 2) {
    const proj = normalizeToDawProject(project);
    const sampleRate = 22050;
    const bpm = Math.max(70, Math.min(180, Number(proj.bpm) || 120));
    const stepDur = (60 / bpm) / 4;
    const totalSteps = DAW_STEPS * Math.max(1, loops);
    const totalSamples = Math.floor(totalSteps * stepDur * sampleRate);
    const pcm = new Float32Array(totalSamples);

    for (let s = 0; s < totalSteps; s++) {
        const idx = s % DAW_STEPS;
        const startSample = Math.floor(s * stepDur * sampleRate);

        (proj.channels || []).forEach(ch => {
            if (ch.muted || !ch.grid) return;
            const def = getInstrumentDef(ch.type);
            const vol = Math.max(0.05, Math.min(1, Number(ch.volume) || 0.8));

            Object.entries(ch.grid).forEach(([rowKey, arr]) => {
                if (!Array.isArray(arr) || !arr[idx]) return;
                const note = def.notes[Number(rowKey)];
                if (!note) return;

                if (def.wave === "drums") {
                    if (note.drum === "kick") {
                        const len = Math.floor(0.14 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const f = 140 * Math.exp(-t * 14) + 42;
                            pcm[startSample + i] += Math.sin(2 * Math.PI * f * t) * 0.42 * vol * Math.exp(-t * 22);
                        }
                    } else if (note.drum === "snare") {
                        const len = Math.floor(0.10 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const n = (((i * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += (n * 0.24 + Math.sin(2 * Math.PI * 190 * t) * 0.16) * vol * Math.exp(-t * 26);
                        }
                    } else if (note.drum === "clap") {
                        const len = Math.floor(0.08 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const n = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += n * 0.22 * vol * Math.exp(-t * 32);
                        }
                    } else {
                        const len = Math.floor(0.04 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const n = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += n * 0.11 * vol * Math.exp(-t * 60);
                        }
                    }
                } else {
                    const dur = def.id === "pad" ? 0.28 : (def.id === "bass" ? 0.20 : 0.18);
                    const len = Math.floor(dur * sampleRate);
                    const freq = note.freq;
                    for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                        const t = i / sampleRate;
                        const env = Math.exp(-t * (def.id === "pad" ? 7 : 12));
                        let sample = 0;
                        if (def.wave === "sawtooth") sample = 2 * ((t * freq) - Math.floor(0.5 + t * freq));
                        else if (def.wave === "square") sample = Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1;
                        else sample = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * t));
                        pcm[startSample + i] += sample * 0.18 * vol * env;
                    }
                }
            });
        });
    }

    const buffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, totalSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
        const s = Math.max(-1, Math.min(1, pcm[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
    }
    return new Uint8Array(buffer);
}

export function downloadBlobFile(filename, blob) {
    if (typeof document === "undefined" || typeof URL === "undefined") return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 100);
}
