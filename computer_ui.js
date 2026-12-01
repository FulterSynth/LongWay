// ===== COMPUTER_UI.JS — Робочий стіл Win98 OS: Теми, Файли (.txt/.png/.wav/.kdaw), Корзина, AppShop, FL-Style KovelDAW 98, SoundKovel (v9.2.0) =====
import { escapeHtml } from "./economy.js?v=9.2.0";
import {
    DAW_STEPS,
    DAW_INSTRUMENTS,
    getInstrumentDef,
    createEmptyDawProject,
    createDawChannel,
    normalizeToDawProject,
    STARTER_MUSIC_TRACKS,
    previewInstrumentNote,
    startPatternPlayback,
    stopPlayback,
    isPlayingId,
    getActivePlayStep,
    renderPatternToWavBytes,
    downloadBlobFile
} from "./daw_music.js?v=9.2.0";

export const PC_WALLPAPERS = [
    { id: "teal98",   name: "Класика Win98 Teal", css: "radial-gradient(circle at 18% 18%, #009292 0%, #008080 65%, #006666 100%)" },
    { id: "night",    name: "Нічний Ковель",      css: "linear-gradient(135deg, #0b1630 0%, #162e59 55%, #0a1f36 100%)" },
    { id: "vapor98",  name: "Ретро-Хвиля 98",     css: "linear-gradient(135deg, #2b1055 0%, #5b247a 55%, #1bcedf 100%)" },
    { id: "matrix",   name: "Зелений Термінал",   css: "radial-gradient(circle at 30% 20%, #0d3b1e 0%, #061c0e 80%)" },
    { id: "office",   name: "Спокійний Графіт",   css: "linear-gradient(135deg, #37474f 0%, #263238 100%)" }
];

export const PC_APPS_CATALOG = [
    { id: "notepad",    name: "Блокнот 98",   icon: "📝", price: 0, category: "Текст",        desc: "Текстовий редактор із «Зберегти як...» (.txt) на робочий стіл або ПК." },
    { id: "calc",       name: "Калькулятор",  icon: "🧮", price: 0, category: "Утиліта",      desc: "Класичний калькулятор Windows 98." },
    { id: "paint",      name: "Paint 98",     icon: "🎨", price: 0, category: "Графіка",      desc: "Малювання та збереження картинок «Зберегти як...» (.png)." },
    { id: "daw",        name: "KovelDAW 98",  icon: "🎹", price: 0, category: "Музика (DAW)", desc: "FL-стиль DAW: порожній старт, додавання інструментів, Piano Roll, проєкти (.kdaw) і рендер .WAV!" },
    { id: "soundkovel", name: "SoundKovel",   icon: "🎧", price: 0, category: "Музика",       desc: "Музична платформа: слухайте, лайкайте та скачуйте треки гравців на робочий стіл." }
];

const VALID_APP_IDS = new Set(PC_APPS_CATALOG.map(a => a.id));

let activeWindowId = null;
let notepadCurrentText = "";
let notepadCurrentName = "нотатка.txt";

let calcDisplay = "0";
let calcAcc = null;
let calcOp = null;
let calcFresh = true;

// FL Studio-style DAW state (starts EMPTY!)
let dawProject = createEmptyDawProject();
let dawActiveChannelId = null; // which channel's Piano Roll is currently open
let dawAddMenuOpen = false;

let paintColor = "#000080";
let paintSize = 4;
let paintDrawing = false;

function ensurePcState(gameState) {
    if (!Array.isArray(gameState.pcInstalledApps)) gameState.pcInstalledApps = ["notepad", "calc", "daw", "soundkovel"];
    if (!Array.isArray(gameState.pcTrashApps)) gameState.pcTrashApps = [];
    if (!Array.isArray(gameState.pcFiles)) gameState.pcFiles = [];
    if (!Array.isArray(gameState.pcTrashFiles)) gameState.pcTrashFiles = [];
    if (typeof gameState.pcNotes !== "string") gameState.pcNotes = "";
    if (typeof gameState.pcWallpaper !== "string") gameState.pcWallpaper = "teal98";

    gameState.pcInstalledApps = gameState.pcInstalledApps.filter(id => VALID_APP_IDS.has(id));
    gameState.pcTrashApps = gameState.pcTrashApps.filter(id => VALID_APP_IDS.has(id));
}

function getFileIcon(type) {
    if (type === "img") return "🖼️";
    if (type === "audio") return "🎵";
    if (type === "kdaw") return "🎛️";
    return "📄";
}

export function createComputerController(deps) {
    const {
        getGameState,
        getCurrentUser,
        getPublishedTracks,
        publishMusicTrack,
        likeMusicTrack,
        saveGame,
        openComputerPage,
        closeToDesktop,
        setWindowTitle,
        sfx,
        showToast
    } = deps;

    function getAllTracks() {
        const remote = getPublishedTracks ? getPublishedTracks() : [];
        const map = new Map();
        STARTER_MUSIC_TRACKS.forEach(t => map.set(t.id, t));
        remote.forEach(t => { if (t && t.id) map.set(t.id, t); });
        return Array.from(map.values()).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    }

    function applyWallpaper() {
        const gs = getGameState();
        ensurePcState(gs);
        const stage = document.getElementById("os-desktop-stage");
        if (!stage) return;
        const wp = PC_WALLPAPERS.find(w => w.id === gs.pcWallpaper) || PC_WALLPAPERS[0];
        stage.style.background = wp.css;
    }

    function saveFileToDesktop(name, type, content) {
        const gs = getGameState();
        ensurePcState(gs);
        const cleanName = String(name || "file").trim().slice(0, 44) || "file";
        const existingIdx = gs.pcFiles.findIndex(f => f.name === cleanName && f.type === type);
        if (existingIdx >= 0) {
            gs.pcFiles[existingIdx].content = content;
            gs.pcFiles[existingIdx].createdAt = Date.now();
            return gs.pcFiles[existingIdx];
        }
        const fileObj = {
            id: "f_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
            name: cleanName,
            type,
            content,
            createdAt: Date.now()
        };
        gs.pcFiles.push(fileObj);
        return fileObj;
    }

    function renderDesktopIcons() {
        applyWallpaper();
        const host = document.getElementById("os-desktop-pc-icons");
        if (!host) return;
        const gs = getGameState();
        ensurePcState(gs);

        const installed = gs.pcInstalledApps
            .map(id => PC_APPS_CATALOG.find(a => a.id === id))
            .filter(Boolean);
        const trashedCount = gs.pcTrashApps.length + gs.pcTrashFiles.length;

        const installedHtml = installed.map(app => `
            <div class="pc-icon" draggable="true"
                 ondragstart="pcDragItem(event, 'app:${app.id}')"
                 onclick="pcOpenWindow('${app.id}')"
                 title="Відкрити «${escapeHtml(app.name)}» (або перетягніть у Корзину)">
                <button class="pc-icon-del" onclick="event.stopPropagation(); pcMoveToTrash('${app.id}')" title="Видалити в Корзину">×</button>
                <div class="pc-icon-glyph">${app.icon}</div>
                <div class="pc-icon-label">${escapeHtml(app.name)}</div>
            </div>
        `).join("");

        const filesHtml = gs.pcFiles.map(f => `
            <div class="pc-icon" draggable="true"
                 ondragstart="pcDragItem(event, 'file:${f.id}')"
                 onclick="pcOpenFile('${f.id}')"
                 title="Файл «${escapeHtml(f.name)}» — натисніть, щоб відкрити">
                <button class="pc-icon-del" onclick="event.stopPropagation(); pcMoveFileToTrash('${f.id}')" title="Видалити файл у Корзину">×</button>
                <div class="pc-icon-glyph">${getFileIcon(f.type)}</div>
                <div class="pc-icon-label">${escapeHtml(f.name)}</div>
            </div>
        `).join("");

        host.innerHTML = `
            <div class="pc-icon" onclick="pcOpenWindow('appshop')" title="Магазин додатків AppShop">
                <div class="pc-icon-glyph">🛍️</div>
                <div class="pc-icon-label">AppShop</div>
            </div>
            <div class="pc-icon pc-recycle-drop" id="pc-recycle-icon"
                 ondragover="pcAllowDrop(event)"
                 ondragleave="pcLeaveDrop(event)"
                 ondrop="pcDropToTrash(event)"
                 onclick="pcOpenWindow('recycle')"
                 title="Корзина — перетягніть сюди програму або файл">
                <div class="pc-icon-glyph">${trashedCount > 0 ? "🗑️" : "🧺"}</div>
                <div class="pc-icon-label">Корзина${trashedCount > 0 ? ` (${trashedCount})` : ""}</div>
            </div>
            ${installedHtml}
            ${filesHtml}
        `;
    }

    function bindPaintCanvas() {
        const canvas = document.getElementById("pc-paint-canvas");
        if (!canvas || canvas.dataset.bound) return;
        canvas.dataset.bound = "1";
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const pt = e.touches ? e.touches[0] : e;
            return {
                x: (pt.clientX - rect.left) * (canvas.width / rect.width),
                y: (pt.clientY - rect.top) * (canvas.height / rect.height)
            };
        };
        canvas.addEventListener("pointerdown", (e) => {
            e.preventDefault(); paintDrawing = true;
            const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y);
        });
        canvas.addEventListener("pointermove", (e) => {
            if (!paintDrawing) return;
            e.preventDefault(); const p = getPos(e);
            ctx.strokeStyle = paintColor; ctx.lineWidth = paintSize; ctx.lineCap = "round";
            ctx.lineTo(p.x, p.y); ctx.stroke();
        });
        const stop = () => { paintDrawing = false; };
        canvas.addEventListener("pointerup", stop);
        canvas.addEventListener("pointerleave", stop);
    }

    function renderDawView() {
        const playing = isPlayingId("daw_editor");
        const curStep = playing ? getActivePlayStep() : -1;
        const channels = dawProject.channels || [];
        const activeCh = channels.find(c => c.id === dawActiveChannelId) || null;

        const addMenuHtml = dawAddMenuOpen ? `
            <div class="daw-add-menu">
                ${DAW_INSTRUMENTS.map(inst => `
                    <button class="btn default" onclick="pcDawAddInstrument('${inst.id}')" style="min-height:26px;padding:2px 9px;font-size:11px">
                        + ${inst.name}
                    </button>
                `).join("")}
            </div>
        ` : "";

        const rackHtml = channels.length ? channels.map(ch => {
            const def = getInstrumentDef(ch.type);
            const isOpen = ch.id === dawActiveChannelId;
            const noteCount = Object.values(ch.grid || {}).reduce((acc, row) => acc + (Array.isArray(row) ? row.filter(Boolean).length : 0), 0);
            return `
                <div class="daw-channel-row${isOpen ? " selected" : ""}">
                    <span class="daw-ch-badge" style="background:${def.color}">${escapeHtml(ch.name)}</span>
                    <button class="btn ${isOpen ? "success" : "default"}" onclick="pcDawOpenPianoRoll('${ch.id}')" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">
                        🎹 Piano Roll (${noteCount} нот)
                    </button>
                    <label style="font-size:10px;color:#ddd;display:flex;align-items:center;gap:4px">
                        🔊 <input type="range" min="0.1" max="1" step="0.05" value="${ch.volume}" onchange="pcDawSetChVol('${ch.id}', this.value)" style="width:60px">
                    </label>
                    <button class="btn ${ch.muted ? "danger" : ""}" onclick="pcDawToggleMute('${ch.id}')" style="min-height:22px;min-width:auto;padding:1px 7px;font-size:10px">${ch.muted ? "🔇 Mute" : "🔊 On"}</button>
                    <button class="btn danger" onclick="pcDawRemoveChannel('${ch.id}')" style="min-height:22px;min-width:auto;padding:1px 7px;font-size:10px" title="Видалити інструмент">×</button>
                </div>
            `;
        }).join("") : `
            <div style="padding:18px;text-align:center;color:#bbb;font-size:12px">
                🎛️ Проєкт порожній — як у новому FL Studio!<br>
                Натисніть <b>«+ Додати інструмент»</b> вище, щоб додати Піаніно, Бас, Орган чи Ударні, а потім відкрийте <b>🎹 Piano Roll</b>.
            </div>
        `;

        let pianoRollHtml = "";
        if (activeCh) {
            const def = getInstrumentDef(activeCh.type);
            const rowsHtml = def.notes.map((note, rIdx) => {
                const rowArr = (activeCh.grid && activeCh.grid[rIdx]) ? activeCh.grid[rIdx] : new Array(DAW_STEPS).fill(0);
                const cells = Array.from({ length: DAW_STEPS }, (_, sIdx) => {
                    const on = Boolean(rowArr[sIdx]);
                    const isBeat = sIdx % 4 === 0;
                    const isNow = sIdx === curStep;
                    return `<button class="daw-pr-cell${on ? " on" : ""}${isBeat ? " beat" : ""}${isNow ? " now" : ""}"
                                style="${on ? `background:${def.color};border-color:#fff` : ""}"
                                onclick="pcDawToggleNote('${activeCh.id}', ${rIdx}, ${sIdx})"></button>`;
                }).join("");
                return `
                    <div class="daw-pr-row">
                        <button class="daw-piano-key" onclick="pcDawPreviewKey('${activeCh.type}', ${rIdx})" title="Прослухати ноту">${note.label}</button>
                        <div class="daw-cells">${cells}</div>
                    </div>
                `;
            }).join("");

            pianoRollHtml = `
                <div class="daw-pr-panel">
                    <div class="daw-pr-head">
                        <span>🎹 <b>Piano Roll:</b> ${escapeHtml(activeCh.name)} (клікайте по клітинках, щоб ставити ноти; клік по клавіші зліва — прослухати)</span>
                        <button class="btn" onclick="pcDawClearChannel('${activeCh.id}')" style="min-height:22px;min-width:auto;padding:1px 7px;font-size:10px">🧹 Очистити ноти</button>
                    </div>
                    <div class="daw-pr-grid">${rowsHtml}</div>
                </div>
            `;
        }

        return `
            <div class="daw-toolbar">
                <button class="btn ${playing ? "danger" : "success"}" onclick="pcDawPlayToggle()" ${channels.length === 0 ? "disabled" : ""} style="min-height:28px;min-width:auto;padding:2px 12px;font-size:11px;font-weight:bold">
                    ${playing ? "⏹️ Стоп" : "▶️ Грати"}
                </button>
                <label style="font-size:11px;display:flex;align-items:center;gap:4px">
                    BPM: <input type="number" min="70" max="180" value="${dawProject.bpm}" onchange="pcDawSetBpm(this.value)" style="width:54px;height:24px;font-size:11px">
                </label>
                <input type="text" class="input-field" value="${escapeHtml(dawProject.title)}" oninput="pcDawSetTitle(this.value)" placeholder="Назва проєкту..." style="max-width:170px;height:24px;font-size:11px">
                <button class="btn default" onclick="pcDawToggleAddMenu()" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px;font-weight:bold">+ Додати інструмент</button>
                <button class="btn" onclick="pcDawNewEmpty()" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🆕 Новий</button>
            </div>
            ${addMenuHtml}
            <div class="daw-rack-box">
                <div style="font-size:10px;color:#90caf9;font-weight:bold;margin-bottom:4px">CHANNEL RACK (${channels.length} інструментів):</div>
                ${rackHtml}
            </div>
            ${pianoRollHtml}
            <div class="daw-actions-row">
                <button class="btn default" onclick="pcDawSaveProject()" ${channels.length === 0 ? "disabled" : ""} style="min-height:28px;padding:3px 10px;font-size:11px;font-weight:bold">🎛️ Зберегти проєкт (.kdaw на Стіл)</button>
                <button class="btn default" onclick="pcDawRenderToDesktop()" ${channels.length === 0 ? "disabled" : ""} style="min-height:28px;padding:3px 10px;font-size:11px">🎵 Рендер .WAV на Стіл</button>
                <button class="btn" onclick="pcDawDownloadWav()" ${channels.length === 0 ? "disabled" : ""} style="min-height:28px;padding:3px 10px;font-size:11px">⬇️ Рендер .WAV на ПК</button>
                <button class="btn success" onclick="pcDawPublish()" ${channels.length === 0 ? "disabled" : ""} style="min-height:28px;padding:3px 12px;font-size:11px;font-weight:bold">🚀 Випустити в SoundKovel</button>
            </div>
        `;
    }

    function render() {
        renderDesktopIcons();
        const root = document.getElementById("computer-desktop-root");
        if (!root) return;
        const gs = getGameState();
        ensurePcState(gs);

        const trashedApps = gs.pcTrashApps.map(id => PC_APPS_CATALOG.find(a => a.id === id)).filter(Boolean);
        const trashedFiles = gs.pcTrashFiles || [];

        if (activeWindowId === "recycle") {
            if (setWindowTitle) setWindowTitle("🗑️", "Корзина");
            const totalTrash = trashedApps.length + trashedFiles.length;
            const appsRows = trashedApps.map(app => `
                <div class="pc-list-row">
                    <div><span style="font-size:18px">${app.icon}</span> <b>${escapeHtml(app.name)}</b> <span style="font-size:10px;color:#555">(Програма)</span></div>
                    <div style="display:flex;gap:4px">
                        <button class="btn default" onclick="pcRestoreFromTrash('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">↩️ Відновити</button>
                        <button class="btn danger" onclick="pcDeletePermanently('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🔥 Видалити</button>
                    </div>
                </div>
            `).join("");
            const fileRows = trashedFiles.map(f => `
                <div class="pc-list-row">
                    <div><span style="font-size:18px">${getFileIcon(f.type)}</span> <b>${escapeHtml(f.name)}</b> <span style="font-size:10px;color:#555">(Файл)</span></div>
                    <div style="display:flex;gap:4px">
                        <button class="btn default" onclick="pcRestoreFileFromTrash('${f.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">↩️ Відновити</button>
                        <button class="btn danger" onclick="pcDeleteFilePermanently('${f.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🔥 Видалити</button>
                    </div>
                </div>
            `).join("");
            root.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
                    <span style="font-size:11px;color:#333">Об'єктів у корзині: <b>${totalTrash}</b></span>
                    <button class="btn danger" ${totalTrash === 0 ? "disabled" : ""} onclick="pcEmptyTrash()" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">🗑️ Очистити корзину</button>
                </div>
                <div class="pc-list-box">${totalTrash > 0 ? (appsRows + fileRows) : `<div class="muted" style="padding:20px;text-align:center">🧺 Корзина порожня.</div>`}</div>
            `;
            return;
        }

        if (activeWindowId === "appshop") {
            if (setWindowTitle) setWindowTitle("🛍️", "AppShop — Магазин додатків");
            const cardsHtml = PC_APPS_CATALOG.map(app => {
                const isInstalled = gs.pcInstalledApps.includes(app.id);
                const isInTrash = gs.pcTrashApps.includes(app.id);
                let actionBtn = isInstalled
                    ? `<button class="btn success" onclick="pcOpenWindow('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">▶️ Відкрити</button>
                       <button class="btn" onclick="pcMoveToTrash('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">🗑️ У корзину</button>`
                    : (isInTrash
                        ? `<button class="btn default" onclick="pcRestoreFromTrash('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">↩️ Відновити</button>`
                        : `<button class="btn default" onclick="pcInstallApp('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px;font-weight:bold">⬇️ Встановити</button>`);
                return `
                    <div class="pc-shop-card">
                        <div style="display:flex;align-items:center;gap:8px">
                            <span style="font-size:26px">${app.icon}</span>
                            <div>
                                <div style="font-weight:bold;font-size:13px;color:#000080">${escapeHtml(app.name)}</div>
                                <div style="font-size:10px;color:#555">${escapeHtml(app.category)} • Безкоштовно</div>
                            </div>
                        </div>
                        <div style="font-size:11px;color:#222;line-height:1.35">${escapeHtml(app.desc)}</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto">${actionBtn}</div>
                    </div>
                `;
            }).join("");
            root.innerHTML = `<div class="pc-shop-grid">${cardsHtml}</div>`;
            return;
        }

        if (activeWindowId === "notepad") {
            if (setWindowTitle) setWindowTitle("📝", `Блокнот 98 — ${notepadCurrentName}`);
            const textVal = notepadCurrentText !== "" ? notepadCurrentText : (gs.pcNotes || "");
            root.innerHTML = `
                <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;flex-wrap:wrap">
                    <span style="font-size:11px;font-weight:bold">Файл:</span>
                    <input type="text" id="pc-notepad-fname" class="input-field" value="${escapeHtml(notepadCurrentName)}" style="max-width:210px;height:24px;font-size:11px">
                    <button class="btn default" onclick="pcNotepadSaveAs()" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">💾 Зберегти як... (на Стіл)</button>
                    <button class="btn" onclick="pcNotepadDownload()" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px">⬇️ Скачати .txt</button>
                </div>
                <textarea id="pc-notepad-area" class="pc-notepad-area" placeholder="Пишіть текст, ідеї чи розрахунки...">${escapeHtml(textVal)}</textarea>
            `;
            return;
        }

        if (activeWindowId === "calc") {
            if (setWindowTitle) setWindowTitle("🧮", "Калькулятор 98");
            const keys = ["7","8","9","/","4","5","6","*","1","2","3","-","0",".","=","+"];
            root.innerHTML = `
                <div class="pc-calc-wrap">
                    <div class="pc-calc-screen">${escapeHtml(calcDisplay)}</div>
                    <div style="display:flex;justify-content:flex-end;margin-bottom:6px"><button class="btn danger" onclick="pcCalcPress('C')" style="min-height:26px;min-width:56px;font-size:11px">C</button></div>
                    <div class="pc-calc-grid">${keys.map(k => `<button class="btn" onclick="pcCalcPress('${k}')" style="min-height:34px;min-width:auto;font-weight:bold;font-size:13px">${k}</button>`).join("")}</div>
                </div>
            `;
            return;
        }

        if (activeWindowId === "paint") {
            if (setWindowTitle) setWindowTitle("🎨", "Paint 98");
            const palette = ["#000000","#ffffff","#000080","#d32f2f","#2e7d32","#f9a825","#008080","#8e24aa"];
            root.innerHTML = `
                <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;flex-wrap:wrap">
                    <div style="display:flex;gap:3px">${palette.map(c => `<button onclick="pcPaintColor('${c}')" style="width:20px;height:20px;background:${c};border:${paintColor === c ? "2px solid #ffeb3b" : "1px solid #444"};cursor:pointer"></button>`).join("")}</div>
                    <input type="text" id="pc-paint-fname" class="input-field" value="малюнок.png" style="max-width:150px;height:24px;font-size:11px">
                    <button class="btn default" onclick="pcPaintSaveAs()" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">🖼️ Зберегти як... (на Стіл)</button>
                    <button class="btn" onclick="pcPaintDownload()" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">⬇️ .png</button>
                    <button class="btn danger" onclick="pcPaintClear()" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🧹</button>
                </div>
                <canvas id="pc-paint-canvas" width="520" height="260" style="width:100%;max-width:520px;height:260px;background:#fff;border:2px inset #808080;touch-action:none;cursor:crosshair;display:block"></canvas>
            `;
            setTimeout(bindPaintCanvas, 0);
            return;
        }

        if (activeWindowId === "daw") {
            if (setWindowTitle) setWindowTitle("🎹", `KovelDAW 98 — ${dawProject.title}`);
            root.innerHTML = renderDawView();
            return;
        }

        if (activeWindowId === "soundkovel") {
            if (setWindowTitle) setWindowTitle("🎧", "SoundKovel — Релізи гравців");
            const tracks = getAllTracks();
            const listHtml = tracks.map(t => {
                const playing = isPlayingId("track_" + t.id);
                return `
                    <div class="pc-list-row">
                        <div>
                            <div style="font-weight:bold;font-size:12px;color:#000080">🎵 ${escapeHtml(t.title)}</div>
                            <div style="font-size:10px;color:#555">Автор: <b>${escapeHtml(t.author || "Гравець")}</b> • ${t.pattern?.bpm || 118} BPM • ❤️ ${Number(t.likes) || 0}</div>
                        </div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap">
                            <button class="btn ${playing ? "danger" : "success"}" onclick="pcTrackPlay('${escapeHtml(t.id)}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">${playing ? "⏹️ Стоп" : "▶️ Грати"}</button>
                            <button class="btn" onclick="pcTrackLike('${escapeHtml(t.id)}')" style="min-height:24px;min-width:auto;padding:2px 7px;font-size:11px">❤️ ${Number(t.likes) || 0}</button>
                            <button class="btn default" onclick="pcTrackSaveToDesktop('${escapeHtml(t.id)}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">💾 На Стіл</button>
                            <button class="btn" onclick="pcTrackDownloadWav('${escapeHtml(t.id)}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">⬇️ .WAV</button>
                        </div>
                    </div>
                `;
            }).join("");
            root.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
                    <span style="font-size:11px;color:#333">Слухайте треки гравців і скачуйте їх на робочий стіл або в .WAV!</span>
                    <button class="btn success" onclick="pcOpenWindow('daw')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px;font-weight:bold">🎹 Відкрити KovelDAW 98</button>
                </div>
                <div class="pc-list-box">${listHtml}</div>
            `;
            return;
        }

        if (activeWindowId && activeWindowId.startsWith("file:")) {
            const fid = activeWindowId.slice(5);
            const f = gs.pcFiles.find(x => x.id === fid);
            if (!f) { activeWindowId = null; root.innerHTML = ""; return; }
            if (setWindowTitle) setWindowTitle(getFileIcon(f.type), f.name);

            if (f.type === "txt") {
                root.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px">
                        <span style="font-size:11px">Текстовий файл <b>${escapeHtml(f.name)}</b></span>
                        <div style="display:flex;gap:5px">
                            <button class="btn default" onclick="pcSaveOpenedTxt('${f.id}')" style="min-height:24px;padding:2px 9px;font-size:11px">💾 Зберегти</button>
                            <button class="btn" onclick="pcDownloadDesktopFile('${f.id}')" style="min-height:24px;padding:2px 9px;font-size:11px">⬇️ .txt</button>
                        </div>
                    </div>
                    <textarea id="pc-file-txt-edit" class="pc-notepad-area">${escapeHtml(String(f.content || ""))}</textarea>
                `;
            } else if (f.type === "img") {
                root.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                        <span style="font-size:11px">Зображення <b>${escapeHtml(f.name)}</b></span>
                        <button class="btn default" onclick="pcDownloadDesktopFile('${f.id}')" style="min-height:24px;padding:2px 9px;font-size:11px">⬇️ .png</button>
                    </div>
                    <div style="background:#fff;border:2px inset #808080;padding:6px;text-align:center"><img src="${f.content}" alt="${escapeHtml(f.name)}" style="max-width:100%;max-height:320px"></div>
                `;
            } else if (f.type === "audio") {
                const playing = isPlayingId("file_" + f.id);
                root.innerHTML = `
                    <div style="background:#1c2228;color:#00ff66;padding:12px;border:2px inset #444;display:flex;flex-direction:column;gap:10px">
                        <div style="font-family:'Courier New',monospace;font-size:12px">🎵 АУДІО-ФАЙЛ: ${escapeHtml(f.name)} (${f.content?.bpm || 120} BPM)</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button class="btn ${playing ? "danger" : "success"}" onclick="pcPlayDesktopAudio('${f.id}')" style="min-height:28px;padding:3px 14px;font-size:11px;font-weight:bold">${playing ? "⏹️ Стоп" : "▶️ Відтворити трек"}</button>
                            <button class="btn default" onclick="pcDownloadDesktopFile('${f.id}')" style="min-height:28px;padding:3px 12px;font-size:11px">⬇️ Скачати як .WAV</button>
                        </div>
                    </div>
                `;
            }
            return;
        }
        root.innerHTML = "";
    }

    // ===== Global Handlers =====
    window.pcCycleWallpaper = async function () {
        const gs = getGameState();
        ensurePcState(gs);
        const curIdx = PC_WALLPAPERS.findIndex(w => w.id === gs.pcWallpaper);
        const next = PC_WALLPAPERS[(curIdx + 1) % PC_WALLPAPERS.length];
        gs.pcWallpaper = next.id;
        applyWallpaper();
        await saveGame();
        if (showToast) showToast(`🎨 Шпалери столу: ${next.name}`);
    };

    window.pcOpenWindow = function (winId) {
        stopPlayback();
        activeWindowId = winId;
        if (sfx && sfx.click) sfx.click();
        if (openComputerPage) openComputerPage();
        render();
    };

    window.pcOpenFile = function (fileId) {
        stopPlayback();
        const gs = getGameState();
        ensurePcState(gs);
        const f = gs.pcFiles.find(x => x.id === fileId);
        if (!f) return;
        // Якщо це проєкт .kdaw — одразу відкриваємо його в KovelDAW 98 для продовження роботи!
        if (f.type === "kdaw" && f.content) {
            dawProject = JSON.parse(JSON.stringify(normalizeToDawProject(f.content)));
            dawActiveChannelId = dawProject.channels.length ? dawProject.channels[0].id : null;
            dawAddMenuOpen = false;
            activeWindowId = "daw";
            if (sfx && sfx.click) sfx.click();
            if (openComputerPage) openComputerPage();
            render();
            if (showToast) showToast(`🎛️ Відкрито проєкт «${f.name}» у KovelDAW 98!`);
            return;
        }
        activeWindowId = "file:" + fileId;
        if (sfx && sfx.click) sfx.click();
        if (openComputerPage) openComputerPage();
        render();
    };

    window.pcCloseWindow = function () {
        stopPlayback();
        activeWindowId = null;
        if (closeToDesktop) closeToDesktop();
        renderDesktopIcons();
    };

    window.pcDragItem = function (ev, payload) { if (ev && ev.dataTransfer) ev.dataTransfer.setData("text/plain", payload); };
    window.pcAllowDrop = function (ev) { ev.preventDefault(); const b = document.getElementById("pc-recycle-icon"); if (b) b.classList.add("drop-hover"); };
    window.pcLeaveDrop = function () { const b = document.getElementById("pc-recycle-icon"); if (b) b.classList.remove("drop-hover"); };
    window.pcDropToTrash = function (ev) {
        ev.preventDefault(); window.pcLeaveDrop();
        const raw = ev && ev.dataTransfer ? ev.dataTransfer.getData("text/plain") : "";
        if (raw.startsWith("app:")) window.pcMoveToTrash(raw.slice(4));
        else if (raw.startsWith("file:")) window.pcMoveFileToTrash(raw.slice(5));
    };

    window.pcMoveToTrash = async function (appId) {
        const gs = getGameState(); ensurePcState(gs);
        if (!gs.pcInstalledApps.includes(appId)) return;
        gs.pcInstalledApps = gs.pcInstalledApps.filter(id => id !== appId);
        if (!gs.pcTrashApps.includes(appId)) gs.pcTrashApps.push(appId);
        if (activeWindowId === appId) { stopPlayback(); activeWindowId = null; if (closeToDesktop) closeToDesktop(); }
        render(); await saveGame();
    };
    window.pcMoveFileToTrash = async function (fileId) {
        const gs = getGameState(); ensurePcState(gs);
        const f = gs.pcFiles.find(x => x.id === fileId); if (!f) return;
        gs.pcFiles = gs.pcFiles.filter(x => x.id !== fileId);
        gs.pcTrashFiles.push(f);
        if (activeWindowId === "file:" + fileId) { stopPlayback(); activeWindowId = null; if (closeToDesktop) closeToDesktop(); }
        render(); await saveGame();
    };
    window.pcRestoreFromTrash = async function (appId) {
        const gs = getGameState(); ensurePcState(gs);
        gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId);
        if (!gs.pcInstalledApps.includes(appId)) gs.pcInstalledApps.push(appId);
        render(); await saveGame();
    };
    window.pcRestoreFileFromTrash = async function (fileId) {
        const gs = getGameState(); ensurePcState(gs);
        const f = gs.pcTrashFiles.find(x => x.id === fileId); if (!f) return;
        gs.pcTrashFiles = gs.pcTrashFiles.filter(x => x.id !== fileId);
        gs.pcFiles.push(f);
        render(); await saveGame();
    };
    window.pcDeletePermanently = async function (appId) { const gs = getGameState(); ensurePcState(gs); gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId); render(); await saveGame(); };
    window.pcDeleteFilePermanently = async function (fileId) { const gs = getGameState(); ensurePcState(gs); gs.pcTrashFiles = gs.pcTrashFiles.filter(x => x.id !== fileId); render(); await saveGame(); };
    window.pcEmptyTrash = async function () { const gs = getGameState(); ensurePcState(gs); gs.pcTrashApps = []; gs.pcTrashFiles = []; render(); await saveGame(); if (showToast) showToast("🧺 Корзину очищено!"); };
    window.pcInstallApp = async function (appId) {
        const gs = getGameState(); ensurePcState(gs);
        gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId);
        if (!gs.pcInstalledApps.includes(appId)) gs.pcInstalledApps.push(appId);
        render(); await saveGame();
    };

    // Notepad
    window.pcNotepadSaveAs = async function () {
        const area = document.getElementById("pc-notepad-area"), fnEl = document.getElementById("pc-notepad-fname");
        const txt = area ? area.value : "";
        let fname = (fnEl && fnEl.value.trim()) ? fnEl.value.trim() : "нотатка.txt";
        if (!fname.toLowerCase().endsWith(".txt")) fname += ".txt";
        notepadCurrentText = txt; notepadCurrentName = fname;
        getGameState().pcNotes = txt;
        saveFileToDesktop(fname, "txt", txt);
        renderDesktopIcons(); await saveGame();
        if (showToast) showToast(`💾 Збережено на робочий стіл як «${fname}»!`);
    };
    window.pcNotepadDownload = function () {
        const area = document.getElementById("pc-notepad-area"), fnEl = document.getElementById("pc-notepad-fname");
        const txt = area ? area.value : "";
        let fname = (fnEl && fnEl.value.trim()) ? fnEl.value.trim() : "нотатка.txt";
        if (!fname.toLowerCase().endsWith(".txt")) fname += ".txt";
        downloadBlobFile(fname, new Blob([txt], { type: "text/plain;charset=utf-8" }));
    };
    window.pcSaveOpenedTxt = async function (fileId) {
        const f = (getGameState().pcFiles || []).find(x => x.id === fileId);
        const area = document.getElementById("pc-file-txt-edit");
        if (!f || !area) return;
        f.content = area.value; await saveGame();
        if (showToast) showToast(`💾 Файл «${f.name}» збережено!`);
    };

    // Paint
    window.pcPaintColor = function (c) {
        paintColor = c;
        const canvas = document.getElementById("pc-paint-canvas");
        const dataUrl = canvas ? canvas.toDataURL("image/png") : null;
        render();
        if (dataUrl) setTimeout(() => { const c2 = document.getElementById("pc-paint-canvas"); if (c2) { const img = new Image(); img.onload = () => c2.getContext("2d").drawImage(img, 0, 0); img.src = dataUrl; } }, 10);
    };
    window.pcPaintClear = function () { const c = document.getElementById("pc-paint-canvas"); if (c) { const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); } };
    window.pcPaintSaveAs = async function () {
        const c = document.getElementById("pc-paint-canvas"), fnEl = document.getElementById("pc-paint-fname");
        if (!c) return;
        let fname = (fnEl && fnEl.value.trim()) ? fnEl.value.trim() : "малюнок.png";
        if (!fname.toLowerCase().endsWith(".png")) fname += ".png";
        saveFileToDesktop(fname, "img", c.toDataURL("image/png"));
        renderDesktopIcons(); await saveGame();
        if (showToast) showToast(`🖼️ Картинку збережено на Стіл як «${fname}»!`);
    };
    window.pcPaintDownload = function () {
        const c = document.getElementById("pc-paint-canvas"), fnEl = document.getElementById("pc-paint-fname");
        if (!c) return;
        let fname = (fnEl && fnEl.value.trim()) ? fnEl.value.trim() : "малюнок.png";
        if (!fname.toLowerCase().endsWith(".png")) fname += ".png";
        c.toBlob(blob => { if (blob) downloadBlobFile(fname, blob); }, "image/png");
    };

    // Calculator
    window.pcCalcPress = function (key) {
        if (key === "C") { calcDisplay = "0"; calcAcc = null; calcOp = null; calcFresh = true; }
        else if (["+", "-", "*", "/"].includes(key)) { calcAcc = parseFloat(calcDisplay) || 0; calcOp = key; calcFresh = true; }
        else if (key === "=") {
            if (calcOp !== null && calcAcc !== null) {
                const cur = parseFloat(calcDisplay) || 0;
                let res = cur;
                if (calcOp === "+") res = calcAcc + cur;
                if (calcOp === "-") res = calcAcc - cur;
                if (calcOp === "*") res = calcAcc * cur;
                if (calcOp === "/") res = cur !== 0 ? (calcAcc / cur) : 0;
                calcDisplay = String(Math.round(res * 10000) / 10000);
                calcAcc = null; calcOp = null; calcFresh = true;
            }
        } else {
            if (calcFresh) { calcDisplay = key === "." ? "0." : key; calcFresh = false; }
            else if (key !== "." || !calcDisplay.includes(".")) { calcDisplay += key; }
        }
        render();
    };

    // ===== FL-Style KovelDAW 98 Handlers =====
    window.pcDawToggleAddMenu = function () { dawAddMenuOpen = !dawAddMenuOpen; render(); };
    window.pcDawNewEmpty = function () { stopPlayback(); dawProject = createEmptyDawProject(); dawActiveChannelId = null; dawAddMenuOpen = false; render(); };
    window.pcDawAddInstrument = function (typeId) {
        const ch = createDawChannel(typeId);
        dawProject.channels.push(ch);
        dawActiveChannelId = ch.id;
        dawAddMenuOpen = false;
        previewInstrumentNote(typeId, 0, 0.8);
        render();
    };
    window.pcDawRemoveChannel = function (chId) {
        dawProject.channels = dawProject.channels.filter(c => c.id !== chId);
        if (dawActiveChannelId === chId) dawActiveChannelId = dawProject.channels[0]?.id || null;
        if (!dawProject.channels.length) stopPlayback();
        render();
    };
    window.pcDawOpenPianoRoll = function (chId) {
        dawActiveChannelId = (dawActiveChannelId === chId) ? null : chId;
        render();
    };
    window.pcDawPreviewKey = function (typeId, rIdx) { previewInstrumentNote(typeId, rIdx, 0.85); };
    window.pcDawToggleNote = function (chId, rIdx, sIdx) {
        const ch = dawProject.channels.find(c => c.id === chId);
        if (!ch) return;
        if (!ch.grid[rIdx]) ch.grid[rIdx] = new Array(DAW_STEPS).fill(0);
        ch.grid[rIdx][sIdx] = ch.grid[rIdx][sIdx] ? 0 : 1;
        if (ch.grid[rIdx][sIdx]) previewInstrumentNote(ch.type, rIdx, ch.volume);
        render();
    };
    window.pcDawClearChannel = function (chId) {
        const ch = dawProject.channels.find(c => c.id === chId);
        if (!ch) return;
        Object.keys(ch.grid).forEach(k => { ch.grid[k] = new Array(DAW_STEPS).fill(0); });
        render();
    };
    window.pcDawSetChVol = function (chId, val) {
        const ch = dawProject.channels.find(c => c.id === chId);
        if (ch) ch.volume = Math.max(0.1, Math.min(1, Number(val) || 0.8));
    };
    window.pcDawToggleMute = function (chId) {
        const ch = dawProject.channels.find(c => c.id === chId);
        if (ch) { ch.muted = !ch.muted; render(); }
    };
    window.pcDawSetBpm = function (val) {
        dawProject.bpm = Math.max(70, Math.min(180, Number(val) || 120));
        if (isPlayingId("daw_editor")) startPatternPlayback("daw_editor", dawProject, () => { if (activeWindowId === "daw") render(); });
    };
    window.pcDawSetTitle = function (val) { dawProject.title = String(val || "").slice(0, 40); };
    window.pcDawPlayToggle = function () {
        if (isPlayingId("daw_editor")) { stopPlayback(); render(); }
        else startPatternPlayback("daw_editor", dawProject, () => { if (activeWindowId === "daw") render(); });
    };
    window.pcDawSaveProject = async function () {
        let fname = (dawProject.title || "проєкт").trim();
        if (!fname.toLowerCase().endsWith(".kdaw")) fname += ".kdaw";
        saveFileToDesktop(fname, "kdaw", JSON.parse(JSON.stringify(dawProject)));
        renderDesktopIcons(); await saveGame();
        if (showToast) showToast(`🎛️ Проєкт збережено на робочий стіл як «${fname}» — натисніть на нього, щоб продовжити!`);
    };
    window.pcDawRenderToDesktop = async function () {
        let fname = (dawProject.title || "мій_трек").trim();
        if (!fname.toLowerCase().endsWith(".wav")) fname += ".wav";
        saveFileToDesktop(fname, "audio", JSON.parse(JSON.stringify(dawProject)));
        renderDesktopIcons(); await saveGame();
        if (showToast) showToast(`🎵 Аудіо відрендерено на робочий стіл як «${fname}»!`);
    };
    window.pcDawDownloadWav = function () {
        let fname = (dawProject.title || "мій_трек").trim();
        if (!fname.toLowerCase().endsWith(".wav")) fname += ".wav";
        const wavBytes = renderPatternToWavBytes(dawProject, 2);
        downloadBlobFile(fname, new Blob([wavBytes], { type: "audio/wav" }));
        if (showToast) showToast(`⬇️ Завантажено рендер «${fname}»!`);
    };
    window.pcDawPublish = async function () {
        if (!publishMusicTrack) return;
        const title = (dawProject.title || "Без назви").trim().slice(0, 40);
        await publishMusicTrack({
            title,
            author: getCurrentUser ? getCurrentUser() : "Гравець",
            pattern: JSON.parse(JSON.stringify(dawProject))
        });
        if (sfx && sfx.win) sfx.win();
        if (showToast) showToast(`🚀 Трек «${title}» випущено в SoundKovel!`);
        window.pcOpenWindow("soundkovel");
    };

    // SoundKovel
    window.pcTrackPlay = function (trackId) {
        const key = "track_" + trackId;
        if (isPlayingId(key)) { stopPlayback(); render(); return; }
        const t = getAllTracks().find(x => x.id === trackId);
        if (!t || !t.pattern) return;
        startPatternPlayback(key, t.pattern, null);
        render();
    };
    window.pcTrackLike = async function (trackId) { if (likeMusicTrack) await likeMusicTrack(trackId); render(); };
    window.pcTrackSaveToDesktop = async function (trackId) {
        const t = getAllTracks().find(x => x.id === trackId); if (!t || !t.pattern) return;
        const fname = `${t.title}.wav`;
        saveFileToDesktop(fname, "audio", JSON.parse(JSON.stringify(t.pattern)));
        renderDesktopIcons(); await saveGame();
        if (showToast) showToast(`🎵 Трек «${fname}» збережено на ваш робочий стіл!`);
    };
    window.pcTrackDownloadWav = function (trackId) {
        const t = getAllTracks().find(x => x.id === trackId); if (!t || !t.pattern) return;
        const wavBytes = renderPatternToWavBytes(t.pattern, 2);
        downloadBlobFile(`${t.title}.wav`, new Blob([wavBytes], { type: "audio/wav" }));
    };

    // Desktop file playback & download
    window.pcPlayDesktopAudio = function (fileId) {
        const key = "file_" + fileId;
        if (isPlayingId(key)) { stopPlayback(); render(); return; }
        const f = (getGameState().pcFiles || []).find(x => x.id === fileId);
        if (!f || !f.content) return;
        startPatternPlayback(key, f.content, null);
        render();
    };
    window.pcDownloadDesktopFile = function (fileId) {
        const f = (getGameState().pcFiles || []).find(x => x.id === fileId);
        if (!f) return;
        if (f.type === "txt") downloadBlobFile(f.name, new Blob([String(f.content || "")], { type: "text/plain;charset=utf-8" }));
        else if (f.type === "img") { const a = document.createElement("a"); a.href = f.content; a.download = f.name; a.click(); }
        else if (f.type === "audio") {
            const wavBytes = renderPatternToWavBytes(f.content, 2);
            downloadBlobFile(f.name.endsWith(".wav") ? f.name : f.name + ".wav", new Blob([wavBytes], { type: "audio/wav" }));
        }
    };

    return { render, renderDesktopIcons };
}
