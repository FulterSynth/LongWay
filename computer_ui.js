// ===== COMPUTER_UI.JS — Вкладка «💻 Комп'ютер»: Робочий стіл Win98, Корзина та AppShop (v8.2.0) =====
import { formatNumberFull, escapeHtml } from "./economy.js?v=8.2.0";

export const PC_APPS_CATALOG = [
    {
        id: "notepad",
        name: "Блокнот 98",
        icon: "📝",
        price: 0,
        category: "Утиліта",
        desc: "Особисті нотатки гравця (зберігаються у вашому акаунті)."
    },
    {
        id: "calc",
        name: "Калькулятор",
        icon: "🧮",
        price: 0,
        category: "Утиліта",
        desc: "Класичний калькулятор Windows 98 для розрахунку маржі й податків."
    },
    {
        id: "winamp",
        name: "Winamp 98",
        icon: "🎵",
        price: 150,
        category: "Медіа",
        desc: "Ретро-плеєр із 8-бітними мелодіями прямо на робочому столі."
    },
    {
        id: "kovel_ticker",
        name: "Біржа Ковеля",
        icon: "📊",
        price: 300,
        category: "Фінанси",
        desc: "Живе табло: ваш гаманець, загальна каса бізнесів, активні заводи та казна міста."
    },
    {
        id: "click_trainer",
        name: "Клік-Тренажер",
        icon: "🎯",
        price: 500,
        category: "Гра",
        desc: "10-секундний тест швидкості кліків (CPS) зі збереженням особистого рекорду."
    },
    {
        id: "mines_mini",
        name: "Сапер 98",
        icon: "💣",
        price: 750,
        category: "Гра",
        desc: "Класичний міні-сапер 5×5 прямо у вікні робочого столу."
    }
];

let activeWindowId = null; // null | "recycle" | "appshop" | appId
let calcDisplay = "0";
let calcAcc = null;
let calcOp = null;
let calcFresh = true;

let trainerActive = false;
let trainerClicks = 0;
let trainerTimeLeft = 10;
let trainerInterval = null;

let minesState = null;

function ensurePcState(gameState) {
    if (!Array.isArray(gameState.pcInstalledApps)) gameState.pcInstalledApps = ["notepad"];
    if (!Array.isArray(gameState.pcTrashApps)) gameState.pcTrashApps = [];
    if (!Array.isArray(gameState.pcOwnedApps)) gameState.pcOwnedApps = ["notepad", "calc"];
    if (typeof gameState.pcNotes !== "string") gameState.pcNotes = "";
    if (typeof gameState.pcBestCps !== "number") gameState.pcBestCps = 0;
}

function initMinesBoard() {
    const size = 5;
    const total = size * size;
    const bombs = new Set();
    while (bombs.size < 4) bombs.add(Math.floor(Math.random() * total));
    const cells = Array.from({ length: total }, (_, idx) => {
        const r = Math.floor(idx / size), c = idx % size;
        let adj = 0;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (nr >= 0 && nr < size && nc >= 0 && nc < size && bombs.has(nr * size + nc)) adj++;
            }
        }
        return { bomb: bombs.has(idx), adj, open: false };
    });
    minesState = { size, cells, status: "playing" };
}

function playRetroTune(idx) {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const tunes = [
            [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5],
            [440, 493.88, 523.25, 659.25, 587.33, 523.25],
            [329.63, 392.00, 493.88, 659.25, 587.33, 493.88]
        ];
        const notes = tunes[idx % tunes.length];
        notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "square";
            osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.13);
            gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.13);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.13 + 0.12);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(ctx.currentTime + i * 0.13);
            osc.stop(ctx.currentTime + i * 0.13 + 0.12);
        });
    } catch (e) {}
}

export function createComputerController(deps) {
    const {
        getGameState,
        saveGame,
        markLocalCoinsChanged,
        getStatsSummary,
        sfx,
        showToast,
        showDialog,
        renderHUD
    } = deps;

    function render() {
        const root = document.getElementById("computer-desktop-root");
        if (!root) return;
        const gs = getGameState();
        ensurePcState(gs);

        const installed = gs.pcInstalledApps
            .map(id => PC_APPS_CATALOG.find(a => a.id === id))
            .filter(Boolean);
        const trashed = gs.pcTrashApps
            .map(id => PC_APPS_CATALOG.find(a => a.id === id))
            .filter(Boolean);

        const now = new Date();
        const clockStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

        const installedIconsHtml = installed.map(app => `
            <div class="pc-icon" draggable="true" ondragstart="pcDragApp(event, '${app.id}')" ondblclick="pcOpenWindow('${app.id}')" onclick="pcOpenWindow('${app.id}')" title="Відкрити ${escapeHtml(app.name)} (або перетягніть у Корзину)">
                <button class="pc-icon-del" onclick="event.stopPropagation(); pcMoveToTrash('${app.id}')" title="Видалити у Корзину">×</button>
                <div class="pc-icon-glyph">${app.icon}</div>
                <div class="pc-icon-label">${escapeHtml(app.name)}</div>
            </div>
        `).join("");

        const windowHtml = renderActiveWindow(gs, trashed);

        const activeAppObj = activeWindowId === "recycle"
            ? { icon: "🗑️", name: "Корзина" }
            : (activeWindowId === "appshop"
                ? { icon: "🛍️", name: "AppShop" }
                : PC_APPS_CATALOG.find(a => a.id === activeWindowId));

        root.innerHTML = `
            <div class="pc-desktop-shell">
                <div class="pc-desktop-area" id="pc-desktop-area">
                    <div class="pc-icons-grid">
                        <div class="pc-icon pc-recycle-drop" id="pc-recycle-icon"
                             ondragover="pcAllowDrop(event)"
                             ondragleave="pcLeaveDrop(event)"
                             ondrop="pcDropToTrash(event)"
                             onclick="pcOpenWindow('recycle')"
                             title="Корзина — перетягніть сюди програму або натисніть, щоб відкрити">
                            <div class="pc-icon-glyph">${trashed.length > 0 ? "🗑️" : "🧺"}</div>
                            <div class="pc-icon-label">Корзина${trashed.length > 0 ? ` (${trashed.length})` : ""}</div>
                        </div>

                        <div class="pc-icon" onclick="pcOpenWindow('appshop')" title="Магазин додатків AppShop">
                            <div class="pc-icon-glyph">🛍️</div>
                            <div class="pc-icon-label">AppShop</div>
                        </div>

                        ${installedIconsHtml}
                    </div>

                    ${windowHtml}
                </div>

                <div class="pc-taskbar">
                    <button class="pc-start-btn" onclick="pcOpenWindow('appshop')">⊞ Пуск / AppShop</button>
                    <div class="pc-taskbar-tabs">
                        ${activeAppObj ? `<button class="pc-task-pill active" onclick="pcCloseWindow()">${activeAppObj.icon} ${escapeHtml(activeAppObj.name)}</button>` : `<span class="pc-task-hint">Натисніть на іконку або перетягніть програму в Корзину</span>`}
                    </div>
                    <div class="pc-taskbar-clock">🔊 ${clockStr}</div>
                </div>
            </div>
        `;
    }

    function renderActiveWindow(gs, trashed) {
        if (!activeWindowId) return "";

        if (activeWindowId === "recycle") {
            const itemsHtml = trashed.length
                ? trashed.map(app => `
                    <div class="pc-list-row">
                        <div style="display:flex;align-items:center;gap:8px">
                            <span style="font-size:20px">${app.icon}</span>
                            <div>
                                <div style="font-weight:bold;color:#000">${escapeHtml(app.name)}</div>
                                <div style="font-size:10px;color:#555">${escapeHtml(app.category)}</div>
                            </div>
                        </div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap">
                            <button class="btn default" onclick="pcRestoreFromTrash('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">↩️ Відновити</button>
                            <button class="btn danger" onclick="pcDeletePermanently('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🔥 Знищити</button>
                        </div>
                    </div>
                `).join("")
                : `<div class="muted" style="padding:18px;text-align:center">🧺 Корзина порожня.<br>Щоб видалити програму, натисніть <b>×</b> на її ярлику або перетягніть її на іконку Корзини.</div>`;

            return wrapWin98Window("🗑️ Корзина", `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
                    <span style="font-size:11px;color:#333">Видалених програм: <b>${trashed.length}</b></span>
                    <button class="btn danger" ${trashed.length === 0 ? "disabled" : ""} onclick="pcEmptyTrash()" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px">🗑️ Очистити корзину</button>
                </div>
                <div class="pc-list-box">${itemsHtml}</div>
            `);
        }

        if (activeWindowId === "appshop") {
            const cardsHtml = PC_APPS_CATALOG.map(app => {
                const isInstalled = gs.pcInstalledApps.includes(app.id);
                const isInTrash = gs.pcTrashApps.includes(app.id);
                const isOwned = app.price === 0 || gs.pcOwnedApps.includes(app.id);

                let actionBtn = "";
                if (isInstalled) {
                    actionBtn = `
                        <button class="btn success" onclick="pcOpenWindow('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">▶️ Відкрити</button>
                        <button class="btn" onclick="pcMoveToTrash('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 7px;font-size:11px">🗑️ У корзину</button>
                    `;
                } else if (isInTrash) {
                    actionBtn = `<button class="btn default" onclick="pcRestoreFromTrash('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">↩️ Відновити з корзини</button>`;
                } else if (isOwned) {
                    actionBtn = `<button class="btn default" onclick="pcInstallApp('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">⬇️ Встановити (Безкоштовно)</button>`;
                } else {
                    const canAfford = (Number(gs.coins) || 0) >= app.price;
                    actionBtn = `<button class="btn default" ${canAfford ? "" : "disabled"} onclick="pcInstallApp('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">💰 Купити (${formatNumberFull(app.price)} 💰)</button>`;
                }

                return `
                    <div class="pc-shop-card">
                        <div style="display:flex;align-items:center;gap:8px">
                            <span style="font-size:24px">${app.icon}</span>
                            <div>
                                <div style="font-weight:bold;font-size:12px;color:#000080">${escapeHtml(app.name)}</div>
                                <div style="font-size:10px;color:#555">${escapeHtml(app.category)} • ${app.price === 0 ? "Безкоштовно" : `${formatNumberFull(app.price)} 💰`}</div>
                            </div>
                        </div>
                        <div style="font-size:11px;color:#222;line-height:1.3">${escapeHtml(app.desc)}</div>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:auto">${actionBtn}</div>
                    </div>
                `;
            }).join("");

            return wrapWin98Window("🛍️ AppShop 98 — Магазин додатків", `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:11px;flex-wrap:wrap;gap:6px">
                    <span>Встановлюйте корисні програми та міні-ігри на ваш робочий стіл.</span>
                    <span>💰 Гаманець: <b style="color:#006400">${formatNumberFull(gs.coins)} 💰</b></span>
                </div>
                <div class="pc-shop-grid">${cardsHtml}</div>
            `);
        }

        if (activeWindowId === "notepad") {
            return wrapWin98Window("📝 Блокнот 98", `
                <textarea id="pc-notepad-area" class="pc-notepad-area" placeholder="Запишіть сюди ваші плани, ціни чи нотатки...">${escapeHtml(gs.pcNotes || "")}</textarea>
                <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:6px">
                    <button class="btn default" onclick="pcSaveNotes()" style="min-height:26px;padding:2px 12px;font-size:11px;font-weight:bold">💾 Зберегти нотатки</button>
                </div>
            `);
        }

        if (activeWindowId === "calc") {
            const keys = ["7","8","9","/","4","5","6","*","1","2","3","-","0",".","=","+"];
            return wrapWin98Window("🧮 Калькулятор 98", `
                <div class="pc-calc-wrap">
                    <div class="pc-calc-screen" id="pc-calc-screen">${escapeHtml(calcDisplay)}</div>
                    <div style="display:flex;justify-content:flex-end;margin-bottom:5px">
                        <button class="btn danger" onclick="pcCalcPress('C')" style="min-height:24px;min-width:52px;font-size:11px">C</button>
                    </div>
                    <div class="pc-calc-grid">
                        ${keys.map(k => `<button class="btn" onclick="pcCalcPress('${k}')" style="min-height:30px;min-width:auto;font-weight:bold">${k}</button>`).join("")}
                    </div>
                </div>
            `);
        }

        if (activeWindowId === "winamp") {
            return wrapWin98Window("🎵 Winamp 98 — Ретро-плеєр", `
                <div class="pc-winamp-box">
                    <div class="pc-winamp-lcd">WINAMP 98 • KOVEL SYNTH FM • STEREO</div>
                    <div style="display:flex;flex-direction:column;gap:5px;margin-top:8px">
                        <button class="btn" onclick="pcPlayTrack(0)" style="text-align:left;min-height:26px;font-size:11px">▶️ 01. Kovel 98 Startup Melody (8-bit)</button>
                        <button class="btn" onclick="pcPlayTrack(1)" style="text-align:left;min-height:26px;font-size:11px">▶️ 02. Industrial Shift Groove</button>
                        <button class="btn" onclick="pcPlayTrack(2)" style="text-align:left;min-height:26px;font-size:11px">▶️ 03. Night Market Synth</button>
                    </div>
                </div>
            `);
        }

        if (activeWindowId === "kovel_ticker") {
            const st = getStatsSummary();
            return wrapWin98Window("📊 Біржа Ковеля — Живе табло", `
                <div class="pc-ticker-grid">
                    <div class="pc-ticker-card"><span>💰 Ваш гаманець</span><b>${formatNumberFull(st.wallet)} 💰</b></div>
                    <div class="pc-ticker-card"><span>🏦 Ваша каса бізнесів</span><b style="color:#006400">${formatNumberFull(st.myTreasury)} 💰</b></div>
                    <div class="pc-ticker-card"><span>🏭 Активних заводів у місті</span><b>${st.factoriesCount}</b></div>
                    <div class="pc-ticker-card"><span>🏛️ Казна міста</span><b>${formatNumberFull(st.cityTreasury)} 💰</b></div>
                </div>
                <div style="margin-top:8px;text-align:right">
                    <button class="btn default" onclick="pcRefreshDesktop()" style="min-height:24px;padding:2px 10px;font-size:11px">🔄 Оновити дані</button>
                </div>
            `);
        }

        if (activeWindowId === "click_trainer") {
            return wrapWin98Window("🎯 Клік-Тренажер 98", `
                <div style="text-align:center;display:flex;flex-direction:column;gap:8px;align-items:center">
                    <div style="font-size:12px">Рекорд: <b style="color:#006400">${gs.pcBestCps.toFixed(1)} клік/сек</b> • Залишилось: <b>${trainerTimeLeft}с</b> • Кліків: <b>${trainerClicks}</b></div>
                    <button class="btn default" onclick="pcTrainerClick()" style="width:100%;max-width:260px;min-height:58px;font-size:14px;font-weight:bold">
                        ${trainerActive ? "⚡ КЛІКАЙ ШВИДШЕ! ⚡" : "▶️ ПОЧАТИ 10-СЕКУНДНИЙ ТЕСТ"}
                    </button>
                </div>
            `);
        }

        if (activeWindowId === "mines_mini") {
            if (!minesState) initMinesBoard();
            const statusText = minesState.status === "won"
                ? "🎉 Перемога! Усі міни обійдено!"
                : (minesState.status === "lost" ? "💥 БУМ! Ви натрапили на міну!" : "Знайдіть усі безпечні клітинки (4 міни)");
            return wrapWin98Window("💣 Сапер 98 (5×5)", `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:11px;gap:6px;flex-wrap:wrap">
                    <b>${statusText}</b>
                    <button class="btn default" onclick="pcMinesReset()" style="min-height:24px;min-width:auto;padding:2px 9px;font-size:11px">🔄 Нова гра</button>
                </div>
                <div class="pc-mines-grid">
                    ${minesState.cells.map((c, idx) => {
                        if (!c.open) {
                            return `<button class="pc-mine-cell" onclick="pcMinesReveal(${idx})"></button>`;
                        }
                        if (c.bomb) return `<div class="pc-mine-cell open bomb">💣</div>`;
                        return `<div class="pc-mine-cell open">${c.adj > 0 ? c.adj : ""}</div>`;
                    }).join("")}
                </div>
            `);
        }

        return "";
    }

    function wrapWin98Window(title, bodyHtml) {
        return `
            <div class="pc-app-window">
                <div class="pc-app-titlebar">
                    <span>${title}</span>
                    <button class="pc-app-close" onclick="pcCloseWindow()" title="Закрити вікно">✕</button>
                </div>
                <div class="pc-app-body">${bodyHtml}</div>
            </div>
        `;
    }

    // Register global handlers cleanly
    window.pcOpenWindow = function (winId) {
        activeWindowId = winId;
        if (winId === "mines_mini" && !minesState) initMinesBoard();
        if (sfx && sfx.click) sfx.click();
        render();
    };

    window.pcCloseWindow = function () {
        activeWindowId = null;
        if (trainerInterval) { clearInterval(trainerInterval); trainerInterval = null; trainerActive = false; }
        render();
    };

    window.pcRefreshDesktop = render;

    window.pcDragApp = function (ev, appId) {
        if (ev && ev.dataTransfer) {
            ev.dataTransfer.setData("text/plain", appId);
        }
    };

    window.pcAllowDrop = function (ev) {
        ev.preventDefault();
        const bin = document.getElementById("pc-recycle-icon");
        if (bin) bin.classList.add("drop-hover");
    };

    window.pcLeaveDrop = function () {
        const bin = document.getElementById("pc-recycle-icon");
        if (bin) bin.classList.remove("drop-hover");
    };

    window.pcDropToTrash = function (ev) {
        ev.preventDefault();
        window.pcLeaveDrop();
        const appId = ev && ev.dataTransfer ? ev.dataTransfer.getData("text/plain") : "";
        if (appId) window.pcMoveToTrash(appId);
    };

    window.pcMoveToTrash = async function (appId) {
        const gs = getGameState();
        ensurePcState(gs);
        if (!gs.pcInstalledApps.includes(appId)) return;
        gs.pcInstalledApps = gs.pcInstalledApps.filter(id => id !== appId);
        if (!gs.pcTrashApps.includes(appId)) gs.pcTrashApps.push(appId);
        if (activeWindowId === appId) activeWindowId = null;
        if (sfx && sfx.click) sfx.click();
        render();
        await saveGame();
        const app = PC_APPS_CATALOG.find(a => a.id === appId);
        if (showToast && app) showToast(`🗑️ «${app.name}» переміщено в Корзину`);
    };

    window.pcRestoreFromTrash = async function (appId) {
        const gs = getGameState();
        ensurePcState(gs);
        gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId);
        if (!gs.pcInstalledApps.includes(appId)) gs.pcInstalledApps.push(appId);
        if (sfx && sfx.win) sfx.win();
        render();
        await saveGame();
        const app = PC_APPS_CATALOG.find(a => a.id === appId);
        if (showToast && app) showToast(`↩️ «${app.name}» відновлено на робочий стіл`);
    };

    window.pcDeletePermanently = async function (appId) {
        const gs = getGameState();
        ensurePcState(gs);
        gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId);
        render();
        await saveGame();
        const app = PC_APPS_CATALOG.find(a => a.id === appId);
        if (showToast && app) showToast(`🔥 «${app.name}» видалено з комп'ютера (завжди можна повернути в AppShop)`);
    };

    window.pcEmptyTrash = async function () {
        const gs = getGameState();
        ensurePcState(gs);
        if (!gs.pcTrashApps.length) return;
        gs.pcTrashApps = [];
        render();
        await saveGame();
        if (showToast) showToast("🧺 Корзину очищено!");
    };

    window.pcInstallApp = async function (appId) {
        const gs = getGameState();
        ensurePcState(gs);
        const app = PC_APPS_CATALOG.find(a => a.id === appId);
        if (!app) return;
        const alreadyOwned = app.price === 0 || gs.pcOwnedApps.includes(appId);
        if (!alreadyOwned) {
            if ((Number(gs.coins) || 0) < app.price) {
                if (showDialog) showDialog("Недостатньо монет", `Для покупки «${app.name}» потрібно ${formatNumberFull(app.price)} 💰.`, "💸");
                return;
            }
            gs.coins -= app.price;
            markLocalCoinsChanged();
            gs.pcOwnedApps.push(appId);
            if (renderHUD) renderHUD();
        }
        gs.pcTrashApps = gs.pcTrashApps.filter(id => id !== appId);
        if (!gs.pcInstalledApps.includes(appId)) gs.pcInstalledApps.push(appId);
        if (sfx && sfx.win) sfx.win();
        render();
        await saveGame();
        if (showToast) showToast(`✅ Встановлено «${app.name}» на робочий стіл!`);
    };

    window.pcSaveNotes = async function () {
        const gs = getGameState();
        ensurePcState(gs);
        const el = document.getElementById("pc-notepad-area");
        if (!el) return;
        gs.pcNotes = el.value;
        await saveGame();
        if (showToast) showToast("💾 Нотатки Блокнота збережено!");
    };

    window.pcCalcPress = function (key) {
        if (key === "C") {
            calcDisplay = "0"; calcAcc = null; calcOp = null; calcFresh = true;
        } else if (["+", "-", "*", "/"].includes(key)) {
            calcAcc = parseFloat(calcDisplay) || 0;
            calcOp = key;
            calcFresh = true;
        } else if (key === "=") {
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

    window.pcPlayTrack = function (idx) {
        playRetroTune(idx);
        if (showToast) showToast("🎵 Winamp 98: відтворення треку #" + (idx + 1));
    };

    window.pcTrainerClick = function () {
        const gs = getGameState();
        ensurePcState(gs);
        if (!trainerActive) {
            trainerActive = true;
            trainerClicks = 1;
            trainerTimeLeft = 10;
            if (trainerInterval) clearInterval(trainerInterval);
            trainerInterval = setInterval(async () => {
                trainerTimeLeft -= 1;
                if (trainerTimeLeft <= 0) {
                    clearInterval(trainerInterval);
                    trainerInterval = null;
                    trainerActive = false;
                    const cps = trainerClicks / 10;
                    if (cps > gs.pcBestCps) {
                        gs.pcBestCps = cps;
                        await saveGame();
                        if (showToast) showToast(`🏆 Новий рекорд CPS: ${cps.toFixed(1)} клік/сек!`);
                    }
                }
                render();
            }, 1000);
        } else {
            trainerClicks += 1;
        }
        render();
    };

    window.pcMinesReset = function () {
        initMinesBoard();
        render();
    };

    window.pcMinesReveal = function (idx) {
        if (!minesState || minesState.status !== "playing") return;
        const cell = minesState.cells[idx];
        if (!cell || cell.open) return;
        cell.open = true;
        if (cell.bomb) {
            minesState.status = "lost";
            minesState.cells.forEach(c => { if (c.bomb) c.open = true; });
        } else {
            const unrevealedSafe = minesState.cells.filter(c => !c.bomb && !c.open).length;
            if (unrevealedSafe === 0) {
                minesState.status = "won";
                if (sfx && sfx.win) sfx.win();
            }
        }
        render();
    };

    return { render };
}
