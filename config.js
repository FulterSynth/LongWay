// ===== CONFIG.JS — Усі константи, баланс, будівлі, курси, мапа Ковеля (v8.0.0) =====
export const APP_VERSION = "10.0.0";
export const SAVE_INTERVAL_MS = 5000;
export const HEARTBEAT_MS = 30000;
export const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;
export const LEADERBOARD_LIMIT = 100;

export const HOUR_MS = 3600000;
export const DEPOSIT_RATE_PER_HOUR = 0.003; // +0.3% на годину

// Глобальний цикл Богдана Поліщука ДЛЯ ВСІХ: 24 год продає перші 2 пром. курси (-10%), 24 год відпочиває
export const BOHDAN_ACTIVE_MS = 24 * 60 * 60 * 1000;
export const BOHDAN_REST_MS = 24 * 60 * 60 * 1000;
export const BOHDAN_CYCLE_MS = BOHDAN_ACTIVE_MS + BOHDAN_REST_MS;
export const BOHDAN_CYCLE_EPOCH = Date.UTC(2026, 10, 16, 0, 0, 0);
export const BOHDAN_DISCOUNT_MULT = 0.90;

export const ORDER_STEPS_REQUIRED = 5;
export const PRIVATE_STEP_COOLDOWN_MS = 1600;
export const PRIVATE_ORDER_COOLDOWN_MS = 7000;
export const MUNICIPAL_STEP_COOLDOWN_MS = 1200;
export const MUNICIPAL_ORDER_COOLDOWN_MS = 4500;
export const MUNICIPAL_TASK_REWARD = 5;

export const PRIVATE_ORDER_STAGE_LABELS = [
    "Крок 1/5: Прийняти замовлення клієнта",
    "Крок 2/5: Підготувати товар / матеріали зі складу",
    "Крок 3/5: Перевірити якість і комплектацію",
    "Крок 4/5: Пробити чек через касу",
    "Крок 5/5: Видати готове замовлення клієнту"
];

export const INDUSTRIAL_ORDER_STAGE_LABELS = [
    "Крок 1/5: Завантажити сировину на лінію",
    "Крок 2/5: Запустити верстати / цех",
    "Крок 3/5: Технічний контроль партії",
    "Крок 4/5: Фасування готової продукції",
    "Крок 5/5: Відвантажити на склад збуту"
];

export const OWNER_ASSIGNED_TITLES = [
    "Новачок",
    "Робітник зміни",
    "Старший зміни",
    "Провідний фахівець",
    "Керуючий філією",
    "Права рука власника"
];

export const BOT_ORDER_INTERVAL_MS = 75000;
export const MAX_BOT_QUOTA_PER_PLOT = 2;
export const MAX_BOT_OFFLINE_MS = 24 * 60 * 60 * 1000;

export const STATE_BOT_CANDIDATES = [
    { id: "bot_vasyl", name: "Василь_Бот_ЦЗ", title: "Квотний різноробочий", desc: "Звичайний різноробочий із ЦЗ. Повільний (75с/замовл.), без дипломів, мінімальна держставка." },
    { id: "bot_petro", name: "Петро_Бот_ЦЗ",  title: "Квотний різноробочий", desc: "Звичайний різноробочий по квоті. Працює без бонусів — живий гравець у 6 разів швидший!" },
    { id: "bot_ivan",  name: "Іван_Бот_ЦЗ",   title: "Квотний різноробочий", desc: "Звичайний різноробочий Ковельського ЦЗ для підстраховки, коли немає живих працівників." }
];

export const ZONE_SUPPLY_NAMES = {
    residential: "🧱 Будматеріали і запчастини",
    commercial:  "🥐 Продукти та товари",
    industrial:  "🔩 Первинна сировина"
};

export const ZONE_ROLE_DESCRIPTIONS = {
    residential: "🏡 Мало клієнтів, зате високий чек. Курси піднімають чек замовлення.",
    commercial:  "🏪 Багато клієнтів, менший чек. Курси дають допродаж і більше місць у черзі.",
    industrial:  "🏭 Виробляє товар (2–4 од./цикл) для Жилої (🟩 Тяжка) або Комерції (🟦 Легка)."
};

export const BUSINESS_UPGRADES = [
    { id: "parking",  name: "🅿️ Власна парковка",          cost: 12000, clientBonus: 15, badge: "+15 місць черги", desc: "Назавжди розширює чергу на +15 місць і прискорює 2-хвилинні хвилі (+60/год)." },
    { id: "ramp",     name: "♿ Пандус і доступність",     cost: 15000, clientBonus: 15, badge: "+15 місць черги", desc: "Безбар'єрний вхід. Назавжди додає +15 місць черги та прискорює хвилі (+60/год)." },
    { id: "cameras",  name: "📹 Камери безпеки і Wi-Fi",   cost: 24000, clientBonus: 20, badge: "+20 місць черги", desc: "Довіра клієнтів: +20 місць черги назавжди та +60..+90/год до потоку." },
    { id: "climate",  name: "❄️ Кондиціонер і зона очікування", cost: 38000, clientBonus: 25, badge: "+25 місць черги", desc: "Комфортне очікування: +25 місць черги назавжди та +90/год до потоку." }
];

export const INDUSTRIAL_UPGRADES = [
    { id: "ind_line",      name: "⚙️ Автоматизована лінія",        cost: 1200, outputBonus: 1, storageMult: 0,    desc: "+1 од. готової продукції за кожен цикл виробництва" },
    { id: "ind_warehouse", name: "📦 Розширений логістичний склад", cost: 2200, outputBonus: 0, storageMult: 0.60, desc: "+60% місткості складу готової продукції та сировини" },
    { id: "ind_press",     name: "🏗️ Потужні верстати та преси",    cost: 4200, outputBonus: 2, storageMult: 0,    desc: "+2 од. готової продукції за кожен цикл виробництва" }
];

export const BUSINESS_ADS = [
    { id: "flyers", name: "📢 Листівки біля ЦУМу",       durationMs: 3600000,  hours: 1, multPct: 50,  instantClients: 20, costFactor: 0.55, badge: "+20 одразу, +50% (1 год)", desc: "Миттєво додає +20 клієнтів у спільну чергу і прискорює хвилі на +50% на 1 год." },
    { id: "radio",  name: "📻 Ролик на Радіо Ковель",    durationMs: 7200000,  hours: 2, multPct: 80,  instantClients: 45, costFactor: 0.52, badge: "+45 одразу, +80% (2 год)", desc: "Миттєво додає +45 клієнтів у спільну чергу і прискорює хвилі на +80% на 2 год." },
    { id: "social", name: "📱 Таргет в Instagram/FB",    durationMs: 10800000, hours: 3, multPct: 120, instantClients: 90, costFactor: 0.48, badge: "+90 одразу, x2.2 (3 год)", desc: "Миттєво додає +90 клієнтів у спільну чергу і прискорює хвилі у 2.2 раза на 3 год." }
];

export const WAVE_INTERVAL_MS = 120000; // 2 хвилини (30 хвиль на годину)

export const DEFAULT_CITY_TAX_POLICY = {
    residential: { turnoverTaxPct: 8,  landTaxPct: 0.4 },
    commercial:  { turnoverTaxPct: 12, landTaxPct: 0.5 },
    industrial:  { turnoverTaxPct: 16, landTaxPct: 0.6 },
    updatedAt: 0,
    updatedBy: "Міська рада Ковеля"
};

export const ELECTION_DURATION_MS = 24 * 60 * 60 * 1000;
export const MAYOR_TERM_MS = 14 * 24 * 60 * 60 * 1000;
export const MAYOR_MIN_CAPITAL = 25000;
export const MAYOR_MAX_CONSECUTIVE_TERMS = 2;
export const CITY_UPKEEP_PER_HOUR = 450;
export const MAYOR_SALARY_PER_HOUR = 250;
export const REZONE_PLOT_COST = 10000;
export const IMPEACHMENT_VOTES_REQUIRED = 3;

export const COURSES = [
    { id: "basics", category: "it", name: "Основи програмування", price: 800, durationMs: 3600000, boost: 10, zoneBoost: 0, desc: "Крок 1: Базовий курс для вступу в КовельКорп" },
    { id: "algorithms", category: "it", name: "Алгоритми та структури даних", price: 3500, durationMs: 10800000, boost: 15, zoneBoost: 0, desc: "Крок 2: Потрібен для звання Junior QA та Junior Developer" },
    { id: "cleancode", category: "it", name: "Clean Code (книга)", price: 9000, durationMs: 18000000, boost: 20, zoneBoost: 0, desc: "Крок 3: Потрібен для звання Middle Developer" },
    { id: "sysdesign", category: "it", name: "Системний дизайн", price: 22000, durationMs: 28800000, boost: 25, zoneBoost: 0, desc: "Крок 4: Потрібен для звання Senior Developer" },
    { id: "leadership", category: "it", name: "Лідерство і менеджмент", price: 45000, durationMs: 43200000, boost: 30, zoneBoost: 0, desc: "Крок 5: Потрібен для звання Team Lead" },
    { id: "architecture", category: "it", name: "Архітектура високих навантажень", price: 90000, durationMs: 64800000, boost: 40, zoneBoost: 0, desc: "Крок 6: Потрібен для звання Tech Lead та CTO" },

    { id: "res_plumber", category: "residential", name: "Сантехніка та водопровід ОСББ", price: 450, durationMs: 900000, boost: 0, zoneBoost: 6, desc: "Піднімає чек клієнта на +6% у Житловій зоні" },
    { id: "res_electric", category: "residential", name: "Електромонтаж побутових мереж", price: 1200, durationMs: 1800000, boost: 0, zoneBoost: 10, desc: "+10% до чека замовлення у Житловій зоні" },
    { id: "res_landscape", category: "residential", name: "Благоустрій двору та озеленення", price: 2800, durationMs: 2700000, boost: 0, zoneBoost: 15, desc: "+15% до чека у Житловій зоні" },
    { id: "res_repair", category: "residential", name: "Майстер ремонту квартир під ключ", price: 5500, durationMs: 3600000, boost: 0, zoneBoost: 20, desc: "+20% до чека у Житловій зоні" },
    { id: "res_osbb", category: "residential", name: "Управління ОСББ та інженерія ЖК", price: 9500, durationMs: 5400000, boost: 0, zoneBoost: 27, desc: "+27% до вартості замовлення у Житловій зоні" },

    { id: "com_cashier", category: "commercial", name: "Касова справа та швидкий допродаж", price: 550, durationMs: 900000, boost: 0, zoneBoost: 6, flowBonus: 3, desc: "+6% до обсягу продажу, +3 місця в черзі" },
    { id: "com_barista", category: "commercial", name: "Бариста, піцайоло та комбо-меню", price: 1500, durationMs: 1800000, boost: 0, zoneBoost: 10, flowBonus: 4, desc: "+10% до обсягу продажу, +4 місця в черзі" },
    { id: "res_trade", category: "commercial", name: "Товарознавство та гарячі полиці", price: 3400, durationMs: 2700000, boost: 0, zoneBoost: 15, flowBonus: 5, desc: "+15% до обсягу продажу, +5 місць у черзі" },
    { id: "com_marketing", category: "commercial", name: "Торговий маркетинг і Upsell-продажі", price: 6800, durationMs: 3600000, boost: 0, zoneBoost: 20, flowBonus: 6, desc: "+20% до обсягу продажу, +6 місць у черзі" },
    { id: "com_admin", category: "commercial", name: "Топ-менеджер ТРЦ та роздрібних мереж", price: 12000, durationMs: 5400000, boost: 0, zoneBoost: 27, flowBonus: 8, desc: "+27% до обсягу продажу, +8 місць у черзі" },

    { id: "ind_safety", category: "industrial", name: "Охорона праці та безвідходний розкрій", price: 650, durationMs: 900000, boost: 0, zoneBoost: 10, isWelding: true, bohdanOffer: true, desc: "+10% до виходу готової продукції з тієї ж сировини" },
    { id: "ind_welding", category: "industrial", name: "Електрогазозварювання (MIG/MAG) і штамп", price: 1800, durationMs: 1800000, boost: 0, zoneBoost: 15, isWelding: true, bohdanOffer: true, desc: "+15% до виходу готової продукції за зміну" },
    { id: "ind_forklift", category: "industrial", name: "Аргонодугове зварювання (TIG) та лінії", price: 4200, durationMs: 2700000, boost: 0, zoneBoost: 20, isWelding: true, desc: "+20% до виходу готової продукції" },
    { id: "ind_cnc", category: "industrial", name: "Оператор верстатів з ЧПК і ліній легпрому", price: 8500, durationMs: 3600000, boost: 0, zoneBoost: 25, isWelding: true, desc: "+25% до виходу готової продукції за цикл" },
    { id: "ind_chief", category: "industrial", name: "Головний технолог заводу і комбінату", price: 15000, durationMs: 5400000, boost: 0, zoneBoost: 30, isWelding: true, desc: "+30% випуску (усі 5 курсів дають 4 од. замість 2!)" }
];

export const JOBS = [
    { name: "Стажер", pay: 1, xpNeeded: 500, taskClicks: 10, taskReward: 5, creditLimit: 15000, reqCourse: "basics" },
    { name: "Оператор підтримки", pay: 3, xpNeeded: 1500, taskClicks: 15, taskReward: 18, creditLimit: 35000, reqCourse: "basics" },
    { name: "Junior QA", pay: 8, xpNeeded: 4000, taskClicks: 22, taskReward: 60, creditLimit: 75000, reqCourse: "algorithms" },
    { name: "Junior Developer", pay: 20, xpNeeded: 10000, taskClicks: 30, taskReward: 180, creditLimit: 150000, reqCourse: "algorithms" },
    { name: "Middle Developer", pay: 50, xpNeeded: 25000, taskClicks: 40, taskReward: 500, creditLimit: 350000, reqCourse: "cleancode" },
    { name: "Senior Developer", pay: 120, xpNeeded: 60000, taskClicks: 55, taskReward: 1500, creditLimit: 800000, reqCourse: "sysdesign" },
    { name: "Team Lead", pay: 300, xpNeeded: 150000, taskClicks: 75, taskReward: 4500, creditLimit: 1800000, reqCourse: "leadership" },
    { name: "Tech Lead", pay: 700, xpNeeded: 400000, taskClicks: 100, taskReward: 12000, creditLimit: 4000000, reqCourse: "architecture" },
    { name: "CTO", pay: 1500, xpNeeded: 0, taskClicks: 140, taskReward: 35000, creditLimit: 10000000, reqCourse: "architecture" }
];

export const ZONE_INFO = {
    residential: {
        name: "🏡 Житлова зона",
        shortName: "Житлова",
        basePrice: 15000,
        fillFree: "#2ecc71",
        borderFree: "#0b5e28",
        desc: "Клієнтів небагато, зате високий чек! Споживає будматеріали з Тяжкої промзони.",
        buildings: [
            { id: "kiosk", name: "Комунальна майстерня двору (ЖЕК)", icon: "🛠️", cost: 22000, income: 250, defaultWage: 15, clickProfit: 32 },
            { id: "house", name: "Дуплекси та Таунхаус-кооператив", icon: "🏘️", cost: 60000, income: 680, defaultWage: 30, clickProfit: 68 },
            { id: "apartments", name: "Житловий комплекс «Турія-Парк» (ОСББ)", icon: "🏢", cost: 150000, income: 1750, defaultWage: 62, clickProfit: 140 },
            { id: "res_elite", name: "Елітний мікрорайон «Ковель-Резиденс»", icon: "🏰", cost: 360000, income: 4300, defaultWage: 130, clickProfit: 290 }
        ]
    },
    commercial: {
        name: "🏪 Комерційна зона",
        shortName: "Комерційна",
        basePrice: 55000,
        fillFree: "#2980ff",
        borderFree: "#003080",
        desc: "Великий потік покупців і допродаж! Закуповує продукти у Легкої промзони.",
        buildings: [
            { id: "cafe", name: "Пекарня та Міні-маркет «Свіжа випічка»", icon: "🥐", cost: 75000, income: 880, defaultWage: 24, clickProfit: 48 },
            { id: "mall", name: "Ресторан-Піцерія «Класік»", icon: "🍕", cost: 210000, income: 2500, defaultWage: 55, clickProfit: 110 },
            { id: "it_hub", name: "Гіпермаркет та Торговий Пасаж", icon: "🛒", cost: 520000, income: 6800, defaultWage: 125, clickProfit: 245 },
            { id: "com_plaza", name: "ТРЦ «Ковель-Плаза» & Бізнес-Хол", icon: "🏬", cost: 1150000, income: 15500, defaultWage: 260, clickProfit: 510 }
        ]
    },
    industrial: {
        name: "🏭 Промислова зона",
        shortName: "Промислова",
        basePrice: 180000,
        fillFree: "#ff7722",
        borderFree: "#7a2200",
        desc: "Розвилка на 2 гілки: 🟩 Тяжка пром (для Жилої) або 🟦 Легка пром (для Комерції).",
        buildings: [
            { id: "auto_weld",      indBranch: "heavy", targetZone: "residential", name: "Зварювальний цех і Металопрокат",          icon: "🔧", cost: 220000,  income: 2900,  defaultWage: 88,  clickProfit: 170, indType: "🟩 Тяжка пром (для Жилої)", productOutput: "🧱 Металоконструкції, труби й запчастини" },
            { id: "heavy_concrete", indBranch: "heavy", targetZone: "residential", name: "Цегельно-бетонний завод",                  icon: "🧱", cost: 580000,  income: 7800,  defaultWage: 195, clickProfit: 380, indType: "🟩 Тяжка пром (для Жилої)", productOutput: "🧱 Будматеріали, цегла й бетон для ЖК" },
            { id: "heavy_plant",    indBranch: "heavy", targetZone: "residential", name: "Завод «КовельТяжМаш»",                     icon: "🏭", cost: 1450000, income: 19500, defaultWage: 400, clickProfit: 790, indType: "🟩 Тяжка пром (для Жилої)", productOutput: "🏗️ Інженерні вузли й будматеріали оптом" },
            { id: "light_bakery",   indBranch: "light", targetZone: "commercial",  name: "Млин і Пекарський цех",                    icon: "🥖", cost: 220000,  income: 2900,  defaultWage: 88,  clickProfit: 170, indType: "🟦 Легка / Харчова пром (для Комерції)", productOutput: "🥐 Борошно, тісто та свіжа випічка" },
            { id: "light_textile",  indBranch: "light", targetZone: "commercial",  name: "Продовольчий комбінат «КовельСмак»",       icon: "🧀", cost: 580000,  income: 7800,  defaultWage: 195, clickProfit: 380, indType: "🟦 Легка / Харчова пром (для Комерції)", productOutput: "🧀 Сир, соуси, напівфабрикати й напої" },
            { id: "light_pack",     indBranch: "light", targetZone: "commercial",  name: "Продовольчо-товарна база «КовельЛегПром»", icon: "📦", cost: 1450000, income: 19500, defaultWage: 400, clickProfit: 790, indType: "🟦 Легка / Харчова пром (для Комерції)", productOutput: "🛒 Продукти, напої, упаковка й товари для ТРЦ" }
        ]
    }
};

export const LEGACY_IND_BUILDINGS = {
    logistics: { id: "logistics", indBranch: "light", targetZone: "commercial", name: "Продовольчий комбінат «КовельСмак»", icon: "🧀", cost: 580000,  income: 7800,  defaultWage: 195, clickProfit: 380, indType: "🟦 Легка / Харчова пром (для Комерції)", productOutput: "🧀 Продукти і напівфабрикати" },
    factory:   { id: "factory",   indBranch: "light", targetZone: "commercial", name: "Продовольчо-товарна база «КовельЛегПром»", icon: "📦", cost: 1350000, income: 19500, defaultWage: 390, clickProfit: 760, indType: "🟦 Легка / Харчова пром (для Комерції)", productOutput: "🛒 Продукти та товари для ТРЦ" },
    ind_plant: { id: "ind_plant", indBranch: "both",  targetZone: "all",        name: "Промкомбінат «КовельПромМаш»", icon: "🏭", cost: 2900000, income: 44000, defaultWage: 800, clickProfit: 1550, indType: "Універсальний комбінат", productOutput: "📦 Матеріали та товари" }
};

export const DOBRE_MENU = [
    { id: "pepperoni", name: "🍕 Піца Пепероні", price: 20, desc: "Гаряча піца з пепероні просто для душі! Особливих бонусів не дає — чисто прікольчік.", effect: "fun_only" },
    { id: "espresso",  name: "☕ Еспресо «DOBRE»", price: 25, desc: "Миттєво знімає перерву (кулдаун) на роботі!", effect: "reset_cooldown" },
    { id: "croissant", name: "🥐 Капучино + Французький круасан", price: 120, desc: "Знімає кулдаун роботи та скорочує час навчання на курсі на 10 хв!", effect: "boost_course_10m" },
    { id: "lunch",     name: "🍲 Фірмовий ланч «DOBRE на Косачів, 4а»", price: 340, desc: "Знімає кулдаун роботи та скорочує час поточного курсу на 35 хв!", effect: "boost_course_35m" }
];

export const KOVEL_CENTER = [51.2135, 24.7060];
export const KOVEL_BOUNDS = [[51.1860, 24.6480], [51.2420, 24.7620]];

export const MAP_BUILDINGS = [
    { id: "bank",   name: "КовельБанк 98",        icon: "🏦", cls: "bank",   lat: 51.2121, lng: 24.7102, sub: "Кредити та Депозити", secretZoom: false },
    { id: "corp",   name: "КовельКорп",           icon: "🏢", cls: "corp",   lat: 51.2208, lng: 24.7120, sub: "IT-Корпорація",       secretZoom: false },
    { id: "bohdan", name: "Дім Богдана Поліщука", icon: "👨‍🏭", cls: "bohdan", lat: 51.2226, lng: 24.7392, sub: "вул. Миколайчука, 100", secretZoom: true },
    { id: "dobre",  name: 'Кафе "DOBRE"',         icon: "☕", cls: "dobre",  lat: 51.2149, lng: 24.7114, sub: "вул. Косачів, 4а",     secretZoom: true }
];

export const MAP_PLOTS_BASE = [
    { id: 0,  zone: "commercial",  name: "Незалежності (ЦУМ)",       lat: 51.2138, lng: 24.7055, dLat: 0.0010, dLng: 0.0017 },
    { id: 1,  zone: "commercial",  name: "Парк Шевченка (Набережна)",lat: 51.2142, lng: 24.7001, dLat: 0.0011, dLng: 0.0018 },
    { id: 4,  zone: "commercial",  name: "Привокзальна площа",       lat: 51.2220, lng: 24.7152, dLat: 0.0010, dLng: 0.0017 },
    { id: 5,  zone: "commercial",  name: "Автовокзал Ковель",        lat: 51.2194, lng: 24.7082, dLat: 0.0010, dLng: 0.0017 },
    { id: 6,  zone: "commercial",  name: "Бульвар Лесі Українки",    lat: 51.2168, lng: 24.7138, dLat: 0.0010, dLng: 0.0017 },
    { id: 16, zone: "commercial",  name: "Незалежності 73 (Ратуша)", lat: 51.2128, lng: 24.7068, dLat: 0.0009, dLng: 0.0016 },
    { id: 17, zone: "commercial",  name: "Незалежності 101 (Пасаж)", lat: 51.2133, lng: 24.7026, dLat: 0.0010, dLng: 0.0016 },
    { id: 18, zone: "commercial",  name: "Незалежності 140",         lat: 51.2145, lng: 24.6968, dLat: 0.0010, dLng: 0.0017 },
    { id: 19, zone: "commercial",  name: "Театральна площа",         lat: 51.2155, lng: 24.7062, dLat: 0.0010, dLng: 0.0017 },
    { id: 20, zone: "commercial",  name: "Ветеранів (Торгова)",      lat: 51.2182, lng: 24.7105, dLat: 0.0010, dLng: 0.0017 },
    { id: 21, zone: "commercial",  name: "Привокзальний Ринок",      lat: 51.2235, lng: 24.7118, dLat: 0.0010, dLng: 0.0017 },
    { id: 22, zone: "commercial",  name: "Сагайдачного (Центр)",     lat: 51.2198, lng: 24.7042, dLat: 0.0010, dLng: 0.0017 },
    { id: 23, zone: "commercial",  name: "Володимирська 15 (Плаза)", lat: 51.2156, lng: 24.6942, dLat: 0.0010, dLng: 0.0017 },
    { id: 24, zone: "commercial",  name: "Міський Пляж (Турія)",     lat: 51.2165, lng: 24.6995, dLat: 0.0010, dLng: 0.0017 },
    { id: 25, zone: "commercial",  name: "Варшавський Маркет",       lat: 51.2060, lng: 24.6855, dLat: 0.0011, dLng: 0.0019 },
    { id: 9,  zone: "industrial",  name: "Завод Ковельсільмаш",      lat: 51.2047, lng: 24.7203, dLat: 0.0014, dLng: 0.0024 },
    { id: 11, zone: "industrial",  name: "Володимирська 100 (База)", lat: 51.2081, lng: 24.6815, dLat: 0.0014, dLng: 0.0024 },
    { id: 12, zone: "industrial",  name: "Варшавський Промвузол",    lat: 51.2022, lng: 24.6695, dLat: 0.0014, dLng: 0.0024 },
    { id: 13, zone: "industrial",  name: "Володимирська 150 (Митниця)", lat: 51.1992, lng: 24.6765, dLat: 0.0014, dLng: 0.0024 },
    { id: 26, zone: "industrial",  name: "Локомотивне Депо Ковель",  lat: 51.2248, lng: 24.7185, dLat: 0.0014, dLng: 0.0024 },
    { id: 27, zone: "industrial",  name: "Вагонне Депо (Колії)",     lat: 51.2268, lng: 24.7065, dLat: 0.0014, dLng: 0.0024 },
    { id: 28, zone: "industrial",  name: "Брестська Промбаза",       lat: 51.2292, lng: 24.6938, dLat: 0.0014, dLng: 0.0024 },
    { id: 29, zone: "industrial",  name: "Льонозавод (Промзона)",    lat: 51.2135, lng: 24.7425, dLat: 0.0014, dLng: 0.0024 },
    { id: 30, zone: "industrial",  name: "Термінал Ватутіна",        lat: 51.2242, lng: 24.7295, dLat: 0.0014, dLng: 0.0024 },
    { id: 31, zone: "industrial",  name: "Західний Логістик-Парк",   lat: 51.2115, lng: 24.6685, dLat: 0.0014, dLng: 0.0024 },
    { id: 32, zone: "industrial",  name: "Південний Елеватор",       lat: 51.1965, lng: 24.7115, dLat: 0.0014, dLng: 0.0024 },
    { id: 2,  zone: "residential", name: "Володимирська 5",          lat: 51.2166, lng: 24.6908, dLat: 0.0011, dLng: 0.0019 },
    { id: 3,  zone: "residential", name: "Заріччя (берег Турії)",    lat: 51.2192, lng: 24.6965, dLat: 0.0011, dLng: 0.0019 },
    { id: 7,  zone: "residential", name: "Грушевського 1",           lat: 51.2105, lng: 24.7048, dLat: 0.0011, dLng: 0.0019 },
    { id: 8,  zone: "residential", name: "Черемушки (Центр)",        lat: 51.2087, lng: 24.7140, dLat: 0.0011, dLng: 0.0020 },
    { id: 10, zone: "residential", name: "Коновальця (Квартал)",     lat: 51.2209, lng: 24.7255, dLat: 0.0011, dLng: 0.0020 },
    { id: 14, zone: "residential", name: "Воля-Ковельська",          lat: 51.1945, lng: 24.6992, dLat: 0.0013, dLng: 0.0022 },
    { id: 15, zone: "residential", name: "Набережна Водосховища",    lat: 51.2055, lng: 24.6960, dLat: 0.0012, dLng: 0.0020 },
    { id: 33, zone: "residential", name: "вул. Стуса 17",            lat: 51.2172, lng: 24.7295, dLat: 0.0010, dLng: 0.0018 },
    { id: 34, zone: "residential", name: "вул. Стуса 37",            lat: 51.2181, lng: 24.7332, dLat: 0.0010, dLng: 0.0018 },
    { id: 35, zone: "residential", name: "вул. Стуса 60",            lat: 51.2189, lng: 24.7376, dLat: 0.0010, dLng: 0.0018 },
    { id: 36, zone: "residential", name: "вул. Миколайчука 33",      lat: 51.2209, lng: 24.7298, dLat: 0.0010, dLng: 0.0018 },
    { id: 37, zone: "residential", name: "вул. Миколайчука 75",      lat: 51.2220, lng: 24.7352, dLat: 0.0010, dLng: 0.0018 },
    { id: 38, zone: "residential", name: "вул. Відродження (Пн)",    lat: 51.2152, lng: 24.7235, dLat: 0.0011, dLng: 0.0019 },
    { id: 39, zone: "residential", name: "вул. Відродження (Пд)",    lat: 51.2122, lng: 24.7275, dLat: 0.0011, dLng: 0.0019 },
    { id: 40, zone: "residential", name: "вул. Тараса Боровця",      lat: 51.2140, lng: 24.7185, dLat: 0.0011, dLng: 0.0019 },
    { id: 41, zone: "residential", name: "вул. Грушевського 45",     lat: 51.2072, lng: 24.7175, dLat: 0.0011, dLng: 0.0019 },
    { id: 42, zone: "residential", name: "вул. Олени Пчілки",        lat: 51.2095, lng: 24.6995, dLat: 0.0011, dLng: 0.0019 },
    { id: 43, zone: "residential", name: "вул. Міцкевича",           lat: 51.2182, lng: 24.7008, dLat: 0.0010, dLng: 0.0018 },
    { id: 44, zone: "residential", name: "вул. Модеста Левицького",  lat: 51.2228, lng: 24.6995, dLat: 0.0011, dLng: 0.0019 },
    { id: 45, zone: "residential", name: "вул. Брестська (Житлова)", lat: 51.2252, lng: 24.6968, dLat: 0.0011, dLng: 0.0019 },
    { id: 46, zone: "residential", name: "вул. Ярослава Мудрого",    lat: 51.2130, lng: 24.6880, dLat: 0.0011, dLng: 0.0019 },
    { id: 47, zone: "residential", name: "Друге Ковельське (Пн)",    lat: 51.2285, lng: 24.7215, dLat: 0.0012, dLng: 0.0021 }
];

export const firebaseConfig = {
    apiKey: "AIzaSyDGltUohufVAc-FMIbO1sIvpd6xWSiaKdU",
    authDomain: "uniquestone.firebaseapp.com",
    databaseURL: "https://uniquestone-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "uniquestone",
    storageBucket: "uniquestone.firebasestorage.app",
    messagingSenderId: "114557024409",
    appId: "1:114557024409:web:23f1e0ad213e9cf7d2e008",
    measurementId: "G-TZ6SZXTJTF"
};
