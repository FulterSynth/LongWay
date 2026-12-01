// ===== DAW_MUSIC.JS — KovelDAW 98 (v10.1.0) =====
// Ультра-легкий аудіорушій Web Audio API з Lookahead Scheduler (нуль затримок на телефоні!),
// єдина модель цілої пісні (тактова шкала 1..16 тактів), 12 інструментів,
// повна зворотна сумісність із v1/v2/v3 проєктами (.kdaw) та SoundKovel, стерео-рендер .WAV.

export const DAW_STEPS = 16;

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function getPianoRows(minMidi = 48, maxMidi = 71) {
    const rows = [];
    for (let midi = maxMidi; midi >= minMidi; midi--) {
        const name = NOTE_NAMES[midi % 12];
        const oct = Math.floor(midi / 12) - 1;
        rows.push({
            midi,
            label: `${name}${oct}`,
            isBlack: name.includes("#")
        });
    }
    return rows;
}

export function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToLabel(midi) {
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const oct = Math.floor(midi / 12) - 1;
    return `${name}${oct}`;
}

export const FPC_DRUM_ROWS = [
    { midi: 67, label: "💥 Crash", drum: "crash" },
    { midi: 66, label: "🎩 O-Hat", drum: "openhat" },
    { midi: 65, label: "🎩 C-Hat", drum: "hat" },
    { midi: 64, label: "🪵 Rim",   drum: "rim" },
    { midi: 63, label: "👏 Clap",  drum: "clap" },
    { midi: 62, label: "🪘 Snare", drum: "snare" },
    { midi: 61, label: "🥁 Tom",   drum: "tom" },
    { midi: 60, label: "🥁 Kick",  drum: "kick" }
];

export const DAW_INSTRUMENTS = [
    {
        id: "piano",
        name: "Піаніно (FL Keys)",
        short: "Піаніно",
        icon: "🎹",
        category: "Synth",
        wave: "triangle",
        color: "#43a047",
        defaultMidi: 60,
        defaultOctave: "mid",
        tone: 4200,
        notes: [
            { label: "C5", midi: 72 }, { label: "B4", midi: 71 }, { label: "A4", midi: 69 }, { label: "G4", midi: 67 },
            { label: "F4", midi: 65 }, { label: "E4", midi: 64 }, { label: "D4", midi: 62 }, { label: "C4", midi: 60 }
        ]
    },
    {
        id: "lead3x",
        name: "Синт Lead (3xOsc)",
        short: "Lead 3x",
        icon: "⚡",
        category: "Synth",
        wave: "sawtooth",
        color: "#fb8c00",
        defaultMidi: 64,
        defaultOctave: "mid",
        tone: 3200,
        notes: [{ label: "C4", midi: 60 }]
    },
    {
        id: "bass808",
        name: "808 Sub Бас",
        short: "808 Бас",
        icon: "🔊",
        category: "Bass",
        wave: "sine",
        color: "#1e88e5",
        defaultMidi: 48,
        defaultOctave: "low",
        tone: 700,
        notes: [
            { label: "C4", midi: 60 }, { label: "A3", midi: 57 }, { label: "G3", midi: 55 }, { label: "F3", midi: 53 },
            { label: "E3", midi: 52 }, { label: "D3", midi: 50 }, { label: "C3", midi: 48 }, { label: "A2", midi: 45 }
        ]
    },
    {
        id: "bass",
        name: "Acid Бас (303)",
        short: "Acid Бас",
        icon: "🎸",
        category: "Bass",
        wave: "sawtooth",
        color: "#1565c0",
        defaultMidi: 48,
        defaultOctave: "low",
        tone: 1500,
        notes: [
            { label: "C4", midi: 60 }, { label: "A3", midi: 57 }, { label: "G3", midi: 55 }, { label: "F3", midi: 53 },
            { label: "E3", midi: 52 }, { label: "D3", midi: 50 }, { label: "C3", midi: 48 }, { label: "A2", midi: 45 }
        ]
    },
    {
        id: "pad",
        name: "Теплий Pad",
        short: "Pad",
        icon: "🌌",
        category: "Synth",
        wave: "sawtooth",
        color: "#8e24aa",
        defaultMidi: 60,
        defaultOctave: "mid",
        tone: 1900,
        notes: [
            { label: "E5", midi: 76 }, { label: "D5", midi: 74 }, { label: "C5", midi: 72 }, { label: "A4", midi: 69 },
            { label: "G4", midi: 67 }, { label: "E4", midi: 64 }, { label: "D4", midi: 62 }, { label: "C4", midi: 60 }
        ]
    },
    {
        id: "pluck",
        name: "Pluck / Дзвіночок",
        short: "Pluck",
        icon: "✨",
        category: "Synth",
        wave: "triangle",
        color: "#00acc1",
        defaultMidi: 67,
        defaultOctave: "high",
        tone: 5200,
        notes: [{ label: "C5", midi: 72 }]
    },
    {
        id: "chiptune",
        name: "8-Bit Ретро 98",
        short: "8-Bit",
        icon: "👾",
        category: "Synth",
        wave: "square",
        color: "#d81b60",
        defaultMidi: 67,
        defaultOctave: "mid",
        tone: 6000,
        notes: [{ label: "C5", midi: 72 }]
    },
    {
        id: "kick",
        name: "Kick (Бочка 808)",
        short: "Kick",
        icon: "🥁",
        category: "Drums",
        wave: "oneshot",
        drumType: "kick",
        color: "#e53935",
        defaultMidi: 60,
        tone: 4000,
        notes: [{ label: "🥁 Kick", drum: "kick", midi: 60 }]
    },
    {
        id: "snare",
        name: "Snare (Малий)",
        short: "Snare",
        icon: "🪘",
        category: "Drums",
        wave: "oneshot",
        drumType: "snare",
        color: "#f4511e",
        defaultMidi: 60,
        tone: 6500,
        notes: [{ label: "🪘 Snare", drum: "snare", midi: 60 }]
    },
    {
        id: "clap",
        name: "Clap (Клеп 808)",
        short: "Clap",
        icon: "👏",
        category: "Drums",
        wave: "oneshot",
        drumType: "clap",
        color: "#fb8c00",
        defaultMidi: 60,
        tone: 5500,
        notes: [{ label: "👏 Clap", drum: "clap", midi: 60 }]
    },
    {
        id: "hihat",
        name: "Hi-Hat (Хет)",
        short: "Hi-Hat",
        icon: "🎩",
        category: "Drums",
        wave: "oneshot",
        drumType: "hat",
        color: "#fbc02d",
        defaultMidi: 60,
        tone: 9500,
        notes: [{ label: "🎩 Hat", drum: "hat", midi: 60 }]
    },
    {
        id: "drums",
        name: "Drum Kit (8 ударних)",
        short: "Drum Kit",
        icon: "🥁",
        category: "Drums",
        wave: "drums",
        color: "#c62828",
        defaultMidi: 60,
        tone: 8000,
        notes: [
            { label: "🎩 Hat",   drum: "hat",   midi: 65 },
            { label: "👏 Clap",  drum: "clap",  midi: 63 },
            { label: "🪘 Snare", drum: "snare", midi: 62 },
            { label: "🥁 Kick",  drum: "kick",  midi: 60 }
        ]
    }
];

export function getInstrumentDef(typeId) {
    return DAW_INSTRUMENTS.find(i => i.id === typeId) || DAW_INSTRUMENTS[0];
}

let noteSeqCounter = 1;
export function makeNoteId() {
    return "n" + (noteSeqCounter++) + "_" + Math.floor(Math.random() * 999);
}

export function createDawChannel(typeId) {
    const def = getInstrumentDef(typeId);
    return {
        id: "ch_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 10000),
        type: def.id,
        name: def.short || def.name,
        color: def.color,
        volume: 0.85,
        muted: false,
        solo: false,
        tone: def.tone || 4200,
        notes: [] // [{ id, step, midi, len, vel }]
    };
}

// Порожня пісня v4 (2 такти = 32 кроки зі старту, легко розширюється до 16 тактів)
export function createEmptyDawProject() {
    return {
        version: 4,
        title: "Новий трек",
        bpm: 124,
        bars: 2,
        metronome: false,
        masterVolume: 0.85,
        channels: []
    };
}

// Автоматична конвертація v1 / v2 / v3 -> v4 (єдина пісня)
export function normalizeToDawProject(input) {
    if (!input) return createEmptyDawProject();

    // Вже v4
    if (input.version === 4 && Array.isArray(input.channels)) {
        const bars = Math.max(1, Math.min(16, Number(input.bars) || 2));
        input.bars = bars;
        input.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 124));
        if (typeof input.masterVolume !== "number") input.masterVolume = 0.85;
        input.channels.forEach(ch => {
            if (!Array.isArray(ch.notes)) ch.notes = [];
            ch.notes.forEach(n => {
                if (!n.id) n.id = makeNoteId();
                if (!n.len || n.len < 1) n.len = 1;
                if (typeof n.vel !== "number") n.vel = 0.85;
            });
        });
        return input;
    }

    // Legacy v3 (patterns + playlist)
    if (input.version === 3 && Array.isArray(input.patterns) && Array.isArray(input.channels)) {
        const proj = createEmptyDawProject();
        proj.title = input.title || "Імпортований трек";
        proj.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 124));
        proj.masterVolume = input.mixer?.masterVolume ?? 0.85;

        // Збираємо такти з Playlist або беремо активний патерн на 2 такти
        const barPatterns = [];
        let maxBar = 0;
        (input.playlist?.tracks || []).forEach(tr => {
            if (tr.muted || !tr.clips) return;
            Object.keys(tr.clips).forEach(k => {
                const b = Number(k);
                if (!isNaN(b) && tr.clips[k] && b + 1 > maxBar) maxBar = b + 1;
            });
        });

        if (maxBar > 0) {
            proj.bars = Math.min(16, maxBar);
            for (let b = 0; b < proj.bars; b++) {
                const pats = [];
                (input.playlist.tracks || []).forEach(tr => {
                    if (tr.muted || !tr.clips) return;
                    const pObj = input.patterns.find(p => p.id === tr.clips[b]);
                    if (pObj) pats.push(pObj);
                });
                barPatterns.push(pats);
            }
        } else {
            const cur = input.patterns.find(p => p.id === input.activePatternId) || input.patterns[0];
            const patBars = Math.max(1, Math.ceil((cur?.stepsCount || 16) / 16));
            proj.bars = Math.min(16, Math.max(1, patBars));
            for (let b = 0; b < proj.bars; b++) barPatterns.push(cur ? [cur] : []);
        }

        input.channels.forEach(oldCh => {
            const def = getInstrumentDef(oldCh.type);
            const ch = createDawChannel(def.id);
            ch.id = oldCh.id || ch.id;
            ch.name = oldCh.name || def.short;
            ch.color = oldCh.color || def.color;
            ch.volume = typeof oldCh.volume === "number" ? oldCh.volume : 0.85;
            ch.muted = Boolean(oldCh.muted);
            ch.solo = Boolean(oldCh.solo);

            barPatterns.forEach((pats, barIdx) => {
                const stepOffset = barIdx * 16;
                pats.forEach(pat => {
                    const cData = pat.data?.[oldCh.id];
                    if (!cData) return;
                    if (Array.isArray(cData.notes) && cData.notes.length) {
                        cData.notes.forEach(n => {
                            if (n.step < 16) {
                                ch.notes.push({ id: makeNoteId(), step: stepOffset + n.step, midi: n.midi, len: n.len || 1, vel: n.vel ?? 0.85 });
                            }
                        });
                    } else if (Array.isArray(cData.steps)) {
                        cData.steps.slice(0, 16).forEach((v, s) => {
                            if (v) ch.notes.push({ id: makeNoteId(), step: stepOffset + s, midi: def.defaultMidi || 60, len: 1, vel: 0.88 });
                        });
                    }
                });
            });
            proj.channels.push(ch);
        });
        return proj;
    }

    // Legacy v2 ({ version: 2, channels: [{ grid }] })
    if (Array.isArray(input.channels)) {
        const proj = createEmptyDawProject();
        proj.title = input.title || "Трек v2";
        proj.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 120));
        proj.bars = 1;
        input.channels.forEach(oldCh => {
            const def = getInstrumentDef(oldCh.type);
            const ch = createDawChannel(def.id);
            ch.name = oldCh.name || def.short;
            ch.volume = typeof oldCh.volume === "number" ? oldCh.volume : 0.85;
            ch.muted = Boolean(oldCh.muted);
            if (oldCh.grid) {
                Object.entries(oldCh.grid).forEach(([rowKey, arr]) => {
                    if (!Array.isArray(arr)) return;
                    const noteDef = def.notes[Number(rowKey)];
                    const midi = noteDef ? noteDef.midi : (def.defaultMidi || 60);
                    arr.forEach((v, s) => {
                        if (v) ch.notes.push({ id: makeNoteId(), step: s, midi, len: 1, vel: 0.85 });
                    });
                });
            }
            proj.channels.push(ch);
        });
        return proj;
    }

    // Legacy v1 ({ bpm, kick, snare, hat, lead, bass })
    const proj = createEmptyDawProject();
    proj.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 118));
    proj.bars = 1;
    const addLegacy = (type, arr, midi) => {
        if (!Array.isArray(arr)) return;
        const ch = createDawChannel(type);
        arr.forEach((v, s) => { if (v) ch.notes.push({ id: makeNoteId(), step: s, midi, len: 1, vel: 0.85 }); });
        proj.channels.push(ch);
    };
    addLegacy("kick", input.kick, 60);
    addLegacy("snare", input.snare, 60);
    addLegacy("hihat", input.hat, 60);
    addLegacy("piano", input.lead, 67);
    addLegacy("bass", input.bass, 48);
    return proj;
}

// Готові шаблони пісень (одразу на 2–4 такти!)
export function createDawTemplate(templateId) {
    if (templateId === "empty") return createEmptyDawProject();

    const proj = createEmptyDawProject();
    const addNotes = (ch, arr) => {
        arr.forEach(([step, midi, len = 1, vel = 0.85]) => {
            ch.notes.push({ id: makeNoteId(), step, midi, len, vel });
        });
    };

    if (templateId === "trap808") {
        proj.title = "Kovel Trap 808";
        proj.bpm = 138;
        proj.bars = 2;
        const kick = createDawChannel("kick");
        const clap = createDawChannel("clap");
        const hat = createDawChannel("hihat");
        const bass = createDawChannel("bass808");
        const pluck = createDawChannel("pluck");
        proj.channels.push(kick, clap, hat, bass, pluck);

        [0, 7, 10, 16, 23, 26, 29].forEach(s => kick.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.95 }));
        [4, 12, 20, 28].forEach(s => clap.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.9 }));
        for (let s = 0; s < 32; s++) {
            if (s % 2 === 0 || s === 15 || s === 29 || s === 31) {
                hat.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: s % 4 === 0 ? 0.85 : 0.65 });
            }
        }
        addNotes(bass, [
            [0, 48, 4, 0.95], [7, 48, 3, 0.9], [10, 51, 4, 0.9],
            [16, 48, 4, 0.95], [23, 53, 3, 0.9], [26, 55, 4, 0.9], [30, 51, 2, 0.85]
        ]);
        addNotes(pluck, [
            [0, 72, 2], [3, 75, 2], [6, 79, 2], [8, 75, 2], [12, 74, 2], [14, 71, 2],
            [16, 72, 2], [19, 75, 2], [22, 80, 2], [24, 79, 2], [28, 77, 2], [30, 75, 2]
        ]);
        return proj;
    }

    if (templateId === "synthwave98") {
        proj.title = "Synthwave 98";
        proj.bpm = 114;
        proj.bars = 2;
        const kick = createDawChannel("kick");
        const snare = createDawChannel("snare");
        const hat = createDawChannel("hihat");
        const bass = createDawChannel("bass");
        const lead = createDawChannel("lead3x");
        proj.channels.push(kick, snare, hat, bass, lead);

        for (let s = 0; s < 32; s += 4) kick.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.92 });
        [4, 12, 20, 28].forEach(s => snare.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.88 }));
        for (let s = 2; s < 32; s += 4) hat.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.75 });
        const bProg = [57, 57, 53, 53, 48, 48, 55, 55];
        for (let b = 0; b < 8; b++) {
            for (let k = 0; k < 4; k++) {
                bass.notes.push({ id: makeNoteId(), step: b * 4 + k, midi: bProg[b], len: 1, vel: k % 2 === 0 ? 0.88 : 0.7 });
            }
        }
        addNotes(lead, [
            [0, 69, 3], [4, 72, 2], [6, 76, 4], [12, 74, 4],
            [16, 72, 3], [20, 76, 2], [22, 79, 4], [28, 76, 4]
        ]);
        return proj;
    }

    if (templateId === "house") {
        proj.title = "Club House 126";
        proj.bpm = 126;
        proj.bars = 2;
        const kick = createDawChannel("kick");
        const clap = createDawChannel("clap");
        const hat = createDawChannel("hihat");
        const piano = createDawChannel("piano");
        const bass = createDawChannel("bass808");
        proj.channels.push(kick, clap, hat, piano, bass);

        for (let s = 0; s < 32; s += 4) kick.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.95 });
        [4, 12, 20, 28].forEach(s => clap.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.85 }));
        for (let s = 2; s < 32; s += 4) hat.notes.push({ id: makeNoteId(), step: s, midi: 60, len: 1, vel: 0.78 });
        addNotes(piano, [
            [0, 60, 3], [0, 63, 3], [0, 67, 3],
            [6, 62, 2], [6, 65, 2], [6, 69, 2],
            [10, 63, 4], [10, 67, 4], [10, 70, 4],
            [16, 60, 3], [16, 63, 3], [16, 67, 3],
            [22, 65, 2], [22, 68, 2], [22, 72, 2],
            [26, 63, 4], [26, 67, 4], [26, 70, 4]
        ]);
        addNotes(bass, [
            [0, 48, 4], [6, 50, 2], [10, 51, 4],
            [16, 48, 4], [22, 53, 2], [26, 51, 4]
        ]);
        return proj;
    }

    return proj;
}

export const DAW_TEMPLATES = [
    { id: "empty",       name: "🆕 Порожній трек" },
    { id: "trap808",     name: "🔥 Trap 808 (138 BPM)" },
    { id: "synthwave98", name: "🌆 Synthwave 98 (114)" },
    { id: "house",       name: "🕺 Club House (126)" }
];

export const STARTER_MUSIC_TRACKS = [
    {
        id: "starter_kovel_98",
        title: "Kovel Night 98 (Demo)",
        author: "DJ_Kovel98",
        likes: 5,
        createdAt: 1763200000000,
        pattern: createDawTemplate("synthwave98")
    }
];

// ===== УЛЬТРА-ЛЕГКИЙ WEB AUDIO ENGINE + LOOKAHEAD SCHEDULER =====
let audioCtx = null;
let masterGainNode = null;
let noiseBuffer = null;

let schedulerTimer = null;
let activePlayId = null;
let activeProjectRef = null;
let onStepCallback = null;
let currentStep = -1;
let nextNoteTime = 0;
let visualTimers = [];

export function unlockAudio() {
    if (typeof window === "undefined") return null;
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        try {
            audioCtx = new Ctx({ latencyHint: "interactive" });
        } catch {
            audioCtx = new Ctx();
        }
        masterGainNode = audioCtx.createGain();
        masterGainNode.gain.value = 0.85;
        masterGainNode.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.5); // короткий буфер = мінімум пам'яті
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffer = buf;
    return buf;
}

function triggerDrum(ctx, dest, drumType, time, vol, durSec = 0.14) {
    if (drumType === "kick") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(40, time + 0.12);
        g.gain.setValueAtTime(0.62 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.23);
    } else if (drumType === "snare") {
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "bandpass"; hp.frequency.value = 1800;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.35 * vol, time);
        ng.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
        src.connect(hp); hp.connect(ng); ng.connect(dest);
        src.start(time); src.stop(time + 0.14);

        const osc = ctx.createOscillator();
        const bg = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(200, time);
        osc.frequency.exponentialRampToValueAtTime(100, time + 0.07);
        bg.gain.setValueAtTime(0.26 * vol, time);
        bg.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
        osc.connect(bg); bg.connect(dest);
        osc.start(time); osc.stop(time + 0.1);
    } else if (drumType === "clap") {
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.frequency.value = 1350; bp.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.36 * vol, time);
        g.gain.setValueAtTime(0.12 * vol, time + 0.015);
        g.gain.setValueAtTime(0.34 * vol, time + 0.026);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
        src.connect(bp); bp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + 0.16);
    } else if (drumType === "openhat" || drumType === "crash") {
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = drumType === "crash" ? 4400 : 6500;
        const g = ctx.createGain();
        const d = drumType === "crash" ? 0.42 : 0.22;
        g.gain.setValueAtTime(0.2 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + d);
        src.connect(hp); hp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + d + 0.01);
    } else if (drumType === "rim") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(800, time);
        osc.frequency.exponentialRampToValueAtTime(340, time + 0.03);
        g.gain.setValueAtTime(0.2 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.045);
    } else if (drumType === "tom") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(160, time);
        osc.frequency.exponentialRampToValueAtTime(72, time + 0.15);
        g.gain.setValueAtTime(0.42 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.19);
    } else { // closed hat
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = 7800;
        const g = ctx.createGain();
        const d = Math.min(0.14, Math.max(0.04, durSec * 0.4));
        g.gain.setValueAtTime(0.17 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + d);
        src.connect(hp); hp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + d + 0.01);
    }
}

export function triggerSynthVoice(channel, midi, velocity = 0.85, durSec = 0.22, when = null) {
    const ctx = unlockAudio();
    if (!ctx || !masterGainNode) return;
    const time = when !== null ? when : ctx.currentTime;
    const def = getInstrumentDef(channel.type || channel);
    const chVol = typeof channel.volume === "number" ? channel.volume : 0.85;
    const vol = Math.max(0.02, Math.min(1.0, chVol * (Number(velocity) || 0.85)));

    if (def.wave === "oneshot") {
        triggerDrum(ctx, masterGainNode, def.drumType, time, vol, durSec);
        return;
    }
    if (def.wave === "drums") {
        const fpc = FPC_DRUM_ROWS.find(r => r.midi === midi);
        const drumType = fpc ? fpc.drum : (midi >= 65 ? "hat" : midi >= 63 ? "clap" : midi >= 62 ? "snare" : "kick");
        triggerDrum(ctx, masterGainNode, drumType, time, vol, durSec);
        return;
    }

    const freq = midiToFreq(midi);
    const osc = ctx.createOscillator();
    osc.type = def.wave || "triangle";
    if (def.id === "bass808") {
        osc.frequency.setValueAtTime(freq * 1.4, time);
        osc.frequency.exponentialRampToValueAtTime(freq, time + 0.04);
    } else {
        osc.frequency.setValueAtTime(freq, time);
    }

    const env = ctx.createGain();
    const atk = def.id === "pad" ? 0.05 : 0.006;
    const rel = def.id === "pad" ? 0.28 : (def.id === "bass808" ? 0.24 : 0.12);
    const amp = (def.id === "bass808" ? 0.42 : def.id === "pad" ? 0.18 : 0.24) * vol;
    const noteEnd = time + Math.max(0.06, durSec);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(amp, time + atk);
    if (def.id === "pluck" || def.id === "piano") {
        env.gain.exponentialRampToValueAtTime(Math.max(0.002, amp * 0.28), noteEnd);
    } else {
        env.gain.setValueAtTime(amp * 0.8, noteEnd);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);

    // Одиночний легкий фільтр тільки якщо тон < 6000Hz (економить CPU на мобільних!)
    const tone = Number(channel.tone || def.tone || 4500);
    if (tone < 5800) {
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(Math.max(180, tone), time);
        if (def.id === "bass") {
            flt.Q.value = 5.0;
            flt.frequency.setValueAtTime(Math.min(5000, tone * 2.2), time);
            flt.frequency.exponentialRampToValueAtTime(Math.max(180, tone * 0.6), time + 0.16);
        }
        osc.connect(flt);
        flt.connect(env);
    } else {
        osc.connect(env);
    }
    env.connect(masterGainNode);

    osc.start(time);
    osc.stop(noteEnd + rel + 0.02);
}

function triggerMetronome(isBarStart, time) {
    const ctx = unlockAudio();
    if (!ctx || !masterGainNode) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isBarStart ? 1320 : 880, time);
    g.gain.setValueAtTime(isBarStart ? 0.15 : 0.08, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    osc.connect(g); g.connect(masterGainNode);
    osc.start(time); osc.stop(time + 0.04);
}

export function previewInstrumentNote(typeId, rowIdxOrMidi, volume = 0.85, isMidi = false, customChannel = null) {
    const def = getInstrumentDef(typeId);
    let midi = def.defaultMidi || 60;
    if (isMidi) midi = Number(rowIdxOrMidi);
    else if (def.notes && def.notes[rowIdxOrMidi]?.midi) midi = def.notes[rowIdxOrMidi].midi;
    const ch = customChannel || { type: def.id, volume, tone: def.tone };
    triggerSynthVoice(ch, midi, 0.85, 0.22);
}

export function setMasterVolume(vol) {
    if (masterGainNode && audioCtx) {
        masterGainNode.gain.setTargetAtTime(Math.max(0, Math.min(1.2, Number(vol) || 0.85)), audioCtx.currentTime, 0.015);
    }
}

export function stopPlayback() {
    if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
    visualTimers.forEach(t => clearTimeout(t));
    visualTimers = [];
    currentStep = -1;
    activePlayId = null;
    activeProjectRef = null;
    onStepCallback = null;
}

export function isPlayingId(id) {
    return activePlayId === id && schedulerTimer !== null;
}

export function getActivePlayStep() {
    return currentStep;
}

// Lookahead Web Audio Scheduler — ідеально рівний ритм без лагів на телефоні!
export function startPatternPlayback(id, project, onStep = null, startStep = 0) {
    stopPlayback();
    const ctx = unlockAudio();
    if (!ctx) return;

    const proj = normalizeToDawProject(project);
    setMasterVolume(proj.masterVolume ?? 0.85);

    activePlayId = id;
    activeProjectRef = proj;
    onStepCallback = onStep;

    const totalSteps = Math.max(16, (proj.bars || 1) * 16);
    let scheduleStep = Math.max(0, Math.min(totalSteps - 1, Number(startStep) || 0));
    nextNoteTime = ctx.currentTime + 0.03;

    const scheduleOneStep = (stepIdx, time) => {
        const p = activeProjectRef;
        if (!p) return;
        const bpm = Math.max(60, Math.min(220, Number(p.bpm) || 124));
        const stepDur = (60 / bpm) / 4;
        const anySolo = (p.channels || []).some(c => c.solo);

        if (p.metronome && stepIdx % 4 === 0) {
            triggerMetronome(stepIdx % 16 === 0, time);
        }

        (p.channels || []).forEach(ch => {
            if (ch.muted || (anySolo && !ch.solo) || !Array.isArray(ch.notes)) return;
            for (let i = 0; i < ch.notes.length; i++) {
                const n = ch.notes[i];
                if (n.step === stepIdx) {
                    const dur = Math.max(0.06, (Number(n.len) || 1) * stepDur * 0.94);
                    triggerSynthVoice(ch, n.midi, n.vel ?? 0.85, dur, time);
                }
            }
        });

        // Візуальний індикатор синхронізується точно з аудіочасом
        const delayMs = Math.max(0, Math.round((time - ctx.currentTime) * 1000));
        const vt = setTimeout(() => {
            if (activePlayId !== id) return;
            currentStep = stepIdx;
            if (onStepCallback) onStepCallback(stepIdx);
        }, delayMs);
        visualTimers.push(vt);
        if (visualTimers.length > 32) visualTimers.shift();
    };

    const runScheduler = () => {
        if (activePlayId !== id || !activeProjectRef) return;
        const p = activeProjectRef;
        const bpm = Math.max(60, Math.min(220, Number(p.bpm) || 124));
        const stepDur = (60 / bpm) / 4;
        const maxSteps = Math.max(16, (p.bars || 1) * 16);
        const lookaheadSec = 0.09; // 90ms буфер — жодних лагів на телефоні!

        while (nextNoteTime < ctx.currentTime + lookaheadSec) {
            if (scheduleStep >= maxSteps) scheduleStep = 0;
            scheduleOneStep(scheduleStep, nextNoteTime);
            nextNoteTime += stepDur;
            scheduleStep = (scheduleStep + 1) % maxSteps;
        }
    };

    runScheduler();
    schedulerTimer = setInterval(runScheduler, 25);
}

// ===== ШВИДКИЙ РЕНДЕР У .WAV (16-bit PCM 22050Hz) =====
export function renderPatternToWavBytes(project, loops = 1) {
    const proj = normalizeToDawProject(project);
    const sampleRate = 22050;
    const bpm = Math.max(60, Math.min(220, Number(proj.bpm) || 124));
    const stepDur = (60 / bpm) / 4;
    const songSteps = Math.max(16, (proj.bars || 1) * 16);
    const actualLoops = (proj.bars || 1) >= 2 ? 1 : Math.max(1, loops);
    const totalSteps = songSteps * actualLoops;
    const totalSamples = Math.floor((totalSteps * stepDur + 0.5) * sampleRate);
    const pcm = new Float32Array(totalSamples);

    const anySolo = (proj.channels || []).some(c => c.solo);
    const masterVol = typeof proj.masterVolume === "number" ? proj.masterVolume : 0.85;

    for (let l = 0; l < actualLoops; l++) {
        const baseStep = l * songSteps;
        (proj.channels || []).forEach(ch => {
            if (ch.muted || (anySolo && !ch.solo) || !Array.isArray(ch.notes)) return;
            const def = getInstrumentDef(ch.type);
            const vol = (Number(ch.volume) || 0.85) * masterVol;

            ch.notes.forEach(n => {
                if (n.step < 0 || n.step >= songSteps) return;
                const startSample = Math.floor((baseStep + n.step) * stepDur * sampleRate);
                const nVol = vol * (Number(n.vel) || 0.85);
                let drumType = def.wave === "oneshot" ? def.drumType : null;
                if (def.wave === "drums") {
                    const fpc = FPC_DRUM_ROWS.find(r => r.midi === n.midi);
                    drumType = fpc ? fpc.drum : "kick";
                }

                if (drumType) {
                    if (drumType === "kick") {
                        const len = Math.floor(0.2 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const f = 145 * Math.exp(-t * 16) + 40;
                            pcm[startSample + i] += Math.sin(2 * Math.PI * f * t) * 0.55 * nVol * Math.exp(-t * 15);
                        }
                    } else if (drumType === "snare") {
                        const len = Math.floor(0.13 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const rnd = (((i * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += (rnd * 0.28 + Math.sin(2 * Math.PI * 190 * t) * 0.2) * nVol * Math.exp(-t * 22);
                        }
                    } else if (drumType === "clap") {
                        const len = Math.floor(0.12 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const rnd = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += rnd * 0.26 * nVol * Math.exp(-t * 24);
                        }
                    } else {
                        const len = Math.floor(0.055 * sampleRate);
                        for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                            const t = i / sampleRate;
                            const rnd = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                            pcm[startSample + i] += rnd * 0.14 * nVol * Math.exp(-t * 50);
                        }
                    }
                } else {
                    const dur = Math.max(0.1, (Number(n.len) || 1) * stepDur + 0.06);
                    const len = Math.floor(dur * sampleRate);
                    const freq = midiToFreq(n.midi || 60);
                    const wave = def.wave || "triangle";
                    for (let i = 0; i < len && startSample + i < totalSamples; i++) {
                        const t = i / sampleRate;
                        const env = Math.min(1, t / 0.008) * Math.exp(-t * (def.id === "pad" ? 3.5 : 7));
                        let sVal = 0;
                        if (wave === "sawtooth") sVal = 2 * ((t * freq) - Math.floor(0.5 + t * freq));
                        else if (wave === "square") sVal = Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1;
                        else if (wave === "sine") sVal = Math.sin(2 * Math.PI * freq * t);
                        else sVal = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * t));
                        pcm[startSample + i] += sVal * 0.22 * nVol * env;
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
        const s = Math.tanh(pcm[i]);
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
