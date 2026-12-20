import { reverseCalculate } from './constants.js';

// The robot specifies lateral aim only. Stack nearby labels for readability, not depth.
export function placementTargets(steps, firstNumber = 1) {
    const rows = [];
    const targets = [];
    steps.forEach((variants, index) => {
        if (variants[0]?.[6] === 0) return;
        variants.forEach((ball, i) => {
            const drop = Number(ball[3]);
            const scatter = variants.length === 1 ? Number(ball[10] || 0) : 0;
            const type = ball[9] ?? reverseCalculate(ball[0], ball[1]).type;
            const number = String(firstNumber + index);
            const label = variants.length > 1 ? number + '.' + (i + 1) : number;
            // Leave space for the marker and its full scatter band on small screens.
            const radius = Math.max(1.6, scatter + 0.4);
            let row = 0;
            while (rows[row]?.some(t => Math.abs(t.drop - drop) < radius + t.radius)) row++;
            const target = { label, drop, type, scatter, radius, row };
            (rows[row] ??= []).push(target);
            targets.push(target);
        });
    });
    return targets;
}

export function dropAt(fraction) {
    return Math.max(-10, Math.min(10, Math.round(fraction * 40) / 2 - 10));
}

export function placementMap(onDrop) {
    const panel = document.createElement('div');
    panel.className = 'placement-map';
    panel.innerHTML = `
        <div class="placement-table">
            <div class="placement-lanes"></div>
        </div>
        <div class="placement-scale" aria-hidden="true"><span>−10 Left</span><span>0</span><span>Right +10</span></div>
        <div class="placement-key"><span>Topspin</span><span>Backspin</span><span>Scatter</span></div>
        <div class="placement-note"></div>`;
    const table = panel.querySelector('.placement-table');
    const lanes = panel.querySelector('.placement-lanes');
    const note = panel.querySelector('.placement-note');
    if (onDrop) {
        table.tabIndex = 0;
        table.setAttribute('role', 'slider');
        table.setAttribute('aria-label', 'Horizontal drop position');
        table.setAttribute('aria-valuemin', '-10');
        table.setAttribute('aria-valuemax', '10');
        table.onclick = event => {
            const bounds = lanes.getBoundingClientRect();
            onDrop(dropAt((event.clientX - bounds.left) / bounds.width));
        };
        table.onkeydown = event => {
            const value = Number(table.getAttribute('aria-valuenow'));
            const keys = { ArrowLeft: value - 0.5, ArrowDown: value - 0.5,
                ArrowRight: value + 0.5, ArrowUp: value + 0.5, Home: -10, End: 10 };
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            onDrop(keys[event.key]);
        };
    } else {
        table.setAttribute('role', 'img');
    }

    function draw(targets) {
        lanes.replaceChildren();
        const count = Math.max(1, ...targets.map(t => t.row + 1));
        const hasScatter = targets.some(t => t.scatter > 0);
        lanes.style.minHeight = Math.max(64, count * (hasScatter ? 44 : 32)) + 'px';
        for (const t of targets) {
            const marker = document.createElement('span');
            marker.className = 'placement-marker ' + (t.type === 'top' ? 'top' : 'back');
            marker.style.left = (50 + t.drop * 5) + '%';
            marker.style.top = ((t.row + 0.5) * 100 / count) + '%';
            marker.style.width = (t.scatter * 10) + '%';
            if (t.scatter) marker.classList.add('with-scatter');
            const badge = document.createElement('b');
            badge.textContent = t.label;
            marker.append(badge);
            lanes.append(marker);
        }
        panel.querySelector('.placement-key span:last-child').hidden = !hasScatter;
        if (onDrop) {
            const { drop, scatter } = targets[0];
            table.setAttribute('aria-valuenow', drop);
            note.textContent = 'Tap to set Drop · ' + drop + (scatter ? ' ± ' + scatter : '');
        } else {
            table.setAttribute('aria-label', targets.map(t =>
                `Ball ${t.label}, ${t.type}spin, drop ${t.drop}, scatter ${t.scatter}`).join('. '));
            note.textContent = 'Horizontal aim only. Rows separate overlapping targets.';
        }
    }
    return { panel, draw };
}
