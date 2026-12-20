import { placementTargets } from './placement.js';

// Player's perspective, in cm. Each position denotes the centre of a grid cell.
const width = 152.5;
const half = 137;
const radians = Math.PI / 180;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function robotSetup(robot) {
    const position = robot?.position;
    const direction = robot?.direction;
    return {
        position: Number.isInteger(position) && position >= 1 && position <= 9 ? position : 8,
        direction: Number.isFinite(direction) ? clamp(Math.round(direction), -45, 45) : 0
    };
}

export function mirrorRobot(robot) {
    const { position, direction } = robotSetup(robot);
    return { position: position + 2 - 2 * ((position - 1) % 3), direction: -direction || 0 };
}

export function aimGeometry(robot) {
    const { position, direction } = robotSetup(robot);
    const x = ((9 - position) % 3 + 0.5) * width / 3;
    const y = (Math.floor((9 - position) / 3) + 0.5) * half / 3;
    // Interpret the ±22 horizontal command range as degrees for this visual estimate.
    const at = (drop, depth) => x + (depth - y) * Math.tan((direction + drop * 2.2) * radians);
    return { x, y, at };
}

function label(robot) {
    const { position, direction } = robot;
    return 'Position ' + position + ' · ' + (direction ? Math.abs(direction) + '° ' +
        (direction < 0 ? 'left' : 'right') : 'Straight ahead');
}

// Lines indicate aim, not measured trajectories. Badge rows separate nearby directions.
export function robotPreview(steps, setup) {
    const robot = robotSetup(setup);
    const { x, y, at } = aimGeometry(robot);
    const targets = placementTargets(steps);
    const end = half * 2;
    const fan = (a, b, color) =>
        `<path d="M${x} ${y} L${at(a,end)} ${end} H${at(b,end)} Z" fill="${color}"/>`;
    let lines = fan(-10, 10, '#9bf5ce30');
    const occupied = [];
    const points = targets.map(t => {
        const color = t.type === 'top' ? '#1263ca' : '#cf344c';
        if (t.scatter) lines += fan(t.drop - t.scatter, t.drop + t.scatter, '#ffda7170');
        lines += `<path d="M${x} ${y} L${at(t.drop,end)} ${end}" stroke="white" stroke-opacity=".68" stroke-width="1.3"/>`;
        const projected = at(t.drop, half * 1.5);
        const outside = projected < 0 || projected > width;
        // Keep badges on their rays where possible. Offset crowded labels with a leader.
        for (const offset of [0, 23, -23, 46, -46, 69, -69, 92, -92]) {
            for (const shift of [0, -23, 23, -46, 46]) {
                const top = half * 1.5 + shift;
                const aim = clamp(at(t.drop, top), -8, width + 8);
                const left = aim + offset;
                if (left < -8 || left > width + 8) continue;
                if (occupied.some(p => p.top === top && Math.abs(p.left - left) < 22)) continue;
                occupied.push({ left, top });
                if (offset) lines += `<path d="M${aim} ${top} H${left}" stroke="white" stroke-dasharray="2 2"/>`;
                return { ...t, left, top, outside, color };
            }
        }
        // Very large variant sets are still listed in the text below the preview.
        return { ...t, outside, color };
    });
    const badges = points.filter(t => t.top).map(t => {
        return `<g transform="translate(${t.left} ${t.top})">
            <circle r="10" fill="${t.color}" stroke="${t.outside ? '#ffda71' : 'white'}" stroke-width="1.6"/>
            <text y="3.5" font-size="${t.label.length > 1 ? 8 : 11}" font-weight="bold">${t.label}</text>
        </g>`;
    }).join('');
    const panel = document.createElement('div');
    panel.className = 'robot-preview';
    panel.innerHTML = `
        <strong>${label(robot)}</strong>
        <svg viewBox="-22 -5 196.5 284" role="img" aria-label="Manual robot setup. ${label(robot)}. Player at bottom." fill="white" text-anchor="middle">
            <rect width="${width}" height="${end}" fill="#0c6976" rx="2"/>
            <path d="M${width/2} 0V${end}" stroke="#ffffff99"/>
            <svg width="${width}" height="${end}" overflow="hidden">
                ${lines}
                <path d="M${x} ${y} L${at(0,end)} ${end}" stroke="#a2ffce" stroke-dasharray="5 3" stroke-width="1.5"/>
            </svg>
            <rect x="1" y="1" width="${width - 2}" height="${end - 2}" fill="none" stroke="white" stroke-width="1.6"/>
            <path d="M-4 137H156.5" stroke="#172e40" stroke-width="7"/>
            <path d="M-4 134H156.5" stroke="white" stroke-width="1.6"/>
            <g transform="translate(${x} ${y})">
                <path d="M-6 11L0 21L6 11Z" transform="rotate(${-robot.direction})" fill="#a2ffce"/>
                <circle r="12" fill="#122f40" stroke="#a2ffce" stroke-width="2"/>
                <text y="4" font-weight="bold" font-size="12">${robot.position}</text>
            </g>
            ${badges}
        </svg>
        <div class="placement-key"><span>Topspin</span><span>Backspin</span>${targets.some(t => t.scatter) ? '<span>Scatter</span>' : ''}</div>
        <div class="placement-note">Estimated aim from the player’s side. Numbers show steps, not bounce depth.</div>`;
    if (points.some(t => t.outside)) {
        panel.querySelector('.placement-note').append(' Yellow rings mark aim outside the table at mid-depth.');
    }
    if (points.some(t => !t.top)) panel.querySelector('.placement-note').append(' Some overlapping labels are hidden.');
    return panel;
}

export function setupControl(steps, robot) {
    const box = document.createElement('details');
    box.className = 'robot-setup';
    box.innerHTML = `<summary>Robot setup <span></span></summary>
        <p>Place and turn the robot by hand. This setup applies to every level of this drill.</p>
        <div class="robot-shortcuts">
            <button type="button">Left</button><button type="button">Middle</button><button type="button">Right</button>
        </div>
        <div class="robot-grid" role="group" aria-label="Robot position, net below"></div>
        <div class="robot-angle"><button type="button" aria-label="Turn left">−</button>
            <output></output><button type="button" aria-label="Turn right">+</button></div>
        <div class="robot-stage"></div>`;
    const grid = box.querySelector('.robot-grid');
    const [minus, plus] = box.querySelectorAll('.robot-angle button');
    const stage = box.querySelector('.robot-stage');
    function refresh() {
        box.querySelector('summary span').textContent = label(robot);
        box.querySelector('output').textContent = 'Direction ' + robot.direction + '°';
        minus.disabled = robot.direction <= -45;
        plus.disabled = robot.direction >= 45;
        for (const cell of grid.children) cell.setAttribute('aria-pressed', Number(cell.textContent) === robot.position);
        if (box.open) stage.replaceChildren(robotPreview(steps, robot));
    }
    for (let position = 9; position >= 1; position--) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.textContent = position;
        cell.onclick = () => { robot.position = position; refresh(); };
        grid.append(cell);
    }
    box.querySelectorAll('.robot-shortcuts button').forEach((button, i) => {
        button.onclick = () => {
            robot.position = 9 - i;
            robot.direction = (1 - i) * 15;
            refresh();
        };
    });
    minus.onclick = () => { robot.direction--; refresh(); };
    plus.onclick = () => { robot.direction++; refresh(); };
    box.ontoggle = refresh;
    box.refresh = refresh;
    refresh();
    return box;
}
