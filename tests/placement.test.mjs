import test from 'node:test';
import assert from 'node:assert/strict';
import { dropAt, placementTargets } from '../js/placement.js';
import { mirroredSteps } from '../js/utils.js';

const ball = (drop, scatter = 0) => [2000, 1500, 18, drop, 50, 1, 1, 2, 1, 'top', scatter];

test('maps the table to half-step Drop settings, clamped to the edges', () => {
    assert.deepEqual([-1, 0, .25, .49, .5, .53, .75, 1, 2].map(dropAt), [-10,-10,-5,0,0,.5,5,10,10]);
});

test('overlapping targets stack and mirroring preserves scatter and row order', () => {
    const steps = [[ball(-5, 3)], [ball(-5)], [ball(6)], [ball(-3)]];
    const targets = placementTargets(steps);
    assert.deepEqual(targets.map(t => t.row), [0,1,0,2]);
    assert.deepEqual(placementTargets(mirroredSteps(steps)), targets.map(t => ({...t, drop: -t.drop})));
});

test('inactive steps are skipped and variants retain their ball number and spin', () => {
    const off = ball(0);
    off[6] = 0;
    const targets = placementTargets([[off], [ball(-5, 2), [1500, 2500, 18, 5, 50, 1]]]);
    assert.deepEqual(targets.map(t => [t.label,t.type,t.scatter]), [['2.1','top',0],['2.2','back',0]]);
});
