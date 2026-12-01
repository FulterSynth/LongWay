// ===== DAW_MUSIC.JS — Локальна DAW (KovelDAW 98), синтезатор, експорт у .WAV та SoundKovel (v9.1.0) =====

export const DAW_STEPS = 16;
export const DAW_ROWS = [
    { id: "kick",  label: "🥁 Kick",  color: "#d32f2f" },
    { id: "snare", label: "🪘 Snare", color: "#f57c00" },
    { id: "hat",   label: "🎩 Hat",   color: "#fbc02d" },
    { id: "lead",  label: "🎹 Synth", color: "#1976d2" },
    { id: "bass",  label: "🎸 Bass",  color: "#388e3c" }
];

const LEAD_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33]; // C5 major pentatonic
const BASS_NOTES = [130.81, 130.81, 146.83, 164.81, 196.0, 164.81, 146.83, 130.81]; // C3 bassline

export function createDefaultPattern() {
    return {
        bpm: 118,
        kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
        snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,1],
        lead:  [1,0,0,1, 0,0,1,0, 0,1,0,0, 1,0,0,0],
        bass:  [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0]
    };
}

export const STARTER_MUSIC_TRACKS = [
    {
        id: "starter_kovel_98",
        title: "Kovel Night 98 (Demo)",
        author: "DJ_Kovel98",
        likes: 5,
        createdAt: 1763200000000,
        pattern: createDefaultPattern()
    },
    {
        id: "starter_promzona_beat",
        title: "Промзона Індастріал",
        author: "Zavod_Beats",
        likes: 3,
        createdAt: 1763210000000,
        pattern: {
            bpm: 128,
            kick:  [1,0,0,1, 0,0,1,0, 1,0,0,1, 0,1,0,0],
            snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
            hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
            lead:  [0,0,1,0, 0,1,0,0, 1,0,0,1, 0,0,1,0],
            bass:  [1,0,1,0, 0,0,1,0, 1,0,1,0, 0,1,0,0]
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

export function triggerStepSound(pattern, stepIdx) {
    const ctx = getAudioContext();
    if (!ctx || !pattern) return;
    const now = ctx.currentTime;

    if (pattern.kick && pattern.kick[stepIdx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.15);
    }
    if (pattern.snare && pattern.snare[stepIdx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.08);
        g.gain.setValueAtTime(0.22, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.11);
    }
    if (pattern.hat && pattern.hat[stepIdx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(2400 + (stepIdx % 2) * 500, now);
        g.gain.setValueAtTime(0.05, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.04);
    }
    if (pattern.lead && pattern.lead[stepIdx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        const note = LEAD_NOTES[stepIdx % LEAD_NOTES.length];
        osc.frequency.setValueAtTime(note, now);
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.17);
    }
    if (pattern.bass && pattern.bass[stepIdx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "square";
        const note = BASS_NOTES[stepIdx % BASS_NOTES.length];
        osc.frequency.setValueAtTime(note, now);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.19);
    }
}

export function stopPlayback() {
    if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
    }
    currentStep = -1;
    activePlayId = null;
}

export function isPlayingId(id) {
    return activePlayId === id && playTimer !== null;
}

export function getActivePlayStep() {
    return currentStep;
}

export function startPatternPlayback(id, pattern, onStep = null) {
    stopPlayback();
    const bpm = Math.max(70, Math.min(180, Number(pattern?.bpm) || 118));
    const stepMs = Math.round((60000 / bpm) / 4);
    activePlayId = id;
    currentStep = 0;
    triggerStepSound(pattern, 0);
    if (onStep) onStep(0);
    playTimer = setInterval(() => {
        currentStep = (currentStep + 1) % DAW_STEPS;
        triggerStepSound(pattern, currentStep);
        if (onStep) onStep(currentStep);
    }, stepMs);
}

// Чистий генератор справжнього .WAV аудіо-файлу (PCM 16-bit mono 22050 Hz, 2 лупи)
export function renderPatternToWavBytes(pattern, loops = 2) {
    const sampleRate = 22050;
    const bpm = Math.max(70, Math.min(180, Number(pattern?.bpm) || 118));
    const stepDur = (60 / bpm) / 4;
    const totalSteps = DAW_STEPS * Math.max(1, loops);
    const totalSamples = Math.floor(totalSteps * stepDur * sampleRate);
    const pcm = new Float32Array(totalSamples);

    for (let s = 0; s < totalSteps; s++) {
        const idx = s % DAW_STEPS;
        const startSample = Math.floor(s * stepDur * sampleRate);

        if (pattern.kick && pattern.kick[idx]) {
            const len = Math.floor(0.14 * sampleRate);
            for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                const t = i / sampleRate;
                const freq = 140 * Math.exp(-t * 14) + 42;
                const env = Math.exp(-t * 22);
                pcm[startSample + i] += Math.sin(2 * Math.PI * freq * t) * 0.45 * env;
            }
        }
        if (pattern.snare && pattern.snare[idx]) {
            const len = Math.floor(0.10 * sampleRate);
            for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                const t = i / sampleRate;
                const env = Math.exp(-t * 28);
                const noise = (((i * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                pcm[startSample + i] += (noise * 0.25 + Math.sin(2 * Math.PI * 185 * t) * 0.18) * env;
            }
        }
        if (pattern.hat && pattern.hat[idx]) {
            const len = Math.floor(0.04 * sampleRate);
            for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                const t = i / sampleRate;
                const env = Math.exp(-t * 65);
                const noise = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                pcm[startSample + i] += noise * 0.12 * env;
            }
        }
        if (pattern.lead && pattern.lead[idx]) {
            const freq = LEAD_NOTES[idx % LEAD_NOTES.length];
            const len = Math.floor(0.16 * sampleRate);
            for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                const t = i / sampleRate;
                const env = Math.exp(-t * 12);
                const saw = 2 * ((t * freq) - Math.floor(0.5 + t * freq));
                pcm[startSample + i] += saw * 0.16 * env;
            }
        }
        if (pattern.bass && pattern.bass[idx]) {
            const freq = BASS_NOTES[idx % BASS_NOTES.length];
            const len = Math.floor(0.18 * sampleRate);
            for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                const t = i / sampleRate;
                const env = Math.exp(-t * 10);
                const sq = Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1;
                pcm[startSample + i] += sq * 0.16 * env;
            }
        }
    }

    const buffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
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
