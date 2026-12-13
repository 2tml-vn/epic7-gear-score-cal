"""Print (and optionally write) the gear-score calculation reference.

This is the durable, executable documentation for the numbers behind the
app's GS scoring (the Lv 85 formula applied to both levels):

- average roll values per stat kind and level,
- the average reforge gain for a +15 Lv 85 piece and its per-roll spread,
- the automatically derived Lv 88 target per roll,
- default benchmarks, and a cheat-sheet for the same scenario expressed on
  the GS / normalized / old 10-point scales.

Constants mirror ``web/calc.js`` (GS weights, roll ranges, default targets)
and the reforge gain table (fixed gain per substat by enhancement rolls
received, as implemented by Fribbels' optimizer). Keep them in sync: the
assertions below fail loudly if the derived fractions ever drift.

All arithmetic is exact (``fractions.Fraction``); rounding happens only in
the displayed decimals, matching the app's display philosophy.

Usage:
    python tools/calculations.py            # print to stdout
    python tools/calculations.py --md       # also write CALCULATIONS.md
    python tools/calculations.py --md PATH  # write Markdown to PATH
"""

import argparse
import itertools
import sys
from fractions import Fraction
from math import comb
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# --- GS weights (Lv 85 formula, applied to both levels) ---------------------
WEIGHTS = {
    "pct": Fraction(1),      # ATK% / HP% / DEF% / EFF% / ER% (5 stat kinds)
    "spd": Fraction(2),
    "cc": Fraction(8, 5),
    "cd": Fraction(8, 7),
}
COUNTS = {"pct": 5, "spd": 1, "cc": 1, "cd": 1}  # of the 8 scoring stat kinds

# Single-roll ranges (raw stat values). Lv 85 SPD uses the standard 2-4 range
# for averages; the app's dropdown also allows the rare 5, excluded here.
RANGES = {
    85: {"pct": (4, 8), "spd": (2, 4), "cc": (3, 5), "cd": (4, 7)},
    88: {"pct": (5, 9), "spd": (3, 5), "cc": (3, 6), "cd": (4, 8)},
}
LABELS = {
    "pct": "ATK/HP/DEF/EFF/ER %",
    "spd": "SPD",
    "cc": "Crit Chance%",
    "cd": "Crit Damage%",
}

DEFAULT_TARGET_85 = Fraction(152, 25)  # 6.08/roll in web/calc.js PROFILES

# --- Reforge gains (Lv 85 only; Lv 88 gear cannot be reforged) -------------
# Raw stat increase by enhancement rolls received (0 = base roll only,
# 5 = every enhancement roll landed on this substat). Deterministic.
REFORGE_RAW = {
    "pct": [1, 3, 4, 5, 7, 8],
    "spd": [0, 1, 2, 3, 4, 4],
    "cc": [1, 2, 3, 4, 5, 6],
    "cd": [1, 2, 3, 4, 6, 7],
}
ROLLS_AT_STAGES = [4, 5, 6, 7, 8, 9]  # +0 .. +15


def frac(value):
    value = Fraction(value)
    if value.denominator == 1:
        return str(value.numerator)
    return f"{value.numerator}/{value.denominator}"


def dec(value, places=10):
    text = f"{float(value):.{places}f}"
    return text.rstrip("0").rstrip(".") if "." in text else text


def exact(value):
    value = Fraction(value)
    if value.denominator == 1:
        return str(value.numerator)
    return f"{frac(value)} ≈ {dec(value)}"


def pct(value):
    return f"{float(value) * 100:.4f}%"


def roll_mean(level, kind):
    lo, hi = RANGES[level][kind]
    return Fraction(lo + hi, 2)


def kind_mean_gs(level, kind):
    return roll_mean(level, kind) * WEIGHTS[kind]


def kind_max_gs(level, kind):
    return Fraction(RANGES[level][kind][1]) * WEIGHTS[kind]


def average_over_kinds(level, fn):
    return sum(COUNTS[k] * fn(level, k) for k in COUNTS) / 8


def reforge_probabilities():
    """P(K=k) for enhancement rolls K landing on one specific substat."""
    return [Fraction(comb(5, k)) * Fraction(1, 4) ** k * Fraction(3, 4) ** (5 - k)
            for k in range(6)]


def expected_reforge_points():
    """Expected reforge gain (GS points) per kind, distribution included."""
    probs = reforge_probabilities()
    return {
        kind: sum(probs[k] * gain * WEIGHTS[kind] for k, gain in enumerate(gains))
        for kind, gains in REFORGE_RAW.items()
    }


def max_reforge_gain():
    """Brute-force maximum total reforge gain over type choices/allocations."""
    kinds = ["pct"] * 5 + ["spd", "cc", "cd"]
    best = Fraction(-1)
    for chosen in itertools.combinations(kinds, 4):
        # compositions of 5 enhancement rolls into 4 bins
        for a in range(6):
            for b in range(6 - a):
                for c in range(6 - a - b):
                    for ks in set(itertools.permutations([a, b, c, 5 - a - b - c])):
                        total = sum(
                            REFORGE_RAW[t][k] * WEIGHTS[t] for t, k in zip(chosen, ks)
                        )
                        best = max(best, total)
    return best


def derived88(target85):
    """Lv 88 target/roll derived from the Lv 85 target (GS)."""
    return Fraction(target85) + reforge_per_roll()


def reforge_per_roll():
    """Average reforge gain spread over the 9 rolls of a +15 piece."""
    expected = expected_reforge_points()
    total = sum(COUNTS[k] * expected[k] for k in COUNTS) / 8 * 4
    return total / 9


def build_document():
    lines = []
    add = lines.append

    avg85 = average_over_kinds(85, kind_mean_gs)
    avg88 = average_over_kinds(88, kind_mean_gs)
    avgmax88 = average_over_kinds(88, kind_max_gs)
    probs = reforge_probabilities()
    expected = expected_reforge_points()
    reforge_total = sum(COUNTS[k] * expected[k] for k in COUNTS) / 8 * 4
    per_roll = reforge_total / 9
    derived_default = derived88(DEFAULT_TARGET_85)
    max_gain = max_reforge_gain()
    post_max_85 = Fraction(72) + max_gain  # perfect pre-reforge + max reforge

    scenario85 = Fraction(227, 35)     # avg 213/35 + 5 percentage points
    scenario_post = scenario85 * 9 + reforge_total
    scenario_x_gs = scenario_post / 9
    scenario_x_norm = scenario_x_gs                       # normalized 8-pt parity
    scenario_x_10 = scenario_x_gs * Fraction(10, 8)       # old 10-pt parity
    scenario_eff_postmax = scenario_post / post_max_85    # vs true post-reforge max

    # Assertions: fail loudly if constants drift from web/calc.js intent.
    assert avg85 == Fraction(213, 35), avg85
    assert avg88 == Fraction(1997, 280), avg88
    assert avgmax88 == Fraction(2581, 280), avgmax88
    assert expected == {
        "pct": Fraction(3101, 1024),
        "spd": Fraction(1279, 512),
        "cc": Fraction(18, 5),
        "cd": Fraction(145, 56),
    }, expected
    assert reforge_total == Fraction(854029, 71680), reforge_total
    assert per_roll == Fraction(854029, 645120), per_roll
    assert derived88(Fraction(227, 35)) == Fraction(5038093, 645120)
    assert derived_default == Fraction(23881793, 3225600), derived_default
    assert max_gain == Fraction(69, 5), max_gain

    add("# Gear Score Calculations (GS scoring)")
    add("")
    add("Generated by `tools/calculations.py` — do not edit by hand; regenerate")
    add("with `python tools/calculations.py --md`. All arithmetic is exact")
    add("(`fractions.Fraction`); decimals are display-only rounding.")
    add("")
    add("GS scoring applies the Lv 85 formula to both levels:")
    add("")
    add("```")
    add("GS = ATK% + HP% + DEF% + EFF% + ER% + SPD*2 + CC%*(8/5) + CD%*(8/7)")
    add("```")
    add("")
    add("Both levels are Epic, start with 4 substats at +0 (one base roll each),")
    add("gain 5 enhancement rolls to +15, and therefore have 9 rolls at +15.")
    add("")

    add("## 1. Average roll values")
    add("")
    add("| Stat | Lv 85 range | Lv 85 mean raw | Lv 85 mean GS | Lv 85 max GS |")
    add("|---|---:|---:|---:|---:|")
    for kind in ["pct", "spd", "cc", "cd"]:
        lo, hi = RANGES[85][kind]
        add(f"| {LABELS[kind]} | {lo}–{hi} | {dec(roll_mean(85, kind), 2)} "
            f"| {exact(kind_mean_gs(85, kind))} | {exact(kind_max_gs(85, kind))} |")
    add(f"| **Overall average/roll** | | | **{exact(avg85)}** | 8 (every stat) |")
    add("")
    add("Lv 85 SPD averages use the standard 2–4 range (the app also allows the")
    add("rare 5, excluded from averages).")
    add("")
    add("| Stat | Lv 88 range | Lv 88 mean raw | Lv 88 mean GS | Lv 88 max GS |")
    add("|---|---:|---:|---:|---:|")
    for kind in ["pct", "spd", "cc", "cd"]:
        lo, hi = RANGES[88][kind]
        add(f"| {LABELS[kind]} | {lo}–{hi} | {dec(roll_mean(88, kind), 2)} "
            f"| {exact(kind_mean_gs(88, kind))} | {exact(kind_max_gs(88, kind))} |")
    add(f"| **Overall average/roll** | | | **{exact(avg88)}** | {exact(avgmax88)} avg |")
    add("")
    add(f"- Lv 85 average roll: **{frac(avg85)}** GS points "
        f"(efficiency {pct(avg85 / 8)} of the 8-point max).")
    add(f"- Lv 88 average roll (GS): **{frac(avg88)}** GS points "
        f"({pct(avg88 / avgmax88)} of the average-max ceiling).")
    add(f"- Lv 88 average-max ceiling: {exact(avgmax88)} GS/roll "
        f"(×9 = {exact(avgmax88 * 9)}). Reachability projections for Lv 88 use")
    add("  this average maximum as the single per-roll maximum.")
    add("")

    add("## 2. Reforge derivation (Lv 85 only)")
    add("")
    add("Reforging a +15 Lv 85 piece adds a deterministic raw stat increase per")
    add("substat, depending only on how many enhancement rolls that substat")
    add("received (0 = base roll only). Lv 88 gear cannot be reforged.")
    add("")
    add("| Stat | Base (0) | 1 roll | 2 rolls | 3 rolls | 4 rolls | 5 rolls |")
    add("|---|---:|---:|---:|---:|---:|---:|")
    for kind in ["pct", "spd", "cc", "cd"]:
        gains = " | ".join(str(g) for g in REFORGE_RAW[kind])
        add(f"| {LABELS[kind]} | {gains} |")
    add("")
    add("For one substat, the enhancement-roll count K ~ Binomial(5, 1/4):")
    add("")
    add("| K | " + " | ".join(str(k) for k in range(6)) + " |")
    add("|---" + "|---:" * 6 + "|")
    add("| P(K) | " + " | ".join(frac(p) for p in probs) + " |")
    add("")
    add("Expected gain per substat (raw gain × GS weight, probability-weighted):")
    add("")
    for kind in ["pct", "spd", "cc", "cd"]:
        add(f"- {LABELS[kind]}: **{exact(expected[kind])}** GS points")
    add(f"- Average over the 8 scoring stat kinds: "
        f"**{exact(reforge_total / 4)}** GS points per substat")
    add(f"- **Average total reforge gain (4 substats): {exact(reforge_total)} GS**")
    add(f"- Per roll (spread over 9 rolls): **{exact(per_roll)}** GS points/roll")
    add(f"- Maximum possible reforge gain (best allocation): {exact(max_gain)} GS;")
    add(f"  hence the true post-reforge ceiling for Lv 85 is 72 + {frac(max_gain)} "
        f"= {exact(post_max_85)} GS.")
    add("")

    add("## 3. Derived Lv 88 target per roll")
    add("")
    add("An Lv 88 piece must match the Lv 85 piece's post-reforge total, so:")
    add("")
    add("```")
    add("T88 = T85 + 854029/645120")
    add("```")
    add("")
    add("| Lv 85 target T85 | Derived Lv 88 target T88 (exact) | Approx. |")
    add("|---:|---:|---:|")
    for t85 in [DEFAULT_TARGET_85, Fraction(213, 35), Fraction(227, 35)]:
        t88 = derived88(t85)
        add(f"| {frac(t85)} | {frac(t88)} | {dec(t88)} |")
    add("")
    add("Editing the Lv 88 target back-solves T85 = T88 − 854029/645120, keeping")
    add("one source of truth (the Lv 85 target).")
    add("")

    add("## 4. Default benchmarks")
    add("")
    add("Benchmark(stage) = rolls(stage) × target/roll. Defaults: Lv 85 = 6.08;")
    add(f"Lv 88 = derived {exact(derived_default)}.")
    add("")
    add("| Rolls | Lv 85 benchmark | Lv 88 benchmark (derived target) |")
    add("|---:|---:|---:|")
    for rolls in ROLLS_AT_STAGES:
        b85 = rolls * DEFAULT_TARGET_85
        b88 = rolls * derived_default
        add(f"| {rolls} | {frac(b85)} ≈ {dec(b85, 4)} | {frac(b88)} ≈ {dec(b88, 4)} |")
    add("")
    add("Reachability best-case adds remaining rolls × max points per roll:")
    add("8 for Lv 85; the average maximum 2581/280 ≈ 9.2179 for Lv 88 (GS).")
    add("")

    add("## 5. Cheat-sheet: the 227/35 scenario on three scales")
    add("")
    add(f"Lv 85 piece at {frac(scenario85)} GS/roll, plus average reforge:")
    add(f"post-reforge total **{exact(scenario_post)} GS**.")
    add("")
    add("| Scale for Lv 88 | Required avg/roll (exact) | Approx. | Efficiency |")
    add("|---|---:|---:|---:|")
    add(f"| GS (Lv 85 weights) | {frac(scenario_x_gs)} | {dec(scenario_x_gs)} "
        f"| {pct(scenario_x_gs / avgmax88)} of avg-max ceiling |")
    add(f"| Normalized 8-pt (former app scale) | {frac(scenario_x_norm)} "
        f"| {dec(scenario_x_norm)} | {pct(scenario_x_norm / 8)} of 8 |")
    add(f"| Old 10-pt | {frac(scenario_x_10)} | {dec(scenario_x_10)} "
        f"| {pct(scenario_x_10 / 10)} of 10 |")
    add(f"| Efficiency parity vs post-reforge max ({frac(post_max_85)}) "
        f"| {frac(scenario_eff_postmax * 8)} (norm.) | {dec(scenario_eff_postmax * 8)} "
        f"| {pct(scenario_eff_postmax)} |")
    add("")
    add("Same difficulty, different units: the GS, normalized, and 10-pt rows are")
    add("one requirement expressed three ways. Required raw averages to hit the")
    add("GS row, if one stat kind carried the whole average:")
    add("")
    add("| Stat | Required raw avg/roll | % of Lv 88 max |")
    add("|---|---:|---:|")
    for kind in ["pct", "spd", "cc", "cd"]:
        raw = scenario_x_gs / WEIGHTS[kind]
        add(f"| {LABELS[kind]} | {exact(raw)} | {pct(raw / RANGES[88][kind][1])} |")
    add("")
    return "\n".join(lines) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Print the gear-score calculation reference (exact fractions)."
    )
    parser.add_argument(
        "--md",
        nargs="?",
        const="CALCULATIONS.md",
        default=None,
        metavar="PATH",
        help="also write the document as Markdown (default: CALCULATIONS.md in repo root)",
    )
    args = parser.parse_args(argv)

    # Windows consoles may default to a legacy code page that cannot encode
    # the document's punctuation; the document itself is UTF-8.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

    document = build_document()
    print(document, end="")
    if args.md is not None:
        path = Path(args.md)
        if path.name == "CALCULATIONS.md" and len(path.parts) == 1:
            path = ROOT / path
        path.write_text(document, encoding="utf-8")
        print(f"Wrote {path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
