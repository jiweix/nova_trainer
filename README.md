# Nova Trainer

Personal [Nova Drill Control](https://github.com/olanga/nova) fork for the PongBot Nova S Pro.

## Run locally

From the repository root, run

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000) in Chrome or Edge. You can edit drills without the robot. To train, select **Connect to Silly Bot** and pair over Bluetooth. Press Ctrl+C in the terminal to stop the server.

## Customize drills

Tap a drill to review its ball sequence, then choose **Start** or **Edit**. Adjust **Repeats** or **Time (s)** in the preview to update the collection’s run settings. When a run ends, tap **Start** again to repeat it. Long-press a drill to edit directly. To change the built-in defaults, edit [js/constants.js](js/constants.js).

1. Define a ball preset. The suffixes in `PUSH_B_1` mean backhand and level 1. Use `F` for forehand and `M` for middle.

   ```js
   const PUSH_B_1 = ball({ speed: 1.5, spin: 2.5, type: 'back', drop: -5, bpm: 36 });
   ```

2. Combine presets in `DEFAULT_DRILLS`. Each level can use a different sequence of up to nine active steps.

   ```js
   "L-3-points": {
       1: combine([L_DRIVE_B_1, L_DRIVE_B_1, L_DRIVE_F_1, L_DRIVE_M_1]),
       2: combine([L_DRIVE_B_2, L_DRIVE_B_2, L_DRIVE_F_2, L_DRIVE_M_2]),
       3: combine([L_DRIVE_B_3, L_DRIVE_B_3, L_DRIVE_F_3, L_DRIVE_M_3])
   },
   ```

3. Add the exact drill key to the appropriate list in `CATEGORIES`. When deleting a drill, remove it from both places. Empty built-in collections are hidden.

| Setting | Values |
| --- | --- |
| `speed`, `spin` | 0–10 in steps of 0.5. Check `SPIN_LIMITS` for the maximum spin at each speed. |
| `type` | `'top'` or `'back'` for the incoming ball |
| `height` | −50 to 100, defaults to 18 |
| `drop` | −10 (left) to 10 (right) in steps of 0.5 |
| `bpm` | 30–90 balls per minute |
| `reps` | 1–200 consecutive feeds, defaults to 1 |

## Saved data and backups

The browser stores drills, collection order and training history in local storage. Untouched levels pick up new presets on reload. If a drill still shows old values, open its details and tap **Restore latest preset**. This discards local edits to all levels of that drill. Other drills, settings and history stay intact.

Use CSV export for local drill backups. **Upload & Get Code** sends the selected drill to `nova.varandal.de`, even when running on localhost.
