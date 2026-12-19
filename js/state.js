import { DEFAULT_DRILLS, CATEGORIES, KEYS, MAX_COLLECTIONS } from './constants.js';
import { showToast } from './utils.js';
import { clearHistory } from './stats.js';
import { migrateV2ToV3, makeDefaultCollections, removeRetiredPresets, NOVA_COLLECTIONS, BANKS } from './migration.js';

// v3 data: runs once, before anything reads the nova3_* keys below.
migrateV2ToV3(localStorage);

// Canonical v3 model: ordered list of collections {id, name, type: nova|imported|user, drills:[{key, name?}]}.
// userCustomDrills / drillOrder below are compatibility views the current UI still uses;
// they are written back into `collections` by saveCollections().
export let collections = [];

export let currentDrills = {};
export let userCustomDrills = { "custom-a": [], "custom-b": [], "custom-c": [] };
export let drillOrder = JSON.parse(JSON.stringify(CATEGORIES)); 
const DEFAULT_LEVEL = 3;
export let selectedLevel = DEFAULT_LEVEL;
export let runMode = "reps";
export let appStats = { balls: 0, drills: 0, seconds: 0 };

// --- NEW: Session Summary State ---
let sessionSnapshot = { balls: 0, drills: 0, seconds: 0 };

export function startSession() {
    sessionSnapshot.balls = appStats.balls;
    sessionSnapshot.drills = appStats.drills;
    sessionSnapshot.seconds = appStats.seconds || 0;
}

export function getSessionSummary() {
    // Training time of this session: only the time drills were really running (not the whole connection time)
    const durationMs = Math.max(0, ((appStats.seconds || 0) - sessionSnapshot.seconds) * 1000);

    return {
        balls: appStats.balls - sessionSnapshot.balls,
        drills: appStats.drills - sessionSnapshot.drills,
        duration: durationMs
    };
}
// ----------------------------------

// --- NEW: Last Played State ---
export let lastPlayedDrill = localStorage.getItem(KEYS.lastPlayed);

export function setLastPlayed(key) {
    lastPlayedDrill = key;
    localStorage.setItem(KEYS.lastPlayed, key);
}
// ------------------------------

// --- Start Countdown Setting (0 - 5 s, 0 = start immediately) ---
export const COUNTDOWN_MIN = 0;
export const COUNTDOWN_MAX = 5;
export const COUNTDOWN_DEFAULT = 3;

function sanitizeCountdown(val) {
    val = Math.round(parseFloat(val));
    if (isNaN(val)) return COUNTDOWN_DEFAULT;
    return Math.max(COUNTDOWN_MIN, Math.min(COUNTDOWN_MAX, val));
}

export let countdownSeconds = sanitizeCountdown(
    localStorage.getItem(KEYS.countdown) ?? COUNTDOWN_DEFAULT
);

export function setCountdownSeconds(val) {
    countdownSeconds = sanitizeCountdown(val);
    localStorage.setItem(KEYS.countdown, countdownSeconds);
    return countdownSeconds;
}
// ------------------------------------------

// --- Session training goal in minutes (0 = no goal, max 999) ---
export const GOAL_MAX = 999;

export let goalMinutes = (() => {
    const v = parseInt(localStorage.getItem(KEYS.goal), 10);
    return v > 0 ? Math.min(GOAL_MAX, v) : 0;
})();

export function setGoalMinutes(val) {
    val = parseInt(val, 10);
    goalMinutes = val > 0 ? Math.min(GOAL_MAX, val) : 0;
    localStorage.setItem(KEYS.goal, goalMinutes);
    return goalMinutes;
}
// ------------------------------------------

export function initData() {
    const savedTheme = localStorage.getItem(KEYS.theme);
    if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);
    const savedStats = localStorage.getItem(KEYS.stats);
    if (savedStats) { try { appStats = { balls: 0, drills: 0, seconds: 0, ...JSON.parse(savedStats) }; } catch(e){} }

    // Damaged saved data must not stop the app from starting: fall back to the defaults
    const parseSaved = (key) => {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        try { const v = JSON.parse(raw); return (v && typeof v === 'object') ? v : null; }
        catch (e) { console.error('Damaged data in ' + key, e); return null; }
    };
    // Saved edits take precedence, while newly added built-ins remain available.
    const savedDrills = parseSaved(KEYS.drills) || parseSaved(KEYS.defaults) || {};
    const savedCollections = loadCollections();
    const previousCount = Object.keys(savedDrills).length;
    collections = removeRetiredPresets(savedCollections, savedDrills);
    currentDrills = JSON.parse(JSON.stringify(DEFAULT_DRILLS));
    for (const [key, saved] of Object.entries(savedDrills)) {
        currentDrills[key] = DEFAULT_DRILLS[key] ? { ...currentDrills[key], ...saved } : saved;
    }
    normalizeDrills();
    // Older versions stored every preset. Keep ambiguous differences until explicitly reset.
    if (previousCount !== Object.keys(savedDrills).length || Object.keys(savedDrills).some(key => DEFAULT_DRILLS[key])) {
        try { saveDrillsToStorage(); }
        catch (error) { console.warn('Could not compact saved drills', error); }
    }

    if (collections.length !== savedCollections.length) {
        try { localStorage.setItem(KEYS.collections, JSON.stringify({ v: 1, collections })); }
        catch (error) { console.warn('Could not save updated collections', error); }
    }
    // Keep saved order for remaining built-ins and append newly added drills.
    for (const col of collections) {
        if (col.type !== 'nova') continue;
        const keys = CATEGORIES[col.id];
        if (!keys) continue;
        col.drills = col.drills.filter(d => keys.includes(d.key));
        const existing = new Set(col.drills.map(d => d.key));
        for (const key of keys) {
            if (!existing.has(key)) col.drills.push({ key });
        }
    }

    // Compatibility views for the current (v2-style) UI
    drillOrder = JSON.parse(JSON.stringify(CATEGORIES));
    userCustomDrills = { "custom-a": [], "custom-b": [], "custom-c": [] };
    collections.forEach(col => {
        if (col.type === 'nova') drillOrder[col.id] = col.drills.map(d => d.key);
        else userCustomDrills[col.id] = col.drills.map(d => ({ name: d.name, key: d.key }));
    });
}

function loadCollections() {
    try {
        const raw = localStorage.getItem(KEYS.collections);
        if (raw) {
            const data = JSON.parse(raw);
            if (data && Array.isArray(data.collections)) return data.collections;
        }
    } catch (e) { console.error("Error loading collections", e); }
    return makeDefaultCollections();
}

// A drill that belongs to a Nova collection has 3 difficulty versions; every other drill has one (level 1).
export function levelFor(key) {
    return key.startsWith('cust_') ? 1 : selectedLevel;
}

// --- Collections: helpers used by the screens ---
export let currentCollectionId = null;
export function setCurrentCollectionId(id) { currentCollectionId = id; }
export function getCollection(id) { return collections.find(c => c.id === id); }

// Drills of a collection in display order: [{key, name?}] (Nova drills have no stored name)
export function collectionDrills(id) {
    const col = getCollection(id);
    if (!col) return [];
    if (col.type === 'nova') return (drillOrder[id] || []).filter(k => currentDrills[k]).map(key => ({ key }));
    return userCustomDrills[id] || [];
}

// Run settings are remembered per collection (level only matters in the 3 Nova collections)
export const DEFAULT_COLLECTION_SETTINGS = { mode: 'reps', reps: 10, time: 60, pause: 0, level: DEFAULT_LEVEL };
export function getCollectionSettings(id) {
    const col = getCollection(id);
    return { ...DEFAULT_COLLECTION_SETTINGS, ...((col && col.settings) || {}) };
}
export function saveCollectionSettings(id, patch) {
    const col = getCollection(id);
    if (!col) return;
    col.settings = { ...getCollectionSettings(id), ...patch };
    saveCollections();
}

// Which user collection holds this drill?  -> { collectionId, entry } or null
export function findUserDrill(key) {
    for (const id in userCustomDrills) {
        const entry = userCustomDrills[id].find(d => d.key === key);
        if (entry) return { collectionId: id, entry };
    }
    return null;
}

export function makeDrillKey(name) {
    return `cust_${name.replace(/\s+/g, '_')}_${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

export const COLLECTION_NAME_MAX = 30;
export function validateCollectionName(name, exceptId = null) {
    name = (name || '').trim();
    if (!name) return "Enter a name";
    if (name.length > COLLECTION_NAME_MAX) return `Name too long (Max ${COLLECTION_NAME_MAX})`;
    if (!/^[a-zA-Z0-9.\-#\[\]><\+\)\( ]+$/.test(name)) return "Invalid characters";
    if (collections.some(c => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase())) return "Name already exists";
    return null;
}

// New order of the collections (list of ids, e.g. after dragging a row on the home screen)
export function reorderCollections(ids) {
    if (ids.length !== collections.length) return false;
    const byId = new Map(collections.map(c => [c.id, c]));
    if (!ids.every(id => byId.has(id))) return false;
    collections.splice(0, collections.length, ...ids.map(id => byId.get(id)));
    saveCollections();
    return true;
}

// Own collections only (Nova collections and Imported drills keep their names)
export function renameCollection(id, name) {
    const col = getCollection(id);
    if (!col || col.type !== 'user') return { error: "This collection cannot be renamed" };
    name = (name || '').trim();
    const err = validateCollectionName(name, id);
    if (err) return { error: err };
    col.name = name;
    saveCollections();
    return { collection: col };
}

// Deletes one of the user's own drills (not a Nova drill)
export function deleteDrill(key) {
    const owner = findUserDrill(key);
    if (!owner) return false;
    userCustomDrills[owner.collectionId] = userCustomDrills[owner.collectionId].filter(d => d.key !== key);
    delete currentDrills[key];
    saveDrillsToStorage();
    saveCollections();
    return true;
}

// Deletes an own collection together with all its drills
export function deleteCollection(id) {
    const col = getCollection(id);
    if (!col || col.type !== 'user') return false;
    (userCustomDrills[id] || []).forEach(d => { delete currentDrills[d.key]; });
    delete userCustomDrills[id];
    collections.splice(collections.indexOf(col), 1);
    saveDrillsToStorage();
    saveCollections();
    return true;
}

// Returns { collection } or { error }
export function createCollection(name) {
    name = (name || '').trim();
    if (collections.length >= MAX_COLLECTIONS) return { error: `Maximum ${MAX_COLLECTIONS} collections reached` };
    const err = validateCollectionName(name);
    if (err) return { error: err };
    const col = { id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1000), name, type: 'user', drills: [] };
    collections.push(col);
    userCustomDrills[col.id] = [];
    saveCollections();
    return { collection: col };
}

export function saveCollections() {
    NOVA_COLLECTIONS.forEach(n => {
        const col = collections.find(c => c.id === n.id);
        if (col && drillOrder[n.id]) col.drills = drillOrder[n.id].map(key => ({ key }));
    });
    // CSV import (until it is reworked) can still fill the old Custom A/B/C banks
    BANKS.forEach(b => {
        const list = userCustomDrills[b.id] || [];
        if (!collections.find(c => c.id === b.id) && list.length > 0) {
            collections.push({ id: b.id, name: b.name, type: 'user', drills: [] });
        }
    });
    collections.forEach(col => {
        if (col.type === 'nova') return;
        const list = userCustomDrills[col.id];
        if (list) col.drills = list.map(d => ({ key: d.key, name: d.name }));
    });
    localStorage.setItem(KEYS.collections, JSON.stringify({ v: 1, collections }));
}

function normalizeDrills() {
    for (let key in currentDrills) {
        if(key === 'random') continue; 
        for (let lvl = 1; lvl <= 3; lvl++) {
            if (currentDrills[key] && currentDrills[key][lvl]) {
                const steps = currentDrills[key][lvl];
                currentDrills[key][lvl] = steps.map(step => {
                    if (step.length > 0 && typeof step[0] === 'number') return [step];
                    return step;
                });
            }
        }
    }
}

export function setLevel(lvl) { selectedLevel = lvl; }
export function setMode(mode) { runMode = mode; }
// Store only changed levels and flags so future preset updates reach untouched levels.
function drillOverrides(key, drill) {
    const preset = DEFAULT_DRILLS[key];
    if (!preset) return drill;
    return Object.fromEntries(Object.entries(drill).filter(([field, value]) =>
        field === 'random' ? !!value !== !!preset.random :
            JSON.stringify(value) !== JSON.stringify(preset[field])
    ));
}

export function hasDrillOverrides(key) {
    return !!DEFAULT_DRILLS[key] && Object.keys(drillOverrides(key, currentDrills[key])).length > 0;
}

export function saveDrillsToStorage() {
    const saved = {};
    for (const [key, drill] of Object.entries(currentDrills)) {
        const changes = drillOverrides(key, drill);
        if (!DEFAULT_DRILLS[key] || Object.keys(changes).length) saved[key] = changes;
    }
    localStorage.setItem(KEYS.drills, JSON.stringify(saved));
}

export function restorePreset(key) {
    const previous = currentDrills[key];
    currentDrills[key] = JSON.parse(JSON.stringify(DEFAULT_DRILLS[key]));
    try { saveDrillsToStorage(); }
    catch (error) {
        currentDrills[key] = previous;
        throw error;
    }
}

export function saveDrillOrder() {
    saveCollections();
}

export function factoryReset() {
    // The warning dialog is shown before this is called (window.factoryReset in main.js).
    // Only v3 data is removed (v2 keys on the same origin are not ours to touch).
    // The 'migrated' flag stays so v2 data is not imported again.
    Object.keys(localStorage).filter(k => k.startsWith('nova3_') && k !== KEYS.migrated)
        .forEach(k => localStorage.removeItem(k));
    location.reload();
}
export function resetStats() {
    // The warning dialog is shown before this is called (window.resetStats in main.js).
    appStats.balls = 0; appStats.drills = 0; appStats.seconds = 0;
    localStorage.setItem(KEYS.stats, JSON.stringify(appStats));
    clearHistory();   // the weekly / monthly training history too
    showToast("Statistics Reset");
    document.dispatchEvent(new CustomEvent('stats-updated'));
}

// --- Helper Functions ---

export { calculateRPMs, reverseCalculate } from './constants.js';

export function formatNameForKey(key) {
    return key.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}
