// ===== DAW_UI.JS — Зручний KovelDAW 98 (v10.1.0): Ціла пісня, швидкий Piano Roll з розтягуванням нот, нуль лагів на телефоні =====

import { escapeHtml } from "./economy.js?v=10.1.0";
import {
    DAW_INSTRUMENTS,
    DAW_TEMPLATES,
    FPC_DRUM_ROWS,
    getPianoRows,
    getInstrumentDef,
    midiToLabel,
    makeNoteId,
    createEmptyDawProject,
    createDawChannel,
    createDawTemplate,
    normalizeToDawProject,
    unlockAudio,
    setMasterVolume,
    previewInstrumentNote,
    startPatternPlayback,
    stopPlayback,
    isPlayingId,
    getActivePlayStep,
    renderPatternToWavBytes,
    downloadBlobFile
} from "./daw_music.js?v=10.1.0";

const OCTAVE_RANGES = {
    low:  { label: "Бас (C2–B3)",    min: 36, max: 59 },
    mid:  { label: "Середні (C3–B4)", min: 48, max: 71 },
    high: { label: "Високі (C4–B5)",  min: 60, max: 83 }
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
    let activeChannelId = null;
    let selectedNoteId = null;
    let addMenuOpen = false;
    let defaultNoteLen = 2; // пам'ятає останню довжину ноти!
    let editTool = "draw";  // "draw" | "erase"
    let octaveRange = "mid";
    let cellWidthPx = 28;   // зручна ширина кроку для телефону та ПК
    let undoStack = [];
    let mountedContainer = null;

    // Стан перетягування правого краю ноти (розтягування / скорочення пальцем або мишкою)
    let resizeState = null;

    function pushUndo() {
        undoStack.push(JSON.stringify(project));
        if (undoStack.length > 20) undoStack.shift();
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

    // Повний рендер — викликається ТІЛЬКИ при зміні структури (додати канал, змінити такти, змінити вкладку)
    function fullRender() {
        if (!isDawVisible()) return;
        const sc = document.getElementById("fl-grid-scroll");
        const st = sc ? sc.scrollTop : null;
        const sl = sc ? sc.scrollLeft : null;

        mountedContainer.innerHTML = renderHTML();
        if (onTitleChange) onTitleChange(project.title);

        if (st !== null) {
            const scNew = document.getElementById("fl-grid-scroll");
            if (scNew) { scNew.scrollTop = st; scNew.scrollLeft = sl || 0; }
        }
        bindResizeHandlers();
    }

    // МИТТЄВЕ оновлення ТІЛЬКИ нот на сітці без перерендеру всього DOM (0ms лагів на телефоні!)
    function refreshNotesLayerOnly() {
        const ch = getActiveChannel();
        const layer = document.getElementById("fl-notes-layer");
        if (!ch || !layer) { fullRender(); return; }
        layer.innerHTML = renderNotesOverlayHtml(ch);
        refreshSelectedNoteBar();
        bindResizeHandlers();
    }

    function refreshSelectedNoteBar() {
        const host = document.getElementById("fl-note-bar-host");
        if (!host) return;
        host.innerHTML = renderSelectedNoteBarHtml();
    }

    // Легковагове оновлення лінії playhead під час гри (1 DOM-операція!)
    function updatePlayheadDOM(stepIdx) {
        const line = document.getElementById("fl-playhead-line");
        if (line) {
            line.style.display = "block";
            line.style.transform = `translateX(${stepIdx * cellWidthPx}px)`;
        }
        const lcd = document.getElementById("fl-lcd-pos");
        if (lcd) {
            const bar = Math.floor(stepIdx / 16) + 1;
            const beat = Math.floor((stepIdx % 16) / 4) + 1;
            lcd.textContent = `Такт ${bar}.${beat}`;
        }
    }

    function getRowsForChannel(ch) {
        const def = getInstrumentDef(ch.type);
        if (def.wave === "oneshot") {
            return [{ midi: def.defaultMidi || 60, label: `${def.icon} ${def.short}`, isBlack: false }];
        }
        if (def.wave === "drums") return FPC_DRUM_ROWS;
        const rng = OCTAVE_RANGES[octaveRange] || OCTAVE_RANGES.mid;
        return getPianoRows(rng.min, rng.max);
    }

    function renderNotesOverlayHtml(ch) {
        const rows = getRowsForChannel(ch);
        const totalSteps = (project.bars || 2) * 16;
        const def = getInstrumentDef(ch.type);
        const isOneShot = def.wave === "oneshot";
        const rowH = isOneShot ? 44 : 26;

        const rowIndexByMidi = new Map();
        rows.forEach((r, idx) => rowIndexByMidi.set(r.midi, idx));

        return (ch.notes || []).map(n => {
            if (n.step < 0 || n.step >= totalSteps) return "";
            const rIdx = isOneShot ? 0 : rowIndexByMidi.get(n.midi);
            if (rIdx === undefined) return "";
            const len = Math.max(1, Math.min(totalSteps - n.step, Number(n.len) || 1));
            const left = n.step * cellWidthPx;
            const width = Math.max(cellWidthPx - 2, len * cellWidthPx - 2);
            const top = rIdx * rowH + 2;
            const height = rowH - 4;
            const isSel = n.id === selectedNoteId;
            const label = isOneShot ? "" : (def.wave === "drums" ? (FPC_DRUM_ROWS.find(x => x.midi === n.midi)?.label.slice(2) || "") : midiToLabel(n.midi));

            return `
                <div class="fl-note-block${isSel ? " selected" : ""}"
                     data-note-id="${n.id}"
                     style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;background:${ch.color}"
                     onclick="event.stopPropagation(); flNoteTap('${n.id}')">
                    <span class="fl-note-txt">${escapeHtml(label)}</span>
                    ${isOneShot ? "" : `<span class="fl-note-handle" data-resize-id="${n.id}" title="Потягніть, щоб розтягнути або скоротити ноту">⋮</span>`}
                </div>
            `;
        }).join("");
    }

    function renderSelectedNoteBarHtml() {
        const ch = getActiveChannel();
        if (!ch) return "";
        const def = getInstrumentDef(ch.type);
        const isOneShot = def.wave === "oneshot";
        const selNote = (ch.notes || []).find(n => n.id === selectedNoteId);

        if (!selNote) {
            return `
                <div class="fl-note-bar muted-bar">
                    <span>💡 Тап по клітинці — поставити ноту • Потягніть за правий край ноти <b>⋮</b>, щоб розтягнути/скоротити • Тап по ноті — редагувати</span>
                </div>
            `;
        }

        return `
            <div class="fl-note-bar active-bar">
                <span class="fl-nb-title">🎵 <b>${isOneShot ? ch.name : midiToLabel(selNote.midi)}</b> • Довж: <b>${selNote.len}</b></span>
                ${isOneShot ? "" : `
                    <button class="fl-btn" onclick="flEditSelNote('len', -1)" title="Скоротити ноту">◀ Коротше</button>
                    <button class="fl-btn" onclick="flEditSelNote('len', 1)" title="Розтягнути ноту">Довше ▶</button>
                    <button class="fl-btn" onclick="flEditSelNote('midi', -1)" title="Нижче на півтон">▼</button>
                    <button class="fl-btn" onclick="flEditSelNote('midi', 1)" title="Вище на півтон">▲</button>
                `}
                <button class="fl-btn" onclick="flEditSelNote('step', -1)" title="Посунути вліво">←</button>
                <button class="fl-btn" onclick="flEditSelNote('step', 1)" title="Посунути вправо">→</button>
                <button class="fl-btn danger" onclick="flDeleteSelNote()">🗑️ Видалити</button>
            </div>
        `;
    }

    function bindResizeHandlers() {
        const layer = document.getElementById("fl-notes-layer");
        if (!layer) return;
        layer.querySelectorAll(".fl-note-handle").forEach(handle => {
            handle.onpointerdown = (e) => {
                e.stopPropagation();
                e.preventDefault();
                unlockAudio();
                const noteId = handle.dataset.resizeId;
                const ch = getActiveChannel();
                if (!ch) return;
                const note = (ch.notes || []).find(n => n.id === noteId);
                if (!note) return;

                selectedNoteId = noteId;
                pushUndo();
                resizeState = {
                    note,
                    startX: e.clientX,
                    origLen: note.len || 1,
                    el: handle.parentElement
                };
                if (handle.setPointerCapture) {
                    try { handle.setPointerCapture(e.pointerId); } catch {}
                }
            };
        });
    }

    // Глобальні pointermove / pointerup для плавного розтягування нот пальцем і мишкою
    if (typeof window !== "undefined" && !window.__flResizeBound) {
        window.__flResizeBound = true;
        window.addEventListener("pointermove", (e) => {
            if (!resizeState) return;
            const dx = e.clientX - resizeState.startX;
            const deltaSteps = Math.round(dx / cellWidthPx);
            const totalSteps = (project.bars || 2) * 16;
            const maxLen = Math.min(16, totalSteps - resizeState.note.step);
            const newLen = Math.max(1, Math.min(maxLen, resizeState.origLen + deltaSteps));
            if (newLen !== resizeState.note.len) {
                resizeState.note.len = newLen;
                defaultNoteLen = newLen;
                if (resizeState.el) {
                    resizeState.el.style.width = `${Math.max(cellWidthPx - 2, newLen * cellWidthPx - 2)}px`;
                }
                refreshSelectedNoteBar();
            }
        });
        window.addEventListener("pointerup", () => {
            if (!resizeState) return;
            resizeState = null;
            refreshSelectedNoteBar();
        });
    }

    function renderHTML() {
        const playing = isPlayingId("daw_editor");
        const totalSteps = (project.bars || 2) * 16;
        const ch = getActiveChannel();

        const addMenuHtml = addMenuOpen ? `
            <div class="fl-add-drawer">
                <div class="fl-add-group">
                    <span class="fl-add-lbl">🎹 Інструменти:</span>
                    ${DAW_INSTRUMENTS.filter(i => i.category !== "Drums").map(inst => `
                        <button class="fl-btn" style="border-left:3px solid ${inst.color}" onclick="flAddInstrument('${inst.id}')">${inst.icon} ${inst.short}</button>
                    `).join("")}
                </div>
                <div class="fl-add-group">
                    <span class="fl-add-lbl">🥁 Ударні:</span>
                    ${DAW_INSTRUMENTS.filter(i => i.category === "Drums").map(inst => `
                        <button class="fl-btn" style="border-left:3px solid ${inst.color}" onclick="flAddInstrument('${inst.id}')">${inst.icon} ${inst.short}</button>
                    `).join("")}
                </div>
            </div>
        ` : "";

        const channelsStripHtml = project.channels.length ? `
            <div class="fl-tracks-strip">
                ${project.channels.map(c => {
                    const def = getInstrumentDef(c.type);
                    const isAct = ch && c.id === ch.id;
                    return `
                        <div class="fl-track-pill${isAct ? " active" : ""}${c.muted ? " muted" : ""}" style="border-top:3px solid ${c.color}" onclick="flSelectChannel('${c.id}')">
                            <span class="fl-tp-name">${def.icon} ${escapeHtml(c.name)} <small>(${(c.notes || []).length})</small></span>
                            <div class="fl-tp-acts" onclick="event.stopPropagation()">
                                <button class="fl-mini-btn${c.muted ? " off" : " on"}" onclick="flToggleMute('${c.id}')" title="Mute">${c.muted ? "🔇" : "🔊"}</button>
                                <button class="fl-mini-btn del" onclick="flRemoveChannel('${c.id}')" title="Видалити">×</button>
                            </div>
                        </div>
                    `;
                }).join("")}
                <button class="fl-track-add-btn" onclick="flToggleAddMenu()">+ Інструмент</button>
            </div>
        ` : "";

        let editorHtml = "";
        if (!ch) {
            editorHtml = `
                <div class="fl-empty-state">
                    <div class="fl-empty-icon">🎹</div>
                    <div class="fl-empty-title">KovelDAW 98 — Створіть власний трек!</div>
                    <div class="fl-empty-sub">Додайте перший інструмент або відкрийте готовий шаблон, щоб одразу редагувати всю пісню:</div>
                    <div class="fl-empty-btns">
                        <button class="fl-btn accent" onclick="flToggleAddMenu()">+ Додати інструмент</button>
                        <button class="fl-btn" onclick="flLoadTemplate('trap808')">🔥 Trap 808</button>
                        <button class="fl-btn" onclick="flLoadTemplate('synthwave98')">🌆 Synthwave 98</button>
                        <button class="fl-btn" onclick="flLoadTemplate('house')">🕺 Club House</button>
                    </div>
                </div>
            `;
        } else {
            const def = getInstrumentDef(ch.type);
            const isOneShot = def.wave === "oneshot";
            const isDrumKit = def.wave === "drums";
            const rows = getRowsForChannel(ch);
            const rowH = isOneShot ? 44 : 26;
            const gridWidth = totalSteps * cellWidthPx;
            const gridHeight = rows.length * rowH;

            // Лінійка тактів зверху (клік по такту — запуск гри з цього такту!)
            const rulerHtml = Array.from({ length: project.bars }, (_, b) => `
                <div class="fl-bar-marker" style="width:${16 * cellWidthPx}px" onclick="flPlayFromBar(${b})" title="Грати з такту ${b + 1}">
                    <span>Такт ${b + 1}</span>
                </div>
            `).join("");

            // Клавіші зліва
            const keysHtml = rows.map(r => `
                <button class="fl-key-btn${r.isBlack ? " black" : ""}${!isOneShot && !isDrumKit && r.label.startsWith("C") && !r.isBlack ? " c-key" : ""}"
                        style="height:${rowH}px"
                        onclick="flPreviewMidi(${r.midi})">${escapeHtml(r.label)}</button>
            `).join("");

            // Сітка клітинок (фон)
            const bgRowsHtml = rows.map((r, rIdx) => {
                const cells = Array.from({ length: totalSteps }, (_, s) => {
                    const cls = (s % 16 === 0) ? "bar-start" : (s % 4 === 0 ? "beat-start" : "");
                    return `<div class="fl-bg-cell ${cls}" style="width:${cellWidthPx}px;height:${rowH}px" onclick="flGridTap(${r.midi}, ${s})"></div>`;
                }).join("");
                return `<div class="fl-bg-row${r.isBlack ? " black-row" : ""}" style="height:${rowH}px">${cells}</div>`;
            }).join("");

            const curStep = playing ? getActivePlayStep() : -1;

            editorHtml = `
                <div class="fl-editor-bar">
                    <div class="fl-ed-group">
                        <button class="fl-btn${editTool === "draw" ? " active" : ""}" onclick="flSetTool('draw')">✏️ Писати</button>
                        <button class="fl-btn${editTool === "erase" ? " active" : ""}" onclick="flSetTool('erase')">🧽 Стерти</button>
                    </div>
                    ${isOneShot ? `
                        <div class="fl-ed-group">
                            <button class="fl-btn" onclick="flQuickFill(4)">4×4</button>
                            <button class="fl-btn" onclick="flQuickFill(2)">Кожні 2</button>
                            <button class="fl-btn" onclick="flQuickFill(8)">Кожні 8</button>
                        </div>
                    ` : `
                        <label class="fl-mini-ctrl">Довж:
                            <select class="fl-select" onchange="flSetDefaultLen(this.value)">
                                <option value="1"${defaultNoteLen === 1 ? " selected" : ""}>1/16</option>
                                <option value="2"${defaultNoteLen === 2 ? " selected" : ""}>1/8</option>
                                <option value="4"${defaultNoteLen === 4 ? " selected" : ""}>1/4</option>
                                <option value="8"${defaultNoteLen === 8 ? " selected" : ""}>1/2</option>
                            </select>
                        </label>
                        ${isDrumKit ? "" : `
                            <select class="fl-select" onchange="flSetOctave(this.value)" title="Діапазон октав">
                                ${Object.entries(OCTAVE_RANGES).map(([k, v]) => `<option value="${k}"${octaveRange === k ? " selected" : ""}>${v.label}</option>`).join("")}
                            </select>
                        `}
                    `}
                    <label class="fl-mini-ctrl">🔊
                        <input type="range" class="fl-sm-range" min="0.1" max="1" step="0.05" value="${ch.volume}" oninput="flSetChVol('${ch.id}', this.value)">
                    </label>
                    ${isOneShot || isDrumKit ? "" : `
                        <label class="fl-mini-ctrl" title="Яскравість звуку (Фільтр)">🎛️
                            <input type="range" class="fl-sm-range" min="400" max="7000" step="100" value="${ch.tone || 4200}" oninput="flSetChTone('${ch.id}', this.value)">
                        </label>
                    `}
                    <button class="fl-btn danger" onclick="flClearActiveChannel()" title="Очистити ноти цього інструменту">🧹</button>
                </div>

                <div id="fl-note-bar-host">${renderSelectedNoteBarHtml()}</div>

                <div id="fl-grid-scroll" class="fl-grid-scroll">
                    <div class="fl-grid-inner" style="width:${58 + gridWidth}px">
                        <div class="fl-ruler-row">
                            <div class="fl-ruler-corner">НОТИ</div>
                            <div class="fl-ruler-bars">${rulerHtml}</div>
                        </div>
                        <div class="fl-grid-body">
                            <div class="fl-keys-col">${keysHtml}</div>
                            <div class="fl-grid-stage" style="width:${gridWidth}px;height:${gridHeight}px">
                                ${bgRowsHtml}
                                <div id="fl-notes-layer" class="fl-notes-layer">${renderNotesOverlayHtml(ch)}</div>
                                <div id="fl-playhead-line" class="fl-playhead-line" style="display:${curStep >= 0 ? "block" : "none"};transform:translateX(${Math.max(0, curStep) * cellWidthPx}px)"></div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        const disabled = project.channels.length === 0 ? "disabled" : "";
        return `
            <div id="fl-daw-root" class="fl-daw-root">
                <div class="fl-topbar">
                    <button class="fl-btn fl-play-btn${playing ? " playing" : ""}" onclick="flPlayToggle()" ${disabled} title="Старт / Стоп (Space)">
                        ${playing ? "⏹ Стоп" : "▶ Грати"}
                    </button>

                    <div class="fl-lcd-box">
                        <span class="fl-lcd-lbl">BPM</span>
                        <input type="number" class="fl-bpm-input" min="60" max="220" value="${project.bpm}" onchange="flSetBpm(this.value)">
                    </div>

                    <div class="fl-bars-ctrl" title="Довжина пісні в тактах">
                        <button class="fl-btn" onclick="flChangeBars(-1)" ${project.bars <= 1 ? "disabled" : ""}>−</button>
                        <span class="fl-bars-lbl">${project.bars} такт${project.bars === 1 ? "" : (project.bars < 5 ? "и" : "ів")}</span>
                        <button class="fl-btn" onclick="flChangeBars(1)" ${project.bars >= 16 ? "disabled" : ""}>+1</button>
                        <button class="fl-btn" onclick="flDuplicateSong()" ${project.bars >= 16 || project.channels.length === 0 ? "disabled" : ""} title="Подвоїти довжину пісні і скопіювати ноти">×2</button>
                    </div>

                    <span id="fl-lcd-pos" class="fl-lcd-pos">Такт 1.1</span>

                    <button class="fl-btn${project.metronome ? " active" : ""}" onclick="flToggleMetronome()" title="Метроном">⏱️</button>
                    <button class="fl-btn" onclick="flUndo()" ${undoStack.length === 0 ? "disabled" : ""} title="Скасувати (Undo)">↩</button>

                    <select class="fl-select" onchange="if(this.value){flLoadTemplate(this.value); this.value='';}" title="Завантажити шаблон">
                        <option value="">⚡ Шаблони...</option>
                        ${DAW_TEMPLATES.map(t => `<option value="${t.id}">${t.name}</option>`).join("")}
                    </select>
                </div>

                ${addMenuHtml}
                ${channelsStripHtml}
                <div class="fl-main-area">${editorHtml}</div>

                <div class="fl-footer">
                    <input type="text" class="fl-title-input" value="${escapeHtml(project.title)}" oninput="flSetTitle(this.value)" placeholder="Назва пісні...">
                    <div class="fl-footer-acts">
                        <button class="fl-btn" onclick="flSaveProject()" ${disabled}>🎛️ .kdaw</button>
                        <button class="fl-btn" onclick="flRenderToDesktop()" ${disabled}>🎵 На Стіл</button>
                        <button class="fl-btn" onclick="flDownloadWav()" ${disabled}>⬇️ .WAV</button>
                        <button class="fl-btn accent" onclick="flPublish()" ${disabled}>🚀 SoundKovel</button>
                    </div>
                </div>
            </div>
        `;
    }

    // ===== GLOBAL HANDLERS =====
    window.flToggleAddMenu = function () { unlockAudio(); addMenuOpen = !addMenuOpen; fullRender(); };
    window.flSetTitle = function (val) {
        project.title = String(val || "").slice(0, 40);
        if (onTitleChange) onTitleChange(project.title);
    };
    window.flSetBpm = function (val) { project.bpm = Math.max(60, Math.min(220, Number(val) || 124)); };
    window.flToggleMetronome = function () { project.metronome = !project.metronome; fullRender(); };

    window.flChangeBars = function (delta) {
        const next = Math.max(1, Math.min(16, (project.bars || 2) + delta));
        if (next === project.bars) return;
        pushUndo();
        project.bars = next;
        const maxSteps = next * 16;
        project.channels.forEach(c => {
            c.notes = (c.notes || []).filter(n => n.step < maxSteps);
        });
        fullRender();
    };

    window.flDuplicateSong = function () {
        if (project.bars >= 16) return;
        pushUndo();
        const oldBars = project.bars;
        const oldSteps = oldBars * 16;
        const newBars = Math.min(16, oldBars * 2);
        const maxSteps = newBars * 16;
        project.channels.forEach(c => {
            const clones = [];
            (c.notes || []).forEach(n => {
                const ns = n.step + oldSteps;
                if (ns < maxSteps) clones.push({ ...n, id: makeNoteId(), step: ns });
            });
            c.notes.push(...clones);
        });
        project.bars = newBars;
        fullRender();
        if (showToast) showToast(`📋 Пісню подвоєно до ${newBars} тактів!`);
    };

    window.flPlayToggle = function () {
        unlockAudio();
        if (isPlayingId("daw_editor")) {
            stopPlayback();
            fullRender();
        } else {
            if (!project.channels.length) return;
            startPatternPlayback("daw_editor", project, (stepIdx) => updatePlayheadDOM(stepIdx), 0);
            fullRender();
        }
    };

    window.flPlayFromBar = function (barIdx) {
        unlockAudio();
        if (!project.channels.length) return;
        startPatternPlayback("daw_editor", project, (stepIdx) => updatePlayheadDOM(stepIdx), barIdx * 16);
        fullRender();
    };

    window.flUndo = function () {
        if (!undoStack.length) return;
        project = normalizeToDawProject(JSON.parse(undoStack.pop()));
        selectedNoteId = null;
        fullRender();
    };

    window.flLoadTemplate = function (tplId) {
        stopPlayback();
        pushUndo();
        project = createDawTemplate(tplId);
        activeChannelId = project.channels[0]?.id || null;
        selectedNoteId = null;
        addMenuOpen = false;
        fullRender();
        if (showToast) showToast(`🎹 Завантажено «${project.title}»!`);
    };

    window.flAddInstrument = function (typeId) {
        unlockAudio();
        pushUndo();
        const ch = createDawChannel(typeId);
        project.channels.push(ch);
        activeChannelId = ch.id;
        selectedNoteId = null;
        addMenuOpen = false;
        const def = getInstrumentDef(typeId);
        if (def.defaultOctave) octaveRange = def.defaultOctave;
        previewInstrumentNote(typeId, def.defaultMidi || 60, 0.85, true, ch);
        fullRender();
    };

    window.flSelectChannel = function (chId) {
        activeChannelId = chId;
        selectedNoteId = null;
        const ch = getActiveChannel();
        if (ch) {
            const def = getInstrumentDef(ch.type);
            if (def.defaultOctave) octaveRange = def.defaultOctave;
        }
        fullRender();
    };

    window.flRemoveChannel = function (chId) {
        pushUndo();
        project.channels = project.channels.filter(c => c.id !== chId);
        if (activeChannelId === chId) activeChannelId = project.channels[0]?.id || null;
        selectedNoteId = null;
        if (!project.channels.length) stopPlayback();
        fullRender();
    };

    window.flToggleMute = function (chId) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) { ch.muted = !ch.muted; fullRender(); }
    };
    window.flSetChVol = function (chId, val) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) ch.volume = Math.max(0.05, Math.min(1, Number(val) || 0.85));
    };
    window.flSetChTone = function (chId, val) {
        const ch = project.channels.find(c => c.id === chId);
        if (ch) ch.tone = Math.max(300, Math.min(8000, Number(val) || 4200));
    };

    window.flSetTool = function (t) { editTool = t; fullRender(); };
    window.flSetDefaultLen = function (l) { defaultNoteLen = Math.max(1, Math.min(16, Number(l) || 2)); };
    window.flSetOctave = function (oct) { octaveRange = oct; fullRender(); };
    window.flPreviewMidi = function (midi) {
        unlockAudio();
        const ch = getActiveChannel();
        if (ch) previewInstrumentNote(ch.type, midi, ch.volume, true, ch);
    };

    // МИТТЄВЕ ставлення ноти без перерендеру всього DOM!
    window.flGridTap = function (midi, stepIdx) {
        unlockAudio();
        const ch = getActiveChannel();
        if (!ch) return;
        const def = getInstrumentDef(ch.type);
        const isOneShot = def.wave === "oneshot";
        const targetMidi = isOneShot ? (def.defaultMidi || 60) : midi;

        const existingIdx = (ch.notes || []).findIndex(n => n.midi === targetMidi && stepIdx >= n.step && stepIdx < n.step + (n.len || 1));
        if (existingIdx >= 0) {
            if (editTool === "erase" || isOneShot) {
                pushUndo();
                if (selectedNoteId === ch.notes[existingIdx].id) selectedNoteId = null;
                ch.notes.splice(existingIdx, 1);
                refreshNotesLayerOnly();
            } else {
                selectedNoteId = ch.notes[existingIdx].id;
                refreshNotesLayerOnly();
            }
            return;
        }

        if (editTool === "erase") return;
        pushUndo();
        const totalSteps = (project.bars || 2) * 16;
        const len = (isOneShot || def.wave === "drums") ? 1 : Math.min(defaultNoteLen, totalSteps - stepIdx);
        const newNote = { id: makeNoteId(), step: stepIdx, midi: targetMidi, len, vel: 0.85 };
        ch.notes.push(newNote);
        selectedNoteId = isOneShot ? null : newNote.id;
        previewInstrumentNote(ch.type, targetMidi, ch.volume, true, ch);
        refreshNotesLayerOnly();
    };

    window.flNoteTap = function (noteId) {
        unlockAudio();
        const ch = getActiveChannel();
        if (!ch) return;
        const idx = (ch.notes || []).findIndex(n => n.id === noteId);
        if (idx < 0) return;
        const def = getInstrumentDef(ch.type);

        // В режимі гумки або для 1-shot барабанів — одразу видаляємо одним тапом!
        if (editTool === "erase" || def.wave === "oneshot") {
            pushUndo();
            ch.notes.splice(idx, 1);
            if (selectedNoteId === noteId) selectedNoteId = null;
            refreshNotesLayerOnly();
            return;
        }

        // Якщо вже вибрана — повторний тап видаляє (зручно на телефоні!)
        if (selectedNoteId === noteId) {
            pushUndo();
            ch.notes.splice(idx, 1);
            selectedNoteId = null;
            refreshNotesLayerOnly();
            return;
        }

        selectedNoteId = noteId;
        previewInstrumentNote(ch.type, ch.notes[idx].midi, ch.volume, true, ch);
        refreshNotesLayerOnly();
    };

    window.flEditSelNote = function (prop, delta) {
        const ch = getActiveChannel();
        if (!ch || !selectedNoteId) return;
        const note = (ch.notes || []).find(n => n.id === selectedNoteId);
        if (!note) return;
        pushUndo();
        const totalSteps = (project.bars || 2) * 16;
        if (prop === "len") {
            note.len = Math.max(1, Math.min(16, totalSteps - note.step, (note.len || 1) + delta));
            defaultNoteLen = note.len;
        } else if (prop === "step") {
            note.step = Math.max(0, Math.min(totalSteps - (note.len || 1), note.step + delta));
        } else if (prop === "midi") {
            note.midi = Math.max(36, Math.min(83, note.midi + delta));
            previewInstrumentNote(ch.type, note.midi, ch.volume, true, ch);
        }
        refreshNotesLayerOnly();
    };

    window.flDeleteSelNote = function () {
        const ch = getActiveChannel();
        if (!ch || !selectedNoteId) return;
        pushUndo();
        ch.notes = (ch.notes || []).filter(n => n.id !== selectedNoteId);
        selectedNoteId = null;
        refreshNotesLayerOnly();
    };

    window.flQuickFill = function (interval) {
        const ch = getActiveChannel();
        if (!ch) return;
        pushUndo();
        const totalSteps = (project.bars || 2) * 16;
        const def = getInstrumentDef(ch.type);
        ch.notes = [];
        for (let s = 0; s < totalSteps; s += interval) {
            ch.notes.push({ id: makeNoteId(), step: s, midi: def.defaultMidi || 60, len: 1, vel: 0.88 });
        }
        refreshNotesLayerOnly();
    };

    window.flClearActiveChannel = function () {
        const ch = getActiveChannel();
        if (!ch) return;
        pushUndo();
        ch.notes = [];
        selectedNoteId = null;
        refreshNotesLayerOnly();
    };

    // Save / Export / Publish
    window.flSaveProject = async function () {
        let fname = (project.title || "трек").trim();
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
        if (showToast) showToast(`🎵 Аудіо збережено на Стіл як «${fname}»!`);
    };
    window.flDownloadWav = function () {
        let fname = (project.title || "мій_трек").trim();
        if (!fname.toLowerCase().endsWith(".wav")) fname += ".wav";
        const wavBytes = renderPatternToWavBytes(project, 1);
        downloadBlobFile(fname, new Blob([wavBytes], { type: "audio/wav" }));
        if (showToast) showToast(`⬇️ Завантажено «${fname}»!`);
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

    // Spacebar Play/Stop
    if (typeof window !== "undefined" && !window.__flKeyBound) {
        window.__flKeyBound = true;
        window.addEventListener("keydown", (e) => {
            if (!isDawVisible()) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (e.code === "Space") { e.preventDefault(); window.flPlayToggle(); }
        });
    }

    return {
        mount(containerEl) {
            mountedContainer = containerEl;
            setMasterVolume(project.masterVolume ?? 0.85);
            containerEl.innerHTML = renderHTML();
            bindResizeHandlers();
        },
        loadProject(rawProject) {
            stopPlayback();
            project = JSON.parse(JSON.stringify(normalizeToDawProject(rawProject)));
            activeChannelId = project.channels[0]?.id || null;
            selectedNoteId = null;
            addMenuOpen = false;
            undoStack = [];
            const ch = getActiveChannel();
            if (ch) {
                const def = getInstrumentDef(ch.type);
                if (def.defaultOctave) octaveRange = def.defaultOctave;
            }
        },
        getTitle() {
            return project.title || "Новий трек";
        },
        getProject() {
            return project;
        }
    };
}
