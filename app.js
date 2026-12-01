import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, set, get, child, update, onValue, runTransaction, push } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { MiniGameManager, sfx } from "./minigames.js?v=10.1.0";
import {
    APP_VERSION, SAVE_INTERVAL_MS, HEARTBEAT_MS, ONLINE_THRESHOLD_MS, LEADERBOARD_LIMIT,
    HOUR_MS, DEPOSIT_RATE_PER_HOUR,
    BOHDAN_ACTIVE_MS, BOHDAN_REST_MS, BOHDAN_CYCLE_MS, BOHDAN_CYCLE_EPOCH, BOHDAN_DISCOUNT_MULT,
    ORDER_STEPS_REQUIRED, PRIVATE_STEP_COOLDOWN_MS, PRIVATE_ORDER_COOLDOWN_MS,
    MUNICIPAL_STEP_COOLDOWN_MS, MUNICIPAL_ORDER_COOLDOWN_MS, MUNICIPAL_TASK_REWARD,
    PRIVATE_ORDER_STAGE_LABELS, INDUSTRIAL_ORDER_STAGE_LABELS, OWNER_ASSIGNED_TITLES,
    BOT_ORDER_INTERVAL_MS, MAX_BOT_QUOTA_PER_PLOT, MAX_BOT_OFFLINE_MS, STATE_BOT_CANDIDATES,
    ZONE_SUPPLY_NAMES, ZONE_ROLE_DESCRIPTIONS, BUSINESS_UPGRADES, INDUSTRIAL_UPGRADES, BUSINESS_ADS, WAVE_INTERVAL_MS,
    DEFAULT_CITY_TAX_POLICY, ELECTION_DURATION_MS, MAYOR_TERM_MS, MAYOR_MIN_CAPITAL,
    MAYOR_MAX_CONSECUTIVE_TERMS, CITY_UPKEEP_PER_HOUR, MAYOR_SALARY_PER_HOUR,
    REZONE_PLOT_COST, IMPEACHMENT_VOTES_REQUIRED,
    COURSES, JOBS, ZONE_INFO, LEGACY_IND_BUILDINGS, DOBRE_MENU,
    KOVEL_CENTER, KOVEL_BOUNDS, MAP_BUILDINGS, MAP_PLOTS_BASE, firebaseConfig
} from "./config.js?v=10.1.0";
import {
    formatNumber, formatNumberFull, formatTimeAgo, formatDuration, escapeHtml,
    formatPlotCoords, getStageLabelsForZone, getBotMinWage, countPlotBots,
    getBuildingTierIndex, getBuildingDef, getSupplyUnitCost, getSupplyMaxCapacity, getIndustrialUpgradeBonuses,
    getFinishedGoodsMaxCapacity, getBaseClientsPerHour, getCommercialStaffFlowBonus,
    getCurrentWaveSecLeft, getWorkerZoneSkillBonusPct, geoDistMeters,
    getBuildingProximityBonus, getDensityBonus, getPlotNeighbors,
    countOwnedNeighbors, calcPlotPrice, getBohdanGlobalSchedule, createDefaultCityGov
} from "./economy.js?v=10.1.0";
import { renderSimpleBusinessCard } from "./business_ui.js?v=10.1.0";
import { createComputerController } from "./computer_ui.js?v=10.1.0";

function getPlotSupplyState(plot, ownedData) {
    if (!plot || !ownedData || !ownedData.building) {
        return {
            stock: 0, maxStock: 0, unitCost: 0, b2bUnitCost: 0,
            bulk25Units: 0, bulk25Cost: 0, fullUnits: 0, fullCost: 0,
            b2bBulk25Cost: 0, b2bFullCost: 0,
            finishedStock: 0, maxFinishedStock: 0, govUnitPrice: 0, govTotalValue: 0,
            b2bSoldUnits: 0, b2bEarnedTotal: 0,
            autoRestock: true, supplyLabel: "📦 Сировина"
        };
    }
    const bld = getBuildingDef(plot.zone, ownedData.building);
    const maxStock = getSupplyMaxCapacity(plot.zone, ownedData.building, ownedData);
    const stock = ownedData.supplyStock !== undefined ? Math.max(0, Math.floor(Number(ownedData.supplyStock) || 0)) : Math.min(40, maxStock);
    const unitCost = getSupplyUnitCost(bld);
    // Купівля напряму на біржі у гравців Промзони дає найбільшу знижку: -28% (вигідніше за системний опт -12%/-20%!)
    const b2bUnitCost = Math.max(1, Math.round(unitCost * 0.72));
    const bulk25Units = Math.min(25, Math.max(0, maxStock - stock));
    const fullUnits = Math.max(0, maxStock - stock);
    const bulk25Cost = Math.max(1, Math.round(bulk25Units * unitCost * 0.88));
    const fullCost = Math.max(1, Math.round(fullUnits * unitCost * 0.80));
    const b2bBulk25Cost = Math.max(1, bulk25Units * b2bUnitCost);
    const b2bFullCost = Math.max(1, fullUnits * b2bUnitCost);

    const isInd = plot.zone === "industrial";
    const indBonus = isInd ? getIndustrialUpgradeBonuses(ownedData) : { outputBonus: 0, storageMult: 1 };
    const maxFinishedStock = isInd ? getFinishedGoodsMaxCapacity(ownedData.building, ownedData) : 0;
    const finishedStock = isInd
        ? (ownedData.finishedStock !== undefined ? Math.max(0, Math.floor(Number(ownedData.finishedStock) || 0)) : 24)
        : 0;
    // Реалістична ціна викупу 1 од. готової продукції заводу на Держзамовленні (~85% від базової вартості, покриває сировину + ЗП + маржу!)
    const govUnitPrice = isInd ? Math.max(12, Math.round((bld ? bld.clickProfit : 170) / 2 * 0.85)) : 0;
    const govTotalValue = finishedStock * govUnitPrice;
    const b2bSoldUnits = Math.max(0, Math.floor(Number(ownedData.b2bSoldUnits) || 0));
    const b2bEarnedTotal = Math.max(0, Math.floor(Number(ownedData.b2bEarnedTotal) || 0));

    const autoRestockMode = ownedData.autoRestockMode
        ? String(ownedData.autoRestockMode)
        : (ownedData.autoRestock === false ? "off" : "retail");
    const autoRestock = autoRestockMode !== "off";
    const autoSupplierPlotId = (ownedData.autoSupplierPlotId !== undefined && ownedData.autoSupplierPlotId !== null && ownedData.autoSupplierPlotId !== "")
        ? Number(ownedData.autoSupplierPlotId)
        : null;
    const autoSellForWage = ownedData.autoSellForWage !== undefined ? Boolean(ownedData.autoSellForWage) : true;
    const supplyLabel = ZONE_SUPPLY_NAMES[plot.zone] || "📦 Сировина і товари";

    return {
        stock,
        maxStock,
        unitCost,
        b2bUnitCost,
        bulk25Units,
        bulk25Cost,
        fullUnits,
        fullCost,
        b2bBulk25Cost,
        b2bFullCost,
        finishedStock,
        maxFinishedStock,
        indOutputBonus: indBonus.outputBonus,
        govUnitPrice,
        govTotalValue,
        b2bSoldUnits,
        b2bEarnedTotal,
        autoRestock,
        autoRestockMode,
        autoSupplierPlotId,
        autoSellForWage,
        supplyLabel
    };
}

function getAvailableIndustrialSuppliers(buyerZone = null) {
    const suppliers = [];
    if (!sharedPlots) return suppliers;
    MAP_PLOTS_BASE.forEach(p => {
        if (p.zone !== "industrial") return;
        const owned = getOwnedPlotData(p.id);
        if (!owned || !owned.building) return;
        const bld = getBuildingDef("industrial", owned.building);
        if (!bld) return;
        if (buyerZone === "residential" && bld.targetZone && bld.targetZone !== "residential" && bld.targetZone !== "all") return;
        if (buyerZone === "commercial" && bld.targetZone && bld.targetZone !== "commercial" && bld.targetZone !== "all") return;
        const sup = getPlotSupplyState(p, owned);
        suppliers.push({
            plot: p,
            owned,
            bld,
            finishedStock: sup.finishedStock,
            maxFinishedStock: sup.maxFinishedStock
        });
    });
    suppliers.sort((a, b) => b.finishedStock - a.finishedStock);
    return suppliers;
}

function getAutoSupplySubscribersForFactory(factoryPlotId) {
    const subs = [];
    if (!sharedPlots) return subs;
    const fid = Number(factoryPlotId);
    MAP_PLOTS_BASE.forEach(p => {
        if (p.zone === "industrial") return;
        const owned = getOwnedPlotData(p.id);
        if (!owned || !owned.building) return;
        const sup = getPlotSupplyState(p, owned);
        if (sup.autoRestock && sup.autoSupplierPlotId === fid) {
            const bld = getBuildingDef(p.zone, owned.building);
            subs.push({ plot: p, owned, bld, sup });
        }
    });
    return subs;
}

async function pullB2BAutoSupplyFromFactory(factoryPlotId, unitsRequested, b2bUnitCost) {
    if (factoryPlotId === null || factoryPlotId === undefined || unitsRequested <= 0) return { unitsBought: 0, totalCost: 0 };
    let unitsBought = 0;
    let totalCost = 0;
    let factoryTax = 0;
    try {
        await runTransaction(ref(db, `plots/${Number(factoryPlotId)}`), (cur) => {
            if (!cur || !cur.building) return;
            const curFin = cur.finishedStock !== undefined ? Math.max(0, Math.floor(Number(cur.finishedStock) || 0)) : 0;
            if (curFin <= 0) return;
            const take = Math.min(curFin, unitsRequested);
            const gross = Math.max(1, take * b2bUnitCost);
            const { turnoverTaxPct } = getZoneTaxRates("industrial");
            const tax = Math.max(1, Math.round(gross * (turnoverTaxPct / 100)));
            const netGain = Math.max(1, gross - tax);
            cur.finishedStock = curFin - take;
            cur.treasury = Math.max(0, Number(cur.treasury) || 0) + netGain;
            cur.b2bSoldUnits = (Number(cur.b2bSoldUnits) || 0) + take;
            cur.b2bEarnedTotal = (Number(cur.b2bEarnedTotal) || 0) + netGain;
            unitsBought = take;
            totalCost = gross;
            factoryTax = tax;
            return cur;
        });
        if (factoryTax > 0) depositToCityTreasury(factoryTax);
    } catch (e) {}
    return { unitsBought, totalCost };
}

// ===== СИСТЕМА ПОТОКУ КЛІЄНТІВ, ПЕРМАНЕНТНОЇ ІНФРАСТРУКТУРИ ТА ТИМЧАСОВОЇ РЕКЛАМИ (v4.3.0) =====
function getPlotClientsState(plot, ownedData) {
    if (!plot || !ownedData || !ownedData.building || plot.zone === "industrial") {
        const wCount = ownedData && ownedData.workers ? Object.keys(ownedData.workers).length : 0;
        return { current: 0, max: 0, perHour: 0, perWave: 0, currentWaveMin: 0, rawCap: 0, adActive: false, adRemainingMs: 0, nextClientSec: 0, secPerClient: 120, workersCount: wCount, clientsPerWorkerPerHour: 0, comStaffFlowBonus: 0 };
    }
    const basePerHour = getBaseClientsPerHour(plot.zone, ownedData.building);
    const upgMap = ownedData.upgrades || {};
    let upgradeBonus = 0;
    BUSINESS_UPGRADES.forEach(u => {
        if (upgMap[u.id]) upgradeBonus += u.clientBonus;
    });
    const comStaffFlowBonus = plot.zone === "commercial" ? getCommercialStaffFlowBonus(ownedData) : 0;

    const now = Date.now();
    const adUntil = Number(ownedData.adUntil) || 0;
    const adActive = adUntil > now;
    const adMultPct = adActive ? (Number(ownedData.adMultPct) || 0) : 0;
    const rawCap = basePerHour + upgradeBonus + comStaffFlowBonus;
    const deficitMult = (cityGov && cityGov.inDeficit) ? 0.75 : 1.0; // Якщо міська казна порожня — місто занепадає (-25% потік клієнтів!)
    const maxClients = Math.max(4, Math.round(rawCap * (1 + adMultPct / 100) * deficitMult)); // Місткість черги (залу)
    const perWave = Math.max(2, Math.round(maxClients / 8)); // Скільки заходить за одну 2-хвилинну хвилю
    const wavesPerHour = Math.round(HOUR_MS / WAVE_INTERVAL_MS); // 30 хвиль на годину (по 120с)
    const perHour = perWave * wavesPerHour; // Чесний реальний потік за годину = perWave × 30

    const currentWaveMin = Math.floor(now / WAVE_INTERVAL_MS);
    const lastWaveMin = ownedData.clientsWaveMin !== undefined
        ? Number(ownedData.clientsWaveMin)
        : Math.floor((Number(ownedData.clientsLastRefillAt) || Number(ownedData.builtAt) || now) / WAVE_INTERVAL_MS);
    const wavesPassed = Math.max(0, Math.min(60, currentWaveMin - lastWaveMin));
    const storedClients = ownedData.clientsRemaining !== undefined ? Number(ownedData.clientsRemaining) : maxClients;
    const addedByWaves = wavesPassed * perWave;

    let current;
    if (storedClients >= maxClients) {
        current = Math.floor(storedClients);
    } else {
        current = Math.min(maxClients, Math.max(0, Math.floor(storedClients) + addedByWaves));
    }

    const nextClientSec = getCurrentWaveSecLeft();
    const workersCount = ownedData.workers ? Object.keys(ownedData.workers).length : 0;
    const clientsPerWorkerPerHour = workersCount > 0 ? Math.max(1, Math.round(perHour / workersCount)) : perHour;

    return {
        current,
        max: maxClients,
        perHour,
        perWave,
        currentWaveMin,
        rawCap,
        basePerHour,
        upgradeBonus,
        comStaffFlowBonus,
        adActive,
        adName: ownedData.adName || "",
        adMultPct,
        adRemainingMs: Math.max(0, adUntil - now),
        nextClientSec,
        secPerClient: 120,
        workersCount,
        clientsPerWorkerPerHour
    };
}

function getPlotAdCampaigns(plot, ownedData) {
    const bld = plot && ownedData ? getBuildingDef(plot.zone, ownedData.building) : null;
    const cs = getPlotClientsState(plot, ownedData);
    const sup = getPlotSupplyState(plot, ownedData);
    const baseWage = Number(ownedData?.wage) > 0 ? Number(ownedData.wage) : (bld ? bld.defaultWage : 15);
    const baselineFin = calcOrderFinancials(plot ? plot.zone : "residential", bld, [], bld ? bld.defaultWage : 15, true);
    const currentFin = calcOrderFinancials(plot ? plot.zone : "residential", bld, [], baseWage, sup.stock > 0);
    const baseMargin = Math.max(8, baselineFin.ownerNetMargin);
    const activeMargin = Math.max(5, currentFin.ownerNetMargin);

    const wavesPerHour = Math.round(HOUR_MS / WAVE_INTERVAL_MS);
    const baseWave = Math.max(2, Math.round(cs.rawCap / 8));
    return BUSINESS_ADS.map(ad => {
        const adWave = Math.max(2, Math.round((cs.rawCap * (1 + ad.multPct / 100)) / 8));
        const flowExtraClients = Math.max(6, (adWave - baseWave) * wavesPerHour * ad.hours);
        const totalExtraClients = ad.instantClients + flowExtraClients;
        // Ціна реклами становить лише ~48-55% від прибутку з МИТТЄВИХ клієнтів, тому реклама гарантовано окупається в 2.5 - 3.8 раза!
        const cost = Math.max(50, Math.round(ad.instantClients * baseMargin * ad.costFactor));
        const instantGain = ad.instantClients * activeMargin;
        const totalGain = totalExtraClients * activeMargin;
        const netProfit = totalGain - cost;
        const roiMult = (totalGain / Math.max(1, cost)).toFixed(1);
        return {
            ...ad,
            cost,
            flowExtraClients,
            totalExtraClients,
            activeMargin,
            instantGain,
            totalGain,
            netProfit,
            roiMult
        };
    });
}

function buildSharedClientsBannerHtml(plot, owned, cs) {
    const isInd = plot.zone === "industrial";
    if (isInd) {
        const sup = getPlotSupplyState(plot, owned);
        const finPct = Math.min(100, Math.round((sup.finishedStock / Math.max(1, sup.maxFinishedStock)) * 100));
        const workersCount = owned && owned.workers ? Object.keys(owned.workers).length : 0;
        return `
            <div class="shared-pool-banner">
                <div class="shared-pool-top">
                    <span class="shared-pool-title">🏭 ВИРОБНИЦТВО СИРОВИНИ:</span>
                    <span class="shared-pool-count">📦 ${sup.finishedStock} / ${sup.maxFinishedStock} од. на складі</span>
                </div>
                <div class="shared-pool-bar-wrap">
                    <div class="shared-pool-bar-fill" style="width:${finPct}%"></div>
                </div>
                <div class="shared-pool-meta">
                    <span>👷 Штат: <b>${workersCount} роб.</b> • ⚙️ Вихід: <b>${2 + (sup.indOutputBonus || 0)}+ од./цикл</b></span>
                    <span>🤝 Продукцію закуповують інші підприємства або Держзамовлення</span>
                </div>
            </div>
        `;
    }
    const unitWord = isInd ? "виробничих циклів" : "клієнтів";
    const overCap = cs.current > cs.max;
    const fillPct = Math.min(100, Math.round((cs.current / Math.max(1, cs.max)) * 100));
    const perWorkerText = cs.workersCount > 0
        ? `👷 Штат: <b>${cs.workersCount} роб.</b> (припадає <b>~${cs.clientsPerWorkerPerHour} ${isInd ? "циклів" : "клієнтів"}/год на 1 робітника</b>)`
        : `⚠️ <b>0 робітників у штаті</b> (найміть гравця або бота ЦЗ, щоб розбирати чергу!)`;
    const nextTimerText = cs.current >= cs.max
        ? (overCap ? `🔥 Понад ліміт від реклами (${cs.current} у черзі, не згорають!)` : `✓ Черга повна (${cs.current}/${cs.max})`)
        : `⏳ +1 новий через <b>${cs.nextClientSec}с</b> (кожні ${cs.secPerClient}с)`;

    return `
        <div class="shared-pool-banner">
            <div class="shared-pool-top">
                <span class="shared-pool-title">👥 СПІЛЬНА ЧЕРГА НА ВСІХ РОБІТНИКІВ ПІДПРИЄМСТВА:</span>
                <span class="shared-pool-count">${cs.current} / ${cs.max} ${unitWord} (${cs.perHour}/год)</span>
            </div>
            <div class="shared-pool-bar-wrap">
                <div class="shared-pool-bar-fill${overCap ? " overcap" : ""}" style="width:${fillPct}%"></div>
            </div>
            <div class="shared-pool-meta">
                <span>${perWorkerText}</span>
                <span>${nextTimerText}</span>
            </div>
            <div style="font-size:10px;color:#444">
                Усі працівники цього закладу обслуговують цей <b>єдиний спільний пул</b>: база <b>${cs.basePerHour}/год</b>${cs.upgradeBonus > 0 ? ` + покращення <b>+${cs.upgradeBonus}/год</b>` : ""}${cs.comStaffFlowBonus > 0 ? ` + курси штату <b>+${cs.comStaffFlowBonus}/год</b>` : ""}${cs.adActive ? ` + <b style="color:#b85d00">реклама +${cs.adMultPct}%</b>` : ""}.
            </div>
        </div>
    `;
}

let cityTaxPolicy = JSON.parse(JSON.stringify(DEFAULT_CITY_TAX_POLICY));
let cityGov = createDefaultCityGov();
let policyListener = null;
let govListener = null;
let activePoliticsSubtab = "gov";

function isCurrentMayor() {
    return Boolean(currentUser && cityGov && cityGov.phase === "active" && cityGov.mayor === currentUser);
}

function canManageCity() {
    return isCurrentMayor() || isAdminUser();
}

function applyZoneOverridesToMapPlots() {
    const overrides = (cityGov && cityGov.zoneOverrides) ? cityGov.zoneOverrides : {};
    MAP_PLOTS_BASE.forEach(p => {
        if (!p.baseZone) p.baseZone = p.zone;
        const ov = overrides[String(p.id)];
        if (ov === "residential" || ov === "commercial" || ov === "industrial") {
            p.zone = ov;
        } else {
            p.zone = p.baseZone;
        }
    });
}

function depositToCityTreasury(taxAmount) {
    const amt = Math.max(0, Math.floor(Number(taxAmount) || 0));
    if (amt <= 0) return;
    runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
        const g = cur ? { ...createDefaultCityGov(), ...cur } : createDefaultCityGov();
        g.treasury = Math.max(0, Number(g.treasury) || 0) + amt;
        if (!g.termStats) g.termStats = { taxCollected: 0, upkeepSpent: 0, salaryPaid: 0, stolenTotal: 0, rezonedCount: 0, deficitHours: 0 };
        g.termStats.taxCollected = (Number(g.termStats.taxCollected) || 0) + amt;
        if (g.treasury >= CITY_UPKEEP_PER_HOUR) g.inDeficit = false;
        return g;
    }).catch(() => {});
}

// ВИМОГА 1: ІТ-курси повернуто точно як було раніше (800, 3500, 9000, 22000, 45000, 90000),
// а курси Житлової, Комерційної та Промислової зон розділені й усі дешевші за ІТ (< 800 💰)!
function isAdminUser() {
    return currentUser && currentUser.toLowerCase() === "admin";
}

function getOwnedPlotData(plotId) {
    const d = sharedPlots ? sharedPlots[plotId] : null;
    if (!d || !d.owner || String(d.owner).trim() === "" || d.wiped) return null;
    return d;
}

function getZoneTaxRates(zone) {
    const z = cityTaxPolicy && cityTaxPolicy[zone] ? cityTaxPolicy[zone] : DEFAULT_CITY_TAX_POLICY[zone] || DEFAULT_CITY_TAX_POLICY.residential;
    return {
        turnoverTaxPct: Math.max(0, Math.min(60, Number(z.turnoverTaxPct) || 8)),
        landTaxPct: Math.max(0.1, Math.min(10, Number(z.landTaxPct) || 0.4))
    };
}

function getExistingEmploymentForOwner(targetUser, ownerUser = currentUser) {
    if (!targetUser || !ownerUser) return null;
    const tClean = String(targetUser).trim().toLowerCase();
    for (const p of MAP_PLOTS_BASE) {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === ownerUser && owned.workers) {
            for (const wName of Object.keys(owned.workers)) {
                if (wName.toLowerCase() === tClean) {
                    const bld = getBuildingDef(p.zone, owned.building);
                    return {
                        plotId: p.id,
                        plotName: p.name,
                        buildingName: bld ? `${bld.icon} ${bld.name}` : p.name,
                        workerName: wName
                    };
                }
            }
        }
    }
    return null;
}

function calcOrderFinancials(plotZone, buildingDef, workerCourses = [], workerWage = 15, hasPreboughtStock = false) {
    const baseCheck = buildingDef ? buildingDef.clickProfit : 24;
    const skillBonusPct = getWorkerZoneSkillBonusPct(workerCourses, plotZone);
    // У Промисловій зоні курси збільшують ВИХІД ГОТОВОЇ ПРОДУКЦІЇ (від базових 2.0 од. до 4.0 од. з 1 од. сировини!)
    const baseOutputUnits = 2;
    const producedUnits = plotZone === "industrial"
        ? +(baseOutputUnits * (1 + skillBonusPct / 100)).toFixed(2)
        : +(1 * (1 + skillBonusPct / 100)).toFixed(2);
    const producedWholeUnits = plotZone === "industrial"
        ? Math.max(2, Math.round(producedUnits))
        : 1;
    const govUnitPrice = plotZone === "industrial" ? Math.max(12, Math.round(baseCheck / 2 * 0.85)) : baseCheck;
    const unitProductValue = plotZone === "industrial" ? govUnitPrice : baseCheck;
    const grossCheck = plotZone === "industrial"
        ? Math.max(2, producedWholeUnits * govUnitPrice)
        : Math.max(2, Math.round(baseCheck * (1 + skillBonusPct / 100)));
    const unitSupplyCost = getSupplyUnitCost(buildingDef);
    const supplyCost = hasPreboughtStock ? 0 : unitSupplyCost;
    const { turnoverTaxPct } = getZoneTaxRates(plotZone);
    const taxAmount = plotZone === "industrial" ? 0 : Math.max(1, Math.round(grossCheck * (turnoverTaxPct / 100)));
    const afterTaxAndSupply = Math.max(1, grossCheck - taxAmount - supplyCost);
    const wage = Math.max(1, Math.floor(Number(workerWage) || (buildingDef ? buildingDef.defaultWage : 12)));
    const ownerNetMargin = afterTaxAndSupply - wage;
    return {
        baseCheck,
        skillBonusPct,
        producedUnits,
        producedWholeUnits,
        unitProductValue,
        grossCheck,
        supplyCost,
        unitSupplyCost,
        turnoverTaxPct,
        taxAmount,
        afterTaxRevenue: afterTaxAndSupply,
        wage,
        ownerNetMargin
    };
}

function renderCourseChipsHtml(completedList, targetZone = null) {
    if (!Array.isArray(completedList) || !completedList.length) {
        return `<span class="muted">Немає пройдених курсів</span>`;
    }
    return completedList.map(cid => {
        const c = COURSES.find(x => x.id === cid);
        if (!c) return "";
        const isMatched = targetZone && c.category === targetZone;
        const cls = isMatched ? "matched" : (c.category === "it" ? "it" : (c.category === "industrial" ? "ind" : ""));
        let bonusLabel = "";
        if (c.category === "industrial") {
            bonusLabel = ` (+${c.zoneBoost}% вихід прод.)`;
        } else if (c.category === "commercial") {
            bonusLabel = ` (+${c.zoneBoost}% допродаж)`;
        } else if (c.zoneBoost > 0) {
            bonusLabel = ` (+${c.zoneBoost}% чек)`;
        } else if (c.boost > 0) {
            bonusLabel = ` (+${c.boost}% IT)`;
        }
        return `<span class="course-chip ${cls}">🎓 ${escapeHtml(c.name)}${bonusLabel}</span>`;
    }).join(" ");
}

function getPlotPassiveBonusPct(plot, ownedData) {
    if (!ownedData || !ownedData.workers) return 0;
    const workersArr = Object.values(ownedData.workers);
    let totalBoostPct = 0;
    workersArr.forEach(w => {
        totalBoostPct += 15;
        const skillBonus = getWorkerZoneSkillBonusPct(w?.completedCourses || [], plot.zone);
        totalBoostPct += Math.round(skillBonus * 0.25);
    });
    return Math.min(180, totalBoostPct);
}

function calcPlotHourlyTaxAndNet(plot, ownedData) {
    if (!plot) return { grossIncome: 0, supplyExpense: 0, landTax: 0, turnoverTax: 0, totalTax: 0, netIncome: 0, landTaxPct: 0, turnoverTaxPct: 0, bonusPct: 0 };
    const { turnoverTaxPct, landTaxPct } = getZoneTaxRates(plot.zone);
    const landValue = ownedData && Number(ownedData.price) > 0 ? Number(ownedData.price) : calcPlotPrice(plot, sharedPlots);
    const landTax = Math.max(10, Math.round(landValue * (landTaxPct / 100)));

    // v4.7.0: Пасивного доходу будівель БІЛЬШЕ НЕМАЄ (0 💰/год)! Весь дохід іде виключно від роботи працівників або ботів.
    return {
        grossIncome: 0,
        supplyExpense: 0,
        landTax,
        turnoverTax: 0,
        totalTax: landTax,
        netIncome: -landTax,
        landTaxPct,
        turnoverTaxPct,
        bonusPct: 0
    };
}

function getPlotPassiveIncome(plot, ownedData) {
    return calcPlotHourlyTaxAndNet(plot, ownedData).netIncome;
}

function getPlayerPortfolioHourlyBreakdown(username = currentUser) {
    let grossTotal = 0;
    let landTaxTotal = 0;
    let turnoverTaxTotal = 0;
    let netTotal = 0;
    let plotsCount = 0;
    let builtCount = 0;

    if (!username || !sharedPlots) {
        return { grossTotal: 0, landTaxTotal: 0, turnoverTaxTotal: 0, netTotal: 0, plotsCount: 0, builtCount: 0 };
    }

    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === username) {
            plotsCount++;
            if (owned.building) builtCount++;
            const calc = calcPlotHourlyTaxAndNet(p, owned);
            grossTotal += calc.grossIncome;
            landTaxTotal += calc.landTax;
            turnoverTaxTotal += calc.turnoverTax;
            netTotal += calc.netIncome;
        }
    });

    return { grossTotal, landTaxTotal, turnoverTaxTotal, netTotal, plotsCount, builtCount };
}

function getTotalPassiveIncomePerHour() {
    return getPlayerPortfolioHourlyBreakdown(currentUser).netTotal;
}

function getTotalOwnerTreasury() {
    if (!currentUser || !sharedPlots) return 0;
    let sum = 0;
    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === currentUser && owned.building) {
            sum += Math.max(0, Number(owned.treasury) || 0);
        }
    });
    return sum;
}

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let currentUser = "";
let authMode = "login";
let activeBankTab = "deposit";
let activeWorkSubtab = "shift";
let activeBizCompartment = {};
let selectedBizPlotId = null;
let bizGrowthExpanded = {};
let selectedLiveShiftPlotId = null;
let activeCourseCategory = "it";
let activeMailSubtab = "inbox";
let activeHistoryContact = "";
let resumeTargetPlotId = null;

let userInboxMail = {};
let userSentMail = {};
let mailInboxListener = null;
let mailSentListener = null;
let lastUnreadMailCount = 0;

let workCooldownUntil = 0;
let workCooldownTotalMs = 0;
let workCooldownReason = "";
let cooldownIntervalId = null;
let isProcessingWorkClick = false;

let lastLocalCoinChangeAt = 0;
let pendingSaveRequested = false;

function markLocalCoinsChanged() {
    lastLocalCoinChangeAt = Date.now();
}

let gameState = {
    coins: 0,
    jobIndex: 0,
    xp: 0,
    privateJobIndex: 0,
    privateXp: 0,
    employer: "none",
    taskProgress: 0,
    taskActive: false,
    activeCourseId: null,
    courseStartTime: 0,
    coursePaused: false,
    courseRemainingMs: 0,
    bohdanDiscountUsedAt: 0,
    completedCourses: [],
    xpBoost: 0,
    lastRentAt: 0,
    credit: { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
    deposit: { amount: 0, lastInterestAt: 0, totalEarned: 0 },
    pcInstalledApps: ["notepad", "calc", "daw", "soundkovel"],
    pcTrashApps: [],
    pcFiles: [],
    pcTrashFiles: [],
    pcOwnedApps: ["notepad", "calc"],
    pcNotes: "",
    pcBestCps: 0
};
let sharedPlots = {};
let mapListener = null;
let selectedPlotId = null;
let currentZoneFilter = "all";
let leafletMap = null;
let leafletPlotLayer = null;
let leafletBldLayer = null;
let saveTimer = null, heartbeatTimer = null, courseTimerInterval = null, dataListener = null, creditTimerInterval = null;
let isSaving = false, currentPage = "work";

const miniGames = new MiniGameManager(
    { window: "mg-window", icon: "mg-icon", title: "mg-title", badge: "mg-badge", body: "mg-body" },
    {
        onStep: (fraction) => {
            if (gameState.employer === "corp") {
                const job = getCurrentCorpJob();
                const xpGain = Math.max(1, job.taskClicks * fraction) * (1 + gameState.xpBoost / 100);
                gameState.xp += xpGain;
                gameState.taskProgress = Math.min(job.taskClicks, gameState.taskProgress + job.taskClicks * fraction);
            } else {
                gameState.taskProgress = Math.min(6, gameState.taskProgress + 1);
            }
            renderStats();
            renderTask();
        },
        onComplete: () => {
            const job = getCurrentCorpJob();
            gameState.coins += job.taskReward;
            markLocalCoinsChanged();
            gameState.taskActive = false;
            gameState.taskProgress = 0;
            renderStats();
            renderTask();
            updateWorkButtonState();
            saveGame();
            setGameStatus("Задачу в КовельКорп закрито! +" + formatNumber(job.taskReward));
            showDialog("Задачу виконано!", "+" + formatNumberFull(job.taskReward) + " монет", "💰");
        },
        onStatus: (msg) => setGameStatus(msg)
    }
);

window.toggleSound = function () {
    sfx.muted = !sfx.muted;
    $("sound-toggle-btn").textContent = sfx.muted ? "🔇" : "🔊";
};

function $(id) { return document.getElementById(id); }
async function sha256(text) {
    const buf = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function getMissingPreviousItCourse(courseId, completedList = gameState.completedCourses) {
    const itList = COURSES.filter(x => x.category === "it");
    const idx = itList.findIndex(x => x.id === courseId);
    if (idx <= 0) return null;
    const prev = itList[idx - 1];
    if (!Array.isArray(completedList) || !completedList.includes(prev.id)) {
        return prev;
    }
    return null;
}

function hasCourse(courseId, completedList = gameState.completedCourses) {
    if (!courseId) return true;
    if (!Array.isArray(completedList) || !completedList.length) return false;
    if (completedList.includes(courseId)) return true;

    const reqCourse = COURSES.find(x => x.id === courseId);
    if (!reqCourse) return false;

    return completedList.some(doneId => {
        const doneCourse = COURSES.find(x => x.id === doneId);
        return doneCourse && doneCourse.category === reqCourse.category && doneCourse.price >= reqCourse.price;
    });
}

function getCourseName(courseId) {
    const c = COURSES.find(x => x.id === courseId);
    return c ? c.name : courseId;
}

function getWorkerRecordOnPlot(plotId, username = currentUser) {
    const owned = getOwnedPlotData(plotId);
    if (!owned) return { role: "Робітник зміни", personalWage: 10, orders: 0, clicks: 0, totalEarned: 0, profitBrought: 0, netMarginBrought: 0, taxPaidTotal: 0, completedCourses: [] };
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const bld = p ? getBuildingDef(p.zone, owned.building) : null;
    const baseWage = Number(owned.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);
    const w = owned.workers && owned.workers[username] ? owned.workers[username] : null;
    const personalWage = w && Number(w.personalWage) > 0 ? Number(w.personalWage) : baseWage;
    const role = (w && w.role) ? w.role : "Робітник зміни";
    const orders = Number(w?.orders) || 0;
    const clicks = Number(w?.clicks) || 0;
    const totalEarned = Number(w?.totalEarned) || 0;
    const profitBrought = Number(w?.profitBrought) || 0;
    const netMarginBrought = w?.netMarginBrought !== undefined ? Number(w.netMarginBrought) : Math.max(0, profitBrought - totalEarned);
    const taxPaidTotal = Number(w?.taxPaidTotal) || 0;
    const lastWorkAt = Number(w?.lastWorkAt) || 0;
    const completedCourses = Array.isArray(w?.completedCourses)
        ? w.completedCourses
        : (username === currentUser ? gameState.completedCourses : []);
    return { role, personalWage, baseWage, orders, clicks, totalEarned, profitBrought, netMarginBrought, taxPaidTotal, lastWorkAt, completedCourses };
}

function triggerWorkCooldown(durationMs, reason) {
    workCooldownTotalMs = durationMs;
    workCooldownUntil = Date.now() + durationMs;
    workCooldownReason = reason;
    if (cooldownIntervalId) clearInterval(cooldownIntervalId);
    updateWorkButtonState();
    renderTask();
    cooldownIntervalId = setInterval(() => {
        if (Date.now() >= workCooldownUntil) {
            clearInterval(cooldownIntervalId);
            cooldownIntervalId = null;
            workCooldownUntil = 0;
            workCooldownReason = "";
            updateWorkButtonState();
            renderTask();
        } else {
            updateWorkButtonState();
            renderTask();
        }
    }, 100);
}

window.openMyBizCashboxQuick = function () {
    switchPage("work");
    switchWorkSubtab("mybiz");
};

window.selectMyBusiness = function (plotId) {
    sfx.click();
    selectedBizPlotId = (plotId === null || plotId === undefined) ? null : Number(plotId);
    renderOwnerBusinessesHub();
    if (typeof computerUI !== 'undefined') computerUI.renderDesktopIcons();
};

window.openBusinessInHub = function (plotId, compartment = "overview") {
    selectedBizPlotId = Number(plotId);
    activeBizCompartment[plotId] = compartment;
    switchPage("work");
    switchWorkSubtab("mybiz");
};

window.switchWorkSubtab = function (sub) {
    activeWorkSubtab = sub;
    ["shift", "vacancies", "mybiz", "career"].forEach(k => {
        const btn = $("wtab-" + k);
        const box = $("work-sub-" + k);
        if (btn) btn.classList.toggle("active", k === sub);
        if (box) box.style.display = k === sub ? (k === "shift" ? "flex" : "block") : "none";
    });
    if (sub === "mybiz") renderOwnerBusinessesHub();
    if (sub === "vacancies") renderPrivateJobsBoard();
    if (sub === "career") renderJobsList();
};

window.switchBizCompartment = function (plotId, comp) {
    activeBizCompartment[plotId] = comp;
    renderOwnerBusinessesHub();
};

window.switchCourseCategory = function (cat) {
    activeCourseCategory = cat;
    ["it", "residential", "commercial", "industrial"].forEach(c => {
        const btn = $("ctab-" + c);
        if (btn) btn.classList.toggle("active", c === cat);
    });
    renderShop();
};

window.showDialog = (title, text, icon) => {
    $("dialog-title").textContent = title;
    $("dialog-text").textContent = text;
    $("dialog-icon").textContent = icon || "ℹ️";
    $("dialog-overlay").classList.add("active");
};
window.closeDialog = () => $("dialog-overlay").classList.remove("active");

window.switchAuthTab = (tab) => {
    authMode = tab;
    $("tab-login").classList.toggle("active", tab === "login");
    $("tab-register").classList.toggle("active", tab === "register");
    $("confirm-row").style.display = tab === "register" ? "flex" : "none";
    $("auth-submit").textContent = tab === "login" ? "Увійти в систему" : "Зареєструватись";
    $("auth-switch-link").textContent = tab === "login" ? "Ще немає акаунта? Зареєструватись" : "Вже є акаунт? Увійти";
    $("auth-error").classList.remove("show"); $("auth-info").classList.remove("show");
};
window.toggleAuthMode = () => switchAuthTab(authMode === "login" ? "register" : "login");
function showError(msg) {
    $("auth-error").textContent = msg; $("auth-error").classList.add("show"); $("auth-info").classList.remove("show");
}
function setStatus(msg) { $("auth-status").textContent = msg; }
function setGameStatus(msg) { $("game-status").textContent = msg; }

window.handleAuth = async function () {
    const username = $("auth-username").value.trim();
    const password = $("auth-password").value;
    const password2 = $("auth-password2").value;
    const btn = $("auth-submit");
    if (!username || !password) return showError("Заповніть усі поля!");
    if (username.length < 3) return showError("Логін мінімум 3 символи!");
    if (!/^[a-zA-Z0-9_]+$/.test(username)) return showError("Логін: лише латиниця, цифри, _");
    if (password.length < 4) return showError("Пароль мінімум 4 символи!");
    if (authMode === "register" && password !== password2) return showError("Паролі не співпадають!");

    btn.disabled = true; setStatus("Обробка...");
    try {
        const hash = await sha256(password);
        const snap = await get(child(ref(db), `users/${username}`));
        if (authMode === "register") {
            if (snap.exists()) return showError("Такий користувач вже існує!");
            await set(ref(db, `users/${username}`), {
                password: hash, createdAt: Date.now(), lastOnline: Date.now(),
                clicker: {
                    coins: 0, jobIndex: 0, xp: 0,
                    privateJobIndex: 0, privateXp: 0, employer: "none",
                    taskProgress: 0, taskActive: false,
                    activeCourseId: null, courseStartTime: 0, coursePaused: false, courseRemainingMs: 0,
                    bohdanDiscountUsedAt: 0,
                    completedCourses: [], xpBoost: 0,
                    lastRentAt: Date.now(),
                    credit: { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
                    deposit: { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 }
                }
            });
            currentUser = username;
            try { localStorage.setItem("w95_user", username); localStorage.setItem("w95_hash", hash); } catch (e) {}
            setStatus("Акаунт створено"); startGame();
        } else {
            if (!snap.exists()) return showError("Користувача не знайдено!");
            if (snap.val().password !== hash) return showError("Невірний пароль!");
            currentUser = username;
            try { localStorage.setItem("w95_user", username); localStorage.setItem("w95_hash", hash); } catch (e) {}
            try { await update(ref(db, `users/${username}`), { lastOnline: Date.now() }); } catch (e) {}
            setStatus("Вхід виконано"); startGame();
        }
    } catch (e) { showError("Помилка: " + e.message); setStatus("Помилка"); }
    finally { btn.disabled = false; }
};
["auth-username", "auth-password", "auth-password2"].forEach(id => {
    const el = $(id); if (el) el.addEventListener("keydown", e => { if (e.key === "Enter") handleAuth(); });
});

async function startGame() {
    $("auth-window").style.display = "none";
    $("game-screen").classList.add("active");
    $("stat-user").textContent = currentUser;
    $("game-title").textContent = "Win98 SE Work — " + currentUser;

    const wipeBtn = $("admin-wipe-btn");
    if (wipeBtn) {
        wipeBtn.style.display = isAdminUser() ? "inline-block" : "none";
    }

    await loadGame();
    await runOneTimeFulterCreditClear();
    startPolicySync();
    startLiveSync();
    startMapSync();
    startMailSync();
    checkCourseCompletion();
    renderAll();
    switchPage("work");
    if (saveTimer) clearInterval(saveTimer);
    saveTimer = setInterval(saveGame, SAVE_INTERVAL_MS);
    startHeartbeat();
    startCourseTimer();
    startCreditTimer();
    setGameStatus("Ласкаво просимо у Windows 98 SE Work, " + currentUser + "!");
}


// Одноразове зняття кредиту для гравця Fulter (спрацьовує рівно 1 раз і записує прапорець у базу)
async function runOneTimeFulterCreditClear() {
    if (!currentUser) return;
    if (currentUser.toLowerCase() !== "fulter" && !isAdminUser()) return;
    try {
        const snap = await get(child(ref(db), "users/Fulter/clicker"));
        if (!snap.exists()) return;
        const d = snap.val() || {};
        if (d.fulterCreditCleared_v62) return;
        const cleanCredit = { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 };
        await update(ref(db, "users/Fulter/clicker"), {
            credit: cleanCredit,
            fulterCreditCleared_v62: true
        });
        if (currentUser.toLowerCase() === "fulter") {
            gameState.credit = cleanCredit;
            setGameStatus("✅ Ваш кредит у КовельБанку одноразово анульовано! Усі покупки розблоковано.");
        }
    } catch (e) {}
}

function startPolicySync() {
    if (policyListener) { policyListener(); policyListener = null; }
    if (govListener) { govListener(); govListener = null; }
    if (govListener) { govListener(); govListener = null; }

    policyListener = onValue(ref(db, "users/admin/clicker/cityPolicy"), snap => {
        if (snap.exists() && snap.val()) {
            const v = snap.val();
            cityTaxPolicy = {
                residential: { ...DEFAULT_CITY_TAX_POLICY.residential, ...(v.residential || {}) },
                commercial:  { ...DEFAULT_CITY_TAX_POLICY.commercial,  ...(v.commercial || {}) },
                industrial:  { ...DEFAULT_CITY_TAX_POLICY.industrial,  ...(v.industrial || {}) },
                updatedAt: Number(v.updatedAt) || 0,
                updatedBy: v.updatedBy || "Міська рада Ковеля"
            };
        } else {
            cityTaxPolicy = JSON.parse(JSON.stringify(DEFAULT_CITY_TAX_POLICY));
        }
        renderStats();
        renderPrivateJobsBoard();
        renderOwnerBusinessesHub();
        if (currentPage === "politics") renderPoliticsPage();
        if (selectedPlotId !== null) showMapInfo(selectedPlotId);
    });

    govListener = onValue(ref(db, "users/admin/clicker/cityGov"), snap => {
        if (snap.exists() && snap.val()) {
            const v = snap.val();
            cityGov = {
                ...createDefaultCityGov(),
                ...v,
                termStats: { ...createDefaultCityGov().termStats, ...(v.termStats || {}) },
                impeachVotes: v.impeachVotes || {},
                zoneOverrides: v.zoneOverrides || {}
            };
        } else {
            cityGov = createDefaultCityGov();
        }
        applyZoneOverridesToMapPlots();
        checkCityGovLifecycleAndUpkeep();
        renderStats();
        renderOwnerBusinessesHub();
        renderMap();
        if (currentPage === "politics") renderPoliticsPage();
        if (selectedPlotId !== null) showMapInfo(selectedPlotId);
    });
}

let govLifecycleInFlight = false;
async function checkCityGovLifecycleAndUpkeep() {
    if (!currentUser || govLifecycleInFlight) return;
    const now = Date.now();
    const needsUpkeep = cityGov.lastUpkeepAt && (now - Number(cityGov.lastUpkeepAt) >= HOUR_MS);
    const electionEnded = cityGov.phase === "election" && cityGov.election && now >= Number(cityGov.election.endsAt || 0);
    const termEnded = cityGov.phase === "active" && now >= Number(cityGov.termEndAt || 0);
    if (!needsUpkeep && !electionEnded && !termEnded) return;

    govLifecycleInFlight = true;
    try {
        let resetTaxesToDefault = false;
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            const g = cur ? { ...createDefaultCityGov(), ...cur } : createDefaultCityGov();
            if (!g.termStats) g.termStats = createDefaultCityGov().termStats;
            const txNow = Date.now();

            // 1. Погодинне списання забезпечення міста (450 💰/год)
            if (!g.lastUpkeepAt) g.lastUpkeepAt = txNow;
            const elapsedUpkeep = txNow - Number(g.lastUpkeepAt);
            if (elapsedUpkeep >= HOUR_MS) {
                const hrs = Math.min(48, Math.floor(elapsedUpkeep / HOUR_MS));
                let curT = Math.max(0, Number(g.treasury) || 0);
                let spent = 0;
                let defHrs = 0;
                for (let i = 0; i < hrs; i++) {
                    if (curT >= CITY_UPKEEP_PER_HOUR) {
                        curT -= CITY_UPKEEP_PER_HOUR;
                        spent += CITY_UPKEEP_PER_HOUR;
                        g.inDeficit = false;
                    } else {
                        spent += curT;
                        curT = 0;
                        g.inDeficit = true;
                        defHrs++;
                    }
                }
                g.treasury = curT;
                g.termStats.upkeepSpent = (Number(g.termStats.upkeepSpent) || 0) + spent;
                g.termStats.deficitHours = (Number(g.termStats.deficitHours) || 0) + defHrs;
                g.lastUpkeepAt = Number(g.lastUpkeepAt) + hrs * HOUR_MS;
            }

            // 2. Завершення 24-годинних виборів
            if (g.phase === "election" && g.election && txNow >= Number(g.election.endsAt || 0)) {
                const cands = g.election.candidates || {};
                const votes = g.election.votes || {};
                const counts = {};
                Object.keys(cands).forEach(c => { counts[c] = 0; });
                Object.values(votes).forEach(v => { if (counts[v] !== undefined) counts[v]++; });
                const sorted = Object.keys(cands).sort((a, b) => {
                    if (counts[b] !== counts[a]) return counts[b] - counts[a];
                    return (Number(cands[a]?.registeredAt) || 0) - (Number(cands[b]?.registeredAt) || 0);
                });
                if (sorted.length > 0) {
                    const winner = sorted[0];
                    const nextConsec = (g.lastMayor === winner) ? (Number(g.consecutiveTerms) || 0) + 1 : 1;
                    g.phase = "active";
                    g.mayor = winner;
                    g.lastMayor = winner;
                    g.consecutiveTerms = nextConsec;
                    g.termStartAt = txNow;
                    g.termEndAt = txNow + MAYOR_TERM_MS;
                    g.lastSalaryClaimAt = txNow;
                    g.impeachVotes = {};
                    g.termStats = { taxCollected: 0, upkeepSpent: 0, salaryPaid: 0, stolenTotal: 0, rezonedCount: 0, deficitHours: 0 };
                    g.election = null;
                } else {
                    g.phase = "none";
                    g.mayor = null;
                    g.election = null;
                }
            }

            // 3. Завершення 14-денної каденції мера -> публікація підсумкового звіту!
            if (g.phase === "active" && txNow >= Number(g.termEndAt || 0)) {
                g.lastTermReport = {
                    mayor: g.mayor,
                    startedAt: g.termStartAt,
                    endedAt: txNow,
                    impeached: false,
                    treasuryEnd: Math.max(0, Number(g.treasury) || 0),
                    ...g.termStats
                };
                g.phase = "none";
                g.mayor = null;
                g.termStartAt = 0;
                g.termEndAt = 0;
                g.impeachVotes = {};
                resetTaxesToDefault = true;
            }
            return g;
        });

        if (resetTaxesToDefault) {
            await set(ref(db, "users/admin/clicker/cityPolicy"), {
                ...DEFAULT_CITY_TAX_POLICY,
                updatedAt: Date.now(),
                updatedBy: "Звичайні правила міста (без мера)"
            }).catch(() => {});
        }
    } catch (e) {
    } finally {
        govLifecycleInFlight = false;
    }
}

// ===== ГЛОБАЛЬНИЙ ВАЙП СЕРВЕРА (ТІЛЬКИ ДЛЯ ГРАВЦЯ admin) =====
window.openAdminWipeModal = function () {
    if (!isAdminUser()) return;
    sfx.click();
    $("wipe-overlay").classList.add("active");
};

window.closeAdminWipeModal = function () {
    $("wipe-overlay").classList.remove("active");
};

window.executeAdminGlobalWipe = async function () {
    if (!isAdminUser()) {
        return showDialog("Доступ заборонено", "Ця функція доступна лише гравцю admin!", "🚫");
    }

    const btnProg = $("btn-confirm-wipe-progress");
    if (btnProg) btnProg.disabled = true;
    setGameStatus("☢️ Виконується глобальний вайп усіх гравців і мапи...");

    try {
        const plotIdsToWipe = new Set([
            ...MAP_PLOTS_BASE.map(p => String(p.id)),
            ...Object.keys(sharedPlots || {})
        ]);

        for (const pid of plotIdsToWipe) {
            try {
                await set(ref(db, `plots/${pid}`), null);
            } catch (errPlotNull) {
                try {
                    await update(ref(db, `plots/${pid}`), {
                        owner: "",
                        price: 0,
                        boughtAt: 0,
                        building: null,
                        treasury: 0,
                        wage: 0,
                        workers: null,
                        applicants: null,
                        wiped: true
                    });
                } catch (e2) {}
            }
        }

        const usersSnap = await get(child(ref(db), "users"));
        if (usersSnap.exists()) {
            const allUsers = usersSnap.val() || {};
            const now = Date.now();
            const freshClickerState = {
                coins: 0,
                jobIndex: 0,
                xp: 0,
                privateJobIndex: 0,
                privateXp: 0,
                employer: "none",
                taskProgress: 0,
                taskActive: false,
                activeCourseId: null,
                courseStartTime: 0,
                coursePaused: false,
                courseRemainingMs: 0,
                bohdanDiscountUsedAt: 0,
                completedCourses: [],
                xpBoost: 0,
                lastRentAt: now,
                credit: { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
                deposit: { amount: 0, lastInterestAt: now, totalEarned: 0 },
                mail: null,
                sentMail: null
            };

            for (const uname of Object.keys(allUsers)) {
                try {
                    await set(ref(db, `users/${uname}/clicker`), freshClickerState);
                } catch (errUser) {}
            }
        }

        miniGames.stop();
        workCooldownUntil = 0;
        selectedPlotId = null;
        sharedPlots = {};
        userInboxMail = {};
        userSentMail = {};
        markLocalCoinsChanged();
        gameState = {
            coins: 0,
            jobIndex: 0,
            xp: 0,
            privateJobIndex: 0,
            privateXp: 0,
            employer: "none",
            taskProgress: 0,
            taskActive: false,
            activeCourseId: null,
            courseStartTime: 0,
            coursePaused: false,
            courseRemainingMs: 0,
            bohdanDiscountUsedAt: 0,
            completedCourses: [],
            xpBoost: 0,
            lastRentAt: Date.now(),
            credit: { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
            deposit: { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 }
        };

        try {
            await set(ref(db, "users/admin/clicker/cityGov"), createDefaultCityGov());
            await set(ref(db, "users/admin/clicker/cityPolicy"), DEFAULT_CITY_TAX_POLICY);
        } catch (eGov) {}
        selectedBizPlotId = null;
        closeAdminWipeModal();
        closeMapInfo();
        sfx.win();
        renderAll();
        if (currentPage === "leaderboard") {
            loadLeaderboard();
            loadOnline();
        }
        setGameStatus("☢️ Глобальний вайп успішно завершено! Увесь прогрес скинуто до нуля.");
        showDialog(
            "Вайп виконано!",
            "Увесь прогрес усіх гравців (монети, депозити, кредити, курси, звання, пошта) та всі ділянки на мапі Ковеля повністю скинуті до початкового стану!",
            "☢️"
        );
    } catch (e) {
        showDialog("Помилка вайпу", e.message, "⚠️");
    } finally {
        if (btnProg) btnProg.disabled = false;
    }
};

function normalizeEmployerState(d) {
    const completed = Array.isArray(d.completedCourses) ? d.completedCourses : [];
    let emp = d.employer || "none";
    if (emp === "corp" && !hasCourse("basics", completed)) {
        emp = "none";
    }
    return emp;
}

async function loadGame() {
    try {
        const snap = await get(child(ref(db), `users/${currentUser}/clicker`));
        if (snap.exists()) {
            const d = snap.val();
            const completed = Array.isArray(d.completedCourses) ? d.completedCourses : [];
            gameState = {
                coins: Number(d.coins) || 0,
                jobIndex: Math.min(Number(d.jobIndex) || 0, JOBS.length - 1),
                xp: Number(d.xp) || 0,
                privateJobIndex: 0,
                privateXp: Number(d.privateXp) || 0,
                employer: normalizeEmployerState(d),
                taskProgress: Number(d.taskProgress) || 0,
                taskActive: Boolean(d.taskActive),
                activeCourseId: d.activeCourseId || null,
                courseStartTime: Number(d.courseStartTime) || 0,
                coursePaused: Boolean(d.coursePaused),
                courseRemainingMs: Number(d.courseRemainingMs) || 0,
                bohdanDiscountUsedAt: Number(d.bohdanDiscountUsedAt) || 0,
                completedCourses: completed,
                xpBoost: Number(d.xpBoost) || 0,
                lastRentAt: Number(d.lastRentAt) || Date.now(),
                credit: d.credit || { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
                deposit: d.deposit || { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 }
            };
        }
        recalculateBoost();
    } catch (e) { showDialog("Помилка", "Не вдалося завантажити: " + e.message, "⚠️"); }
}

function startLiveSync() {
    if (dataListener) { dataListener(); dataListener = null; }
    dataListener = onValue(ref(db, `users/${currentUser}/clicker`), snap => {
        if (!snap.exists()) return;
        const d = snap.val();
        if (!isSaving && (Date.now() - lastLocalCoinChangeAt > 2500)) {
            gameState.coins = Number(d.coins) || 0;
        }
        gameState.jobIndex = Math.min(Number(d.jobIndex) || 0, JOBS.length - 1);
        gameState.xp = Number(d.xp) || 0;
        gameState.privateXp = Number(d.privateXp) || 0;
        gameState.completedCourses = Array.isArray(d.completedCourses) ? d.completedCourses : [];
        gameState.employer = normalizeEmployerState(d);
        if (!miniGames.isRunning() && workCooldownUntil <= Date.now()) {
            gameState.taskProgress = Number(d.taskProgress) || 0;
            gameState.taskActive = Boolean(d.taskActive);
        }
        gameState.activeCourseId = d.activeCourseId || null;
        gameState.courseStartTime = Number(d.courseStartTime) || 0;
        gameState.coursePaused = Boolean(d.coursePaused);
        gameState.courseRemainingMs = Number(d.courseRemainingMs) || 0;
        gameState.bohdanDiscountUsedAt = Number(d.bohdanDiscountUsedAt) || 0;
        gameState.xpBoost = Number(d.xpBoost) || 0;
        gameState.lastRentAt = Number(d.lastRentAt) || gameState.lastRentAt || Date.now();
        gameState.credit = d.credit || { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 };
        gameState.deposit = d.deposit || { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 };
        recalculateBoost();
        checkCourseCompletion();
        renderAll();
    });
}

function startMapSync() {
    if (mapListener) { mapListener(); mapListener = null; }
    mapListener = onValue(ref(db, "plots"), snap => {
        sharedPlots = snap.exists() ? snap.val() : {};
        if (gameState.employer && gameState.employer.startsWith("plot:")) {
            const pid = Number(gameState.employer.split(":")[1]);
            const pData = getOwnedPlotData(pid);
            if (!pData || !pData.building || !pData.workers || !pData.workers[currentUser]) {
                gameState.employer = "none";
            }
        }
        checkPassiveRentIncome();
        processOwnerBotWorkers(true);
        renderStats();
        renderEmployerBar();
        renderPrivateJobsBoard();
        renderOwnerBusinessesHub();
        renderJobsList();
        renderTask();
        renderMap();
        if (currentPage === "politics") renderPoliticsPage();
        if (selectedPlotId !== null) showMapInfo(selectedPlotId);
    });
}

async function checkPassiveRentIncome() {
    if (!currentUser || !sharedPlots) return;
    const now = Date.now();
    if (!gameState.lastRentAt) {
        gameState.lastRentAt = now;
        return;
    }

    const portfolio = getPlayerPortfolioHourlyBreakdown(currentUser);
    if (portfolio.plotsCount <= 0) {
        gameState.lastRentAt = now;
        return;
    }

    const elapsed = now - gameState.lastRentAt;
    if (elapsed < HOUR_MS) return;

    const hours = Math.min(48, Math.floor(elapsed / HOUR_MS));
    gameState.lastRentAt += hours * HOUR_MS;

    let totalLandTaxDeducted = 0;

    for (const p of MAP_PLOTS_BASE) {
        const owned = getOwnedPlotData(p.id);
        if (!owned || owned.owner !== currentUser) continue;

        const calc = calcPlotHourlyTaxAndNet(p, owned);
        const landTaxBill = calc.landTax * hours;
        totalLandTaxDeducted += landTaxBill;

        if (owned.building && (Number(owned.treasury) || 0) > 0) {
            const curT = Math.max(0, Math.floor(Number(owned.treasury) || 0));
            const fromTreasury = Math.min(curT, landTaxBill);
            const fromWallet = landTaxBill - fromTreasury;
            if (fromTreasury > 0) {
                try {
                    await runTransaction(ref(db, `plots/${p.id}/treasury`), cur => Math.max(0, (Number(cur) || 0) - fromTreasury));
                } catch (e) {}
            }
            if (fromWallet > 0) {
                gameState.coins = Math.max(0, gameState.coins - fromWallet);
                markLocalCoinsChanged();
            }
        } else {
            gameState.coins = Math.max(0, gameState.coins - landTaxBill);
            markLocalCoinsChanged();
        }
    }

    renderStats();
    renderOwnerBusinessesHub();
    if (currentPage === "bank") renderBank();
    if (currentPage === "politics") renderPoliticsPage();
    saveGame();

    if (totalLandTaxDeducted > 0) {
        depositToCityTreasury(totalLandTaxDeducted);
        setGameStatus(`🏛️ Сплачено погодинний податок на землю за ${hours} год: -${formatNumberFull(totalLandTaxDeducted)} 💰 (перераховано в Міську Казну).`);
    }
}

function recalculateBoost() {
    let b = 0;
    gameState.completedCourses.forEach(id => {
        const c = COURSES.find(x => x.id === id);
        if (c && c.boost) b += c.boost;
    });
    gameState.xpBoost = b;
}

async function saveGame() {
    if (!currentUser) return;
    if (isSaving) {
        pendingSaveRequested = true;
        return;
    }
    isSaving = true;
    try {
        do {
            pendingSaveRequested = false;
            await update(ref(db, `users/${currentUser}/clicker`), {
                coins: gameState.coins,
                jobIndex: gameState.jobIndex,
                xp: gameState.xp,
                privateJobIndex: 0,
                privateXp: gameState.privateXp,
                employer: gameState.employer,
                taskProgress: gameState.taskProgress,
                taskActive: gameState.taskActive,
                activeCourseId: gameState.activeCourseId,
                courseStartTime: gameState.courseStartTime,
                coursePaused: Boolean(gameState.coursePaused),
                courseRemainingMs: Number(gameState.courseRemainingMs) || 0,
                bohdanDiscountUsedAt: Number(gameState.bohdanDiscountUsedAt) || 0,
                completedCourses: gameState.completedCourses,
                xpBoost: gameState.xpBoost,
                lastRentAt: gameState.lastRentAt || Date.now(),
                credit: gameState.credit,
                deposit: gameState.deposit
            });
        } while (pendingSaveRequested);

        const pid = getActiveEmployerPlotId();
        if (pid !== null && getOwnedPlotData(pid)?.workers?.[currentUser]) {
            await update(ref(db, `plots/${pid}/workers/${currentUser}`), {
                completedCourses: gameState.completedCourses
            });
        }
        const now = new Date();
        $("save-status").textContent = "💾 " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ":" + String(now.getSeconds()).padStart(2, "0");
    } catch (e) { $("save-status").textContent = "⚠ Помилка"; }
    finally { isSaving = false; }
}

function getCurrentCorpJob() { return JOBS[gameState.jobIndex] || JOBS[0]; }

function getActiveEmployerPlotId() {
    if (!gameState.employer || !gameState.employer.startsWith("plot:")) return null;
    return Number(gameState.employer.split(":")[1]);
}

// ===== ВИМОГА 3: КУРС МОЖНА СТАВИТИ НА ПАУЗУ І ПРАЦЮВАТИ! =====
function hasActiveOrPausedCourse() {
    return Boolean(gameState.activeCourseId);
}

// Робота блокується ТІЛЬКИ тоді, коли курс іде активно і НЕ стоїть на паузі!
function isCourseRunning() {
    return Boolean(gameState.activeCourseId && !gameState.coursePaused);
}

function getRemainingCourseMs() {
    if (!gameState.activeCourseId) return 0;
    const c = COURSES.find(x => x.id === gameState.activeCourseId);
    if (!c) return 0;
    const baseDur = Number(gameState.courseRemainingMs) > 0 ? Number(gameState.courseRemainingMs) : c.durationMs;
    if (gameState.coursePaused) {
        return Math.max(0, baseDur);
    }
    return Math.max(0, baseDur - (Date.now() - (Number(gameState.courseStartTime) || Date.now())));
}

window.toggleCoursePause = async function () {
    if (!gameState.activeCourseId) return;
    const c = COURSES.find(x => x.id === gameState.activeCourseId);
    sfx.click();

    if (!gameState.coursePaused) {
        // Ставимо курс на паузу: зберігаємо точний залишок часу і відкриваємо роботу!
        const rem = getRemainingCourseMs();
        gameState.courseRemainingMs = Math.max(1000, rem);
        gameState.coursePaused = true;
        gameState.courseStartTime = 0;
        renderAll();
        await saveGame();
        setGameStatus(`⏸️ Курс «${c ? c.name : ""}» поставлено на паузу (залишилось ${formatDuration(gameState.courseRemainingMs)}). Тепер ви можете працювати!`);
    } else {
        // Знімаємо курс із паузи: продовжуємо навчання з тієї ж секунди!
        miniGames.stop();
        gameState.taskActive = false;
        gameState.taskProgress = 0;
        if (!gameState.courseRemainingMs || gameState.courseRemainingMs <= 0) {
            gameState.courseRemainingMs = c ? c.durationMs : 900000;
        }
        gameState.coursePaused = false;
        gameState.courseStartTime = Date.now();
        renderAll();
        startCourseTimer();
        await saveGame();
        setGameStatus(`▶️ Навчання на курсі «${c ? c.name : ""}» продовжено!`);
    }
};

function checkCourseCompletion() {
    if (!gameState.activeCourseId || gameState.coursePaused) return;
    if (getRemainingCourseMs() <= 0) {
        const c = COURSES.find(x => x.id === gameState.activeCourseId);
        if (c && !gameState.completedCourses.includes(c.id)) {
            gameState.completedCourses.push(c.id);
            recalculateBoost();
        }
        gameState.activeCourseId = null;
        gameState.courseStartTime = 0;
        gameState.coursePaused = false;
        gameState.courseRemainingMs = 0;
        setGameStatus("Курс завершено!");
        let bonusDesc = "";
        if (c?.category === "it") {
            bonusDesc = `+${c.boost}% IT-XP та доступ до посад у КовельКорп!`;
        } else if (c?.category === "residential") {
            bonusDesc = `+${c.zoneBoost}% до вартості чека замовлення у Житловій зоні!`;
        } else if (c?.category === "commercial") {
            bonusDesc = `+${c.zoneBoost}% до обсягу продажу в одні руки (допродаж) та +${c.flowBonus || 4} клієнтів/год у Комерційній зоні!`;
        } else {
            bonusDesc = `+${c?.zoneBoost || 0}% до виходу готової продукції з тієї ж сировини у Промисловій зоні!`;
        }
        showDialog("Диплом отримано!", `🎓 ${c ? c.name : "Курс"}\n${bonusDesc}`, "🎓");
        saveGame();
    }
}

window.joinKovelCorp = async function () {
    if (!hasCourse("basics")) {
        return showDialog(
            "Потрібен ІТ-диплом!",
            "Ніхто не працює в КовельКорп зі старту гри!\nЩоб влаштуватися в IT-корпорацію «КовельКорп», пройдіть курс «Основи програмування» (або будь-який дорожчий курс програмування) у вкладці «🎓 Курси».",
            "🎓"
        );
    }
    const prevPlotId = getActiveEmployerPlotId();
    if (prevPlotId !== null) {
        try { await set(ref(db, `plots/${prevPlotId}/workers/${currentUser}`), null); } catch (e) {}
    }
    miniGames.stop();
    workCooldownUntil = 0;
    gameState.employer = "corp";
    gameState.taskActive = false;
    gameState.taskProgress = 0;
    sfx.win();
    renderAll();
    saveGame();
    setGameStatus("Ви влаштувались у КовельКорп!");
};


// ===== ДОВІДКА WIN98 HELP (v4.7.1) =====
let activeHelpTab = "zones";

window.openHelpModal = function (tab = "zones") {
    sfx.click();
    activeHelpTab = tab;
    renderHelpModalContent();
    $("help-overlay").classList.add("active");
};

window.closeHelpModal = function () {
    $("help-overlay").classList.remove("active");
};

window.switchHelpTab = function (tab) {
    activeHelpTab = tab;
    renderHelpModalContent();
};

function renderHelpModalContent() {
    ["zones", "supply", "staff", "secrets"].forEach(t => {
        const btn = $("htab-" + t);
        if (btn) btn.classList.toggle("active", t === activeHelpTab);
    });
    const box = $("help-body-content");
    if (!box) return;

    if (activeHelpTab === "zones") {
        box.innerHTML = `
            <div class="help-card">
                <div class="help-card-title">💡 Головне правило: жодних грошей із неба!</div>
                <div>• Самі будівлі <b>не дають пасивного доходу (0 💰/год)</b>.<br>• Прибуток у <b>Касу</b> приносять лише <b>працівники</b> (живі гравці або квотний бот ЦЗ), виконуючи замовлення.<br>• Щогодини з усіх ваших ділянок стягується <b>податок на землю</b> (тому пуста земля без працівників тягне в мінус!).</div>
            </div>
            <div class="help-card res">
                <div class="help-card-title">🏡 Житлова зона — «Рідко, але дорого»</div>
                <div>• Клієнтів небагато (<b>10–48/год</b>), але кожне побутове замовлення має високий базовий чек.<br>• <b>Курси Житлової зони</b> підвищують саме <b>вартість чека</b> (+6%..+27%) за якість майстерності.<br>• Споживає <b>будматеріали</b> з Промислової зони.</div>
            </div>
            <div class="help-card com">
                <div class="help-card-title">🏪 Комерційна зона — «Менший чек, але натовп»</div>
                <div>• Величезний потік покупців (<b>28–145/год</b>), але нижчий базовий чек одиниці товару.<br>• <b>Курси Комерційної зони</b> дають <b>допродаж</b> (клієнт бере більше товарів в одні руки) і притягують додаткових покупців у чергу.<br>• Споживає <b>їжу та товари легкої промисловості</b> з Промзони.</div>
            </div>
            <div class="help-card ind">
                <div class="help-card-title">🏭 Промислова зона — «Важка + Легка пром»</div>
                <div>• На ділянці Промзони є <b>розвилка на 2 гілки</b>: <b>🟩 Тяжка пром</b> (постачає будматеріали в 🏡 Житлову зону) або <b>🟦 Легка пром</b> (постачає їжу й товари в 🏪 Комерційну зону).<br>• Робітники переробляють <b>1 од. сировини</b> на <b>2–4 од. готової продукції</b> (курси Промзони збільшують вихід!).</div>
            </div>
        `;
    } else if (activeHelpTab === "supply") {
        box.innerHTML = `
            <div class="help-card">
                <div class="help-card-title">📦 Як працює Склад і чому суми в чеку відрізняються</div>
                <div>• Кожне замовлення витрачає <b>1 од.</b> зі складу підприємства.<br>• <b>Якщо товар уже є на складі:</b> ви оплатили його заздалегідь оптом, тому на касі з чека списується <b>0 💰 за закупівлю</b> (лише податок зони та ЗП робітнику).<br>• <b>Якщо склад порожній (0 од.):</b> при увімкненій автозакупівлі товар купується «з коліс» за повною роздрібною ціною — і ця сума одразу віднімається від чека.</div>
            </div>
            <div class="help-card ind">
                <div class="help-card-title">🤝 B2B-біржа між гравцями (-28% вигоди!)</div>
                <div>• Власники Житлової та Комерційної зон у відсіку <b>«📦 Склад»</b> бачать усі заводи гравців Промзони.<br>• Купувати продукцію напряму в заводу гравця на <b>28% дешевше</b>, ніж у міському опті! Гроші одразу йдуть у Касу власника заводу.<br>• Якщо заводи гравців зараз порожні — завжди працює резервний міський опт (-12% / -20%).</div>
            </div>
            <div class="help-card">
                <div class="help-card-title">🏛️ Держзамовлення для заводів</div>
                <div>• Якщо в Промзоні накопичилась готова продукція, а інші гравці офлайн — її можна в 1 клік здати на <b>Міське Держзамовлення</b> і одразу отримати гроші в Касу заводу.</div>
            </div>
        `;
    } else if (activeHelpTab === "staff") {
        box.innerHTML = `
            <div class="help-card">
                <div class="help-card-title">👷 Живі гравці — найвигідніший штат</div>
                <div>• Гравець робить 1 замовлення приблизно за <b>15 сек</b> (у 6 разів швидше за бота!).<br>• ЗП робітник отримує <b>строго таку, яку поставив власник</b> (курси не роздувають зарплату, а збільшують чек/вихід продукції для Каси!).<br>• Запросити гравця можна через Пошту або за резюме у вкладці «Вакансії».</div>
            </div>
            <div class="help-card">
                <div class="help-card-title">🤖 Державна біржа праці (Бот по квоті ЦЗ)</div>
                <div>• Якщо людей онлайн немає, у відсіку <b>«👷 Робітники»</b> можна найняти <b>до 2 різноробочих по державній квоті</b>.<br>• <b>Обмеження бота:</b> працює повільно (<b>1 замовлення раз на 75 сек</b>), не має жодних курсів, а його ЗП не можна опустити нижче <b>мінімальної держставки (+25% до базової ЗП)</b>.</div>
            </div>
            <div class="help-card">
                <div class="help-card-title">🚶 Черга клієнтів, Покращення та Реклама</div>
                <div>• Замість штучного ліміту робітників діє <b>черга клієнтів/год</b>.<br>• <b>Покращення</b> (парковка, пандус, камери, кондиціонер) назавжди збільшують потік.<br>• <b>Реклама</b> миттєво приводить клієнтів і тимчасово прискорює їх появу.</div>
            </div>
        `;
    } else {
        box.innerHTML = `
            <div class="help-card">
                <div class="help-card-title">🎓 Курси та Пауза навчання</div>
                <div>• Будь-який курс можна поставити на <b>⏸️ Паузу</b>, щоб піти попрацювати, і потім продовжити з тієї ж секунди.<br>• <b>IT-курси (КовельКорп)</b> проходяться строго по черзі.<br>• Навчання дає різні ефекти по зонах: Жила (+чек), Комерція (+допродаж і потік), Пром (+вихід продукції).</div>
            </div>
            <div class="help-card">
                <div class="help-card-title">🗺️ Секретні локації на мапі (максимальний зум!)</div>
                <div>• <b>👨‍🏭 Дім Богдана Поліщука (вул. Миколайчука, 100):</b> глобальний цикл 24/24 — 24 год продає перші 2 пром-курси на <b>10% дешевше</b>, потім 24 год відпочиває (п'є колу і грає в Clash Royale).<br>• <b>☕ Кафе «DOBRE» (вул. Косачів, 4а):</b> кава знімає перерву на роботі й прискорює курси, а піца Пепероні за 20 💰 — чисто прікольчік.</div>
            </div>
            <div class="help-card">
                <div class="help-card-title">🏦 КовельБанк 98</div>
                <div>• <b>Депозит:</b> дає <b>+0.3% щогодини</b>.<br>• <b>Кредит:</b> комісія +5% на 30 хв. При простроченні покупки блокуються, але працювати й гасити борг можна!</div>
            </div>
        `;
    }
}

// ===== ПОШТА OUTLOOK EXPRESS 98 (ІЗ ВИДАЛЕННЯМ ПОВІДОМЛЕНЬ ДЛЯ ДВОХ СТОРІН!) =====

window.openResumeModal = function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || !owned.building) {
        return showDialog("Недоступно", "На цій ділянці ще немає збудованого підприємства.", "⚠️");
    }

    if (getActiveEmployerPlotId() === plotId || (owned.workers && owned.workers[currentUser])) {
        return showDialog("Ви вже тут працюєте!", "Ви вже працевлаштовані на цьому підприємстві.", "👷");
    }
    const existingForOwner = getExistingEmploymentForOwner(currentUser, owned.owner);
    if (existingForOwner) {
        return showDialog(
            "Ви вже працюєте на цього власника!",
            `Ви вже працевлаштовані у власника «${owned.owner}» на підприємстві «${existingForOwner.buildingName}» (${existingForOwner.plotName}). Спочатку звільніться, якщо хочете перейти на іншу його точку.`,
            "👷"
        );
    }

    resumeTargetPlotId = plotId;
    const bld = getBuildingDef(p.zone, owned.building);
    const baseWage = Number(owned.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);
    const fin = calcOrderFinancials(p.zone, bld, gameState.completedCourses, baseWage);
    const zInfo = ZONE_INFO[p.zone] || ZONE_INFO.residential;

    $("resume-target-info").innerHTML = `
        <div><b>Підприємство:</b> ${bld ? bld.icon + " " + escapeHtml(bld.name) : escapeHtml(p.name)} (${escapeHtml(p.name)})</div>
        <div><b>Координати GPS:</b> <span class="coord-badge">${formatPlotCoords(p)}</span></div>
        <div><b>Зона:</b> ${escapeHtml(zInfo.name)} • <b>Власник:</b> <span style="color:#000080;font-weight:bold">${escapeHtml(owned.owner)}</span></div>
        <div style="margin-top:4px;padding:4px 6px;background:#ffffff;border:1px solid #808080">
            <b>Економіка 1 вашого замовлення для власника:</b><br>
            • Чек клієнта з вашими курсами (+${fin.skillBonusPct}%): <b>+${fin.grossCheck} 💰</b><br>
            • Податок зони (${fin.turnoverTaxPct}%): <b style="color:#800000">-${fin.taxAmount} 💰</b> (залишається <b>${fin.afterTaxRevenue} 💰</b>)<br>
            • Базова ЗП на об'єкті: <b style="color:#006400">${baseWage} 💰</b> (власнику в касу: <b>${fin.ownerNetMargin >= 0 ? "+" + fin.ownerNetMargin : fin.ownerNetMargin} 💰</b>)
        </div>
        <div style="margin-top:4px"><b>Ваші дипломи у резюме:</b><br>${renderCourseChipsHtml(gameState.completedCourses, p.zone)}</div>
    `;
    $("resume-desired-wage").value = baseWage;
    $("resume-note-input").value = `Вітаю! Прошу прийняти мене на роботу у «${bld ? bld.name : p.name}». Чек мого замовлення з курсами: ${fin.grossCheck} 💰 (+${fin.skillBonusPct}%).`;
    $("resume-overlay").classList.add("active");
};

window.closeResumeModal = function () {
    resumeTargetPlotId = null;
    $("resume-overlay").classList.remove("active");
};

window.submitResumeApplication = async function () {
    if (resumeTargetPlotId === null || !currentUser) return;
    const plotId = resumeTargetPlotId;
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || !owned.building) {
        closeResumeModal();
        return;
    }

    if (owned.workers && owned.workers[currentUser]) {
        closeResumeModal();
        return showDialog("Ви вже тут працюєте", "Ви вже є працівником цього підприємства!", "👷");
    }

    const bld = getBuildingDef(p.zone, owned.building);
    const baseWage = Number(owned.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);
    const desiredWage = Math.max(5, Math.min(50000, Math.floor(Number($("resume-desired-wage").value) || baseWage)));
    const note = ($("resume-note-input").value || "").trim() || "Хочу працювати на вашому підприємстві!";
    const zoneBonus = getWorkerZoneSkillBonusPct(gameState.completedCourses, p.zone);

    const mailPayload = {
        type: "resume",
        from: currentUser,
        to: owned.owner,
        plotId: plotId,
        plotName: p.name,
        plotCoords: formatPlotCoords(p),
        plotZone: p.zone,
        buildingName: bld ? `${bld.icon} ${bld.name}` : p.name,
        desiredWage: desiredWage,
        completedCourses: gameState.completedCourses || [],
        zoneBonusPct: zoneBonus,
        subject: `📋 Резюме на роботу: ${bld ? bld.name : p.name} (${p.name})`,
        body: note,
        status: "pending",
        unread: true,
        createdAt: Date.now()
    };

    try {
        const newMailRef = push(ref(db, `users/${owned.owner}/clicker/mail`));
        mailPayload.id = newMailRef.key;
        await set(newMailRef, mailPayload);
        await set(ref(db, `users/${currentUser}/clicker/sentMail/${newMailRef.key}`), mailPayload);
        await set(ref(db, `plots/${plotId}/applicants/${currentUser}`), {
            desiredWage,
            zoneBonusPct: zoneBonus,
            appliedAt: Date.now(),
            mailId: newMailRef.key
        });

        closeResumeModal();
        sfx.good();
        setGameStatus(`📨 Резюме надіслано власнику ${owned.owner} на Пошту!`);
        showDialog(
            "Резюме надіслано!",
            `Ваше резюме доставлено на пошту власнику «${owned.owner}».\n\nКоли власник перегляне ваші курси та натисне «✅ Прийняти на роботу» у своїй Пошті — ви автоматично станете працівником підприємства й отримаєте повідомлення!`,
            "📨"
        );
    } catch (e) {
        showDialog("Помилка", "Не вдалося надіслати резюме: " + e.message, "⚠️");
    }
};

function startMailSync() {
    if (mailInboxListener) { mailInboxListener(); mailInboxListener = null; }
    if (mailSentListener) { mailSentListener(); mailSentListener = null; }
    if (!currentUser) return;

    mailInboxListener = onValue(ref(db, `users/${currentUser}/clicker/mail`), snap => {
        userInboxMail = snap.exists() ? snap.val() : {};
        updateMailBadges();
        if (currentPage === "mail") renderMailPage();
    });

    mailSentListener = onValue(ref(db, `users/${currentUser}/clicker/sentMail`), snap => {
        userSentMail = snap.exists() ? snap.val() : {};
        if (currentPage === "mail" && (activeMailSubtab === "sent" || activeMailSubtab === "history")) renderMailPage();
    });
}

function updateMailBadges() {
    const items = Object.values(userInboxMail || {});
    const unreadAll = items.filter(m => m && m.unread).length;
    const pendingResumes = items.filter(m => m && m.type === "resume" && m.status === "pending").length;

    const tabBadge = $("tab-mail-badge");
    if (tabBadge) {
        if (unreadAll > 0) {
            tabBadge.style.display = "inline-block";
            tabBadge.textContent = unreadAll;
        } else {
            tabBadge.style.display = "none";
        }
    }

    const hudBtn = $("hud-mail-btn");
    const hudCnt = $("hud-mail-cnt");
    if (hudCnt) hudCnt.textContent = unreadAll;
    if (hudBtn) hudBtn.classList.toggle("has-unread", unreadAll > 0);

    if ($("badge-mail-all")) $("badge-mail-all").textContent = items.length;
    if ($("badge-mail-resumes")) $("badge-mail-resumes").textContent = pendingResumes;

    if (unreadAll > lastUnreadMailCount) {
        sfx.good();
    }
    lastUnreadMailCount = unreadAll;
}

window.switchMailSubtab = async function (sub) {
    activeMailSubtab = sub;
    ["inbox", "resumes", "history", "sent", "compose"].forEach(k => {
        const btn = $("mtab-" + k);
        if (btn) btn.classList.toggle("active", k === sub);
    });

    const listBox = $("mail-list-container");
    const historyBox = $("mail-history-container");
    const composeBox = $("mail-compose-container");

    if (sub === "compose") {
        if (listBox) listBox.style.display = "none";
        if (historyBox) historyBox.style.display = "none";
        if (composeBox) composeBox.style.display = "block";
        populatePlayersSelectForMail();
        populateJobOfferPlotsSelect();
    } else if (sub === "history") {
        if (listBox) listBox.style.display = "none";
        if (historyBox) historyBox.style.display = "flex";
        if (composeBox) composeBox.style.display = "none";
        renderMailHistoryView();
    } else {
        if (listBox) listBox.style.display = "flex";
        if (historyBox) historyBox.style.display = "none";
        if (composeBox) composeBox.style.display = "none";
        renderMailPage();
    }
};

window.openComposeMail = function (toUser = "", subject = "", preselectPlotId = null) {
    switchPage("mail");
    switchMailSubtab("compose");
    if (toUser) $("mail-to-input").value = toUser;
    if (subject) $("mail-subj-input").value = subject;
    if ($("mail-coins-input")) $("mail-coins-input").value = "";
    populateJobOfferPlotsSelect(preselectPlotId);
    $("mail-body-input").focus();
};

window.openJobInviteMail = function (plotId, toUser = "") {
    if (plotId === null || plotId === undefined) return;
    if (toUser) {
        const existing = getExistingEmploymentForOwner(toUser, currentUser);
        if (existing) {
            return showDialog(
                "Вже працює на вас!",
                `Гравець «${existing.workerName}» вже працює на вашому підприємстві «${existing.buildingName}» (${existing.plotName}).\nНе можна просити влаштуватись на роботу людину, яка вже працює на вас!`,
                "👷"
            );
        }
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
    const wage = Number(owned?.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);
    openComposeMail(
        toUser,
        `📍 Запрошення на роботу: ${bld ? bld.name : (p ? p.name : "Підприємство")}`,
        Number(plotId)
    );
    $("mail-body-input").value = `Привіт! Запрошую тебе працювати на підприємство «${bld ? bld.name : p?.name}» (${p?.name}, координати ${formatPlotCoords(p)}). Ставка: +${wage} 💰 за замовлення!`;
};

function populateJobOfferPlotsSelect(preselectPlotId = null) {
    const sel = $("mail-job-plot-select");
    if (!sel) return;

    const options = [`<option value="">— Не прикріплювати координати роботи —</option>`];
    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.building && owned.owner === currentUser) {
            const bld = getBuildingDef(p.zone, owned.building);
            const selAttr = (preselectPlotId !== null && Number(preselectPlotId) === p.id) ? " selected" : "";
            options.push(
                `<option value="${p.id}"${selAttr}>⭐ #${p.id + 1} ${escapeHtml(p.name)} — ${bld ? bld.icon + " " + escapeHtml(bld.name) : ""} (${formatPlotCoords(p)})</option>`
            );
        }
    });
    sel.innerHTML = options.join("");
    onMailJobPlotChange();
}

window.onMailJobPlotChange = function () {
    const sel = $("mail-job-plot-select");
    const wageRow = $("mail-job-wage-row");
    const wageInp = $("mail-job-wage-input");
    if (!sel || !wageRow) return;
    const pid = sel.value !== "" ? Number(sel.value) : null;
    if (pid === null || isNaN(pid)) {
        wageRow.style.display = "none";
        return;
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === pid);
    const owned = getOwnedPlotData(pid);
    const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
    const wage = Number(owned?.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);
    wageRow.style.display = "flex";
    if (wageInp) wageInp.value = wage;
};

async function populatePlayersSelectForMail() {
    const sel = $("mail-to-select");
    if (!sel) return;
    try {
        const snap = await get(child(ref(db), "users"));
        if (!snap.exists()) return;
        const names = Object.keys(snap.val()).filter(n => n !== currentUser).sort();
        sel.innerHTML = `<option value="">▼ Оберіть гравця (${names.length})</option>` +
            names.map(n => {
                const alreadyWorks = getExistingEmploymentForOwner(n, currentUser);
                const suffix = alreadyWorks ? ` (👷 вже працює у вас)` : "";
                return `<option value="${escapeHtml(n)}">${escapeHtml(n)}${suffix}</option>`;
            }).join("");
    } catch (e) {}
}

window.sendPersonalMail = async function () {
    const to = ($("mail-to-input").value || "").trim();
    const subj = ($("mail-subj-input").value || "").trim() || "Повідомлення";
    const body = ($("mail-body-input").value || "").trim();
    const attachedCoins = Math.max(0, Math.floor(Number($("mail-coins-input")?.value) || 0));
    const jobPlotVal = $("mail-job-plot-select")?.value || "";
    const offerPlotId = jobPlotVal !== "" ? Number(jobPlotVal) : null;
    const offeredWage = offerPlotId !== null
        ? Math.max(5, Math.min(50000, Math.floor(Number($("mail-job-wage-input")?.value) || 15)))
        : 0;

    if (!to) return showDialog("Вкажіть отримувача", "Введіть логін гравця, якому хочете написати листа.", "⚠️");
    if (to.toLowerCase() === currentUser.toLowerCase() && (attachedCoins > 0 || offerPlotId !== null)) {
        return showDialog("Помилка", "Не можна пересилати гроші або запрошення на роботу самому собі.", "⚠️");
    }
    if (!body && attachedCoins <= 0 && offerPlotId === null) {
        return showDialog("Порожній лист", "Напишіть текст повідомлення, додайте переказ монет або координати роботи.", "⚠️");
    }

    if (offerPlotId !== null) {
        const existingEmp = getExistingEmploymentForOwner(to, currentUser);
        if (existingEmp) {
            return showDialog(
                "Ця людина вже працює на вас!",
                `Гравець «${existingEmp.workerName}» вже працевлаштований на вашому підприємстві «${existingEmp.buildingName}» (${existingEmp.plotName}).\n\nНе можна просити влаштовуватись на роботу людину, яка вже працює на вас!`,
                "👷"
            );
        }
        const targetPlotOwned = getOwnedPlotData(offerPlotId);
        if (targetPlotOwned && targetPlotOwned.workers && targetPlotOwned.workers[to]) {
            return showDialog(
                "Вже працює тут!",
                `Гравець «${to}» вже працює на цьому підприємстві!`,
                "👷"
            );
        }
    }

    if (attachedCoins > 0) {
        if (isBankBlocked()) {
            return showDialog("Покупки та перекази заблоковано!", "У вас прострочений кредит у банку. Спочатку погасіть борг, щоб пересилати гроші!", "🚫");
        }
        if (gameState.coins < attachedCoins) {
            return showDialog("Недостатньо монет", `У вашому гаманці лише ${formatNumberFull(gameState.coins)} 💰.`, "💸");
        }
    }

    try {
        const userSnap = await get(child(ref(db), `users/${to}`));
        if (!userSnap.exists()) {
            return showDialog("Гравця не знайдено", `Користувача з логіном «${to}» не існує в базі Ковеля.`, "⚠️");
        }

        if (offerPlotId !== null) {
            const targetEmp = userSnap.val()?.clicker?.employer || "none";
            if (String(targetEmp).startsWith("plot:")) {
                const tPid = Number(String(targetEmp).split(":")[1]);
                const tOwned = getOwnedPlotData(tPid);
                if (tPid === offerPlotId || (tOwned && tOwned.owner === currentUser)) {
                    return showDialog(
                        "Вже працює на вас!",
                        `Гравець «${to}» вже працює на вашому підприємстві! Не можна повторно кликати на роботу своїх працівників.`,
                        "👷"
                    );
                }
            }
        }

        let jobOfferMeta = null;
        if (offerPlotId !== null) {
            const p = MAP_PLOTS_BASE.find(x => x.id === offerPlotId);
            const owned = getOwnedPlotData(offerPlotId);
            const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
            if (p && owned && bld) {
                jobOfferMeta = {
                    plotId: p.id,
                    plotName: p.name,
                    plotZone: p.zone,
                    coords: formatPlotCoords(p),
                    lat: p.lat,
                    lng: p.lng,
                    buildingName: `${bld.icon} ${bld.name}`,
                    owner: owned.owner,
                    offeredWage: offeredWage
                };
            }
        }

        if (attachedCoins > 0) {
            gameState.coins = Math.max(0, gameState.coins - attachedCoins);
            markLocalCoinsChanged();
            renderStats();
        }

        const newRef = push(ref(db, `users/${to}/clicker/mail`));
        const msgData = {
            id: newRef.key,
            type: jobOfferMeta ? "job_offer" : "personal",
            from: currentUser,
            to: to,
            subject: subj,
            body: body || (jobOfferMeta ? `Запрошую на роботу у ${jobOfferMeta.buildingName} (${jobOfferMeta.plotName})!` : `Грошовий переказ: +${attachedCoins} 💰`),
            attachedCoins: attachedCoins,
            coinsClaimed: false,
            jobOffer: jobOfferMeta,
            unread: true,
            createdAt: Date.now()
        };

        await update(ref(db, `users/${currentUser}/clicker`), {
            coins: gameState.coins,
            [`sentMail/${newRef.key}`]: msgData
        });

        await set(newRef, msgData);

        $("mail-subj-input").value = "";
        $("mail-body-input").value = "";
        if ($("mail-coins-input")) $("mail-coins-input").value = "";
        if ($("mail-job-plot-select")) {
            $("mail-job-plot-select").value = "";
            onMailJobPlotChange();
        }

        sfx.good();
        renderAll();
        activeHistoryContact = to;
        switchMailSubtab("history");
        const coinNote = attachedCoins > 0 ? ` (списано -${formatNumberFull(attachedCoins)} 💰 з вашого гаманця)` : "";
        setGameStatus(`📨 Листа для ${to} успішно надіслано!${coinNote}`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.claimMailCoins = async function (mailId) {
    const mail = userInboxMail[mailId];
    if (!mail || !mail.attachedCoins || mail.coinsClaimed) return;
    const amt = Math.max(0, Math.floor(Number(mail.attachedCoins) || 0));
    if (amt <= 0) return;

    try {
        mail.coinsClaimed = true;
        gameState.coins += amt;
        markLocalCoinsChanged();

        await update(ref(db, `users/${currentUser}/clicker`), {
            coins: gameState.coins,
            [`mail/${mailId}/coinsClaimed`]: true,
            [`mail/${mailId}/unread`]: false
        });

        if (mail.from) {
            try {
                await update(ref(db, `users/${mail.from}/clicker/sentMail/${mailId}`), {
                    coinsClaimed: true
                });
            } catch (e2) {}
        }
        sfx.win();
        renderAll();
        setGameStatus(`💰 Отримано переказ +${formatNumberFull(amt)} 💰 від гравця ${mail.from}!`);
        showDialog("Переказ отримано!", `Ви забрали +${formatNumberFull(amt)} 💰 від гравця «${mail.from}» у свій гаманець!`, "💰");
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.focusPlotFromMail = function (plotId) {
    const pid = Number(plotId);
    const p = MAP_PLOTS_BASE.find(x => x.id === pid);
    if (!p) return;
    switchPage("map");
    setTimeout(() => {
        if (!leafletMap) initKovelMap();
        if (leafletMap) {
            leafletMap.invalidateSize();
            leafletMap.setView([p.lat, p.lng], 16);
        }
        selectPlot(pid);
        setGameStatus(`📍 Навігатор Ковеля: ділянка #${pid + 1} «${p.name}» (${formatPlotCoords(p)})`);
    }, 100);
};

window.acceptJobOfferFromMail = async function (mailId) {
    const mail = userInboxMail[mailId];
    if (!mail || !mail.jobOffer) return;
    const offer = mail.jobOffer;
    const plotId = Number(offer.plotId);
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || !owned.building) {
        return showDialog("Недоступно", "Це підприємство більше не існує на мапі.", "⚠️");
    }

    if (getActiveEmployerPlotId() === plotId || (owned.workers && owned.workers[currentUser])) {
        return showDialog("Ви вже тут працюєте!", "Ви вже працевлаштовані на цьому підприємстві.", "👷");
    }

    if (owned.owner === mail.from) {
        try {
            const prevPlotId = getActiveEmployerPlotId();
            if (prevPlotId !== null && prevPlotId !== plotId) {
                try { await set(ref(db, `plots/${prevPlotId}/workers/${currentUser}`), null); } catch (e) {}
            }

            const wage = Math.max(5, Number(offer.offeredWage) || Number(owned.wage) || 15);
            await update(ref(db, `plots/${plotId}/workers/${currentUser}`), {
                role: "Робітник зміни",
                personalWage: wage,
                completedCourses: gameState.completedCourses || [],
                orders: Number(owned.workers?.[currentUser]?.orders) || 0,
                clicks: Number(owned.workers?.[currentUser]?.clicks) || 0,
                totalEarned: Number(owned.workers?.[currentUser]?.totalEarned) || 0,
                profitBrought: Number(owned.workers?.[currentUser]?.profitBrought) || 0,
                netMarginBrought: Number(owned.workers?.[currentUser]?.netMarginBrought) || 0,
                taxPaidTotal: Number(owned.workers?.[currentUser]?.taxPaidTotal) || 0,
                joinedAt: Date.now(),
                lastWorkAt: Date.now()
            });

            await update(ref(db, `users/${currentUser}/clicker/mail/${mailId}`), {
                offerAccepted: true,
                unread: false
            });

            miniGames.stop();
            workCooldownUntil = 0;
            gameState.employer = "plot:" + plotId;
            gameState.taskActive = false;
            gameState.taskProgress = 0;

            sfx.win();
            renderAll();
            await saveGame();
            switchPage("work");
            showDialog(
                "Пропозицію прийнято!",
                `Ви влаштувались у «${offer.buildingName}» (${offer.plotName}, GPS: ${offer.coords}) за запрошенням власника ${owned.owner}!\nВаша зарплата: +${formatNumberFull(wage)} 💰 за замовлення.`,
                "🎉"
            );
        } catch (e) {
            showDialog("Помилка", e.message, "⚠️");
        }
    } else {
        openResumeModal(plotId);
    }
};

// ===== ІСТОРІЯ ПЕРЕПИСКИ (ДІАЛОГИ МІЖ ГРАВЦЯМИ) =====
window.openConversationHistory = function (otherUser) {
    if (!otherUser) return;
    activeHistoryContact = otherUser;
    switchPage("mail");
    switchMailSubtab("history");
};

window.openComposeWithActiveContact = function () {
    openComposeMail(activeHistoryContact, "Повідомлення");
};

window.sendQuickHistoryReply = async function () {
    if (!activeHistoryContact) return;
    const inp = $("history-quick-reply-input");
    const text = (inp?.value || "").trim();
    if (!text) return;
    inp.value = "";

    const msgData = {
        type: "personal",
        from: currentUser,
        to: activeHistoryContact,
        subject: "Повідомлення в діалозі",
        body: text,
        attachedCoins: 0,
        coinsClaimed: false,
        unread: true,
        createdAt: Date.now()
    };

    try {
        const newRef = push(ref(db, `users/${activeHistoryContact}/clicker/mail`));
        msgData.id = newRef.key;
        await set(newRef, msgData);
        await set(ref(db, `users/${currentUser}/clicker/sentMail/${newRef.key}`), msgData);
        sfx.good();
        renderMailHistoryView();
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

function renderMailHistoryView() {
    const contactsBar = $("mail-history-contacts");
    const logEl = $("mail-history-log");
    const replyBar = $("mail-history-reply-bar");
    if (!contactsBar || !logEl) return;

    const contactsSet = new Set();
    Object.values(userInboxMail || {}).forEach(m => { if (m && m.from && m.from !== currentUser) contactsSet.add(m.from); });
    Object.values(userSentMail || {}).forEach(m => { if (m && m.to && m.to !== currentUser) contactsSet.add(m.to); });

    const contacts = Array.from(contactsSet).sort();

    if (!contacts.length) {
        contactsBar.innerHTML = `<span class="muted">Немає активних діалогів</span>`;
        logEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px">Ви ще ні з ким не листувалися. Натисніть «✍️ Новий лист», щоб почати переписку!</div>`;
        if (replyBar) replyBar.style.display = "none";
        return;
    }

    if (!activeHistoryContact || !contacts.includes(activeHistoryContact)) {
        activeHistoryContact = contacts[0];
    }

    contactsBar.innerHTML = contacts.map(c =>
        `<button class="mail-contact-pill${c === activeHistoryContact ? " active" : ""}" onclick="openConversationHistory('${escapeHtml(c)}')">👤 ${escapeHtml(c)}</button>`
    ).join("");

    if (replyBar) replyBar.style.display = "flex";

    const thread = [];
    Object.entries(userInboxMail || {}).forEach(([id, m]) => {
        if (m && m.from === activeHistoryContact) {
            thread.push({ ...m, id, dir: "in" });
            if (m.unread) markMailRead(id);
        }
    });
    Object.entries(userSentMail || {}).forEach(([id, m]) => {
        if (m && m.to === activeHistoryContact) {
            thread.push({ ...m, id, dir: "out" });
        }
    });

    thread.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

    logEl.innerHTML = thread.map(m => {
        const isOut = m.dir === "out";
        const senderLabel = isOut ? `Ви → ${m.to}` : `${m.from} → Вам`;
        let extraHtml = "";

        if (Number(m.attachedCoins) > 0) {
            extraHtml += `
                <div class="mail-attachment-box money-box" style="margin-top:4px">
                    <div>💸 <b>Переказ монет: +${formatNumberFull(m.attachedCoins)} 💰</b></div>
                    ${(!isOut && !m.coinsClaimed)
                        ? `<button class="btn success" onclick="claimMailCoins('${m.id}')" style="min-height:26px;padding:2px 8px;font-size:11px">📥 Забрати гроші в гаманець</button>`
                        : `<span style="color:#006400;font-weight:bold">${m.coinsClaimed ? "✓ Отримано" : "Надіслано"}</span>`
                    }
                </div>
            `;
        }

        if (m.jobOffer) {
            const jo = m.jobOffer;
            extraHtml += `
                <div class="mail-attachment-box job-offer-box" style="margin-top:4px">
                    <div>📍 <b>Пропозиція роботи:</b> ${escapeHtml(jo.buildingName)} (${escapeHtml(jo.plotName)})</div>
                    <div>Координати місця: <span class="coord-badge">${escapeHtml(jo.coords || "")}</span> • ЗП: <b>+${formatNumberFull(jo.offeredWage)} 💰/замовл.</b></div>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:2px">
                        <button class="btn" onclick="focusPlotFromMail(${jo.plotId})" style="min-height:24px;min-width:auto;padding:2px 7px;font-size:11px">🗺️ Показати на мапі</button>
                        ${(!isOut && !m.offerAccepted)
                            ? `<button class="btn success" onclick="acceptJobOfferFromMail('${m.id}')" style="min-height:24px;min-width:auto;padding:2px 7px;font-size:11px">✅ Прийняти роботу</button>`
                            : (m.offerAccepted ? `<span style="color:#006400;font-weight:bold">✓ Прийнято</span>` : "")
                        }
                    </div>
                </div>
            `;
        }

        if (m.type === "resume") {
            extraHtml += `<div style="font-size:11px;color:#000080;margin-top:3px">📋 Резюме на «${escapeHtml(m.buildingName || "")}» (бажана ЗП: ${formatNumberFull(m.desiredWage || 15)} 💰)</div>`;
        }

        return `
            <div class="history-bubble ${isOut ? "outgoing" : "incoming"}">
                <div class="history-meta">
                    <b>${escapeHtml(senderLabel)}</b>
                    <span style="display:flex;align-items:center;gap:6px">
                        <span>${formatTimeAgo(m.createdAt)}</span>
                        <button class="btn danger" onclick="deleteMailItem('${m.id}', ${isOut}, '${escapeHtml(activeHistoryContact)}')" style="min-height:18px;min-width:auto;padding:0 5px;font-size:10px" title="Видалити повідомлення для обох сторін">🗑️</button>
                    </span>
                </div>
                <div style="font-weight:bold;margin-bottom:2px">${escapeHtml(m.subject || "")}</div>
                <div style="white-space:pre-line">${escapeHtml(m.body || "")}</div>
                ${extraHtml}
            </div>
        `;
    }).join("");

    logEl.scrollTop = logEl.scrollHeight;
}

window.acceptResume = async function (mailId) {
    const mail = userInboxMail[mailId];
    if (!mail || mail.type !== "resume") return;

    const plotId = Number(mail.plotId);
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || owned.owner !== currentUser || !owned.building) {
        return showDialog("Помилка", "Ви більше не є власником цього підприємства.", "⚠️");
    }

    const applicant = mail.from;
    const wageInput = $("approve_wage_" + mailId);
    const approvedWage = Math.max(5, Math.min(50000, Math.floor(Number(wageInput?.value) || mail.desiredWage || 15)));
    const applicantCourses = Array.isArray(mail.completedCourses) ? mail.completedCourses : [];

    try {
        const empSnap = await get(child(ref(db), `users/${applicant}/clicker/employer`));
        const oldEmp = empSnap.exists() ? empSnap.val() : "none";
        if (oldEmp && String(oldEmp).startsWith("plot:")) {
            const oldPid = Number(String(oldEmp).split(":")[1]);
            if (oldPid !== plotId) {
                try { await set(ref(db, `plots/${oldPid}/workers/${applicant}`), null); } catch (e) {}
            }
        }

        await update(ref(db, `plots/${plotId}/workers/${applicant}`), {
            role: "Робітник зміни",
            personalWage: approvedWage,
            completedCourses: applicantCourses,
            orders: Number(owned.workers?.[applicant]?.orders) || 0,
            clicks: Number(owned.workers?.[applicant]?.clicks) || 0,
            totalEarned: Number(owned.workers?.[applicant]?.totalEarned) || 0,
            profitBrought: Number(owned.workers?.[applicant]?.profitBrought) || 0,
            netMarginBrought: Number(owned.workers?.[applicant]?.netMarginBrought) || 0,
            taxPaidTotal: Number(owned.workers?.[applicant]?.taxPaidTotal) || 0,
            joinedAt: Date.now(),
            lastWorkAt: Date.now()
        });

        await set(ref(db, `plots/${plotId}/applicants/${applicant}`), null);

        await update(ref(db, `users/${applicant}/clicker`), {
            employer: "plot:" + plotId,
            taskActive: false,
            taskProgress: 0
        });

        await update(ref(db, `users/${currentUser}/clicker/mail/${mailId}`), {
            status: "accepted",
            unread: false,
            approvedWage: approvedWage
        });

        const replyData = {
            type: "system",
            from: currentUser,
            to: applicant,
            subject: `🎉 Ваше резюме прийнято! (${mail.buildingName})`,
            body: `Вітаємо! Власник ${currentUser} розглянув ваше резюме та прийняв вас на роботу у «${mail.buildingName}» (${mail.plotName}).\nВаша затверджена зарплата: +${formatNumberFull(approvedWage)} 💰 за виконане замовлення! Перейдіть у вкладку «💼 Робота і Бізнес», щоб розпочати зміну.`,
            unread: true,
            createdAt: Date.now()
        };
        const replyRef = push(ref(db, `users/${applicant}/clicker/mail`));
        replyData.id = replyRef.key;
        await set(replyRef, replyData);
        await set(ref(db, `users/${currentUser}/clicker/sentMail/${replyRef.key}`), replyData);

        sfx.win();
        setGameStatus(`✅ Гравець ${applicant} прийнятий на роботу у «${mail.buildingName}» (ЗП: ${approvedWage} 💰)!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.rejectResume = async function (mailId) {
    const mail = userInboxMail[mailId];
    if (!mail || mail.type !== "resume") return;
    const plotId = Number(mail.plotId);
    const applicant = mail.from;

    try {
        await update(ref(db, `users/${currentUser}/clicker/mail/${mailId}`), {
            status: "rejected",
            unread: false
        });
        await set(ref(db, `plots/${plotId}/applicants/${applicant}`), null);

        const replyData = {
            type: "system",
            from: currentUser,
            to: applicant,
            subject: `ℹ️ Відповідь на резюме (${mail.buildingName})`,
            body: `Власник ${currentUser} переглянув ваше резюме у «${mail.buildingName}» (${mail.plotName}) та наразі відхилив заявку. Ви можете пройти додаткові профільні курси або подати резюме повторно!`,
            unread: true,
            createdAt: Date.now()
        };
        const replyRef = push(ref(db, `users/${applicant}/clicker/mail`));
        replyData.id = replyRef.key;
        await set(replyRef, replyData);
        await set(ref(db, `users/${currentUser}/clicker/sentMail/${replyRef.key}`), replyData);

        sfx.click();
        setGameStatus(`Резюме від ${applicant} відхилено.`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

// ВИМОГА 2: Видалення повідомлень на Пошті ОДРАЗУ ДЛЯ ДВОХ СТОРІН (і у відправника, і в отримувача)!
window.deleteMailItem = async function (mailId, isSent = false, otherUserHint = "") {
    if (!mailId || !currentUser) return;
    const msgObj = userInboxMail[mailId] || userSentMail[mailId] || null;
    const fromUser = msgObj?.from || (isSent ? currentUser : otherUserHint);
    const toUser = msgObj?.to || (isSent ? otherUserHint : currentUser);

    const tasks = [
        set(ref(db, `users/${currentUser}/clicker/mail/${mailId}`), null).catch(() => {}),
        set(ref(db, `users/${currentUser}/clicker/sentMail/${mailId}`), null).catch(() => {})
    ];

    if (fromUser && fromUser !== currentUser) {
        tasks.push(set(ref(db, `users/${fromUser}/clicker/sentMail/${mailId}`), null).catch(() => {}));
        tasks.push(set(ref(db, `users/${fromUser}/clicker/mail/${mailId}`), null).catch(() => {}));
    }
    if (toUser && toUser !== currentUser) {
        tasks.push(set(ref(db, `users/${toUser}/clicker/mail/${mailId}`), null).catch(() => {}));
        tasks.push(set(ref(db, `users/${toUser}/clicker/sentMail/${mailId}`), null).catch(() => {}));
    }
    if (msgObj?.type === "resume" && msgObj.plotId !== undefined && fromUser) {
        tasks.push(set(ref(db, `plots/${msgObj.plotId}/applicants/${fromUser}`), null).catch(() => {}));
    }

    try {
        await Promise.all(tasks);
        delete userInboxMail[mailId];
        delete userSentMail[mailId];
        sfx.click();
        updateMailBadges();
        if (currentPage === "mail") renderMailPage();
        setGameStatus("🗑️ Повідомлення видалено для обох сторін!");
    } catch (e) {}
};

window.markMailRead = async function (mailId) {
    if (!userInboxMail[mailId] || !userInboxMail[mailId].unread) return;
    try {
        await update(ref(db, `users/${currentUser}/clicker/mail/${mailId}`), { unread: false });
    } catch (e) {}
};

function renderMailPage() {
    if (activeMailSubtab === "history") {
        renderMailHistoryView();
        return;
    }

    const box = $("mail-list-container");
    if (!box) return;

    if (activeMailSubtab === "sent") {
        const sentArr = Object.entries(userSentMail || {})
            .map(([id, m]) => ({ ...m, id }))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        if (!sentArr.length) {
            box.innerHTML = `<div class="muted" style="text-align:center;padding:24px">Ви ще не надсилали жодних листів чи резюме.</div>`;
            return;
        }

        box.innerHTML = sentArr.map(m => `
            <div class="mail-card">
                <div class="mail-header-row">
                    <span class="mail-from">📤 Кому: <b>${escapeHtml(m.to || "—")}</b></span>
                    <span class="mail-date">${formatTimeAgo(m.createdAt)}</span>
                </div>
                <div class="mail-subj">${escapeHtml(m.subject || "Без теми")}</div>
                <div class="mail-body-text">${escapeHtml(m.body || "")}</div>
                ${Number(m.attachedCoins) > 0 ? `<div style="font-size:11px;color:#006400;font-weight:bold">💸 Переслано монет: +${formatNumberFull(m.attachedCoins)} 💰 (${m.coinsClaimed ? "отримано" : "очікує отримання"})</div>` : ""}
                ${m.jobOffer ? `<div style="font-size:11px;color:#000080">📍 Прикріплено координати: ${escapeHtml(m.jobOffer.plotName)} (${escapeHtml(m.jobOffer.coords)})</div>` : ""}
                <div class="btn-row" style="margin-top:2px">
                    <button class="btn" onclick="openConversationHistory('${escapeHtml(m.to || "")}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">💬 Історія переписки</button>
                    <button class="btn danger" onclick="deleteMailItem('${m.id}', true, '${escapeHtml(m.to || "")}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">🗑️ Видалити у всіх</button>
                </div>
            </div>
        `).join("");
        return;
    }

    let list = Object.entries(userInboxMail || {})
        .map(([id, m]) => ({ ...m, id }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    if (activeMailSubtab === "resumes") {
        list = list.filter(m => m.type === "resume");
    }

    if (!list.length) {
        box.innerHTML = `<div class="muted" style="text-align:center;padding:24px">${activeMailSubtab === "resumes" ? "Наразі нових резюме від кандидатів немає." : "Ваша поштова скринька порожня."}</div>`;
        return;
    }

    box.innerHTML = list.map(m => {
        const isResume = m.type === "resume";
        const isUnread = Boolean(m.unread);
        const coursesHtml = isResume ? renderCourseChipsHtml(m.completedCourses || [], m.plotZone) : "";

        let resumeMarginHtml = "";
        if (isResume) {
            const p = MAP_PLOTS_BASE.find(x => x.id === Number(m.plotId));
            const owned = getOwnedPlotData(Number(m.plotId));
            const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
            const fin = calcOrderFinancials(m.plotZone || (p ? p.zone : "residential"), bld, m.completedCourses || [], m.desiredWage || 15);
            const netSign = fin.ownerNetMargin >= 0 ? `+${fin.ownerNetMargin} 💰 (в плюсі)` : `${fin.ownerNetMargin} 💰 (ЗБИТОК!)`;
            const netColor = fin.ownerNetMargin >= 0 ? "#006400" : "#900000";
            resumeMarginHtml = `
                <div style="margin-top:3px;padding:4px 6px;background:#fffff0;border:1px solid #808080;font-size:11px">
                    📊 <b>Розрахунок з цим кандидатом за 1 замовлення:</b><br>
                    Чек покупця: <b>+${fin.grossCheck} 💰</b> (бонус курсів +${fin.skillBonusPct}%) ➔ Податок (${fin.turnoverTaxPct}%): <b style="color:#800000">-${fin.taxAmount} 💰</b> ➔ Бажана ЗП: <b>-${fin.wage} 💰</b> ➔ <b>Ваш чистий плюс у касу: <span style="color:${netColor}">${netSign}</span></b>
                </div>
            `;
        }

        let resumeActionsHtml = "";
        if (isResume) {
            if (m.status === "accepted") {
                resumeActionsHtml = `<div style="color:#006400;font-weight:bold;font-size:12px">✅ Резюме прийнято (встановлена ЗП: ${formatNumberFull(m.approvedWage || m.desiredWage)} 💰)</div>`;
            } else if (m.status === "rejected") {
                resumeActionsHtml = `<div style="color:#800000;font-weight:bold;font-size:12px">❌ Резюме відхилено</div>`;
            } else {
                resumeActionsHtml = `
                    <div class="worker-owner-actions" style="border-top:1px solid #808080;padding-top:6px;margin-top:4px">
                        <span style="font-size:11px;font-weight:bold">Призначити ЗП (💰):</span>
                        <input type="number" id="approve_wage_${m.id}" class="input-field" value="${m.desiredWage || 15}" min="5" max="50000" style="max-width:85px">
                        <button class="btn success" onclick="acceptResume('${m.id}')">✅ Прийняти на роботу</button>
                        <button class="btn danger" onclick="rejectResume('${m.id}')">❌ Відхилити</button>
                    </div>
                `;
            }
        }

        let moneyAttachmentHtml = "";
        if (Number(m.attachedCoins) > 0) {
            moneyAttachmentHtml = `
                <div class="mail-attachment-box money-box">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                        <span>💸 <b>Грошовий переказ у листі: +${formatNumberFull(m.attachedCoins)} 💰</b></span>
                        ${!m.coinsClaimed
                            ? `<button class="btn success" onclick="claimMailCoins('${m.id}')" style="min-height:28px;min-width:auto;padding:3px 10px;font-size:11px">📥 Забрати гроші в гаманець</button>`
                            : `<span style="color:#006400;font-weight:bold">✓ Зараховано у ваш гаманець</span>`
                        }
                    </div>
                </div>
            `;
        }

        let jobOfferAttachmentHtml = "";
        if (m.jobOffer) {
            const jo = m.jobOffer;
            jobOfferAttachmentHtml = `
                <div class="mail-attachment-box job-offer-box">
                    <div>📍 <b>Пропозиція місця роботи:</b> ${escapeHtml(jo.buildingName || "")} — <b>${escapeHtml(jo.plotName || "")}</b></div>
                    <div>Гео-координати ділянки: <span class="coord-badge">${escapeHtml(jo.coords || "")}</span> • Запропонована ЗП: <b style="color:#006400">+${formatNumberFull(jo.offeredWage || 15)} 💰 / замовл.</b></div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:3px">
                        <button class="btn default" onclick="focusPlotFromMail(${jo.plotId})" style="min-height:28px;min-width:auto;padding:3px 10px;font-size:11px">🗺️ Показати на мапі за координатами</button>
                        ${!m.offerAccepted
                            ? `<button class="btn success" onclick="acceptJobOfferFromMail('${m.id}')" style="min-height:28px;min-width:auto;padding:3px 10px;font-size:11px">✅ Прийняти роботу (+${formatNumberFull(jo.offeredWage || 15)} 💰)</button>`
                            : `<span style="color:#006400;font-weight:bold;align-self:center">✓ Ви прийняли цю пропозицію</span>`
                        }
                    </div>
                </div>
            `;
        }

        return `
            <div class="mail-card${isUnread ? " unread" : ""}${isResume ? " resume-card" : ""}" onclick="markMailRead('${m.id}')">
                <div class="mail-header-row">
                    <span class="mail-from">${isResume ? "📋 Кандидат:" : "📩 Від:"} <b>${escapeHtml(m.from || "Система")}</b> ${isUnread ? '<span class="tab-badge">НОВЕ</span>' : ""}</span>
                    <span class="mail-date">${formatTimeAgo(m.createdAt)}</span>
                </div>
                <div class="mail-subj">${escapeHtml(m.subject || "Повідомлення")}</div>
                ${isResume ? `
                <div class="mail-resume-details">
                    <div><b>Підприємство:</b> ${escapeHtml(m.buildingName || "")} (${escapeHtml(m.plotName || "")}) ${m.plotCoords ? `<span class="coord-badge">${escapeHtml(m.plotCoords)}</span>` : ""}</div>
                    <div><b>Пройдені курси кандидата:</b> ${coursesHtml}</div>
                    ${resumeMarginHtml}
                </div>
                ` : ""}
                <div class="mail-body-text">${escapeHtml(m.body || "")}</div>
                ${moneyAttachmentHtml}
                ${jobOfferAttachmentHtml}
                ${resumeActionsHtml}
                <div class="btn-row" style="margin-top:2px">
                    <button class="btn" onclick="openConversationHistory('${escapeHtml(m.from)}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">💬 Історія переписки</button>
                    <button class="btn default" onclick="openComposeMail('${escapeHtml(m.from)}', 'Re: ${escapeHtml(m.subject || "")}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">↩️ Відповісти / Переказ</button>
                    <button class="btn danger" onclick="deleteMailItem('${m.id}', false, '${escapeHtml(m.from || "")}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px">🗑️ Видалити у всіх</button>
                </div>
            </div>
        `;
    }).join("");
}

window.resignCurrentJob = async function () {
    if (gameState.employer === "none") return;
    const prevPlotId = getActiveEmployerPlotId();
    if (prevPlotId !== null) {
        try { await set(ref(db, `plots/${prevPlotId}/workers/${currentUser}`), null); } catch (e) {}
    }
    miniGames.stop();
    workCooldownUntil = 0;
    gameState.employer = "none";
    gameState.taskActive = false;
    gameState.taskProgress = 0;
    sfx.click();
    renderAll();
    saveGame();
    setGameStatus("Ви звільнились за власним бажанням.");
    showDialog("Звільнення оформлено", "Ви звільнились із попереднього місця роботи.\nТепер ви можете подати резюме в бізнес іншого гравця або піти в КовельКорп.", "🚪");
};

async function doPrivateOrderStepWork(plotId) {
    if (isProcessingWorkClick || Date.now() < workCooldownUntil) return;

    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || !owned.building) {
        gameState.employer = "none";
        renderAll();
        return;
    }

    const cStatePre = getPlotClientsState(p, owned);
    const isInd = p.zone === "industrial";
    if (!isInd && cStatePre.current <= 0) {
        return showDialog(
            isInd ? "Лінія на технічній перерві!" : "Клієнтів зараз немає!",
            isInd
                ? `Усі виробничі цикли цієї години на заводі «${p.name}» відпрацьовано!\nНаступний слот лінії відкриється через ${cStatePre.nextClientSec} сек.\n\n💡 Власник може встановити Покращення або запустити Кампанію збуту, щоб розширити потужність цеху!`
                : `Усі клієнти на підприємстві «${p.name}» вже обслужені!\nНаступний клієнт зайде приблизно через ${cStatePre.nextClientSec} сек.\n\n💡 Власник може купити Рекламу або покращити інфраструктуру (парковку, камери, пандус), щоб збільшити потік клієнтів!`,
            isInd ? "⚙️" : "🚶"
        );
    }
    const supPre = getPlotSupplyState(p, owned);
    if (supPre.stock <= 0 && !supPre.autoRestock) {
        return showDialog(
            "На складі закінчилася сировина / товар!",
            `На складі підприємства «${p.name}» 0 од., а автозакупівлю вимкнено власником!\nВласник може вигідно закупити продукцію на Біржі у гравців Промзони або через системний опт у вкладці «🏦 Мій бізнес і КАСА ➔ 📦 Склад».`,
            "📦"
        );
    }

    const currentStep = (Math.floor(gameState.taskProgress) % ORDER_STEPS_REQUIRED) + 1;
    const stageLabels = getStageLabelsForZone(p.zone);
    sfx.click();

    if (currentStep < ORDER_STEPS_REQUIRED) {
        gameState.taskProgress = currentStep;
        triggerWorkCooldown(PRIVATE_STEP_COOLDOWN_MS, "step");
        update(ref(db, `plots/${plotId}/workers/${currentUser}`), {
            liveStep: currentStep,
            lastWorkAt: Date.now()
        }).catch(() => {});
        setGameStatus(`${stageLabels[currentStep - 1]} — виконано! Наступний крок через 1.6с...`);
        return;
    }

    isProcessingWorkClick = true;
    const bld = getBuildingDef(p.zone, owned.building);

    // Якщо на складі 0 і ввімкнено автозакупівлю з конкретного заводу Промзони — автоматично тягнемо партію зі знижкою -28% прямо з того заводу!
    if (p.zone !== "industrial" && supPre.stock <= 0 && supPre.autoRestock && supPre.autoSupplierPlotId !== null) {
        const wantUnits = supPre.autoRestockMode === "bulk25" ? Math.min(25, supPre.maxStock) : 1;
        const curTreas = Math.max(0, Number(owned.treasury) || 0);
        const maxAffordable = Math.floor(curTreas / Math.max(1, supPre.b2bUnitCost));
        const toPull = Math.min(wantUnits, maxAffordable);
        if (toPull > 0) {
            const b2bRes = await pullB2BAutoSupplyFromFactory(supPre.autoSupplierPlotId, toPull, supPre.b2bUnitCost);
            if (b2bRes.unitsBought > 0) {
                try {
                    await runTransaction(ref(db, `plots/${plotId}`), (cur) => {
                        if (!cur) return cur;
                        const sNow = Math.max(0, Math.floor(Number(cur.supplyStock) || 0));
                        cur.supplyStock = Math.min(supPre.maxStock, sNow + b2bRes.unitsBought);
                        cur.treasury = Math.max(0, (Number(cur.treasury) || 0) - b2bRes.totalCost);
                        return cur;
                    });
                } catch (e) {}
            }
        }
    }
    const wRec = getWorkerRecordOnPlot(plotId, currentUser);
    const fin = calcOrderFinancials(p.zone, bld, gameState.completedCourses, wRec.personalWage);

    let paidToWorker = 0;
    let netOwnerTreasuryDelta = 0;
    let taxPaidThisOrder = fin.taxAmount;
    let noClientsLeft = false;
    let noCashInTreasury = false;

    try {
        const txRes = await runTransaction(ref(db, `plots/${plotId}`), (cur) => {
            if (!cur) return cur;
            const cLive = getPlotClientsState(p, cur);
            if (p.zone !== "industrial" && cLive.current <= 0) {
                noClientsLeft = true;
                return;
            }
            const supLive = getPlotSupplyState(p, cur);
            if (supLive.stock <= 0 && !supLive.autoRestock) {
                noClientsLeft = true;
                return;
            }
            let liveStock = supLive.stock;
            let treasury = Math.max(0, Number(cur.treasury) || 0);
            if (liveStock <= 0 && supLive.autoRestockMode === "bulk25" && supLive.bulk25Units > 0 && treasury >= supLive.bulk25Cost) {
                treasury -= supLive.bulk25Cost;
                liveStock += supLive.bulk25Units;
            }
            const usedFromStock = liveStock > 0;
            const curWorker = (cur.workers && cur.workers[currentUser]) ? cur.workers[currentUser] : {};
            const baseWage = Number(cur.wage) > 0 ? Number(cur.wage) : (bld ? bld.defaultWage : 15);
            const activeWage = Number(curWorker.personalWage) > 0 ? Number(curWorker.personalWage) : baseWage;
            const txFin = calcOrderFinancials(p.zone, bld, gameState.completedCourses, activeWage, usedFromStock);
            taxPaidThisOrder = txFin.taxAmount;

            let orderCashInflow = 0;
            if (p.zone === "industrial") {
                // У Промзоні на зміні гроші з повітря НЕ генеруються: завод платить ЗП і сировину з Каси, а заробляє при продажі готової продукції!
                const autoSupply = usedFromStock ? 0 : txFin.unitSupplyCost;
                const maxFin = getFinishedGoodsMaxCapacity(cur.building, cur);
                let curFin = cur.finishedStock !== undefined ? Math.max(0, Math.floor(Number(cur.finishedStock) || 0)) : 24;
                const prodUnits = (txFin.producedWholeUnits || 2) + getIndustrialUpgradeBonuses(cur).outputBonus;
                let totalFin = curFin + prodUnits;
                let autoSoldUnits = 0;
                if (totalFin > maxFin) {
                    autoSoldUnits += (totalFin - maxFin);
                    totalFin = maxFin;
                }
                let cashAfterAuto = treasury + (autoSoldUnits * supLive.govUnitPrice);
                // Якщо увімкнено Автопродаж на ЗП і в Касі не вистачає — автоматично продаємо мінімум готової продукції на Держзамовлення!
                if (supLive.autoSellForWage && cashAfterAuto < activeWage + autoSupply && totalFin > 0 && supLive.govUnitPrice > 0) {
                    const deficit = (activeWage + autoSupply) - cashAfterAuto;
                    const needSell = Math.min(totalFin, Math.ceil(deficit / supLive.govUnitPrice));
                    totalFin -= needSell;
                    autoSoldUnits += needSell;
                    cashAfterAuto += needSell * supLive.govUnitPrice;
                }
                if (cashAfterAuto < activeWage + autoSupply) {
                    noCashInTreasury = true;
                    return;
                }
                cur.finishedStock = totalFin;
                if (autoSoldUnits > 0) {
                    cur.b2bSoldUnits = (Number(cur.b2bSoldUnits) || 0) + autoSoldUnits;
                    cur.b2bEarnedTotal = (Number(cur.b2bEarnedTotal) || 0) + (autoSoldUnits * supLive.govUnitPrice);
                }
                taxPaidThisOrder = 0;
                orderCashInflow = (autoSoldUnits * supLive.govUnitPrice) - autoSupply;
            } else {
                // Житлова та Комерційна: покупець платить у Касу чек, з нього мінус податок і автозакупівля (якщо склад порожній)
                orderCashInflow = usedFromStock
                    ? Math.max(1, txFin.grossCheck - txFin.taxAmount)
                    : txFin.afterTaxRevenue;
                if (treasury + orderCashInflow < activeWage) {
                    noCashInTreasury = true;
                    return;
                }
            }

            cur.supplyStock = usedFromStock ? liveStock - 1 : 0;
            if (p.zone !== "industrial") {
                cur.clientsRemaining = Math.max(0, cLive.current - 1);
                cur.clientsWaveMin = cLive.currentWaveMin;
            }

            paidToWorker = activeWage;
            netOwnerTreasuryDelta = orderCashInflow - activeWage;
            cur.treasury = Math.max(0, treasury + netOwnerTreasuryDelta);

            if (!cur.workers) cur.workers = {};
            const prevOrders = Number(curWorker.orders) || 0;
            const prevClicks = Number(curWorker.clicks) || 0;
            const prevEarned = Number(curWorker.totalEarned) || 0;
            const prevProfit = Number(curWorker.profitBrought) || 0;
            const prevNetMargin = curWorker.netMarginBrought !== undefined
                ? Number(curWorker.netMarginBrought)
                : Math.max(0, prevProfit - prevEarned);
            const prevTax = Number(curWorker.taxPaidTotal) || 0;

            cur.workers[currentUser] = {
                role: curWorker.role || "Робітник зміни",
                personalWage: activeWage,
                completedCourses: gameState.completedCourses || [],
                liveStep: 0,
                orders: prevOrders + 1,
                clicks: prevClicks + ORDER_STEPS_REQUIRED,
                totalEarned: prevEarned + paidToWorker,
                profitBrought: prevProfit + txFin.grossCheck,
                netMarginBrought: prevNetMargin + netOwnerTreasuryDelta,
                taxPaidTotal: prevTax + taxPaidThisOrder,
                joinedAt: curWorker.joinedAt || Date.now(),
                lastWorkAt: Date.now()
            };
            return cur;
        });
    } catch (e) {
        paidToWorker = fin.wage;
        netOwnerTreasuryDelta = fin.afterTaxRevenue - paidToWorker;
    } finally {
        isProcessingWorkClick = false;
    }

    if (noCashInTreasury) {
        gameState.taskProgress = 0;
        renderTask();
        updateWorkButtonState();
        return showDialog(
            "У Касі підприємства недостатньо коштів!",
            `На рахунку «${p.name}» не вистачає грошей у Касі для виплати вашої ЗП (${fin.wage} 💰).

Власник (${owned.owner}) має поповнити Касу бізнесу або знизити ставку ЗП.`,
            "🏦"
        );
    }
    if (noClientsLeft) {
        gameState.taskProgress = 0;
        renderTask();
        updateWorkButtonState();
        return showDialog("Черга порожня", "Останнього клієнта / слот щойно забрав інший працівник! Зачекайте на наступну 2-хвилинну хвилю (120с).", "🚶");
    }

    if (taxPaidThisOrder > 0) depositToCityTreasury(taxPaidThisOrder);
    sfx.good();
    gameState.coins += paidToWorker;
    markLocalCoinsChanged();
    gameState.taskProgress = 0;
    triggerWorkCooldown(PRIVATE_ORDER_COOLDOWN_MS, "order");
    renderStats();
    renderEmployerBar();
    renderOwnerBusinessesHub();
    saveGame();

    const marginStr = netOwnerTreasuryDelta >= 0 ? `+${netOwnerTreasuryDelta} 💰 у касу` : `${netOwnerTreasuryDelta} 💰 з каси`;
    if (p.zone === "industrial") {
        setGameStatus(`🏭 Вироблено: ${fin.producedUnits} од. продукції (+${fin.producedWholeUnits} од. на склад збуту) | Партія: ${fin.grossCheck} 💰 | Ваша ЗП: +${paidToWorker} 💰 | Заводу: ${marginStr}`);
    } else if (p.zone === "commercial") {
        setGameStatus(`🛒 Продано x${fin.producedUnits} товарів на ${fin.grossCheck} 💰 | Податок: -${taxPaidThisOrder} 💰 | Ваша ЗП: +${paidToWorker} 💰 | Власнику: ${marginStr}`);
    } else {
        setGameStatus(`🏡 Замовлення виконано: чек ${fin.grossCheck} 💰 | Податок: -${taxPaidThisOrder} 💰 | Ваша ЗП: +${paidToWorker} 💰 | Власнику: ${marginStr}`);
    }
}

function doMunicipalStepWork() {
    if (Date.now() < workCooldownUntil) return;
    if (miniGames.isRunning()) return;
    sfx.click();
    gameState.taskActive = true;
    gameState.taskProgress = 0;
    renderTask();
    miniGames.startJanitorClean(() => {
        gameState.coins += MUNICIPAL_TASK_REWARD;
        markLocalCoinsChanged();
        gameState.taskActive = false;
        gameState.taskProgress = 0;
        triggerWorkCooldown(MUNICIPAL_ORDER_COOLDOWN_MS, "order");
        renderStats();
        renderTask();
        updateWorkButtonState();
        saveGame();
        setGameStatus(`✅ Ділянку розчищено! Отримано +${MUNICIPAL_TASK_REWARD} 💰 від міськради. Перерва 4.5с.`);
    });
    updateWorkButtonState();
    setGameStatus("🧹 Розчищаємо сміття на вулицях Ковеля...");
}

window.raiseWorkerWage = async function (plotId, workerName, mult = 1.25) {
    const owned = getOwnedPlotData(plotId);
    if (!owned || owned.owner !== currentUser) return;
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const bld = p ? getBuildingDef(p.zone, owned.building) : null;
    const wRec = getWorkerRecordOnPlot(plotId, workerName);
    const fin = calcOrderFinancials(p ? p.zone : "residential", bld, wRec.completedCourses, wRec.personalWage);

    const rawTarget = Math.max(wRec.personalWage + 3, Math.round(wRec.personalWage * mult));
    const newWage = Math.min(50000, rawTarget);

    const curTitleIdx = OWNER_ASSIGNED_TITLES.indexOf(wRec.role);
    const nextTitle = curTitleIdx >= 0 && curTitleIdx < OWNER_ASSIGNED_TITLES.length - 1
        ? OWNER_ASSIGNED_TITLES[curTitleIdx + 1]
        : (curTitleIdx === -1 ? OWNER_ASSIGNED_TITLES[1] : wRec.role);

    try {
        await update(ref(db, `plots/${plotId}/workers/${workerName}`), {
            personalWage: newWage,
            role: nextTitle,
            lastRaisedAt: Date.now()
        });
        sfx.win();
        const newMargin = fin.afterTaxRevenue - newWage;
        const mInfo = newMargin >= 0 ? `чистий плюс з замовлення: +${newMargin} 💰` : `⚠️ ЗБИТОК з замовлення: ${newMargin} 💰`;
        setGameStatus(`⬆️ ${workerName}: ЗП ${formatNumberFull(newWage)} 💰 («${nextTitle}», ${mInfo})`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.setWorkerCustomWage = async function (plotId, workerName, inputId, roleSelectId) {
    const owned = getOwnedPlotData(plotId);
    if (!owned || owned.owner !== currentUser) return;
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const bld = p ? getBuildingDef(p.zone, owned.building) : null;
    const wData = owned.workers && owned.workers[workerName] ? owned.workers[workerName] : null;
    const isBot = Boolean(wData && wData.isBot);
    const minAllowed = isBot ? getBotMinWage(bld) : 5;

    const inp = $(inputId);
    const roleSel = $(roleSelectId);
    let val = Math.floor(Number(inp?.value) || 0);
    if (isBot && val < minAllowed) {
        if (inp) inp.value = minAllowed;
        return showDialog(
            "Мінімальна державна ставка!",
            `Для працівника-бота з Державної біржі праці встановлено обов'язковий мінімум ЗП: ${formatNumberFull(minAllowed)} 💰/замовлення.
Нижче цієї суми зарплату боту поставити не можна!`,
            "🏛️"
        );
    }
    val = Math.max(minAllowed, Math.min(50000, val));
    const newRole = roleSel ? roleSel.value : getWorkerRecordOnPlot(plotId, workerName).role;

    try {
        await update(ref(db, `plots/${plotId}/workers/${workerName}`), {
            personalWage: val,
            role: newRole,
            lastRaisedAt: Date.now()
        });
        sfx.good();
        setGameStatus(`💾 Збережено для ${workerName}: посада «${newRole}», ЗП ${formatNumberFull(val)} 💰/замовлення`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.hireStateBotWorker = async function (plotId, botId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;

    if (countPlotBots(owned) >= MAX_BOT_QUOTA_PER_PLOT) {
        return showDialog(
            "Квоту вичерпано!",
            `На одному підприємстві за державною квотою може працювати максимум ${MAX_BOT_QUOTA_PER_PLOT} різноробочих ЦЗ.
Для розширення штату запросіть живих гравців — вони працюють у 6 разів швидше!`,
            "🏛️"
        );
    }

    let bot = STATE_BOT_CANDIDATES.find(b => b.id === botId) || STATE_BOT_CANDIDATES[0];
    if (owned.workers && owned.workers[bot.name]) {
        const freeBot = STATE_BOT_CANDIDATES.find(b => !owned.workers[b.name]);
        if (!freeBot) return;
        bot = freeBot;
    }
    const bld = getBuildingDef(p.zone, owned.building);
    const minWage = getBotMinWage(bld);

    try {
        await update(ref(db, `plots/${p.id}/workers/${bot.name}`), {
            isBot: true,
            botId: bot.id,
            role: bot.title,
            personalWage: minWage,
            minWage: minWage,
            completedCourses: [],
            orders: 0,
            clicks: 0,
            totalEarned: 0,
            profitBrought: 0,
            netMarginBrought: 0,
            taxPaidTotal: 0,
            joinedAt: Date.now(),
            lastWorkAt: Date.now()
        });
        sfx.win();
        renderAll();
        setGameStatus(`🏛️ Державна біржа праці: на «${p.name}» направлено бота «${bot.name}» (мін. ЗП: ${minWage} 💰, 1 замовл. / 75с).`);
        showDialog(
            "Працівника-бота найнято за квотою!",
            `🤖 ${bot.name} (${bot.title})
Підприємство: ${bld ? bld.name : p.name}

• Мінімальна держставка: ${formatNumberFull(minWage)} 💰 (нижче ставити не можна)
• Швидкість роботи: 1 замовлення кожні 75 секунд (без курсів)

💡 Порада: коли знайдете живого гравця — звільніть бота або залиште його як підстраховку!`,
            "🏛️"
        );
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

let botTickInFlight = false;
let lastBotCheckAt = 0;

async function processOwnerBotWorkers(forceImmediate = false) {
    if (!currentUser || !sharedPlots || botTickInFlight) return;
    const now = Date.now();
    if (!forceImmediate && now - lastBotCheckAt < 1500) return;
    lastBotCheckAt = now;
    botTickInFlight = true;

    let offlineTotalOrders = 0;
    let offlineTotalNet = 0;
    let offlineTotalProduced = 0;

    try {
        for (const p of MAP_PLOTS_BASE) {
            const owned = getOwnedPlotData(p.id);
            if (!owned || owned.owner !== currentUser || !owned.building || !owned.workers) continue;
            const bld = getBuildingDef(p.zone, owned.building);
            if (!bld) continue;

            const bots = Object.entries(owned.workers).filter(([, w]) => w && w.isBot);
            if (!bots.length) continue;

            for (const [botName, botData] of bots) {
                const lastWork = Number(botData.lastWorkAt) || Number(botData.joinedAt) || 0;
                if (now - lastWork < BOT_ORDER_INTERVAL_MS) continue;

                const supBotPre = getPlotSupplyState(p, owned);
                if (p.zone !== "industrial" && supBotPre.stock <= 0 && supBotPre.autoRestock && supBotPre.autoSupplierPlotId !== null) {
                    const wantU = supBotPre.autoRestockMode === "bulk25" ? Math.min(25, supBotPre.maxStock) : 5;
                    const curT = Math.max(0, Number(owned.treasury) || 0);
                    const canAfford = Math.floor(curT / Math.max(1, supBotPre.b2bUnitCost));
                    const pullU = Math.min(wantU, canAfford);
                    if (pullU > 0) {
                        const b2bPull = await pullB2BAutoSupplyFromFactory(supBotPre.autoSupplierPlotId, pullU, supBotPre.b2bUnitCost);
                        if (b2bPull.unitsBought > 0) {
                            try {
                                await runTransaction(ref(db, `plots/${p.id}`), (cur) => {
                                    if (!cur) return cur;
                                    cur.supplyStock = Math.min(supBotPre.maxStock, Math.max(0, Math.floor(Number(cur.supplyStock) || 0)) + b2bPull.unitsBought);
                                    cur.treasury = Math.max(0, (Number(cur.treasury) || 0) - b2bPull.totalCost);
                                    return cur;
                                });
                            } catch (e) {}
                        }
                    }
                }

                let txOrdersDone = 0;
                let txNetSum = 0;
                let txProdSum = 0;
                let txTaxSum = 0;

                await runTransaction(ref(db, `plots/${p.id}`), (cur) => {
                    if (!cur || !cur.workers || !cur.workers[botName]) return cur;
                    const curBot = cur.workers[botName];
                    const txNow = Date.now();
                    const prevWorkAt = Number(curBot.lastWorkAt) || Number(curBot.joinedAt) || txNow;
                    const elapsedMs = txNow - prevWorkAt;
                    if (elapsedMs < BOT_ORDER_INTERVAL_MS - 1000) return;

                    const cappedElapsed = Math.min(elapsedMs, MAX_BOT_OFFLINE_MS);
                    const possibleByTime = Math.max(1, Math.floor(cappedElapsed / BOT_ORDER_INTERVAL_MS));

                    const cLive = getPlotClientsState(p, cur);
                    const supLive = getPlotSupplyState(p, cur);
                    const minBotWage = getBotMinWage(bld);
                    const activeWage = Math.max(minBotWage, Number(curBot.personalWage) || minBotWage);

                    // Скільки клієнтів/слотів реально зайшло хвилями за час офлайну + вже було в черзі
                    const lastWaveMin = cur.clientsWaveMin !== undefined
                        ? Number(cur.clientsWaveMin)
                        : Math.floor((Number(cur.clientsLastRefillAt) || Number(cur.builtAt) || prevWorkAt) / WAVE_INTERVAL_MS);
                    const maxOfflineWaves = Math.floor(MAX_BOT_OFFLINE_MS / WAVE_INTERVAL_MS);
                    const wavesPassed = Math.max(0, Math.min(maxOfflineWaves, cLive.currentWaveMin - lastWaveMin));
                    const storedClients = cur.clientsRemaining !== undefined ? Math.max(0, Math.floor(Number(cur.clientsRemaining) || 0)) : cLive.max;
                    let clientsPool = storedClients + (wavesPassed * cLive.perWave);

                    if (p.zone !== "industrial" && clientsPool <= 0) return;
                    if (supLive.stock <= 0 && !supLive.autoRestock) return;

                    let stock = supLive.stock;
                    let treasury = Math.max(0, Number(cur.treasury) || 0);
                    let curFin = p.zone === "industrial"
                        ? (cur.finishedStock !== undefined ? Math.max(0, Math.floor(Number(cur.finishedStock) || 0)) : 24)
                        : 0;
                    const maxFin = p.zone === "industrial" ? getFinishedGoodsMaxCapacity(cur.building, cur) : 0;
                    const indUpgOut = p.zone === "industrial" ? getIndustrialUpgradeBonuses(cur).outputBonus : 0;

                    let done = 0;
                    let totalGross = 0;
                    let totalTax = 0;
                    let totalWagePaid = 0;
                    let totalNet = 0;
                    let totalProd = 0;

                    for (let i = 0; i < possibleByTime; i++) {
                        if (p.zone !== "industrial" && clientsPool <= 0) break;
                        if (stock <= 0 && !supLive.autoRestock) break;

                        if (stock <= 0 && supLive.autoRestockMode === "bulk25") {
                            const addU = Math.min(25, Math.max(0, supLive.maxStock - stock));
                            const addCost = Math.max(1, Math.round(addU * supLive.unitCost * 0.88));
                            if (addU > 0 && treasury >= addCost) {
                                treasury -= addCost;
                                stock += addU;
                            }
                        }
                        const usedFromStock = stock > 0;
                        const txFin = calcOrderFinancials(p.zone, bld, [], activeWage, usedFromStock);

                        let orderCash = 0;
                        if (p.zone === "industrial") {
                            const autoSupply = usedFromStock ? 0 : txFin.unitSupplyCost;
                            const prodUnits = (txFin.producedWholeUnits || 2) + indUpgOut;
                            let nextFin = curFin + prodUnits;
                            let autoSold = 0;
                            if (nextFin > maxFin) {
                                autoSold += (nextFin - maxFin);
                                nextFin = maxFin;
                            }
                            let availCash = treasury + (autoSold * supLive.govUnitPrice);
                            if (supLive.autoSellForWage && availCash < activeWage + autoSupply && nextFin > 0 && supLive.govUnitPrice > 0) {
                                const def = (activeWage + autoSupply) - availCash;
                                const needS = Math.min(nextFin, Math.ceil(def / supLive.govUnitPrice));
                                nextFin -= needS;
                                autoSold += needS;
                                availCash += needS * supLive.govUnitPrice;
                            }
                            if (availCash < activeWage + autoSupply) break;
                            curFin = nextFin;
                            totalProd += prodUnits;
                            orderCash = (autoSold * supLive.govUnitPrice) - autoSupply;
                        } else {
                            orderCash = usedFromStock ? Math.max(1, txFin.grossCheck - txFin.taxAmount) : txFin.afterTaxRevenue;
                            if (treasury + orderCash < activeWage) break;
                        }

                        if (usedFromStock) stock -= 1;
                        if (p.zone !== "industrial") clientsPool -= 1;
                        const netDelta = orderCash - activeWage;
                        treasury = Math.max(0, treasury + netDelta);

                        done++;
                        totalGross += txFin.grossCheck;
                        totalTax += txFin.taxAmount;
                        totalWagePaid += activeWage;
                        totalNet += netDelta;
                    }

                    if (done <= 0) return;

                    cur.supplyStock = stock;
                    if (p.zone !== "industrial") {
                        cur.clientsRemaining = storedClients > cLive.max
                            ? Math.max(0, clientsPool)
                            : Math.min(cLive.max, Math.max(0, clientsPool));
                        cur.clientsWaveMin = cLive.currentWaveMin;
                    }
                    cur.treasury = treasury;
                    if (p.zone === "industrial") {
                        cur.finishedStock = curFin;
                    }

                    const nextLastWorkAt = (done === possibleByTime && elapsedMs < MAX_BOT_OFFLINE_MS)
                        ? (prevWorkAt + done * BOT_ORDER_INTERVAL_MS)
                        : txNow;

                    cur.workers[botName] = {
                        ...curBot,
                        personalWage: activeWage,
                        minWage: minBotWage,
                        orders: (Number(curBot.orders) || 0) + done,
                        clicks: (Number(curBot.clicks) || 0) + (done * ORDER_STEPS_REQUIRED),
                        totalEarned: (Number(curBot.totalEarned) || 0) + totalWagePaid,
                        profitBrought: (Number(curBot.profitBrought) || 0) + totalGross,
                        netMarginBrought: (Number(curBot.netMarginBrought) || 0) + totalNet,
                        taxPaidTotal: (Number(curBot.taxPaidTotal) || 0) + totalTax,
                        lastWorkAt: nextLastWorkAt
                    };

                    txOrdersDone = done;
                    txNetSum = totalNet;
                    txProdSum = totalProd;
                    txTaxSum = totalTax;
                    return cur;
                });

                if (txOrdersDone > 0 && txTaxSum > 0) depositToCityTreasury(txTaxSum);
                if (txOrdersDone > 1) {
                    offlineTotalOrders += txOrdersDone;
                    offlineTotalNet += txNetSum;
                    offlineTotalProduced += txProdSum;
                }
            }
        }

        if (offlineTotalOrders > 1) {
            const netStr = offlineTotalNet >= 0 ? `+${formatNumberFull(offlineTotalNet)} 💰 у Касу` : `${formatNumberFull(offlineTotalNet)} 💰 з Каси`;
            const prodStr = offlineTotalProduced > 0 ? ` • вироблено +${offlineTotalProduced} од.` : "";
            setGameStatus(`🤖 Офлайн-звіт ботів ЦЗ: виконано ${formatNumberFull(offlineTotalOrders)} замовлень (${netStr}${prodStr})!`);
        }
    } catch (e) {
    } finally {
        botTickInFlight = false;
    }
}

window.fireWorkerFromPlot = async function (plotId, workerName) {
    const owned = getOwnedPlotData(plotId);
    if (!owned || owned.owner !== currentUser) return;
    try {
        await set(ref(db, `plots/${plotId}/workers/${workerName}`), null);
        sfx.click();
        setGameStatus(`Працівника ${workerName} звільнено з підприємства.`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};



window.buyPlotSupplies = async function (plotId, mode = "bulk25") {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку!", "🚫");
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;

    const sup = getPlotSupplyState(p, owned);
    const unitsToBuy = mode === "full" ? sup.fullUnits : sup.bulk25Units;
    const cost = mode === "full" ? sup.fullCost : sup.bulk25Cost;

    if (unitsToBuy <= 0) {
        return showDialog("Склад повний!", `На складі підприємства вже максимум сировини (${sup.stock}/${sup.maxStock} од.).`, "📦");
    }

    const treasury = Math.max(0, Number(owned.treasury) || 0);
    if (treasury + gameState.coins < cost) {
        return showDialog(
            "Недостатньо коштів на закупівлю!",
            `Для закупівлі +${unitsToBuy} од. потрібно ${formatNumberFull(cost)} 💰 (у Касі + Гаманці недостатньо монет).`,
            "💸"
        );
    }
    const fromTreasury = Math.min(treasury, cost);
    const fromWallet = cost - fromTreasury;

    try {
        if (fromWallet > 0) {
            gameState.coins -= fromWallet;
            markLocalCoinsChanged();
        }
        await update(ref(db, `plots/${p.id}`), {
            supplyStock: Math.min(sup.maxStock, sup.stock + unitsToBuy),
            treasury: treasury - fromTreasury
        });
        sfx.good();
        renderAll();
        if (fromWallet > 0) await saveGame();
        const payNote = fromWallet > 0 ? ` (${formatNumberFull(fromTreasury)} з Каси + ${formatNumberFull(fromWallet)} з Гаманця)` : ` (з Каси)`;
        setGameStatus(`📦 Закуплено +${unitsToBuy} од. на склад «${p.name}» за ${formatNumberFull(cost)} 💰${payNote}!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.setPlotAutoRestockMode = async function (plotId, mode) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;
    const validMode = (mode === "off" || mode === "retail" || mode === "bulk25") ? mode : "retail";
    try {
        await update(ref(db, `plots/${p.id}`), {
            autoRestockMode: validMode,
            autoRestock: validMode !== "off"
        });
        sfx.click();
        const labels = {
            off:    `⏸️ Автозакупівлю для «${p.name}» ВИМКНЕНО (тільки ручна закупівля).`,
            retail: `🔄 Для «${p.name}» обрано автозакупівлю «З коліс» (по 1 од. за роздрібною ціною при 0 на складі).`,
            bulk25: `📦 Для «${p.name}» обрано авто-опт «+25 од. (-12%)» (автоматично докуповує 25 од. з Каси, коли склад спорожніє!).`
        };
        setGameStatus(labels[validMode]);
    } catch (e) {}
};

window.setPlotAutoSupplier = async function (plotId, factoryPlotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;
    const nextFid = (factoryPlotId === null || factoryPlotId === undefined || factoryPlotId === "" || factoryPlotId === "city")
        ? null
        : Number(factoryPlotId);

    const updates = { autoSupplierPlotId: nextFid };
    // Якщо обрано конкретний завод, а автозакупівля була вимкнена — автоматично вмикаємо режим Авто-опт (+25 од.)
    const curSup = getPlotSupplyState(p, owned);
    if (nextFid !== null && !curSup.autoRestock) {
        updates.autoRestockMode = "bulk25";
        updates.autoRestock = true;
    }

    try {
        await update(ref(db, `plots/${p.id}`), updates);
        sfx.win();
        if (nextFid !== null) {
            const fp = MAP_PLOTS_BASE.find(x => x.id === nextFid);
            const fo = getOwnedPlotData(nextFid);
            setGameStatus(`🤝 Автозакупівлю «${p.name}» прив'язано до заводу «${fp ? fp.name : "#" + nextFid}» (${fo?.owner || "Промзона"}, знижка -28%)!`);
        } else {
            setGameStatus(`🏛️ Автозакупівлю «${p.name}» переведено на Міський опт.`);
        }
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.toggleFactoryAutoSell = async function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || p.zone !== "industrial" || !owned || owned.owner !== currentUser || !owned.building) return;
    const sup = getPlotSupplyState(p, owned);
    const nextVal = !sup.autoSellForWage;
    try {
        await update(ref(db, `plots/${p.id}`), { autoSellForWage: nextVal });
        sfx.click();
        setGameStatus(nextVal
            ? `🤖 Автопродаж на ЗП для «${p.name}» УВІМКНЕНО (завод сам продасть частину готового товару на Держзамовлення, якщо в Касі забракне на ЗП!).`
            : `⏸️ Автопродаж на ЗП для «${p.name}» ВИМКНЕНО (тримаєте всю готову продукцію на складі).`);
    } catch (e) {}
};

window.togglePlotAutoRestock = async function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;
    const sup = getPlotSupplyState(p, owned);
    const order = ["retail", "bulk25", "off"];
    const nextMode = order[(order.indexOf(sup.autoRestockMode) + 1) % order.length];
    return setPlotAutoRestockMode(plotId, nextMode);
};

// ===== B2B-БІРЖА МІЖ ГРАВЦЯМИ: ЗАКУПІВЛЯ ТОВАРІВ І МАТЕРІАЛІВ У ЗАВОДІВ ПРОМЗОНИ (-28%) ТА ДЕРЖЗАМОВЛЕННЯ (v4.6.0) =====
window.buySuppliesFromFactory = async function (buyerPlotId, factoryPlotId, mode = "bulk25") {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку!", "🚫");
    }
    const buyerPlot = MAP_PLOTS_BASE.find(x => x.id === Number(buyerPlotId));
    const buyerOwned = getOwnedPlotData(Number(buyerPlotId));
    const factoryPlot = MAP_PLOTS_BASE.find(x => x.id === Number(factoryPlotId));
    const factoryOwned = getOwnedPlotData(Number(factoryPlotId));
    if (!buyerPlot || !buyerOwned || buyerOwned.owner !== currentUser || !buyerOwned.building) return;
    if (!factoryPlot || !factoryOwned || !factoryOwned.building) {
        return showDialog("Завод недоступний", "Це промислове підприємство більше не працює.", "⚠️");
    }

    const supBuyer = getPlotSupplyState(buyerPlot, buyerOwned);
    const supFactory = getPlotSupplyState(factoryPlot, factoryOwned);
    const factoryBld = getBuildingDef("industrial", factoryOwned.building);

    const neededUnits = mode === "full" ? supBuyer.fullUnits : supBuyer.bulk25Units;
    if (neededUnits <= 0) {
        return showDialog("Ваш склад уже повний!", `На складі «${buyerPlot.name}» вже максимум запасу (${supBuyer.stock}/${supBuyer.maxStock} од.).`, "📦");
    }
    if (supFactory.finishedStock <= 0) {
        return showDialog("На заводі розкупили товар!", `На складі готової продукції «${factoryPlot.name}» зараз 0 од. Оберіть інший завод або скористайтеся резервним міським оптом нижче!`, "🏭");
    }

    const unitsToBuy = Math.min(neededUnits, supFactory.finishedStock);
    const totalCost = Math.max(1, unitsToBuy * supBuyer.b2bUnitCost);

    const buyerTreasury = Math.max(0, Number(buyerOwned.treasury) || 0);
    if (buyerTreasury + gameState.coins < totalCost) {
        return showDialog(
            "Недостатньо коштів для B2B-закупівлі!",
            `Потрібно ${formatNumberFull(totalCost)} 💰 (ціна B2B: ${supBuyer.b2bUnitCost} 💰/од., знижка -28%). У Касі + Гаманці не вистачає коштів.`,
            "💸"
        );
    }
    const fromTreasury = Math.min(buyerTreasury, totalCost);
    const fromWallet = totalCost - fromTreasury;

    const { turnoverTaxPct } = getZoneTaxRates("industrial");
    const factoryTax = Math.max(1, Math.round(totalCost * (turnoverTaxPct / 100)));
    const factoryNetGain = Math.max(1, totalCost - factoryTax);

    try {
        if (fromWallet > 0) {
            gameState.coins -= fromWallet;
            markLocalCoinsChanged();
        }
        await update(ref(db, `plots/${buyerPlot.id}`), {
            supplyStock: Math.min(supBuyer.maxStock, supBuyer.stock + unitsToBuy),
            treasury: buyerTreasury - fromTreasury
        });

        await runTransaction(ref(db, `plots/${factoryPlot.id}`), (cur) => {
            if (!cur) return cur;
            const curFin = cur.finishedStock !== undefined ? Math.max(0, Math.floor(Number(cur.finishedStock) || 0)) : 24;
            cur.finishedStock = Math.max(0, curFin - unitsToBuy);
            cur.treasury = Math.max(0, Number(cur.treasury) || 0) + factoryNetGain;
            cur.b2bSoldUnits = (Number(cur.b2bSoldUnits) || 0) + unitsToBuy;
            cur.b2bEarnedTotal = (Number(cur.b2bEarnedTotal) || 0) + factoryNetGain;
            return cur;
        });

        if (factoryTax > 0) depositToCityTreasury(factoryTax);
        sfx.win();
        renderAll();
        if (fromWallet > 0) await saveGame();
        setGameStatus(`🤝 Куплено +${unitsToBuy} од. у заводу «${factoryPlot.name}» (${factoryOwned.owner}) зі знижкою -28% за ${formatNumberFull(totalCost)} 💰!`);
        showDialog(
            "Пряма поставка з Промзони (-28%)!",
            `Ви закупили +${unitsToBuy} од. продукції для «${buyerPlot.name}» напряму у заводу:
🏭 ${factoryBld ? factoryBld.name : factoryPlot.name} (власник: ${factoryOwned.owner})

• Ваша витрата зі знижкою -28%: ${formatNumberFull(totalCost)} 💰
• Зараховано в Касу заводу (після податку): +${formatNumberFull(factoryNetGain)} 💰`,
            "🚚"
        );
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.sellFinishedGoodsToState = async function (factoryPlotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(factoryPlotId));
    const owned = getOwnedPlotData(Number(factoryPlotId));
    if (!p || p.zone !== "industrial" || !owned || owned.owner !== currentUser || !owned.building) return;

    const sup = getPlotSupplyState(p, owned);
    if (sup.finishedStock <= 0) {
        return showDialog("Склад готової продукції порожній", "Наразі на складі збуту 0 од. готової продукції. Коли робітники працюють на лінії, вони виготовляють нові партії з сировини!", "📦");
    }

    const unitsSold = sup.finishedStock;
    const payout = sup.govTotalValue;

    try {
        await runTransaction(ref(db, `plots/${p.id}`), (cur) => {
            if (!cur) return cur;
            cur.finishedStock = 0;
            cur.treasury = Math.max(0, Number(cur.treasury) || 0) + payout;
            cur.b2bSoldUnits = (Number(cur.b2bSoldUnits) || 0) + unitsSold;
            cur.b2bEarnedTotal = (Number(cur.b2bEarnedTotal) || 0) + payout;
            return cur;
        });
        sfx.win();
        renderAll();
        setGameStatus(`🏛️ Здано ${unitsSold} од. продукції на Держзамовлення! У Касу заводу «${p.name}» зараховано +${formatNumberFull(payout)} 💰!`);
        showDialog(
            "Партію здано на Держзамовлення!",
            `Ви відвантажили ${unitsSold} од. готової продукції зі складу «${p.name}» у резервний фонд Ковеля.

💰 У Касу вашого заводу зараховано: +${formatNumberFull(payout)} монет!`,
            "🏛️"
        );
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.buyPlotUpgrade = async function (plotId, upgradeId) {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку!", "🚫");
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;
    const upgList = p.zone === "industrial" ? INDUSTRIAL_UPGRADES : BUSINESS_UPGRADES;
    const upg = upgList.find(u => u.id === upgradeId);
    if (!upg) return;
    if (owned.upgrades && owned.upgrades[upgradeId]) return;
    const treasury = Math.max(0, Number(owned.treasury) || 0);
    if (treasury + gameState.coins < upg.cost) {
        return showDialog("Недостатньо монет", `Потрібно ${formatNumberFull(upg.cost)} 💰 (можна оплатити з Каси та Гаманця разом).`, "💸");
    }
    const fromTreasury = Math.min(treasury, upg.cost);
    const fromWallet = upg.cost - fromTreasury;

    try {
        if (fromWallet > 0) {
            gameState.coins -= fromWallet;
            markLocalCoinsChanged();
        }
        const patch = {
            treasury: treasury - fromTreasury,
            [`upgrades/${upgradeId}`]: true
        };
        if (p.zone !== "industrial") {
            const cState = getPlotClientsState(p, owned);
            patch.clientsRemaining = cState.current + (upg.clientBonus || 0);
            patch.clientsWaveMin = cState.currentWaveMin;
        }
        await update(ref(db, `plots/${p.id}`), patch);
        sfx.win();
        renderAll();
        if (fromWallet > 0) await saveGame();
        const payNote = fromWallet > 0 ? ` (${formatNumberFull(fromTreasury)} з Каси + ${formatNumberFull(fromWallet)} з Гаманця)` : ` (з Каси)`;
        setGameStatus(p.zone === "industrial"
            ? `✅ Модернізовано цех «${upg.name}»${payNote}! ${upg.desc}`
            : `✅ Встановлено «${upg.name}»${payNote}! Черга розширена на +${upg.clientBonus} місць назавжди!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.buyPlotAd = async function (plotId, adId) {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку!", "🚫");
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser || !owned.building) return;
    if (p.zone === "industrial") {
        return showDialog("Реклама не потрібна!", "У Промзоні немає хвиль клієнтів — заводи виготовляють продукцію напряму на склад для інших підприємств. Використовуйте «⚙️ Модернізація заводу»!", "🏭");
    }
    const campaigns = getPlotAdCampaigns(p, owned);
    const ad = campaigns.find(a => a.id === adId);
    if (!ad) return;

    const treasury = Math.max(0, Number(owned.treasury) || 0);
    if (treasury + gameState.coins < ad.cost) {
        return showDialog(
            "Недостатньо коштів на рекламу!",
            `Вартість кампанії: ${formatNumberFull(ad.cost)} 💰 (у Касі + Гаманці недостатньо монет).`,
            "💸"
        );
    }
    const fromTreasury = Math.min(treasury, ad.cost);
    const fromWallet = ad.cost - fromTreasury;

    try {
        if (fromWallet > 0) {
            gameState.coins -= fromWallet;
            markLocalCoinsChanged();
        }
        const cState = getPlotClientsState(p, owned);
        const now = Date.now();
        const newQueueTotal = cState.current + ad.instantClients;
        await update(ref(db, `plots/${p.id}`), {
            treasury: treasury - fromTreasury,
            adUntil: now + ad.durationMs,
            adMultPct: ad.multPct,
            adName: ad.name,
            clientsRemaining: newQueueTotal,
            clientsWaveMin: cState.currentWaveMin
        });
        sfx.win();
        renderAll();
        if (fromWallet > 0) await saveGame();
        setGameStatus(`📢 Запущено «${ad.name}» за ${formatNumberFull(ad.cost)} 💰! У спільну чергу додано +${ad.instantClients} клієнтів (зараз ${newQueueTotal}), потік +${ad.multPct}%!`);
        showDialog(
            "Рекламу запущено (гарантована окупність)!",
            `${ad.name}

• Оплачено: ${formatNumberFull(ad.cost)} 💰
• Миттєво додано у спільну чергу: +${ad.instantClients} клієнтів (зараз у черзі: ${newQueueTotal})
• Додатково прийде за ${ad.hours} год (+${ad.multPct}% потоку): +${ad.flowExtraClients} клієнтів
• Очікуваний виторг у Касу: +${formatNumberFull(ad.totalGain)} 💰 (чистий плюс після реклами: +${formatNumberFull(ad.netProfit)} 💰, окупність x${ad.roiMult}!)`,
            "📢"
        );
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.savePlotWage = async function (customPlotId = null, customInputId = null, applyToAll = false) {
    const pid = customPlotId !== null ? customPlotId : selectedPlotId;
    if (pid === null) return;
    const owned = getOwnedPlotData(pid);
    if (!owned || owned.owner !== currentUser) return;
    const inpEl = customInputId ? $(customInputId) : $("owner-wage-input");
    const val = Math.max(5, Math.min(50000, Math.floor(Number(inpEl?.value) || 0)));
    try {
        const updates = { wage: val };
        if (applyToAll && owned.workers) {
            const pPlot = MAP_PLOTS_BASE.find(x => x.id === pid);
            const bldDef = pPlot ? getBuildingDef(pPlot.zone, owned.building) : null;
            const minBot = getBotMinWage(bldDef);
            Object.entries(owned.workers).forEach(([wName, wObj]) => {
                updates[`workers/${wName}/personalWage`] = (wObj && wObj.isBot) ? Math.max(minBot, val) : val;
            });
        }
        await update(ref(db, `plots/${pid}`), updates);
        sfx.good();
        setGameStatus(applyToAll
            ? `✅ Всім працівникам підприємства встановлено ЗП: ${formatNumberFull(val)} 💰/замовлення!`
            : `💾 Базову ЗП для нових працівників встановлено: ${formatNumberFull(val)} 💰/замовлення`);
    } catch (e) { showDialog("Помилка", e.message, "⚠️"); }
};

window.fundPlotTreasury = async function (customPlotId = null, customInputId = null) {
    const pid = customPlotId !== null ? customPlotId : selectedPlotId;
    if (pid === null) return;
    const owned = getOwnedPlotData(pid);
    if (!owned || owned.owner !== currentUser) return;
    const inpEl = customInputId ? $(customInputId) : $("owner-fund-input");
    const val = Math.floor(Number(inpEl?.value) || 0);
    if (val <= 0) return showDialog("Введіть суму", "Вкажіть суму монет для поповнення каси підприємства.", "⚠️");
    if (gameState.coins < val) return showDialog("Недостатньо монет", `У гаманці лише ${formatNumberFull(gameState.coins)} 💰`, "💸");
    try {
        gameState.coins -= val;
        markLocalCoinsChanged();
        await runTransaction(ref(db, `plots/${pid}/treasury`), (cur) => (Number(cur) || 0) + val);
        if (inpEl) inpEl.value = "";
        sfx.good();
        renderAll(); await saveGame();
        setGameStatus(`Касу підприємства поповнено на +${formatNumberFull(val)} 💰`);
    } catch (e) { showDialog("Помилка", e.message, "⚠️"); }
};

window.withdrawPlotTreasury = async function (customPlotId = null, customInputId = null, takeAll = false) {
    const pid = customPlotId !== null ? customPlotId : selectedPlotId;
    if (pid === null) return;
    const owned = getOwnedPlotData(pid);
    if (!owned || owned.owner !== currentUser) return;
    const curTreasury = Math.max(0, Number(owned.treasury) || 0);
    if (curTreasury <= 0) return showDialog("Каса порожня", "У касі цього підприємства зараз 0 монет. Коли робітники виконують замовлення або минає година роботи, прибуток надходить сюди!", "ℹ️");
    const inpEl = customInputId ? $(customInputId) : $("owner-fund-input");
    const inputVal = Math.floor(Number(inpEl?.value) || 0);
    const takeAmt = (takeAll || inputVal <= 0) ? curTreasury : Math.min(curTreasury, inputVal);
    try {
        gameState.coins += takeAmt;
        markLocalCoinsChanged();
        await runTransaction(ref(db, `plots/${pid}/treasury`), (cur) => Math.max(0, (Number(cur) || 0) - takeAmt));
        if (inpEl) inpEl.value = "";
        sfx.win();
        renderAll(); await saveGame();
        setGameStatus(`💰 Виведено з Каси бізнесу у ваш гаманець: +${formatNumberFull(takeAmt)} 💰!`);
    } catch (e) { showDialog("Помилка", e.message, "⚠️"); }
};

window.withdrawAllPlotsTreasury = async function () {
    if (!currentUser || !sharedPlots) return;
    let totalTaken = 0;
    for (const p of MAP_PLOTS_BASE) {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === currentUser && owned.building) {
            const curT = Math.max(0, Math.floor(Number(owned.treasury) || 0));
            if (curT > 0) {
                try {
                    await set(ref(db, `plots/${p.id}/treasury`), 0);
                    totalTaken += curT;
                } catch (e) {}
            }
        }
    }
    if (totalTaken <= 0) {
        return showDialog("Каси порожні", "Наразі в касах ваших підприємств 0 💰.", "ℹ️");
    }
    gameState.coins += totalTaken;
    markLocalCoinsChanged();
    sfx.win();
    renderAll();
    await saveGame();
    setGameStatus(`💰 Ви забрали весь прибуток з усіх своїх Кас у гаманець: +${formatNumberFull(totalTaken)} 💰!`);
    showDialog("Прибуток забрано!", `Із кас усіх ваших підприємств у ваш гаманець переведено:\n\n+${formatNumberFull(totalTaken)} 💰`, "💰");
};

window.sellPlotToCity = async function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    const owned = getOwnedPlotData(Number(plotId));
    if (!p || !owned || owned.owner !== currentUser) return;
    const paidPrice = Number(owned.price) > 0 ? Number(owned.price) : calcPlotPrice(p, sharedPlots);
    const bld = getBuildingDef(p.zone, owned.building);
    const bldCost = bld ? bld.cost : 0;
    const treasuryLeft = Math.max(0, Number(owned.treasury) || 0);
    const refund = Math.floor((paidPrice + bldCost) * 0.75) + treasuryLeft;

    try {
        await set(ref(db, `plots/${p.id}`), null);
        gameState.coins += refund;
        markLocalCoinsChanged();
        if (selectedPlotId === p.id) closeMapInfo();
        sfx.win();
        renderAll();
        await saveGame();
        setGameStatus(`🏷️ Ділянку «${p.name}» продано місту за +${formatNumberFull(refund)} 💰 (податок на землю більше не стягується).`);
        showDialog("Ділянку продано місту!", `Ви продали «${p.name}» міській раді Ковеля та отримали:\n+${formatNumberFull(refund)} 💰 (75% вартості + залишок каси).\nПодаток на цю землю більше не стягується.`, "🏷️");
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.switchBankTab = function (tab) {
    activeBankTab = tab;
    $("btab-deposit").classList.toggle("active", tab === "deposit");
    $("btab-credit").classList.toggle("active", tab === "credit");
    $("bank-panel-deposit").style.display = tab === "deposit" ? "flex" : "none";
    $("bank-panel-credit").style.display = tab === "credit" ? "flex" : "none";
    renderBank();
};

window.setDepositQuickAmount = function (fraction) {
    const amt = Math.floor(gameState.coins * fraction);
    $("dep-amount-input").value = amt > 0 ? amt : "";
};

window.depositMoney = function () {
    if (isBankBlocked()) {
        return showDialog("Прострочений кредит!", "Ви не можете поповнювати депозит, поки у вас є прострочений кредит! Спочатку погасіть борг у вкладці «💳 Кредитний відділ».", "🚫");
    }
    const val = Math.floor(Number($("dep-amount-input").value) || 0);
    if (val <= 0) return showDialog("Помилка", "Введіть суму для поповнення депозиту.", "⚠️");
    if (gameState.coins < val) return showDialog("Недостатньо монет", "У гаманці лише " + formatNumberFull(gameState.coins) + " 💰", "💸");

    if (!gameState.deposit) gameState.deposit = { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 };
    if (gameState.deposit.amount === 0) gameState.deposit.lastInterestAt = Date.now();
    gameState.coins -= val;
    markLocalCoinsChanged();
    gameState.deposit.amount += val;
    $("dep-amount-input").value = "";
    sfx.good();
    renderAll(); saveGame();
    setGameStatus(`Покладено на депозит: +${formatNumberFull(val)} 💰 (ставка +0.3%/год)`);
};

window.withdrawDeposit = function (all = false) {
    if (!gameState.deposit || gameState.deposit.amount <= 0) {
        return showDialog("Депозит порожній", "На вашому депозитному рахунку немає коштів.", "ℹ️");
    }
    const val = all ? gameState.deposit.amount : Math.floor(Number($("dep-amount-input").value) || 0);
    if (val <= 0) return showDialog("Помилка", "Введіть суму для зняття або натисніть «Зняти весь депозит».", "⚠️");
    if (val > gameState.deposit.amount) return showDialog("Недостатньо на депозиті", "Доступно на депозиті: " + formatNumberFull(gameState.deposit.amount) + " 💰", "⚠️");

    gameState.deposit.amount -= val;
    gameState.coins += val;
    markLocalCoinsChanged();
    $("dep-amount-input").value = "";
    sfx.win();
    renderAll(); saveGame();
    setGameStatus(`Знято з депозиту: +${formatNumberFull(val)} 💰`);
};

function checkDepositInterest() {
    const dep = gameState.deposit;
    if (!dep || dep.amount <= 0) return;
    const now = Date.now();
    if (!dep.lastInterestAt) { dep.lastInterestAt = now; return; }
    if (isBankBlocked()) {
        dep.lastInterestAt = now;
        return;
    }
    const elapsed = now - dep.lastInterestAt;
    if (elapsed >= HOUR_MS) {
        const hours = Math.min(72, Math.floor(elapsed / HOUR_MS));
        let earnedTotal = 0;
        for (let i = 0; i < hours; i++) {
            const gain = Math.max(1, Math.floor(dep.amount * DEPOSIT_RATE_PER_HOUR));
            dep.amount += gain;
            earnedTotal += gain;
        }
        dep.totalEarned = (Number(dep.totalEarned) || 0) + earnedTotal;
        dep.lastInterestAt += hours * HOUR_MS;
        renderStats();
        if (currentPage === "bank") renderBank();
        saveGame();
        setGameStatus(`🏦 Депозит КовельБанку (+0.3%/год): нараховано +${formatNumberFull(earnedTotal)} 💰 відсотків`);
    }
}

function isBankBlocked() {
    return Boolean(gameState.credit && gameState.credit.amount > 0 && gameState.credit.overdue);
}

function getCreditLimit() {
    const jobLimit = gameState.employer === "corp"
        ? (getCurrentCorpJob().creditLimit || 15000)
        : 20000;
    const depAmt = gameState.deposit?.amount || 0;
    const balanceLimit = Math.floor((gameState.coins + depAmt) * 0.8);
    return Math.max(jobLimit, balanceLimit);
}

window.setCreditQuickAmount = function (fraction) {
    const limit = getCreditLimit();
    $("credit-amount-input").value = Math.max(100, Math.floor(limit * fraction));
};

window.setRepayQuickAmount = function (fraction) {
    const debt = gameState.credit?.amount || 0;
    const target = Math.ceil(debt * fraction);
    $("repay-amount-input").value = Math.min(gameState.coins, target);
};

window.takeCredit = async function () {
    if (gameState.credit.amount > 0) return showDialog("Кредит уже є", "Спочатку погасіть поточний борг.", "⚠️");
    const limit = getCreditLimit();
    if (limit <= 0) return showDialog("Ліміт 0", "Заробіть більше або підвищіть посаду.", "💸");

    const rawInput = Number($("credit-amount-input")?.value) || limit;
    const requested = Math.min(limit, Math.max(100, Math.floor(rawInput)));
    const totalDebt = requested + Math.max(5, Math.floor(requested * 0.05));
    const now = Date.now();

    gameState.credit = { amount: totalDebt, takenAt: now, dueAt: now + 30 * 60 * 1000, overdue: false, lastPenaltyAt: 0 };
    gameState.coins += requested;
    markLocalCoinsChanged();
    if ($("credit-amount-input")) $("credit-amount-input").value = "";
    sfx.win();
    renderAll(); saveGame();
    setGameStatus("Кредит отримано: +" + formatNumberFull(requested) + " 💰");
    showDialog("Кредит оформлено!", `Отримано в гаманець: +${formatNumberFull(requested)} 💰\nДо повернення (+5%): ${formatNumberFull(totalDebt)} 💰\nТермін: 30 хвилин`, "🏦");
};

window.repayCredit = async function (payAll = true) {
    const debt = gameState.credit.amount;
    if (debt <= 0) return;

    const inputVal = Math.floor(Number($("repay-amount-input")?.value) || 0);
    const payAmount = payAll ? debt : Math.min(debt, inputVal);

    if (payAmount <= 0) return showDialog("Введіть суму", "Вкажіть суму для часткового погашення або натисніть «Погасити повністю».", "⚠️");
    if (gameState.coins < payAmount) return showDialog("Недостатньо монет у гаманці", `Потрібно ${formatNumberFull(payAmount)} 💰.\nВи можете заробити монети на роботі або зняти кошти з депозиту чи Каси бізнесу.`, "💸");

    gameState.coins -= payAmount;
    markLocalCoinsChanged();
    gameState.credit.amount -= payAmount;
    if ($("repay-amount-input")) $("repay-amount-input").value = "";

    if (gameState.credit.amount <= 0) {
        gameState.credit = { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 };
        sfx.win();
        renderAll(); saveGame();
        setGameStatus("Кредит повністю погашено! Усі покупки розблоковано.");
        showDialog("Кредит погашено!", "Борг перед КовельБанком повністю закрито. Усі покупки знову доступні!", "✅");
    } else {
        sfx.good();
        renderAll(); saveGame();
        setGameStatus(`Сплачено ${formatNumberFull(payAmount)} 💰. Залишок боргу: ${formatNumberFull(gameState.credit.amount)} 💰`);
    }
};

function applyOverduePenaltyTick(c) {
    const penalty = Math.max(10, Math.floor(c.amount * 0.10));
    if (!gameState.deposit) gameState.deposit = { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 };
    const depAvail = Math.max(0, Number(gameState.deposit.amount) || 0);

    if (depAvail >= penalty) {
        gameState.deposit.amount -= penalty;
        setGameStatus(`⚠️ Штраф за прострочений кредит (-${formatNumberFull(penalty)} 💰) примусово списано з вашого депозиту!`);
    } else if (depAvail > 0) {
        const remainder = penalty - depAvail;
        gameState.deposit.amount = 0;
        c.amount += remainder;
        setGameStatus(`⚠️ Штраф за кредит забрав увесь депозит (-${formatNumberFull(depAvail)} 💰) та додав +${formatNumberFull(remainder)} 💰 до боргу!`);
    } else {
        c.amount += penalty;
        setGameStatus(`⚠️ Штраф за прострочений кредит: +${formatNumberFull(penalty)} 💰 до боргу (депозит порожній)!`);
    }
}

function checkCreditPenalties() {
    const c = gameState.credit;
    if (!c || c.amount <= 0) return;
    const now = Date.now();
    if (now < c.dueAt) return;

    if (!c.overdue) {
        c.overdue = true;
        c.lastPenaltyAt = now;
        applyOverduePenaltyTick(c);
        renderAll();
        saveGame();
        return;
    }

    if (now - c.lastPenaltyAt >= 5 * 60 * 1000) {
        c.lastPenaltyAt = now;
        applyOverduePenaltyTick(c);
        renderAll();
        saveGame();
    }
}

function startCreditTimer() {
    if (creditTimerInterval) clearInterval(creditTimerInterval);
    creditTimerInterval = setInterval(() => {
        checkCreditPenalties();
        checkDepositInterest();
        checkPassiveRentIncome();
        processOwnerBotWorkers();
        checkCityGovLifecycleAndUpkeep();
        const waveSec = getCurrentWaveSecLeft();
        document.querySelectorAll(".js-wave-sec").forEach(el => {
            el.textContent = waveSec + "с";
        });
        if (currentPage === "work" && activeWorkSubtab === "shift") {
            renderShiftLiveWorkersBoard();
        }
        const activeTag = document.activeElement ? document.activeElement.tagName : "";
        const isTypingInput = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";
        if (waveSec === 120 && !isTypingInput) {
            if (currentPage === "work") { renderTask(); renderOwnerBusinessesHub(); }
            if (selectedPlotId !== null) showMapInfo(selectedPlotId);
        }
        if (currentPage === "politics" && !isTypingInput) {
            const pSub = $("politics-header-sub");
            if (pSub) {
                if (cityGov.phase === "active" && cityGov.mayor) {
                    pSub.textContent = `Чинний Мер Ковеля: ${cityGov.mayor} • До кінця каденції: ${formatDuration(Math.max(0, cityGov.termEndAt - Date.now()))}`;
                } else if (cityGov.phase === "election" && cityGov.election) {
                    pSub.textContent = `🗳️ ТРИВАЮТЬ ВИБОРИ МЕРА! Залишилось: ${formatDuration(Math.max(0, cityGov.election.endsAt - Date.now()))}`;
                }
            }
        }
        if (currentPage === "bank") renderBank();
        if ($("bohdan-overlay")?.classList.contains("active")) renderBohdanWeldingSchool();
    }, 1000);
}

function renderAll() {
    renderStats();
    renderEmployerBar();
    renderTask();
    renderPrivateJobsBoard();
    renderOwnerBusinessesHub();
    renderJobsList();
    renderShop();
    renderMap();
    renderBank();
    if (currentPage === "mail") renderMailPage();
    if (currentPage === "politics") renderPoliticsPage();
    if ($("bohdan-overlay")?.classList.contains("active")) renderBohdanWeldingSchool();
    updateWorkButtonState();
}

function renderEmployerBar() {
    const nameEl = $("emp-current-name");
    const subEl = $("emp-current-sub");
    const joinCorpBtn = $("btn-join-corp");
    const resignBtn = $("btn-resign");
    if (!nameEl) return;

    if (gameState.employer === "corp") {
        const job = getCurrentCorpJob();
        nameEl.textContent = `🏢 КовельКорп — ${job.name}`;
        subEl.textContent = `Режим: ІТ Міні-ігри • Нагорода: +${formatNumberFull(job.taskReward)} 💰 за задачу`;
        joinCorpBtn.style.display = "none";
        resignBtn.style.display = "inline-block";
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        const pid = getActiveEmployerPlotId();
        const p = MAP_PLOTS_BASE.find(x => x.id === pid);
        const owned = getOwnedPlotData(pid);
        const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
        const wRec = getWorkerRecordOnPlot(pid, currentUser);
        const fin = calcOrderFinancials(p ? p.zone : "residential", bld, gameState.completedCourses, wRec.personalWage);
        nameEl.textContent = `${bld ? bld.icon + " " + bld.name : (p ? p.name : "Підприємство")} — ${wRec.role}`;
        subEl.textContent = `Власник: ${owned?.owner || "—"} • Ваша ЗП: +${formatNumberFull(wRec.personalWage)} 💰 • Чек вашого замовлення: ${fin.grossCheck} 💰 (податок -${fin.taxAmount} 💰)`;
        joinCorpBtn.style.display = "inline-block";
        resignBtn.style.display = "inline-block";
    } else {
        nameEl.textContent = `🧹 Муніципальний підробіток (Вільний працівник)`;
        subEl.textContent = hasCourse("basics")
            ? "Ви можете увійти в КовельКорп або подати резюме на підприємство гравця нижче!"
            : "Оберіть підприємство у вкладці «🏪 Вакансії» нижче або вивчіть ІТ-курс для КовельКорп!";
        joinCorpBtn.style.display = "inline-block";
        resignBtn.style.display = "none";
    }
}

function renderPrivateJobsBoard() {
    const listEl = $("private-jobs-list");
    const badgeEl = $("badge-vacancies");
    if (!listEl) return;
    const activePid = getActiveEmployerPlotId();

    const businesses = [];
    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.building) {
            const bld = getBuildingDef(p.zone, owned.building);
            if (bld) {
                const wage = Number(owned.wage) > 0 ? Number(owned.wage) : bld.defaultWage;
                const workersCount = owned.workers ? Object.keys(owned.workers).length : 0;
                businesses.push({ plot: p, owned, bld, wage, workersCount });
            }
        }
    });

    if (badgeEl) badgeEl.textContent = businesses.length;

    if (!businesses.length) {
        listEl.innerHTML = `<div class="muted" style="padding:10px;text-align:center">Поки жоден гравець не побудував магазин чи підприємство на мапі Ковеля. Купіть ділянку у вкладці «🗺️ Мапа» або пройдіть курс програмування для роботи в КовельКорп!</div>`;
        return;
    }

    businesses.sort((a, b) => b.wage - a.wage);

    let html = "";
    businesses.forEach(({ plot, owned, bld, wage, workersCount }) => {
        const isCurrent = activePid === plot.id;
        const alreadyWorksForThisOwner = getExistingEmploymentForOwner(currentUser, owned.owner);
        const hasPendingResume = Boolean(owned.applicants && owned.applicants[currentUser]);
        const fin = calcOrderFinancials(plot.zone, bld, gameState.completedCourses, wage);
        const zInfo = ZONE_INFO[plot.zone] || ZONE_INFO.residential;
        const treasury = Math.max(0, Number(owned.treasury) || 0);

        let actionBtnHtml = "";
        if (isCurrent) {
            actionBtnHtml = `<button class="btn danger" onclick="resignCurrentJob()" style="min-height:30px;min-width:85px;padding:4px 8px;font-size:11px">Звільнитись</button>`;
        } else if (alreadyWorksForThisOwner) {
            actionBtnHtml = `<span style="font-size:11px;color:#006400;font-weight:bold">👷 Вже працюєте у ${escapeHtml(owned.owner)}</span>`;
        } else if (hasPendingResume) {
            actionBtnHtml = `<button class="btn" onclick="openResumeModal(${plot.id})" style="min-height:30px;min-width:90px;padding:4px 8px;font-size:11px;color:#000080">⏳ Резюме подано</button>`;
        } else {
            actionBtnHtml = `<button class="btn default" onclick="openResumeModal(${plot.id})" style="min-height:30px;min-width:96px;padding:4px 8px;font-size:11px">📨 Подати резюме</button>`;
        }

        html += `<div class="pjob-card${isCurrent ? " active-emp" : ""}">
            <div class="pjob-info">
                <div class="pjob-title">${bld.icon} ${escapeHtml(bld.name)} — ${escapeHtml(plot.name)} <span style="font-weight:normal;font-size:11px">(${escapeHtml(zInfo.shortName)}, податок ${fin.turnoverTaxPct}%)</span></div>
                <div class="pjob-meta">Власник: <b>${escapeHtml(owned.owner)}</b> • Штат: <b>${workersCount} роб.</b> • ${plot.zone === "industrial" ? `🏭 <b>Склад продукції: ${getPlotSupplyState(plot, owned).finishedStock}/${getPlotSupplyState(plot, owned).maxFinishedStock} од.</b>` : `👥 <b>Спільна черга: ${getPlotClientsState(plot, owned).current}/${getPlotClientsState(plot, owned).max}</b> (${getPlotClientsState(plot, owned).perHour}/год)`} • У касі: <b>${formatNumberFull(treasury)} 💰</b></div>
                <div class="pjob-wage">ЗП вам: <b>+${formatNumberFull(wage)} 💰</b>/замовл. • Чек з вашими курсами (+${fin.skillBonusPct}%): <b>${fin.grossCheck} 💰</b></div>
            </div>
            <div>${actionBtnHtml}</div>
        </div>`;
    });
    listEl.innerHTML = html;
}

function buildWorkersRosterHtml(plotId, owned, bld, prefix = "map") {
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const plotZone = p ? p.zone : "residential";
    const workersMap = owned.workers || {};
    const workersArr = Object.entries(workersMap);
    const isOwner = owned.owner === currentUser;
    const baseWage = Number(owned.wage) > 0 ? Number(owned.wage) : (bld ? bld.defaultWage : 15);

    if (!workersArr.length) {
        return `<div class="muted" style="text-align:center;padding:8px;background:#f8f8f8;border:1px dashed #808080">На цьому підприємстві ще немає найманих робітників. Коли гравці подадуть резюме на Пошту або приймуть ваше запрошення за координатами — тут з'явиться їхній розрахунок прибутку!</div>`;
    }

    workersArr.sort((a, b) => (Number(b[1]?.orders) || 0) - (Number(a[1]?.orders) || 0));

    return workersArr.map(([wName, wData]) => {
        const isBot = Boolean(wData && wData.isBot);
        const minBotWage = getBotMinWage(bld);
        const pWage = isBot
            ? Math.max(minBotWage, Number(wData?.personalWage) || minBotWage)
            : (Number(wData?.personalWage) > 0 ? Number(wData.personalWage) : baseWage);
        const role = wData?.role || "Робітник зміни";
        const orders = Number(wData?.orders) || 0;
        const totalEarned = Number(wData?.totalEarned) || 0;
        const wCourses = isBot ? [] : (Array.isArray(wData?.completedCourses) ? wData.completedCourses : []);
        const supRoster = p ? getPlotSupplyState(p, owned) : { stock: 0 };
        const hasStock = supRoster.stock > 0;
        const fin = calcOrderFinancials(plotZone, bld, wCourses, pWage, hasStock);
        const netTotalBrought = wData?.netMarginBrought !== undefined
            ? Number(wData.netMarginBrought)
            : (orders * fin.ownerNetMargin);
        const lastAgo = formatTimeAgo(wData?.lastWorkAt);

        const safeId = `${prefix}_${plotId}_${wName.replace(/[^a-zA-Z0-9_]/g, "")}`;
        const roleOptions = OWNER_ASSIGNED_TITLES.map(t =>
            `<option value="${escapeHtml(t)}"${t === role ? " selected" : ""}>${escapeHtml(t)}</option>`
        ).join("");

        const isPositive = fin.ownerNetMargin >= 0;
        const marginText = isPositive
            ? `+${formatNumberFull(fin.ownerNetMargin)} 💰 у касу`
            : `${formatNumberFull(fin.ownerNetMargin)} 💰 ЗБИТОК!`;

        return `
            <div class="worker-row">
                <div class="worker-row-top">
                    <div>
                        <span class="w-name">${isBot ? "🤖" : "👷"} ${escapeHtml(wName)}</span>
                        <span class="w-role">${escapeHtml(role)}</span>
                        ${isBot ? `<span class="bot-badge">КВОТА ЦЗ • 75с/замовл. (мін. ${minBotWage} 💰)</span>` : ""}
                        <span style="font-size:10px;color:#555">(${lastAgo})</span>
                    </div>
                    <span class="w-wage-badge">ЗП робітнику: ${formatNumberFull(pWage)} 💰</span>
                </div>

                <div class="receipt-pills-row" style="margin:3px 0">
                    <span class="receipt-pill">${plotZone === "industrial" ? `🏭 Вихід: <b>${fin.producedUnits} од.</b> (<b>+${fin.grossCheck} 💰</b>)` : (plotZone === "commercial" ? `🛒 Допродаж x${fin.producedUnits}: <b>+${fin.grossCheck} 💰</b>` : `🏡 Чек: <b>+${fin.grossCheck} 💰</b> (+${fin.skillBonusPct}%)`)}</span>
                    <span class="receipt-pill supply">${fin.supplyCost > 0 ? `📦 Автозакупівля: <b>-${fin.supplyCost} 💰</b>` : `📦 Зі складу: <b>0 💰</b> (оплачено)`}</span>
                    <span class="receipt-pill tax">🏛️ Податок (${fin.turnoverTaxPct}%): <b>-${fin.taxAmount} 💰</b></span>
                    <span class="receipt-pill wage">👷 ЗП: <b>-${fin.wage} 💰</b></span>
                    <span class="receipt-pill ${isPositive ? "net-pos" : "net-neg"}">📈 Чиста маржа: ${marginText}</span>
                </div>

                <div class="w-stats">
                    <span>📦 Виконано замовлень: <b>${formatNumberFull(orders)}</b></span>
                    <span>💵 Виплачено ЗП: <b>${formatNumberFull(totalEarned)} 💰</b></span>
                    <span>🏦 Всього приніс вам чистими в Касу: <b style="color:${netTotalBrought >= 0 ? "#006400" : "#900000"}">${netTotalBrought >= 0 ? "+" : ""}${formatNumberFull(netTotalBrought)} 💰</b></span>
                </div>

                <div style="font-size:11px;margin-top:2px">
                    <b>Дипломи робітника:</b> ${renderCourseChipsHtml(wCourses, plotZone)}
                </div>

                ${isOwner ? `
                <div class="worker-owner-actions">
                    ${!isBot ? `<button class="btn success" onclick="raiseWorkerWage(${plotId}, '${escapeHtml(wName)}', 1.25)" title="Підвищити ЗП на +25% та підняти посаду">⬆️ Підвищити ЗП (+25%)</button>` : ""}
                    ${!isBot ? `<select id="role_${safeId}" class="input-field" style="max-width:130px;padding:2px 4px;font-size:11px;height:28px">${roleOptions}</select>` : `<span style="font-size:11px;color:#4b0082;font-weight:bold">Мін. ставка бота: ${minBotWage} 💰</span>`}
                    <input type="number" id="wage_${safeId}" class="input-field" value="${pWage}" min="${isBot ? minBotWage : 5}" max="50000" title="Індивідуальна ЗП">
                    <button class="btn default" onclick="setWorkerCustomWage(${plotId}, '${escapeHtml(wName)}', 'wage_${safeId}', '${isBot ? "" : "role_" + safeId}')">💾 Зберегти ЗП</button>
                    ${!isBot ? `<button class="btn" onclick="openConversationHistory('${escapeHtml(wName)}')" title="Історія переписки з працівником">💬 Чат</button>` : ""}
                    <button class="btn danger" onclick="fireWorkerFromPlot(${plotId}, '${escapeHtml(wName)}')" title="Звільнити">✕ ${isBot ? "Звільнити бота" : "Звільнити"}</button>
                </div>` : ""}
            </div>
        `;
    }).join("");
}

window.previewHubBaseWageMargin = function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    const owned = getOwnedPlotData(plotId);
    if (!p || !owned || !owned.building) return;
    const bld = getBuildingDef(p.zone, owned.building);
    const inp = $("hub_basewage_" + plotId);
    const hintEl = $("hub_wage_hint_" + plotId);
    if (!inp || !hintEl || !bld) return;
    const testWage = Math.max(1, Math.floor(Number(inp.value) || bld.defaultWage));
    const fin = calcOrderFinancials(p.zone, bld, [], testWage);
    if (fin.ownerNetMargin >= 0) {
        hintEl.innerHTML = `✅ При ЗП <b>${testWage} 💰</b> (без курсів): чек <b>${fin.grossCheck} 💰</b> − податок <b>${fin.taxAmount} 💰</b> − ЗП <b>${testWage} 💰</b> = <b style="color:#006400">ваш чистий плюс +${fin.ownerNetMargin} 💰 у касу</b> (з курсами робітника буде ще більше!)`;
    } else {
        hintEl.innerHTML = `⚠️ При ЗП <b>${testWage} 💰</b> ви будете <b style="color:#900000">В МІНУСІ на ${fin.ownerNetMargin} 💰</b> з замовлення (максимальна беззбиткова ЗП без курсів: <b>${fin.afterTaxRevenue} 💰</b>)!`;
    }
};

window.previewMapOwnerWageMargin = function () {
    if (selectedPlotId === null) return;
    const p = MAP_PLOTS_BASE.find(x => x.id === selectedPlotId);
    const owned = getOwnedPlotData(selectedPlotId);
    const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
    const inp = $("owner-wage-input");
    const hintEl = $("owner-wage-preview-hint");
    if (!inp || !hintEl || !p || !bld) return;
    const testWage = Math.max(1, Math.floor(Number(inp.value) || bld.defaultWage));
    const fin = calcOrderFinancials(p.zone, bld, [], testWage);
    if (fin.ownerNetMargin >= 0) {
        hintEl.innerHTML = `✅ Чиста маржа власника (без курсів): <b style="color:#006400">+${fin.ownerNetMargin} 💰 у касу</b> за замовлення (податок -${fin.taxAmount} 💰).`;
    } else {
        hintEl.innerHTML = `⚠️ <b style="color:#900000">ЗБИТОК ${fin.ownerNetMargin} 💰 з каси!</b> Чек після податку становить лише <b>${fin.afterTaxRevenue} 💰</b>.`;
    }
};

window.toggleBizGrowthPanel = function (plotId) {
    bizGrowthExpanded[plotId] = !bizGrowthExpanded[plotId];
    renderOwnerBusinessesHub();
};

function renderOwnerBusinessesHub() {
    const masterEl = $("owner-master-summary");
    const hubEl = $("owner-businesses-hub");
    const badgeEl = $("badge-mybiz");
    if (!hubEl) return;

    const myOwnedPlots = [];
    let totalWorkersAcrossBiz = 0;

    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === currentUser) {
            const bld = getBuildingDef(p.zone, owned.building);
            const wCount = owned.workers ? Object.keys(owned.workers).length : 0;
            totalWorkersAcrossBiz += wCount;
            myOwnedPlots.push({ plot: p, owned, bld, wCount });
        }
    });

    if (badgeEl) {
        badgeEl.textContent = totalWorkersAcrossBiz > 0 ? `${myOwnedPlots.length} (${totalWorkersAcrossBiz}👷)` : myOwnedPlots.length;
    }

    const totalTreasury = getTotalOwnerTreasury();
    const portfolio = getPlayerPortfolioHourlyBreakdown(currentUser);

    if (masterEl) {
        if (!myOwnedPlots.length) {
            masterEl.innerHTML = "";
        } else {
            masterEl.innerHTML = `
                <div class="cashbox-master-banner">
                    <div class="cashbox-master-left">
                        <span class="cashbox-master-title">🏦 ЗАГАЛЬНА КАСА ВАШИХ ПІДПРИЄМСТВ (ГОТОВА ДО ВИВЕДЕННЯ):</span>
                        <span class="cashbox-master-amount">💰 ${formatNumberFull(totalTreasury)} монет</span>
                        <span class="cashbox-master-sub">
                            Пасивний дохід будівель: <b>0 💰/год</b> (заробляють лише працівники!) • Земельний податок: <b style="color:#ff9999">-${formatNumberFull(portfolio.landTaxTotal)}/год</b>
                        </span>
                    </div>
                    <button class="btn success" onclick="withdrawAllPlotsTreasury()" ${totalTreasury <= 0 ? "disabled" : ""} style="min-height:38px;padding:6px 14px;font-size:13px;font-weight:bold">
                        💰 Забрати ВСЮ Касу в гаманець (+${formatNumberFull(totalTreasury)} 💰)
                    </button>
                </div>
            `;
        }
    }

    if (!myOwnedPlots.length) {
        selectedBizPlotId = null;
        hubEl.innerHTML = `<div class="muted" style="padding:14px;text-align:center">У вас поки немає куплених ділянок чи підприємств.<br>Перейдіть у вкладку <b>«🗺️ Мапа»</b>, купіть ділянку та збудуйте підприємство!</div>`;
        return;
    }

    if (selectedBizPlotId !== null && !myOwnedPlots.some(x => x.plot.id === selectedBizPlotId)) {
        selectedBizPlotId = null;
    }

    // Якщо 2+ бізнеси і жоден не обраний — показуємо чистий вибір бізнесу
    if (myOwnedPlots.length > 1 && selectedBizPlotId === null) {
        const tilesHtml = myOwnedPlots.map(({ plot, owned, bld, wCount }) => {
            const zInfo = ZONE_INFO[plot.zone] || ZONE_INFO.residential;
            if (!bld) {
                const calc = calcPlotHourlyTaxAndNet(plot, owned);
                return `
                    <div class="mybiz-tile empty-land" onclick="selectMyBusiness(${plot.id})">
                        <div class="mybiz-tile-head">
                            <span>⚠️ ${escapeHtml(plot.name)}</span>
                            <span style="font-size:10px;color:#900000">${escapeHtml(zInfo.shortName)}</span>
                        </div>
                        <div style="font-size:11px;color:#800000">Незабудована земля • Податок: <b>-${formatNumberFull(calc.landTax)} 💰/год</b></div>
                        <button class="btn default" style="width:100%;min-height:26px;font-size:11px">🏗️ Відкрити ділянку ➔</button>
                    </div>
                `;
            }
            const treasury = Math.max(0, Number(owned.treasury) || 0);
            const sup = getPlotSupplyState(plot, owned);
            const cs = getPlotClientsState(plot, owned);
            return `
                <div class="mybiz-tile" onclick="selectMyBusiness(${plot.id})">
                    <div>
                        <div class="mybiz-tile-head">
                            <span>${bld.icon} ${escapeHtml(bld.name)}</span>
                        </div>
                        <div style="font-size:10px;color:#444;margin-top:2px">📍 ${escapeHtml(plot.name)} • ${escapeHtml(zInfo.shortName)}</div>
                    </div>
                    <div class="mybiz-tile-stats">
                        <span>🏦 Каса: <b style="color:#006400">${formatNumberFull(treasury)} 💰</b></span>
                        <span>👷 Штат: <b>${wCount} роб.</b></span>
                        <span>${plot.zone === "industrial" ? `🏭 Продукція: <b>${sup.finishedStock}/${sup.maxFinishedStock}</b>` : `👥 Черга: <b>${cs.current}/${cs.max}</b>`}</span>
                        <span>📦 Склад: <b>${sup.stock}/${sup.maxStock}</b></span>
                    </div>
                    <button class="btn default" style="width:100%;min-height:28px;font-size:11px;font-weight:bold">📂 Зайти в керування бізнесом ➔</button>
                </div>
            `;
        }).join("");

        hubEl.innerHTML = `
            <div style="font-size:12px;font-weight:bold;color:#000080;margin:6px 0 4px 0">
                📂 Оберіть підприємство, в яке хочете зайти (${myOwnedPlots.length}):
            </div>
            <div class="mybiz-selector-grid">${tilesHtml}</div>
        `;
        return;
    }

    const activeEntry = selectedBizPlotId !== null
        ? myOwnedPlots.find(x => x.plot.id === selectedBizPlotId)
        : myOwnedPlots[0];
    const entry = activeEntry || myOwnedPlots[0];

    const navBarHtml = myOwnedPlots.length > 1 ? `
        <div class="mybiz-nav-bar">
            <button class="btn default" onclick="selectMyBusiness(null)" style="min-height:26px;min-width:auto;padding:2px 9px;font-size:11px;font-weight:bold">⬅ Усі мої бізнеси (${myOwnedPlots.length})</button>
            <div class="mybiz-quick-pills">
                ${myOwnedPlots.map(({ plot, bld }) => `
                    <button class="mybiz-qpill${plot.id === entry.plot.id ? " active" : ""}" onclick="selectMyBusiness(${plot.id})">${bld ? bld.icon : "⚠️"} ${escapeHtml(plot.name)}</button>
                `).join("")}
            </div>
        </div>
    ` : "";

    let cardHtml = "";
    try {
        const { plot, owned, bld, wCount } = entry;
        const calc = calcPlotHourlyTaxAndNet(plot, owned);
        const sup = bld ? getPlotSupplyState(plot, owned) : null;
        const cs = bld ? getPlotClientsState(plot, owned) : null;
        const baseWage = bld ? (Number(owned.wage) > 0 ? Number(owned.wage) : bld.defaultWage) : 0;
        const fin = bld ? calcOrderFinancials(plot.zone, bld, [], baseWage, sup && sup.stock > 0) : null;
        const suppliers = (bld && plot.zone !== "industrial") ? getAvailableIndustrialSuppliers(plot.zone) : [];
        const subscribers = (bld && plot.zone === "industrial") ? getAutoSupplySubscribersForFactory(plot.id) : [];
        const campaigns = bld ? getPlotAdCampaigns(plot, owned) : [];
        const workersRosterHtml = bld ? buildWorkersRosterHtml(plot.id, owned, bld, "hub") : "";

        cardHtml = renderSimpleBusinessCard({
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
            growthExpanded: Boolean(bizGrowthExpanded[plot.id])
        });
    } catch (cardErr) {
        console.error("renderSimpleBusinessCard error:", cardErr);
        cardHtml = `<div class="owner-biz-card" style="padding:12px;color:#900000">⚠️ Помилка відображення підприємства #${entry.plot.id + 1}: ${escapeHtml(cardErr.message)}</div>`;
    }

    hubEl.innerHTML = navBarHtml + cardHtml;
}

window.switchPoliticsSubtab = function (sub) {
    activePoliticsSubtab = sub;
    ["gov", "elections", "mayor", "ledger"].forEach(k => {
        const btn = $("ptab-" + k);
        const box = $("pol-sub-" + k);
        if (btn) btn.classList.toggle("active", k === sub);
        if (box) box.style.display = k === sub ? "flex" : "none";
    });
    renderPoliticsPage();
};

function getMyTotalCapital() {
    return (Number(gameState.coins) || 0) + (Number(gameState.deposit?.amount) || 0);
}

window.runForMayor = async function () {
    if (!currentUser) return;
    if (cityGov.phase === "active") {
        return showDialog("Зараз править мер!", `У Ковелі вже є чинний мер (${cityGov.mayor}). Наступні вибори відкриються після завершення каденції або при імпічменті.`, "🏛️");
    }
    const myCap = getMyTotalCapital();
    if (myCap < MAYOR_MIN_CAPITAL) {
        return showDialog(
            "Недостатньо капіталу для балотування!",
            `Щоб подати кандидатуру в мери Ковеля, потрібно мати капітал не менше ${formatNumberFull(MAYOR_MIN_CAPITAL)} 💰 (гаманець + депозит).

Ваш поточний капітал: ${formatNumberFull(myCap)} 💰.`,
            "💰"
        );
    }
    if (cityGov.lastMayor === currentUser && (Number(cityGov.consecutiveTerms) || 0) >= MAYOR_MAX_CONSECUTIVE_TERMS) {
        return showDialog(
            "Ліміт 2 терміни поспіль!",
            `Ви вже були мером Ковеля ${MAYOR_MAX_CONSECUTIVE_TERMS} рази поспіль. За статутом міста потрібно пропустити хоча б 1 каденцію, перш ніж знову балотуватись!`,
            "⚖️"
        );
    }

    const slogan = ($("election-slogan-input")?.value || "").trim().slice(0, 120) || "Низькі податки, повна казна і розвиток Ковеля!";

    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            const g = cur ? { ...createDefaultCityGov(), ...cur } : createDefaultCityGov();
            if (g.phase === "active") return;
            const now = Date.now();
            if (g.phase !== "election" || !g.election) {
                g.phase = "election";
                g.election = {
                    id: "el_" + now,
                    startedAt: now,
                    endsAt: now + ELECTION_DURATION_MS,
                    candidates: {},
                    votes: {}
                };
            }
            if (!g.election.candidates) g.election.candidates = {};
            g.election.candidates[currentUser] = {
                slogan,
                capitalAtReg: myCap,
                registeredAt: now
            };
            return g;
        });
        sfx.win();
        setGameStatus(`🗳️ Ви подали кандидатуру в Мери Ковеля! Вибори триватимуть 24 години.`);
        showDialog("Кандидатуру зареєстровано!", `Ви у списку кандидатів у Мери м. Ковель!
Ваш слоган: «${slogan}»

Голосування триває 24 години. Гравці можуть віддати 1 голос за період виборів.`, "🗳️");
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.voteForMayorCandidate = async function (candidateName) {
    if (!currentUser || cityGov.phase !== "election" || !cityGov.election) return;
    if (cityGov.election.votes && cityGov.election.votes[currentUser]) {
        return showDialog("Ви вже проголосували!", `У цьому періоді виборів ваш голос уже віддано за «${cityGov.election.votes[currentUser]}». Голосувати можна лише 1 раз за період!`, "🗳️");
    }
    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            if (!cur || cur.phase !== "election" || !cur.election) return;
            if (!cur.election.votes) cur.election.votes = {};
            if (cur.election.votes[currentUser]) return;
            if (!cur.election.candidates || !cur.election.candidates[candidateName]) return;
            cur.election.votes[currentUser] = candidateName;
            return cur;
        });
        sfx.win();
        setGameStatus(`✅ Ваш голос на виборах Мера Ковеля віддано за «${candidateName}»!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.voteImpeachMayor = async function () {
    if (!currentUser || cityGov.phase !== "active" || !cityGov.mayor) return;
    if (cityGov.mayor === currentUser) {
        return showDialog("Неможливо", "Ви не можете голосувати за власний імпічмент.", "ℹ️");
    }
    if (cityGov.impeachVotes && cityGov.impeachVotes[currentUser]) {
        return showDialog("Голос уже враховано", "Ви вже підписали петицію за імпічмент чинного мера.", "⚖️");
    }
    let impeachedNow = false;
    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            if (!cur || cur.phase !== "active" || !cur.mayor) return;
            if (!cur.impeachVotes) cur.impeachVotes = {};
            cur.impeachVotes[currentUser] = true;
            const totalVotes = Object.keys(cur.impeachVotes).length;
            if (totalVotes >= IMPEACHMENT_VOTES_REQUIRED) {
                impeachedNow = true;
                const txNow = Date.now();
                cur.lastTermReport = {
                    mayor: cur.mayor,
                    startedAt: cur.termStartAt,
                    endedAt: txNow,
                    impeached: true,
                    treasuryEnd: Math.max(0, Number(cur.treasury) || 0),
                    ...(cur.termStats || createDefaultCityGov().termStats)
                };
                cur.phase = "none";
                cur.mayor = null;
                cur.termStartAt = 0;
                cur.termEndAt = 0;
                cur.impeachVotes = {};
            }
            return cur;
        });
        if (impeachedNow) {
            await set(ref(db, "users/admin/clicker/cityPolicy"), {
                ...DEFAULT_CITY_TAX_POLICY,
                updatedAt: Date.now(),
                updatedBy: "Імпічмент мера (звичайні правила)"
            }).catch(() => {});
            sfx.win();
            showDialog("Імпічмент відбувся!", "Мера достроково відсторонено від влади! Опубліковано повний звіт його правління (включно з тим, скільки він вкрав із казни), а податки повернуто до базових.", "⚖️");
        } else {
            sfx.click();
            setGameStatus("⚖️ Ваш голос за імпічмент мера враховано!");
        }
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.saveMayorTaxPolicy = async function () {
    if (!canManageCity()) return;
    // Строгі рамки для балансу: оборот 5% – 25%, земля 0.2% – 1.5%/год
    const resTurn = Math.max(5, Math.min(25, Math.round(Number($("pol_res_turn")?.value) || 8)));
    const resLand = Math.max(0.2, Math.min(1.5, +(Number($("pol_res_land")?.value) || 0.4).toFixed(1)));
    const comTurn = Math.max(5, Math.min(25, Math.round(Number($("pol_com_turn")?.value) || 12)));
    const comLand = Math.max(0.2, Math.min(1.5, +(Number($("pol_com_land")?.value) || 0.5).toFixed(1)));
    const indTurn = Math.max(5, Math.min(25, Math.round(Number($("pol_ind_turn")?.value) || 16)));
    const indLand = Math.max(0.2, Math.min(1.5, +(Number($("pol_ind_land")?.value) || 0.6).toFixed(1)));

    const newPolicy = {
        residential: { turnoverTaxPct: resTurn, landTaxPct: resLand },
        commercial:  { turnoverTaxPct: comTurn, landTaxPct: comLand },
        industrial:  { turnoverTaxPct: indTurn, landTaxPct: indLand },
        updatedAt: Date.now(),
        updatedBy: isCurrentMayor() ? `Мер ${currentUser}` : `Адмін ${currentUser}`
    };

    try {
        await set(ref(db, "users/admin/clicker/cityPolicy"), newPolicy);
        cityTaxPolicy = newPolicy;
        sfx.win();
        renderAll();
        setGameStatus("👑 Податкові ставки міста Ковель оновлено!");
        showDialog("Податки затверджено!", `Нові ставки набули чинності:
🏡 Житлова: ${resTurn}% оборот / ${resLand}% земля
🏪 Комерція: ${comTurn}% оборот / ${comLand}% земля
🏭 Промзона: ${indTurn}% оборот / ${indLand}% земля`, "🏛️");
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};
window.saveAdminTaxPolicy = window.saveMayorTaxPolicy;

window.claimMayorOfficialSalary = async function () {
    if (!isCurrentMayor()) return;
    const now = Date.now();
    const lastClaim = Number(cityGov.lastSalaryClaimAt) || Number(cityGov.termStartAt) || now;
    const hrs = Math.floor((now - lastClaim) / HOUR_MS);
    if (hrs < 1) {
        const rem = HOUR_MS - (now - lastClaim);
        return showDialog("Зарплата ще нараховується", `Офіційна зарплата мера (${MAYOR_SALARY_PER_HOUR} 💰/год) буде доступна через ${formatDuration(rem)}.`, "💵");
    }
    const maxPay = hrs * MAYOR_SALARY_PER_HOUR;
    let paidAmt = 0;
    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            if (!cur || cur.phase !== "active" || cur.mayor !== currentUser) return;
            const avail = Math.max(0, Math.floor(Number(cur.treasury) || 0));
            const pay = Math.min(avail, maxPay);
            if (pay <= 0) return;
            paidAmt = pay;
            cur.treasury = avail - pay;
            if (cur.treasury < CITY_UPKEEP_PER_HOUR) cur.inDeficit = cur.treasury <= 0;
            cur.lastSalaryClaimAt = (Number(cur.lastSalaryClaimAt) || Number(cur.termStartAt) || now) + hrs * HOUR_MS;
            if (!cur.termStats) cur.termStats = createDefaultCityGov().termStats;
            cur.termStats.salaryPaid = (Number(cur.termStats.salaryPaid) || 0) + pay;
            return cur;
        });
        if (paidAmt <= 0) {
            return showDialog("Міська Казна порожня!", "У бюджеті Ковеля немає коштів навіть на офіційну зарплату мера.", "💸");
        }
        gameState.coins += paidAmt;
        markLocalCoinsChanged();
        sfx.win();
        renderAll();
        await saveGame();
        setGameStatus(`💵 Ви отримали офіційну зарплату мера за ${hrs} год: +${formatNumberFull(paidAmt)} 💰!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.stealFromCityTreasury = async function (takeAll = false) {
    if (!isCurrentMayor()) return;
    const curT = Math.max(0, Math.floor(Number(cityGov.treasury) || 0));
    if (curT <= 0) {
        return showDialog("Казна порожня", "У міській казні зараз 0 💰 — красти нічого!", "🕵️");
    }
    const rawInp = Math.floor(Number($("mayor-steal-input")?.value) || 0);
    const reqAmt = takeAll ? curT : Math.min(curT, rawInp);
    if (reqAmt <= 0) {
        return showDialog("Вкажіть суму", "Введіть суму, яку хочете тихо вивести з міської казни, або натисніть «Вивести все».", "🕵️");
    }

    let stolenNow = 0;
    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            if (!cur || cur.phase !== "active" || cur.mayor !== currentUser) return;
            const avail = Math.max(0, Math.floor(Number(cur.treasury) || 0));
            const take = Math.min(avail, reqAmt);
            if (take <= 0) return;
            stolenNow = take;
            cur.treasury = avail - take;
            if (cur.treasury <= 0) cur.inDeficit = true;
            if (!cur.termStats) cur.termStats = createDefaultCityGov().termStats;
            cur.termStats.stolenTotal = (Number(cur.termStats.stolenTotal) || 0) + take;
            return cur;
        });
        if (stolenNow <= 0) return;
        gameState.coins += stolenNow;
        markLocalCoinsChanged();
        if ($("mayor-steal-input")) $("mayor-steal-input").value = "";
        sfx.good();
        renderAll();
        await saveGame();
        setGameStatus(`🕵️ Ви тихо вивели +${formatNumberFull(stolenNow)} 💰 із Міської Казни у свій гаманець (правда відкриється в кінці терміну або при імпічменті)!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.mayorRezoneFreePlot = async function (plotId, targetZone) {
    if (!canManageCity()) return;
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    if (!p) return;
    if (getOwnedPlotData(p.id)) {
        return showDialog("Ділянка вже зайнята!", "Мер може змінювати спеціалізацію ТІЛЬКИ незайнятих (вільних) земельних ділянок!", "🚫");
    }
    if (p.zone === targetZone) return;
    const curT = Math.max(0, Math.floor(Number(cityGov.treasury) || 0));
    if (curT < REZONE_PLOT_COST) {
        return showDialog("Недостатньо коштів у Казні!", `Перезонування 1 вільної ділянки коштує ${formatNumberFull(REZONE_PLOT_COST)} 💰 із Міської Казни (зараз у Казні: ${formatNumberFull(curT)} 💰).`, "🏛️");
    }

    let ok = false;
    try {
        await runTransaction(ref(db, "users/admin/clicker/cityGov"), (cur) => {
            const g = cur ? { ...createDefaultCityGov(), ...cur } : createDefaultCityGov();
            const avail = Math.max(0, Math.floor(Number(g.treasury) || 0));
            if (avail < REZONE_PLOT_COST) return;
            g.treasury = avail - REZONE_PLOT_COST;
            if (!g.zoneOverrides) g.zoneOverrides = {};
            g.zoneOverrides[String(p.id)] = targetZone;
            if (!g.termStats) g.termStats = createDefaultCityGov().termStats;
            g.termStats.rezonedCount = (Number(g.termStats.rezonedCount) || 0) + 1;
            ok = true;
            return g;
        });
        if (!ok) return showDialog("Не вдалося", "У Казні не вистачило коштів на перезонування.", "⚠️");
        sfx.win();
        applyZoneOverridesToMapPlots();
        renderAll();
        if (selectedPlotId === p.id) showMapInfo(p.id);
        setGameStatus(`🗺️ Мер змінив спеціалізацію ділянки «${p.name}» на ${ZONE_INFO[targetZone].name} (-${formatNumberFull(REZONE_PLOT_COST)} 💰 з Казни)!`);
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

function renderPoliticsPage() {
    const mayorTabBtn = $("ptab-mayor");
    if (mayorTabBtn) {
        mayorTabBtn.style.display = canManageCity() ? "inline-block" : "none";
        if (!canManageCity() && activePoliticsSubtab === "mayor") {
            activePoliticsSubtab = "gov";
            ["gov", "elections", "mayor", "ledger"].forEach(k => {
                if ($("ptab-" + k)) $("ptab-" + k).classList.toggle("active", k === "gov");
                if ($("pol-sub-" + k)) $("pol-sub-" + k).style.display = k === "gov" ? "flex" : "none";
            });
        }
    }

    const headSub = $("politics-header-sub");
    if (headSub) {
        if (cityGov.phase === "active" && cityGov.mayor) {
            headSub.textContent = `Чинний Мер Ковеля: ${cityGov.mayor} • До кінця каденції: ${formatDuration(Math.max(0, cityGov.termEndAt - Date.now()))}`;
        } else if (cityGov.phase === "election" && cityGov.election) {
            headSub.textContent = `🗳️ ТРИВАЮТЬ ВИБОРИ МЕРА! Залишилось: ${formatDuration(Math.max(0, cityGov.election.endsAt - Date.now()))}`;
        } else {
            headSub.textContent = "Мера зараз немає — діють звичайні правила міста. Подайте кандидатуру (від 25 000 💰)!";
        }
    }

    // 1. Вкладка «🏛️ Казна і Податки»
    const govSumEl = $("politics-gov-summary");
    if (govSumEl) {
        const curT = Math.max(0, Math.floor(Number(cityGov.treasury) || 0));
        const inDef = Boolean(cityGov.inDeficit);
        const impeachCount = Object.keys(cityGov.impeachVotes || {}).length;
        const alreadyImpeached = Boolean(cityGov.impeachVotes && cityGov.impeachVotes[currentUser]);
        const ts = cityGov.termStats || createDefaultCityGov().termStats;

        let mayorStatusHtml = "";
        if (cityGov.phase === "active" && cityGov.mayor) {
            mayorStatusHtml = `
                <div class="gov-kpi-card mayor">
                    <span style="font-weight:bold;color:#000080">👑 ЧИННИЙ МЕР КОВЕЛЯ</span>
                    <span class="gov-kpi-val">${escapeHtml(cityGov.mayor)}</span>
                    <span>Залишилось правління: <b>${formatDuration(Math.max(0, cityGov.termEndAt - Date.now()))}</b></span>
                    <span>Зібрано податків: <b>+${formatNumberFull(ts.taxCollected)} 💰</b> • Перезонувань: <b>${ts.rezonedCount || 0}</b></span>
                    ${cityGov.mayor !== currentUser ? `
                        <button class="btn danger" onclick="voteImpeachMayor()" ${alreadyImpeached ? "disabled" : ""} style="margin-top:4px;min-height:26px;padding:2px 8px;font-size:11px">
                            ⚖️ ${alreadyImpeached ? `Голос за імпічмент подано (${impeachCount}/${IMPEACHMENT_VOTES_REQUIRED})` : `Імпічмент мера (${impeachCount}/${IMPEACHMENT_VOTES_REQUIRED})`}
                        </button>
                    ` : `<button class="btn default" onclick="switchPoliticsSubtab('mayor')" style="margin-top:4px;min-height:26px;padding:2px 8px;font-size:11px">👑 Відкрити Кабінет Мера</button>`}
                </div>
            `;
        } else if (cityGov.phase === "election" && cityGov.election) {
            const candsCnt = Object.keys(cityGov.election.candidates || {}).length;
            const votesCnt = Object.keys(cityGov.election.votes || {}).length;
            mayorStatusHtml = `
                <div class="gov-kpi-card mayor">
                    <span style="font-weight:bold;color:#000080">🗳️ ВИБОРИ МЕРА (24 ГОД)</span>
                    <span class="gov-kpi-val">${formatDuration(Math.max(0, cityGov.election.endsAt - Date.now()))}</span>
                    <span>Кандидатів: <b>${candsCnt}</b> • Проголосувало: <b>${votesCnt}</b></span>
                    <button class="btn success" onclick="switchPoliticsSubtab('elections')" style="margin-top:4px;min-height:26px;padding:2px 8px;font-size:11px">🗳️ Перейти до голосування</button>
                </div>
            `;
        } else {
            mayorStatusHtml = `
                <div class="gov-kpi-card">
                    <span style="font-weight:bold;color:#444">🏛️ СТАТУС МІСТА: БЕЗ МЕРА</span>
                    <span class="gov-kpi-val" style="font-size:14px;color:#333">Звичайні правила</span>
                    <span>Податки на базовому рівні. Будь-хто з капіталом від <b>25 000 💰</b> може балотуватись!</span>
                    <button class="btn default" onclick="switchPoliticsSubtab('elections')" style="margin-top:4px;min-height:26px;padding:2px 8px;font-size:11px">🗳️ Балотуватись у Мери</button>
                </div>
            `;
        }

        govSumEl.innerHTML = `
            <div class="gov-kpi-grid">
                <div class="gov-kpi-card ${inDef ? "deficit" : "treasury"}">
                    <span style="font-weight:bold;color:${inDef ? "#900000" : "#006400"}">🏦 МІСЬКА КАЗНА КОВЕЛЯ</span>
                    <span class="gov-kpi-val" style="color:${inDef ? "#900000" : "#006400"}">💰 ${formatNumberFull(curT)}</span>
                    <span>Забезпечення міста: <b>-${formatNumberFull(CITY_UPKEEP_PER_HOUR)} 💰/год</b></span>
                    <span>Статус: <b style="color:${inDef ? "#900000" : "#006400"}">${inDef ? "⚠️ ДЕФІЦИТ! Потік клієнтів -25%" : "✅ Місто забезпечене (100% потік)"}</b></span>
                </div>
                ${mayorStatusHtml}
            </div>
        `;
    }

    const zonesGrid = $("politics-zones-grid");
    if (zonesGrid) {
        const zonesOrder = [
            { key: "residential", cls: "res" },
            { key: "commercial",  cls: "com" },
            { key: "industrial",  cls: "ind" }
        ];
        zonesGrid.innerHTML = zonesOrder.map(({ key, cls }) => {
            const zInfo = ZONE_INFO[key];
            const rates = getZoneTaxRates(key);
            const sampleLandTax = Math.round(zInfo.basePrice * (rates.landTaxPct / 100));
            return `
                <div class="politics-card ${cls}">
                    <div class="politics-card-title">${zInfo.name}</div>
                    <div class="politics-rate-row">
                        <span>🧾 Податок з обороту:</span>
                        <span class="politics-rate-val">${rates.turnoverTaxPct}%</span>
                    </div>
                    <div class="politics-rate-row">
                        <span>🌍 Податок на землю:</span>
                        <span class="politics-rate-val">${rates.landTaxPct}% / год</span>
                    </div>
                    <div style="font-size:11px;color:#004000;margin-top:2px">
                        • База землі: <b>${formatNumberFull(zInfo.basePrice)} 💰</b> (~${formatNumberFull(sampleLandTax)}/год)
                    </div>
                </div>
            `;
        }).join("");
    }

    // Підсумковий звіт минулого мера (правда про вкрадені гроші!)
    const reportEl = $("politics-last-report-box");
    if (reportEl) {
        const rep = cityGov.lastTermReport;
        if (!rep) {
            reportEl.innerHTML = "";
        } else {
            const stolen = Math.max(0, Number(rep.stolenTotal) || 0);
            const verdict = stolen > 0
                ? `<span style="color:#900000;font-weight:bold">🕵️ РОЗКРИТО КОРУПЦІЮ: мер таємно вкрав із Казни ${formatNumberFull(stolen)} 💰!</span>`
                : `<span style="color:#006400;font-weight:bold">✅ ЧЕСНИЙ МЕР: з міської казни не вкрадено жодної монети (0 💰)!</span>`;
            reportEl.innerHTML = `
                <div class="group-box" data-label="📋 Підсумки правління минулого мера: ${escapeHtml(rep.mayor)} ${rep.impeached ? "(ЗНЯТО ІМПІЧМЕНТОМ!)" : "(2 тижні завершено)"}">
                    <div class="mayor-report-box">
                        <div>• Зібрано податків у міську казну: <b style="color:#006400">+${formatNumberFull(rep.taxCollected || 0)} 💰</b></div>
                        <div>• Витрачено на забезпечення міста (дороги/комуналка): <b>${formatNumberFull(rep.upkeepSpent || 0)} 💰</b> (годин дефіциту: <b>${rep.deficitHours || 0}</b>)</div>
                        <div>• Офіційна зарплата мера: <b>${formatNumberFull(rep.salaryPaid || 0)} 💰</b> • Перезоновано ділянок: <b>${rep.rezonedCount || 0}</b></div>
                        <div>• Залишок у казні на кінець терміну: <b>${formatNumberFull(rep.treasuryEnd || 0)} 💰</b></div>
                        <div style="border-top:1px solid #808080;padding-top:5px;margin-top:2px">${verdict}</div>
                    </div>
                </div>
            `;
        }
    }

    // 2. Вкладка «🗳️ Вибори Мера»
    const elBody = $("politics-elections-body");
    if (elBody) {
        const myCap = getMyTotalCapital();
        const blockedByTerms = cityGov.lastMayor === currentUser && (Number(cityGov.consecutiveTerms) || 0) >= MAYOR_MAX_CONSECUTIVE_TERMS;

        if (cityGov.phase === "active" && cityGov.mayor) {
            elBody.innerHTML = `
                <div class="group-box" data-label="👑 Зараз триває каденція Мера">
                    <div style="font-size:12px;line-height:1.5">
                        Чинний мер Ковеля: <b style="color:#000080">${escapeHtml(cityGov.mayor)}</b> (термін #${cityGov.consecutiveTerms || 1} з макс. 2 поспіль).<br>
                        До завершення 2-тижневої каденції: <b>${formatDuration(Math.max(0, cityGov.termEndAt - Date.now()))}</b>.<br>
                        Після завершення каденції (або дострокового імпічменту у вкладці «🏛️ Казна і Податки») розпочнуться нові 24-годинні вибори!
                    </div>
                </div>
            `;
        } else {
            const isElectionOpen = cityGov.phase === "election" && cityGov.election;
            const cands = isElectionOpen ? (cityGov.election.candidates || {}) : {};
            const votes = isElectionOpen ? (cityGov.election.votes || {}) : {};
            const myVote = votes[currentUser] || null;
            const alreadyCand = Boolean(cands[currentUser]);

            const counts = {};
            Object.keys(cands).forEach(c => { counts[c] = 0; });
            Object.values(votes).forEach(v => { if (counts[v] !== undefined) counts[v]++; });
            const candNames = Object.keys(cands).sort((a, b) => counts[b] - counts[a]);

            const candsHtml = candNames.length
                ? candNames.map(cName => {
                    const cObj = cands[cName];
                    const isMyPick = myVote === cName;
                    return `
                        <div class="election-cand-card${isMyPick ? " voted" : ""}">
                            <div>
                                <div style="font-weight:bold;color:#000080;font-size:13px">👤 ${escapeHtml(cName)} <span style="color:#006400">(${counts[cName]} голосів)</span></div>
                                <div style="font-size:11px;color:#333">«${escapeHtml(cObj?.slogan || "")}»</div>
                            </div>
                            <div>
                                ${myVote
                                    ? `<span style="font-weight:bold;color:${isMyPick ? "#006400" : "#666"};font-size:11px">${isMyPick ? "✓ Ваш голос" : "Ви вже проголосували"}</span>`
                                    : `<button class="btn success" onclick="voteForMayorCandidate('${escapeHtml(cName)}')" style="min-height:28px;padding:3px 12px;font-size:11px;font-weight:bold">🗳️ Голосувати</button>`
                                }
                            </div>
                        </div>
                    `;
                }).join("")
                : `<div class="muted" style="text-align:center;padding:12px">Поки немає жодного кандидата. Станьте першим, щоб відкрити 24-годинне голосування!</div>`;

            elBody.innerHTML = `
                <div class="group-box" data-label="✍️ Подати кандидатуру в Мери Ковеля (поріг: 25 000 💰, термін: 2 тижні)">
                    <div style="font-size:11px;color:#333;margin-bottom:6px">
                        • Ваш капітал (гаманець + депозит): <b style="color:${myCap >= MAYOR_MIN_CAPITAL ? "#006400" : "#900000"}">${formatNumberFull(myCap)} 💰</b> (потрібно мінімум <b>25 000 💰</b>).<br>
                        • Обиратись можна максимум <b>2 рази поспіль</b>. Зарплата мера: <b>${MAYOR_SALARY_PER_HOUR} 💰/год</b> із казни.
                    </div>
                    ${alreadyCand
                        ? `<div style="color:#006400;font-weight:bold;font-size:12px">✓ Ви вже зареєстровані як кандидат на цих виборах!</div>`
                        : (blockedByTerms
                            ? `<div style="color:#900000;font-weight:bold;font-size:12px">⚖️ Ви вже відбули 2 терміни поспіль і маєте пропустити ці вибори.</div>`
                            : `<div class="bank-input-wrap">
                                <input type="text" id="election-slogan-input" class="input-field" placeholder="Ваш передвиборчий слоган..." maxlength="110">
                                <button class="btn default" onclick="runForMayor()" ${myCap < MAYOR_MIN_CAPITAL ? "disabled" : ""} style="min-height:30px;padding:4px 12px;font-size:12px;font-weight:bold">🏛️ Балотуватись</button>
                               </div>`)
                    }
                </div>
                <div class="group-box" data-label="${isElectionOpen ? `🗳️ Бюлетень виборів (до кінця: ${formatDuration(Math.max(0, cityGov.election.endsAt - Date.now()))})` : "🗳️ Список кандидатів"}">
                    <div style="display:flex;flex-direction:column;gap:6px">${candsHtml}</div>
                </div>
            `;
        }
    }

    // 3. Вкладка «👑 Кабінет Мера»
    const mayorCab = $("politics-mayor-cabinet");
    if (mayorCab && canManageCity()) {
        const rRes = getZoneTaxRates("residential");
        const rCom = getZoneTaxRates("commercial");
        const rInd = getZoneTaxRates("industrial");
        const curT = Math.max(0, Math.floor(Number(cityGov.treasury) || 0));
        const now = Date.now();
        const lastSal = Number(cityGov.lastSalaryClaimAt) || Number(cityGov.termStartAt) || now;
        const readyHrs = isCurrentMayor() ? Math.floor((now - lastSal) / HOUR_MS) : 0;
        const readyPay = readyHrs * MAYOR_SALARY_PER_HOUR;

        mayorCab.innerHTML = `
            <div class="group-box" data-label="⚖️ Податкові ставки по зонах (Оборот: 5%–25% | Земля: 0.2%–1.5%/год)">
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px;font-size:11px">
                    <div style="background:#fff;padding:6px;border:1px solid #808080">
                        <b>🏡 Житлова зона:</b><br>
                        Оборот (5–25%): <input type="number" id="pol_res_turn" class="input-field" value="${rRes.turnoverTaxPct}" min="5" max="25" style="max-width:58px;padding:2px 4px"><br>
                        Земля (0.2–1.5%): <input type="number" id="pol_res_land" class="input-field" value="${rRes.landTaxPct}" step="0.1" min="0.2" max="1.5" style="max-width:58px;padding:2px 4px;margin-top:3px">
                    </div>
                    <div style="background:#fff;padding:6px;border:1px solid #808080">
                        <b>🏪 Комерційна зона:</b><br>
                        Оборот (5–25%): <input type="number" id="pol_com_turn" class="input-field" value="${rCom.turnoverTaxPct}" min="5" max="25" style="max-width:58px;padding:2px 4px"><br>
                        Земля (0.2–1.5%): <input type="number" id="pol_com_land" class="input-field" value="${rCom.landTaxPct}" step="0.1" min="0.2" max="1.5" style="max-width:58px;padding:2px 4px;margin-top:3px">
                    </div>
                    <div style="background:#fff;padding:6px;border:1px solid #808080">
                        <b>🏭 Промислова зона:</b><br>
                        Оборот (5–25%): <input type="number" id="pol_ind_turn" class="input-field" value="${rInd.turnoverTaxPct}" min="5" max="25" style="max-width:58px;padding:2px 4px"><br>
                        Земля (0.2–1.5%): <input type="number" id="pol_ind_land" class="input-field" value="${rInd.landTaxPct}" step="0.1" min="0.2" max="1.5" style="max-width:58px;padding:2px 4px;margin-top:3px">
                    </div>
                </div>
                <div class="btn-row" style="margin-top:6px">
                    <button class="btn default" onclick="saveMayorTaxPolicy()">💾 Затвердити податки по місту</button>
                </div>
            </div>

            ${isCurrentMayor() ? `
            <div class="group-box" data-label="💵 Офіційна зарплата Мера (${MAYOR_SALARY_PER_HOUR} 💰/год із Казни)">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px">
                    <span>Накопичено за <b>${readyHrs} год</b>: <b style="color:#006400">+${formatNumberFull(readyPay)} 💰</b> (у Казні: ${formatNumberFull(curT)} 💰)</span>
                    <button class="btn success" onclick="claimMayorOfficialSalary()" ${readyHrs < 1 ? "disabled" : ""} style="min-height:28px;padding:3px 12px;font-size:11px;font-weight:bold">💵 Забрати офіційну ЗП</button>
                </div>
            </div>

            <div class="group-box" data-label="🕵️ Тіньовий сейф: Таємно вкрасти з Міської Казни">
                <div class="mayor-secret-box">
                    <div>У Міській Казні зараз: <b style="color:#006400">${formatNumberFull(curT)} 💰</b>. Вже виведено вами за каденцію: <b style="color:#900000">${formatNumberFull(cityGov.termStats?.stolenTotal || 0)} 💰</b>.</div>
                    <div style="color:#555">Увага: інші гравці не бачать крадіжку одразу, але якщо Казна спорожніє — впаде забезпечення міста (-25% клієнтів) і жителі можуть запустити <b>Імпічмент</b>! У кінці терміну правда буде показана всім.</div>
                    <div class="bank-input-wrap">
                        <input type="number" id="mayor-steal-input" class="input-field" placeholder="Сума..." min="1" max="${curT}" style="max-width:110px">
                        <button class="btn danger" onclick="stealFromCityTreasury(false)" ${curT <= 0 ? "disabled" : ""} style="min-height:28px;padding:3px 10px;font-size:11px">🕵️ Вкрасти суму</button>
                        <button class="btn danger" onclick="stealFromCityTreasury(true)" ${curT <= 0 ? "disabled" : ""} style="min-height:28px;padding:3px 10px;font-size:11px;font-weight:bold">💰 Обчистити всю Казну</button>
                    </div>
                </div>
            </div>
            ` : ""}

            <div class="group-box" data-label="🗺️ Перезонування вільної землі (${formatNumberFull(REZONE_PLOT_COST)} 💰 з Казни)">
                <div style="font-size:11px;color:#333">
                    Щоб змінити спеціалізацію будь-якої <b>незайнятої</b> ділянки (Житлова ↔ Комерція ↔ Промзона), відкрийте вкладку <b>«🗺️ Мапа»</b>, натисніть на вільну ділянку та оберіть нову зону в панелі мера!
                </div>
            </div>
        `;
    }

    // 4. Вкладка «📊 Мої податки»
    const ledgerEl = $("politics-player-ledger");
    if (!ledgerEl) return;
    const myPlots = [];
    MAP_PLOTS_BASE.forEach(p => {
        const owned = getOwnedPlotData(p.id);
        if (owned && owned.owner === currentUser) {
            myPlots.push({ plot: p, owned, bld: getBuildingDef(p.zone, owned.building), calc: calcPlotHourlyTaxAndNet(p, owned) });
        }
    });

    if (!myPlots.length) {
        ledgerEl.innerHTML = `<div class="muted" style="padding:10px;text-align:center">У вас наразі немає земельних ділянок у власності, тому земельний податок з вас не стягується.</div>`;
        return;
    }

    const pf = getPlayerPortfolioHourlyBreakdown(currentUser);
    ledgerEl.innerHTML = `
        <div style="background:#fffff0;border:1px solid #808080;padding:8px;margin-bottom:8px;font-size:12px;line-height:1.5">
            <div><b>Ваші володіння:</b> ділянок <b>${pf.plotsCount}</b> (забудовано: <b>${pf.builtCount}</b>, пустих: <b>${pf.plotsCount - pf.builtCount}</b>)</div>
            <div>• Усі ваші податки автоматично поповнюють <b>Міську Казну Ковеля</b>.</div>
            <div style="border-top:1px solid #a0a0a0;margin-top:4px;padding-top:4px;font-size:13px">
                🏛️ <b>Обов'язковий земельний податок щогодини: <span style="color:#800000">-${formatNumberFull(pf.landTaxTotal)} 💰/год</span></b>
            </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:240px;overflow-y:auto">
            ${myPlots.map(({ plot, owned, bld, calc }) => {
                const zInfo = ZONE_INFO[plot.zone];
                const wCnt = owned.workers ? Object.keys(owned.workers).length : 0;
                return `
                    <div style="background:#ffffff;border:1px solid #808080;padding:6px 8px;font-size:11px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                        <div>
                            <b>#${plot.id + 1} ${escapeHtml(plot.name)}</b> (${escapeHtml(zInfo.shortName)}) —
                            ${bld ? `<b>${bld.icon} ${escapeHtml(bld.name)}</b> (👷 ${wCnt} роб.)` : `<b style="color:#900000">⚠️ Порожня земля (без будівлі!)</b>`}<br>
                            Податок на землю (${calc.landTaxPct}%): <b style="color:#800000">-${formatNumberFull(calc.landTax)} 💰/год</b> |
                            Податок зони з замовлень: <b>${calc.turnoverTaxPct}%</b>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px">
                            <span class="receipt-pill tax">Земля: -${formatNumberFull(calc.landTax)} 💰/год</span>
                            ${!bld ? `<button class="btn danger" onclick="sellPlotToCity(${plot.id})" style="min-height:24px;min-width:auto;padding:2px 6px;font-size:10px">🏷️ Продати</button>` : ""}
                        </div>
                    </div>
                `;
            }).join("")}
        </div>
    `;
}

function renderStats() {
    $("stat-coins").textContent = formatNumber(gameState.coins);
    $("stat-boost").textContent = gameState.xpBoost + "%";
    const resBoost = getWorkerZoneSkillBonusPct(gameState.completedCourses, "residential");
    const comBoost = getWorkerZoneSkillBonusPct(gameState.completedCourses, "commercial");
    const indBoost = getWorkerZoneSkillBonusPct(gameState.completedCourses, "industrial");
    if ($("stat-res-boost")) $("stat-res-boost").textContent = "+" + resBoost + "% чек";
    if ($("stat-com-boost")) $("stat-com-boost").textContent = "+" + comBoost + "% обсяг";
    if ($("stat-ind-boost")) $("stat-ind-boost").textContent = (2 * (1 + indBoost / 100)).toFixed(1) + " од./цикл";

    const incPerHour = getTotalPassiveIncomePerHour();
    const totalTreasury = getTotalOwnerTreasury();
    $("big-coins").textContent = formatNumberFull(gameState.coins);

    if ($("hud-coins")) $("hud-coins").textContent = formatNumberFull(gameState.coins);
    if ($("hud-treasury")) $("hud-treasury").textContent = formatNumberFull(totalTreasury) + " 💰";
    if ($("gta-map-wallet")) $("gta-map-wallet").textContent = formatNumberFull(gameState.coins);
    if ($("gta-map-treasury")) $("gta-map-treasury").textContent = formatNumberFull(totalTreasury);
    if ($("hud-income")) {
        $("hud-income").textContent = (incPerHour >= 0 ? "+" : "") + formatNumber(incPerHour) + "/год";
        $("hud-income").style.color = incPerHour >= 0 ? "#006400" : "#900000";
    }

    const promoteBtn = $("promote-btn");
    const xpWrap = $("career-xp-wrap");

    if (gameState.employer === "corp") {
        const job = getCurrentCorpJob();
        const nextJob = JOBS[gameState.jobIndex + 1] || null;
        $("stat-job").textContent = job.name;
        if ($("hud-job")) $("hud-job").textContent = `КовельКорп: ${job.name}`;
        $("stat-xp").textContent = formatNumber(gameState.xp);
        if (xpWrap) xpWrap.style.display = "block";

        const needed = job.xpNeeded || 1;
        const pct = job.xpNeeded === 0 ? 100 : Math.min(100, (gameState.xp / needed) * 100);
        $("xp-bar").style.width = pct + "%";
        $("xp-text").textContent = job.xpNeeded === 0 ? "Макс. рівень (CTO)" : `${formatNumber(gameState.xp)} / ${formatNumber(needed)} IT-XP`;

        const canPromoteXp = job.xpNeeded > 0 && gameState.xp >= job.xpNeeded;
        if (canPromoteXp && nextJob) {
            const reqOk = hasCourse(nextJob.reqCourse);
            promoteBtn.classList.add("show");
            promoteBtn.textContent = reqOk
                ? `⬆ Підвищитись до «${nextJob.name}»`
                : `🔒 Потрібен курс «${getCourseName(nextJob.reqCourse)}» (або дорожчий)`;
        } else {
            promoteBtn.classList.remove("show");
        }
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        const pid = getActiveEmployerPlotId();
        const wRec = getWorkerRecordOnPlot(pid, currentUser);
        $("stat-job").textContent = wRec.role;
        if ($("hud-job")) $("hud-job").textContent = `${wRec.role} (${wRec.personalWage} 💰)`;
        $("stat-xp").textContent = `${wRec.orders} зам.`;
        if (xpWrap) xpWrap.style.display = "none";
        promoteBtn.classList.remove("show");
    } else {
        $("stat-job").textContent = "Підробіток";
        if ($("hud-job")) $("hud-job").textContent = "Підробіток";
        $("stat-xp").textContent = formatNumber(gameState.xp);
        if (xpWrap) xpWrap.style.display = "none";
        promoteBtn.classList.remove("show");
    }
}

function renderTask() {
    const barEl = $("task-bar");
    const now = Date.now();
    const onCooldown = workCooldownUntil > now;
    const remMs = Math.max(0, workCooldownUntil - now);

    if (gameState.employer === "corp") {
        if (barEl) barEl.classList.remove("cooldown-bar");
        const job = getCurrentCorpJob();
        const needed = job.taskClicks;
        const prog = gameState.taskActive ? Math.floor(gameState.taskProgress) : 0;
        $("task-bar").style.width = (needed > 0 ? Math.min(100, (gameState.taskProgress / needed) * 100) : 0) + "%";
        $("task-text").textContent = prog + " / " + needed;
        $("task-reward").textContent = "Нагорода за ІТ-задачу: +" + formatNumberFull(job.taskReward) + " 💰";
        if ($("shift-steps-track")) $("shift-steps-track").style.display = "none";
        $("task-title").textContent = gameState.taskActive ? "Активна ІТ-задача (" + job.name + ")" : "КовельКорп: Задача очікує запуску";
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        const pid = getActiveEmployerPlotId();
        const p = MAP_PLOTS_BASE.find(x => x.id === pid);
        const owned = getOwnedPlotData(pid);
        const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
        const wRec = getWorkerRecordOnPlot(pid, currentUser);
        const fin = calcOrderFinancials(p ? p.zone : "residential", bld, gameState.completedCourses, wRec.personalWage);
        const step = Math.floor(gameState.taskProgress) % ORDER_STEPS_REQUIRED;

        if (onCooldown && workCooldownReason === "order") {
            if (barEl) barEl.classList.add("cooldown-bar");
            const pct = Math.min(100, ((workCooldownTotalMs - remMs) / workCooldownTotalMs) * 100);
            $("task-bar").style.width = pct + "%";
            $("task-text").textContent = (p && p.zone === "industrial") ? `⏳ Перерва між циклами: ${(remMs / 1000).toFixed(1)}с` : `⏳ Перерва між клієнтами: ${(remMs / 1000).toFixed(1)}с`;
        } else {
            if (barEl) barEl.classList.remove("cooldown-bar");
            $("task-bar").style.width = ((step / ORDER_STEPS_REQUIRED) * 100) + "%";
            $("task-text").textContent = `Етап замовлення: ${step} / ${ORDER_STEPS_REQUIRED}`;
        }
        const cs = p && owned ? getPlotClientsState(p, owned) : { current: 0, max: 0, nextClientSec: 0, workersCount: 1, perHour: 0 };
        const shortStepNames = p && p.zone === "industrial"
            ? ["1. Сировина", "2. Верстати", "3. Якість", "4. Фасування", "5. На склад"]
            : ["1. Прийом", "2. Склад", "3. Перевірка", "4. Каса", "5. Видача"];
        const trackEl = $("shift-steps-track");
        if (trackEl) {
            trackEl.style.display = "grid";
            trackEl.innerHTML = shortStepNames.map((sName, idx) => {
                const cls = idx < step ? "done" : (idx === step && !(onCooldown && workCooldownReason === "order") ? "current" : "");
                return `<div class="shift-step-chip ${cls}">${idx < step ? "✓ " : ""}${sName}</div>`;
            }).join("");
        }
        const shiftSup = p && owned ? getPlotSupplyState(p, owned) : null;
        const indOutTotal = (p && p.zone === "industrial") ? ((fin.producedWholeUnits || 2) + (shiftSup ? (shiftSup.indOutputBonus || 0) : 0)) : 0;
        $("task-reward").innerHTML = `
            <div class="task-pills-row">
                <span class="task-info-pill wage">💵 Ваша ЗП: +${formatNumberFull(wRec.personalWage)} 💰</span>
                ${p && p.zone === "industrial"
                    ? `<span class="task-info-pill queue">🏭 Склад продукції: <b>${shiftSup ? shiftSup.finishedStock : 0}/${shiftSup ? shiftSup.maxFinishedStock : 0} од.</b></span>`
                    : `<span class="task-info-pill queue">👥 Спільна черга (на ${cs.workersCount} роб.): ${cs.current}/${cs.max} ${cs.current < cs.max ? `(🌊 +${cs.perWave} за <span class="js-wave-sec">${cs.nextClientSec}с</span>)` : ""}</span>`
                }
                <span class="task-info-pill">${p && p.zone === "industrial" ? `⚙️ Вихід: <b>+${indOutTotal} од./цикл</b>` : `🛒 Чек: <b>${fin.grossCheck} 💰</b>`}</span>
            </div>
        `;
        $("task-title").textContent = `${bld ? bld.icon + " " + bld.name : "Підприємство"} (${owned?.owner || "—"}) — ${wRec.role}`;
    } else {
        const step = Math.floor(gameState.taskProgress);
        if (onCooldown && workCooldownReason === "order") {
            if (barEl) barEl.classList.add("cooldown-bar");
            const pct = Math.min(100, ((workCooldownTotalMs - remMs) / workCooldownTotalMs) * 100);
            $("task-bar").style.width = pct + "%";
            $("task-text").textContent = `⏳ Перепочинок: ${(remMs / 1000).toFixed(1)}с`;
        } else {
            if (barEl) barEl.classList.remove("cooldown-bar");
            const progPct = gameState.taskActive ? Math.min(100, (step / 6) * 100) : 0;
            $("task-bar").style.width = progPct + "%";
            $("task-text").textContent = gameState.taskActive ? `Розчищено: ${step} / 6` : "Готово до прибирання";
        }
        $("task-reward").textContent = `Оплата двірника: +${MUNICIPAL_TASK_REWARD} 💰 за ділянку (міні-гра розчищення)`;
        if ($("shift-steps-track")) $("shift-steps-track").style.display = "none";
        $("task-title").textContent = "Муніципальний підробіток — Двірник м. Ковель";
    }
    renderShiftLiveWorkersBoard();
}

window.selectLiveShiftBusiness = function (plotId) {
    sfx.click();
    selectedLiveShiftPlotId = Number(plotId);
    renderShiftLiveWorkersBoard();
};

function renderShiftLiveWorkersBoard() {
    const boardEl = $("shift-live-board");
    if (!boardEl) return;

    // Збираємо всі доступні для перегляду бізнеси: поточне місце роботи + усі власні забудовані бізнеси гравця
    const availablePlots = [];
    const seenIds = new Set();
    const empPid = getActiveEmployerPlotId();
    if (empPid !== null) {
        const ep = MAP_PLOTS_BASE.find(x => x.id === empPid);
        const eo = getOwnedPlotData(empPid);
        if (ep && eo && eo.building) {
            availablePlots.push({ plot: ep, owned: eo, bld: getBuildingDef(ep.zone, eo.building), tag: "Моя робота" });
            seenIds.add(ep.id);
        }
    }
    if (currentUser && sharedPlots) {
        MAP_PLOTS_BASE.forEach(p => {
            if (seenIds.has(p.id)) return;
            const owned = getOwnedPlotData(p.id);
            if (owned && owned.owner === currentUser && owned.building) {
                const bld = getBuildingDef(p.zone, owned.building);
                if (bld) {
                    availablePlots.push({ plot: p, owned, bld, tag: "Мій бізнес" });
                    seenIds.add(p.id);
                }
            }
        });
    }

    if (!availablePlots.length) {
        boardEl.style.display = "none";
        return;
    }

    let chosen = selectedLiveShiftPlotId !== null
        ? availablePlots.find(x => x.plot.id === selectedLiveShiftPlotId)
        : null;
    if (!chosen) {
        chosen = availablePlots[0];
        selectedLiveShiftPlotId = chosen.plot.id;
    }

    const { plot: p, owned, bld } = chosen;
    const isOwnerFallback = owned.owner === currentUser && empPid !== p.id;
    const workersEntries = Object.entries(owned.workers || {});

    const switcherHtml = availablePlots.length > 1 ? `
        <div class="mybiz-quick-pills" style="margin-bottom:3px">
            ${availablePlots.map(item => `
                <button class="mybiz-qpill${item.plot.id === p.id ? " active" : ""}" onclick="selectLiveShiftBusiness(${item.plot.id})">
                    ${item.bld.icon} ${escapeHtml(item.plot.name)}
                </button>
            `).join("")}
        </div>
    ` : "";

    const now = Date.now();
    const cs = getPlotClientsState(p, owned);
    const isInd = p.zone === "industrial";

    workersEntries.sort((a, b) => (Number(b[1]?.lastWorkAt) || 0) - (Number(a[1]?.lastWorkAt) || 0));

    const rowsHtml = workersEntries.map(([wName, wData]) => {
        const isSelf = wName === currentUser;
        const isBot = Boolean(wData && wData.isBot);
        const orders = Number(wData?.orders) || 0;
        const earned = Number(wData?.totalEarned) || 0;
        const lastWork = Number(wData?.lastWorkAt) || 0;
        const elapsedSec = Math.max(0, Math.floor((now - lastWork) / 1000));
        const liveStep = isSelf ? (Math.floor(gameState.taskProgress) % ORDER_STEPS_REQUIRED) : (Number(wData?.liveStep) || 0);
        const wCourses = isBot ? [] : (Array.isArray(wData?.completedCourses) ? wData.completedCourses : []);
        const wFin = calcOrderFinancials(p.zone, bld, wCourses, wData?.personalWage || bld.defaultWage, true);

        let statusPill = "";
        let isWorkingNow = false;
        if (isBot) {
            const supLive = getPlotSupplyState(p, owned);
            const treasuryNow = Math.max(0, Number(owned.treasury) || 0);
            const minBotW = getBotMinWage(bld);
            const activeBotWage = Math.max(minBotW, Number(wData?.personalWage) || minBotW);
            const rawRemSec = Math.ceil((BOT_ORDER_INTERVAL_MS - (now - lastWork)) / 1000);

            if (!isInd && cs.current <= 0) {
                statusPill = `<span class="live-status-pill" style="background:#fff3cd;border-color:#b85d00;color:#7a3d00">⏸️ Бот чекає клієнтів / слоти (черга 0)</span>`;
            } else if (supLive.stock <= 0 && !supLive.autoRestock) {
                statusPill = `<span class="live-status-pill" style="background:#ffe6e6;border-color:#a00000;color:#800000">⚠️ Бот стоїть: 0 на складі (автозакупівля вимкнена!)</span>`;
            } else if (p.zone === "industrial" && (treasuryNow + (supLive.autoSellForWage ? (supLive.finishedStock + 2) * supLive.govUnitPrice : 0)) < activeBotWage + (supLive.stock > 0 ? 0 : supLive.unitCost)) {
                statusPill = `<span class="live-status-pill" style="background:#ffe6e6;border-color:#a00000;color:#800000">⚠️ Бот стоїть: у Касі заводу ${formatNumberFull(treasuryNow)} 💰 (треба ≥ ${formatNumberFull(activeBotWage)} 💰 на ЗП!)</span>`;
            } else if (p.zone !== "industrial" && treasuryNow + (supLive.stock > 0 ? (wFin.grossCheck - wFin.taxAmount) : wFin.afterTaxRevenue) < activeBotWage) {
                statusPill = `<span class="live-status-pill" style="background:#ffe6e6;border-color:#a00000;color:#800000">⚠️ Бот стоїть: у Касі не вистачає на ЗП (${activeBotWage} 💰)!</span>`;
            } else if (rawRemSec <= 0) {
                statusPill = `<span class="live-status-pill working">⚙️ Бот виконує замовлення прямо зараз...</span>`;
            } else {
                statusPill = `<span class="live-status-pill bot">🤖 Авто-зміна ЦЗ: замовлення через ${rawRemSec}с</span>`;
            }
        } else if (elapsedSec < 25) {
            isWorkingNow = true;
            const stepText = liveStep > 0 ? `Виконує крок ${liveStep}/5` : `Щойно закрив замовлення!`;
            statusPill = `<span class="live-status-pill working">🟢 ПРАЦЮЄ ЗАРАЗ: ${stepText}</span>`;
        } else {
            statusPill = `<span class="live-status-pill">⚪ Перерва (${formatTimeAgo(lastWork)})</span>`;
        }

        const indLiveBonus = isInd ? getIndustrialUpgradeBonuses(owned).outputBonus : 0;
        const perOrderOutput = isInd
            ? `Вихід: <b>${(wFin.producedWholeUnits || 2) + indLiveBonus} од.</b>/цикл`
            : `Чек: <b>${wFin.grossCheck} 💰</b>`;

        return `
            <div class="shift-worker-live-row${isWorkingNow ? " active-now" : ""}">
                <div style="display:flex;flex-direction:column;gap:2px">
                    <div>
                        <b>${isBot ? "🤖" : "👷"} ${escapeHtml(wName)}${isSelf ? " (Ви)" : ""}</b>
                        <span style="color:#555;font-size:10px">• ЗП: +${formatNumberFull(wData?.personalWage || bld.defaultWage)} 💰 • ${perOrderOutput}</span>
                    </div>
                    <div>${statusPill}</div>
                </div>
                <div style="text-align:right;font-family:'Courier New',monospace">
                    <div style="font-weight:bold;color:#000080">📦 Зробив: ${formatNumberFull(orders)} зам.</div>
                    <div style="font-size:10px;color:#006400">💵 Заробив: +${formatNumberFull(earned)} 💰</div>
                </div>
            </div>
        `;
    }).join("");

    const bodyContent = rowsHtml || `<div class="muted" style="text-align:center;padding:8px;background:#fff;border:1px dashed #808080">На підприємстві «${escapeHtml(p.name)}» зараз 0 працівників. Найміть гравця або різноробочого-бота ЦЗ у вкладці «🏦 Мій бізнес і КАСА»!</div>`;
    boardEl.style.display = "flex";
    boardEl.innerHTML = `
        ${switcherHtml}
        <div class="shift-live-header">
            <span>📡 Наживо на зміні: ${bld.icon} ${escapeHtml(bld.name)} ${isOwnerFallback ? "(ваш бізнес)" : ""}</span>
            <span>${isInd ? `🏭 Склад продукції: <b>${getPlotSupplyState(p, owned).finishedStock}/${getPlotSupplyState(p, owned).maxFinishedStock} од.</b>` : `👥 Черга: ${cs.current}/${cs.max} (🌊 +${cs.perWave} за <span class="js-wave-sec">${cs.nextClientSec}с</span>)`}</span>
        </div>
        ${bodyContent}
    `;
}

// ВИМОГА 3: Кнопка паузи курсу прямо на банері навчання; коли курс на паузі — кнопка роботи ВІДКРИТА!
function updateWorkButtonState() {
    const btn = $("big-click"), label = $("big-click-label"), sub = $("big-click-sub"), emoji = $("big-click-emoji");
    const blocker = $("course-blocker"), blockerMsg = $("course-blocker-msg"), pauseBtn = $("course-pause-btn");
    if (!btn) return;

    if (hasActiveOrPausedCourse()) {
        const c = COURSES.find(x => x.id === gameState.activeCourseId);
        const cName = c ? c.name : "Курс";
        const remStr = formatDuration(getRemainingCourseMs());
        blocker.classList.add("show");

        if (gameState.coursePaused) {
            blocker.classList.add("paused-mode");
            if (blockerMsg) blockerMsg.innerHTML = `⏸️ Курс <b>«${escapeHtml(cName)}»</b> стоїть на ПАУЗІ. Ви можете вільно працювати!`;
            $("course-blocker-timer").textContent = "Залишилось довчити: " + remStr;
            if (pauseBtn) {
                pauseBtn.textContent = "▶️ Продовжити навчання з паузи";
                pauseBtn.className = "btn success";
            }
        } else {
            blocker.classList.remove("paused-mode");
            if (blockerMsg) blockerMsg.innerHTML = `📚 Зараз ви проходите курс <b>«${escapeHtml(cName)}»</b>. Щоб попрацювати — натисніть «Поставити на паузу»!`;
            $("course-blocker-timer").textContent = "Залишилось: " + remStr;
            if (pauseBtn) {
                pauseBtn.textContent = "⏸️ Поставити на паузу (піти працювати)";
                pauseBtn.className = "btn default";
            }

            miniGames.stop();
            btn.style.display = "flex";
            btn.disabled = true;
            btn.classList.remove("cooldown-active");
            if (emoji) emoji.textContent = "📚";
            label.textContent = "ТРИВАЄ НАВЧАННЯ";
            if (sub) sub.textContent = "Натисніть «Поставити на паузу» вище, якщо хочете працювати";
            return;
        }
    } else {
        blocker.classList.remove("show");
        blocker.classList.remove("paused-mode");
    }

    const now = Date.now();
    const remMs = Math.max(0, workCooldownUntil - now);
    const debtNote = isBankBlocked() ? " • ⚠️ Працюйте, щоб погасити прострочений кредит!" : "";

    if (gameState.employer === "corp") {
        btn.classList.remove("cooldown-active");
        if (miniGames.isRunning()) {
            btn.style.display = "none";
        } else {
            btn.style.display = "flex";
            btn.disabled = false;
            if (emoji) emoji.textContent = "💻";
            label.textContent = gameState.taskActive ? "ПРОДОВЖИТИ ІТ-ЗАДАЧУ" : "ПОЧАТИ ІТ-ЗАДАЧУ (МІНІ-ГРА)";
            if (sub) sub.textContent = "Виконайте інтерактивне ІТ-завдання КовельКорп" + debtNote;
        }
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        miniGames.stop();
        btn.style.display = "flex";
        const pid = getActiveEmployerPlotId();
        const wRec = getWorkerRecordOnPlot(pid, currentUser);
        const step = Math.floor(gameState.taskProgress) % ORDER_STEPS_REQUIRED;

        if (remMs > 0) {
            btn.disabled = true;
            btn.classList.add("cooldown-active");
            if (emoji) emoji.textContent = "⏳";
            if (workCooldownReason === "order") {
                const empP = MAP_PLOTS_BASE.find(x => x.id === getActiveEmployerPlotId());
                const isIndShift = Boolean(empP && empP.zone === "industrial");
                label.textContent = isIndShift
                    ? `ПЕРЕРВА МІЖ ЦИКЛАМИ (${(remMs / 1000).toFixed(1)}с)`
                    : `ПЕРЕРВА МІЖ КЛІЄНТАМИ (${(remMs / 1000).toFixed(1)}с)`;
                if (sub) sub.textContent = isIndShift ? "Партію виготовлено! Готуємо лінію до наступного циклу..." : "Замовлення закрито! Готуємо місце для наступного клієнта...";
            } else {
                label.textContent = `ВИКОНУЄТЬСЯ ДІЯ... (${(remMs / 1000).toFixed(1)}с)`;
                if (sub) sub.textContent = `Завершено крок ${step} із ${ORDER_STEPS_REQUIRED}`;
            }
        } else {
            btn.disabled = false;
            btn.classList.remove("cooldown-active");
            const pZone = MAP_PLOTS_BASE.find(x => x.id === pid)?.zone || "residential";
            const stageArr = getStageLabelsForZone(pZone);
            if (emoji) emoji.textContent = step === ORDER_STEPS_REQUIRED - 1 ? "✅" : (pZone === "industrial" ? "🏭" : "🛒");
            label.textContent = stageArr[step];
            if (sub) sub.textContent = `Після 5 кроків ви отримаєте +${formatNumberFull(wRec.personalWage)} 💰 зарплати` + debtNote;
        }
    } else {
        if (miniGames.isRunning()) {
            btn.style.display = "none";
        } else {
            btn.style.display = "flex";
            if (remMs > 0) {
                btn.disabled = true;
                btn.classList.add("cooldown-active");
                if (emoji) emoji.textContent = "⏳";
                label.textContent = `ПЕРЕПОЧИНОК ДВІРНИКА (${(remMs / 1000).toFixed(1)}с)`;
                if (sub) sub.textContent = "Готуємо наступну ділянку для прибирання...";
            } else {
                btn.disabled = false;
                btn.classList.remove("cooldown-active");
                if (emoji) emoji.textContent = "🧹";
                label.textContent = "ДВІРНИК: РОЗЧИСТИТИ ВУЛИЦЮ (МІНІ-ГРА)";
                if (sub) sub.textContent = `Приберіть сміття на ділянці • Оплата: +${MUNICIPAL_TASK_REWARD} 💰` + debtNote;
            }
        }
    }
}

function renderJobsList() {
    let html = "";
    if (gameState.employer === "corp") {
        JOBS.forEach((job, i) => {
            const isCurrent = i === gameState.jobIndex, isLocked = i > gameState.jobIndex;
            const status = isCurrent ? "← зараз" : (isLocked ? "🔒" : "✓");
            const courseOk = hasCourse(job.reqCourse);
            const courseTitle = getCourseName(job.reqCourse);
            html += `<div class="job-row${isCurrent ? " current" : ""}${isLocked ? " locked" : ""}">
                <span class="job-name">${i + 1}. ${job.name}</span>
                <span class="job-req${courseOk ? " ok" : ""}" title="Також підходить будь-який дорожчий ІТ-курс">${courseOk ? "🎓 " : "🔒 "}${escapeHtml(courseTitle)}</span>
                <span class="job-pay">+${formatNumber(job.taskReward)}</span>
                <span class="job-status">${status}</span></div>`;
        });
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        const pid = getActiveEmployerPlotId();
        const p = MAP_PLOTS_BASE.find(x => x.id === pid);
        const owned = getOwnedPlotData(pid);
        const bld = p && owned ? getBuildingDef(p.zone, owned.building) : null;
        const wRec = getWorkerRecordOnPlot(pid, currentUser);
        const fin = calcOrderFinancials(p ? p.zone : "residential", bld, gameState.completedCourses, wRec.personalWage);
        html = `
            <div style="padding:10px;line-height:1.5;font-size:12px;color:#000">
                <div style="font-weight:bold;color:#000080;font-size:13px;margin-bottom:6px">📋 Ваша особова картка на підприємстві «${escapeHtml(bld ? bld.name : "Бізнес")}»</div>
                <div>• <b>Власник підприємства:</b> ${escapeHtml(owned?.owner || "—")}</div>
                <div>• <b>Ваша посада:</b> <span style="color:#000080;font-weight:bold">${escapeHtml(wRec.role)}</span></div>
                <div>• <b>Ваша зарплата:</b> <span style="color:#006400;font-weight:bold">+${formatNumberFull(wRec.personalWage)} 💰</span> за кожне замовлення (5 дій)</div>
                <div>• <b>Чек вашого замовлення (з курсами +${fin.skillBonusPct}%):</b> <b>${fin.grossCheck} 💰</b> (податок місту: -${fin.taxAmount} 💰, чиста маржа власника в касу: <b>${fin.ownerNetMargin >= 0 ? "+" + fin.ownerNetMargin : fin.ownerNetMargin} 💰</b>)</div>
                <div>• <b>Ваші дипломи:</b> ${renderCourseChipsHtml(gameState.completedCourses, p ? p.zone : null)}</div>
                <div>• <b>Виконано замовлень вами:</b> <b>${formatNumberFull(wRec.orders)}</b></div>
            </div>
        `;
    } else {
        html = `
            <div style="padding:10px;line-height:1.5;font-size:12px;color:#000">
                <div style="margin-bottom:6px"><b>🎓 Ваші отримані дипломи та сертифікати:</b><br>${renderCourseChipsHtml(gameState.completedCourses)}</div>
                <b>Як влаштуватися на престижну роботу:</b><br>
                • <b>У бізнес гравця:</b> оберіть підприємство у вкладці «🏪 Вакансії» та натисніть <b>«📨 Подати резюме»</b> або прийміть запрошення за координатами на Пошті.<br>
                • <b>У КовельКорп:</b> пройдіть будь-який курс програмування у вкладці «🎓 Курси» (дорожчий ІТ-курс автоматично відкриває вступ і молодші звання!).
            </div>
        `;
    }
    $("jobs-list").innerHTML = html;
}

// Магазин курсів із підтримкою ПАУЗИ курсу
function renderShop() {
    const bannerEl = $("course-cat-banner");
    const overdueBlocked = isBankBlocked();
    if (bannerEl) {
        if (overdueBlocked) {
            bannerEl.innerHTML = `🚫 <span style="color:#800000">У вас прострочений кредит! Купівля курсів тимчасово заблокована — заробляйте монети на роботі та погасіть борг у вкладці «🏦 Банк».</span>`;
        } else if (activeCourseCategory === "it") {
            bannerEl.innerHTML = `💻 <b>Курси програмування (IT — КовельКорп):</b> Вивчаються <b>строго по черзі</b> — від «Основи програмування» (800 💰) до «Архітектура високих навантажень» (90 000 💰).`;
        } else if (activeCourseCategory === "residential") {
            const myRes = getWorkerZoneSkillBonusPct(gameState.completedCourses, "residential");
            bannerEl.innerHTML = `🏡 <b>Курси Житлової зони (450 – 9 500 💰):</b> У житлових кварталах клієнтів небагато, але кожне замовлення дороге! Ці курси підвищують <b>середній чек замовлення за якість майстерності</b>. Ваш бонус чека: <span style="color:#006400">+${myRes}%</span>.`;
        } else if (activeCourseCategory === "commercial") {
            const myCom = getWorkerZoneSkillBonusPct(gameState.completedCourses, "commercial");
            bannerEl.innerHTML = `🏪 <b>Курси Комерційної зони (550 – 12 000 💰):</b> У комерції базовий чек менший, зате великий потік людей! Ці курси вчать <b>продавати більше товарів в одні руки (допродаж x${(1 + myCom / 100).toFixed(2)})</b> і додатково прискорюють притік покупців у магазин!`;
        } else {
            const myInd = getWorkerZoneSkillBonusPct(gameState.completedCourses, "industrial");
            const outUnits = (2 * (1 + myInd / 100)).toFixed(1);
            bannerEl.innerHTML = `🏭 <b>Курси Промислової зони (650 – 15 000 💰):</b> На заводах немає вуличних клієнтів — ви виробляєте продукцію з сировини! Курси Промзони <b>збільшують кількість виготовленої продукції за зміну</b>: зараз ви робите <span style="color:#006400"><b>${outUnits} од. продукції</b></span> (базово 2.0 од., максимум 4.0 од.) з 1 од. сировини!`;
        }
    }

    const filtered = COURSES.filter(c => c.category === activeCourseCategory);
    let html = "";
    filtered.forEach(c => {
        const done = gameState.completedCourses.includes(c.id);
        const missingPrevIt = (!done && c.category === "it") ? getMissingPreviousItCourse(c.id) : null;
        const active = gameState.activeCourseId === c.id;
        const can = !done && !active && !missingPrevIt && !gameState.activeCourseId && !overdueBlocked && gameState.coins >= c.price;

        let badgeLabel = "";
        if (c.category === "it") {
            badgeLabel = `+${c.boost}% IT-XP`;
        } else if (c.category === "residential") {
            badgeLabel = `+${c.zoneBoost}% до чека (Жила)`;
        } else if (c.category === "commercial") {
            badgeLabel = `+${c.zoneBoost}% допродаж, +${c.flowBonus || 4} місць черги`;
        } else {
            badgeLabel = `+${c.zoneBoost}% вихід продукції (Пром)`;
        }

        const durMin = Math.round(c.durationMs / 60000);
        const durText = durMin >= 60 ? `${(durMin / 60).toFixed(durMin % 60 === 0 ? 0 : 1)} год` : `${durMin} хв`;

        let status = "";
        if (done) {
            status = `<span style="color:#006400;font-weight:bold">✓ Диплом отримано (${badgeLabel})</span>`;
        } else if (active) {
            const remStr = formatDuration(getRemainingCourseMs());
            if (gameState.coursePaused) {
                status = `
                    <span class="course-timer" style="color:#004080;margin-right:6px">⏸️ На паузі (залишилось: ${remStr})</span>
                    <button class="btn success" onclick="toggleCoursePause()" style="min-height:28px;padding:3px 10px;font-size:11px">▶️ Продовжити</button>
                `;
            } else {
                status = `
                    <span class="course-timer" style="margin-right:6px">⏳ Навчання: ${remStr}</span>
                    <button class="btn" onclick="toggleCoursePause()" style="min-height:28px;padding:3px 10px;font-size:11px">⏸️ Пауза</button>
                `;
            }
        } else if (missingPrevIt) {
            status = `<button class="btn" disabled title="Спочатку пройдіть попередній курс: ${escapeHtml(missingPrevIt.name)}">🔒 Спочатку: «${escapeHtml(missingPrevIt.name)}»</button>`;
        } else {
            const btnText = overdueBlocked ? `🚫 Борг у банку` : `Вивчити (${formatNumberFull(c.price)} 💰)`;
            status = `<button class="btn default" ${can ? "" : "disabled"} onclick="buyCourse('${c.id}')">${btnText}</button>`;
        }

        html += `<div class="shop-item${done ? " completed" : ""}${active ? " active-course" : ""}">
            <div class="shop-item-header"><span class="shop-item-name">🎓 ${escapeHtml(c.name)}</span><span class="shop-item-boost">${badgeLabel}</span></div>
            <div class="shop-item-info">Тривалість: ${durText} • Ціна: <b>${formatNumberFull(c.price)} 💰</b><br>${escapeHtml(c.desc || "")}</div>
            <div class="shop-item-actions">${status}</div></div>`;
    });
    $("shop-list").innerHTML = html;
}

function initKovelMap() {
    if (leafletMap || typeof L === "undefined") return;
    const container = $("kovel-leaflet-map");
    if (!container) return;

    leafletMap = L.map(container, {
        center: KOVEL_CENTER,
        zoom: 13,
        minZoom: 13,
        maxZoom: 17,
        maxBounds: KOVEL_BOUNDS,
        maxBoundsViscosity: 1.0,
        attributionControl: false
    });

    const bldPane = leafletMap.createPane("kovelBuildingsPane");
    bldPane.style.zIndex = 680;

    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 18
    }).addTo(leafletMap);

    leafletPlotLayer = L.layerGroup().addTo(leafletMap);
    leafletBldLayer = L.layerGroup().addTo(leafletMap);

    leafletMap.on("zoomend", () => {
        renderMap();
    });
}

window.centerKovelMap = function () {
    if (leafletMap) leafletMap.setView(KOVEL_CENTER, 13);
};

window.zoomKovelMap = function (delta) {
    if (!leafletMap) return;
    const z = leafletMap.getZoom() || 13;
    leafletMap.setZoom(Math.max(13, Math.min(17, z + delta)));
};

window.focusBohdanHouse = function () {
    const b = MAP_BUILDINGS.find(x => x.id === "bohdan");
    if (leafletMap && b) {
        leafletMap.setView([b.lat, b.lng], 17);
    }
    openBohdanModal();
};

window.setZoneFilter = function (zone) {
    currentZoneFilter = zone;
    ["all", "residential", "commercial", "industrial", "mine", "city"].forEach(z => {
        const el = $("zfilter-" + z);
        if (el) el.classList.toggle("active", z === zone);
    });
    renderMap();
};

window.focusPlotFromSidebar = function (plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === Number(plotId));
    if (!p) return;
    selectedPlotId = p.id;
    if (leafletMap) {
        leafletMap.setView([p.lat, p.lng], Math.max(15, leafletMap.getZoom() || 15));
    }
    renderMap();
    showMapInfo(p.id);
};

window.focusBuildingFromSidebar = function (bldId) {
    const b = MAP_BUILDINGS.find(x => x.id === bldId);
    if (!b) return;
    if (leafletMap) {
        leafletMap.setView([b.lat, b.lng], b.secretZoom ? 17 : 15);
    }
    clickBuilding(b.id);
};

function renderGtaMapSidebar() {
    const listEl = $("gta-loc-list");
    const titleEl = $("gta-sidebar-title");
    const subEl = $("gta-loc-subhead");
    const cntEl = $("gta-loc-counter");
    if (!listEl) return;

    if ($("gta-map-wallet")) $("gta-map-wallet").textContent = formatNumberFull(gameState.coins);
    if ($("gta-map-treasury")) $("gta-map-treasury").textContent = formatNumberFull(getTotalOwnerTreasury());

    const titles = {
        all:         ["КАРТА КОВЕЛЯ", "❖ УСІ ДІЛЯНКИ"],
        residential: ["ЖИТЛОВА ЗОНА", "❖ ЖИТЛОВІ КВАРТАЛИ"],
        commercial:  ["КОМЕРЦІЯ", "❖ ТОРГОВІ ТОЧКИ"],
        industrial:  ["ПРОМЗОНА", "❖ ЗАВОДИ ТА ЦЕХИ"],
        mine:        ["МОЇ ВОЛОДІННЯ", "❖ ВАШІ ДІЛЯНКИ"],
        city:        ["ОБ'ЄКТИ МІСТА", "❖ БАНК ТА КОРПОРАЦІЯ"]
    };
    const [headTxt, subTxt] = titles[currentZoneFilter] || titles.all;
    if (titleEl) titleEl.textContent = headTxt;
    if (subEl) subEl.textContent = subTxt;

    if (currentZoneFilter === "city") {
        const visibleBlds = MAP_BUILDINGS.filter(b => !b.secretZoom);
        listEl.innerHTML = visibleBlds.map(b => `
            <div class="gta-loc-item" onclick="focusBuildingFromSidebar('${b.id}')">
                <span class="gta-loc-icon">${b.icon}</span>
                <div class="gta-loc-text">
                    <span class="gta-loc-name">${escapeHtml(b.name)}</span>
                    <span class="gta-loc-meta">${escapeHtml(b.sub)}</span>
                </div>
            </div>
        `).join("") + `
            <div style="padding:8px 6px;font-size:10px;color:#8fa0bc;line-height:1.4">
                🔍 Підказка: наблизьте карту на максимум (зум 17), щоб знайти секретні локації Ковеля!
            </div>
        `;
        if (cntEl) cntEl.textContent = `${visibleBlds.length} / ${visibleBlds.length}`;
        return;
    }

    const filtered = MAP_PLOTS_BASE.filter(p => {
        if (currentZoneFilter === "all") return true;
        if (currentZoneFilter === "mine") {
            const own = getOwnedPlotData(p.id);
            return Boolean(own && own.owner === currentUser);
        }
        return p.zone === currentZoneFilter;
    });

    if (!filtered.length) {
        listEl.innerHTML = `<div style="padding:12px 8px;font-size:11px;color:#9aa8c0;text-align:center">У цій категорії поки порожньо.</div>`;
        if (cntEl) cntEl.textContent = "0 / 0";
        return;
    }

    let activeIdx = 0;
    listEl.innerHTML = filtered.map((p, idx) => {
        const own = getOwnedPlotData(p.id);
        const bld = own ? getBuildingDef(p.zone, own.building) : null;
        const isSel = selectedPlotId === p.id;
        if (isSel) activeIdx = idx + 1;
        const icon = bld ? bld.icon : (p.zone === "industrial" ? "🏭" : (p.zone === "commercial" ? "🏪" : "🏡"));
        const price = calcPlotPrice(p, sharedPlots);
        const meta = own
            ? `${own.owner}${bld ? " • " + bld.name : " • Пуста"}`
            : `Вільна • ${formatNumber(price)} 💰`;
        return `
            <div class="gta-loc-item${isSel ? " active" : ""}" onclick="focusPlotFromSidebar(${p.id})">
                <span class="gta-loc-icon">${icon}</span>
                <div class="gta-loc-text">
                    <span class="gta-loc-name">${escapeHtml(p.name)}</span>
                    <span class="gta-loc-meta">${escapeHtml(meta)}</span>
                </div>
            </div>
        `;
    }).join("");

    if (cntEl) cntEl.textContent = `${activeIdx || 1} / ${filtered.length}`;
}

// Мапа: колір зони зберігається, нік зверху всередині квадрата, Богдан та кафе «DOBRE» (Косачів, 4а) з'являються лише на макс. зумі!
function renderMap() {
    if (!leafletMap) initKovelMap();
    if (!leafletMap || !leafletPlotLayer || !leafletBldLayer) return;

    leafletPlotLayer.clearLayers();
    leafletBldLayer.clearLayers();

    const curZoom = leafletMap.getZoom() || 13;
    const maxZoom = leafletMap.getMaxZoom() || 17;

    MAP_PLOTS_BASE.forEach(p => {
        if (currentZoneFilter === "mine") {
            const oCheck = getOwnedPlotData(p.id);
            if (!oCheck || oCheck.owner !== currentUser) return;
        } else if (currentZoneFilter !== "all" && currentZoneFilter !== "city" && p.zone !== currentZoneFilter) {
            return;
        }

        const zInfo = ZONE_INFO[p.zone] || ZONE_INFO.residential;
        const owned = getOwnedPlotData(p.id);
        const price = calcPlotPrice(p, sharedPlots);
        const canAfford = gameState.coins >= price && !owned && !isBankBlocked();
        const isSelected = selectedPlotId === p.id;

        const fillColor = zInfo.fillFree;
        const borderColor = isSelected ? "#ffff00" : zInfo.borderFree;
        const bld = owned ? getBuildingDef(p.zone, owned.building) : null;

        const bounds = [
            [p.lat - p.dLat / 2, p.lng - p.dLng / 2],
            [p.lat + p.dLat / 2, p.lng + p.dLng / 2]
        ];

        const rect = L.rectangle(bounds, {
            color: borderColor,
            weight: isSelected ? 3.5 : (owned ? 2.5 : 1.5),
            dashArray: owned ? null : (canAfford ? "3,2" : "5,4"),
            fillColor: fillColor,
            fillOpacity: owned ? 0.72 : (canAfford ? 0.44 : 0.30)
        }).addTo(leafletPlotLayer);

        rect.on("click", () => selectPlot(p.id));

        const zoneBadge = p.zone === "industrial" ? "🏭" : (p.zone === "commercial" ? "🏪" : "🏡");

        if (owned) {
            const topInsideLat = p.lat + (p.dLat / 2) - (p.dLat * 0.05);
            const isSelf = owned.owner === currentUser;
            const frameCls = `plot-owner-top-frame${isSelf ? " self-owner" : ""}${isSelected ? " selected" : ""}`;
            const topNameMarker = L.marker([topInsideLat, p.lng], {
                icon: L.divIcon({
                    className: "",
                    html: `<div class="${frameCls}">${escapeHtml(owned.owner)}</div>`,
                    iconSize: [0, 0]
                })
            }).addTo(leafletPlotLayer);
            topNameMarker.on("click", () => selectPlot(p.id));

            if (bld) {
                const workersCount = owned.workers ? Object.keys(owned.workers).length : 0;
                const workerTag = workersCount > 0 ? ` 👷${workersCount}` : "";
                const branchTag = bld.indBranch === "heavy" ? "🟩" : (bld.indBranch === "light" ? "🟦" : "");
                const centerMarker = L.marker([p.lat - p.dLat * 0.12, p.lng], {
                    icon: L.divIcon({
                        className: "",
                        html: `<div class="plot-center-bld-badge">${branchTag}${bld.icon}${workerTag}</div>`,
                        iconSize: [0, 0]
                    })
                }).addTo(leafletPlotLayer);
                centerMarker.on("click", () => selectPlot(p.id));
            }
        } else {
            const labelCls = `win95-map-label zone-${p.zone}${isSelected ? " selected" : ""}`;
            const labelMarker = L.marker([p.lat, p.lng], {
                icon: L.divIcon({
                    className: "",
                    html: `<div class="${labelCls}">${zoneBadge} ${formatNumber(price)}</div>`,
                    iconSize: [0, 0]
                })
            }).addTo(leafletPlotLayer);
            labelMarker.on("click", () => selectPlot(p.id));
        }
    });

    MAP_BUILDINGS.forEach(b => {
        // ВИМОГА 5: І дім Богдана Поліщука, і кафе «DOBRE» (вул. Косачів, 4а) видно лише на максимальному зумі!
        if (b.secretZoom && curZoom < maxZoom) return;

        const marker = L.marker([b.lat, b.lng], {
            pane: "kovelBuildingsPane",
            zIndexOffset: 1000,
            icon: L.divIcon({
                className: "",
                html: `<div class="win95-bld-marker ${b.cls}">${b.icon} ${b.name}</div>`,
                iconSize: [0, 0]
            })
        }).addTo(leafletBldLayer);
        marker.on("click", () => clickBuilding(b.id));
    });

    // Плаваюча темна плашка для обраної ділянки (як Mule City Line на скріншоті)
    if (selectedPlotId !== null) {
        const selPlot = MAP_PLOTS_BASE.find(x => x.id === selectedPlotId);
        if (selPlot) {
            const selOwn = getOwnedPlotData(selPlot.id);
            const selBld = selOwn ? getBuildingDef(selPlot.zone, selOwn.building) : null;
            const subLine = selOwn
                ? `${selOwn.owner}${selBld ? " • " + selBld.name : " (не забудовано)"}`
                : `Вільна • ${formatNumberFull(calcPlotPrice(selPlot, sharedPlots))} 💰`;
            L.marker([selPlot.lat, selPlot.lng], {
                pane: "kovelBuildingsPane",
                zIndexOffset: 1200,
                interactive: false,
                icon: L.divIcon({
                    className: "",
                    html: `<div class="gta-selected-callout"><div>${escapeHtml(selPlot.name)}</div><div class="callout-sub">${escapeHtml(subLine)}</div></div>`,
                    iconSize: [0, 0]
                })
            }).addTo(leafletBldLayer);
        }
    }

    renderGtaMapSidebar();
}

window.selectPlot = function (plotId) {
    selectedPlotId = plotId;
    renderMap();
    showMapInfo(plotId);
};

function showMapInfo(plotId) {
    const p = MAP_PLOTS_BASE.find(x => x.id === plotId);
    if (!p) return;
    $("map-info-panel").classList.add("show");
    if ($("gta-ctrl-close")) $("gta-ctrl-close").style.display = "inline-flex";
    const zInfo = ZONE_INFO[p.zone] || ZONE_INFO.residential;
    const owned = getOwnedPlotData(plotId);
    const price = calcPlotPrice(p, sharedPlots);
    const overdueBlocked = isBankBlocked();
    const calc = calcPlotHourlyTaxAndNet(p, owned);

    const tagEl = $("info-zone-tag");
    tagEl.className = "zone-tag " + p.zone;
    tagEl.textContent = `${zInfo.name} (Податок зони: ${calc.turnoverTaxPct}% | Земля: ${calc.landTaxPct}%/год)`;

    const bld = owned ? getBuildingDef(p.zone, owned.building) : null;

    $("info-name").textContent = `#${p.id + 1} ${p.name} [${formatPlotCoords(p)}]`;
    $("info-owner").textContent = owned ? owned.owner : "Вільна (Міська рада)";
    $("info-price").textContent = owned ? `Куплено (${formatNumberFull(owned.price || price)} 💰)` : formatNumberFull(price) + " 💰";
    $("info-building").textContent = bld ? `${bld.icon} ${bld.name}` : (owned ? "⚠️ Не забудовано (приносить 0 доходу!)" : "—");
    if ($("info-land-tax")) {
        $("info-land-tax").textContent = `-${formatNumberFull(calc.landTax)} 💰/год (${calc.landTaxPct}% від ціни землі)`;
    }
    if (owned) {
        $("info-income").innerHTML = bld
            ? `Пасивний дохід: <b>0 💰/год</b> (лише від працівників) • Земельний податок: <b style="color:#900000">-${formatNumberFull(calc.landTax)} 💰/год</b>`
            : `<b style="color:#900000">-${formatNumberFull(calc.landTax)} 💰/год (земельний податок без будівлі!)</b>`;
    } else {
        $("info-income").textContent = `Дохід лише від працівників! Базовий чек до ${formatNumberFull(zInfo.buildings[zInfo.buildings.length - 1].clickProfit)} 💰/замовл.`;
    }

    const buyWrap = $("info-buy-wrap");
    const buyBtn = $("info-buy-btn");
    const buildSec = $("info-build-section");
    const buildGrid = $("info-build-options");
    const workersSec = $("info-workers-section");

    if (owned && bld) {
        workersSec.style.display = "flex";
        const wage = Number(owned.wage) > 0 ? Number(owned.wage) : bld.defaultWage;
        const treasury = Math.max(0, Number(owned.treasury) || 0);
        const fin = calcOrderFinancials(p.zone, bld, [], wage);
        const isPos = fin.ownerNetMargin >= 0;

        const mapCs = getPlotClientsState(p, owned);
        const cashboxBannerEl = $("info-cashbox-banner");
        if (cashboxBannerEl) {
            cashboxBannerEl.innerHTML = `
                ${buildSharedClientsBannerHtml(p, owned, mapCs)}
                <div class="biz-cash-highlight" style="margin:4px 0">
                    <div>
                        <div style="font-size:11px;font-weight:bold;color:#004000">🏦 КАСА ПІДПРИЄМСТВА:</div>
                        <div class="cash-big">💰 ${formatNumberFull(treasury)} монет</div>
                    </div>
                    ${owned.owner === currentUser ? `
                        <div style="display:flex;gap:5px;flex-wrap:wrap">
                            <button class="btn success" onclick="withdrawPlotTreasury(${plotId}, null, true)" ${treasury <= 0 ? "disabled" : ""} style="min-height:30px;padding:4px 10px;font-size:11px;font-weight:bold">
                                💰 Забрати (+${formatNumberFull(treasury)})
                            </button>
                            <button class="btn default" onclick="openBusinessInHub(${plotId}, 'overview')" style="min-height:30px;padding:4px 10px;font-size:11px;font-weight:bold">
                                🏦 Керувати бізнесом ➔
                            </button>
                        </div>
                    ` : ""}
                </div>
            `;
        }

        const formulaEl = $("info-order-formula");
        if (formulaEl) {
            formulaEl.innerHTML = `
                <div class="receipt-breakdown">
                    <div class="receipt-breakdown-title">🧾 Чек 1 замовлення на цьому підприємстві (базова ЗП ${wage} 💰):</div>
                    <div class="receipt-pills-row">
                        <span class="receipt-pill">🛒 Чек покупця: <b>+${fin.grossCheck} 💰</b></span>
                        <span class="receipt-pill tax">🏛️ Податок (${fin.turnoverTaxPct}%): <b>-${fin.taxAmount} 💰</b></span>
                        <span class="receipt-pill wage">👷 ЗП робітнику: <b>-${fin.wage} 💰</b></span>
                        <span class="receipt-pill ${isPos ? "net-pos" : "net-neg"}">📈 Маржа власника в касу: ${isPos ? "+" + fin.ownerNetMargin + " 💰" : fin.ownerNetMargin + " 💰 (ЗБИТОК)"}</span>
                    </div>
                </div>
            `;
        }

        const wListEl = $("info-workers-list");
        wListEl.innerHTML = buildWorkersRosterHtml(plotId, owned, bld, "map");

        const hireActions = $("info-hire-actions");
        const isEmployedHere = getActiveEmployerPlotId() === plotId;
        const alreadyWorksForOwner = getExistingEmploymentForOwner(currentUser, owned.owner);
        const myRec = getWorkerRecordOnPlot(plotId, currentUser);
        const myZoneBonus = getWorkerZoneSkillBonusPct(gameState.completedCourses, p.zone);

        if (isEmployedHere) {
            hireActions.innerHTML = `
                <button class="btn default" onclick="switchPage('work')" style="min-height:32px;padding:4px 10px;font-size:12px">🛒 Перейти до роботи (ЗП: +${formatNumberFull(myRec.personalWage)} 💰/замовл.)</button>
                <button class="btn danger" onclick="resignCurrentJob()" style="min-height:32px;padding:4px 10px;font-size:12px">🚪 Звільнитись</button>
            `;
        } else if (alreadyWorksForOwner) {
            hireActions.innerHTML = `<span style="font-size:11px;color:#006400;font-weight:bold">👷 Ви вже працюєте у власника ${escapeHtml(owned.owner)} на об'єкті «${escapeHtml(alreadyWorksForOwner.plotName)}».</span>`;
        } else {
            hireActions.innerHTML = `
                <button class="btn default" onclick="openResumeModal(${plotId})" style="min-height:32px;padding:4px 12px;font-size:12px">📨 Подати резюме власнику (ваш бонус курсів: +${myZoneBonus}%)</button>
                ${owned.owner !== currentUser ? `<button class="btn" onclick="openComposeMail('${escapeHtml(owned.owner)}', 'Питання щодо роботи у ${escapeHtml(p.name)}')" style="min-height:32px;padding:4px 10px;font-size:12px">📧 Написати власнику</button>` : ""}
            `;
        }

        const ownerCtrl = $("info-owner-Controls");
        if (ownerCtrl) {
            ownerCtrl.style.display = "none";
        }
    } else {
        workersSec.style.display = "none";
    }

    if (owned && owned.owner === currentUser) {
        buyWrap.style.display = "none";
        if ($("info-mayor-rezone-wrap")) $("info-mayor-rezone-wrap").style.display = "none";
        buildSec.style.display = "flex";
        let bHtml = "";
        const hasAnyBuilding = Boolean(owned.building);
        const renderBuildCard = (b) => {
            const isCurrent = owned.building === b.id;
            const lockedByChoice = hasAnyBuilding && !isCurrent;
            const canBuild = !hasAnyBuilding && !overdueBlocked && gameState.coins >= b.cost;
            const bFin = calcOrderFinancials(p.zone, b, [], b.defaultWage);
            const btnLabel = isCurrent
                ? "✓ Збудовано"
                : (lockedByChoice ? "🔒 Обрано інше" : (overdueBlocked ? "🚫 Борг у банку" : `Збудувати (${formatNumber(b.cost)})`));
            return `<div class="build-card${isCurrent ? " current-bld" : ""}">
                <div class="build-card-info">
                    <span class="build-card-name">${b.icon} ${b.name}</span>
                    <span class="build-card-sub">Ціна: ${formatNumberFull(b.cost)} 💰 • ${b.productOutput ? `Вихід: ${b.productOutput} • ` : ""}Партія/Чек: ${b.clickProfit} 💰 (ЗП ${b.defaultWage} 💰, маржа +${bFin.ownerNetMargin} 💰)</span>
                </div>
                <button class="btn default" ${canBuild ? "" : "disabled"} onclick="buildOnSelectedPlot('${b.id}')">${btnLabel}</button>
            </div>`;
        };

        if (p.zone === "industrial") {
            const heavyList = zInfo.buildings.filter(b => b.indBranch === "heavy");
            const lightList = zInfo.buildings.filter(b => b.indBranch === "light");
            bHtml += `
                <div class="ind-branch-box heavy">
                    <div class="ind-branch-title">
                        <span>🟩 ЗЕЛЕНА ГІЛКА: Тяжка промисловість</span>
                        <span class="branch-pill heavy">Постачає в 🏡 Житлові зони</span>
                    </div>
                    <div style="font-size:11px;color:#0b5e28">Виробляє будматеріали, метал та запчастини для житлових кварталів і ремонтів:</div>
                    ${heavyList.map(renderBuildCard).join("")}
                </div>
                <div class="ind-branch-box light">
                    <div class="ind-branch-title">
                        <span>🟦 СИНЯ ГІЛКА: Легка промисловість</span>
                        <span class="branch-pill light">Постачає в 🏪 Комерційні зони</span>
                    </div>
                    <div style="font-size:11px;color:#003080">Виробляє борошно, випічку, сири, продукти й фасовані товари для пекарень, піцерій, маркетів і ТРЦ:</div>
                    ${lightList.map(renderBuildCard).join("")}
                </div>
            `;
        } else {
            zInfo.buildings.forEach((b) => { bHtml += renderBuildCard(b); });
        }
        bHtml += `<div style="margin-top:4px;text-align:right"><button class="btn danger" onclick="sellPlotToCity(${plotId})" style="min-height:26px;padding:2px 8px;font-size:11px">🏷️ Продати ділянку місту (повернути 75%)</button></div>`;
        buildGrid.innerHTML = bHtml;
    } else {
        buildSec.style.display = "none";
        buyWrap.style.display = "flex";
        const rezoneWrap = $("info-mayor-rezone-wrap");
        if (rezoneWrap) {
            if (!owned && canManageCity()) {
                rezoneWrap.style.display = "block";
                const curT = Math.max(0, Math.floor(Number(cityGov.treasury) || 0));
                rezoneWrap.innerHTML = `
                    <div class="mayor-rezone-panel">
                        <div style="font-weight:bold;color:#000080">👑 Повноваження Мера: Перезонувати вільну землю (${formatNumberFull(REZONE_PLOT_COST)} 💰 з Казни | у Казні: ${formatNumberFull(curT)} 💰)</div>
                        <div style="display:flex;gap:5px;flex-wrap:wrap">
                            <button class="btn" ${p.zone === "residential" || curT < REZONE_PLOT_COST ? "disabled" : ""} onclick="mayorRezoneFreePlot(${p.id}, 'residential')" style="min-height:26px;padding:2px 8px;font-size:11px">🏡 Зробити Житловою</button>
                            <button class="btn" ${p.zone === "commercial" || curT < REZONE_PLOT_COST ? "disabled" : ""} onclick="mayorRezoneFreePlot(${p.id}, 'commercial')" style="min-height:26px;padding:2px 8px;font-size:11px">🏪 Зробити Комерцією</button>
                            <button class="btn" ${p.zone === "industrial" || curT < REZONE_PLOT_COST ? "disabled" : ""} onclick="mayorRezoneFreePlot(${p.id}, 'industrial')" style="min-height:26px;padding:2px 8px;font-size:11px">🏭 Зробити Промзоною</button>
                        </div>
                    </div>
                `;
            } else {
                rezoneWrap.style.display = "none";
            }
        }
        if (owned) {
            buyBtn.textContent = "Зайнято (" + owned.owner + ")";
            buyBtn.disabled = true;
        } else if (overdueBlocked) {
            buyBtn.textContent = "🚫 Покупки заблоковано (погасіть кредит)";
            buyBtn.disabled = true;
        } else if (gameState.coins < price) {
            buyBtn.textContent = "Недостатньо монет (" + formatNumber(price) + ")";
            buyBtn.disabled = true;
        } else {
            buyBtn.textContent = `Купити землю (${formatNumber(price)} 💰, податок -${calc.landTax}/год)`;
            buyBtn.disabled = false;
        }
    }
}

window.closeMapInfo = function () {
    selectedPlotId = null;
    $("map-info-panel").classList.remove("show");
    if ($("gta-ctrl-close")) $("gta-ctrl-close").style.display = "none";
    renderMap();
};

window.buySelectedPlot = async function () {
    if (selectedPlotId === null) return;
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку. Ви не можете нічого купувати, поки повністю не сплатите борг у вкладці «🏦 Банк»!", "🚫");
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === selectedPlotId);
    if (!p) return;
    if (getOwnedPlotData(selectedPlotId)) return showDialog("Зайнято", "Ділянка вже куплена.", "⚠️");
    const price = calcPlotPrice(p, sharedPlots);
    if (gameState.coins < price) return showDialog("Недостатньо коштів", "Потрібно " + formatNumberFull(price) + " 💰.\nПорада: ви можете накопичити кошти на депозиті або взяти кредит у вкладці «🏦 Банк»!", "💸");
    try {
        const result = await runTransaction(ref(db, `plots/${selectedPlotId}`), (current) => {
            if (current === null || !current.owner || current.wiped) {
                return { owner: currentUser, price: price, boughtAt: Date.now(), zone: p.zone, building: null, treasury: 0, wage: 0, workers: {}, wiped: null };
            }
            return;
        });
        if (!result.committed) return showDialog("Не встигли", "Хтось купив цю ділянку раніше.", "⚠️");
        gameState.coins -= price;
        markLocalCoinsChanged();
        const calc = calcPlotHourlyTaxAndNet(p, { owner: currentUser, price });
        sfx.win();
        renderAll(); await saveGame();
        showMapInfo(selectedPlotId);
        setGameStatus("Ділянку куплено: " + p.name);
        showDialog(
            "Ділянку куплено!",
            `${p.name} (${formatPlotCoords(p)})\nЗона: ${ZONE_INFO[p.zone].name}\n⚠️ Податок на саму землю: -${formatNumberFull(calc.landTax)} 💰/год.\nЗбудуйте тут підприємство, щоб земля почала приносити прибуток у вашу Касу!`,
            "🗺️"
        );
    } catch (e) { showDialog("Помилка", e.message, "⚠️"); }
};

window.buildOnSelectedPlot = async function (buildingId) {
    if (selectedPlotId === null) return;
    if (isBankBlocked()) {
        return showDialog("Будівництво заблоковано!", "У вас прострочений кредит у КовельБанку. Ви не можете нічого купувати чи будувати, поки не сплатите борг!", "🚫");
    }
    const p = MAP_PLOTS_BASE.find(x => x.id === selectedPlotId);
    const owned = getOwnedPlotData(selectedPlotId);
    if (!p || !owned || owned.owner !== currentUser) return;

    const bld = getBuildingDef(p.zone, buildingId);
    if (!bld) return;
    if (gameState.coins < bld.cost) return showDialog("Недостатньо монет", "Потрібно " + formatNumberFull(bld.cost) + " 💰", "💸");

    try {
        const currentTreasury = Math.max(0, Number(owned.treasury) || 0);
        gameState.coins -= bld.cost;
        markLocalCoinsChanged();
        await update(ref(db, `plots/${selectedPlotId}`), {
            building: bld.id,
            builtAt: Date.now(),
            clientsWaveMin: Math.floor(Date.now() / WAVE_INTERVAL_MS),
            wage: bld.defaultWage,
            treasury: currentTreasury,
            supplyStock: 40,
            finishedStock: p.zone === "industrial" ? 24 : 0,
            autoRestock: true
        });
        const fin = calcOrderFinancials(p.zone, bld, [], bld.defaultWage);
        sfx.win();
        renderAll(); await saveGame();
        showMapInfo(selectedPlotId);
        setGameStatus(`Збудовано: ${bld.name}! Чек замовлення: ${bld.clickProfit} 💰, ваша маржа: +${fin.ownerNetMargin} 💰 у Касу.`);
        showDialog(
            "Підприємство відкрито!",
            p.zone === "industrial"
                ? `${bld.icon} ${bld.name} (${p.name})\n\n• Вихід за цикл: 2–4 од. продукції (оцінка збуту: +${fin.grossCheck} 💰)\n• Базова ЗП робітнику: -${bld.defaultWage} 💰 (платиться з Каси)\n• Прогнозована маржа після продажу: +${fin.ownerNetMargin} 💰\n\n💡 Поповніть Касу заводу на перші виплати ЗП у вкладці «🏦 Мій бізнес і КАСА»!`
                : `${bld.icon} ${bld.name} (${p.name})\n\n• Чек покупця за замовлення: +${bld.clickProfit} 💰\n• Податок зони (${fin.turnoverTaxPct}%): -${fin.taxAmount} 💰\n• Базова ЗП робітнику: -${bld.defaultWage} 💰\n• Ваша чиста маржа в Касу: +${fin.ownerNetMargin} 💰 з кожного замовлення!\n\nЗабирайте зароблені гроші у вкладці «💼 Робота і Бізнес ➔ 🏦 Мій бізнес і КАСА» або прямо тут на мапі!`,
            "🏗️"
        );
    } catch (e) {
        showDialog("Помилка", e.message, "⚠️");
    }
};

window.clickBuilding = function (id) {
    if (id === "bank") switchPage("bank");
    else if (id === "bohdan") openBohdanModal();
    else if (id === "dobre") openDobreModal();
    else if (id === "corp") {
        if (!hasCourse("basics")) {
            showDialog("КовельКорп", "Для вступу в ІТ-корпорацію «КовельКорп» потрібен сертифікат курсу «Основи програмування» або будь-якого дорожчого ІТ-курсу (у вкладці «🎓 Курси»).", "🏢");
        } else {
            joinKovelCorp();
            switchPage("work");
        }
    }
};

// ===== ВИМОГА 5: КАФЕ "DOBRE" (ВУЛ. КОСАЧІВ, 4А) =====
window.openDobreModal = function () {
    sfx.click();
    renderDobreMenu();
    $("dobre-overlay").classList.add("active");
};

window.closeDobreModal = function () {
    $("dobre-overlay").classList.remove("active");
};

function renderDobreMenu() {
    const grid = $("dobre-menu-grid");
    if (!grid) return;
    const overdueBlocked = isBankBlocked();

    grid.innerHTML = DOBRE_MENU.map(item => {
        const canBuy = !overdueBlocked && gameState.coins >= item.price;
        return `
            <div class="dobre-item-card">
                <div>
                    <div style="font-weight:bold;color:#4a2311">${escapeHtml(item.name)}</div>
                    <div style="font-size:11px;color:#444">${escapeHtml(item.desc)}</div>
                </div>
                <button class="btn default" ${canBuy ? "" : "disabled"} onclick="buyDobreItem('${item.id}')" style="min-height:30px;min-width:95px;padding:4px 8px;font-size:11px">
                    ${overdueBlocked ? "🚫 Борг" : `Замовити (${item.price} 💰)`}
                </button>
            </div>
        `;
    }).join("");
}

window.buyDobreItem = async function (itemId) {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "Спочатку погасіть прострочений кредит у КовельБанку!", "🚫");
    }
    const item = DOBRE_MENU.find(x => x.id === itemId);
    if (!item) return;
    if (gameState.coins < item.price) {
        return showDialog("Недостатньо монет", `Потрібно ${formatNumberFull(item.price)} 💰.`, "💸");
    }

    gameState.coins -= item.price;
    markLocalCoinsChanged();

    let bonusMsg = "";
    if (item.effect === "fun_only") {
        const jokes = [
            "Смакота! Сир тягнеться, пепероні хрумтить — настрій на 100%!",
            "З'їли шматочок піци Пепероні за 20 💰. Користі нуль, зате як смачно!",
            "Піца Пепероні зайшла на ура! Можна далі підкорювати Ковель."
        ];
        bonusMsg = jokes[Math.floor(Math.random() * jokes.length)];
    } else {
        if (cooldownIntervalId) {
            clearInterval(cooldownIntervalId);
            cooldownIntervalId = null;
        }
        workCooldownUntil = 0;
        workCooldownReason = "";
        bonusMsg = "Перерву між клієнтами на роботі миттєво знято!";
        if (gameState.activeCourseId) {
        const reduceMs = item.effect === "boost_course_35m" ? 35 * 60 * 1000 : (item.effect === "boost_course_10m" ? 10 * 60 * 1000 : 0);
        if (reduceMs > 0) {
            const curRem = getRemainingCourseMs();
            const nextRem = Math.max(1000, curRem - reduceMs);
            gameState.courseRemainingMs = nextRem;
            if (!gameState.coursePaused) {
                gameState.courseStartTime = Date.now();
            }
            checkCourseCompletion();
            bonusMsg = `Час навчання на поточному курсі скорочено на ${Math.round(reduceMs / 60000)} хв, а кулдаун роботи знято!`;
        }
    }
    }

    sfx.win();
    renderAll();
    renderDobreMenu();
    if ($("dobre-status-msg")) {
        $("dobre-status-msg").innerHTML = `✅ <b>Смачного у «DOBRE» (вул. Косачів, 4а)!</b> Ви замовили «${escapeHtml(item.name)}». ${bonusMsg}`;
    }
    await saveGame();
    setGameStatus(`☕ Кафе «DOBRE» (Косачів, 4а): ${item.name} — ${bonusMsg}`);
};

// ===== БОГДАН ПОЛІЩУК: ГЛОБАЛЬНИЙ ЦИКЛ 24/24 ДЛЯ ВСІХ ГРАВЦІВ (ПЕРШІ 2 ПРОМ. КУРСИ -10%) =====
function renderBohdanWeldingSchool() {
    const box = $("bohdan-welding-box");
    if (!box) return;

    const sched = getBohdanGlobalSchedule();
    const overdueBlocked = isBankBlocked();
    const bohdanCourses = COURSES.filter(c => c.bohdanOffer);

    const statusBadge = sched.isWorking
        ? `<span style="color:#006400;font-weight:bold">✅ Працює для всіх ще ${formatDuration(sched.remainingMs)}</span>`
        : `<span style="color:#900000;font-weight:bold">☁️ Відпочиває ще ${formatDuration(sched.remainingMs)}</span>`;

    const descHtml = sched.isWorking
        ? `Богдан зараз у майстерні й продає <b>перші два пром. курси на 10% дешевше</b>! Через ${formatDuration(sched.remainingMs)} він піде відпочивати на 24 години.`
        : `☁️ Богдан зараз відпочиває: <b>дивиться на хмари, п'є колу та грає в Clash Royale</b>! Наступний набір на курси відкриється для всіх через <b>${formatDuration(sched.remainingMs)}</b>.`;

    const coursesRows = bohdanCourses.map(c => {
        const done = gameState.completedCourses.includes(c.id);
        const active = gameState.activeCourseId === c.id;
        const discountedPrice = Math.max(1, Math.floor(c.price * BOHDAN_DISCOUNT_MULT));
        const canBuyHere = sched.isWorking && !done && !active && !gameState.activeCourseId && !overdueBlocked && gameState.coins >= discountedPrice;

        let actionHtml = "";
        if (done) {
            actionHtml = `<span style="color:#006400;font-weight:bold">✓ Вивчено (+${c.zoneBoost}%)</span>`;
        } else if (active) {
            actionHtml = `<span style="color:#000080;font-weight:bold">${gameState.coursePaused ? "⏸️ На паузі" : "⏳ Вивчається"}</span>`;
        } else if (!sched.isWorking) {
            actionHtml = `<button class="btn" disabled style="min-height:24px;min-width:auto;padding:2px 7px;font-size:10px">👑 Грає в Clash Royale (${formatDuration(sched.remainingMs)})</button>`;
        } else {
            actionHtml = `<button class="btn success" ${canBuyHere ? "" : "disabled"} onclick="buyCourseFromBohdan('${c.id}')" style="min-height:26px;min-width:auto;padding:2px 8px;font-size:11px;font-weight:bold">🔥 Купити за ${discountedPrice} 💰 (-10%)</button>`;
        }

        return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;background:#ffffff;border:1px solid #a0a0a0;padding:4px 6px;margin-top:3px">
                <div>
                    <b>🔧 ${escapeHtml(c.name)}</b> <span style="color:#006400;font-weight:bold">(+${c.zoneBoost}% у Промзоні)</span><br>
                    <span style="color:#666">У комбінаті: <s>${c.price} 💰</s> ➔ У Богдана (-10%): <b style="color:#802000">${discountedPrice} 💰</b></span>
                </div>
                <div>${actionHtml}</div>
            </div>
        `;
    }).join("");

    box.innerHTML = `
        <div class="bohdan-welding-title">
            <span>🔥 Гаражна школа Богдана (24 год робота / 24 год відпочинок):</span>
            ${statusBadge}
        </div>
        <div style="color:#333;margin-bottom:3px">${descHtml}</div>
        ${coursesRows}
    `;
}

window.buyCourseFromBohdan = async function (courseId) {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку. Спочатку погасіть борг!", "🚫");
    }
    const sched = getBohdanGlobalSchedule();
    if (!sched.isWorking) {
        return showDialog(
            "Богдан відпочиває!",
            `Зараз у Богдана 24-годинний відпочинок: він дивиться на хмари, п'є колу та грає в Clash Royale!\nПродаж курсів відновиться для всіх через: ${formatDuration(sched.remainingMs)}.`,
            "☁️"
        );
    }
    if (gameState.activeCourseId) {
        return showDialog("Курс уже триває", "Спочатку завершіть поточний курс (у вкладці «🎓 Курси»)!", "⚠️");
    }
    const c = COURSES.find(x => x.id === courseId && x.bohdanOffer);
    if (!c || gameState.completedCourses.includes(courseId)) return;

    const discountedPrice = Math.max(1, Math.floor(c.price * BOHDAN_DISCOUNT_MULT));
    if (gameState.coins < discountedPrice) {
        return showDialog("Недостатньо монет", `Потрібно ${formatNumberFull(discountedPrice)} 💰 (зі знижкою -10% від Богдана).`, "💸");
    }

    miniGames.stop();
    gameState.coins -= discountedPrice;
    markLocalCoinsChanged();
    gameState.activeCourseId = c.id;
    gameState.courseStartTime = Date.now();
    gameState.coursePaused = false;
    gameState.courseRemainingMs = c.durationMs;
    gameState.taskActive = false;
    gameState.taskProgress = 0;

    sfx.win();
    renderAll();
    renderBohdanWeldingSchool();
    startCourseTimer();
    await saveGame();
    setGameStatus(`🔥 Ви купили курс «${c.name}» у Богдана Поліщука зі знижкою -10% за ${discountedPrice} 💰!`);
    showDialog(
        "Курс зі знижкою -10%!",
        `Богдан Поліщук розпочав ваше навчання:\n🔧 «${c.name}»\n\nЦіна зі знижкою -10%: ${discountedPrice} 💰 (замість ${c.price} 💰).\n💡 Ви можете будь-коли поставити курс на паузу, щоб попрацювати.`,
        "👨‍🏭"
    );
};

let bohdanHistory = [];

function initBohdanChatIfEmpty() {
    const log = $("bohdan-chat-log");
    if (!log || log.children.length > 0) return;
    appendBohdanMsg(
        "bohdan",
        "Богдан Поліщук",
        "Здоров, козаче! Заходь у мою гаражну майстерню на Миколайчука, 100! Я тепер навчаю зварюванню на 10% дешевше, ніж у комбінаті — але беру одного учня раз на 24 години, бо потім треба 24 години відпочити й підварити свої замовлення!"
    );
}

function appendBohdanMsg(role, sender, text) {
    const log = $("bohdan-chat-log");
    if (!log) return;
    const div = document.createElement("div");
    div.className = "chat-msg " + (role === "user" ? "user" : "bohdan");
    div.innerHTML = `<div class="sender">${escapeHtml(sender)}</div><div>${escapeHtml(text)}</div>`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
}

window.openBohdanModal = function () {
    sfx.click();
    initBohdanChatIfEmpty();
    renderBohdanWeldingSchool();
    try {
        const savedKey = localStorage.getItem("w95_openrouter_key") || "";
        $("bohdan-api-key").value = savedKey;
    } catch (e) {}
    $("bohdan-overlay").classList.add("active");
    setTimeout(() => $("bohdan-input")?.focus(), 50);
};

window.closeBohdanModal = function () {
    $("bohdan-overlay").classList.remove("active");
};

window.openBohdanAiConfig = function () {
    const el = $("bohdan-ai-config");
    el.style.display = el.style.display === "none" ? "block" : "none";
};

window.saveBohdanApiKey = function () {
    const val = $("bohdan-api-key").value.trim();
    try {
        if (val) localStorage.setItem("w95_openrouter_key", val);
        else localStorage.removeItem("w95_openrouter_key");
    } catch (e) {}
    $("bohdan-ai-config").style.display = "none";
    appendBohdanMsg("bohdan", "Система Windows 98 SE", val ? "Ключ OpenRouter збережено! Богдан підключений до хмарної LLM." : "Увімкнено локальний ШІ-движок Богдана.");
};

window.askBohdanPreset = function (text) {
    $("bohdan-input").value = text;
    sendBohdanMessage();
};

function generateSmartBohdanReply(userText) {
    const q = userText.toLowerCase();
    const coins = formatNumberFull(gameState.coins);
    const sched = getBohdanGlobalSchedule();

    if (q.includes("звар") || q.includes("10%") || q.includes("знижк") || q.includes("розклад")) {
        return sched.isWorking
            ? `Зараз я працюю! Продаю перші два пром. курси («Охорона праці» та «MIG/MAG зварювання») на 10% дешевше. Залишилось ${formatDuration(sched.remainingMs)}, а потім я на 24 години піду пити колу, дивитися на хмари й грати в Clash Royale!`
            : `Зараз я відпочиваю: дивлюся на хмари, п'ю холодну колу й пушу кубки в Clash Royale! Через ${formatDuration(sched.remainingMs)} знову відкрию набір на перші два курси зі знижкою -10% для всіх!`;
    }
    if (q.includes("пауз") || q.includes("курс")) {
        return "Тепер будь-який запущений курс можна поставити на паузу кнопкою «⏸️ Поставити на паузу» прямо на вкладці Роботи або в Курсах! Попрацював, заробив монет — і натиснув «▶️ Продовжити» з тієї ж секунди!";
    }
    if (q.includes("dobre") || q.includes("добре") || q.includes("косач") || q.includes("кафе")) {
        return "Кафе «DOBRE» знаходиться у Ковелі на вулиці Косачів, 4а! Так само як і мій дім, знайти його на мапі можна, якщо максимально наблизити камеру (зум на максимум). Там варять класну каву, яка знімає кулдаун роботи і пришвидшує навчання!";
    }
    return `У тебе в гаманці ${coins} 💰. Заглядай у мою школу зварювання (-10% раз на 24 години), або заскоч на каву в «DOBRE» на Косачів, 4а!`;
}

window.sendBohdanMessage = async function () {
    const input = $("bohdan-input");
    const btn = $("bohdan-send-btn");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    sfx.click();
    appendBohdanMsg("user", currentUser || "Ви", text);
    bohdanHistory.push({ role: "user", content: text });

    btn.disabled = true;
    let apiKey = "";
    try { apiKey = localStorage.getItem("w95_openrouter_key") || ""; } catch (e) {}

    if (apiKey) {
        try {
            const sysPrompt = `Ти — Богдан Поліщук із міста Ковель (живеш на вул. Миколайчука, 100). Раніше працював зварювальником у Чехії, повернувся додому в Ковель і тепер раз на 24 години продаєш курси зварювання зі знижкою 10%. Знаєш про кафе "DOBRE" на вул. Косачів, 4а. Відповідай живою українською мовою лаконічно (2-3 речення).`;
            const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + apiKey
                },
                body: JSON.stringify({
                    model: "deepseek/deepseek-chat",
                    messages: [
                        { role: "system", content: sysPrompt },
                        ...bohdanHistory.slice(-6)
                    ]
                })
            });
            const data = await resp.json();
            const reply = data?.choices?.[0]?.message?.content?.trim();
            if (reply) {
                sfx.good();
                bohdanHistory.push({ role: "assistant", content: reply });
                appendBohdanMsg("bohdan", "Богдан Поліщук", reply);
                btn.disabled = false;
                return;
            }
        } catch (e) {}
    }

    setTimeout(() => {
        const reply = generateSmartBohdanReply(text);
        sfx.good();
        bohdanHistory.push({ role: "assistant", content: reply });
        appendBohdanMsg("bohdan", "Богдан Поліщук", reply);
        btn.disabled = false;
    }, 320);
};

document.addEventListener("DOMContentLoaded", () => {
    const bInput = $("bohdan-input");
    if (bInput) {
        bInput.addEventListener("keydown", e => {
            if (e.key === "Enter") sendBohdanMessage();
        });
    }
    const hInput = $("history-quick-reply-input");
    if (hInput) {
        hInput.addEventListener("keydown", e => {
            if (e.key === "Enter") sendQuickHistoryReply();
        });
    }
});

function renderBank() {
    const c = gameState.credit || { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 };
    const dep = gameState.deposit || { amount: 0, lastInterestAt: Date.now(), totalEarned: 0 };
    const blocked = isBankBlocked();

    $("bank-top-wallet").textContent = formatNumberFull(gameState.coins) + " 💰";
    $("bank-top-deposit").textContent = formatNumberFull(dep.amount) + " 💰";
    $("bank-top-debt").textContent = formatNumberFull(c.amount) + " 💰";

    $("bank-blocked").classList.toggle("show", blocked);
    $("bank-warning").classList.toggle("show", c.amount > 0 && c.overdue);

    $("dep-balance").textContent = formatNumberFull(dep.amount) + " 💰";
    const nextYield = dep.amount > 0 ? Math.max(1, Math.floor(dep.amount * DEPOSIT_RATE_PER_HOUR)) : 0;
    $("dep-next-yield").textContent = "+" + formatNumberFull(nextYield) + " 💰";
    const msLeft = dep.amount > 0 && dep.lastInterestAt
        ? Math.max(0, HOUR_MS - (Date.now() - dep.lastInterestAt))
        : HOUR_MS;
    $("dep-next-timer").textContent = blocked ? "призупинено (борг)" : formatDuration(msLeft);
    $("dep-earned-total").textContent = formatNumberFull(dep.totalEarned || 0) + " 💰";
    $("dep-take-btn").disabled = dep.amount <= 0;
    $("dep-take-all-btn").disabled = dep.amount <= 0;
    $("dep-put-btn").disabled = gameState.coins <= 0 || blocked;

    const limit = getCreditLimit();
    const curJobTitle = gameState.employer === "corp" ? getCurrentCorpJob().name : "Працівник Ковеля";
    $("credit-limit").textContent = "до " + formatNumberFull(limit) + " 💰";
    if (c.amount > 0) {
        $("credit-card-info").style.display = "none";
        $("credit-active-card").style.display = "block";
        $("credit-debt").textContent = formatNumberFull(c.amount) + " 💰";
        const remaining = c.dueAt - Date.now();
        if (remaining > 0) {
            $("credit-due-text").innerHTML = `Повернути через: <b>${formatDuration(remaining)}</b>.<br>Ви можете гасити борг частинами або повністю.`;
        } else {
            $("credit-due-text").innerHTML = `⚠️ <b>Прострочено на ${formatDuration(Date.now() - c.dueAt)}!</b> Штраф 10% кожні 5 хв списується з депозиту, а покупки заблоковано (працювати можна!).`;
        }
        $("credit-debt-fill").style.width = Math.min(100, (gameState.coins / c.amount) * 100) + "%";
        $("credit-debt-text").textContent = `У гаманці: ${formatNumber(gameState.coins)} / Борг: ${formatNumber(c.amount)}`;
        $("credit-repay-btn").textContent = "Погасити все (" + formatNumber(c.amount) + ")";
        $("credit-repay-btn").disabled = gameState.coins < c.amount;
        $("credit-repay-part-btn").disabled = gameState.coins <= 0;
    } else {
        $("credit-card-info").style.display = "block";
        $("credit-active-card").style.display = "none";
        $("credit-info-text").innerHTML =
            `• Ваш ліміт залежить від посади (<b>${escapeHtml(curJobTitle)}</b>) або 80% вашого капіталу.<br>` +
            `• Комісія банку: <b>5%</b> (додається до боргу). Термін: <b>30 хв</b>.<br>` +
            `• При прострочці штрафи списуються з депозиту, а покупки блокуються.`;
        $("credit-take-btn").disabled = limit <= 0;
    }
}

window.startTaskOrShowStatus = function () {
    if (!currentUser || isCourseRunning()) return;
    if (Date.now() < workCooldownUntil) return;

    if (gameState.employer === "corp") {
        if (!hasCourse("basics")) {
            gameState.employer = "none";
            renderAll();
            return showDialog("Потрібен ІТ-курс!", "Для роботи в КовельКорп пройдіть «Основи програмування» або будь-який дорожчий ІТ-курс.", "🎓");
        }
        sfx.click();
        gameState.taskActive = true;
        gameState.taskProgress = 0;
        renderTask();
        miniGames.startRandom(gameState.jobIndex);
        updateWorkButtonState();
        setGameStatus("ІТ-задачу в КовельКорп розпочато!");
    } else if (gameState.employer && gameState.employer.startsWith("plot:")) {
        const pid = getActiveEmployerPlotId();
        doPrivateOrderStepWork(pid);
    } else {
        doMunicipalStepWork();
    }
};

window.doPromote = async function () {
    if (gameState.employer !== "corp") {
        return showDialog(
            "Підвищення робить власник!",
            "На роботах у бізнесах гравців не можна прокачувати звання самостійно.\nВласник підприємства бачить ваші курси та кількість виконаних замовлень і сам підвищує вам зарплату й посаду!",
            "ℹ️"
        );
    }

    const job = getCurrentCorpJob();
    const nextJob = JOBS[gameState.jobIndex + 1];
    if (!nextJob || job.xpNeeded <= 0 || gameState.xp < job.xpNeeded) return;

    if (!hasCourse(nextJob.reqCourse)) {
        return showDialog(
            "Потрібен курс для підвищення!",
            `Щоб отримати звання «${nextJob.name}» у КовельКорп, вам необхідно пройти курс:\n\n🎓 «${getCourseName(nextJob.reqCourse)}» (або будь-який дорожчий ІТ-курс!)\n\nПерейдіть у вкладку «🎓 Курси», щоб розпочати навчання!`,
            "📚"
        );
    }

    miniGames.stop();
    gameState.xp -= job.xpNeeded;
    gameState.jobIndex = Math.min(gameState.jobIndex + 1, JOBS.length - 1);
    gameState.taskActive = false; gameState.taskProgress = 0;
    sfx.win();
    renderAll();
    saveGame();
    setGameStatus("Підвищення в КовельКорп! " + getCurrentCorpJob().name);
    showDialog("Підвищення в КовельКорп!", "Ви стали: " + getCurrentCorpJob().name, "🎉");
};

window.buyCourse = async function (id) {
    if (isBankBlocked()) {
        return showDialog("Покупки заблоковано!", "У вас прострочений кредит у КовельБанку. Працюйте та спочатку погасіть борг у вкладці «🏦 Банк», щоб купувати курси!", "🚫");
    }
    if (hasActiveOrPausedCourse()) {
        return showDialog("Курс уже розпочато", "Спочатку закінчіть поточний курс (якщо він на паузі — натисніть «▶️ Продовжити» або дочекайтесь завершення)!", "⚠️");
    }
    const c = COURSES.find(x => x.id === id);
    if (!c || gameState.completedCourses.includes(id)) return;
    if (c.category === "it") {
        const missingPrev = getMissingPreviousItCourse(c.id);
        if (missingPrev) {
            return showDialog(
                "Вивчайте IT-курси по черзі!",
                `Щоб відкрити курс «${c.name}», спочатку необхідно пройти попередній курс:

🎓 «${missingPrev.name}»`,
                "🔒"
            );
        }
    }
    if (gameState.coins < c.price) return showDialog("Недостатньо коштів", "Потрібно " + formatNumberFull(c.price) + " 💰", "💸");
    miniGames.stop();
    gameState.coins -= c.price;
    markLocalCoinsChanged();
    gameState.activeCourseId = c.id;
    gameState.courseStartTime = Date.now();
    gameState.coursePaused = false;
    gameState.courseRemainingMs = c.durationMs;
    gameState.taskActive = false; gameState.taskProgress = 0;
    renderAll(); startCourseTimer();
    try { await saveGame(); setGameStatus("Курс розпочато: " + c.name + " (можна ставити на паузу!)"); showDialog("Курс розпочато!", `${c.name}\n\n💡 Ви можете в будь-який момент поставити навчання на паузу, щоб попрацювати на роботі!`, "📚"); }
    catch (e) { showDialog("Помилка", "Не вдалося зберегти", "⚠️"); }
};

function startCourseTimer() {
    if (courseTimerInterval) clearInterval(courseTimerInterval);
    courseTimerInterval = setInterval(() => {
        checkCourseCompletion();
        if (hasActiveOrPausedCourse()) {
            updateWorkButtonState();
            if (currentPage === "shop") renderShop();
        } else {
            clearInterval(courseTimerInterval);
            courseTimerInterval = null;
            renderAll();
        }
    }, 1000);
}

const OS_PAGE_META = {
    work:        { icon: "💼", title: "Робота і Бізнес — Win98 Work" },
    map:         { icon: "🗺️", title: "Мапа Ковеля — Території та Нерухомість" },
    politics:    { icon: "🏛️", title: "Політика — Міська рада Ковеля" },
    mail:        { icon: "📧", title: "Outlook Express 98 — Пошта" },
    shop:        { icon: "🎓", title: "Курси та Кваліфікація" },
    bank:        { icon: "🏦", title: "КовельБанк 98" },
    leaderboard: { icon: "🏆", title: "Рейтинг гравців Ковеля" },
    computer:    { icon: "💻", title: "Комп'ютер" }
};

function setOsWindowHeader(icon, title) {
    const ic = $("os-win-icon");
    const tt = $("game-title");
    if (ic) ic.textContent = icon;
    if (tt) tt.textContent = title;
    const tb = $("os-taskbar-active");
    if (tb) tb.innerHTML = `<button class="pc-task-pill active" onclick="closeOsWindow()">${icon} ${escapeHtml(title)}</button>`;
}

window.closeStartMenu = function () {
    const m = $("os-start-menu");
    if (m) m.style.display = "none";
};

window.toggleStartMenu = function () {
    const m = $("os-start-menu");
    if (!m) return;
    m.style.display = m.style.display === "flex" ? "none" : "flex";
};

window.closeOsWindow = function () {
    window.closeStartMenu();
    currentPage = "desktop";
    if (miniGames.isRunning()) {
        miniGames.stop();
        gameState.taskActive = false;
        gameState.taskProgress = 0;
        renderTask();
        updateWorkButtonState();
    }
    const shell = $("os-window-shell");
    if (shell) shell.style.display = "none";
    document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
    const tb = $("os-taskbar-active");
    if (tb) tb.innerHTML = `<span class="pc-task-hint">Робочий стіл Windows 98 SE • Натисніть на будь-яку іконку</span>`;
    computerUI.renderDesktopIcons();
};

function updateOsTaskbarClock() {
    const el = $("os-taskbar-clock");
    if (!el) return;
    const d = new Date();
    el.textContent = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
setInterval(updateOsTaskbarClock, 15000);

let sharedMusicTracks = [];
let musicTracksListener = null;

function subscribeMusicTracks() {
    if (musicTracksListener) return;
    musicTracksListener = onValue(ref(db, "musicTracks"), (snap) => {
        const val = snap.val() || {};
        sharedMusicTracks = Object.entries(val).map(([id, item]) => ({ id, ...item }));
        if (currentPage === "computer" && typeof computerUI !== "undefined") computerUI.render();
    });
}

function getOsSafeBounds() {
    const hud = document.querySelector(".os-top-hud");
    const tb = document.querySelector(".os-taskbar");
    const topSafe = hud ? Math.max(38, Math.ceil(hud.getBoundingClientRect().height) + 4) : 44;
    const botSafe = tb ? Math.max(36, Math.ceil(tb.getBoundingClientRect().height) + 4) : 40;
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 720;
    return { vw, vh, topSafe, botSafe };
}

function applyDefaultWindowBounds(shell, force = false) {
    if (!shell) return;
    if (!force && shell.dataset.positioned === "1") return;
    const { vw, vh, topSafe, botSafe } = getOsSafeBounds();
    const isMobile = vw <= 680;
    const padX = isMobile ? 10 : 24;
    const availH = Math.max(240, vh - topSafe - botSafe - (isMobile ? 12 : 16));
    const targetW = isMobile ? Math.max(260, vw - padX * 2) : Math.min(920, vw - padX * 2);
    const targetH = isMobile ? Math.max(240, Math.min(availH, Math.round(availH * 0.86))) : Math.min(640, availH);
    const targetL = Math.max(4, Math.round((vw - targetW) / 2));
    const targetT = Math.max(topSafe, Math.round(topSafe + (availH - targetH) / 2));

    shell.style.left = targetL + "px";
    shell.style.top = targetT + "px";
    shell.style.width = targetW + "px";
    shell.style.height = targetH + "px";
    shell.dataset.positioned = "1";
}

function clampOsWindowToViewport() {
    const shell = $("os-window-shell");
    if (!shell || shell.style.display === "none" || shell.classList.contains("maximized")) return;
    const { vw, vh, topSafe, botSafe } = getOsSafeBounds();
    const rect = shell.getBoundingClientRect();
    const minW = Math.min(260, vw - 12);
    const minH = Math.min(220, vh - topSafe - botSafe - 8);
    const maxW = Math.max(minW, vw - 8);
    const maxH = Math.max(minH, vh - topSafe - botSafe - 4);
    const nw = Math.max(minW, Math.min(maxW, rect.width || maxW));
    const nh = Math.max(minH, Math.min(maxH, rect.height || maxH));
    const nl = Math.max(2, Math.min(vw - Math.min(nw, 100), rect.left));
    const nt = Math.max(topSafe, Math.min(vh - botSafe - 44, rect.top));
    shell.style.width = nw + "px";
    shell.style.height = nh + "px";
    shell.style.left = nl + "px";
    shell.style.top = nt + "px";
    if (currentPage === "map" && leafletMap) leafletMap.invalidateSize();
}

window.toggleOsWindowMax = function () {
    const shell = $("os-window-shell");
    const maxBtn = $("os-win-max-btn");
    if (!shell) return;
    const isMax = shell.classList.toggle("maximized");
    if (maxBtn) maxBtn.textContent = isMax ? "❐" : "□";
    if (!isMax) clampOsWindowToViewport();
    if (currentPage === "map" && leafletMap) {
        setTimeout(() => leafletMap.invalidateSize(), 60);
    }
};

function initOsWindowDrag() {
    const handle = $("os-win-titlebar");
    const grip = $("os-resize-grip");
    const shell = $("os-window-shell");
    if (!handle || !shell || handle.dataset.dragBound) return;
    handle.dataset.dragBound = "1";

    let mode = null; // "drag" | "resize"
    let startX = 0, startY = 0, origLeft = 0, origTop = 0, origW = 0, origH = 0;

    const getPoint = (e) => {
        if (e.touches && e.touches.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
        return { x: e.clientX, y: e.clientY };
    };

    const startDrag = (e) => {
        if (e.target && e.target.closest && e.target.closest("button")) return;
        if (shell.classList.contains("maximized")) return;
        if (e.cancelable) e.preventDefault();
        const pt = getPoint(e);
        const rect = shell.getBoundingClientRect();
        mode = "drag";
        startX = pt.x; startY = pt.y;
        origLeft = rect.left; origTop = rect.top;
        shell.style.left = origLeft + "px";
        shell.style.top = origTop + "px";
    };

    const startResize = (e) => {
        if (shell.classList.contains("maximized")) return;
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const pt = getPoint(e);
        const rect = shell.getBoundingClientRect();
        mode = "resize";
        startX = pt.x; startY = pt.y;
        origLeft = rect.left; origTop = rect.top;
        origW = rect.width; origH = rect.height;
    };

    const onMove = (e) => {
        if (!mode) return;
        if (e.cancelable) e.preventDefault();
        const pt = getPoint(e);
        const { vw, vh, topSafe, botSafe } = getOsSafeBounds();
        if (mode === "drag") {
            const nx = Math.max(-Math.round((shell.offsetWidth || 300) * 0.4), Math.min(vw - 90, origLeft + (pt.x - startX)));
            const ny = Math.max(topSafe - 4, Math.min(vh - botSafe - 40, origTop + (pt.y - startY)));
            shell.style.left = nx + "px";
            shell.style.top = ny + "px";
        } else if (mode === "resize") {
            const minW = Math.min(260, vw - 12);
            const minH = Math.min(220, vh - topSafe - botSafe - 8);
            const maxW = Math.max(minW, vw - origLeft - 4);
            const maxH = Math.max(minH, vh - origTop - botSafe - 2);
            const nw = Math.max(minW, Math.min(maxW, origW + (pt.x - startX)));
            const nh = Math.max(minH, Math.min(maxH, origH + (pt.y - startY)));
            shell.style.width = nw + "px";
            shell.style.height = nh + "px";
            if (currentPage === "map" && leafletMap) leafletMap.invalidateSize();
        }
    };

    const endAction = () => {
        if (mode === "resize" && currentPage === "map" && leafletMap) {
            setTimeout(() => leafletMap.invalidateSize(), 40);
        }
        mode = null;
    };

    handle.addEventListener("pointerdown", startDrag);
    handle.addEventListener("touchstart", startDrag, { passive: false });
    if (grip) {
        grip.addEventListener("pointerdown", startResize);
        grip.addEventListener("touchstart", startResize, { passive: false });
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("pointerup", endAction);
    window.addEventListener("pointercancel", endAction);
    window.addEventListener("touchend", endAction);
    window.addEventListener("resize", clampOsWindowToViewport);
}

const computerUI = createComputerController({
    getGameState: () => gameState,
    getCurrentUser: () => currentUser,
    getPublishedTracks: () => sharedMusicTracks,
    publishMusicTrack: async ({ title, author, pattern }) => {
        await push(ref(db, "musicTracks"), {
            title,
            author,
            pattern,
            likes: 0,
            createdAt: Date.now()
        });
    },
    likeMusicTrack: async (trackId, delta = 1) => {
        if (!trackId || trackId.startsWith("starter_")) return;
        const step = Number(delta) < 0 ? -1 : 1;
        await runTransaction(ref(db, `musicTracks/${trackId}/likes`), (cur) => Math.max(0, (Number(cur) || 0) + step));
    },
    saveGame: () => saveGame(),
    openComputerPage: () => window.switchPage("computer"),
    closeToDesktop: () => window.closeOsWindow(),
    setWindowTitle: (icon, title) => setOsWindowHeader(icon, title),
    sfx,
    showToast: (msg) => setGameStatus(msg)
});

window.switchPage = function (page) {
    window.closeStartMenu();
    if (!page || page === "desktop") {
        window.closeOsWindow();
        return;
    }
    currentPage = page;
    if (page !== "work" && miniGames.isRunning()) {
        miniGames.stop();
        gameState.taskActive = false;
        gameState.taskProgress = 0;
        renderTask();
        updateWorkButtonState();
    }
    const shell = $("os-window-shell");
    if (shell) {
        shell.style.display = "flex";
        applyDefaultWindowBounds(shell);
        clampOsWindowToViewport();
    }
    initOsWindowDrag();
    const meta = OS_PAGE_META[page] || { icon: "🖥️", title: "Win98 Work" };
    setOsWindowHeader(meta.icon, meta.title);

    document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
    const pe = $("page-" + page); if (pe) pe.classList.add("active");
    if (page === "leaderboard") { loadLeaderboard(); loadOnline(); }
    if (page === "shop") renderShop();
    if (page === "mail") renderMailPage();
    if (page === "politics") renderPoliticsPage();
    if (page === "map") {
        renderMap();
        setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 80);
    }
    if (page === "bank") renderBank();
    if (page === "computer") computerUI.render();
};

function startHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    sendHeartbeat();
    heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_MS);
}
async function sendHeartbeat() {
    if (!currentUser) return;
    try { await update(ref(db, `users/${currentUser}`), { lastOnline: Date.now() }); } catch (e) {}
}

window.loadLeaderboard = async function () {
    const listEl = $("lb-list"), myRankEl = $("lb-my-rank");
    listEl.innerHTML = '<div class="lb-loading">Завантаження...</div>'; myRankEl.textContent = "—";
    try {
        const snap = await get(child(ref(db), "users"));
        if (!snap.exists()) { listEl.innerHTML = '<div class="lb-empty">Ще немає гравців</div>'; return; }
        const list = Object.entries(snap.val()).map(([name, d]) => ({
            name,
            coins: (Number(d?.clicker?.coins) || 0) + (Number(d?.clicker?.deposit?.amount) || 0)
        }));
        list.sort((a, b) => b.coins - a.coins);
        let html = "";
        list.slice(0, LEADERBOARD_LIMIT).forEach((u, i) => {
            const rank = i + 1, rc = rank === 1 ? "top1" : rank === 2 ? "top2" : rank === 3 ? "top3" : "";
            const self = u.name === currentUser;
            const medal = rank === 1 ? "🥇 " : rank === 2 ? "🥈 " : rank === 3 ? "🥉 " : "";
            html += `<div class="lb-row${self ? " self" : ""}"><span class="lb-rank ${rc}">${medal}${rank}</span>
                <span class="lb-name">${escapeHtml(u.name)}</span>
                ${!self ? `<button class="btn" onclick="openComposeMail('${escapeHtml(u.name)}', 'Привіт!')" style="min-height:22px;min-width:auto;padding:1px 6px;font-size:10px" title="Написати / Переслати гроші / Запросити на роботу">📧</button>` : ""}
                <span class="lb-coins">${formatNumberFull(u.coins)}</span></div>`;
        });
        listEl.innerHTML = html;
        const idx = list.findIndex(u => u.name === currentUser);
        myRankEl.textContent = idx >= 0 ? `Ваше місце: #${idx + 1} з ${list.length} (гаманець + депозит)` : "Вас немає в списку";
    } catch (e) { listEl.innerHTML = '<div class="lb-empty">Помилка</div>'; }
};

window.loadOnline = async function () {
    const listEl = $("online-list"), countEl = $("online-count");
    listEl.innerHTML = '<div class="lb-loading">Завантаження...</div>'; countEl.textContent = "—";
    try {
        const snap = await get(child(ref(db), "users"));
        if (!snap.exists()) { listEl.innerHTML = '<div class="lb-empty">Немає гравців</div>'; countEl.textContent = "0 онлайн"; return; }
        const now = Date.now();
        const online = Object.entries(snap.val())
            .map(([name, d]) => ({
                name,
                coins: (Number(d?.clicker?.coins) || 0) + (Number(d?.clicker?.deposit?.amount) || 0),
                lastOnline: Number(d?.lastOnline) || 0,
                online: (now - (Number(d?.lastOnline) || 0)) < ONLINE_THRESHOLD_MS
            }))
            .filter(u => u.online)
            .sort((a, b) => a.name === currentUser ? -1 : b.name === currentUser ? 1 : b.lastOnline - a.lastOnline);
        if (!online.length) { listEl.innerHTML = '<div class="lb-empty">Нікого немає онлайн</div>'; countEl.textContent = "0 онлайн"; return; }
        let html = "";
        online.forEach(u => {
            const self = u.name === currentUser;
            html += `<div class="online-row${self ? " self" : ""}"><span class="online-dot"></span>
                <span class="lb-name">${escapeHtml(u.name)}${self ? " (ви)" : ""}</span>
                <span class="lb-coins">${formatNumberFull(u.coins)}</span>
                <span class="muted" style="min-width:70px;text-align:right">${formatTimeAgo(u.lastOnline)}</span></div>`;
        });
        listEl.innerHTML = html; countEl.textContent = online.length + " онлайн";
    } catch (e) { listEl.innerHTML = '<div class="lb-empty">Помилка</div>'; }
};

window.logout = async function () {
    if (!currentUser) return;
    miniGames.stop();
    await saveGame();
    try { await update(ref(db, `users/${currentUser}`), { lastOnline: Date.now() }); } catch (e) {}
    try { localStorage.removeItem("w95_user"); localStorage.removeItem("w95_hash"); } catch (e) {}
    if (saveTimer) clearInterval(saveTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (courseTimerInterval) clearInterval(courseTimerInterval);
    if (creditTimerInterval) clearInterval(creditTimerInterval);
    if (cooldownIntervalId) clearInterval(cooldownIntervalId);
    if (dataListener) { dataListener(); dataListener = null; }
    if (mapListener) { mapListener(); mapListener = null; }
    if (mailInboxListener) { mailInboxListener(); mailInboxListener = null; }
    if (mailSentListener) { mailSentListener(); mailSentListener = null; }
    if (policyListener) { policyListener(); policyListener = null; }
    if (govListener) { govListener(); govListener = null; }
    currentUser = "";
    userInboxMail = {}; userSentMail = {}; lastUnreadMailCount = 0; activeHistoryContact = "";
    if ($("admin-wipe-btn")) $("admin-wipe-btn").style.display = "none";
    gameState = {
        coins: 0, jobIndex: 0, xp: 0,
        privateJobIndex: 0, privateXp: 0, employer: "none",
        taskProgress: 0, taskActive: false,
        activeCourseId: null, courseStartTime: 0, coursePaused: false, courseRemainingMs: 0,
        bohdanDiscountUsedAt: 0,
        completedCourses: [], xpBoost: 0,
        lastRentAt: 0,
        credit: { amount: 0, takenAt: 0, dueAt: 0, overdue: false, lastPenaltyAt: 0 },
        deposit: { amount: 0, lastInterestAt: 0, totalEarned: 0 }
    };
    sharedPlots = {}; selectedPlotId = null; selectedBizPlotId = null; selectedLiveShiftPlotId = null;
    $("game-screen").classList.remove("active");
    $("auth-window").style.display = "flex";
    $("auth-username").value = $("auth-password").value = $("auth-password2").value = "";
    switchAuthTab("login"); setStatus("Вихід виконано");
};

window.addEventListener("beforeunload", () => {
    if (currentUser) {
        try {
            update(ref(db, `users/${currentUser}/clicker`), {
                coins: gameState.coins,
                jobIndex: gameState.jobIndex,
                xp: gameState.xp,
                privateJobIndex: 0,
                privateXp: gameState.privateXp,
                employer: gameState.employer,
                taskProgress: gameState.taskProgress,
                taskActive: gameState.taskActive,
                activeCourseId: gameState.activeCourseId,
                courseStartTime: gameState.courseStartTime,
                coursePaused: Boolean(gameState.coursePaused),
                courseRemainingMs: Number(gameState.courseRemainingMs) || 0,
                bohdanDiscountUsedAt: Number(gameState.bohdanDiscountUsedAt) || 0,
                completedCourses: gameState.completedCourses,
                xpBoost: gameState.xpBoost,
                lastRentAt: gameState.lastRentAt || Date.now(),
                credit: gameState.credit,
                deposit: gameState.deposit
            });
            update(ref(db, `users/${currentUser}`), { lastOnline: Date.now() });
        } catch (e) {}
    }
});

(async function autoLogin() {
    try {
        const u = localStorage.getItem("w95_user"), h = localStorage.getItem("w95_hash");
        if (!u || !h) return;
        const snap = await get(child(ref(db), `users/${u}`));
        if (snap.exists() && snap.val().password === h) {
            currentUser = u;
            try { await update(ref(db, `users/${u}`), { lastOnline: Date.now() }); } catch (e) {}
            startGame();
        } else { localStorage.removeItem("w95_user"); localStorage.removeItem("w95_hash"); }
    } catch (e) {}
})();

document.addEventListener("DOMContentLoaded", () => {
    switchAuthTab("login");
    $("auth-username").focus();
    console.log("%cWin98 SE Work v" + APP_VERSION, "color:#000080;font-weight:bold;font-family:monospace");
});