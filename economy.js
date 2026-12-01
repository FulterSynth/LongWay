// ===== ECONOMY.JS — Чисті розрахунки економіки, форматування та хелпери (v8.0.0) =====
import {
    PRIVATE_ORDER_STAGE_LABELS,
    INDUSTRIAL_ORDER_STAGE_LABELS,
    ZONE_INFO,
    LEGACY_IND_BUILDINGS,
    COURSES,
    MAP_BUILDINGS,
    MAP_PLOTS_BASE,
    INDUSTRIAL_UPGRADES,
    BOHDAN_ACTIVE_MS,
    BOHDAN_CYCLE_MS,
    BOHDAN_CYCLE_EPOCH,
    WAVE_INTERVAL_MS
} from "./config.js?v=10.0.0";

export function formatNumber(n) {
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return sign + (abs / 1e3).toFixed(1) + "K";
    return sign + Math.floor(abs).toString();
}

export function formatNumberFull(n) {
    const sign = n < 0 ? "-" : "";
    return sign + Math.floor(Math.abs(n)).toLocaleString("uk-UA");
}

export function formatTimeAgo(ts) {
    if (!ts) return "—";
    const d = Date.now() - ts;
    if (d < 60000) return "щойно";
    if (d < 3600000) return Math.floor(d / 60000) + " хв тому";
    if (d < 86400000) return Math.floor(d / 3600000) + " год тому";
    return Math.floor(d / 86400000) + " дн тому";
}

export function formatDuration(ms) {
    if (ms <= 0) return "0:00:00";
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
}

export function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function formatPlotCoords(plot) {
    if (!plot) return "—";
    return `${plot.lat.toFixed(4)}°N, ${plot.lng.toFixed(4)}°E`;
}

export function getStageLabelsForZone(zone) {
    return zone === "industrial" ? INDUSTRIAL_ORDER_STAGE_LABELS : PRIVATE_ORDER_STAGE_LABELS;
}

export function getBotMinWage(buildingDef) {
    const base = buildingDef ? buildingDef.defaultWage : 15;
    return Math.max(15, Math.round(base * 1.25));
}

export function countPlotBots(ownedData) {
    if (!ownedData || !ownedData.workers) return 0;
    return Object.values(ownedData.workers).filter(w => w && w.isBot).length;
}

export function getBuildingTierIndex(zone, buildingId) {
    if (zone === "industrial") {
        if (buildingId === "auto_weld" || buildingId === "light_bakery") return 0;
        if (buildingId === "heavy_concrete" || buildingId === "light_textile" || buildingId === "logistics") return 1;
        if (buildingId === "heavy_plant" || buildingId === "light_pack" || buildingId === "factory") return 2;
        if (buildingId === "ind_plant") return 3;
        return 0;
    }
    const zInfo = ZONE_INFO[zone];
    if (!zInfo || !buildingId) return 0;
    return Math.max(0, zInfo.buildings.findIndex(b => b.id === buildingId));
}

export function getBuildingDef(zone, buildingId) {
    if (!buildingId) return null;
    const zInfo = ZONE_INFO[zone];
    if (!zInfo) return null;
    const found = zInfo.buildings.find(b => b.id === buildingId);
    if (found) return found;
    if (zone === "industrial" && LEGACY_IND_BUILDINGS[buildingId]) return LEGACY_IND_BUILDINGS[buildingId];
    return null;
}

export function getSupplyUnitCost(buildingDef) {
    const baseCheck = buildingDef ? buildingDef.clickProfit : 24;
    return Math.max(2, Math.round(baseCheck * 0.18));
}

export function getIndustrialUpgradeBonuses(ownedData) {
    const upgs = (ownedData && ownedData.upgrades) ? ownedData.upgrades : {};
    let outputBonus = 0;
    let storageMult = 1;
    INDUSTRIAL_UPGRADES.forEach(u => {
        if (upgs[u.id]) {
            outputBonus += Number(u.outputBonus) || 0;
            storageMult += Number(u.storageMult) || 0;
        }
    });
    return { outputBonus, storageMult };
}

export function getSupplyMaxCapacity(zone, buildingId, ownedData = null) {
    const zInfo = ZONE_INFO[zone];
    if (!zInfo || !buildingId) return 60;
    const idx = getBuildingTierIndex(zone, buildingId);
    if (zone === "commercial") return [80, 150, 240, 400][Math.max(0, idx)] || 80;
    if (zone === "residential") return [45, 85, 140, 220][Math.max(0, idx)] || 45;
    const base = [70, 130, 210, 350][Math.max(0, idx)] || 70;
    const mult = ownedData ? getIndustrialUpgradeBonuses(ownedData).storageMult : 1;
    return Math.round(base * mult);
}

export function getFinishedGoodsMaxCapacity(buildingId, ownedData = null) {
    const zInfo = ZONE_INFO.industrial;
    if (!zInfo || !buildingId) return 120;
    const idx = getBuildingTierIndex("industrial", buildingId);
    const base = [120, 220, 360, 600][Math.max(0, idx)] || 120;
    const mult = ownedData ? getIndustrialUpgradeBonuses(ownedData).storageMult : 1;
    return Math.round(base * mult);
}

export function getBaseClientsPerHour(zone, buildingId) {
    const zInfo = ZONE_INFO[zone];
    if (!zInfo || !buildingId) return 15;
    const idx = getBuildingTierIndex(zone, buildingId);
    if (zone === "residential") return [10, 18, 30, 48][Math.max(0, idx)] || 10;
    if (zone === "commercial")  return [28, 52, 90, 145][Math.max(0, idx)] || 28;
    return [24, 42, 72, 120][Math.max(0, idx)] || 24;
}

export function getCommercialStaffFlowBonus(ownedData) {
    if (!ownedData || !ownedData.workers) return 0;
    let flowAdd = 0;
    Object.values(ownedData.workers).forEach(w => {
        const list = Array.isArray(w?.completedCourses) ? w.completedCourses : [];
        list.forEach(cid => {
            const c = COURSES.find(x => x.id === cid && x.category === "commercial");
            if (c && c.flowBonus) flowAdd += c.flowBonus;
        });
    });
    return Math.min(80, flowAdd);
}

export function getCurrentWaveSecLeft() {
    return Math.max(1, 120 - Math.floor((Date.now() % WAVE_INTERVAL_MS) / 1000));
}

export function getWorkerZoneSkillBonusPct(completedList, plotZone) {
    if (!Array.isArray(completedList) || !completedList.length) return 0;
    let totalPct = 0;
    completedList.forEach(cid => {
        const c = COURSES.find(x => x.id === cid);
        if (c && c.category === plotZone) totalPct += (Number(c.zoneBoost) || 0);
    });
    return totalPct;
}

export function geoDistMeters(lat1, lng1, lat2, lng2) {
    const dLat = (lat2 - lat1) * 111320;
    const dLng = (lng2 - lng1) * 111320 * Math.cos(lat1 * Math.PI / 180);
    return Math.sqrt(dLat * dLat + dLng * dLng);
}

export function getBuildingProximityBonus(plot) {
    let bonus = 0;
    MAP_BUILDINGS.forEach(b => {
        if (b.secretZoom) return;
        const d = geoDistMeters(plot.lat, plot.lng, b.lat, b.lng);
        if (d < 450) bonus += 35;
        else if (d < 850) bonus += 15;
        else if (d < 1300) bonus += 5;
    });
    return bonus;
}

export function getDensityBonus(plot) {
    let count = 0;
    MAP_PLOTS_BASE.forEach(other => {
        if (other.id === plot.id) return;
        if (geoDistMeters(plot.lat, plot.lng, other.lat, other.lng) < 550) count++;
    });
    return Math.min(30, count * 4);
}

export function getPlotNeighbors(plotId) {
    const a = MAP_PLOTS_BASE.find(p => p.id === plotId);
    if (!a) return [];
    return MAP_PLOTS_BASE.filter(b => b.id !== plotId && geoDistMeters(a.lat, a.lng, b.lat, b.lng) < 550).map(b => b.id);
}

export function countOwnedNeighbors(plotId, owners) {
    return getPlotNeighbors(plotId).filter(id => owners && owners[id] && owners[id].owner && !owners[id].wiped).length;
}

export function calcPlotPrice(plot, owners) {
    const zInfo = ZONE_INFO[plot.zone] || ZONE_INFO.residential;
    const proximity = getBuildingProximityBonus(plot);
    const density = getDensityBonus(plot);
    const neighbors = countOwnedNeighbors(plot.id, owners);
    const totalMultiplier = 1 + (proximity + density + neighbors * 10) / 100;
    return Math.floor(zInfo.basePrice * totalMultiplier);
}

export function getBohdanGlobalSchedule() {
    const pos = ((Date.now() - BOHDAN_CYCLE_EPOCH) % BOHDAN_CYCLE_MS + BOHDAN_CYCLE_MS) % BOHDAN_CYCLE_MS;
    const isWorking = pos < BOHDAN_ACTIVE_MS;
    const remainingMs = isWorking ? (BOHDAN_ACTIVE_MS - pos) : (BOHDAN_CYCLE_MS - pos);
    return { isWorking, remainingMs };
}

export function createDefaultCityGov() {
    return {
        phase: "none",
        treasury: 20000,
        inDeficit: false,
        lastUpkeepAt: Date.now(),
        mayor: null,
        termStartAt: 0,
        termEndAt: 0,
        lastSalaryClaimAt: 0,
        lastMayor: null,
        consecutiveTerms: 0,
        termStats: { taxCollected: 0, upkeepSpent: 0, salaryPaid: 0, stolenTotal: 0, rezonedCount: 0, deficitHours: 0 },
        impeachVotes: {},
        election: null,
        lastTermReport: null,
        zoneOverrides: {}
    };
}
