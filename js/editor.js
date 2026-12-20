import { robotSetup, mirrorRobot, setupControl } from './robot.js';
import { placementMap, placementTargets } from './placement.js';
import { currentDrills, userCustomDrills, levelFor, saveDrillsToStorage, saveCollections, collections, currentCollectionId, getCollection, findUserDrill, makeDrillKey, createCollection, validateCollectionName, COLLECTION_NAME_MAX, calculateRPMs, reverseCalculate } from './state.js';
import { SPIN_LIMITS, MAX_DRILLS_PER_COLLECTION, MAX_BALLS, DEFAULT_HEIGHT } from './constants.js';
import { sendPacket, packBall, bleState } from './bluetooth.js';
import { showToast, clamp, toggleBodyScroll, askText, mirroredSteps } from './utils.js';
import { startTestRun } from './runner.js';
import { askDeleteDrill } from './ui.js';

// --- Local State ---
let tempDrillData = null;
let tempRobot;
let setupPanel;
let editingDrillKey = null;
let selectedSaveCat = null; 

// --- Public Module Functions ---

export function openEditor(key) {
    editingDrillKey = key;
    tempRobot = robotSetup(currentDrills[key]?.robot);
    setupPanel = null;
    updateTitleDisplay(key);

    const chk = document.getElementById('chk-drill-random');
    if (chk) chk.checked = !!(currentDrills[key] && currentDrills[key].random);

    if (currentDrills[key] && currentDrills[key][levelFor(key)]) {
        tempDrillData = JSON.parse(JSON.stringify(currentDrills[key][levelFor(key)]));
    } else {
        const def = calculateRPMs(5, 2, 'top');
        tempDrillData = [[[def.top, def.bot, DEFAULT_HEIGHT, 0, 50, 1, 1, 5, 2, 'top']]];
    }

    renderEditor();
    editorSnapshot = editorState();
    
    const btnDel = document.querySelector('.btn-delete-drill');
    if(btnDel) {
        btnDel.disabled = !key.startsWith('cust_');
        btnDel.style.opacity = key.startsWith('cust_') ? '1' : '0.5';
    }

    editor.classList.add('open');
    document.getElementById('editor-body').scrollTop = 0;
    fitEditor();
    toggleBodyScroll(true);
}

// What the editor would save: used to notice unsaved changes
let editorSnapshot = null;
function editorState() {
    return JSON.stringify([tempDrillData, tempRobot, !!document.getElementById('chk-drill-random')?.checked]);
}

// X button / tap outside the window: ask first if something was changed
export function requestCloseEditor() {
    if (editingDrillKey && editorSnapshot !== null && editorState() !== editorSnapshot) {
        document.getElementById('unsaved-modal').classList.add('open');
        return;
    }
    closeEditor();
}

// "Unsaved changes" dialog: keep editing (X / tap outside), save, or discard
window.closeUnsaved = () => document.getElementById('unsaved-modal').classList.remove('open');
window.saveFromUnsaved = () => { window.closeUnsaved(); saveDrillChanges(); };
window.discardFromUnsaved = () => { window.closeUnsaved(); closeEditor(); };

export function closeEditor() {
    editorSnapshot = null;
    document.getElementById('editor-modal').classList.remove('open');
    editingDrillKey = null;
    tempDrillData = null;
    toggleBodyScroll(false);
}

export function saveDrillChanges() {
    if (!editingDrillKey || !tempDrillData) return;

    const chk = document.getElementById('chk-drill-random');
    if (chk) currentDrills[editingDrillKey].random = chk.checked;

    tempDrillData.forEach(step => {
        step.forEach(ball => {
            if(ball[7] === undefined) { 
                const r = reverseCalculate(ball[0], ball[1]);
                ball[7]=r.speed; ball[8]=r.spin; ball[9]=r.type;
            }
            const maxSpin = SPIN_LIMITS[ball[7].toString()] ?? 10;
            if(ball[8] > maxSpin) ball[8] = maxSpin;

            const res = calculateRPMs(ball[7], ball[8], ball[9]);
            ball[0] = res.top; 
            ball[1] = res.bot;
            
            ball[2] = clamp(ball[2], -50, 100);  
            ball[3] = clamp(ball[3], -10, 10);   
            ball[4] = clamp(ball[4], 0, 100);    
            ball[5] = clamp(ball[5], 1, 200);
            
            if(ball[6] === undefined) ball[6] = 1;
            ball[6] = ball[6] === 1 ? 1 : 0; 
            
            // Validate Scatter (Index 10) on save
            const currentDrop = Math.abs(ball[3]);
            const scatter = ball[10] || 0;
            if (currentDrop + scatter > 10) {
                ball[10] = clamp(10 - currentDrop, 0, 10);
            }
        });
    });

    currentDrills[editingDrillKey][levelFor(editingDrillKey)] = tempDrillData;
    if (currentDrills[editingDrillKey].robot || tempRobot.position !== 8 || tempRobot.direction !== 0) {
        currentDrills[editingDrillKey].robot = { ...tempRobot };
    }
    saveDrillsToStorage();

    closeEditor();
    showToast("Configuration saved");
    document.dispatchEvent(new CustomEvent('drills-updated'));
}

// Let taps, keyboard activation and screen readers use click. A hold replaces that click.
function bindStepper(button, adjust) {
    let timer, repeated = false;
    function stop() {
        clearTimeout(timer);
        window.removeEventListener('blur', stop);
    }
    function repeat() {
        if (button.disabled || !button.isConnected || !editor.classList.contains('open')) return stop();
        repeated = true;
        adjust();
        timer = setTimeout(repeat, 110);
    }
    button.onpointerdown = event => {
        if (event.button !== 0 || !event.isPrimary) return;
        stop();
        repeated = false;
        timer = setTimeout(repeat, 450);
        window.addEventListener('blur', stop);
    };
    button.onpointerup = button.onpointercancel = button.onpointerleave = button.onlostpointercapture = stop;
    button.onclick = event => {
        if (!repeated || event.detail === 0) adjust();
        repeated = false;
    };
}

// Keep the user's partial input (including a lone minus) until they finish typing.
function numberField(name, initial, min, max, step, onValue) {
    const field = document.createElement('div');
    field.className = 'editor-field';
    field.innerHTML = `
        ${min < 0
            ? `<button type="button" class="field-sign" aria-label="Reverse ${name} sign">${name} ±</button>`
            : `<span class="field-name">${name}</span>`}
        <div class="field-controls">
            <button type="button" aria-label="Decrease ${name}">−</button>
            <input type="text" inputmode="${step === 1 ? 'numeric' : 'decimal'}" enterkeyhint="done"
                   autocomplete="off" aria-label="${name}">
            <button type="button" aria-label="Increase ${name}">+</button>
        </div>`;
    const input = field.querySelector('input');
    const minus = input.previousElementSibling;
    const plus = input.nextElementSibling;
    const sign = field.querySelector('.field-sign');
    let value = initial;

    function paint() {
        input.value = value;
        input.title = name === 'Drop' ? '−10 (left) to +10 (right)' : `${min} to ${max}`;
        input.setAttribute('aria-description', input.title);
        minus.disabled = value <= min;
        plus.disabled = value >= max;
    }

    function set(next) {
        const rounded = Math.round(next / step) * step;
        const limited = clamp(rounded, min, max);
        if (value !== limited) {
            value = limited;
            onValue(value);
        }
        paint();
    }

    function commit() {
        const raw = input.value.trim().replace('−', '-').replace(',', '.');
        if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) set(Number(raw));
        else paint();
    }

    function adjust(direction) {
        commit();
        set(value + direction * step);
    }

    input.onchange = commit;
    input.onblur = commit;
    input.onfocus = () => input.select();
    input.onkeydown = event => {
        if (event.key === 'Enter') input.blur();
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            adjust(event.key === 'ArrowUp' ? 1 : -1);
        }
    };
    bindStepper(minus, () => adjust(-1));
    bindStepper(plus, () => adjust(1));
    if (sign) sign.onclick = () => { commit(); set(-value); };
    paint();
    return {
        field, set,
        limit(nextMax) {
            max = nextMax;
            set(value);
        }
    };
}

const openMaps = new WeakSet();

function ballFields(ball, single, number, toggle) {
    const grid = document.createElement('div');
    grid.className = 'editor-grid';

    function updateMotors() {
        const rpm = calculateRPMs(ball[7], ball[8], ball[9]);
        ball[0] = rpm.top;
        ball[1] = rpm.bot;
    }

    const spin = numberField('Spin', ball[8], 0, SPIN_LIMITS[ball[7]] ?? 10, 0.5, value => {
        ball[8] = value;
        updateMotors();
    });
    if (ball[9] === 'back') spin.field.classList.add('backspin');
    const speed = numberField('Speed', ball[7], 0, 10, 0.5, value => {
        ball[7] = value;
        spin.limit(SPIN_LIMITS[value] ?? 10);
        updateMotors();
    });

    let map;
    function refreshMap() {
        if (setupPanel?.open) setupPanel.refresh();
        if (!map || map.panel.hidden) return;
        // The editor previews just this ball, including when it is switched off.
        const preview = [...ball];
        preview[6] = 1;
        if (!single) preview[10] = 0;
        map.draw(placementTargets([[preview]], number));
    }

    const scatter = single && numberField('Scatter', ball[10] || 0, 0, 10 - Math.abs(ball[3]), 0.5,
        value => { ball[10] = value; refreshMap(); });
    const drop = numberField('Drop', ball[3], -10, 10, 0.5, value => {
        ball[3] = value;
        if (scatter) scatter.limit(10 - Math.abs(value));
        refreshMap();
    });
    const height = numberField('Height', ball[2], -50, 100, 1, value => { ball[2] = value; });
    const bpm = numberField('BPM', Math.round(30 + ball[4] * 0.6), 30, 90, 1,
        value => { ball[4] = (value - 30) / 0.6; });
    const reps = numberField('Reps', ball[5], 1, 200, 1, value => { ball[5] = value; });
    grid.append(speed.field, spin.field, height.field, drop.field, bpm.field, reps.field);
    if (scatter) {
        scatter.field.classList.add('scatter-field');
        grid.append(scatter.field);
    }
    function showMap(open) {
        toggle.setAttribute('aria-expanded', String(open));
        if (open && !map) {
            map = placementMap(drop.set);
            grid.prepend(map.panel);
        }
        if (map) map.panel.hidden = !open;
        if (open) {
            openMaps.add(ball);
            refreshMap();
        } else openMaps.delete(ball);
    }
    toggle.onclick = () => {
        showMap(!openMaps.has(ball));
        if (openMaps.has(ball)) map.panel.scrollIntoView({ block: 'nearest' });
    };
    showMap(openMaps.has(ball));
    return grid;
}

// On iOS the keyboard resizes and may pan the visual viewport independently of the page.
const editor = document.getElementById('editor-modal');
function fitEditor() {
    if (!editor.classList.contains('open')) return;
    const viewport = window.visualViewport;
    editor.style.height = (viewport?.height ?? window.innerHeight) + 'px';
    editor.style.top = (viewport?.offsetTop ?? 0) + 'px';
    const field = document.activeElement.closest('#editor-body .editor-field');
    if (!field) return;
    const body = document.getElementById('editor-body');
    const bounds = body.getBoundingClientRect();
    const rect = field.getBoundingClientRect();
    if (rect.bottom > bounds.bottom - 6 || rect.top < bounds.top + 6) {
        body.scrollTop += rect.top - bounds.top - (bounds.height - rect.height) / 2;
    }
}
editor.addEventListener('focusin', () => requestAnimationFrame(fitEditor));
window.visualViewport?.addEventListener('resize', fitEditor);
window.visualViewport?.addEventListener('scroll', fitEditor);
window.addEventListener('resize', fitEditor);

// --- RENDER EDITOR ---

// Editor rules: random order needs at least 2 balls; a ball with variants has no scatter
// (the variants already give different spots). Applied after every change, before the display.
function applyEditorRules() {
    const chk = document.getElementById('chk-drill-random');
    if (chk && tempDrillData.length < 2) chk.checked = false;
    tempDrillData.forEach(step => {
        if (step.length > 1) step.forEach(opt => { if (opt[10]) opt[10] = 0; });
    });
}

function renderEditor() {
    const modalBody = document.getElementById('editor-body');
    modalBody.innerHTML = '';
    applyEditorRules();
    const expanded = setupPanel?.open;
    setupPanel = setupControl(tempDrillData, tempRobot);
    setupPanel.open = !!expanded;
    modalBody.append(setupPanel);
    
    // Hide "Shuffle balls" toggle if drill has only 1 step
    const shuffleContainer = document.querySelector('.random-toggle-container');
    if (shuffleContainer) {
        shuffleContainer.style.display = (tempDrillData && tempDrillData.length > 1) ? 'flex' : 'none';
    }

    const isConnected = bleState.isConnected;

    tempDrillData.forEach((stepOptions, stepIndex) => {
        const isActive = stepOptions[0][6] === undefined ? 1 : stepOptions[0][6];

        if (stepIndex > 0) {
            const swapDiv = document.createElement('div');
            swapDiv.className = 'swap-zone';
            swapDiv.innerHTML = `<button class="btn-swap" onclick="window.handleSwapSteps(${stepIndex - 1}, ${stepIndex})">⇅</button>`;
            modalBody.appendChild(swapDiv);
        }

        const groupDiv = document.createElement('div');
        groupDiv.className = `ball-group ${isActive ? '' : 'inactive'}`;
        
        const isSingle = stepOptions.length === 1;
        
        // Duplicate/Next Step Button (Header)
        const plusBtn = `
            <button class="btn-add-opt" title="Duplicate Ball" onclick="window.handleAddSequenceStep(${stepIndex})" ${tempDrillData.length >= MAX_BALLS ? 'disabled' : ''}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
            </button>`;

        groupDiv.innerHTML = `
            <div class="group-title">
                <div style="display:flex; align-items:center; gap:10px; flex:1;">
                    <span>Ball ${stepIndex + 1}</span>
                    <div class="ball-toggle ${isActive ? 'active' : ''}" onclick="window.handleToggleBallActive(${stepIndex})">
                        <div class="toggle-switch"></div>
                    </div>
                </div>
                ${plusBtn}
            </div>`;

        stepOptions.forEach((ballParams, optIndex) => {
            if (ballParams[7] === undefined) {
                const rev = reverseCalculate(ballParams[0], ballParams[1]);
                ballParams[7] = clamp(rev.speed, 0, 10);
                ballParams[8] = clamp(rev.spin, 0, 10);
                ballParams[9] = rev.type;
            }

            const type = ballParams[9];
            const optDiv = document.createElement('div');
            optDiv.className = 'option-card';

            // --- UPDATED: Swap Colors for Top/Back Toggle (Top=Blue, Back=Red) ---
            const toggleHtml = `
                <div class="spin-row">
                    <button type="button" class="placement-toggle">Placement</button>
                    <div class="spin-capsule">
                        <div class="sc-opt ${type === 'top' ? 'active' : ''}" 
                             style="${type === 'top' ? 'background:#0984e3' : ''}"
                             onclick="window.handleTypeToggle(${stepIndex}, ${optIndex}, 'top')">TOP</div>
                        <div class="sc-opt ${type === 'back' ? 'active' : ''}" 
                             style="${type === 'back' ? 'background:var(--danger)' : ''}"
                             onclick="window.handleTypeToggle(${stepIndex}, ${optIndex}, 'back')">BACK</div>
                    </div>
                </div>`;
            // ---------------------------------------------------------------------

            const isLastBall = tempDrillData.length === 1 && stepOptions.length === 1;
            
            const actionsHtml = `
                <div class="card-actions">
                     <button class="btn-action btn-act-test" 
                             onclick="window.handleTestBall(${stepIndex}, ${optIndex})" 
                             ${isConnected && isActive ? '' : 'disabled'}>Test Ball</button>
                     <button class="btn-action btn-act-clone" 
                             onclick="window.handleAddVariant(${stepIndex}, ${optIndex})">+ Variant</button>
                     <button class="btn-action btn-act-del" 
                             onclick="window.handleDeleteBall(${stepIndex}, ${optIndex})" 
                             ${isLastBall ? 'disabled' : ''}>Delete</button>
                </div>
            `;
            
            const label = stepOptions.length > 1 ? `<span class="option-label">Variant ${optIndex + 1}</span>` : '';
            optDiv.innerHTML = label + toggleHtml + actionsHtml;
            optDiv.querySelector('.card-actions').before(ballFields(ballParams, isSingle, stepIndex + 1, optDiv.querySelector('.placement-toggle')));
            groupDiv.appendChild(optDiv);
        });
        modalBody.appendChild(groupDiv);
    });

    // --- NEW: Add Button at Bottom of Sequence ---
    const atLimit = tempDrillData.length >= MAX_BALLS;
    const addZone = document.createElement('div');
    addZone.className = 'swap-zone';
    addZone.style.margin = "-10px 0 20px 0"; 
    addZone.innerHTML = `
        <button class="btn-swap" 
                style="color:var(--primary); border-color:var(--primary); width:32px; height:32px;" 
                onclick="window.handleAddSequenceStep(${tempDrillData.length - 1})" 
                title="Add New Ball" ${atLimit ? 'disabled' : ''}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
        </button>`;
    modalBody.appendChild(addZone);

    // The robot plays at most 9 balls per drill
    if (atLimit) {
        const note = document.createElement('div');
        note.className = 'ball-limit-note';
        const over = tempDrillData.length - MAX_BALLS;
        note.textContent = over > 0
            ? `This drill has ${tempDrillData.length} balls, the robot plays at most ${MAX_BALLS}. Delete or switch off ${over} ball${over === 1 ? '' : 's'}.`
            : `The robot plays at most ${MAX_BALLS} balls per drill.`;
        modalBody.appendChild(note);
    }
}

// --- HANDLERS ---

document.getElementById('mirror-drill').onclick = () => {
    if (!tempDrillData) return;
    // Commit any typed value before reflecting the draft about the table center.
    const body = document.getElementById('editor-body');
    body.querySelector('input:focus')?.blur();
    const scrollTop = body.scrollTop;
    const mirrored = mirroredSteps(tempDrillData);
    tempDrillData.forEach((step, i) => step.forEach((ball, j) => {
        if (openMaps.has(ball)) openMaps.add(mirrored[i][j]);
    }));
    tempDrillData = mirrored;
    tempRobot = mirrorRobot(tempRobot);
    renderEditor();
    body.scrollTop = scrollTop;
    showToast('Drill mirrored. Tap Mirror drill again to reverse.');
};

window.handleTypeToggle = (stepIdx, optIdx, newType) => {
    if (!tempDrillData) return;
    const ball = tempDrillData[stepIdx][optIdx];
    if(ball[9] === newType) return;
    ball[9] = newType;
    const res = calculateRPMs(ball[7], ball[8], ball[9]);
    ball[0] = res.top; ball[1] = res.bot;
    renderEditor(); 
};

window.handleSwapSteps = (idxA, idxB) => {
    if (!tempDrillData) return;
    [tempDrillData[idxA], tempDrillData[idxB]] = [tempDrillData[idxB], tempDrillData[idxA]];
    renderEditor(); 
};

window.handleToggleBallActive = (stepIdx) => {
    if (!tempDrillData) return;
    const currentVal = tempDrillData[stepIdx][0][6] === undefined ? 1 : tempDrillData[stepIdx][0][6];
    tempDrillData[stepIdx].forEach(opt => opt[6] = currentVal === 1 ? 0 : 1);
    renderEditor();
};

window.handleAddSequenceStep = (sourceStepIndex) => {
    if (tempDrillData.length >= MAX_BALLS) { showToast(`The robot plays at most ${MAX_BALLS} balls per drill`); return; }
    const fullStepClone = JSON.parse(JSON.stringify(tempDrillData[sourceStepIndex]));
    tempDrillData.splice(sourceStepIndex + 1, 0, fullStepClone);
    renderEditor();
    editor.querySelectorAll('.ball-group')[sourceStepIndex + 1].scrollIntoView({ block: 'start' });
};

window.handleAddVariant = (stepIndex, sourceOptIndex) => {
    const baseConfig = JSON.parse(JSON.stringify(tempDrillData[stepIndex][sourceOptIndex]));
    tempDrillData[stepIndex].push(baseConfig);
    renderEditor();
    const group = editor.querySelectorAll('.ball-group')[stepIndex];
    group.lastElementChild.scrollIntoView({ block: 'nearest' });
};

window.handleDeleteBall = (stepIdx, optIdx) => {
    if (tempDrillData.length <= 1 && tempDrillData[0].length <= 1) {
        showToast("Cannot delete last ball"); return;
    }
    tempDrillData[stepIdx].splice(optIdx, 1);
    if (tempDrillData[stepIdx].length === 0) tempDrillData.splice(stepIdx, 1);
    renderEditor();
};

// --- Save As: pick the target collection from a list ---

function targetCollections() {
    return collections.filter(c => c.type !== 'nova');   // Nova collections take no new drills
}

function renderSaveAsList() {
    const box = document.getElementById('save-cat-list');
    if (!box) return;
    box.innerHTML = '';

    targetCollections().forEach(col => {
        const n = (userCustomDrills[col.id] || []).length;
        const full = n >= MAX_DRILLS_PER_COLLECTION;
        const row = document.createElement('div');
        row.className = 'pick-row' + (col.id === selectedSaveCat ? ' selected' : '') + (full ? ' full' : '');
        const name = document.createElement('span');
        name.textContent = col.name;
        const info = document.createElement('span');
        info.className = 'pick-info';
        info.textContent = full ? 'full' : `${n} / ${MAX_DRILLS_PER_COLLECTION}`;
        row.appendChild(name);
        row.appendChild(info);
        if (!full) row.onclick = () => { selectedSaveCat = col.id; renderSaveAsList(); };
        box.appendChild(row);
    });

    const add = document.createElement('div');
    add.className = 'pick-row pick-new';
    add.textContent = '+ New collection…';
    add.onclick = async () => {
        const name = await askText({ title: 'New collection', max: COLLECTION_NAME_MAX, ok: 'Create', validate: (t) => validateCollectionName(t) });
        if (name === null) return;
        const res = createCollection(name);
        if (res.error) { showToast(res.error); return; }
        selectedSaveCat = res.collection.id;
        renderSaveAsList();
    };
    box.appendChild(add);
}

// Suggested name for "Save As": the current drill name plus a free number ("Spin Loop" -> "Spin Loop 1")
function suggestCopyName() {
    const el = document.getElementById('editor-drill-name');
    let base = (el ? el.textContent : '').replace(/[^a-zA-Z0-9.\-#\[\]><\+\)\( ]/g, '').trim().replace(/ \d+$/, '');
    if (!base) base = 'New Drill';
    const used = new Set();
    Object.values(userCustomDrills).forEach(list => list.forEach(d => used.add(d.name.toLowerCase())));
    for (let i = 1; i < 1000; i++) {
        const suffix = ` ${i}`;
        const name = base.slice(0, 40 - suffix.length).trim() + suffix;
        if (!used.has(name.toLowerCase())) return name;
    }
    return base.slice(0, 40);
}

window.handleSaveAsDrill = () => {
    // Default target: the collection you are in, otherwise the first one with room
    const open = getCollection(currentCollectionId);
    const hasRoom = (c) => c && c.type !== 'nova' && (userCustomDrills[c.id] || []).length < MAX_DRILLS_PER_COLLECTION;
    const fallback = targetCollections().find(hasRoom);
    selectedSaveCat = hasRoom(open) ? open.id : (fallback ? fallback.id : null);

    const nameInput = document.getElementById('save-name');
    if (nameInput) nameInput.value = suggestCopyName();
    renderSaveAsList();

    document.getElementById('save-as-modal').classList.add('open');
    setTimeout(() => {
        if (!nameInput) return;
        nameInput.focus();
        const n = nameInput.value.length;
        nameInput.setSelectionRange(n, n);
    }, 100);
};

window.closeSaveAsModal = () => {
    document.getElementById('save-as-modal').classList.remove('open');
};

window.performSaveAs = () => {
    const newName = document.getElementById('save-name').value.trim();
    if(!newName) { showToast("Enter a name"); return; }
    if (newName.length > 40) { showToast("Name too long"); return; }
    if (!/^[a-zA-Z0-9.\-#\[\]><\+\)\( ]+$/.test(newName)) { showToast("Invalid characters"); return; }

    const targetCat = selectedSaveCat;
    const target = getCollection(targetCat);
    if (!target || !userCustomDrills[targetCat]) { showToast("Choose a collection"); return; }
    if (userCustomDrills[targetCat].length >= MAX_DRILLS_PER_COLLECTION) { 
        showToast(`${target.name} is full (Max ${MAX_DRILLS_PER_COLLECTION})`); return; 
    }

    const newKey = makeDrillKey(newName);
    userCustomDrills[targetCat].push({ name: newName, key: newKey });

    let baseDrill = currentDrills[editingDrillKey] || { 1: [], 2: [], 3: [] }; 
    const newDrillData = JSON.parse(JSON.stringify(baseDrill));
    // A new drill has one version only: the one currently being edited
    newDrillData.robot = { ...tempRobot };
    newDrillData[1] = tempDrillData;
    newDrillData[2] = [];
    newDrillData[3] = [];
    
    const chk = document.getElementById('chk-drill-random');
    if (chk) newDrillData.random = chk.checked;

    currentDrills[newKey] = newDrillData;
    saveDrillsToStorage(); 
    saveCollections();

    window.closeSaveAsModal();
    closeEditor();
    openEditor(newKey);
    document.dispatchEvent(new CustomEvent('drills-updated'));
    document.dispatchEvent(new CustomEvent('open-collection', { detail: targetCat }));
    showToast(`Saved to ${target.name}`);
};

// Same delete dialog as swiping a drill in the list; the editor closes after deleting
window.handleDeleteDrill = () => {
    if (!editingDrillKey || !editingDrillKey.startsWith('cust_')) return;
    askDeleteDrill(editingDrillKey, () => closeEditor());
};

window.handleRenameDrill = async () => {
    if (!editingDrillKey || !editingDrillKey.startsWith('cust_')) return;
    
    const nameEl = document.getElementById('editor-drill-name');
    const currentName = nameEl ? nameEl.textContent : "New Drill";
    
    const newName = await askText({
        title: 'Rename drill', value: currentName, max: 40, ok: 'Rename',
        validate: (t) => !t ? 'Enter a name' : (!/^[a-zA-Z0-9.\-#\[\]><\+\)\( ]+$/.test(t) ? 'Invalid characters' : null)
    });
    if (!newName || newName === currentName) return;

    const newKey = makeDrillKey(newName);
    const owner = findUserDrill(editingDrillKey);
    const entry = owner ? owner.entry : null;
    
    if (entry) {
        entry.name = newName;
        entry.key = newKey;
        currentDrills[newKey] = currentDrills[editingDrillKey];
        delete currentDrills[editingDrillKey];

        editingDrillKey = newKey;
        saveCollections(); 
        saveDrillsToStorage(); 
        updateTitleDisplay(newKey);
        showToast("Renamed");
        document.dispatchEvent(new CustomEvent('drills-updated'));
    }
};

function updateTitleDisplay(key) {
    let displayName = key;
    let isCustom = false;
    
    if (key.startsWith('cust_')) {
        isCustom = true;
        const owner = findUserDrill(key);
        displayName = owner ? owner.entry.name : key.replace(/^cust_([A-C]_)?/, '');
    } else {
        displayName = key.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    }
    
    const nameEl = document.getElementById('editor-drill-name');
    const iconEl = document.getElementById('editor-drill-edit-icon');
    const container = document.querySelector('#editor-modal .title-container');

    if(nameEl) nameEl.textContent = displayName;
    
    if(isCustom) {
        if(iconEl) iconEl.style.display = 'inline-block';
        if(container) {
            container.style.pointerEvents = '';
            container.onclick = () => window.handleRenameDrill();
        }
    } else {
        if(iconEl) iconEl.style.display = 'none';
        if(container) {
            container.style.pointerEvents = 'none';
            container.onclick = null;
        }
    }
}

window.handleTestBall = async (stepIdx, optIdx) => {
    if (!bleState.isConnected) { showToast("Device not connected"); return; }
    const d = tempDrillData[stepIdx][optIdx];

    const ballData = packBall(d[0], d[1], d[2], d[3], d[4], 1); 
    const buffer = new ArrayBuffer(31); 
    const view = new DataView(buffer);
    view.setUint8(0, 0x81); view.setUint16(1, 28, true); 
    view.setUint8(3, 1);
    view.setUint16(4, 1, true); 
    view.setUint8(6, 0);
    new Uint8Array(buffer).set(ballData, 7);
    try { await sendPacket(new Uint8Array(buffer)); showToast("Test Ball Fired"); } 
    catch (e) { console.error(e); showToast("Test Failed"); }
};

window.handleTestCombo = () => {
    if (!bleState.isConnected) { showToast("Device not connected"); return; }
    if (!tempDrillData || tempDrillData.length === 0) return;

    // Play the drill endlessly via the runner until the user presses STOP
    const isRandom = document.getElementById('chk-drill-random')?.checked || false;
    startTestRun(tempDrillData, isRandom);
};

// Tapping the free space around a dialog closes it, like its X / Cancel button.
// Only a tap that starts AND ends on the backdrop counts, so dragging a slider past the edge does not close it.
// Not included on purpose: the name dialogs (typed text would be lost) and the running-drill screens.
const BACKDROP_CLOSE = {
    'editor-modal': () => requestCloseEditor(),
    'unsaved-modal': () => window.closeUnsaved(),
    'delete-collection-modal': () => window.closeDeleteCollection(),
    'delete-drill-modal': () => window.closeDeleteDrill(),
    'reset-stats-modal': () => window.closeResetStats(),
    'about-modal': () => window.closeAboutModal(),
    'summary-modal': () => window.closeSummaryModal()
};
let backdropPressed = null;
document.addEventListener('pointerdown', (e) => {
    const id = e.target && e.target.id;
    backdropPressed = (id && BACKDROP_CLOSE[id] && e.target.classList.contains('open')) ? id : null;
});
document.addEventListener('click', (e) => {
    const id = e.target && e.target.id;
    if (backdropPressed && id === backdropPressed) BACKDROP_CLOSE[id]();
    backdropPressed = null;
});
