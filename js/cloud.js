import { activeState, readState, applyState, equal, emptyState, mergeStates, decodeSnapshot } from './sync-data.js';
import { isRunActive } from './runner.js';
import { bleState } from './bluetooth.js';

const owner = 'WSjiJ6fbF2WrZdjOq8P3xjD1FFv1';
const config = {
    apiKey: 'AIzaSyD0-yNhoyKGDCSkwC3hxWuVTZttRzolPRU',
    authDomain: 'nova-f7039.firebaseapp.com',
    projectId: 'nova-f7039',
    storageBucket: 'nova-f7039.firebasestorage.app',
    messagingSenderId: '125178936767',
    appId: '1:125178936767:web:89b4fa8fa8985d0173b50a'
};
const enabled = 'nova3_syncEnabled';
const baseline = 'nova3_syncBase';
const $ = id => document.getElementById('cloud-' + id);
const report = text => { $('status').textContent = text; };
let client, busy = false, paused = false;

// Load Firebase only for users who opt in. A CDN failure must never block training.
async function connect() {
    if (client) return client;
    const url = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';
    const [app, authSDK, dbSDK] = await Promise.all(
        ['app', 'auth', 'firestore-lite'].map(name => import(url + name + '.js'))
    );
    const instance = app.initializeApp(config);
    const auth = authSDK.getAuth(instance);
    await auth.authStateReady();
    const db = dbSDK.getFirestore(instance);
    const ref = dbSDK.doc(db, 'users', owner, 'state', 'trainer');
    client = { auth, authSDK, dbSDK, db, ref };
    return client;
}

function showAccount(signedIn) {
    $('login').hidden = signedIn;
    $('actions').hidden = !signedIn;
    const last = JSON.parse(localStorage.getItem(baseline));
    $('last').textContent = signedIn && last ? 'Last sync on this device · ' + new Date(last.at).toLocaleString() : '';
}

async function perform(action) {
    if (busy) return;
    busy = true;
    document.querySelectorAll('#cloud-panel button').forEach(b => b.disabled = true);
    try {
        await action();
    } catch (e) {
        const message = e.code === 'permission-denied' ? 'Check Firestore rules and the owner UID.' :
            e.code?.startsWith('auth/') ? 'Sign-in failed. Check your account and Email/Password settings.' :
            'Sync unavailable. Local data is still available.';
        report(message + (e.code ? ' (' + e.code + ')' : ''));
    } finally {
        busy = false;
        document.querySelectorAll('#cloud-panel button').forEach(b => b.disabled = false);
    }
}

function pause(message) {
    paused = true;
    report(message);
}

function idle() {
    return !bleState.isConnected && !isRunActive() &&
        !document.querySelector('dialog[open], .modal-overlay.open, #screen-collection:not(.hidden)') &&
        !document.activeElement?.matches('input, textarea');
}

async function sync(manual) {
    if (isRunActive()) return report('Finish training before syncing.');
    if (!navigator.onLine) return report('Offline. Changes stay on this device until reconnection.');
    const { auth, dbSDK, db, ref } = await connect();
    if (auth.currentUser?.uid !== owner) {
        localStorage.removeItem(enabled);
        showAccount(false);
        return report('Sign in with the configured owner account.');
    }
    showAccount(true);
    const base = JSON.parse(localStorage.getItem(baseline));
    if (!manual && (!base || paused)) return;
    const local = readState(localStorage);
    const payload = JSON.stringify(local);
    if (new Blob([payload]).size > 900000) return pause('Sync limit reached. Export a backup before continuing.');
    report('Syncing…');
    // Only write against a known revision. Firestore retries transactions on concurrent changes.
    const result = await dbSDK.runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const remote = snap.exists() ? snap.data() : null;
        if (!remote && base) throw new Error('Cloud state missing');
        if (remote) {
            const data = decodeSnapshot(remote);
            if (equal(local, data)) return { revision: remote.revision, data };
            // A fresh device may differ only by retired presets. Never overwrite unrelated remote changes.
            if (remote.revision !== base?.revision && !equal(local, activeState(data))) {
                return { revision: remote.revision, data, incoming: true };
            }
        }
        const revision = (remote?.revision ?? 0) + 1;
        tx.set(ref, { version: 1, revision, payload });
        return { revision, data: local };
    });
    if (auth.currentUser?.uid !== owner) return;
    if (result.incoming) {
        // Never reload underneath a drill, editor or Bluetooth session.
        if (!idle() || !equal(local, readState(localStorage))) {
            return pause('Cloud changes waiting. Disconnect the robot, then tap Sync now in Settings.');
        }
        if (!base && !manual) return;
        let merged;
        const resolve = (path, left, right) => {
            if (!manual) throw new Error('conflict');
            const choice = prompt('Both devices changed ' + path + '. Type local or cloud to choose a version. Cancel to leave both unchanged.');
            if (choice === 'local') return left;
            if (choice === 'cloud') return right;
            throw new Error('conflict');
        };
        try {
            if (!base && !equal(local, emptyState())) {
                const choice = prompt('Cloud data already exists. Type merge to combine independent training totals, or cloud to replace this device’s synced data. Cancel to keep both unchanged.');
                if (choice === 'cloud') merged = activeState(result.data);
                else if (choice !== 'merge') return pause('Sync cancelled. No data changed.');
            }
            merged ??= mergeStates(base?.data ?? emptyState(), local, result.data, resolve);
        } catch (error) {
            if (error.message === 'conflict') return pause('Conflicting edits. Tap Sync now to resolve.');
            throw error;
        }
        // Record the downloaded revision first. If applying it fails restore the prior baseline.
        const previous = localStorage.getItem(baseline);
        localStorage.setItem(baseline, JSON.stringify({ revision: result.revision, data: result.data, at: Date.now() }));
        try { applyState(localStorage, merged); }
        catch (err) {
            if (previous) localStorage.setItem(baseline, previous);
            else localStorage.removeItem(baseline);
            throw err;
        }
        localStorage.setItem(enabled, '1');
        location.reload();
        return;
    }
    localStorage.setItem(baseline, JSON.stringify({ ...result, at: Date.now() }));
    localStorage.setItem(enabled, '1');
    paused = false;
    showAccount(true);
    report('Automatic sync on');
}

export function initSync() {
    $('login').onsubmit = event => {
        event.preventDefault();
        perform(async () => {
            report('Signing in…');
            const { auth, authSDK } = await connect();
            const password = $('password').value;
            $('password').value = '';
            const login = await authSDK.signInWithEmailAndPassword(auth, $('email').value.trim(), password);
            if (login.user.uid !== owner) {
                await authSDK.signOut(auth);
                return report('This account is not the configured owner.');
            }
            showAccount(true);
            report('Signed in. Tap Sync now to enable automatic sync.');
        });
    };
    $('logout').onclick = () => perform(async () => {
        localStorage.removeItem(enabled);
        await client.authSDK.signOut(client.auth);
        showAccount(false);
        report('Signed out. This device keeps its local data.');
    });
    $('sync').onclick = () => perform(() => sync(true));
    const auto = () => {
        if (localStorage.getItem(enabled) && !paused && !isRunActive()) perform(() => sync(false));
    };
    window.addEventListener('online', auto);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) auto(); });
    // Coalesce bursts of saves and never send per-ball writes while the robot is running.
    setInterval(() => {
        if (busy || paused || document.hidden || !navigator.onLine || isRunActive() || !localStorage.getItem(enabled)) return;
        const last = JSON.parse(localStorage.getItem(baseline));
        if (last && !equal(readState(localStorage), last.data)) auto();
    }, 15000);
    auto();
}
