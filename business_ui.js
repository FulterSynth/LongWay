// ===== BUSINESS_UI.JS — Чистий, інтуїтивний кабінет бізнесу без зайвих вкладок (v8.0.0) =====
import {
    ZONE_INFO,
    BUSINESS_UPGRADES,
    INDUSTRIAL_UPGRADES,
    STATE_BOT_CANDIDATES,
    MAX_BOT_QUOTA_PER_PLOT
} from "./config.js?v=10.1.0";
import {
    formatNumberFull,
    formatDuration,
    escapeHtml,
    countPlotBots,
    getBotMinWage
} from "./economy.js?v=10.1.0";

export function renderSimpleBusinessCard({
    plot,
    owned,
    bld,
    calc,
    sup,
    cs,
    fin,
    wCount,
    suppliers,
    subscribers,
    campaigns,
    workersRosterHtml,
    growthExpanded
}) {
    const zInfo = ZONE_INFO[plot.zone] || ZONE_INFO.residential;
    const isInd = plot.zone === "industrial" || Boolean(bld && (bld.indBranch || bld.targetZone));
    const baseWage = Number(owned.wage) > 0 ? Number(owned.wage) : bld.defaultWage;
    const treasury = Math.max(0, Number(owned.treasury) || 0);
    const isOrderProfitable = fin.ownerNetMargin >= 0;
    const upgs = owned.upgrades || {};
    const zoneUpgrades = isInd ? INDUSTRIAL_UPGRADES : BUSINESS_UPGRADES;
    const ownedUpgCount = zoneUpgrades.filter(u => upgs[u.id]).length;
    const qPct = Math.min(100, Math.round((cs.current / Math.max(1, cs.max)) * 100));
    const sPct = Math.min(100, Math.round((sup.stock / Math.max(1, sup.maxStock)) * 100));
    const overCap = cs.current > cs.max;
    const botsUsed = countPlotBots(owned);
    const minBotWage = getBotMinWage(bld);

    const branchBadge = bld.indBranch === "heavy"
        ? `<span class="branch-pill heavy">🟩 Тяжка пром ➔ 🏡 Жила</span>`
        : (bld.indBranch === "light" ? `<span class="branch-pill light">🟦 Легка пром ➔ 🏪 Комерція</span>` : `<span class="branch-pill">${escapeHtml(zInfo.shortName)}</span>`);

    // 1. Світлофор стану
    let statusHtml = "";
    if (wCount === 0) {
        statusHtml = `<div class="biz-status-banner warn"><span>🟡 <b>Немає працівників!</b> Запросіть гравця або найміть квотного різноробочого нижче.</span></div>`;
    } else if (sup.stock <= 0 && !sup.autoRestock) {
        statusHtml = `<div class="biz-status-banner err"><span>🔴 <b>Склад порожній (0 од.), а автопоповнення вимкнено!</b> Поповніть склад або ввімкніть галочку нижче.</span></div>`;
    } else if (isInd) {
        statusHtml = `<div class="biz-status-banner ok"><span>🟢 <b>Завод працює:</b> 1 од. сировини ➔ 2–4 од. товару ➔ Продаж іншим гравцям або місту = гроші в Касу (автопродаж на ЗП працює автоматично).</span></div>`;
    } else {
        statusHtml = `<div class="biz-status-banner ok"><span>🟢 <b>Бізнес працює:</b> Клієнт платить чек ➔ Мінус податок (${fin.turnoverTaxPct}%) і ЗП ➔ Чистий прибуток у Касу.</span></div>`;
    }

    // 2. Простий блок Складу (1 постачальник + 1 галочка автопоповнення + 1-2 кнопки)
    let supplyHtml = "";
    if (isInd) {
        const finPct = Math.min(100, Math.round((sup.finishedStock / Math.max(1, sup.maxFinishedStock)) * 100));
        const subsHtml = subscribers.length
            ? subscribers.map(s => `<div class="b2b-contract-row"><span>${s.bld ? s.bld.icon : "🏢"} <b>${escapeHtml(s.plot.name)}</b> (${escapeHtml(s.owned.owner)})</span><span>Склад: <b>${s.sup.stock}/${s.sup.maxStock}</b></span></div>`).join("")
            : `<div class="muted">Поки ніхто не підключився на автозакупівлю.</div>`;

        supplyHtml = `
            <div class="simple-panel-box">
                <div class="simple-step-title">
                    <span>📦 Готова продукція: <b>${sup.finishedStock} / ${sup.maxFinishedStock} од.</b></span>
                    <button class="btn success" ${sup.finishedStock <= 0 ? "disabled" : ""} onclick="sellFinishedGoodsToState(${plot.id})" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">
                        💰 Здати місту (+${formatNumberFull(sup.govTotalValue)} 💰)
                    </button>
                </div>
                <div class="supply-bar-wrap" style="height:12px"><div class="output-bar-fill" style="width:${finPct}%"></div></div>
                <div style="font-size:11px;color:#0b5e28;font-weight:bold;margin-top:2px">🤝 Поставили вас на автозакупівлю (${subscribers.length}):</div>
                ${subsHtml}
                <div style="border-top:1px dashed #808080;padding-top:6px;margin-top:4px">
                    <div class="simple-step-title">
                        <span>🔩 Сировина: <b>${sup.stock} / ${sup.maxStock} од.</b></span>
                        <label style="font-size:11px;font-weight:normal;cursor:pointer;display:flex;align-items:center;gap:4px">
                            <input type="checkbox" ${sup.autoRestock ? "checked" : ""} onchange="setPlotAutoRestockMode(${plot.id}, this.checked ? 'bulk25' : 'off')">
                            Автопоповнення
                        </label>
                    </div>
                    <div class="supply-bar-wrap" style="height:10px;margin:3px 0"><div class="supply-bar-fill" style="width:${sPct}%"></div></div>
                    <button class="btn default" ${sup.fullUnits <= 0 ? "disabled" : ""} onclick="buyPlotSupplies(${plot.id}, 'full')" style="width:100%;min-height:26px;font-size:11px">
                        🚂 Поповнити сировину +${sup.fullUnits} од. (-20%: ${formatNumberFull(sup.fullCost)} 💰)
                    </button>
                </div>
            </div>
        `;
    } else {
        const selectedSup = sup.autoSupplierPlotId !== null ? suppliers.find(s => s.plot.id === sup.autoSupplierPlotId) : null;
        const supOpts = [
            `<option value="city"${sup.autoSupplierPlotId === null ? " selected" : ""}>🏛️ Міський опт (резерв, -20%)</option>`,
            ...suppliers.map(s => `<option value="${s.plot.id}"${sup.autoSupplierPlotId === s.plot.id ? " selected" : ""}>🏭 ${escapeHtml(s.plot.name)} (${escapeHtml(s.owned.owner)}) — -28% • є ${s.finishedStock} од.</option>`)
        ].join("");

        const buyBtn = selectedSup && selectedSup.finishedStock > 0
            ? `<button class="btn success" ${sup.fullUnits <= 0 ? "disabled" : ""} onclick="buySuppliesFromFactory(${plot.id}, ${selectedSup.plot.id}, 'full')" style="width:100%;min-height:28px;font-size:11px;font-weight:bold">🤝 Купити у заводу +${Math.min(sup.fullUnits, selectedSup.finishedStock)} од. (-28%: ${formatNumberFull(Math.min(sup.fullUnits, selectedSup.finishedStock) * sup.b2bUnitCost)} 💰)</button>`
            : `<button class="btn default" ${sup.fullUnits <= 0 ? "disabled" : ""} onclick="buyPlotSupplies(${plot.id}, 'full')" style="width:100%;min-height:28px;font-size:11px;font-weight:bold">🚚 Поповнити склад +${sup.fullUnits} од. (-20%: ${formatNumberFull(sup.fullCost)} 💰)</button>`;

        supplyHtml = `
            <div class="simple-panel-box">
                <div class="simple-step-title">
                    <span>📦 Склад товару: <b>${sup.stock} / ${sup.maxStock} од.</b></span>
                    <label style="font-size:11px;font-weight:normal;cursor:pointer;display:flex;align-items:center;gap:4px">
                        <input type="checkbox" ${sup.autoRestock ? "checked" : ""} onchange="setPlotAutoRestockMode(${plot.id}, this.checked ? 'bulk25' : 'off')">
                        Автопоповнення
                    </label>
                </div>
                <div class="supply-bar-wrap" style="height:12px"><div class="supply-bar-fill" style="width:${sPct}%"></div></div>
                <div style="font-size:11px;color:#333">
                    <b>Постачальник:</b>
                    <select class="input-field" onchange="setPlotAutoSupplier(${plot.id}, this.value)" style="width:100%;margin-top:2px;padding:3px 5px;font-size:11px;height:26px">
                        ${supOpts}
                    </select>
                </div>
                ${buyBtn}
            </div>
        `;
    }

    // 3. Розвиток закладу (Покращення + Реклама в одному чистому розкривному блоці)
    const upgCardsHtml = zoneUpgrades.map(u => {
        const isOwned = Boolean(upgs[u.id]);
        return `
            <div class="feature-item-card${isOwned ? " owned" : ""}">
                <div>
                    <div class="feature-card-head"><span>${u.name}</span><span class="feature-card-Effect">${u.badge}</span></div>
                    <div class="feature-card-desc" style="margin-top:3px">${escapeHtml(u.desc)}</div>
                </div>
                ${isOwned
                    ? `<div style="color:#006400;font-weight:bold;font-size:11px">✓ Встановлено</div>`
                    : `<button class="btn default" onclick="buyPlotUpgrade(${plot.id}, '${u.id}')" style="width:100%;min-height:26px;font-size:11px">Купити (${formatNumberFull(u.cost)} 💰)</button>`}
            </div>
        `;
    }).join("");

    const adCardsHtml = campaigns.map(a => {
        const isThisAdActive = cs.adActive && owned.adName === a.name;
        return `
            <div class="feature-item-card${isThisAdActive ? " active-ad" : ""}">
                <div>
                    <div class="feature-card-head"><span>${a.name}</span><span class="feature-card-Effect">${a.badge}</span></div>
                    <div class="ad-roi-box" style="margin-top:4px">
                        <div>👥 +${a.totalExtraClients} клієнтів (<b>+${a.instantClients} миттєво</b>)</div>
                        <div>📈 Чистий плюс у Касу: <b>+${formatNumberFull(a.netProfit)} 💰</b> (x${a.roiMult})</div>
                    </div>
                </div>
                <button class="btn ${isThisAdActive ? "" : "success"}" onclick="buyPlotAd(${plot.id}, '${a.id}')" style="width:100%;min-height:26px;font-size:11px;font-weight:bold">
                    📢 Запустити (${formatNumberFull(a.cost)} 💰)
                </button>
            </div>
        `;
    }).join("");

    const nextFreeBot = STATE_BOT_CANDIDATES.find(b => !(owned.workers && owned.workers[b.name])) || STATE_BOT_CANDIDATES[0];
    const botQuickHtml = botsUsed < MAX_BOT_QUOTA_PER_PLOT
        ? `<div class="state-exchange-box" style="margin:0">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <span><b style="color:#4b0082">🏛️ Біржа ЦЗ (${botsUsed}/${MAX_BOT_QUOTA_PER_PLOT}):</b> найняти квотного різноробочого (1 замовл./75с, ЗП ≥ <b>${minBotWage} 💰</b>)</span>
                <button class="btn default" onclick="hireStateBotWorker(${plot.id}, '${nextFreeBot.id}')" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🤖 Найняти різноробочого</button>
            </div>
           </div>`
        : "";

    return `
        <div class="biz-card-shell" id="biz_card_${plot.id}">
            <div class="biz-card-header">
                <div class="biz-card-title">${bld.icon} ${escapeHtml(bld.name)} — ${escapeHtml(plot.name)} ${branchBadge}</div>
                <div style="display:flex;gap:5px">
                    <button class="btn success" onclick="openJobInviteMail(${plot.id})" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">📍 Запросити</button>
                    <button class="btn" onclick="focusPlotFromMail(${plot.id})" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">🗺️ Мапа</button>
                </div>
            </div>

            ${statusHtml}

            <!-- ГОЛОВНИЙ ЕКРАН БІЗНЕСУ: Каса + Склад -->
            <div class="simple-biz-grid">
                <!-- Ліва колонка: Каса + Чек + ЗП -->
                <div class="simple-panel-box" style="background:#f3fbf3;border-color:#2d7a2d">
                    <div class="simple-step-title" style="color:#004d00">
                        <span>🏦 Каса: <b style="font-size:15px">💰 ${formatNumberFull(treasury)}</b></span>
                        <span style="font-size:10px;color:#800000">Земля: -${calc.landTax}/год</span>
                    </div>
                    <div style="display:flex;gap:5px;flex-wrap:wrap">
                        <button class="btn success" onclick="withdrawPlotTreasury(${plot.id}, null, true)" ${treasury <= 0 ? "disabled" : ""} style="flex:1;min-height:26px;font-size:11px;font-weight:bold">📥 Забрати все</button>
                        <input type="number" class="input-field" id="hub_fund_${plot.id}" placeholder="Сума..." min="10" style="max-width:75px;padding:2px 5px;font-size:11px">
                        <button class="btn" onclick="fundPlotTreasury(${plot.id}, 'hub_fund_${plot.id}')" style="min-height:26px;min-width:auto;padding:2px 7px;font-size:11px">➕ В касу</button>
                    </div>
                    <div style="font-size:11px;background:#ffffff;border:1px solid #a0c8a0;padding:5px 7px">
                        <b>1 замовлення:</b> ${isInd ? `2 од. (~${fin.grossCheck} 💰)` : `Чек ${fin.grossCheck} 💰`} − Податок ${fin.taxAmount} − ЗП ${fin.wage} = <b style="color:${isOrderProfitable ? "#006400" : "#900000"}">${isOrderProfitable ? "+" : ""}${fin.ownerNetMargin} 💰</b>
                    </div>
                    <div class="bank-input-wrap">
                        <span style="font-size:11px;font-weight:bold">ЗП:</span>
                        <input type="number" class="input-field" id="hub_basewage_${plot.id}" value="${baseWage}" min="5" max="50000" oninput="previewHubBaseWageMargin(${plot.id})" style="max-width:68px;padding:2px 5px;font-size:11px">
                        <button class="btn default" onclick="savePlotWage(${plot.id}, 'hub_basewage_${plot.id}', false)" style="min-height:24px;min-width:auto;padding:2px 6px;font-size:10px">💾 Новим</button>
                        <button class="btn" onclick="savePlotWage(${plot.id}, 'hub_basewage_${plot.id}', true)" style="min-height:24px;min-width:auto;padding:2px 6px;font-size:10px">👥 Всім</button>
                    </div>
                    <div id="hub_wage_hint_${plot.id}" style="font-size:10px;color:#004000"></div>
                </div>

                <!-- Права колонка: Склад і Постачальник -->
                ${supplyHtml}
            </div>

            <!-- ДЛЯ ПРОМЗОНИ: ВИРОБНИЦТВО СИРОВИНИ + МОДЕРНІЗАЦІЯ ЦЕХУ (БЕЗ ХВИЛЬ КЛІЄНТІВ І РЕКЛАМИ); ДЛЯ ІНШИХ: ЧЕРГА + РОЗВИТОК -->
            <div class="simple-panel-box" style="background:${isInd ? "#f5fff6" : "#f4f8ff"};border-color:${isInd ? "#2e7d32" : "#2980ff"}">
                ${isInd ? `
                    <div class="simple-step-title">
                        <span>🏭 Виробництво сировини: <b>${2 + (sup.indOutputBonus || 0)}+ од./цикл</b>${sup.indOutputBonus > 0 ? ` <span style="color:#006400">(+${sup.indOutputBonus} від цеху)</span>` : ""}</span>
                        <span>📦 Склад: <b>${sup.finishedStock} / ${sup.maxFinishedStock} од.</b></span>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                        <span style="font-size:11px;color:#333">Модернізацій цеху: <b>${ownedUpgCount}/${zoneUpgrades.length}</b> • Готова продукція йде на склад (закуповують бізнеси або Держзамовлення)</span>
                        <button class="btn default" onclick="toggleBizGrowthPanel(${plot.id})" style="min-height:26px;padding:2px 10px;font-size:11px;font-weight:bold">
                            ${growthExpanded ? "▲ Сховати Модернізацію заводу" : `⚙️ Модернізація заводу (${ownedUpgCount}/${zoneUpgrades.length}) ▼`}
                        </button>
                    </div>
                    ${growthExpanded ? `
                        <div style="border-top:1px solid #86c78c;padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:8px">
                            <div style="font-weight:bold;color:#0b5e28;font-size:11px">⚙️ Модернізація виробництва (назавжди збільшує вихід сировини та склад):</div>
                            <div class="upgrade-ad-cards-grid">${upgCardsHtml}</div>
                        </div>
                    ` : ""}
                ` : `
                    <div class="simple-step-title">
                        <span>👥 Спільна черга (на ${wCount} роб.): <b>${cs.current} / ${cs.max}</b> (+${cs.perWave}/2хв • ${cs.perHour}/год)</span>
                        <span>${cs.current >= cs.max ? (overCap ? "🔥 Реклама+" : "✓ Повна") : `🌊 +${cs.perWave} за <span class="js-wave-sec">${cs.nextClientSec}с</span>`}</span>
                    </div>
                    <div class="shared-pool-bar-wrap" style="height:10px"><div class="shared-pool-bar-fill${overCap ? " overcap" : ""}" style="width:${qPct}%"></div></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                        <span style="font-size:11px;color:#333">${cs.adActive ? `🔥 Реклама: <b>${escapeHtml(cs.adName)}</b> (ще ${formatDuration(cs.adRemainingMs)})` : `Покращень встановлено: <b>${ownedUpgCount}/${zoneUpgrades.length}</b>`}</span>
                        <button class="btn default" onclick="toggleBizGrowthPanel(${plot.id})" style="min-height:26px;padding:2px 10px;font-size:11px;font-weight:bold">
                            ${growthExpanded ? "▲ Сховати Покращення і Рекламу" : "📈 Розвиток закладу (Покращення і Реклама) ▼"}
                        </button>
                    </div>
                    ${growthExpanded ? `
                        <div style="border-top:1px solid #90b0d0;padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:8px">
                            <div style="font-weight:bold;color:#000080;font-size:11px">📢 Реклама (швидкі клієнти в чергу, 100% окупність):</div>
                            <div class="upgrade-ad-cards-grid">${adCardsHtml}</div>
                            <div style="font-weight:bold;color:#000080;font-size:11px">🏗️ Постійні покращення (назавжди розширюють чергу):</div>
                            <div class="upgrade-ad-cards-grid">${upgCardsHtml}</div>
                        </div>
                    ` : ""}
                `}
            </div>

            <!-- Працівники підприємства -->
            <div class="simple-panel-box">
                <div class="simple-step-title">
                    <span>👷 Працівники підприємства (${wCount})</span>
                    <button class="btn success" onclick="openJobInviteMail(${plot.id})" style="min-height:24px;min-width:auto;padding:2px 8px;font-size:11px">📍 Запросити гравця</button>
                </div>
                ${botQuickHtml}
                <div class="workers-roster" style="max-height:240px">${workersRosterHtml}</div>
            </div>
        </div>
    `;
}
