import test from 'node:test';
import assert from 'node:assert/strict';
import { aimGeometry, mirrorRobot, robotSetup } from '../js/robot.js';
import { emptyState, mergeStates } from '../js/sync-data.js';

test('old drills start straight ahead in the middle of the far row', () => {
    assert.deepEqual(robotSetup(), {position: 8, direction: 0});
    const aim = aimGeometry();
    assert.equal(aim.at(0, 274), 76.25);
    assert.ok(aim.y < 46);
    assert.ok(aim.at(-5, 200) < aim.x);
    assert.ok(aim.at(5, 200) > aim.x);
});

test('mirroring all positions reflects the full aim line and is reversible', () => {
    for (let position = 1; position <= 9; position++) {
        const robot = { position, direction: -15 };
        const mirror = mirrorRobot(robot);
        assert.deepEqual(mirrorRobot(mirror), robot);
        for (const drop of [-10, -3.5, 0, 7, 10]) {
            for (const depth of [137, 205.5, 274]) {
                const sum = aimGeometry(robot).at(drop, depth) + aimGeometry(mirror).at(-drop, depth);
                assert.ok(Math.abs(sum - 152.5) < 1e-8);
            }
        }
    }
});

test('setup and a concurrent level change merge independently', () => {
    const base = emptyState();
    const local = structuredClone(base), remote = structuredClone(base);
    local.drills.sample = { robot: {position: 7, direction: -15} };
    remote.drills.sample = { 3: [[[1000,2000,18,4,30,1]]] };
    const result = mergeStates(base, local, remote, assert.fail);
    assert.deepEqual(result.drills.sample, {...local.drills.sample, ...remote.drills.sample});
});
