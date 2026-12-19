import { 
    initData, 
    setLevel, 
    setMode, 
    resetStats, 
    appStats,
    currentCollectionId,
    countdownSeconds,
    setCountdownSeconds,
    goalMinutes,
    setGoalMinutes
} from './state.js';

import { 
    connectDevice, 
    disconnectDevice, 
    bleState 
} from './bluetooth.js';

import { 
    openEditor, 
    closeEditor, 
    requestCloseEditor,
    saveDrillChanges 
} from './editor.js';

import { 
    renderDrillButtons, 
    updateDrillButtonStates, 
    setTheme, 
    updateStatsUI,
    updateSessionCard,
    showSessionSummary 
} from './ui.js';

import { showToast, unlockAudio } from './utils.js';
import { initScreens, renderAll, chooseLevel, chooseMode, commitRunInputs } from './screens.js';

import { 
    startDrillSequence, 
    stopRun, 
    togglePause,
    skipCountdown, // <--- ADDED IMPORT
    handleVisibilityChange,
    saveRunningTime
} from './runner.js';

import { renderStats } from './stats.js';
import { initSync } from './cloud.js';
import { exportCollectionsCsv } from './csv.js';

// --- Initialization ---

document.addEventListener('DOMContentLoaded', () => {
    initData();
    initScreens();
    initSync();
    updateStatsUI();
    setupEventListeners();
    showGoalValue();
    // Goal field: Enter / Done closes the keyboard, and so does a tap anywhere else
    const goalInput = document.getElementById('goal-input');
    goalInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') goalInput.blur(); });
    document.addEventListener('pointerdown', (e) => {
        if (document.activeElement === goalInput && e.target !== goalInput) goalInput.blur();
    });
    // The signal tone needs one tap on the page before the browser allows sound
    ['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, unlockAudio, { passive: true }));
    console.log("Nova Drill Control: Modules Loaded");
});

// --- Event Listeners Setup ---

function setupEventListeners() {
    const btnConnect = document.getElementById('btn-connect');
    if (btnConnect) {
        btnConnect.onclick = () => {
            if (bleState.isConnected) {
                disconnectDevice();
                showSessionSummary(); 
            }
            else connectDevice();
        };
    }

    // --- NEW: Tap to Skip Countdown ---
    const runDisplay = document.getElementById('run-display');
    if (runDisplay) {
        runDisplay.onclick = () => {
            skipCountdown();
        };
    }
    // ----------------------------------

    document.addEventListener('drills-updated', () => {
        renderAll();
        updateDrillButtonStates();
    });
    
    // --- ADDED: Listen for stats reset ---
    document.addEventListener('stats-updated', () => {
        updateStatsUI();
        renderStats();
    });
    
    // --- Screen Wake Lock: re-acquire when the tab becomes visible again ---
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // Reload or close in the middle of a drill: book the training time so far
    window.addEventListener('pagehide', saveRunningTime);

    document.addEventListener('connection-changed', () => {
        updateDrillButtonStates();
        updateSessionCard();
        const editorModal = document.getElementById('editor-modal');
        if(editorModal && editorModal.classList.contains('open')) {
            const testBtns = document.querySelectorAll('.btn-act-test');
            testBtns.forEach(b => b.disabled = !bleState.isConnected);
        }
    });
}

// --- Window Binding for HTML Compatibility ---


// Countdown before a drill starts: - / + buttons on the Settings screen (0 - 5 s)
window.stepCountdown = (delta) => {
    const v = setCountdownSeconds((countdownSeconds || 0) + delta);
    document.getElementById('countdown-value').textContent = v;
};

// Session training goal in minutes (empty or 0 = off): the signal tone plays when it is reached
export function showGoalValue() {
    const el = document.getElementById('goal-input');
    if (el) el.value = goalMinutes > 0 ? String(goalMinutes) : '';
}
// Digits only, max 999; saved while typing
window.goalTyped = (el) => {
    const digits = el.value.replace(/\D/g, '').slice(0, 3);
    if (el.value !== digits) el.value = digits;
    setGoalMinutes(digits);
    updateSessionCard();
};
// When the field is left: tidy the value (007 -> 7, 0 -> empty)
window.goalDone = () => showGoalValue();
window.setTheme = setTheme;

window.setLevel = (lvl) => chooseLevel(lvl);
window.setMode = (mode) => chooseMode(mode);

window.resetStats = () => document.getElementById('reset-stats-modal').classList.add('open');
window.closeResetStats = () => document.getElementById('reset-stats-modal').classList.remove('open');
window.performResetStats = () => { window.closeResetStats(); resetStats(); };
window.handleShareCollection = () => { if (currentCollectionId) exportCollectionsCsv(currentCollectionId); };

window.openEditor = openEditor;
window.closeEditor = closeEditor;
window.requestCloseEditor = requestCloseEditor;
window.saveDrillChanges = saveDrillChanges;
window.togglePause = togglePause;
window.stopRun = stopRun;

window.handleDrillClick = (key, btn, onEnd, mirror) => {
    if (!bleState.isConnected) {
        showToast("Not connected - connect on the home screen");
        return;
    }
    commitRunInputs();   // empty or invalid Count / Time / Pause fields are corrected before the start
    document.querySelectorAll('.btn-drill').forEach(b => b.classList.remove('running'));
    btn.classList.add('running');
    startDrillSequence(key, onEnd, mirror);
};
