// ===== DAW_UI.JS — FL Studio–стиль інтерфейс KovelDAW 98 (v10.0.0) =====
// Channel Rack, Piano Roll (з довжиною нот, акордами, гамами, Ghost Notes, Velocity),
// Playlist (Song Mode), Mixer (8 шин + Master + EQ/Filter/Dist/Delay/Reverb),
// Synth Editor, Browser (Шаблони/Інструменти), живий осцилограф та пік-метри без мерехтіння DOM!

import { escapeHtml } from "./economy.js?v=10.0.0";
import {
    DAW_INSTRUMENTS,
    DAW_SCALES,
    DAW_TEMPLATES,
    PIANO_ROLL_NOTES,
    FPC_DRUM_ROWS,
    getInstrumentDef,
    midiToLabel,
    createEmptyDawProject,
    createDawChannel,
    createDawPattern,
    createDawTemplate,
    ensurePatternChannelData,
    normalizeToDawProject,
    syncMixerToAudio,
    previewInstrumentNote,
    startPatternPlayback,
    stopPlayback,
    isPlayingId,
    getActivePlayStep,
    getActivePlayBar,
    getAudioAnalyser,
    getMixerPeaks,
    renderPatternToWavBytes,
    downloadBlobFile
} from "./daw_music.js?v=10.0.0";

const CHORD_INTERVALS = {
    single: [0],
    maj: [0, 4, 7],
    min: [0, 3, 7],
    dom7: [0, 4, 7, 10]
};

export function createDawController(deps) {
    const {
        saveFileToDesktop,
        renderDesktopIcons,
        saveGame,
        publishMusicTrack,
        getCurrentUser,
        openSoundKovel,
        sfx,
        showToast,
        onTitleChange
    } = deps;

    let project = createEmptyDawProject();
    let activeTab = "rack"; // "rack" | "pianoroll" | "playlist" | "mixer"
    let browserOpen = true;
    let activeChannelId = null;
    let synthSettingsChId = null;
    let selectedMixerTrack = 1;

    // Piano Roll UI state
    let prNoteLen = 2; // in 16th steps (1, 2, 4, 8)
    let prTool = "draw"; // "draw" | "erase"
    let prChord = "single"; // "single" | "maj" | "min" | "dom7"
    let prScale = "chromatic";
    let prGhostNotes = true;
    let prVelocity = 0.85;

    // Undo / Redo
    let undoStack = [];
    let redoStack = [];
    let tapTimes = [];
    let rafId = null;
    let mountedContainer = null;

    function pushUndo() {
        undoStack.push(JSON.stringify(project));
        if (undoStack.length > 25) undoStack.shift();
        redoStack = [];
    }

    function getActivePattern() {
        let pat = project.patterns.find(p => p.id === project.activePatternId);
        if (!pat && project.patterns.length) {
            pat = project.patterns[0];
            project.activePatternId = pat.id;
        }
        return pat;
    }

    function getActiveChannel() {
        if (!project.channels.length) return null;
        let ch = project.channels.find(c => c.id === activeChannelId);
        if (!ch) {
            ch = project.channels[0];
            activeChannelId = ch.id;
        }
        return ch;
    }

    function isDawVisible() {
        return Boolean(mountedContainer && document.body.contains(mountedContainer) && document.getElementById("fl-daw-root"));
    }

    function rerender() {
        if (!isDawVisible()) return;
        // Зберігаємо позицію скролу Piano Roll / Rack
        const prScroll = document.getElementById("fl-pr-scroll");
        const savedScrollTop = prScroll ? prScroll.scrollTop : null;
        const savedScrollLeft = prScroll ? prScroll.scrollLeft : null;

        mountedContainer.innerHTML = renderHTML();
        if (onTitleChange) onTitleChange(project.title);

        if (savedScrollTop !== null) {
            const prScrollNew = document.getElementById("fl-pr-scroll");
            if (prScrollNew) {
                prScrollNew.scrollTop = savedScrollTop;
                prScrollNew.scrollLeft = savedScrollLeft || 0;
            }
        }
        if (isPlayingId("daw_editor")) startMeterLoop();
    }

    // Легковагове оновлення LED-індикаторів кроку без перерендеру DOM!
    function updatePlayheadDOM(stepIdx, barIdx) {
        const root = document.getElementById("fl-daw-root");
        if (!root) return;

        // LCD display
        const lcd = document.getElementById("fl-lcd-time");
        if (lcd) {
            const bar = (project.mode === "song" ? barIdx : 0) + 1;
            const beat = Math.floor(stepIdx / 4) + 1;
            const sub = (stepIdx % 4) + 1;
            lcd.textContent = `${String(bar).padStart(2, "0")}:${String(beat).padStart(2, "0")}:${String(sub).padStart(2, "0")}`;
        }

        // Channel Rack LEDs & step highlights
        root.querySelectorAll(".fl-step-led.now, .fl-step-btn.now, .fl-pr-cell.now, .fl-pl-bar-hdr.now").forEach(el => {
            el.classList.remove("now");
        });
        root.querySelectorAll(`[data-step="${stepIdx}"]`).forEach(el => el.classList.add("now"));
        if (project.mode === "song") {
            root.querySelectorAll(`[data-pl-bar="${barIdx}"]`).forEach(el => el.classList.add("now"));
        }
    }

    // Живий осцилограф + Пік-метри мікшера (60fps canvas + CSS height)
    function startMeterLoop() {
        if (rafId) cancelAnimationFrame(rafId);
        const loop = () => {
            if (!isDawVisible()) { rafId = null; return; }
            const playing = isPlayingId("daw_editor");
            const peaks = getMixerPeaks();

            // Update Master & Insert peak bars
            const mBar = document.getElementById("fl-peak-master");
            if (mBar) mBar.style.height = `${Math.round(peaks.master * 100)}%`;
            for (let i = 0; i < 8; i++) {
                const bar = document.getElementById(`fl-peak-tr-${i + 1}`);
                if (bar) bar.style.height = `${Math.round(peaks.tracks[i] * 100)}%`;
            }

            // Draw oscilloscope
            const canvas = document.getElementById("fl-scope-canvas");
            if (canvas) {
                const ctx = canvas.getContext("2d");
                const w = canvas.width, h = canvas.height;
                ctx.fillStyle = "#0e1318";
                ctx.fillRect(0, 0, w, h);
                ctx.strokeStyle = "#1f2b36";
                ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

                const analyser = getAudioAnalyser();
                if (analyser && playing) {
                    const data = new Uint8Array(analyser.frequencyBinCount);
                    analyser.getByteTimeDomainData(data);
                    ctx.strokeStyle = "#ff9800";
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    const slice = w / data.length;
                    for (let i = 0; i < data.length; i++) {
                        const y = (data[i] / 128.0) * (h / 2);
                        if (i === 0) ctx.moveTo(0, y);
                        else ctx.lineTo(i * slice, y);
                    }
                    ctx.stroke();
                } else {
                    ctx.strokeStyle = "#2e7d32";
                    ctx.lineWidth = 1.2;
                    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
                }
            }

            if (playing || peaks.master > 0.01) {
                rafId = requestAnimationFrame(loop);
            } else {
                rafId = null;
            }
        };
        rafId = requestAnimationFrame(loop);
    }

    // ===== RENDER SECTIONS =====
    function renderTopBar() {
        const playing = isPlayingId("daw_editor");
        const pat = getActivePattern();
        const curStep = playing ? getActivePlayStep() : -1;
        const curBar = playing ? getActivePlayBar() : 0;
        const lcdStr = curStep >= 0
            ? `${String((project.mode === "song" ? curBar : 0) + 1).padStart(2, "0")}:${String(Math.floor(curStep / 4) + 1).padStart(2, "0")}:${String((curStep % 4) + 1).padStart(2, "0")}`
            : "01:01:01";

        return `
            <div class="fl-topbar">
                <div class="fl-brand">
                    <span class="fl-logo-dot">🥭</span>
                    <span class="fl-brand-title">KovelDAW <b>FL98</b></span>
                </div>

                <div class="fl-transport-group">
                    <div class="fl-mode-switch" title="Режим відтворення: PAT (поточний патерн) або SONG (весь Playlist)">
                        <button class="fl-mode-btn${project.mode === "pat" ? " active pat" : ""}" onclick="flSetMode('pat')">PAT</button>
                        <button class="fl-mode-btn${project.mode === "song" ? " active song" : ""}" onclick="flSetMode('song')">SONG</button>
                    </div>
                    <button class="fl-btn fl-play-btn${playing ? " playing" : ""}" onclick="flPlayToggle()" title="Старт / Стоп (Space)" ${project.channels.length === 0 ? "disabled" : ""}>
                        ${playing ? "⏹" : "▶"}
                    </button>
                    <button class="fl-btn${project.metronome ? " active" : ""}" onclick="flToggleMetronome()" title="Метроном">⏱️</button>
                </div>

                <div class="fl-lcd-group">
                    <div class="fl-lcd-box" title="Темп (BPM)">
                        <span class="fl-lcd-lbl">BPM</span>
                        <input type="number" class="fl-bpm-input" min="60" max="220" value="${project.bpm}" onchange="flSetBpm(this.value)">
                        <button class="fl-tap-btn" onclick="flTapTempo()" title="Настукати темп">TAP</button>
                    </div>
                    <div class="fl-lcd-box fl-time-box" title="Такт : Доля : Крок">
                        <span id="fl-lcd-time" class="fl-lcd-digits">${lcdStr}</span>
                    </div>
                    <canvas id="fl-scope-canvas" class="fl-scope" width="84" height="28" title="Живий осцилограф"></canvas>
                </div>

                <div class="fl-pat-group">
                    <span class="fl-mini-lbl">PAT:</span>
                    <select class="fl-select" onchange="flSelectPattern(this.value)">
                        ${project.patterns.map(p => `<option value="${p.id}"${p.id === project.activePatternId ? " selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
                    </select>
                    <button class="fl-btn" onclick="flAddPattern()" title="Новий патерн">+</button>
                    <button class="fl-btn" onclick="flClonePattern()" title="Клонувати патерн">📋</button>
                    <button class="fl-btn" onclick="flToggleStepsCount()" title="Довжина патерну: 16 або 32 кроки">${pat ? pat.stepsCount : 16}st</button>
                </div>

                <div class="fl-view-tabs">
                    <button class="fl-tab-btn${browserOpen ? " active" : ""}" onclick="flToggleBrowser()" title="Браузер інструментів і шаблонів">📂</button>
                    <button class="fl-tab-btn${activeTab === "rack" ? " active" : ""}" onclick="flSetTab('rack')" title="Channel Rack (Секвенсор)">🎛️ Rack</button>
                    <button class="fl-tab-btn${activeTab === "pianoroll" ? " active" : ""}" onclick="flSetTab('pianoroll')" title="Piano Roll">🎹 Piano</button>
                    <button class="fl-tab-btn${activeTab === "playlist" ? " active" : ""}" onclick="flSetTab('playlist')" title="Playlist (Аранжування треку)">🎞️ Playlist</button>
                    <button class="fl-tab-btn${activeTab === "mixer" ? " active" : ""}" onclick="flSetTab('mixer')" title="Mixer + Ефекти FX">🎚️ Mixer</button>
                </div>

                <div class="fl-util-group">
                    <label class="fl-swing-wrap" title="Swing (грув)">
                        <span>SWG</span>
                        <input type="range" min="0" max="60" value="${project.swing || 0}" oninput="flSetSwing(this.value)">
                    </label>
                    <button class="fl-btn" onclick="flUndo()" ${undoStack.length === 0 ? "disabled" : ""} title="Скасувати (Undo)">↩</button>
                    <button class="fl-btn" onclick="flRedo()" ${redoStack.length === 0 ? "disabled" : ""} title="Повторити (Redo)">↪</button>
                </div>
            </div>
        `;
    }

    function renderBrowser() {
        if (!browserOpen) return "";
        const synths = DAW_INSTRUMENTS.filter(i => i.category !== "Drums");
        const drums = DAW_INSTRUMENTS.filter(i => i.category === "Drums");
        return `
            <aside class="fl-browser">
                <div class="fl-browser-hdr">📂 BROWSER</div>
                <div class="fl-browser-sec">
                    <div class="fl-browser-cat">⚡ Шаблони проєктів</div>
                    ${DAW_TEMPLATES.map(t => `
                        <button class="fl-browser-item tpl" onclick="flLoadTemplate('${t.id}')" title="${escapeHtml(t.desc)}">
                            <span>${t.name}</span>
                        </button>
                    `).join("")}
                </div>
                <div class="fl-browser-sec">
                    <div class="fl-browser-cat">🎹 Синтезатори / Бас</div>
                    ${synths.map(inst => `
                        <button class="fl-browser-item" onclick="flAddInstrument('${inst.id}')">
                            <span class="fl-dot" style="background:${inst.color}"></span>
                            <span>${inst.icon} ${escapeHtml(inst.short)}</span>
                            <span class="fl-plus">+</span>
                        </button>
                    `).join("")}
                </div>
                <div class="fl-browser-sec">
                    <div class="fl-browser-cat">🥁 Ударні (Packs)</div>
                    ${drums.map(inst => `
                        <button class="fl-browser-item" onclick="flAddInstrument('${inst.id}')">
                            <span class="fl-dot" style="background:${inst.color}"></span>
                            <span>${inst.icon} ${escapeHtml(inst.short)}</span>
                            <span class="fl-plus">+</span>
                        </button>
                    `).join("")}
                </div>
            </aside>
        `;
    }

    function renderSynthDrawer(ch) {
        if (!ch || synthSettingsChId !== ch.id) return "";
        const def = getInstrumentDef(ch.type);
        const s = { ...(def.synth || {}), ...(ch.synth || {}) };
        const isDrum = def.wave === "oneshot" || def.wave === "drums";
        return `
            <div class="fl-synth-drawer">
                <div class="fl-synth-hdr">
                    <span>⚙️ <b>Channel Settings:</b> ${escapeHtml(ch.name)} (${escapeHtml(def.name)})</span>
                    <button class="fl-btn" onclick="flCloseSynthDrawer()">✕</button>
                </div>
                ${isDrum ? `
                    <div class="fl-synth-note">Ударний семпл/синтезатор — регулюйте гучність, панораму та ефекти на шині мікшера <b>Insert ${ch.mixerTrack}</b>.</div>
                ` : `
                    <div class="fl-synth-grid">
                        <label>Хвиля:
                            <select class="fl-select" onchange="flSetSynthParam('${ch.id}','wave',this.value)">
                                ${["sine","triangle","sawtooth","square"].map(w => `<option value="${w}"${s.wave === w ? " selected" : ""}>${w.toUpperCase()}</option>`).join("")}
                            </select>
                        </label>
                        <label>Cutoff (${Math.round(s.cutoff || 3500)} Hz)
                            <input type="range" min="200" max="12000" step="50" value="${s.cutoff || 3500}" oninput="flSetSynthParam('${ch.id}','cutoff',Number(this.value))">
                        </label>
                        <label>Resonance (${Number(s.res || 1).toFixed(1)})
                            <input type="range" min="0.5" max="12" step="0.5" value="${s.res || 1}" oninput="flSetSynthParam('${ch.id}','res',Number(this.value))">
                        </label>
                        <label>Detune (${Math.round(s.detune || 0)} c)
                            <input type="range" min="0" max="35" step="1" value="${s.detune || 0}" oninput="flSetSynthParam('${ch.id}','detune',Number(this.value))">
                        </label>
                        <label>Attack (${Number(s.attack || 0.01).toFixed(3)}s)
                            <input type="range" min="0.002" max="0.25" step="0.005" value="${s.attack || 0.01}" oninput="flSetSynthParam('${ch.id}','attack',Number(this.value))">
                        </label>
                        <label>Decay (${Number(s.decay || 0.2).toFixed(2)}s)
                            <input type="range" min="0.04" max="0.8" step="0.02" value="${s.decay || 0.2}" oninput="flSetSynthParam('${ch.id}','decay',Number(this.value))">
                        </label>
                        <label>Release (${Number(s.release || 0.16).toFixed(2)}s)
                            <input type="range" min="0.04" max="0.9" step="0.02" value="${s.release || 0.16}" oninput="flSetSynthParam('${ch.id}','release',Number(this.value))">
                        </label>
                    </div>
                `}
            </div>
        `;
    }

    function renderChannelRack() {
        const pat = getActivePattern();
        const stepsCount = pat ? (pat.stepsCount || 16) : 16;
        const playing = isPlayingId("daw_editor");
        const curStep = playing ? getActivePlayStep() : -1;

        if (!project.channels.length) {
            return `
                <div class="fl-empty-state">
                    <div class="fl-empty-icon">🥭</div>
                    <div class="fl-empty-title">KovelDAW 98 FL Edition — Чистий проєкт</div>
                    <div class="fl-empty-sub">Додайте інструменти з <b>Browser</b> зліва або завантажте готовий шаблон біта в один клік:</div>
                    <div class="fl-empty-btns">
                        <button class="fl-btn accent" onclick="flLoadTemplate('trap808')">🔥 Trap 808 (140 BPM)</button>
                        <button class="fl-btn accent" onclick="flLoadTemplate('synthwave98')">🌆 Synthwave 98</button>
                        <button class="fl-btn accent" onclick="flLoadTemplate('house')">🕺 Club House</button>
                        <button class="fl-btn" onclick="flAddInstrument('kick')">+ 🥁 Kick</button>
                        <button class="fl-btn" onclick="flAddInstrument('piano')">+ 🎹 FL Keys</button>
                    </div>
                </div>
            `;
        }

        const rowsHtml = project.channels.map(ch => {
            const def = getInstrumentDef(ch.type);
            const cData = ensurePatternChannelData(pat, ch.id, stepsCount);
            const hasPianoNotes = cData.notes && cData.notes.length > 0;
            const isSelected = ch.id === activeChannelId;

            let seqHtml = "";
            if (hasPianoNotes) {
                // FL Studio Mini Piano Roll Preview!
                const minMidi = Math.min(...cData.notes.map(n => n.midi));
                const maxMidi = Math.max(...cData.notes.map(n => n.midi));
                const span = Math.max(12, maxMidi - minMidi + 2);
                const bars = cData.notes.map(n => {
                    const leftPct = (n.step / stepsCount) * 100;
                    const widthPct = Math.max(4, ((n.len || 1) / stepsCount) * 100);
                    const topPct = 85 - ((n.midi - minMidi) / span) * 75;
                    return `<span class="fl-mini-note" style="left:${leftPct}%;width:${widthPct}%;top:${topPct}%;background:${ch.color}"></span>`;
                }).join("");
                seqHtml = `
                    <div class="fl-mini-pr" onclick="flOpenPianoRoll('${ch.id}')" title="Клікніть, щоб редагувати ноти у Piano Roll (${cData.notes.length} нот)">
                        ${bars}
                        <span class="fl-mini-pr-badge">🎹 Piano Roll (${cData.notes.length})</span>
                    </div>
                `;
            } else {
                const btns = Array.from({ length: stepsCount }, (_, s) => {
                    const on = Boolean(cData.steps[s]);
                    const grp = Math.floor(s / 4) % 2; // 0 = slate, 1 = maroon (classic FL!)
                    const isNow = s === curStep;
                    return `<button class="fl-step-btn grp-${grp}${on ? " on" : ""}${isNow ? " now" : ""}" data-step="${s}" onclick="flToggleStep('${ch.id}', ${s})"></button>`;
                }).join("");
                seqHtml = `<div class="fl-steps-row" style="grid-template-columns:repeat(${stepsCount}, minmax(18px, 1fr))">${btns}</div>`;
            }

            return `
                <div class="fl-ch-row${isSelected ? " selected" : ""}">
                    <div class="fl-ch-controls">
                        <button class="fl-led-btn${ch.muted ? "" : " on"}" onclick="flToggleMute('${ch.id}')" title="Mute / Unmute"></button>
                        <button class="fl-solo-btn${ch.solo ? " on" : ""}" onclick="flToggleSolo('${ch.id}')" title="Solo">S</button>
                        <input type="range" class="fl-micro-slider" min="-1" max="1" step="0.1" value="${ch.pan || 0}" oninput="flSetChPan('${ch.id}', this.value)" title="Pan (L/R)">
                        <input type="range" class="fl-micro-slider" min="0" max="1.1" step="0.05" value="${ch.volume}" oninput="flSetChVol('${ch.id}', this.value)" title="Гучність каналу">
                        <button class="fl-mix-badge" onclick="flCycleMixerTrack('${ch.id}')" title="Шина мікшера (клік — змінити Insert 1..8)">${ch.mixerTrack}</button>
                        <button class="fl-ch-name-btn" style="border-left:4px solid ${ch.color}" onclick="flOpenPianoRoll('${ch.id}')" title="Відкрити Piano Roll для ${escapeHtml(ch.name)}">
                            ${def.icon} ${escapeHtml(ch.name)}
                        </button>
                        <button class="fl-mini-act" onclick="flToggleSynthDrawer('${ch.id}')" title="Налаштування синтезатора (ADSR / Filter)">⚙️</button>
                        <button class="fl-mini-act" onclick="flFillSteps('${ch.id}', 4)" title="Заповнити кожні 4 кроки (4x4)">4</button>
                        <button class="fl-mini-act" onclick="flFillSteps('${ch.id}', 2)" title="Заповнити кожні 2 кроки">2</button>
                        <button class="fl-mini-act" onclick="flClearChannel('${ch.id}')" title="Очистити канал">🧹</button>
                        <button class="fl-mini-act del" onclick="flRemoveChannel('${ch.id}')" title="Видалити канал">×</button>
                    </div>
                    ${seqHtml}
                </div>
                ${renderSynthDrawer(ch)}
            `;
        }).join("");

        const ledRow = Array.from({ length: stepsCount }, (_, s) => `
            <div class="fl-step-led${s % 4 === 0 ? " beat" : ""}${s === curStep ? " now" : ""}" data-step="${s}"></div>
        `).join("");

        return `
            <div class="fl-panel-wrap">
                <div class="fl-panel-hdr">
                    <span>🎛️ <b>CHANNEL RACK</b> — ${escapeHtml(pat.name)} (${stepsCount} кроків)</span>
                    <div class="fl-panel-hdr-acts">
                        <span class="fl-hint-txt">Клік по назві каналу → Piano Roll • Цифра (1–8) → шина Mixer</span>
                    </div>
                </div>
                <div class="fl-rack-list">
                    ${rowsHtml}
                    <div class="fl-led-track">
                        <div class="fl-led-spacer"></div>
                        <div class="fl-led-cells" style="grid-template-columns:repeat(${stepsCount}, minmax(18px, 1fr))">${ledRow}</div>
                    </div>
                </div>
            </div>
        `;
    }

    function renderPianoRoll() {
        const ch = getActiveChannel();
        const pat = getActivePattern();
        if (!ch || !pat) {
            return `<div class="fl-empty-state"><div class="fl-empty-title">Додайте хоча б один інструмент у Channel Rack!</div></div>`;
        }
        const def = getInstrumentDef(ch.type);
        const stepsCount = pat.stepsCount || 16;
        const cData = ensurePatternChannelData(pat, ch.id, stepsCount);
        const playing = isPlayingId("daw_editor");
        const curStep = playing ? getActivePlayStep() : -1;
        const scaleObj = DAW_SCALES.find(s => s.id === prScale) || DAW_SCALES[0];

        // Ghost notes from other channels in the same pattern
        const ghostMap = new Set();
        if (prGhostNotes && def.wave !== "drums") {
            project.channels.forEach(other => {
                if (other.id === ch.id) return;
                const od = pat.data?.[other.id];
                if (od && Array.isArray(od.notes)) {
                    od.notes.forEach(n => {
                        for (let k = 0; k < (n.len || 1); k++) ghostMap.add(`${n.midi}_${n.step + k}`);
                    });
                }
            });
        }

        // Determine rows: FPC 8 drums OR full 36 chromatic keys
        const rows = def.wave === "drums" ? FPC_DRUM_ROWS : PIANO_ROLL_NOTES;

        // Build lookup map of active notes for fast rendering
        const noteStartMap = new Map(); // "midi_step" -> noteObj
        const noteCoveredSet = new Set();
        cData.notes.forEach(n => {
            noteStartMap.set(`${n.midi}_${n.step}`, n);
            for (let k = 1; k < (n.len || 1); k++) noteCoveredSet.add(`${n.midi}_${n.step + k}`);
        });

        const gridRowsHtml = rows.map(row => {
            const inScale = def.wave === "drums" || scaleObj.intervals.includes(row.midi % 12);
            const cellsHtml = Array.from({ length: stepsCount }, (_, s) => {
                const key = `${row.midi}_${s}`;
                const nStart = noteStartMap.get(key);
                const isCovered = noteCoveredSet.has(key);
                const isGhost = !nStart && !isCovered && ghostMap.has(key);
                const isBeat = s % 4 === 0;
                const isNow = s === curStep;

                let noteBar = "";
                if (nStart) {
                    const spanSteps = Math.min(nStart.len || 1, stepsCount - s);
                    const widthCalc = `calc(${spanSteps * 100}% + ${(spanSteps - 1) * 1}px)`;
                    noteBar = `<span class="fl-pr-note" style="width:${widthCalc};background:${ch.color}" title="${row.label} (довжина ${spanSteps}, vel ${Math.round((nStart.vel || 0.85) * 100)}%)">${row.label}</span>`;
                }

                return `<div class="fl-pr-cell${isBeat ? " beat" : ""}${isNow ? " now" : ""}${isGhost ? " ghost" : ""}${!inScale ? " out-scale" : ""}" data-step="${s}" onclick="flPrCellClick(${row.midi}, ${s})">${noteBar}</div>`;
            }).join("");

            return `
                <div class="fl-pr-row${row.isBlack ? " black-row" : ""}">
                    <button class="fl-piano-key${row.isBlack ? " black" : ""}${row.label.startsWith("C") && !row.isBlack ? " c-key" : ""}" onclick="flPrPreviewMidi(${row.midi})">${row.label}</button>
                    <div class="fl-pr-cells" style="grid-template-columns:repeat(${stepsCount}, minmax(26px, 1fr))">${cellsHtml}</div>
                </div>
            `;
        }).join("");

        // Velocity lane per step (shows highest velocity note at each step)
        const velCells = Array.from({ length: stepsCount }, (_, s) => {
            const notesAtStep = cData.notes.filter(n => n.step === s);
            const vel = notesAtStep.length ? notesAtStep[0].vel : 0;
            const hPct = Math.round(vel * 100);
            return `
                <div class="fl-vel-col" onclick="flPrStepVelocity(${s}, event)" title="Клікніть, щоб змінити гучність (Velocity) кроку ${s + 1}">
                    ${vel > 0 ? `<div class="fl-vel-bar" style="height:${hPct}%;background:${ch.color}"></div>` : ""}
                </div>
            `;
        }).join("");

        return `
            <div class="fl-panel-wrap fl-pr-wrap">
                <div class="fl-panel-hdr fl-pr-toolbar">
                    <select class="fl-select" onchange="flSelectChannel(this.value)" title="Канал для редагування">
                        ${project.channels.map(c => `<option value="${c.id}"${c.id === ch.id ? " selected" : ""}>${getInstrumentDef(c.type).icon} ${escapeHtml(c.name)}</option>`).join("")}
                    </select>
                    <div class="fl-seg">
                        <button class="fl-btn${prTool === "draw" ? " active" : ""}" onclick="flPrSetTool('draw')" title="Малювати ноти">✏️</button>
                        <button class="fl-btn${prTool === "erase" ? " active" : ""}" onclick="flPrSetTool('erase')" title="Стерти ноти">🧽</button>
                    </div>
                    <label class="fl-mini-ctrl">Довж:
                        <select class="fl-select" onchange="flPrSetLen(this.value)">
                            <option value="1"${prNoteLen === 1 ? " selected" : ""}>1/16</option>
                            <option value="2"${prNoteLen === 2 ? " selected" : ""}>1/8</option>
                            <option value="4"${prNoteLen === 4 ? " selected" : ""}>1/4</option>
                            <option value="8"${prNoteLen === 8 ? " selected" : ""}>1/2</option>
                        </select>
                    </label>
                    <label class="fl-mini-ctrl">Акорд:
                        <select class="fl-select" onchange="flPrSetChord(this.value)">
                            <option value="single"${prChord === "single" ? " selected" : ""}>1 нота</option>
                            <option value="maj"${prChord === "maj" ? " selected" : ""}>Major</option>
                            <option value="min"${prChord === "min" ? " selected" : ""}>Minor</option>
                            <option value="dom7"${prChord === "dom7" ? " selected" : ""}>7th</option>
                        </select>
                    </label>
                    <label class="fl-mini-ctrl">Гама:
                        <select class="fl-select" onchange="flPrSetScale(this.value)">
                            ${DAW_SCALES.map(sc => `<option value="${sc.id}"${prScale === sc.id ? " selected" : ""}>${escapeHtml(sc.name)}</option>`).join("")}
                        </select>
                    </label>
                    <div class="fl-seg">
                        <button class="fl-btn" onclick="flPrTranspose(-12)" title="На октаву вниз">-8va</button>
                        <button class="fl-btn" onclick="flPrTranspose(-1)" title="На півтон вниз">-1</button>
                        <button class="fl-btn" onclick="flPrTranspose(1)" title="На півтон вгору">+1</button>
                        <button class="fl-btn" onclick="flPrTranspose(12)" title="На октаву вгору">+8va</button>
                    </div>
                    <button class="fl-btn${prGhostNotes ? " active" : ""}" onclick="flPrToggleGhost()" title="Ghost Notes (ноти інших каналів)">👻</button>
                    <button class="fl-btn danger" onclick="flClearChannel('${ch.id}')" title="Очистити всі ноти">🧹</button>
                </div>

                <div id="fl-pr-scroll" class="fl-pr-scroll">
                    <div class="fl-pr-grid">${gridRowsHtml}</div>
                </div>

                <div class="fl-vel-lane">
                    <div class="fl-vel-lbl">VEL</div>
                    <div class="fl-vel-cells" style="grid-template-columns:repeat(${stepsCount}, minmax(26px, 1fr))">${velCells}</div>
                </div>
            </div>
        `;
    }

    function renderPlaylist() {
        const bars = project.playlist.bars || 16;
        const playing = isPlayingId("daw_editor") && project.mode === "song";
        const curBar = playing ? getActivePlayBar() : -1;

        const patPalette = project.patterns.map(p => `
            <button class="fl-pat-chip${p.id === project.activePatternId ? " active" : ""}" style="border-left:4px solid ${p.color}" onclick="flSelectPattern('${p.id}')">
                ${escapeHtml(p.name)}
            </button>
        `).join("");

        const rulerCells = Array.from({ length: bars }, (_, b) => `
            <div class="fl-pl-bar-hdr${b === curBar ? " now" : ""}" data-pl-bar="${b}">${b + 1}</div>
        `).join("");

        const trackRows = project.playlist.tracks.map(tr => {
            const cells = Array.from({ length: bars }, (_, b) => {
                const patId = tr.clips ? tr.clips[b] : null;
                const patObj = patId ? project.patterns.find(p => p.id === patId) : null;
                return `
                    <div class="fl-pl-cell${b % 4 === 0 ? " bar4" : ""}" onclick="flPlaylistToggleClip(${tr.id}, ${b})">
                        ${patObj ? `<div class="fl-pl-clip" style="background:${patObj.color}">${escapeHtml(patObj.name)}</div>` : ""}
                    </div>
                `;
            }).join("");
            return `
                <div class="fl-pl-row${tr.muted ? " muted" : ""}">
                    <div class="fl-pl-track-hdr">
                        <button class="fl-led-btn${tr.muted ? "" : " on"}" onclick="flPlaylistToggleMute(${tr.id})" title="Mute Track"></button>
                        <span>${escapeHtml(tr.name)}</span>
                    </div>
                    <div class="fl-pl-cells" style="grid-template-columns:repeat(${bars}, minmax(58px, 1fr))">${cells}</div>
                </div>
            `;
        }).join("");

        return `
            <div class="fl-panel-wrap">
                <div class="fl-panel-hdr">
                    <span>🎞️ <b>PLAYLIST (SONG ARRANGEMENT)</b> — клікайте по сітці, щоб розставляти патерни</span>
                    <div class="fl-panel-hdr-acts">
                        <button class="fl-btn${project.mode === "song" ? " active" : ""}" onclick="flSetMode('song')">▶ Режим SONG</button>
                        <button class="fl-btn" onclick="flPlaylistAddBars()">+4 такти</button>
                        <button class="fl-btn danger" onclick="flPlaylistClear()">🧹 Очистити</button>
                    </div>
                </div>
                <div class="fl-pl-palette">
                    <span class="fl-mini-lbl">Пензель патерну:</span>
                    ${patPalette}
                    <button class="fl-btn" onclick="flAddPattern()">+ Новий патерн</button>
                </div>
                <div class="fl-pl-scroll">
                    <div class="fl-pl-ruler">
                        <div class="fl-pl-track-hdr">BARS</div>
                        <div class="fl-pl-cells" style="grid-template-columns:repeat(${bars}, minmax(58px, 1fr))">${rulerCells}</div>
                    </div>
                    ${trackRows}
                </div>
            </div>
        `;
    }

    function renderMixer() {
        const mixer = project.mixer;
        const selTrack = mixer.tracks.find(t => t.id === selectedMixerTrack) || mixer.tracks[0];

        const stripsHtml = mixer.tracks.map(t => {
            const assigned = project.channels.filter(c => c.mixerTrack === t.id).map(c => c.name);
            const isSel = t.id === selectedMixerTrack;
            const hasFx = (t.eqLow || t.eqMid || t.eqHigh || t.dist > 0 || t.delayMix > 0 || t.reverbMix > 0 || t.filterCutoff < 11500);
            return `
                <div class="fl-mix-strip${isSel ? " selected" : ""}" onclick="flMixerSelect(${t.id})">
                    <div class="fl-mix-title">Ins ${t.id}${hasFx ? " <span class='fl-fx-dot' title='Активні ефекти'>●</span>" : ""}</div>
                    <div class="fl-mix-sub" title="${escapeHtml(assigned.join(", "))}">${assigned.length ? escapeHtml(assigned[0].slice(0, 8)) : "—"}</div>
                    <div class="fl-mix-meter-fader">
                        <div class="fl-peak-wrap"><div id="fl-peak-tr-${t.id}" class="fl-peak-fill" style="height:0%"></div></div>
                        <input type="range" class="fl-v-fader" min="0" max="1.2" step="0.02" value="${t.volume}" oninput="flMixerSetParam(${t.id}, 'volume', Number(this.value))" onclick="event.stopPropagation()">
                    </div>
                    <input type="range" class="fl-mix-pan" min="-1" max="1" step="0.1" value="${t.pan}" oninput="flMixerSetParam(${t.id}, 'pan', Number(this.value))" onclick="event.stopPropagation()" title="Pan">
                    <div class="fl-mix-btns">
                        <button class="fl-led-btn${t.muted ? "" : " on"}" onclick="event.stopPropagation(); flMixerToggleMute(${t.id})" title="Mute"></button>
                        <button class="fl-solo-btn${t.solo ? " on" : ""}" onclick="event.stopPropagation(); flMixerToggleSolo(${t.id})" title="Solo">S</button>
                    </div>
                </div>
            `;
        }).join("");

        return `
            <div class="fl-panel-wrap">
                <div class="fl-panel-hdr">
                    <span>🎚️ <b>MIXER & FX RACK</b> — 8 Insert шин + Master Limiter</span>
                </div>
                <div class="fl-mixer-layout">
                    <div class="fl-mixer-strips">
                        <div class="fl-mix-strip master">
                            <div class="fl-mix-title">MASTER</div>
                            <div class="fl-mix-sub">Limiter</div>
                            <div class="fl-mix-meter-fader">
                                <div class="fl-peak-wrap"><div id="fl-peak-master" class="fl-peak-fill" style="height:0%"></div></div>
                                <input type="range" class="fl-v-fader" min="0" max="1.2" step="0.02" value="${mixer.masterVolume}" oninput="flMixerSetMaster(Number(this.value))">
                            </div>
                            <div class="fl-mix-db">${Math.round(mixer.masterVolume * 100)}%</div>
                        </div>
                        ${stripsHtml}
                    </div>

                    <div class="fl-fx-rack">
                        <div class="fl-fx-hdr">🎛️ FX RACK — <b>Insert ${selTrack.id}</b></div>
                        <div class="fl-fx-slot">
                            <div class="fl-fx-name">📊 Fruity Parametric EQ</div>
                            <label>Low (${selTrack.eqLow > 0 ? "+" : ""}${selTrack.eqLow} dB)
                                <input type="range" min="-12" max="12" step="1" value="${selTrack.eqLow}" oninput="flMixerSetParam(${selTrack.id},'eqLow',Number(this.value))">
                            </label>
                            <label>Mid (${selTrack.eqMid > 0 ? "+" : ""}${selTrack.eqMid} dB)
                                <input type="range" min="-12" max="12" step="1" value="${selTrack.eqMid}" oninput="flMixerSetParam(${selTrack.id},'eqMid',Number(this.value))">
                            </label>
                            <label>High (${selTrack.eqHigh > 0 ? "+" : ""}${selTrack.eqHigh} dB)
                                <input type="range" min="-12" max="12" step="1" value="${selTrack.eqHigh}" oninput="flMixerSetParam(${selTrack.id},'eqHigh',Number(this.value))">
                            </label>
                        </div>
                        <div class="fl-fx-slot">
                            <div class="fl-fx-name">🌊 Fruity Love Philter (LPF)</div>
                            <label>Cutoff (${Math.round(selTrack.filterCutoff)} Hz)
                                <input type="range" min="200" max="12000" step="100" value="${selTrack.filterCutoff}" oninput="flMixerSetParam(${selTrack.id},'filterCutoff',Number(this.value))">
                            </label>
                            <label>Resonance (${Number(selTrack.filterRes).toFixed(1)})
                                <input type="range" min="0.5" max="12" step="0.5" value="${selTrack.filterRes}" oninput="flMixerSetParam(${selTrack.id},'filterRes',Number(this.value))">
                            </label>
                        </div>
                        <div class="fl-fx-slot">
                            <div class="fl-fx-name">🔥 Sends & Saturation</div>
                            <label>Fast Dist (${Math.round((selTrack.dist || 0) * 100)}%)
                                <input type="range" min="0" max="1" step="0.05" value="${selTrack.dist || 0}" oninput="flMixerSetParam(${selTrack.id},'dist',Number(this.value))">
                            </label>
                            <label>Fruity Delay (${Math.round((selTrack.delayMix || 0) * 100)}%)
                                <input type="range" min="0" max="0.8" step="0.05" value="${selTrack.delayMix || 0}" oninput="flMixerSetParam(${selTrack.id},'delayMix',Number(this.value))">
                            </label>
                            <label>Fruity Reverb (${Math.round((selTrack.reverbMix || 0) * 100)}%)
                                <input type="range" min="0" max="0.8" step="0.05" value="${selTrack.reverbMix || 0}" oninput="flMixerSetParam(${selTrack.id},'reverbMix',Number(this.value))">
                            </label>
                        </div>
                        <button class="fl-btn" onclick="flMixerResetTrack(${selTrack.id})">↺ Скинути FX</button>
                    </div>
                </div>
            </div>
        `;
    }

    function renderFooter() {
        const disabled = project.channels.length === 0 ? "disabled" : "";
        return `
            <div class="fl-footer">
                <div class="fl-footer-left">
                    <span class="fl-mini-lbl">Проєкт:</span>
                    <input type="text" class="fl-title-input" value="${escapeHtml(project.title)}" oninput="flSetTitle(this.value)" placeholder="Назва треку...">
                </div>
                <div class="fl-footer-acts">
                    <button class="fl-btn" onclick="flSaveProject()" ${disabled}>🎛️ Зберегти .kdaw</button>
                    <button class="fl-btn" onclick="flRenderToDesktop()" ${disabled}>🎵 .WAV на Стіл</button>
                    <button class="fl-btn" onclick="flDownloadWav()" ${disabled}>⬇️ .WAV на ПК</button>
                    <button class="fl-btn accent" onclick="flPublish()" ${disabled}>🚀 В SoundKovel</button>
                </div>
            </div>
        `;
    }

    function renderHTML() {
        let mainHtml = "";
        if (activeTab === "rack") mainHtml = renderChannelRack();
        else if (activeTab === "pianoroll") mainHtml = renderPianoRoll();
        else if (activeTab === "playlist") mainHtml = renderPlaylist();
        else if (activeTab === "mixer") mainHtml = renderMixer();

        return `
            <div id="fl-daw-root" class="fl-daw-root">
                ${renderTopBar()}
                <div class="fl-workspace">
                    ${renderBrowser()}
                    <main class="fl-main-pane">${mainHtml}</main>
                </div>
                ${renderFooter()}
            </div>
        `;
    }

    // ===== GLOBAL HANDLERS =====
    window.flSetTab = function (tab) { activeTab = tab; rerender(); };
    window.flToggleBrowser = function () { browserOpen = !browserOpen; rerender(); };
    window.flSetMode = function (mode) {
        project.mode = mode === "song" ? "song" : "pat";
        rerender();
    };
    window.flToggleMetronome = function () { project.metronome = !project.metronome; rerender(); };
    window.flSetBpm = function (val) { project.bpm = Math.max(60, Math.min(220, Number(val) || 120)); };
    window.flSetSwing = function (val) { project.swing = Math.max(0, Math.min(60, Number(val) || 0)); };
    window.flSetTitle = function (val) {
        project.title = String(val || "").slice(0, 40);
        if (onTitleChange) onTitleChange(project.title);
    };
    window.flTapTempo = function () {
        const now = performance.now();
        tapTimes = tapTimes.filter(t => now - t < 2500);
        tapTimes.push(now);
        if (tapTimes.length >= 2) {
            let sum = 0;
            for (let i = 1; i < tapTimes.length; i++) sum += tapTimes[i] - tapTimes[i - 1];
            const avg = sum / (tapTimes.length - 1);
            project.bpm = Math.max(60, Math.min(220, Math.round(60000 / avg)));
            rerender();
        }
    };

    window.flPlayToggle = function () {
        if (isPlayingId("daw_editor")) {
            stopPlayback();
            rerender();
        } else {
            if (!project.channels.length) return;
            startPatternPlayback("daw_editor", project, (stepIdx, barIdx) => {
                updatePlayheadDOM(stepIdx, barIdx);
            });
            rerender();
            startMeterLoop();
        }
    };

    window.flUndo = function () {
        if (!undoStack.length) return;
        redoStack.push(JSON.stringify(project));
        project = normalizeToDawProject(JSON.parse(undoStack.pop()));
        syncMixerToAudio(project);
        rerender();
    };
    window.flRedo = function () {
        if (!redoStack.length) return;
        undoStack.push(JSON.stringify(project));
        project = normalizeToDawProject(JSON.parse(redoStack.pop()));
        syncMixerToAudio(project);
        rerender();
    };

    window.flLoadTemplate = function (tplId) {
        stopPlayback();
        pushUndo();
        project = createDawTemplate(tplId);
        activeChannelId = project.channels[0]?.id || null;
        synthSettingsChId = null;
        syncMixerToAudio(project);
        rerender();
        if (showToast) showToast(`🥭 Завантажено шаблон «${project.title}»!`);
    };

    // Patterns
    window.flSelectPattern = function (patId) { project.activePatternId = patId; rerender(); };
    window.flAddPattern = function () {
        pushUndo();
        const nextNum = project.patterns.length + 1;
        const p = createDawPattern(nextNum);
        project.patterns.push(p);
        project.activePatternId = p.id;
        rerender();
    };
    window.flClonePattern = function () {
        const cur = getActivePattern();
        if (!cur) return;
        pushUndo();
        const nextNum = project.patterns.length + 1;
        const clone = createDawPattern(nextNum, `${cur.name} (Copy)`);
        clone.stepsCount = cur.stepsCount || 16;
        clone.data = JSON.parse(JSON.stringify(cur.data || {}));
        project.patterns.push(clone);
        project.activePatternId = clone.id;
        rerender();
    };
    window.flToggleStepsCount = function () {
        const pat = getActivePattern();
        if (!pat) return;
        pushUndo();
        pat.stepsCount = (pat.stepsCount === 32) ? 16 : 32;
        project.channels.forEach(ch => ensurePatternChannelData(pat, ch.id, pat.stepsCount));
        rerender();
    };

    // Channels
    window.flAddInstrument = function (typeId) {
        pushUndo();
        const nextMixer = ((project.channels.length) % 8) + 1;
        const ch = createDawChannel(typeId, nextMixer);
        project.channels.push(ch);
        activeChannelId = ch.id;
        previewInstrumentNote(typeId, 0, 0.85, false, ch);
        rerender();
    };
    window.flRemoveChannel = function (chId) {
        pushUndo();
        project.channels = project.channels.filter(c => c.id !== chId);
        if (activeChannelId === chId) activeChannelId = project.channels[0]?.id || null;
        if (synthSettingsChId === chId) synthSettingsChId = null;
        if (!project.channels.length) stopPlayback();
        rerender();
    };
    window.flSelectChannel = function (chId) { activeChannelId = chId; rerender(); };
    window.flOpenPianoRoll = function (chId) { activeChannelId = chId; activeTab = "pianoroll"; rerender(); };
    window.flToggleSynthDrawer = function (chId) {
        synthSettingsChId = (synthSettingsChId === chId) ? null : chId;
        rerender();
    };
    window.flCloseSynthDrawer = function () { synthSettingsChId = null; rerender(); };
    window.flSetSynthParam = function (chId, key, val) {
        const ch = project.channels.find(c => c.id === chId);
        if (!ch) return;
        if (!ch.synth) ch.synth = {};
        ch.synth[key] = val;
    };
    window.flToggleMute = function (chId) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) { ch.muted = !ch.muted; rerender(); }
    };
    window.flToggleSolo = function (chId) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) { ch.solo = !ch.solo; rerender(); }
    };
    window.flSetChVol = function (chId, val) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) ch.volume = Math.max(0, Math.min(1.1, Number(val) || 0.85));
    };
    window.flSetChPan = function (chId, val) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) ch.pan = Math.max(-1, Math.min(1, Number(val) || 0));
    };
    window.flCycleMixerTrack = function (chId) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) { ch.mixerTrack = (ch.mixerTrack % 8) + 1; rerender(); }
    };
    window.flToggleStep = function (chId, stepIdx) {
        const pat = getActivePattern();
        const ch = project.channels.find(c => c.id === chId);
        if (!pat || !ch) return;
        const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);
        cData.steps[stepIdx] = cData.steps[stepIdx] ? 0 : 1;
        if (cData.steps[stepIdx]) previewInstrumentNote(ch.type, 0, ch.volume, false, ch);
        rerender();
    };
    window.flFillSteps = function (chId, interval) {
        const pat = getActivePattern();
        const ch = project.channels.find(c => c.id === chId);
        if (!pat || !ch) return;
        pushUndo();
        const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);
        cData.notes = [];
        cData.steps = Array.from({ length: pat.stepsCount || 16 }, (_, i) => (i % interval === 0 ? 1 : 0));
        rerender();
    };
    window.flClearChannel = function (chId) {
        const pat = getActivePattern();
        if (!pat) return;
        pushUndo();
        const cData = ensurePatternChannelData(pat, chId, pat.stepsCount);
        cData.steps = new Array(pat.stepsCount || 16).fill(0);
        cData.notes = [];
        rerender();
    };

    // Piano Roll handlers
    window.flPrSetTool = function (t) { prTool = t; rerender(); };
    window.flPrSetLen = function (l) { prNoteLen = Math.max(1, Math.min(8, Number(l) || 2)); };
    window.flPrSetChord = function (c) { prChord = c; };
    window.flPrSetScale = function (s) { prScale = s; rerender(); };
    window.flPrToggleGhost = function () { prGhostNotes = !prGhostNotes; rerender(); };
    window.flPrPreviewMidi = function (midi) {
        const ch = getActiveChannel();
        if (ch) previewInstrumentNote(ch.type, midi, ch.volume, true, ch);
    };
    window.flPrCellClick = function (midi, stepIdx) {
        const ch = getActiveChannel();
        const pat = getActivePattern();
        if (!ch || !pat) return;
        pushUndo();
        const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);

        // Check if clicking an existing note (at start or covered span)
        const existingIdx = cData.notes.findIndex(n => n.midi === midi && stepIdx >= n.step && stepIdx < n.step + (n.len || 1));
        if (existingIdx >= 0 || prTool === "erase") {
            if (existingIdx >= 0) cData.notes.splice(existingIdx, 1);
            rerender();
            return;
        }

        const def = getInstrumentDef(ch.type);
        const intervals = def.wave === "drums" ? [0] : (CHORD_INTERVALS[prChord] || [0]);
        intervals.forEach(off => {
            const targetMidi = midi + off;
            if (def.wave !== "drums" && (targetMidi > 83 || targetMidi < 48)) return;
            if (!cData.notes.some(n => n.midi === targetMidi && n.step === stepIdx)) {
                cData.notes.push({ step: stepIdx, midi: targetMidi, len: def.wave === "drums" ? 1 : prNoteLen, vel: prVelocity });
            }
            previewInstrumentNote(ch.type, targetMidi, ch.volume, true, ch);
        });
        rerender();
    };
    window.flPrTranspose = function (semitones) {
        const ch = getActiveChannel();
        const pat = getActivePattern();
        if (!ch || !pat) return;
        const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);
        if (!cData.notes.length) return;
        pushUndo();
        cData.notes.forEach(n => { n.midi = Math.max(48, Math.min(83, n.midi + semitones)); });
        rerender();
    };
    window.flPrStepVelocity = function (stepIdx, ev) {
        const ch = getActiveChannel();
        const pat = getActivePattern();
        if (!ch || !pat) return;
        const cData = ensurePatternChannelData(pat, ch.id, pat.stepsCount);
        const notesAtStep = cData.notes.filter(n => n.step === stepIdx);
        if (!notesAtStep.length) return;
        const rect = ev.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0.15, Math.min(1, 1 - (ev.clientY - rect.top) / rect.height));
        notesAtStep.forEach(n => { n.vel = Math.round(ratio * 100) / 100; });
        rerender();
    };

    // Playlist handlers
    window.flPlaylistToggleClip = function (trackId, barIdx) {
        const tr = project.playlist.tracks.find(t => t.id === trackId);
        if (!tr) return;
        pushUndo();
        if (!tr.clips) tr.clips = {};
        if (tr.clips[barIdx]) delete tr.clips[barIdx];
        else tr.clips[barIdx] = project.activePatternId;
        rerender();
    };
    window.flPlaylistToggleMute = function (trackId) {
        const tr = project.playlist.tracks.find(t => t.id === trackId);
        if (tr) { tr.muted = !tr.muted; rerender(); }
    };
    window.flPlaylistAddBars = function () {
        project.playlist.bars = Math.min(32, (project.playlist.bars || 16) + 4);
        rerender();
    };
    window.flPlaylistClear = function () {
        pushUndo();
        project.playlist.tracks.forEach(tr => { tr.clips = {}; });
        rerender();
    };

    // Mixer handlers
    window.flMixerSelect = function (id) { selectedMixerTrack = id; rerender(); };
    window.flMixerSetMaster = function (val) {
        project.mixer.masterVolume = Math.max(0, Math.min(1.2, val));
        syncMixerToAudio(project);
    };
    window.flMixerSetParam = function (trackId, key, val) {
        const tr = project.mixer.tracks.find(t => t.id === trackId);
        if (!tr) return;
        tr[key] = val;
        syncMixerToAudio(project);
    };
    window.flMixerToggleMute = function (trackId) {
        const tr = project.mixer.tracks.find(t => t.id === trackId);
        if (tr) { tr.muted = !tr.muted; syncMixerToAudio(project); rerender(); }
    };
    window.flMixerToggleSolo = function (trackId) {
        const tr = project.mixer.tracks.find(t => t.id === trackId);
        if (tr) { tr.solo = !tr.solo; syncMixerToAudio(project); rerender(); }
    };
    window.flMixerResetTrack = function (trackId) {
        const tr = project.mixer.tracks.find(t => t.id === trackId);
        if (!tr) return;
        tr.eqLow = 0; tr.eqMid = 0; tr.eqHigh = 0;
        tr.filterCutoff = 12000; tr.filterRes = 1;
        tr.dist = 0; tr.delayMix = 0; tr.reverbMix = 0;
        syncMixerToAudio(project);
        rerender();
    };

    // Save / Export / Publish
    window.flSaveProject = async function () {
        let fname = (project.title || "проєкт").trim();
        if (!fname.toLowerCase().endsWith(".kdaw")) fname += ".kdaw";
        saveFileToDesktop(fname, "kdaw", JSON.parse(JSON.stringify(project)));
        renderDesktopIcons();
        await saveGame();
        if (showToast) showToast(`🎛️ Проєкт збережено на Стіл як «${fname}»!`);
    };
    window.flRenderToDesktop = async function () {
        let fname = (project.title || "мій_трек").trim();
        if (!fname.toLowerCase().endsWith(".wav")) fname += ".wav";
        saveFileToDesktop(fname, "audio", JSON.parse(JSON.stringify(project)));
        renderDesktopIcons();
        await saveGame();
        if (showToast) showToast(`🎵 Аудіо відрендерено на Стіл як «${fname}»!`);
    };
    window.flDownloadWav = function () {
        let fname = (project.title || "мій_трек").trim();
        if (!fname.toLowerCase().endsWith(".wav")) fname += ".wav";
        const wavBytes = renderPatternToWavBytes(project, 2);
        downloadBlobFile(fname, new Blob([wavBytes], { type: "audio/wav" }));
        if (showToast) showToast(`⬇️ Експортовано стерео-рендер «${fname}»!`);
    };
    window.flPublish = async function () {
        if (!publishMusicTrack) return;
        const title = (project.title || "Без назви").trim().slice(0, 40);
        await publishMusicTrack({
            title,
            author: getCurrentUser ? getCurrentUser() : "Гравець",
            pattern: JSON.parse(JSON.stringify(project))
        });
        if (sfx && sfx.win) sfx.win();
        if (showToast) showToast(`🚀 Трек «${title}» випущено в SoundKovel!`);
        if (openSoundKovel) openSoundKovel();
    };

    // Keyboard shortcut: Spacebar to Play/Stop when DAW is open
    if (typeof window !== "undefined" && !window.__flKeyBound) {
        window.__flKeyBound = true;
        window.addEventListener("keydown", (e) => {
            if (!isDawVisible()) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (e.code === "Space") {
                e.preventDefault();
                window.flPlayToggle();
            }
        });
    }

    return {
        mount(containerEl) {
            mountedContainer = containerEl;
            syncMixerToAudio(project);
            containerEl.innerHTML = renderHTML();
            if (isPlayingId("daw_editor")) startMeterLoop();
        },
        loadProject(rawProject) {
            stopPlayback();
            project = JSON.parse(JSON.stringify(normalizeToDawProject(rawProject)));
            activeChannelId = project.channels[0]?.id || null;
            synthSettingsChId = null;
            undoStack = [];
            redoStack = [];
            syncMixerToAudio(project);
        },
        getTitle() {
            return project.title || "Новий проєкт";
        },
        getProject() {
            return project;
        }
    };
}
