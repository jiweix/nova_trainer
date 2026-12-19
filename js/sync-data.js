// Firestore stores one versioned JSON snapshot. Only these local values leave the device.
import { KEYS } from './constants.js';
import { makeDefaultCollections, removeRetiredPresets } from './migration.js';

export const emptyState = () => ({
    drills: {}, collections: { v: 1, collections: makeDefaultCollections() },
    stats: { balls: 0, drills: 0, seconds: 0 }, history: {}, countdown: null, goal: null
});

// Keep the raw cloud revision as the baseline until the cleaned snapshot is committed.
export function activeState(data) {
    const drills = { ...data.drills };
    const collections = removeRetiredPresets(data.collections.collections, drills);
    return { ...data, drills, collections: { ...data.collections, collections } };
}

export function readState(storage) {
    const data = emptyState();
    for (const name of Object.keys(data)) {
        const raw = storage.getItem(KEYS[name]);
        if (raw !== null) data[name] = JSON.parse(raw);
    }
    return activeState(data);
}

export function applyState(storage, data) {
    const previous = new Map();
    try {
        for (const name of Object.keys(emptyState())) {
            const key = KEYS[name];
            previous.set(key, storage.getItem(key));
            if (data[name] === null) storage.removeItem(key);
            else storage.setItem(key, JSON.stringify(data[name]));
        }
    } catch (error) {
        for (const [key, value] of [...previous].reverse()) {
            if (value === null) storage.removeItem(key);
            else if (storage.getItem(key) !== value) storage.setItem(key, value);
        }
        throw error;
    }
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function decodeSnapshot(doc) {
    if (doc.version !== 1 || !Number.isSafeInteger(doc.revision) || doc.revision < 1)
        throw new Error('Unsupported cloud version');
    const data = JSON.parse(doc.payload);
    if (![data.drills, data.stats, data.history].every(record) ||
        data.collections?.v !== 1 || !Array.isArray(data.collections.collections) ||
        !data.collections.collections.every(c => c.id && Array.isArray(c.drills)) ||
        ![data.countdown, data.goal].every(n => n === null || Number.isFinite(n)))
        throw new Error('Invalid cloud data');
    return data;
}

// Compare both devices to their last common state. Never silently replace a conflicting edit.
export function mergeStates(base, local, remote, resolve) {
    function merge(b, l, r, path) {
        if (equal(b, l)) return r;
        if (equal(b, r)) return l;
        if (path === 'stats' || path === 'history') {
            const totals = {};
            for (const key of new Set([...Object.keys(l), ...Object.keys(r)])) {
                const before = b[key] ?? 0;
                const left = l[key] ?? 0, right = r[key] ?? 0;
                if (left === before) totals[key] = right;
                else if (right === before) totals[key] = left;
                else if (left < before || right < before) return resolve(path, l, r);
                else totals[key] = left + right - before;
            }
            return totals;
        }
        if (path && equal(l, r)) return l;
        if (record(l) && record(r) && (record(b) || b === undefined)) {
            const entries = [];
            for (const key of new Set([...Object.keys(l), ...Object.keys(r)])) {
                const value = merge(b?.[key], l[key], r[key], path ? path + '.' + key : key);
                if (value !== undefined) entries.push([key, value]);
            }
            return Object.fromEntries(entries);
        }
        // Merge collections and their member lists by identity, keeping the chosen ordering.
        if (Array.isArray(b) && Array.isArray(l) && Array.isArray(r) &&
            (path === 'collections.collections' || path.startsWith('collections.') && path.endsWith('.drills'))) {
            const id = path.endsWith('.drills') ? 'key' : 'id';
            const index = rows => Object.fromEntries(rows.map(row => [row[id], row]));
            const items = merge(index(b), index(l), index(r), path + '.items');
            const order = equal(b.map(x => x[id]), l.map(x => x[id])) ? r : l;
            const keys = new Set([...order.map(x => x[id]), ...Object.keys(items)]);
            return [...keys].map(key => items[key]).filter(Boolean);
        }
        return resolve(path, l, r);
    }
    return merge(activeState(base), activeState(local), activeState(remote), '');
}
