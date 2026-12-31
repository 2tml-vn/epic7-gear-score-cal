# E7 Gear Sheet

A portable, offline Windows app that calculates Epic Seven gear scores and checks whether a piece can still reach each enhancement benchmark. It looks and works like a small spreadsheet.

## What it does

**Inputs**
- Gear level: 85 or 88, plus rarity at Lv 85: **Epic** (4 base rolls, SPD 2–5) or **Heroic** (3 base rolls, SPD 1–4; Heroic is Lv 85 only). Heroic uses the same target/roll as Epic 85, so its +15 Bench is target × 8 instead of target × 9.
- Enhancement: `+0`, `+3`, `+6`, `+9`, `+12`, `+15`
- **Four substat slots**, shown in order. Each slot has a picker: empty, ATK%, HP%, DEF%, Effectiveness%, Effect Resist%, SPD, Crit Chance%, Crit Damage%, or flat ATK / HP / DEF. A stat can occupy only one slot; the picker hides stats already used elsewhere. The slot order is exactly the order you choose.
- Percentage stats have a valid single-roll dropdown for the gear profile (e.g. 4–8% for Lv 85 ATK%). SPD ranges are 2–5 for Lv 85 Epic (5 is rare) and 3–5 for Lv 88 Epic. Typing a value directly is still allowed. Flat slots have a base roll and per-roll values (dropdowns in the flat ranges, or type your own); legacy gears without values fall back to estimates (see Flat score bonus below).
- An **Add enhancement roll** box lets you pick an occupied **slot** and a **roll value**, then add the roll. A roll added to a flat advances the enhancement level by `+3` and uses one of the nine rolls; on Lv 85 it adds that flat's per-roll GS points (see below). It is listed with its slot number and a `FLAT` tag and can be removed individually. Each add leaves the base untouched and updates the score immediately.
- Each added roll advances the displayed enhancement level by `+3` and the roll count by one (capped at `+15`). Changing the Enhance buttons rebalances the added rolls to match the selected stage.
- The substat grid has four columns — **Slot**, **Substat** (stat picker with BASE value picker), **Value + Rolls** (custom value, `+3` chips, and `base → total`), and **Points** — with the total gear score in the footer. Clearing a slot empties it immediately.

Main stats and set bonuses are ignored entirely. On **Lv 85 (Epic and Heroic)**, every flat roll adds Fribbels-coefficient GS points (estimated value × coefficient; see Flat score bonus below) to the gear score and best-case score. Bench values stay at `rolls × Target / roll`. Lv 88 ignores flats. Flats do **not** disable the mod gem — a flat can be the gem source or target as long as only its base roll is there.

**Score**

Level 85 uses the 8-point system:

```
Score = ATK% + HP% + DEF% + EFF% + ER%
      + SPD × 2
      + Crit Chance% × 8/5
      + Crit Damage% × 8/7
```

Level 88 uses GS scoring — the same Lv 85 formula, so a roll's points depend only on its raw stat value and kind, never on gear level:

```
Score = ATK% + HP% + DEF% + EFF% + ER%
      + SPD × 2
      + Crit Chance% × 8/5
      + Crit Damage% × 8/7
```

Under GS weights a maximum Lv 88 roll is worth 9 points (% stats), 10 (SPD), 9.60 (Crit Chance), or 9.14 (Crit Damage) — Lv 88's higher raw ranges therefore score higher, which is exactly the point of comparing levels on one ruler.

The extended 5-speed roll on Lv 85 Epic uses the normal SPD weight and is worth 10 points. Reachability projections deliberately keep using the standard 8-point maximum for Lv 85 gear (see below).

**Flat score bonus (Lv 85 only):** flat ATK / HP / DEF substats add to the gear score instead of changing the Bench, because their rolls cannot land on a scoring stat. Every present flat counts at Fribbels' GS coefficients × its value: the entered base + roll values when present, otherwise the suggested per-roll median × roll count (the same estimates the Sync dialog prefills). Benchmarks/targets are unchanged.

```
GS per flat roll (Lv 85):  Flat ATK ≈3.55   Flat DEF ≈4.83   Flat HP ≈3.20
  (= suggested per-roll value 40 / 30 / 180 × Fribbels coefficients 3.46/39, 4.99/31, 3.09/174)

flat bonus = sum over present flats of (1 + added rolls on that flat) × GS per flat roll

gear score     = weighted substats + flat bonus
best-case score = gear score + remaining rolls × 8
Bench           = rolls at stage × editable Target / roll
```

A flat's **base roll** adds its per-roll points, and each **added roll** into that same flat adds the same again. Flats stack: Flat ATK plus Flat HP (base rolls only) adds ≈6.75 points. A Flat ATK with no added rolls adds ≈3.55, with two added rolls ≈10.65. Editing **Target / roll** changes the Bench but not this bonus. Hover any Bench number to see the raw `rolls × target` calculation and the flat score components. Lv 88 Epic ignores flats.

**Benchmarks** are cumulative targets, `rolls at stage × target per roll`:

| Gear level (Default profile) | Target / roll | Rolls at +0 → +15 | +15 benchmark |
|---|---:|---:|---:|
| Lv 85 Epic | 6.08 | 4 → 9 | 54.72 |
| Lv 88 Epic | 7.4038 (derived, see below) | 4 → 9 | 66.6345 |

**Target profiles** sit on top of the gear levels: the **Profile** selector in the setup bar picks the active profile, and each profile carries its Lv 85 Target / roll (a fresh **Default** profile starts at 6.08); the Lv 88 target is derived automatically as `T88 = T85 + 854029/645120` — the Lv 85 target plus the average reforge gain per roll, since Lv 88 gear cannot be reforged and must match the Lv 85 post-reforge total (Default Lv 88 ≈ 7.4038). Optionally, at Lv 88 you can select Weapon or Helmet and toggle **Apply Lv88 flat main penalty**: the Bench is then raised by that main's GS shortfall vs its reforged Lv85 equivalent (Weapon +0.89 GS, Helmet +1.24 GS; Armor's is 0), since those Lv88 mains (515/2765) sit slightly below the reforged values (525/2835) the derivation targets, so the substats must compensate (GS itself remains substats-only). **New**, **Edit**, **Duplicate** and **Delete** manage profiles (the Default profile and the last remaining profile cannot be deleted); profiles are saved with the rest of the app state. The **Target / roll** box edits the Lv 85 target directly at Lv 85; at Lv 88 it back-solves the Lv 85 target so the pair stays consistent. In the profile dialog the Lv 88 field is read-only and auto-filled from the Lv 85 field. Switching profiles changes benchmarks and reachability comparisons only — scoring weights and the 8-point maximum roll are unaffected, and the gear itself (level, enhancement stage, substats and rolls) is never touched, so you can switch profiles mid-enhancement to re-check the same piece against a stricter or softer standard. An empty or non-positive value falls back to that level's default. The **Benchmarks** tab shows the active profile only, and its Profile selector drives the same active profile. Target / roll also accepts a fraction such as `213/35` (integers only, stored in reduced form; a small `≈` readout beside the box shows its decimal approximation). Calculations always use the precise fraction — benchmarks are `rolls × num / den` — and rounding happens only in displays. Saves from before this derivation (state version < 4) have their Lv 88 target recomputed from their stored Lv 85 target on load; any Lv 88-only customisation in older saves is superseded by the derived value.

**Reachability** is the stage-by-stage calculation. For each enhancement stage:

```
remaining rolls = rolls(stage) − rolls(current stage)
best-case score = current score (including flat bonus) + remaining rolls × max points per roll
```

A maximum roll is worth **8 points on Lv 85** for every non-flat stat. Under GS scoring a maximum Lv 88 roll varies by stat (9 / 10 / 9.60 / 9.14), so Lv 88 projections use the average maximum, **2581/280 ≈ 9.22 points per roll**. A stage is reachable when the best-case score is at least that stage's benchmark. Results are shown as `Reachable`, `Not reachable`, `Met`, or `Below`; stages already passed are shown as `—`. Reachability is **raw** — the mod gem projection lives in its own tab and is never added here.

### Useful substat model (Useful tab)

The **Useful** tab evaluates the same gear for one **unit** — a named hero/build with its own set of useful substats (any of the 8 scoring stats, plus flat ATK/HP/DEF). Units are managed with New/Edit/Duplicate/Delete on that tab and are saved independently of Target profiles (the active Target profile still supplies Target / roll). **Useful GS** counts points only from substats in the active unit's useful set; enhancement rolls that land on other substats add nothing to it. Useful flats count base + added rolls at Fribbels' coefficients (Lv 85) and only when the flat itself is marked useful (Lv 88 flats never count). Substats can also be marked directly on the Calculator tab (the **Count** button on each slot row, saved with the gear): marking any slot switches that tab to counted scoring — counted points/total, and a Bench whose target/roll is **recalculated as the average expected GS/roll of the counted kinds** (so different gears have different targets; e.g. counted Atk%+CritDmg → 6.14/roll, Bench at +15 = 6.14 × 7). At Lv 88 the counted target is the Lv 85 counted average plus the counted kinds' average reforge gain per roll (Σ expected reforge gains ÷ (counted + 5)) — the same derivation as the profile Lv 88 target, per counted kind set, and counted reachability — and uncounting all slots returns it to raw scoring with the profile target. The Mod gem tab mirrors this switch: in useful mode its live panel and conversion tables are useful-scored (best useful conversion first, per-category tables respecting Off/Same/Any) and its roll-panel score shows useful GS; absent mod targets are projected as useful (a modded-in line can be marked Useful), so swapping out an unmarked line for an absent stat counts the new line's full points, with the table's Bench using the post-conversion useful line count; with no marks it is entirely raw as before. The tab shows the useful lines on the gear, counted useful rolls, expected useful rolls/GS at +15 (enhancement rolls spread uniformly over the occupied substats — 2.25 expected rolls per useful line on a full 4-line piece), and a useful reachability table whose **useful Bench depends on n, the number of useful lines on the gear**: `Target / roll × (n + stage/3)`. At +15 this is `Target / roll × (5 + n)` (36.48 / 42.56 / 48.64 / 54.72 GS at the default 6.08 for n = 1–4, coinciding with the raw Bench at n = 4): useful best case assumes every remaining roll lands on a useful substat at maximum value, and cannot gain when no useful line can still gain. The probability that a random +15 piece's desired GS reaches this Bench is 0.097% / 2.275% / 14.339% / 50.856% raw (exact) and 1.92% / 15.79% / 26.85% / 65.26% with the best Greater mod gem applied at +15 (Monte Carlo) for n = 1–4 — see `CALCULATIONS.md` §6. The Useful tab also projects the Greater mod gem per conversion category, scored by useful points (each category picks the source/target with the best useful delta, which can differ from the raw best, and each table uses the useful Bench for its post-conversion useful line count) with its own Off/Same/Any selector synced to the Mod gem tab's setting. Raw total GS, benchmarks and reachability on the other tabs are unaffected, and with no unit created the feature is simply off.

### Fribbels prio

Units may optionally carry a **prio config** — Fribbels Substat Priority weights (−1…3 per stat) plus the hero's base ATK/HP/DEF — set in the unit dialog (Edit unit), either typed in or imported from a Fribbels hero (Refresh on the Prio tab first). With a config, the Calculator shows the gear's **subs-only prio** live throughout enhancement (every roll add, stage trim and edit), plus a best-case projected prio at +15 (remaining rolls at maximum value on the best-weighted occupied line). Prio replicates Fribbels' formula: each stat contributes its value ÷ max-roll denominator (8 for %/Eff/Res, 4 SPD, 5 CritC, 7 CritD) × weight, flat ATK/HP/DEF are converted to %-of-base rolls using the unit's base stats, and the piece score is rounded. Set bonuses never count; the enhancement view also excludes the main stat, so its figure differs from a Fribbels build prio for the same piece. Flat substat values are estimated from per-roll suggestions, since the Calculator does not store flat numerics.

The **Prio** tab reads Fribbels' running backend directly (`POST http://127.0.0.1:8130/heroes/getAllHeroes` + `/items/getAllItems`, read-only via the Python bridge; manual Refresh, falling back to `fribbels_data.json`) and recomputes every hero's build prio — Fribbels only calculates prio transiently during an optimizer run, so its live inputs (gear, base stats, saved weights) are read and the formula applied here, main stat included. Click a hero for the per-piece breakdown. Worked golden case (Nil, weights Hp3/Def3/Spd2/Cr−1/Cd−1, base 621/6034/775): pieces 19/37/29/35/38/42 → build prio 200. Nothing is ever written back to Fribbels.

The six sheets — **Calculator**, **Useful**, **Prio**, **Mod gem**, **Benchmarks**, **Reference** — switch in a tab bar at the top of the window, just under the formula bar.

### Mod gem tab (Lv 85 only)

The **Mod gem** tab has three modes: **Off**, **Same stat**, and **Any stat**. Lv 88 gear ignores the setting. It also carries a copy of the **Add enhancement roll** panel above the live calculation: the two copies edit the same gear, so adding or removing a roll here updates the Calculator immediately, and the live projection and conversion tables recalculate together.

Every substat on the gear can be the **source** — percentage stats and flat ATK / HP / DEF — as long as only its **base roll** is there. The sole disqualifier is an added roll: a `+3` roll on a percentage stat or a flat roll on a flat. A flat source is worth its Fribbels base-roll points, and flats also count as destinations when checking whether a remaining roll would force the source off its base roll.

**Targets** are empty percentage stats (ATK / HP / DEF / EFF / ER), SPD, Crit Damage, **Crit Chance** (Greater 2–4, worth 6.40 pts at Lv 85), and flat ATK / HP / DEF not already on the gear. A same-stat mod keeps the higher of the old and new values. Only **one** conversion is projected per gear.

The tab does its own **live calculation at the gear's current enhancement stage**: gear score (including flat bonus), remaining rolls, eligible sources, the best score conversion (`source pts → target pts = +gain`) and `current score + gain = projected score`. A flat conversion is shown alongside it: a mod target becomes a flat stat, adding that kind's base-roll GS points even when another flat is already present (e.g. Flat DEF: `Gear score 54.72 → 59.55 after mod`). Reachability on the Calculator tab stays raw, so these gem results are shown only here. Beside the calculation, the tab shows one **benchmark reachability table per conversion type that is actually possible** for the current gear and stage:

1. **Flat stat → %** — the flat is removed, so its counted base-roll points are lost (the flat with the fewest points is chosen as the source); the new stat's max points are added instead.
2. **% → flat stat** — a flat is added, so gear score gains that kind's base-roll points (the worthmost absent kind: Flat DEF 4.83 > Flat ATK 3.55 > Flat HP 3.20); the source's weighted stat points are removed.
3. **% → %** (or flat → flat) — only positive score gains are shown (flat → flat has no gain and is omitted).

Each table uses the same Stage / Rolls / Bench / Best case / Result columns as the Calculator tab, with its own conversion flow and note. The Calculator tab remains raw — these conversion tables are shown only here.

```
gem points      = highest (new points − old points) over eligible sources and targets, floored at zero
projected score = current gear score + gem points (flat bonus included in current score)
flat conversion = +(new flat's base-roll points) − source's weighted points
flat → %        = best (new % points − source flat's counted base-roll points)
```

All calculations use full precision — scoring weights are exact fractions (`8/5`, `8/7`, `10/9`, `5/3`, `5/4`) — and rounding happens only when numbers are displayed.

### Sync to Fribbels

**Sync to Fribbels** sits in the Calculator setup bar and is enabled only at displayed enhancement `+15` with exactly four substats (Fribbels discards +15 gear with fewer). Clicking it opens a small dialog asking for the gear slot, set, and main stat — the Calculator itself ignores those, Fribbels needs them — plus, for each flat substat on the gear, its total in-game value (prefilled with a suggested value you can accept or overwrite; the Calculator ignores flat numeric values, Fribbels' optimizer does not).

Confirming syncs the gear **live into Fribbels** — via the same localhost API its own scanner/importer uses (`/items/addItems`), no Fribbels files or code are modified: the piece appears in Fribbels' Gear tab immediately, and Fribbels' autosave (`autosave.json` in its saves folder) is then rewritten from live state exactly as Fribbels' frontend writes it, so the piece survives a Fribbels restart. Sync is additive: every sync adds the gear as a new piece (fresh id) and never replaces or deletes previously synced pieces — clean up extras in Fribbels' Gear tab. Heroes and existing gear are untouched, and gear equipped on a hero is never overwritten. In the Sync dialog, flat Attack/Health/Defense main stats can be chosen for Necklace, Ring and Boots (in addition to their percentage/crit/speed mains); a flat main cannot be combined with a flat substat of the same stat. Heroic Lv85 gear (3 substats) syncs too, with its rarity stored as Heroic — note Fribbels may display such pieces at level 0 after a restart (its loader flags +12 gear with fewer than 4 substats), though their stats and optimizer use are unaffected. **Fribbels must be open with your save loaded** — if it isn't reachable, Sync writes nothing and warns you to open Fribbels and sync again. There is deliberately no `fribbels_data.json` fallback: merging into a snapshot file could roll back gear you scanned or edited inside Fribbels since that snapshot was taken. (The Prio tab's Refresh still has a read-only file fallback for display, and browser-only mode still downloads a gear-only `fribbels_data.json`.)

Notes: Mod gem projections are Gear Sheet concepts and are not transferred; the gear is exported exactly as built. If the gear was built by setting `+15` and typing totals instead of recording enhancement rolls, the unrecorded rolls are distributed across the substats in a way that preserves every total value; if the totals cannot be split into valid single rolls, sync reports an error instead of guessing.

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
