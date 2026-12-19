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
