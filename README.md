# E7 Gear Sheet

A portable, offline Windows app that calculates Epic Seven gear scores and checks whether a piece can still reach each enhancement benchmark. It looks and works like a small spreadsheet.

## What it does

**Inputs**
- Gear level: 85 or 88 (Epic only)
- Enhancement: `+0`, `+3`, `+6`, `+9`, `+12`, `+15`
- **Four substat slots**, shown in order. Each slot has a picker: empty, ATK%, HP%, DEF%, Effectiveness%, Effect Resist%, SPD, Crit Chance%, Crit Damage%, or flat ATK / HP / DEF. A stat can occupy only one slot; the picker hides stats already used elsewhere. The slot order is exactly the order you choose.
- Percentage stats have a valid single-roll dropdown for the gear profile (e.g. 4–8% for Lv 85 ATK%). SPD ranges are 2–5 for Lv 85 Epic (5 is rare) and 3–5 for Lv 88 Epic. Typing a value directly is still allowed. Flat slots have a base roll and an optional category — **none** (the default), **Good** or **Fine**; their numeric value is irrelevant.
- An **Add enhancement roll** box lets you pick an occupied **slot** and a **roll value**, then add the roll. A roll added to a flat advances the enhancement level by `+3` and uses one of the nine rolls but adds **no score**; it is listed with its slot number and a `FLAT` / `GOOD` / `FINE` tag and can be removed individually. Each add leaves the base untouched and updates the score immediately.
- Each added roll advances the displayed enhancement level by `+3` and the roll count by one (capped at `+15`). Changing the Enhance buttons rebalances the added rolls to match the selected stage.
- The substat grid has four columns — **Slot**, **Substat** (stat picker with BASE value picker), **Value + Rolls** (custom value, `+3` chips, and `base → total`), and **Points** — with the total gear score in the footer. Clearing a slot empties it immediately.

Main stats and set bonuses are ignored entirely. On **Lv 85 Epic only**, a flat marked **Good** or **Fine** lowers the Bench but never the gear score; unmarked (**none**) flats have no Bench effect. A Good flat's base roll and every roll added into it count as one Target / roll each; a Fine flat's base roll counts once and added rolls into it count zero. Lv 88 ignores flats. Flats do **not** disable the mod gem — a flat can be the gem source or target as long as only its base roll is there.

**Score**

Level 85 uses the 8-point system:

```
Score = ATK% + HP% + DEF% + EFF% + ER%
      + SPD × 2
      + Crit Chance% × 8/5
      + Crit Damage% × 8/7
```

Level 88 uses the 10-point system:

```
Score = (ATK% + HP% + DEF% + EFF% + ER%) × 10/9
      + SPD × 2
      + Crit Chance% × 5/3
      + Crit Damage% × 5/4
```

The extended 5-speed roll on Lv 85 Epic uses the normal SPD weight and is worth 10 points. Reachability projections deliberately keep using the standard 8-point maximum for Lv 85 gear (see below).

**Flat adjustment (Lv 85 only):** flat ATK / HP / DEF substats do **not** change the gear score. A flat marked **Good** or **Fine** lowers the **Bench** value at every stage in reachability, because those rolls cannot land on a scoring stat; unmarked (**none**) flats leave the Bench alone. Each flat has its own category (none / Good / Fine): clicking the active category button clears it back to none, and marking one flat never clears another.

```
target = editable Target / roll

adjustment = sum over present flats:
  none → 0
  Good → (1 + added rolls on that flat) × target
  Fine → 1 × target

Bench = rolls at stage × target − adjustment
```

A **Good** flat's **base roll** costs one Target / roll, and each **added roll** into that same flat costs one more. A **Fine** flat's base roll costs one Target / roll, but added rolls into it cost nothing more. Unmarked flats — and rolls on them — do not lower the Bench. Marked flats stack: Good ATK plus Fine HP lowers the Bench by two Target / rolls before any added rolls are counted. With the default 6.08 target: a Good flat with no added rolls lowers Bench by 6.08, with one added roll by 12.16, and with two by 18.24; a Fine flat lowers it by 6.08 regardless of added rolls. The gear score and best-case score are unchanged, so a lower Bench makes stages easier to reach. Hover any Bench number to see its full calculation (`rolls × target − flat components = Bench`). Lv 88 Epic ignores flats.

**Benchmarks** are cumulative targets, `rolls at stage × target per roll`:

| Profile | Target / roll | Rolls at +0 → +15 | +15 benchmark |
|---|---:|---:|---:|
| Lv 85 Epic | 6.08 | 4 → 9 | 54.72 |
| Lv 88 Epic | 8.04 | 4 → 9 | 72.36 |

The **Target / roll** box in the setup bar edits the benchmark target for the currently selected profile. Each profile keeps its own value (defaults: 6.08 for Lv 85 Epic, 8.04 for Lv 88 Epic), and the value is saved with the rest of the app state. It changes benchmarks and reachability comparisons only — scoring weights and the 8/10-point maximum roll are unaffected. An empty or non-positive value falls back to the default.

**Reachability** is the stage-by-stage calculation. For each enhancement stage:

```
remaining rolls = rolls(stage) − rolls(current stage)
best-case score = current score + remaining rolls × max points per roll
```

A maximum roll is worth **8 points on Lv 85** and **10 points on Lv 88** for every non-flat stat. A stage is reachable when the best-case score is at least that stage's benchmark. Results are shown as `Reachable`, `Not reachable`, `Met`, or `Below`; stages already passed are shown as `—`. Reachability is **raw** — the mod gem projection lives in its own tab and is never added here.

The five sheets — **Calculator**, **Mod gem**, **Inventory**, **Benchmarks**, **Reference** — switch in a tab bar at the top of the window, just under the formula bar.

### Mod gem tab (Lv 85 only)

The **Mod gem** tab has three modes: **Off**, **Same stat**, and **Any stat**. Lv 88 gear ignores the setting. It also carries a copy of the **Add enhancement roll** panel above the live calculation: the two copies edit the same gear, so adding or removing a roll here updates the Calculator immediately, and the live projection and conversion tables recalculate together.

Every substat on the gear can be the **source** — percentage stats and flat ATK / HP / DEF, whatever its flat category — as long as only its **base roll** is there. The sole disqualifier is an added roll: a `+3` roll on a percentage stat or a flat roll on a flat. A flat source is worth 0 score points, and flats also count as destinations when checking whether a remaining roll would force the source off its base roll.

**Targets** are empty percentage stats (ATK / HP / DEF / EFF / ER), SPD, Crit Damage, **Crit Chance** (Greater 2–4, worth 6.40 pts at Lv 85), and flat ATK / HP / DEF not already on the gear. A same-stat mod keeps the higher of the old and new values. Only **one** conversion is projected per gear.

The tab does its own **live calculation at the gear's current enhancement stage**: gear score, remaining rolls, eligible sources, the best score conversion (`source pts → target pts = +gain`) and `current score + gain = projected score`. A flat conversion is shown alongside it: a flat target scores **0 points** but adds a flat, lowering the Bench by one Target/roll even when another flat is already present (e.g. `Bench 54.72 → 48.64 after mod`). An **unmarked flat → Fine flat** conversion is shown the same way — the flat stays, but its base roll now lowers the Bench by one Target/roll. Reachability on the Calculator tab stays raw, so these gem results are shown only here. Beside the calculation, the tab shows one **benchmark reachability table per conversion type that is actually possible** for the current gear and stage:

1. **Flat stat → %** — the flat is removed, so its one Target/roll Bench reduction is added back when the converted flat is marked Good or Fine (a marked source is preferred; an unmarked one restores nothing); the new stat's max points are added to the score.
2. **% → Flat stat** — a flat is added, so the Bench drops by one Target/roll in every case (the mod-added flat is unmarked but still counts); the source's score points are removed.
3. **% → %** (or flat → flat) — the Bench is unchanged; only positive score gains are shown (flat → flat has no gain and is omitted). Additional flats from a mod always lower the Bench, even when flats are already present.
4. **Flat stat → Fine flat stat** — an **unmarked** flat at its base roll is re-marked Fine; score stays at zero and the Bench drops by one Target/roll for the newly counted base roll. A flat already marked Good or Fine cannot be a source for this conversion.

Each table uses the same Stage / Rolls / Bench / Best case / Result columns as the Calculator tab, with its own conversion flow and note. The Calculator tab remains raw — these conversion tables are shown only here.

```
gem points      = highest (new points − old points) over eligible sources and targets, floored at zero
projected score = current gear score + gem points
flat conversion = 0 score points, Bench − Target / roll for every % → flat conversion
fine conversion = 0 score points, Bench − Target / roll for unmarked flat → Fine flat
```

All calculations use full precision — scoring weights are exact fractions (`8/5`, `8/7`, `10/9`, `5/3`, `5/4`) — and rounding happens only when numbers are displayed.

### Inventory tab

**Save to inventory** sits in the Calculator setup bar and is enabled only at displayed enhancement `+15`; below that it is disabled. Saving stores a full snapshot: level, enhancement stage, all four slots (base values, added rolls and flat categories), and both profiles' Target / roll values. New entries are named `Gear 1`, `Gear 2`, ... ; the name field in the list is editable and each entry has a delete button. The inventory is saved with the rest of the app state, so it survives restarts.

The list can be sorted by **Saved order**, **Name**, or **Score (high → low)**. Every row shows a compact substat signature in addition to its level/stage/score, so pieces can be identified while scanning without opening them.

Clicking a saved gear opens a read-only detail panel with its level, stage, Target / roll, score, current Bench and occupied-slot count, followed by **compact substat lines** showing each raw base value, its effective total and roll count (e.g. `ATK% 4 → 15 (+2 rolls)`), and flats with their category and roll count (`Flat HP (Fine) base roll + 1 roll`). After that comes **every possible Greater mod conversion for that gear** — the same Stage / Rolls / Bench / Best case / Result tables as the Mod gem tab, computed from the saved snapshot and independent of the current mode toggle. **Load into calculator** copies that snapshot back into the Calculator and opens the Mod gem tab for further editing; it does not delete the inventory entry.

## Run from source

Requires Python 3.11+ and the WebView2 runtime (already present on Windows 11 and most Windows 10 installs).

```powershell
python -m pip install -r requirements.txt
python app.py
```

Pass `--debug` to open developer tools.

## Build the executable

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

Output: `dist\E7GearSheet.exe` — this is the only command you need to rebuild; run it again after any change under `web\`. Close a running `E7GearSheet.exe` first, otherwise the rebuild cannot replace it.

The script creates/updates `.venv`, installs PyInstaller and `requirements.txt`, generates `assets\icon.ico`, and bundles the HTML/CSS/JS into a single portable executable. Settings are saved to `%APPDATA%\E7GearSheet\state.json` and are kept across rebuilds.

Windows may warn that the executable is unsigned. Choose **More info → Run anyway** the first time.

## Tests

The scoring and benchmark math lives in `web\calc.js` and is shared by the UI and the tests.

```powershell
node --test tests/calc.test.js
```

`tests\reachability.txt` contains hand-worked examples of the stage-by-stage check.

## Files

- `app.py` — WebView2 window and JSON state bridge
- `web/index.html`, `web/styles.css`, `web/app.js` — spreadsheet UI
- `web/calc.js` — scoring, benchmarks, and reachability logic
- `tests/calc.test.js` — math tests
- `tools/make_icon.py` — icon generator
- `build.ps1` — PyInstaller build script
