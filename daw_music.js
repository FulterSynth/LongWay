// ===== DAW_MUSIC.JS — KovelDAW 98 FL Studio Edition (v10.0.0) =====
// Професійний аудіорушій Web Audio API, мікшер із шинами FX, 12 інструментів/синтезаторів,
// підтримка Патернів, Piano Roll із тривалістю та гучністю нот, Playlist (Song Mode),
// повна зворотна сумісність із v1/v2 проєктами (.kdaw) та SoundKovel, рендер у .WAV.

export const DAW_STEPS = 16;

// Повна хроматична гама від C6 вниз до C3 (36 півтонів) для Piano Roll
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const PIANO_ROLL_NOTES = [];
for (let midi = 83; midi >= 48; midi--) { // B5 .. C3 (36 клавіш)
    const name = NOTE_NAMES[midi % 12];
    const oct = Math.floor(midi / 12) - 1;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    PIANO_ROLL_NOTES.push({
        midi,
        label: `${name}${oct}`,
        isBlack: name.includes("#"),
        freq: Math.round(freq * 100) / 100
    });
}

export function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToLabel(midi) {
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const oct = Math.floor(midi / 12) - 1;
    return `${name}${oct}`;
}

export const DAW_SCALES = [
    { id: "chromatic", name: "Хроматична (всі)", intervals: [0,1,2,3,4,5,6,7,8,9,10,11] },
    { id: "c_major",   name: "C Major (До мажор)", intervals: [0,2,4,5,7,9,11] },
    { id: "a_minor",   name: "A Minor (Ля мінор)", intervals: [0,2,3,5,7,8,10] },
    { id: "c_minor",   name: "C Minor (До мінор)", intervals: [0,2,3,5,7,8,10] },
    { id: "pentatonic",name: "Пентатоніка (Minor)", intervals: [0,3,5,7,10] },
    { id: "phrygian",  name: "Trap / Phrygian", intervals: [0,1,3,5,7,8,10] }
];

export const FPC_DRUM_ROWS = [
    { midi: 67, label: "💥 Crash",  drum: "crash" },
    { midi: 66, label: "🎩 O-Hat",  drum: "openhat" },
    { midi: 65, label: "🎩 C-Hat",  drum: "hat" },
    { midi: 64, label: "🪵 Rim",    drum: "rim" },
    { midi: 63, label: "👏 Clap",   drum: "clap" },
    { midi: 62, label: "🪘 Snare",  drum: "snare" },
    { midi: 61, label: "🥁 Tom",    drum: "tom" },
    { midi: 60, label: "🥁 Kick",   drum: "kick" }
];

// 12 інструментів у стилі FL Studio (сумісні ID: piano, bass, pad, drums збережено!)
export const DAW_INSTRUMENTS = [
    {
        id: "piano",
        name: "FL Keys (Піаніно)",
        short: "FL Keys",
        icon: "🎹",
        category: "Synth",
        wave: "triangle",
        color: "#43a047",
        defaultMidi: 60,
        synth: { wave: "triangle", detune: 4, attack: 0.008, decay: 0.28, sustain: 0.25, release: 0.25, cutoff: 4200, res: 1.0 },
        notes: [
            { label: "C5", freq: 523.25, midi: 72 }, { label: "B4", freq: 493.88, midi: 71 },
            { label: "A4", freq: 440.00, midi: 69 }, { label: "G4", freq: 392.00, midi: 67 },
            { label: "F4", freq: 349.23, midi: 65 }, { label: "E4", freq: 329.63, midi: 64 },
            { label: "D4", freq: 293.66, midi: 62 }, { label: "C4", freq: 261.63, midi: 60 }
        ]
    },
    {
        id: "lead3x",
        name: "3xOsc (Lead Synth)",
        short: "3xOsc",
        icon: "⚡",
        category: "Synth",
        wave: "sawtooth",
        color: "#fb8c00",
        defaultMidi: 64,
        synth: { wave: "sawtooth", detune: 14, attack: 0.01, decay: 0.22, sustain: 0.55, release: 0.18, cutoff: 3400, res: 3.2 },
        notes: PIANO_ROLL_NOTES.slice(0, 8)
    },
    {
        id: "bass808",
        name: "808 Sub Bass",
        short: "808 Bass",
        icon: "🔊",
        category: "Bass",
        wave: "sine",
        color: "#1e88e5",
        defaultMidi: 48,
        synth: { wave: "sine", detune: 0, attack: 0.005, decay: 0.45, sustain: 0.4, release: 0.35, cutoff: 650, res: 1.5 },
        notes: [
            { label: "C4", freq: 261.63, midi: 60 }, { label: "A3", freq: 220.00, midi: 57 },
            { label: "G3", freq: 196.00, midi: 55 }, { label: "F3", freq: 174.61, midi: 53 },
            { label: "E3", freq: 164.81, midi: 52 }, { label: "D3", freq: 146.83, midi: 50 },
            { label: "C3", freq: 130.81, midi: 48 }, { label: "A2", freq: 110.00, midi: 45 }
        ]
    },
    {
        id: "bass",
        name: "TB-303 Acid Bass",
        short: "Acid 303",
        icon: "🎸",
        category: "Bass",
        wave: "sawtooth",
        color: "#1565c0",
        defaultMidi: 48,
        synth: { wave: "sawtooth", detune: 5, attack: 0.005, decay: 0.18, sustain: 0.3, release: 0.12, cutoff: 1400, res: 7.5 },
        notes: [
            { label: "C4", freq: 261.63, midi: 60 }, { label: "A3", freq: 220.00, midi: 57 },
            { label: "G3", freq: 196.00, midi: 55 }, { label: "F3", freq: 174.61, midi: 53 },
            { label: "E3", freq: 164.81, midi: 52 }, { label: "D3", freq: 146.83, midi: 50 },
            { label: "C3", freq: 130.81, midi: 48 }, { label: "A2", freq: 110.00, midi: 45 }
        ]
    },
    {
        id: "pad",
        name: "Sytrus Warm Pad",
        short: "Sytrus Pad",
        icon: "🌌",
        category: "Synth",
        wave: "sawtooth",
        color: "#8e24aa",
        defaultMidi: 60,
        synth: { wave: "sawtooth", detune: 18, attack: 0.08, decay: 0.35, sustain: 0.7, release: 0.45, cutoff: 2100, res: 1.5 },
        notes: [
            { label: "E5", freq: 659.25, midi: 76 }, { label: "D5", freq: 587.33, midi: 74 },
            { label: "C5", freq: 523.25, midi: 72 }, { label: "A4", freq: 440.00, midi: 69 },
            { label: "G4", freq: 392.00, midi: 67 }, { label: "E4", freq: 329.63, midi: 64 },
            { label: "D4", freq: 293.66, midi: 62 }, { label: "C4", freq: 261.63, midi: 60 }
        ]
    },
    {
        id: "pluck",
        name: "Harmless Pluck",
        short: "Pluck",
        icon: "✨",
        category: "Synth",
        wave: "triangle",
        color: "#00acc1",
        defaultMidi: 67,
        synth: { wave: "triangle", detune: 8, attack: 0.003, decay: 0.14, sustain: 0.08, release: 0.14, cutoff: 5200, res: 2.2 },
        notes: PIANO_ROLL_NOTES.slice(0, 8)
    },
    {
        id: "chiptune",
        name: "Chiptune 98 (8-Bit)",
        short: "Chip 98",
        icon: "👾",
        category: "Synth",
        wave: "square",
        color: "#d81b60",
        defaultMidi: 67,
        synth: { wave: "square", detune: 0, attack: 0.004, decay: 0.15, sustain: 0.45, release: 0.08, cutoff: 6000, res: 1.0 },
        notes: PIANO_ROLL_NOTES.slice(0, 8)
    },
    {
        id: "kick",
        name: "FL Kick 808",
        short: "Kick",
        icon: "🥁",
        category: "Drums",
        wave: "oneshot",
        drumType: "kick",
        color: "#e53935",
        defaultMidi: 60,
        synth: { wave: "sine", detune: 0, attack: 0.002, decay: 0.18, sustain: 0, release: 0.08, cutoff: 4000, res: 1.0 },
        notes: [{ label: "🥁 Kick", drum: "kick", midi: 60 }]
    },
    {
        id: "snare",
        name: "FL Snare",
        short: "Snare",
        icon: "🪘",
        category: "Drums",
        wave: "oneshot",
        drumType: "snare",
        color: "#f4511e",
        defaultMidi: 60,
        synth: { wave: "triangle", detune: 0, attack: 0.002, decay: 0.14, sustain: 0, release: 0.06, cutoff: 6500, res: 1.0 },
        notes: [{ label: "🪘 Snare", drum: "snare", midi: 60 }]
    },
    {
        id: "clap",
        name: "FL Clap 808",
        short: "Clap",
        icon: "👏",
        category: "Drums",
        wave: "oneshot",
        drumType: "clap",
        color: "#fb8c00",
        defaultMidi: 60,
        synth: { wave: "sawtooth", detune: 0, attack: 0.002, decay: 0.14, sustain: 0, release: 0.06, cutoff: 5500, res: 1.5 },
        notes: [{ label: "👏 Clap", drum: "clap", midi: 60 }]
    },
    {
        id: "hihat",
        name: "FL Hi-Hat",
        short: "HiHat",
        icon: "🎩",
        category: "Drums",
        wave: "oneshot",
        drumType: "hat",
        color: "#fdd835",
        defaultMidi: 60,
        synth: { wave: "square", detune: 0, attack: 0.001, decay: 0.06, sustain: 0, release: 0.04, cutoff: 9500, res: 1.0 },
        notes: [{ label: "🎩 Hat", drum: "hat", midi: 60 }]
    },
    {
        id: "drums",
        name: "FPC Drum Kit (8 Pads)",
        short: "FPC Kit",
        icon: "🥁",
        category: "Drums",
        wave: "drums",
        color: "#c62828",
        defaultMidi: 60,
        synth: { wave: "drums", detune: 0, attack: 0.002, decay: 0.15, sustain: 0, release: 0.06, cutoff: 8000, res: 1.0 },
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

export function createDefaultMixer() {
    const tracks = [];
    for (let i = 1; i <= 8; i++) {
        tracks.push({
            id: i,
            name: `Insert ${i}`,
            volume: 0.85,
            pan: 0,
            muted: false,
            solo: false,
            eqLow: 0,
            eqMid: 0,
            eqHigh: 0,
            filterCutoff: 12000,
            filterRes: 1,
            dist: 0,
            delayMix: 0,
            delayTime: 0.25,
            reverbMix: 0
        });
    }
    return {
        masterVolume: 0.85,
        tracks
    };
}

export function createDawChannel(typeId, mixerTrack = 1) {
    const def = getInstrumentDef(typeId);
    return {
        id: "ch_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 10000),
        type: def.id,
        name: def.short || def.name,
        color: def.color,
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        mixerTrack: Math.max(1, Math.min(8, Number(mixerTrack) || 1)),
        synth: { ...(def.synth || {}) }
    };
}

export function createDawPattern(index = 1, name = null, color = null) {
    const colors = ["#ff9800", "#4caf50", "#29b6f6", "#ab47bc", "#ef5350", "#26a69a", "#ffee58", "#ec407a"];
    return {
        id: "pat_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 10000),
        name: name || `Pattern ${index}`,
        color: color || colors[(index - 1) % colors.length],
        stepsCount: 16, // 16 або 32
        // data[channelId] = { steps: [0/1...], notes: [{ step, midi, len, vel }] }
        data: {}
    };
}

export function ensurePatternChannelData(pattern, channelId, stepsCount = 16) {
    if (!pattern.data) pattern.data = {};
    const len = pattern.stepsCount || stepsCount || 16;
    if (!pattern.data[channelId]) {
        pattern.data[channelId] = {
            steps: new Array(len).fill(0),
            notes: []
        };
    } else {
        if (!Array.isArray(pattern.data[channelId].steps)) {
            pattern.data[channelId].steps = new Array(len).fill(0);
        } else if (pattern.data[channelId].steps.length < len) {
            while (pattern.data[channelId].steps.length < len) pattern.data[channelId].steps.push(0);
        }
        if (!Array.isArray(pattern.data[channelId].notes)) {
            pattern.data[channelId].notes = [];
        }
    }
    return pattern.data[channelId];
}

// Порожній проєкт v3 (як у новому FL Studio)
export function createEmptyDawProject() {
    const pat1 = createDawPattern(1, "Pattern 1", "#ff9800");
    return {
        version: 3,
        title: "Новий проєкт",
        bpm: 124,
        swing: 0,
        metronome: false,
        mode: "pat", // "pat" | "song"
        activePatternId: pat1.id,
        channels: [],
        patterns: [pat1],
        playlist: {
            bars: 16,
            tracks: Array.from({ length: 6 }, (_, i) => ({
                id: i + 1,
                name: `Track ${i + 1}`,
                muted: false,
                clips: {} // { barIndex: patternId }
            }))
        },
        mixer: createDefaultMixer()
    };
}

// Конвертація v1/v2 -> v3 проєкт зі 100% збереженням нот і звучання
export function normalizeToDawProject(input) {
    if (!input) return createEmptyDawProject();

    // Вже v3
    if (input.version === 3 && Array.isArray(input.patterns) && Array.isArray(input.channels)) {
        if (!input.mixer || !Array.isArray(input.mixer.tracks)) input.mixer = createDefaultMixer();
        if (!input.playlist || !Array.isArray(input.playlist.tracks)) {
            input.playlist = createEmptyDawProject().playlist;
        }
        if (!input.patterns.length) {
            const p = createDawPattern(1);
            input.patterns = [p];
            input.activePatternId = p.id;
        }
        if (!input.patterns.some(p => p.id === input.activePatternId)) {
            input.activePatternId = input.patterns[0].id;
        }
        return input;
    }

    // Legacy v2 ({ version: 2, bpm, channels: [{ id, type, name, volume, muted, grid }] })
    if (Array.isArray(input.channels)) {
        const proj = createEmptyDawProject();
        proj.title = input.title || "Імпортований проєкт";
        proj.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 120));
        const pat = proj.patterns[0];
        pat.stepsCount = Number(input.steps) || 16;

        input.channels.forEach((oldCh, idx) => {
            const def = getInstrumentDef(oldCh.type);
            const ch = {
                id: oldCh.id || ("ch_v2_" + idx),
                type: def.id,
                name: oldCh.name || def.short,
                color: oldCh.color || def.color,
                volume: typeof oldCh.volume === "number" ? oldCh.volume : 0.85,
                pan: typeof oldCh.pan === "number" ? oldCh.pan : 0,
                muted: Boolean(oldCh.muted),
                solo: false,
                mixerTrack: (idx % 8) + 1,
                synth: { ...(def.synth || {}) }
            };
            proj.channels.push(ch);
            const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);
            if (oldCh.grid) {
                Object.entries(oldCh.grid).forEach(([rowKey, arr]) => {
                    if (!Array.isArray(arr)) return;
                    const noteDef = def.notes[Number(rowKey)];
                    if (!noteDef) return;
                    const midi = noteDef.midi || 60;
                    arr.forEach((val, stepIdx) => {
                        if (val && stepIdx < pat.stepsCount) {
                            cData.notes.push({ step: stepIdx, midi, len: 1, vel: 0.85 });
                        }
                    });
                });
            }
        });
        proj.playlist.tracks[0].clips[0] = pat.id;
        proj.playlist.tracks[0].clips[1] = pat.id;
        return proj;
    }

    // Legacy v1 ({ bpm, kick, snare, hat, lead, bass })
    const proj = createEmptyDawProject();
    proj.bpm = Math.max(60, Math.min(220, Number(input.bpm) || 118));
    const pat = proj.patterns[0];
    const addLegacy = (type, arr, midi) => {
        if (!Array.isArray(arr)) return;
        const ch = createDawChannel(type, proj.channels.length + 1);
        proj.channels.push(ch);
        const cData = ensurePatternChannelData(pat, ch.id, 16);
        arr.forEach((v, s) => {
            if (v && s < 16) {
                if (type === "kick" || type === "snare" || type === "hihat") cData.steps[s] = 1;
                else cData.notes.push({ step: s, midi, len: 1, vel: 0.85 });
            }
        });
    };
    addLegacy("kick", input.kick, 60);
    addLegacy("snare", input.snare, 60);
    addLegacy("hihat", input.hat, 60);
    addLegacy("piano", input.lead, 67);
    addLegacy("bass", input.bass, 48);
    proj.playlist.tracks[0].clips[0] = pat.id;
    return proj;
}

// Готові шаблони проєктів FL Studio (можна завантажити з Браузера одним кліком)
export function createDawTemplate(templateId) {
    if (templateId === "empty") return createEmptyDawProject();

    const proj = createEmptyDawProject();
    if (templateId === "trap808") {
        proj.title = "Kovel Trap 808";
        proj.bpm = 140;
        proj.swing = 8;
        const kick = createDawChannel("kick", 1);
        const clap = createDawChannel("clap", 2);
        const hat = createDawChannel("hihat", 3);
        const bass = createDawChannel("bass808", 4);
        const pluck = createDawChannel("pluck", 5);
        proj.channels.push(kick, clap, hat, bass, pluck);

        proj.mixer.tracks[4].reverbMix = 0.28;
        proj.mixer.tracks[4].delayMix = 0.22;
        proj.mixer.tracks[3].dist = 0.2;

        const p1 = proj.patterns[0];
        p1.name = "Main Beat";
        ensurePatternChannelData(p1, kick.id).steps = [1,0,0,0, 0,0,0,1, 0,0,1,0, 0,0,0,0];
        ensurePatternChannelData(p1, clap.id).steps = [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0];
        ensurePatternChannelData(p1, hat.id).steps  = [1,1,1,0, 1,1,1,1, 1,0,1,1, 1,1,1,1];
        ensurePatternChannelData(p1, bass.id).notes = [
            { step: 0, midi: 48, len: 3, vel: 0.95 },
            { step: 7, midi: 48, len: 2, vel: 0.9 },
            { step: 10, midi: 51, len: 3, vel: 0.9 },
            { step: 14, midi: 55, len: 2, vel: 0.85 }
        ];
        ensurePatternChannelData(p1, pluck.id).notes = [
            { step: 0, midi: 72, len: 2, vel: 0.8 },
            { step: 3, midi: 75, len: 2, vel: 0.75 },
            { step: 6, midi: 79, len: 2, vel: 0.8 },
            { step: 8, midi: 75, len: 2, vel: 0.75 },
            { step: 12, midi: 74, len: 2, vel: 0.8 },
            { step: 14, midi: 71, len: 2, vel: 0.75 }
        ];

        const p2 = createDawPattern(2, "Intro Pluck", "#29b6f6");
        ensurePatternChannelData(p2, hat.id).steps = [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,1];
        ensurePatternChannelData(p2, pluck.id).notes = JSON.parse(JSON.stringify(p1.data[pluck.id].notes));
        proj.patterns.push(p2);

        proj.playlist.tracks[0].clips = { 0: p2.id, 1: p2.id, 2: p1.id, 3: p1.id, 4: p1.id, 5: p1.id };
        return proj;
    }

    if (templateId === "synthwave98") {
        proj.title = "Synthwave 98";
        proj.bpm = 114;
        const kick = createDawChannel("kick", 1);
        const snare = createDawChannel("snare", 2);
        const hat = createDawChannel("hihat", 3);
        const bass = createDawChannel("bass", 4);
        const lead = createDawChannel("lead3x", 5);
        const pad = createDawChannel("pad", 6);
        proj.channels.push(kick, snare, hat, bass, lead, pad);

        proj.mixer.tracks[1].reverbMix = 0.25;
        proj.mixer.tracks[4].delayMix = 0.28;
        proj.mixer.tracks[4].reverbMix = 0.25;
        proj.mixer.tracks[5].reverbMix = 0.35;

        const p1 = proj.patterns[0];
        p1.name = "Retro Groove";
        ensurePatternChannelData(p1, kick.id).steps  = [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0];
        ensurePatternChannelData(p1, snare.id).steps = [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0];
        ensurePatternChannelData(p1, hat.id).steps   = [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,1];
        const bassSteps = [57,57,57,57, 53,53,53,53, 48,48,48,48, 55,55,55,55];
        ensurePatternChannelData(p1, bass.id).notes = bassSteps.map((m, i) => ({ step: i, midi: m, len: 1, vel: i % 2 === 0 ? 0.9 : 0.72 }));
        ensurePatternChannelData(p1, lead.id).notes = [
            { step: 0, midi: 69, len: 2, vel: 0.85 },
            { step: 2, midi: 72, len: 2, vel: 0.85 },
            { step: 4, midi: 76, len: 3, vel: 0.9 },
            { step: 8, midi: 74, len: 2, vel: 0.85 },
            { step: 10, midi: 72, len: 2, vel: 0.8 },
            { step: 12, midi: 71, len: 4, vel: 0.85 }
        ];
        ensurePatternChannelData(p1, pad.id).notes = [
            { step: 0, midi: 69, len: 4, vel: 0.55 },
            { step: 0, midi: 64, len: 4, vel: 0.5 },
            { step: 4, midi: 65, len: 4, vel: 0.55 },
            { step: 8, midi: 60, len: 4, vel: 0.55 },
            { step: 12, midi: 67, len: 4, vel: 0.55 }
        ];
        proj.playlist.tracks[0].clips = { 0: p1.id, 1: p1.id, 2: p1.id, 3: p1.id };
        return proj;
    }

    if (templateId === "house") {
        proj.title = "Club House 126";
        proj.bpm = 126;
        proj.swing = 12;
        const kick = createDawChannel("kick", 1);
        const clap = createDawChannel("clap", 2);
        const hat = createDawChannel("hihat", 3);
        const piano = createDawChannel("piano", 4);
        const bass = createDawChannel("bass808", 5);
        proj.channels.push(kick, clap, hat, piano, bass);
        proj.mixer.tracks[3].reverbMix = 0.22;

        const p1 = proj.patterns[0];
        p1.name = "House Loop";
        ensurePatternChannelData(p1, kick.id).steps = [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0];
        ensurePatternChannelData(p1, clap.id).steps = [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0];
        ensurePatternChannelData(p1, hat.id).steps  = [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0];
        ensurePatternChannelData(p1, piano.id).notes = [
            { step: 0, midi: 60, len: 2, vel: 0.85 }, { step: 0, midi: 63, len: 2, vel: 0.8 }, { step: 0, midi: 67, len: 2, vel: 0.8 },
            { step: 3, midi: 60, len: 2, vel: 0.8 },  { step: 3, midi: 63, len: 2, vel: 0.75 }, { step: 3, midi: 67, len: 2, vel: 0.75 },
            { step: 6, midi: 62, len: 2, vel: 0.85 }, { step: 6, midi: 65, len: 2, vel: 0.8 }, { step: 6, midi: 69, len: 2, vel: 0.8 },
            { step: 10, midi: 63, len: 2, vel: 0.85 },{ step: 10, midi: 67, len: 2, vel: 0.8 }, { step: 10, midi: 70, len: 2, vel: 0.8 },
            { step: 14, midi: 62, len: 2, vel: 0.8 }, { step: 14, midi: 65, len: 2, vel: 0.75 }
        ];
        ensurePatternChannelData(p1, bass.id).notes = [
            { step: 0, midi: 48, len: 2, vel: 0.9 },
            { step: 6, midi: 50, len: 2, vel: 0.85 },
            { step: 10, midi: 51, len: 2, vel: 0.9 },
            { step: 14, midi: 50, len: 2, vel: 0.85 }
        ];
        proj.playlist.tracks[0].clips = { 0: p1.id, 1: p1.id, 2: p1.id, 3: p1.id };
        return proj;
    }

    return proj;
}

export const DAW_TEMPLATES = [
    { id: "empty",       name: "🆕 Порожній проєкт",   desc: "Чистий старт" },
    { id: "trap808",     name: "🔥 Trap 808 (140 BPM)", desc: "808 + Pluck + 2 патерни" },
    { id: "synthwave98", name: "🌆 Synthwave 98 (114)", desc: "3xOsc + Acid + Pad" },
    { id: "house",       name: "🕺 Club House (126)",   desc: "Піаніно-акорди + 4x4 Kick" }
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

// ===== WEB AUDIO API ENGINE + MIXER BUS + FX =====
let audioCtx = null;
let noiseBuffer = null;
let reverbBuffer = null;
let masterBus = null;
let mixerNodes = {}; // trackId (1..8) -> { input, eqLow, eqMid, eqHigh, filter, dist, panner, gain, delaySend, reverbSend, analyser }
let mixerPeaks = { master: 0, tracks: [0, 0, 0, 0, 0, 0, 0, 0] };

let playTimer = null;
let activePlayId = null;
let currentStep = -1;
let currentBar = 0;
let activeProjectRef = null;
let onStepCallback = null;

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

function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffer = buf;
    return buf;
}

function getReverbBuffer(ctx) {
    if (reverbBuffer && reverbBuffer.sampleRate === ctx.sampleRate) return reverbBuffer;
    const len = Math.floor(ctx.sampleRate * 1.8);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
            const env = Math.pow(1 - i / len, 2.6);
            data[i] = (Math.random() * 2 - 1) * env;
        }
    }
    reverbBuffer = buf;
    return buf;
}

function makeDistortionCurve(amount) {
    const k = Math.max(0, Number(amount) || 0) * 120;
    const n = 256;
    const curve = new Float32Array(n);
    if (k <= 0.1) {
        for (let i = 0; i < n; i++) curve[i] = (i * 2) / n - 1;
        return curve;
    }
    const deg = Math.PI / 180;
    for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
}

function ensureAudioGraph(ctx) {
    if (!ctx) return null;
    if (masterBus && masterBus.ctx === ctx) return masterBus;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;

    // Shared FX sends (Delay + Reverb)
    const delayNode = ctx.createDelay(1.5);
    delayNode.delayTime.value = 0.25;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.36;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.value = 3200;
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(masterGain);

    const reverbConvolver = ctx.createConvolver();
    reverbConvolver.buffer = getReverbBuffer(ctx);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.7;
    reverbConvolver.connect(reverbReturn);
    reverbReturn.connect(masterGain);

    masterGain.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(ctx.destination);

    masterBus = { ctx, masterGain, limiter, analyser, delayNode, reverbConvolver };
    mixerNodes = {};

    for (let i = 1; i <= 8; i++) {
        const input = ctx.createGain();
        const eqLow = ctx.createBiquadFilter();
        eqLow.type = "lowshelf"; eqLow.frequency.value = 180;
        const eqMid = ctx.createBiquadFilter();
        eqMid.type = "peaking"; eqMid.frequency.value = 1100; eqMid.Q.value = 1.0;
        const eqHigh = ctx.createBiquadFilter();
        eqHigh.type = "highshelf"; eqHigh.frequency.value = 4800;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass"; filter.frequency.value = 12000; filter.Q.value = 1;
        const dist = ctx.createWaveShaper();
        dist.curve = makeDistortionCurve(0);
        dist.oversample = "2x";
        const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const gain = ctx.createGain();
        gain.gain.value = 0.85;
        const delaySend = ctx.createGain();
        delaySend.gain.value = 0;
        const reverbSend = ctx.createGain();
        reverbSend.gain.value = 0;

        input.connect(eqLow);
        eqLow.connect(eqMid);
        eqMid.connect(eqHigh);
        eqHigh.connect(filter);
        filter.connect(dist);
        if (panner) {
            dist.connect(panner);
            panner.connect(gain);
        } else {
            dist.connect(gain);
        }
        gain.connect(masterGain);
        gain.connect(delaySend);
        delaySend.connect(delayNode);
        gain.connect(reverbSend);
        reverbSend.connect(reverbConvolver);

        mixerNodes[i] = { input, eqLow, eqMid, eqHigh, filter, dist, panner, gain, delaySend, reverbSend };
    }
    return masterBus;
}

export function syncMixerToAudio(project) {
    const ctx = getAudioContext();
    if (!ctx || !project || !project.mixer) return;
    const bus = ensureAudioGraph(ctx);
    const now = ctx.currentTime;
    bus.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.2, Number(project.mixer.masterVolume) || 0.85)), now, 0.015);

    const anySolo = project.mixer.tracks.some(t => t.solo);
    project.mixer.tracks.forEach(t => {
        const node = mixerNodes[t.id];
        if (!node) return;
        const audible = !t.muted && (!anySolo || t.solo);
        node.gain.gain.setTargetAtTime(audible ? Math.max(0, Math.min(1.2, Number(t.volume) || 0.85)) : 0, now, 0.015);
        if (node.panner) node.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, Number(t.pan) || 0)), now, 0.015);
        node.eqLow.gain.setTargetAtTime(Number(t.eqLow) || 0, now, 0.02);
        node.eqMid.gain.setTargetAtTime(Number(t.eqMid) || 0, now, 0.02);
        node.eqHigh.gain.setTargetAtTime(Number(t.eqHigh) || 0, now, 0.02);
        node.filter.frequency.setTargetAtTime(Math.max(120, Math.min(18000, Number(t.filterCutoff) || 12000)), now, 0.02);
        node.filter.Q.setTargetAtTime(Math.max(0.5, Math.min(14, Number(t.filterRes) || 1)), now, 0.02);
        node.dist.curve = makeDistortionCurve(t.dist || 0);
        node.delaySend.gain.setTargetAtTime(Math.max(0, Math.min(0.85, Number(t.delayMix) || 0)), now, 0.02);
        node.reverbSend.gain.setTargetAtTime(Math.max(0, Math.min(0.85, Number(t.reverbMix) || 0)), now, 0.02);
    });
}

export function getAudioAnalyser() {
    return masterBus ? masterBus.analyser : null;
}

export function getMixerPeaks() {
    // Smooth decay
    mixerPeaks.master *= 0.86;
    for (let i = 0; i < 8; i++) mixerPeaks.tracks[i] *= 0.84;
    if (masterBus && masterBus.analyser) {
        const buf = new Uint8Array(masterBus.analyser.frequencyBinCount);
        masterBus.analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
            const v = Math.abs((buf[i] - 128) / 128);
            if (v > peak) peak = v;
        }
        mixerPeaks.master = Math.max(mixerPeaks.master, Math.min(1, peak * 1.4));
    }
    return mixerPeaks;
}

function triggerDrumVoice(ctx, dest, drumType, time, vol, durSec = 0.14) {
    if (drumType === "kick") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(155, time);
        osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
        osc.frequency.exponentialRampToValueAtTime(34, time + 0.24);
        g.gain.setValueAtTime(0.65 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.26);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.28);
    } else if (drumType === "snare") {
        // Noise
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass"; bp.frequency.value = 1900; bp.Q.value = 0.8;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.38 * vol, time);
        ng.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
        src.connect(bp); bp.connect(ng); ng.connect(dest);
        src.start(time); src.stop(time + 0.16);
        // Body
        const osc = ctx.createOscillator();
        const bg = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(210, time);
        osc.frequency.exponentialRampToValueAtTime(105, time + 0.08);
        bg.gain.setValueAtTime(0.28 * vol, time);
        bg.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        osc.connect(bg); bg.connect(dest);
        osc.start(time); osc.stop(time + 0.11);
    } else if (drumType === "clap") {
        [0, 0.012, 0.024].forEach((offset, idx) => {
            const src = ctx.createBufferSource();
            src.buffer = getNoiseBuffer(ctx);
            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass"; bp.frequency.value = 1400; bp.Q.value = 1.4;
            const g = ctx.createGain();
            const d = idx === 2 ? 0.15 : 0.025;
            g.gain.setValueAtTime((idx === 2 ? 0.34 : 0.24) * vol, time + offset);
            g.gain.exponentialRampToValueAtTime(0.001, time + offset + d);
            src.connect(bp); bp.connect(g); g.connect(dest);
            src.start(time + offset); src.stop(time + offset + d + 0.01);
        });
    } else if (drumType === "openhat" || drumType === "crash") {
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = drumType === "crash" ? 4200 : 6500;
        const g = ctx.createGain();
        const d = drumType === "crash" ? 0.55 : 0.26;
        g.gain.setValueAtTime((drumType === "crash" ? 0.24 : 0.18) * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + d);
        src.connect(hp); hp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + d + 0.02);
    } else if (drumType === "rim") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(820, time);
        osc.frequency.exponentialRampToValueAtTime(340, time + 0.03);
        g.gain.setValueAtTime(0.22 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.05);
    } else if (drumType === "tom") {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(165, time);
        osc.frequency.exponentialRampToValueAtTime(75, time + 0.16);
        g.gain.setValueAtTime(0.45 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
        osc.connect(g); g.connect(dest);
        osc.start(time); osc.stop(time + 0.22);
    } else { // closed hihat
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = 7800;
        const g = ctx.createGain();
        const d = Math.min(0.18, Math.max(0.045, durSec * 0.45));
        g.gain.setValueAtTime(0.17 * vol, time);
        g.gain.exponentialRampToValueAtTime(0.001, time + d);
        src.connect(hp); hp.connect(g); g.connect(dest);
        src.start(time); src.stop(time + d + 0.01);
    }
}

export function triggerSynthVoice(channel, midi, velocity = 0.85, durSec = 0.22, when = null) {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = ensureAudioGraph(ctx);
    const time = when !== null ? when : ctx.currentTime;
    const def = getInstrumentDef(channel.type || channel);
    const mTrack = Math.max(1, Math.min(8, Number(channel.mixerTrack) || 1));
    const dest = mixerNodes[mTrack] ? mixerNodes[mTrack].input : bus.masterGain;

    const chVol = typeof channel.volume === "number" ? channel.volume : 0.85;
    const vol = Math.max(0.02, Math.min(1.1, chVol * (Number(velocity) || 0.85)));

    // Peak meter bump
    mixerPeaks.tracks[mTrack - 1] = Math.min(1, Math.max(mixerPeaks.tracks[mTrack - 1], vol * 0.95));

    // One-shot drums
    if (def.wave === "oneshot") {
        triggerDrumVoice(ctx, dest, def.drumType, time, vol, durSec);
        return;
    }
    // FPC multi-drum kit
    if (def.wave === "drums") {
        const fpc = FPC_DRUM_ROWS.find(r => r.midi === midi);
        const drumType = fpc ? fpc.drum : (midi >= 65 ? "hat" : midi >= 63 ? "clap" : midi >= 62 ? "snare" : "kick");
        triggerDrumVoice(ctx, dest, drumType, time, vol, durSec);
        return;
    }

    const s = { ...(def.synth || {}), ...(channel.synth || {}) };
    const freq = midiToFreq(midi);
    const atk = Math.max(0.002, Number(s.attack) || 0.008);
    const dec = Math.max(0.03, Number(s.decay) || 0.2);
    const sus = Math.max(0.02, Math.min(1, Number(s.sustain) ?? 0.35));
    const rel = Math.max(0.03, Number(s.release) || 0.16);
    const cutoff = Math.max(120, Math.min(16000, Number(s.cutoff) || 3500));
    const res = Math.max(0.5, Math.min(14, Number(s.res) || 1.2));
    const detune = Number(s.detune) || 0;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = res;
    if (def.id === "bass" || def.id === "pluck") {
        filter.frequency.setValueAtTime(Math.min(15000, cutoff * 2.4), time);
        filter.frequency.exponentialRampToValueAtTime(Math.max(140, cutoff * 0.65), time + dec);
    } else {
        filter.frequency.setValueAtTime(cutoff, time);
    }

    const env = ctx.createGain();
    const baseAmp = def.id === "pad" ? 0.16 : def.id === "bass808" ? 0.45 : def.id === "chiptune" ? 0.18 : 0.26;
    const peakGain = baseAmp * vol;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + atk);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain * sus), time + atk + dec);

    const noteEnd = time + Math.max(0.06, durSec);
    env.gain.setValueAtTime(Math.max(0.001, peakGain * sus), noteEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);

    const stopAt = noteEnd + rel + 0.03;

    // Channel panner
    if (ctx.createStereoPanner && channel.pan) {
        const chPan = ctx.createStereoPanner();
        chPan.pan.value = Math.max(-1, Math.min(1, Number(channel.pan) || 0));
        filter.connect(env);
        env.connect(chPan);
        chPan.connect(dest);
    } else {
        filter.connect(env);
        env.connect(dest);
    }

    const makeOsc = (type, freqVal, detVal, gainScale = 1) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freqVal, time);
        if (def.id === "bass808") {
            osc.frequency.setValueAtTime(freqVal * 1.45, time);
            osc.frequency.exponentialRampToValueAtTime(freqVal, time + 0.045);
        }
        if (detVal) osc.detune.setValueAtTime(detVal, time);
        if (gainScale !== 1) {
            const og = ctx.createGain();
            og.gain.value = gainScale;
            osc.connect(og); og.connect(filter);
        } else {
            osc.connect(filter);
        }
        osc.start(time);
        osc.stop(stopAt);
    };

    const wave = s.wave || def.wave || "triangle";
    if (def.id === "lead3x" || def.id === "pad") {
        makeOsc(wave, freq, -detune, 0.55);
        makeOsc(wave, freq, detune, 0.55);
        makeOsc("sine", freq * 0.5, 0, 0.35);
    } else if (def.id === "piano") {
        makeOsc("triangle", freq, 0, 0.75);
        makeOsc("sine", freq * 2, detune, 0.25);
    } else if (def.id === "bass808") {
        makeOsc("sine", freq, 0, 0.9);
        makeOsc("triangle", freq, 0, 0.28);
    } else {
        makeOsc(wave, freq, detune, 1);
    }
}

function triggerMetronomeTick(isAccent, time) {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bus = ensureAudioGraph(ctx);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isAccent ? 1320 : 880, time);
    g.gain.setValueAtTime(isAccent ? 0.16 : 0.09, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(g); g.connect(bus.masterGain);
    osc.start(time); osc.stop(time + 0.05);
}

// Зворотна сумісність з v2 previewInstrumentNote(typeId, rowIdx, volume)
export function previewInstrumentNote(typeId, rowIdxOrMidi, volume = 0.85, isMidi = false, customChannel = null) {
    const def = getInstrumentDef(typeId);
    let midi = def.defaultMidi || 60;
    if (isMidi) {
        midi = Number(rowIdxOrMidi);
    } else if (def.notes && def.notes[rowIdxOrMidi] && def.notes[rowIdxOrMidi].midi) {
        midi = def.notes[rowIdxOrMidi].midi;
    }
    const ch = customChannel || { type: def.id, volume, pan: 0, mixerTrack: 1, synth: def.synth };
    triggerSynthVoice(ch, midi, 0.85, 0.24);
}

function playPatternsAtStep(proj, patternList, stepIdx, stepDur, swingOffsetSec = 0) {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime + swingOffsetSec;
    const anySolo = (proj.channels || []).some(c => c.solo);

    if (proj.metronome && stepIdx % 4 === 0) {
        triggerMetronomeTick(stepIdx % 16 === 0, now);
    }

    patternList.forEach(pat => {
        if (!pat || !pat.data) return;
        const pStep = stepIdx % (pat.stepsCount || 16);
        (proj.channels || []).forEach(ch => {
            if (ch.muted || (anySolo && !ch.solo)) return;
            const cData = pat.data[ch.id];
            if (!cData) return;

            const def = getInstrumentDef(ch.type);
            // Якщо в каналі є ноти Piano Roll — граємо їх; інакше граємо кроки Step Sequencer
            if (Array.isArray(cData.notes) && cData.notes.length > 0) {
                cData.notes.forEach(n => {
                    if (n.step === pStep) {
                        const dur = Math.max(0.08, (Number(n.len) || 1) * stepDur * 0.95);
                        triggerSynthVoice(ch, n.midi, n.vel ?? 0.85, dur, now);
                    }
                });
            } else if (Array.isArray(cData.steps) && cData.steps[pStep]) {
                triggerSynthVoice(ch, def.defaultMidi || 60, 0.88, stepDur * 0.92, now);
            }
        });
    });
}

export function stopPlayback() {
    if (playTimer) { clearTimeout(playTimer); playTimer = null; }
    currentStep = -1;
    currentBar = 0;
    activePlayId = null;
    activeProjectRef = null;
    onStepCallback = null;
}

export function isPlayingId(id) {
    return activePlayId === id && playTimer !== null;
}

export function getActivePlayStep() {
    return currentStep;
}

export function getActivePlayBar() {
    return currentBar;
}

function getSongLengthBars(proj) {
    let maxBar = 0;
    (proj.playlist?.tracks || []).forEach(tr => {
        if (tr.muted || !tr.clips) return;
        Object.keys(tr.clips).forEach(b => {
            const bn = Number(b);
            if (!isNaN(bn) && tr.clips[b] && bn + 1 > maxBar) maxBar = bn + 1;
        });
    });
    return maxBar;
}

export function startPatternPlayback(id, project, onStep = null) {
    stopPlayback();
    const proj = normalizeToDawProject(project);
    syncMixerToAudio(proj);
    activePlayId = id;
    activeProjectRef = proj;
    onStepCallback = onStep;
    currentStep = 0;
    currentBar = 0;

    const tick = () => {
        if (activePlayId !== id || !activeProjectRef) return;
        const p = activeProjectRef;
        const bpm = Math.max(60, Math.min(220, Number(p.bpm) || 120));
        const stepDur = (60 / bpm) / 4;
        const swingRatio = Math.max(0, Math.min(60, Number(p.swing) || 0)) / 100;
        const swingOffset = (currentStep % 2 === 1) ? (stepDur * swingRatio * 0.5) : 0;

        let activePatterns = [];
        let maxSteps = 16;

        if (p.mode === "song" && getSongLengthBars(p) > 0) {
            const totalBars = getSongLengthBars(p);
            if (currentBar >= totalBars) currentBar = 0;
            const seen = new Set();
            (p.playlist.tracks || []).forEach(tr => {
                if (tr.muted || !tr.clips) return;
                const patId = tr.clips[currentBar];
                if (patId && !seen.has(patId)) {
                    seen.add(patId);
                    const patObj = p.patterns.find(x => x.id === patId);
                    if (patObj) activePatterns.push(patObj);
                }
            });
            maxSteps = 16;
        } else {
            const curPat = p.patterns.find(x => x.id === p.activePatternId) || p.patterns[0];
            if (curPat) {
                activePatterns = [curPat];
                maxSteps = curPat.stepsCount || 16;
            }
        }

        playPatternsAtStep(p, activePatterns, currentStep, stepDur, swingOffset);
        if (onStepCallback) onStepCallback(currentStep, currentBar);

        currentStep++;
        if (currentStep >= maxSteps) {
            currentStep = 0;
            if (p.mode === "song" && getSongLengthBars(p) > 0) {
                currentBar = (currentBar + 1) % getSongLengthBars(p);
            }
        }

        playTimer = setTimeout(tick, Math.max(35, Math.round(stepDur * 1000)));
    };

    tick();
}

// ===== СИНХРОННИЙ СТЕРЕО РЕНДЕР У .WAV (16-bit Stereo 22050Hz) =====
// Підтримує і PAT mode (2 цикли), і SONG mode (весь аранжований Playlist)!
export function renderPatternToWavBytes(project, loops = 2) {
    const proj = normalizeToDawProject(project);
    const sampleRate = 22050;
    const bpm = Math.max(60, Math.min(220, Number(proj.bpm) || 120));
    const stepDur = (60 / bpm) / 4;
    const songBars = (proj.mode === "song") ? getSongLengthBars(proj) : 0;

    let timelineSteps = []; // [{ patterns: [...], stepIdx }]
    if (songBars > 0) {
        for (let b = 0; b < songBars; b++) {
            const pats = [];
            (proj.playlist.tracks || []).forEach(tr => {
                if (tr.muted || !tr.clips) return;
                const patObj = proj.patterns.find(x => x.id === tr.clips[b]);
                if (patObj) pats.push(patObj);
            });
            for (let s = 0; s < 16; s++) timelineSteps.push({ patterns: pats, stepIdx: s });
        }
    } else {
        const curPat = proj.patterns.find(x => x.id === proj.activePatternId) || proj.patterns[0];
        const len = curPat ? (curPat.stepsCount || 16) : 16;
        for (let l = 0; l < Math.max(1, loops); l++) {
            for (let s = 0; s < len; s++) timelineSteps.push({ patterns: curPat ? [curPat] : [], stepIdx: s });
        }
    }

    const totalSamples = Math.floor((timelineSteps.length * stepDur + 0.6) * sampleRate);
    const pcmL = new Float32Array(totalSamples);
    const pcmR = new Float32Array(totalSamples);
    const anySolo = (proj.channels || []).some(c => c.solo);
    const masterVol = proj.mixer ? (Number(proj.mixer.masterVolume) || 0.85) : 0.85;

    const addSample = (idx, val, pan) => {
        if (idx < 0 || idx >= totalSamples) return;
        const p = Math.max(-1, Math.min(1, pan || 0));
        pcmL[idx] += val * (p <= 0 ? 1 : 1 - p);
        pcmR[idx] += val * (p >= 0 ? 1 : 1 + p);
    };

    timelineSteps.forEach((slot, globalStep) => {
        const startSample = Math.floor(globalStep * stepDur * sampleRate);
        slot.patterns.forEach(pat => {
            if (!pat || !pat.data) return;
            const pStep = slot.stepIdx % (pat.stepsCount || 16);
            (proj.channels || []).forEach(ch => {
                if (ch.muted || (anySolo && !ch.solo)) return;
                const cData = pat.data[ch.id];
                if (!cData) return;
                const def = getInstrumentDef(ch.type);
                const mixTr = proj.mixer?.tracks?.[(ch.mixerTrack || 1) - 1];
                if (mixTr && mixTr.muted) return;
                const vol = (Number(ch.volume) || 0.85) * (mixTr ? (Number(mixTr.volume) || 0.85) : 0.85) * masterVol;
                const pan = (Number(ch.pan) || 0) + (mixTr ? (Number(mixTr.pan) || 0) : 0);

                const triggers = [];
                if (Array.isArray(cData.notes) && cData.notes.length > 0) {
                    cData.notes.forEach(n => { if (n.step === pStep) triggers.push(n); });
                } else if (Array.isArray(cData.steps) && cData.steps[pStep]) {
                    triggers.push({ midi: def.defaultMidi || 60, len: 1, vel: 0.88 });
                }

                triggers.forEach(tr => {
                    const nVol = vol * (Number(tr.vel) || 0.85);
                    let drumType = def.wave === "oneshot" ? def.drumType : null;
                    if (def.wave === "drums") {
                        const fpc = FPC_DRUM_ROWS.find(r => r.midi === tr.midi);
                        drumType = fpc ? fpc.drum : "kick";
                    }

                    if (drumType) {
                        if (drumType === "kick") {
                            const len = Math.floor(0.22 * sampleRate);
                            for (let i = 0; i < len; i++) {
                                const t = i / sampleRate;
                                const f = 145 * Math.exp(-t * 16) + 40;
                                addSample(startSample + i, Math.sin(2 * Math.PI * f * t) * 0.55 * nVol * Math.exp(-t * 15), pan);
                            }
                        } else if (drumType === "snare") {
                            const len = Math.floor(0.14 * sampleRate);
                            for (let i = 0; i < len; i++) {
                                const t = i / sampleRate;
                                const n = (((i * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                                addSample(startSample + i, (n * 0.3 + Math.sin(2 * Math.PI * 190 * t) * 0.22) * nVol * Math.exp(-t * 22), pan);
                            }
                        } else if (drumType === "clap") {
                            const len = Math.floor(0.13 * sampleRate);
                            for (let i = 0; i < len; i++) {
                                const t = i / sampleRate;
                                const n = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                                addSample(startSample + i, n * 0.28 * nVol * Math.exp(-t * 24), pan);
                            }
                        } else {
                            const len = Math.floor(0.06 * sampleRate);
                            for (let i = 0; i < len; i++) {
                                const t = i / sampleRate;
                                const n = (((i * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
                                addSample(startSample + i, n * 0.14 * nVol * Math.exp(-t * 50), pan);
                            }
                        }
                    } else {
                        const dur = Math.max(0.12, (Number(tr.len) || 1) * stepDur + 0.08);
                        const len = Math.floor(dur * sampleRate);
                        const freq = midiToFreq(tr.midi || 60);
                        const wave = (ch.synth && ch.synth.wave) || def.wave || "triangle";
                        for (let i = 0; i < len; i++) {
                            const t = i / sampleRate;
                            const env = Math.min(1, t / 0.008) * Math.exp(-t * (def.id === "pad" ? 3.5 : 8));
                            let sVal = 0;
                            if (wave === "sawtooth") sVal = 2 * ((t * freq) - Math.floor(0.5 + t * freq));
                            else if (wave === "square") sVal = Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1;
                            else if (wave === "sine") sVal = Math.sin(2 * Math.PI * freq * t);
                            else sVal = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * t));
                            addSample(startSample + i, sVal * 0.22 * nVol * env, pan);
                        }
                    }
                });
            });
        });
    });

    // Write Stereo 16-bit WAV
    const numChannels = 2;
    const dataSize = totalSamples * numChannels * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
        // Soft limiter tanh
        const l = Math.tanh(pcmL[i]);
        const r = Math.tanh(pcmR[i]);
        view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
        offset += 2;
        view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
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
