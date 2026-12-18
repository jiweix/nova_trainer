export const SERVICE_UUID = 0xfeff;
export const UUID_S = "02f00000-0000-0000-0000-00000000fe00";
export const UUID_N = "02f00000-0000-0000-0000-00000000ff02";
export const UUID_W = "02f00000-0000-0000-0000-00000000ff01";
export const SALT = "Mjgx1jAwXDBaMFcxCz3JBgNVBAYT4kJF7Rkw";
export const MSG_DONE = "00020300050100";

export const CATEGORIES = {
    complex: [
        "push(b)-loop(b)-push(f)-loop(f)",
        "L-3-points",
        "L-3-points-r",
        "L-footwork",
        "push(b)-loop(f)-drive(b)",
        "push(f)-loop(b)-drive(f)",
        "push(f)-loop(f)-drive(f)",
        "push(b)-loop(b)-drive(b)",
        "push(f)-loop(b)-drive(b)",
        "push(b)-loop(f)-drive(f)",
        "push(b)-loop(b)-drive(f)",
        "random-drive",
        "23-random-drive",
        "all-random"
    ],
    combined: [
        "loop(b)-drive(b)",
        "loop(f)-drive(f)",
        "drive(f)-drive(b)",
        "push(f)-drive(f)",
        "push(b)-loop(b)",
        "loop(f)-drive(b)",
        "push(f)-loop(b)",
        "drive(f)-drive(f)",
        "push(b)-loop(f)",
        "push(f)-loop(f)",
        "loop(f)-loop(f)",
        "loop(b)-drive(f)"
    ],
    "custom-a": [], "custom-b": [], "custom-c": [],
    basic: []
};

// Physics Constants
export const RPM_MIN = 400;
export const RPM_MAX = 7500;

// Constraints: Speed (Key) -> Max Spin (Value)
export const SPIN_LIMITS = {
    "0": 2, "0.5": 3, 
    "1": 4, "1.5": 5, 
    "2": 6, "2.5": 7, 
    "3": 8, "3.5": 9, 
    "4": 10, "4.5": 10, 
    "5": 9, "5.5": 8, 
    "6": 8, "6.5": 7, 
    "7": 6, "7.5": 5, 
    "8": 4, "8.5": 3, 
    "9": 2, "9.5": 1, 
    "10": 0
};

export function calculateRPMs(speed, spin, type, roundRPM = Math.round) {
    const baseSpeed = 970 + (630.5 * speed);
    const spinFactor = 342 * spin;
    let top, bot;
    if (type === 'top') { top = baseSpeed + spinFactor; bot = baseSpeed - spinFactor; }
    else { top = baseSpeed - spinFactor; bot = baseSpeed + spinFactor; }
    return { top: Math.max(RPM_MIN, Math.min(RPM_MAX, roundRPM(top))), bot: Math.max(RPM_MIN, Math.min(RPM_MAX, roundRPM(bot))) };
}

export function reverseCalculate(top, bot) {
    const type = top >= bot ? 'top' : 'back';
    const baseSpeed = (top + bot) / 2;
    const speedRaw = (baseSpeed - 970) / 630.5;
    const diff = Math.abs(top - bot) / 2;
    const spinRaw = diff / 342;
    return { speed: Math.round(speedRaw * 2) / 2, spin: Math.round(spinRaw * 2) / 2, type: type };
}

// Speed and spin use half steps from 0 to 10. See SPIN_LIMITS above.
// Truncate fractional RPMs to preserve the original presets. The editor rounds them.
function ball({ speed, spin, type, height = 18, drop, bpm, reps = 1 }) {
    const { top, bot } = calculateRPMs(speed, spin, type, Math.trunc);
    return [top, bot, height, drop, (bpm - 30) / 0.6, reps];
}

// Presets use stroke, side (B or F) and level. Mix levels with combine([PUSH_B_2, DRIVE_F_3]).
const PUSH_B_1 = ball({ speed: 1.5, spin: 2.5, type: 'back', drop: -5, bpm: 42 });
const PUSH_B_2 = ball({ speed: 1.5, spin: 3, type: 'back', drop: -5, bpm: 48 });
const PUSH_B_3 = ball({ speed: 1.5, spin: 3.5, type: 'back', drop: -5, bpm: 56 });

const PUSH_F_1 = ball({ speed: 1.5, spin: 3, type: 'back', drop: 5, bpm: 42 });
const PUSH_F_2 = ball({ speed: 1.5, spin: 3, type: 'back', drop: 5, bpm: 48 });
const PUSH_F_3 = ball({ speed: 1.5, spin: 3.5, type: 'back', drop: 5, bpm: 56 });

const DRIVE_B_1 = ball({ speed: 3, spin: 4, type: 'top', drop: -5, bpm: 54 });
const DRIVE_B_2 = ball({ speed: 3.5, spin: 5, type: 'top', drop: -5, bpm: 60 });
const DRIVE_B_3 = ball({ speed: 4, spin: 5.5, type: 'top', drop: -5, bpm: 72 });

const DRIVE_F_1 = ball({ speed: 3, spin: 4, type: 'top', drop: 5, bpm: 54 });
const DRIVE_F_2 = ball({ speed: 3.5, spin: 5, type: 'top', drop: 5, bpm: 60 });
const DRIVE_F_3 = ball({ speed: 4, spin: 6, type: 'top', drop: 5, bpm: 72 });

const LOOP_B_1 = ball({ speed: 2, spin: 4, type: 'back', drop: -5, bpm: 42 });
const LOOP_B_2 = ball({ speed: 2, spin: 5, type: 'back', drop: -5, bpm: 48 });
const LOOP_B_3 = ball({ speed: 2, spin: 6, type: 'back', drop: -5, bpm: 56 });

const LOOP_F_1 = ball({ speed: 2, spin: 4, type: 'back', drop: 5, bpm: 42 });
const LOOP_F_2 = ball({ speed: 2, spin: 5, type: 'back', drop: 5, bpm: 48 });
const LOOP_F_3 = ball({ speed: 2, spin: 6, type: 'back', drop: 5, bpm: 56 });

const L_DRIVE_B_1 = ball({ speed: 5, spin: 4.5, type: 'top', drop: -5, bpm: 54 });
const L_DRIVE_B_2 = ball({ speed: 5.5, spin: 5, type: 'top', drop: -5, bpm: 60 });
const L_DRIVE_B_3 = ball({ speed: 6, spin: 6.5, type: 'top', drop: -5, bpm: 72 });

const L_DRIVE_B_1_slow = ball({ speed: 5, spin: 4.5, type: 'top', drop: -5, bpm: 30 });
const L_DRIVE_B_2_slow = ball({ speed: 5.5, spin: 5, type: 'top', drop: -5, bpm: 35 });
const L_DRIVE_B_3_slow = ball({ speed: 6, spin: 6.5, type: 'top', drop: -5, bpm: 40 });

const L_DRIVE_M_1 = ball({ speed: 5, spin: 4.5, type: 'top', drop: 0, bpm: 54 });
const L_DRIVE_M_2 = ball({ speed: 5.5, spin: 5, type: 'top', drop: 0, bpm: 60 });
const L_DRIVE_M_3 = ball({ speed: 6, spin: 6.5, type: 'top', drop: 0, bpm: 72 });

const L_DRIVE_F_1 = ball({ speed: 5, spin: 4.5, type: 'top', drop: 6, bpm: 54 });
const L_DRIVE_F_2 = ball({ speed: 5.5, spin: 5, type: 'top', drop: 6, bpm: 60 });
const L_DRIVE_F_3 = ball({ speed: 6, spin: 6.5, type: 'top', drop: 6, bpm: 72 });

const L_HIGH_F_1 = ball({ speed: 3, spin: 3.5, type: 'top', height: 40, drop: 6, bpm: 35 });

// Each step holds ball variants. Basic drills also store the active flag.
const single = preset => [[[...preset, 1]]];
const combine = presets => presets.map(preset => [preset]);

export const DEFAULT_DRILLS = {
    // --- COMBINED ---
    "loop(b)-drive(b)": {
        1: combine([LOOP_B_1, DRIVE_B_1]),
        2: combine([LOOP_B_2, DRIVE_B_2]),
        3: combine([LOOP_B_3, DRIVE_B_3])
    },
    "loop(f)-drive(f)": {
        1: combine([LOOP_F_1, DRIVE_F_1]),
        2: combine([LOOP_F_2, DRIVE_F_2]),
        3: combine([LOOP_F_3, DRIVE_F_3])
    },
    "drive(f)-drive(b)": {
        1: combine([DRIVE_F_1, DRIVE_B_1]),
        2: combine([DRIVE_F_2, DRIVE_B_2]),
        3: combine([DRIVE_F_3, DRIVE_B_3])
    },
    "push(f)-drive(f)": {
        1: combine([PUSH_F_1, DRIVE_F_1]),
        2: combine([PUSH_F_2, DRIVE_F_2]),
        3: combine([PUSH_F_3, DRIVE_F_3])
    },
    "push(b)-loop(b)": {
        1: combine([PUSH_B_1, LOOP_B_1]),
        2: combine([PUSH_B_2, LOOP_B_2]),
        3: combine([PUSH_B_3, LOOP_B_3])
    },
    "loop(f)-drive(b)": {
        1: combine([LOOP_F_1, DRIVE_B_1]),
        2: combine([LOOP_F_2, DRIVE_B_2]),
        3: combine([LOOP_F_3, DRIVE_B_3])
    },
    "push(f)-loop(b)": {
        1: combine([PUSH_F_1, LOOP_B_1]),
        2: combine([PUSH_F_2, LOOP_B_2]),
        3: combine([PUSH_F_3, LOOP_B_3])
    },
    "drive(f)-drive(f)": {
        1: combine([DRIVE_F_1, DRIVE_F_1]),
        2: combine([DRIVE_F_2, DRIVE_F_2]),
        3: combine([DRIVE_F_3, DRIVE_F_3])
    },
    "push(b)-loop(f)": {
        1: combine([PUSH_B_1, LOOP_F_1]),
        2: combine([PUSH_B_2, LOOP_F_2]),
        3: combine([PUSH_B_3, LOOP_F_3])
    },
    "push(f)-loop(f)": {
        1: combine([PUSH_F_1, LOOP_F_1]),
        2: combine([PUSH_F_2, LOOP_F_2]),
        3: combine([PUSH_F_3, LOOP_F_3])
    },
    "loop(f)-loop(f)": {
        1: combine([LOOP_F_1, LOOP_F_1]),
        2: combine([LOOP_F_2, LOOP_F_2]),
        3: combine([LOOP_F_3, LOOP_F_3])
    },
    "loop(b)-drive(f)": {
        1: combine([LOOP_B_1, DRIVE_F_1]),
        2: combine([LOOP_B_2, DRIVE_F_2]),
        3: combine([LOOP_B_3, DRIVE_F_3])
    },

    // --- COMPLEX ---
    "push(b)-loop(f)-drive(b)": {
        1: combine([PUSH_B_1, LOOP_F_1, DRIVE_B_1, DRIVE_B_1]),
        2: combine([PUSH_B_2, LOOP_F_2, DRIVE_B_2, DRIVE_B_2]),
        3: combine([PUSH_B_3, LOOP_F_3, DRIVE_B_3, DRIVE_B_3])
    },
    "push(f)-loop(b)-drive(f)": {
        1: combine([PUSH_F_1, LOOP_B_1, DRIVE_F_1, DRIVE_F_1]),
        2: combine([PUSH_F_2, LOOP_B_2, DRIVE_F_2, DRIVE_F_2]),
        3: combine([PUSH_F_3, LOOP_B_3, DRIVE_F_3, DRIVE_F_3])
    },
    "push(f)-loop(f)-drive(f)": {
        1: combine([PUSH_F_1, LOOP_F_1, DRIVE_F_1, DRIVE_F_1]),
        2: combine([PUSH_F_2, LOOP_F_2, DRIVE_F_2, DRIVE_F_2]),
        3: combine([PUSH_F_3, LOOP_F_3, DRIVE_F_3, DRIVE_F_3])
    },
    "push(b)-loop(b)-drive(b)": {
        1: combine([PUSH_B_1, LOOP_B_1, DRIVE_B_1, DRIVE_B_1]),
        2: combine([PUSH_B_2, LOOP_B_2, DRIVE_B_2, DRIVE_B_2]),
        3: combine([PUSH_B_3, LOOP_B_3, DRIVE_B_3, DRIVE_B_3])
    },
    "push(f)-loop(b)-drive(b)": {
        1: combine([PUSH_F_1, LOOP_B_1, DRIVE_B_1, DRIVE_B_1]),
        2: combine([PUSH_F_2, LOOP_B_2, DRIVE_B_2, DRIVE_B_2]),
        3: combine([PUSH_F_3, LOOP_B_3, DRIVE_B_3, DRIVE_B_3])
    },
    "push(b)-loop(f)-drive(f)": {
        1: combine([PUSH_B_1, LOOP_F_1, DRIVE_F_1, DRIVE_F_1]),
        2: combine([PUSH_B_2, LOOP_F_2, DRIVE_F_2, DRIVE_F_2]),
        3: combine([PUSH_B_3, LOOP_F_3, DRIVE_F_3, DRIVE_F_3])
    },
    "push(b)-loop(b)-drive(f)": {
        1: combine([PUSH_B_1, LOOP_B_1, DRIVE_F_1, DRIVE_F_1]),
        2: combine([PUSH_B_2, LOOP_B_2, DRIVE_F_2, DRIVE_F_2]),
        3: combine([PUSH_B_3, LOOP_B_3, DRIVE_F_3, DRIVE_F_3])
    },
    "push(b)-loop(b)-push(f)-loop(f)": {
        1: combine([PUSH_B_1, LOOP_B_1, PUSH_F_1, LOOP_F_1]),
        2: combine([PUSH_B_2, LOOP_B_2, PUSH_F_2, LOOP_F_2]),
        3: combine([PUSH_B_3, LOOP_B_3, PUSH_F_3, LOOP_F_3])
    },
    "L-3-points": {
        1: combine([L_DRIVE_B_1, L_DRIVE_B_1, L_DRIVE_F_1, L_DRIVE_M_1]),
        2: combine([L_DRIVE_B_2, L_DRIVE_B_2, L_DRIVE_F_2, L_DRIVE_M_2]),
        3: combine([L_DRIVE_B_3, L_DRIVE_B_3, L_DRIVE_F_3, L_DRIVE_M_3])
    },
    "L-3-points-r": {
        1: combine([L_DRIVE_F_1, L_DRIVE_F_1, L_DRIVE_B_1, L_DRIVE_M_1]),
        2: combine([L_DRIVE_F_2, L_DRIVE_F_2, L_DRIVE_B_2, L_DRIVE_M_2]),
        3: combine([L_DRIVE_F_3, L_DRIVE_F_3, L_DRIVE_B_3, L_DRIVE_M_3])
    },
    "L-footwork": {
        1: combine([L_DRIVE_B_1_slow, L_DRIVE_B_1, L_DRIVE_B_1, L_DRIVE_M_1, L_DRIVE_B_1, L_HIGH_F_1]),
        2: combine([L_DRIVE_B_2_slow, L_DRIVE_B_2, L_DRIVE_B_2, L_DRIVE_M_2, L_DRIVE_B_2, L_HIGH_F_1]),
        3: combine([L_DRIVE_B_3_slow, L_DRIVE_B_3, L_DRIVE_B_3, L_DRIVE_M_3, L_DRIVE_B_3, L_HIGH_F_1])
    },

    // --- RANDOM ---
    "random-drive": {
        1: combine([DRIVE_F_1, DRIVE_B_1]),
        2: combine([DRIVE_F_2, DRIVE_B_2]),
        3: combine([DRIVE_F_3, DRIVE_B_3]),
        random: true
    },
    "23-random-drive": {
        1: combine([DRIVE_F_1, DRIVE_B_1, DRIVE_F_1]),
        2: combine([DRIVE_F_2, DRIVE_B_2, DRIVE_F_2]),
        3: combine([DRIVE_F_3, DRIVE_B_3, DRIVE_F_3]),
        random: true
    },
    "all-random": {
        1: combine([PUSH_F_1, PUSH_B_1, DRIVE_F_1, DRIVE_B_1]),
        2: combine([PUSH_F_2, PUSH_B_2, DRIVE_F_2, DRIVE_B_2]),
        3: combine([PUSH_F_3, PUSH_B_3, DRIVE_F_3, DRIVE_B_3]),
        random: true
    }
};
// --- v3 storage keys (v2 keys are only ever READ, by migration.js) ---
export const KEYS = {
    collections: 'nova3_collections',
    drills: 'nova3_drills',
    defaults: 'nova3_defaults',
    stats: 'nova3_stats',
    theme: 'nova3_theme',
    countdown: 'nova3_countdown',
    goal: 'nova3_goal',
    remote: 'nova3_remote',
    testReps: 'nova3_test_reps',
    history: 'nova3_history',
    lastPlayed: 'nova3_last_played',
    migrated: 'nova3_migrated'
};

export const MAX_COLLECTIONS = 50;
// The robot plays at most 9 balls per drill (tested: 10 balls -> only 8 or 9 played, 11 -> error, 15+ -> disconnect)
export const MAX_BALLS = 9;
export const MAX_DRILLS_PER_COLLECTION = 100;
