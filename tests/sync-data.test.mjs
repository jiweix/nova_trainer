import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS } from '../js/constants.js';
import { emptyState, readState, applyState, mergeStates, decodeSnapshot } from '../js/sync-data.js';

const fail = path => assert.fail('Unexpected conflict at ' + path);
test('independent daily totals and edits on two devices merge once', () => {
    const base = emptyState();
    base.stats.balls = 100;
    base.history['2026-12-19'] = 10;
    const local = structuredClone(base), remote = structuredClone(base);
    local.stats.balls += 12;
    remote.stats.balls += 17;
    local.history['2026-12-19'] += 10;
    remote.history['2026-12-19'] += 10;
    local.drills.sample = { 1: [[[1]]] };
    remote.drills.sample = { 2: [[[2]]] };
    local.collections.collections[0].settings = { level: 2 };
    remote.collections.collections.push({ id: 'mine', type: 'user', drills: [] });
    const result = mergeStates(base, local, remote, fail);
    assert.equal(result.stats.balls, 129);
    assert.equal(result.history['2026-12-19'], 30);
    assert.deepEqual(result.drills.sample, {1: [[[1]]], 2: [[[2]]]});
    assert.equal(result.collections.collections.at(-1).id, 'mine');
    assert.equal(result.collections.collections[0].settings.level, 2);
    assert.deepEqual(mergeStates(remote, result, remote, fail), result);
});

test('deletions, new drills and simultaneous edits', () => {
    const base = emptyState();
    base.drills.cust_old = {1: []};
    const local = structuredClone(base), remote = structuredClone(base);
    delete local.drills.cust_old;
    remote.drills.cust_new = {1: []};
    local.goal = 20;
    remote.goal = 30;
    const conflicts = [];
    const result = mergeStates(base, local, remote, (path, l) => { conflicts.push(path); return l; });
    assert.deepEqual(conflicts, ['goal']);
    assert.deepEqual(result.drills, {cust_new: {1: []}});
});

test('snapshot round trip excludes device preferences and unrelated keys', () => {
    const map = new Map([[KEYS.remote, '1'], ['other', 'private']]);
    const storage = { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) };
    const state = emptyState();
    state.countdown = 0;
    state.goal = 25;
    applyState(storage, state);
    assert.deepEqual(readState(storage), state);
    assert.equal(map.get(KEYS.remote), '1');
    assert.equal(map.get('other'), 'private');
    const doc = { version: 1, revision: 1, payload: JSON.stringify(state) };
    assert.deepEqual(decodeSnapshot(doc), state);
    assert.throws(() => decodeSnapshot({...doc, payload: '{}'}));
    assert.throws(() => decodeSnapshot({...doc, version: 2}));
});

test('fresh installs and older snapshots retain only active built-ins and preserve personal data', () => {
    const clean = emptyState();
    assert.deepEqual(clean.collections.collections.map(c => c.id), ['complex']);
    clean.collections.collections.push({ id: 'mine', type: 'user', name: 'Combined', drills: [{key:'cust_copy'}] });
    clean.drills.cust_copy = { 1: [[[1000, 2000, 18, 5, 30, 1]]] };
    clean.drills['L-footwork'] = { 3: [[[2000, 1000, 18, 5, 30, 1]]] };
    clean.stats.balls = 123;
    clean.history['2026-12-18'] = 90;
    const old = structuredClone(clean);
    old.collections.collections.unshift(
        { id: 'basic', type: 'nova', drills: [] },
        { id: 'combined', type: 'nova', drills: [{key: 'loop(b)-drive(b)'}] }
    );
    old.drills['push(b)'] = {1: []};
    old.drills['loop(b)-drive(b)'] = {2: []};
    const map = new Map();
    const storage = { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) };
    applyState(storage, old);
    assert.deepEqual(readState(storage), clean);
    const other = structuredClone(old);
    other.stats.balls++;
    other.drills['loop(b)-drive(b)'] = {3: []};
    const merged = mergeStates(old, clean, other, fail);
    assert.deepEqual(merged, {...clean, stats: {...clean.stats, balls: 124}});
    assert.equal(old.collections.collections[0].id, 'basic');
});

test('legacy Imported drills disappears unless it contains drills worth keeping', () => {
    const clean = emptyState();
    const old = structuredClone(clean);
    const imported = { id: 'imported', type: 'imported', name: 'Imported drills', drills: [] };
    old.collections.collections.push(imported);
    assert.deepEqual(mergeStates(old, clean, old, fail), clean);

    imported.drills.push({ key: 'cust_saved', name: 'Footwork' });
    old.drills.cust_saved = { 1: [[[1000, 2000, 18, 5, 30, 1]]] };
    old.collections.collections.push({ id: 'mine', type: 'user', name: 'Saved drills', drills: [] });
    const migrated = mergeStates(clean, clean, old, fail);
    assert.deepEqual(migrated.collections.collections[1], { ...imported, type: 'user', name: 'Saved drills 2' });
    assert.deepEqual(migrated.drills, old.drills);
    assert.equal(imported.type, 'imported');
    assert.deepEqual(mergeStates(old, migrated, old, fail), migrated);
});
