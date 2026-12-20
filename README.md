# Nova Trainer

Personal [Nova Drill Control](https://github.com/olanga/nova) fork for the PongBot Nova S Pro.

## Run locally

From the repository root, run

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000) in Chrome or Edge. You can edit drills without the robot. To train, select **Connect to Silly Bot** and pair over Bluetooth. Press Ctrl+C in the terminal to stop the server.

## Customize drills

Tap a drill to review its ball sequence, then choose **Start** or **Edit**. Adjust **Repeats** or **Time (s)** in the preview to update the collection’s run settings. When a run ends, tap **Start** again to repeat it. Long-press a drill to edit directly. Tap or hold **− / +** to adjust a value, or tap the number to type it. Use **±** to reverse the sign of Height or Drop. Negative Drop aims left and positive Drop aims right.

The table shows horizontal aim from the player’s side. Blue means topspin, red means backspin, and yellow bars show scatter. Numbers match the drill steps. For example, **2.1** is the first variant of ball 2. Rows separate overlapping targets and do not predict landing depth.

Open **Edit → Robot setup** to set the manual position for the whole drill. The grid runs from 9–8–7 at the far edge to 3–2–1 near the net. Left and Right select the back corners facing 15° inward. Middle resets to position 8, straight ahead. Positive direction turns toward the player’s right. Move the physical robot yourself before starting.

The full table shows an estimated coverage fan, a dashed center direction and white aim lines. It assumes the robot is at the center of a grid cell and treats Drop ±10 as ±22°. These settings are for preview only. A yellow ring means the projected line is outside the table halfway between the net and the player’s end.

In the editor, tap **Placement** on a ball, then tap the table to set Drop in 0.5 increments relative to the robot.

Check **Mirror drill** before starting to swap left and right for playback. Follow the mirrored position and direction shown in the preview. The preview updates immediately. The checkbox stays set for a restart and clears when you reopen a drill.

To keep a mirrored version, choose **Edit → Mirror drill**, then **Save** to update the current level or **Save As** to keep a separate copy.

To change the built-in defaults, edit [js/constants.js](js/constants.js).

1. Define a ball preset. The suffixes in `PUSH_B_1` mean backhand and level 1. Use `F` for forehand and `M` for middle.

   ```js
   const PUSH_B_1 = ball({ speed: 1.5, spin: 2.5, type: 'back', drop: -5, bpm: 36 });
   ```

2. Combine presets in `DEFAULT_DRILLS`. Each level can use a different sequence of up to nine active steps.

   ```js
   "L-3-points": {
       robot: { position: 8, direction: 0 },
       1: combine([L_DRIVE_B_1, L_DRIVE_B_1, L_DRIVE_F_1, L_DRIVE_M_1]),
       2: combine([L_DRIVE_B_2, L_DRIVE_B_2, L_DRIVE_F_2, L_DRIVE_M_2]),
       3: combine([L_DRIVE_B_3, L_DRIVE_B_3, L_DRIVE_F_3, L_DRIVE_M_3])
   },
   ```

3. Add the exact drill key to the appropriate list in `CATEGORIES`. When deleting a drill, remove it from both places. Only Complex is built in. Basic and Combined and their preset edits are removed on load and cleaned from Firestore on sync. Custom copies are kept.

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

Use the share button in a collection to export its drills to CSV. CSV does not include training history.

## Private Firebase sync

1. In [Firebase Authentication](https://console.firebase.google.com/project/nova-f7039/authentication/providers), enable Email/Password. Use the existing owner account.
2. Create the default Firestore database in production mode. Publish [firestore.rules](firestore.rules) in the [Rules tab](https://console.firebase.google.com/project/nova-f7039/firestore/rules). GitHub Pages does not deploy database rules. These rules assume a dedicated project and grant access to one owner and one document.
3. Deploy the website. On the device with the most complete data, open **Settings → Cloud sync**, sign in and tap **Sync now**. Wait for the last sync time before connecting another device.

Sync includes custom drills, modified preset levels, collections and their run settings, countdown, goal, training totals and daily history. Bluetooth and theme stay local. Sign-out keeps local training data.

The app checks for local changes every 15 seconds while visible and idle between runs. It checks Firestore on startup, return to the foreground, reconnection and manual sync. Tap **Sync now** before switching devices. Incoming changes can reload the page. Disconnect the robot first.

On a second device, **cloud** replaces local training data. Choose **merge** only for independent training histories because merging adds totals. Cancel if unsure. Resolve conflicting edits from Settings. A statistics reset can sync to other devices.

The sync snapshot is capped at 900,000 bytes. Run the local data tests with `node --test tests/*.mjs`.
