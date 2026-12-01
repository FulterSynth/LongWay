// ===== COMPUTER_UI.JS — Робочий стіл Win98 OS: Корзина, AppShop (Блокнот + Калькулятор) (v9.0.0) =====
import { escapeHtml } from "./economy.js?v=9.0.0";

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
    }
];

const VALID_APP_IDS = new Set(PC_APPS_CATALOG.map(a => a.id));

let activeWindowId = null; // null | "recycle" | "appshop" | "notepad" | "calc"
let calcDisplay = "0";
let calcAcc = null;
let calcOp = null;
let calcFresh = true;

function ensurePcState(gameState) {
    if (!Array.isArray(gameState.pcInstalledApps)) gameState.pcInstalledApps = ["notepad"];
    if (!Array.isArray(gameState.pcTrashApps)) gameState.pcTrashApps = [];
    if (!Array.isArray(gameState.pcOwnedApps)) gameState.pcOwnedApps = ["notepad", "calc"];
    if (typeof gameState.pcNotes !== "string") gameState.pcNotes = "";

    // Очищаємо застарілі ID програм, яких більше немає в AppShop
    gameState.pcInstalledApps = gameState.pcInstalledApps.filter(id => VALID_APP_IDS.has(id));
    gameState.pcTrashApps = gameState.pcTrashApps.filter(id => VALID_APP_IDS.has(id));
    gameState.pcOwnedApps = Array.from(new Set([...gameState.pcOwnedApps.filter(id => VALID_APP_IDS.has(id)), "notepad", "calc"]));
}

export function createComputerController(deps) {
    const {
        getGameState,
        saveGame,
        openComputerPage,
        closeToDesktop,
        setWindowTitle,
        sfx,
        showToast
    } = deps;

    function renderDesktopIcons() {
        const host = document.getElementById("os-desktop-pc-icons");
        if (!host) return;
        const gs = getGameState();
        ensurePcState(gs);

        const installed = gs.pcInstalledApps
            .map(id => PC_APPS_CATALOG.find(a => a.id === id))
            .filter(Boolean);
        const trashedCount = gs.pcTrashApps.length;

        const installedHtml = installed.map(app => `
            <div class="pc-icon" draggable="true"
                 ondragstart="pcDragApp(event, '${app.id}')"
                 onclick="pcOpenWindow('${app.id}')"
                 title="Відкрити «${escapeHtml(app.name)}» (або перетягніть у Корзину)">
                <button class="pc-icon-del" onclick="event.stopPropagation(); pcMoveToTrash('${app.id}')" title="Видалити в Корзину">×</button>
                <div class="pc-icon-glyph">${app.icon}</div>
                <div class="pc-icon-label">${escapeHtml(app.name)}</div>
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
                 title="Корзина — перетягніть сюди програму або натисніть, щоб відкрити">
                <div class="pc-icon-glyph">${trashedCount > 0 ? "🗑️" : "🧺"}</div>
                <div class="pc-icon-label">Корзина${trashedCount > 0 ? ` (${trashedCount})` : ""}</div>
            </div>
            ${installedHtml}
        `;
    }

    function render() {
        renderDesktopIcons();
        const root = document.getElementById("computer-desktop-root");
        if (!root) return;
        const gs = getGameState();
        ensurePcState(gs);

        const trashed = gs.pcTrashApps
            .map(id => PC_APPS_CATALOG.find(a => a.id === id))
            .filter(Boolean);

        if (activeWindowId === "recycle") {
            if (setWindowTitle) setWindowTitle("🗑️", "Корзина");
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
                            <button class="btn danger" onclick="pcDeletePermanently('${app.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🔥 Видалити</button>
                        </div>
                    </div>
                `).join("")
                : `<div class="muted" style="padding:20px;text-align:center">🧺 Корзина порожня.<br>Щоб видалити програму з робочого столу, натисніть <b>×</b> на її іконці або перетягніть її на Корзину.</div>`;

            root.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
                    <span style="font-size:11px;color:#333">Програм у корзині: <b>${trashed.length}</b></span>
                    <button class="btn danger" ${trashed.length === 0 ? "disabled" : ""} onclick="pcEmptyTrash()" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">🗑️ Очистити корзину</button>
                </div>
                <div class="pc-list-box">${itemsHtml}</div>
            `;
            return;
        }

        if (activeWindowId === "appshop") {
            if (setWindowTitle) setWindowTitle("🛍️", "AppShop — Магазин додатків");
            const cardsHtml = PC_APPS_CATALOG.map(app => {
                const isInstalled = gs.pcInstalledApps.includes(app.id);
                const isInTrash = gs.pcTrashApps.includes(app.id);
                let actionBtn = "";
                if (isInstalled) {
                    actionBtn = `
                        <button class="btn success" onclick="pcOpenWindow('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">▶️ Відкрити</button>
                        <button class="btn" onclick="pcMoveToTrash('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">🗑️ У корзину</button>
                    `;
                } else if (isInTrash) {
                    actionBtn = `<button class="btn default" onclick="pcRestoreFromTrash('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px">↩️ Відновити з корзини</button>`;
                } else {
                    actionBtn = `<button class="btn default" onclick="pcInstallApp('${app.id}')" style="min-height:26px;min-width:auto;padding:2px 10px;font-size:11px;font-weight:bold">⬇️ Встановити</button>`;
                }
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

            root.innerHTML = `
                <div style="font-size:11px;color:#333;margin-bottom:8px">Встановлюйте програми на робочий стіл вашого комп'ютера. Непотрібні програми можна видалити в Корзину.</div>
                <div class="pc-shop-grid">${cardsHtml}</div>
            `;
            return;
        }

        if (activeWindowId === "notepad") {
            if (setWindowTitle) setWindowTitle("📝", "Блокнот 98");
            root.innerHTML = `
                <textarea id="pc-notepad-area" class="pc-notepad-area" placeholder="Запишіть сюди ваші плани, ціни чи нотатки...">${escapeHtml(gs.pcNotes || "")}</textarea>
                <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px">
                    <button class="btn default" onclick="pcSaveNotes()" style="min-height:28px;padding:3px 14px;font-size:11px;font-weight:bold">💾 Зберегти нотатки</button>
                </div>
            `;
            return;
        }

        if (activeWindowId === "calc") {
            if (setWindowTitle) setWindowTitle("🧮", "Калькулятор 98");
            const keys = ["7","8","9","/","4","5","6","*","1","2","3","-","0",".","=","+"];
            root.innerHTML = `
                <div class="pc-calc-wrap">
                    <div class="pc-calc-screen" id="pc-calc-screen">${escapeHtml(calcDisplay)}</div>
                    <div style="display:flex;justify-content:flex-end;margin-bottom:6px">
                        <button class="btn danger" onclick="pcCalcPress('C')" style="min-height:26px;min-width:56px;font-size:11px">C</button>
                    </div>
                    <div class="pc-calc-grid">
                        ${keys.map(k => `<button class="btn" onclick="pcCalcPress('${k}')" style="min-height:34px;min-width:auto;font-weight:bold;font-size:13px">${k}</button>`).join("")}
                    </div>
                </div>
            `;
            return;
        }

        root.innerHTML = "";
    }

    window.pcOpenWindow = function (winId) {
        activeWindowId = winId;
        if (sfx && sfx.click) sfx.click();
        if (openComputerPage) openComputerPage();
        render();
    };

    window.pcCloseWindow = function () {
        activeWindowId = null;
        if (closeToDesktop) closeToDesktop();
        renderDesktopIcons();
    };

    window.pcDragApp = function (ev, appId) {
        if (ev && ev.dataTransfer) ev.dataTransfer.setData("text/plain", appId);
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
        if (activeWindowId === appId) {
            activeWindowId = null;
            if (closeToDesktop) closeToDesktop();
        }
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
        if (showToast && app) showToast(`🔥 «${app.name}» видалено з комп'ютера (можна встановити знову в AppShop)`);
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

    return { render, renderDesktopIcons };
}
