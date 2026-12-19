// One-time migration of v2 data (Basic/Combined/Complex + Custom A/B/C banks)
// into the v3 collection model. v2 keys are only READ here, never written or removed,
// so the v2 apps (nova / testnova) on the same origin keep working untouched.
import { CATEGORIES, KEYS, MAX_DRILLS_PER_COLLECTION } from './constants.js';

export const NOVA_COLLECTIONS = Object.keys(CATEGORIES).map(id => ({
    id, name: id.charAt(0).toUpperCase() + id.slice(1)
}));

// Older snapshots can contain preset overrides even if their collection is already empty.
const retiredKeys = new Set([
    "push(b)", "push(f)", "drive(b)", "drive(f)", "loop(b)", "loop(f)",
    "loop(b)-drive(b)",
    "loop(f)-drive(f)",
    "drive(f)-drive(b)",
    "push(f)-drive(f)",
    "push(b)-loop(b)",
    "loop(f)-drive(b)",
    "push(f)-loop(b)",
    "drive(f)-drive(f)",
    "push(b)-loop(f)",
    "push(f)-loop(f)",
    "loop(f)-loop(f)",
    "loop(b)-drive(f)"
]);
for (const keys of Object.values(CATEGORIES)) {
    for (const key of keys) retiredKeys.delete(key);
}

// Retire built-ins by ID and type, never by display name.
export function migrateCollections(collections, drills) {
    const retained = collections.flatMap(col => {
        if (col.type === 'nova' && !Object.hasOwn(CATEGORIES, col.id)) return [];
        if (col.type !== 'imported') return [col];
        if (!col.drills.length) return [];
        // Preserve previous imports as an ordinary, editable collection.
        const names = new Set(collections.map(c => c.name?.toLowerCase()));
        let name = 'Saved drills';
        for (let i = 2; names.has(name.toLowerCase()); i++) name = 'Saved drills ' + i;
        return [{ ...col, type: 'user', name }];
    });
    const copies = new Set(retained.filter(col => col.type !== 'nova').flatMap(col => col.drills.map(d => d.key)));
    for (const key of retiredKeys) {
        if (!copies.has(key)) delete drills[key];
    }
    return retained;
}

export const BANKS = [
    { id: 'custom-a', name: 'Custom A' },
    { id: 'custom-b', name: 'Custom B' },
    { id: 'custom-c', name: 'Custom C' }
];

export function makeDefaultCollections() {
    return NOVA_COLLECTIONS.map(c => ({
        id: c.id, name: c.name, type: 'nova',
        drills: CATEGORIES[c.id].map(key => ({ key }))
    }));
}

// v3 custom drills have a single version. A v2 custom drill could hold data in several
// levels: keep the lowest filled one as level 1, drop the rest.
function collapseToSingleLevel(drill) {
    const out = { 1: [], 2: [], 3: [], random: !!(drill && drill.random) };
    if (!drill) return out;
    for (let lvl = 1; lvl <= 3; lvl++) {
        if (Array.isArray(drill[lvl]) && drill[lvl].length > 0) { out[1] = drill[lvl]; break; }
    }
    return out;
}

// storage: anything with getItem/setItem (localStorage). Returns true if it migrated now.
export function migrateV2ToV3(storage) {
    try {
        if (storage.getItem(KEYS.migrated)) return false;

        const parse = (k) => {
            try { const v = storage.getItem(k); return v ? JSON.parse(v) : null; }
            catch (e) { return null; }
        };

        const drills = parse('custom_drills') || parse('user_defaults') || {};
        const order = parse('drill_order') || {};
        const banks = parse('custom_data') || {};

        const collections = makeDefaultCollections();
        collections.forEach(col => {
            if (col.type === 'nova' && Array.isArray(order[col.id])) {
                col.drills = order[col.id].map(key => ({ key }));
            }
        });

        BANKS.forEach(bank => {
            const list = (Array.isArray(banks[bank.id]) ? banks[bank.id] : [])
                .filter(d => d && d.key && d.name)
                .slice(0, MAX_DRILLS_PER_COLLECTION);
            if (list.length === 0) return;   // empty banks are not created
            list.forEach(d => { drills[d.key] = collapseToSingleLevel(drills[d.key]); });
            collections.push({
                id: bank.id, name: bank.name, type: 'user',
                drills: list.map(d => ({ key: d.key, name: d.name }))
            });
        });

        storage.setItem(KEYS.drills, JSON.stringify(drills));
        storage.setItem(KEYS.collections, JSON.stringify({ v: 1, collections }));

        const copy = (from, to) => {
            const v = storage.getItem(from);
            if (v !== null && v !== undefined) storage.setItem(to, v);
        };
        copy('user_defaults', KEYS.defaults);
        copy('nova_stats', KEYS.stats);
        copy('nova_theme_pref', KEYS.theme);
        copy('nova_countdown', KEYS.countdown);
        copy('nova_last_played', KEYS.lastPlayed);

        storage.setItem(KEYS.migrated, JSON.stringify({ from: 'v2', at: Date.now() }));
        return true;
    } catch (e) {
        console.error('v2 -> v3 migration failed', e);
        return false;
    }
}
