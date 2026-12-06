const test = require("node:test");
const assert = require("node:assert/strict");
const calc = require("../web/calc.js");

const { getProfile, rollsAt, totalRolls, computeScore, rollOptions, effectiveStats, countPlusThree, effectiveStage, buildBenchmarkTable, buildReachability, bestGreaterModGain, modConversions, deriveFromSlots, normalizeFlatCount, normalizeFlats, normalizeFlatRolls, countFlatRolls, countPresentFlats, countGoodFlats, countFineFlats, countMarkedFlats, countBadFlats, countedFlatKeys, flatCategory, resolveFlatAdjustment, substatOverflow, GREATER_MOD_MAX, GREATER_MOD_RANGE, FLAT_STAT_KEYS, FLAT_CATEGORIES, round2 } = calc;

function benchmarks(profile, perRoll) {
  return buildBenchmarkTable(profile, perRoll).map((row) => round2(row.benchmark));
}

test("profiles resolve correctly and only Epic exists", () => {
  assert.equal(getProfile(85).key, "epic85");
  assert.equal(getProfile(88).key, "epic88");
  assert.equal(getProfile(87), null);
  assert.equal(calc.PROFILES.heroic85, undefined);
  assert.equal(calc.ROLL_RANGES.heroic85, undefined);
});

test("roll counts match the gear model", () => {
  assert.deepEqual(calc.STAGES.map((s) => rollsAt(getProfile(85), s)), [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(calc.STAGES.map((s) => rollsAt(getProfile(88), s)), [4, 5, 6, 7, 8, 9]);
  assert.equal(totalRolls(getProfile(85)), 9);
  assert.equal(totalRolls(getProfile(88)), 9);
});

test("benchmark tables reproduce the supplied numbers exactly", () => {
  assert.deepEqual(benchmarks(getProfile(85)), [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]);
  assert.deepEqual(benchmarks(getProfile(88)), [32.16, 40.2, 48.24, 56.28, 64.32, 72.36]);
});

test("benchmark target per roll is adjustable without mutating profiles", () => {
  const p85 = getProfile(85);
  const p88 = getProfile(88);

  assert.deepEqual(benchmarks(p85, 7), [28, 35, 42, 49, 56, 63]);
  assert.deepEqual(benchmarks(p88, 9), [36, 45, 54, 63, 72, 81]);

  const rows = buildBenchmarkTable(p85, 7);
  assert.equal(rows[0].formula, "4 × 7.00");
  assert.equal(rows[5].formula, "9 × 7.00");

  // Invalid overrides fall back to the profile default.
  assert.deepEqual(benchmarks(p85, 0), [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]);
  assert.deepEqual(benchmarks(p85, -3), [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]);

  // Frozen defaults are unchanged.
  assert.equal(p85.perRoll, 6.08);
  assert.equal(p88.perRoll, 8.04);
});

test("reachability uses the adjusted target per roll", () => {
  const p = getProfile(85);
  const base = buildReachability(p, 0, 24.32, true);
  const raised = buildReachability(p, 0, 24.32, true, 7);

  assert.equal(base[1].benchmark, 30.4);
  assert.equal(raised[1].benchmark, 35);
  assert.equal(base[1].state, "reachable"); // 32.32 >= 30.40
  assert.equal(raised[1].state, "unreachable"); // 32.32 < 35
  assert.equal(raised[5].benchmark, 63);
  assert.equal(raised[5].bestCase, 64.32); // best-case math is unchanged
});

test("max roll is worth 8 points on Lv85 and 10 points on Lv88", () => {
  const p85 = getProfile(85);
  const max85 = { atk: 8, hp: 8, def: 8, spd: 4, cc: 5, cd: 7, eff: 8, er: 8 };
  assert.equal(round2(computeScore(p85, max85).total), 64);

  const p88 = getProfile(88);
  const max88 = { atk: 9, hp: 9, def: 9, spd: 5, cc: 6, cd: 8, eff: 9, er: 9 };
  assert.equal(round2(computeScore(p88, max88).total), 80);
});

test("Lv85 score uses the 8-point weights", () => {
  const stats = { atk: 10, hp: 0, def: 0, spd: 5, cc: 5, cd: 7, eff: 0, er: 0 };
  const score = computeScore(getProfile(85), stats);
  assert.equal(round2(score.total), 36);
});

test("Lv88 score uses the 10-point weights", () => {
  const stats = { atk: 10, hp: 0, def: 0, spd: 5, cc: 5, cd: 7, eff: 0, er: 0 };
  const score = computeScore(getProfile(88), stats);
  // 10*(10/9) + 5*2 + 5*(10/6) + 7*(10/8)
  assert.equal(round2(score.total), 38.19);
});

test("blank and negative values count as zero", () => {
  const stats = { atk: "", hp: -4, def: "abc", spd: 0, cc: null, cd: undefined, eff: 0, er: 0 };
  assert.equal(computeScore(getProfile(85), stats).total, 0);
});

test("reachability projects best-case score for future stages", () => {
  const p = getProfile(85);
  const rows = buildReachability(p, 0, 24.32, true);
  assert.equal(rows[0].state, "met"); // +0: 24.32 >= 24.32
  assert.equal(rows[1].bestCase, 32.32); // +3: one max roll of 8
  assert.equal(rows[1].state, "reachable"); // 32.32 >= 30.40
  assert.equal(rows[5].bestCase, 64.32); // +15: five max rolls of 8
  assert.equal(rows[5].state, "reachable"); // 64.32 >= 54.72
});

test("reachability detects impossible targets", () => {
  const p = getProfile(85);
  const rows = buildReachability(p, 0, 10, true);
  assert.equal(rows[5].bestCase, 50);
  assert.equal(rows[5].state, "unreachable"); // 50 < 54.72
});

test("past stages are marked, remaining rolls are correct", () => {
  const p = getProfile(85);
  const rows = buildReachability(p, 9, 42.56, true);
  assert.equal(rows[0].state, "past");
  assert.equal(rows[2].state, "past");
  assert.equal(rows[3].state, "met"); // +9 current: 42.56 >= 42.56
  assert.equal(rows[4].remaining, 1); // +12
  assert.equal(rows[5].remaining, 2); // +15
});

test("empty input produces neutral reachability", () => {
  const p = getProfile(88);
  const rows = buildReachability(p, 0, 0, false);
  assert.equal(rows[0].state, "empty");
  assert.ok(rows.every((row) => row.state === "empty"));
});

test("roll options follow the gear profile and stat kind", () => {
  const p85 = getProfile(85);
  const p88 = getProfile(88);
  assert.deepEqual(rollOptions(p85, "atk"), [4, 5, 6, 7, 8]);
  assert.deepEqual(rollOptions(p85, "hp"), [4, 5, 6, 7, 8]);
  assert.deepEqual(rollOptions(p85, "spd"), [2, 3, 4, 5]);
  assert.deepEqual(rollOptions(p85, "cc"), [3, 4, 5]);
  assert.deepEqual(rollOptions(p85, "cd"), [4, 5, 6, 7]);
  assert.deepEqual(rollOptions(p88, "atk"), [5, 6, 7, 8, 9]);
  assert.deepEqual(rollOptions(p88, "spd"), [3, 4, 5]);
  assert.deepEqual(rollOptions(p88, "cc"), [3, 4, 5, 6]);
  assert.deepEqual(rollOptions(p88, "cd"), [4, 5, 6, 7, 8]);
  assert.deepEqual(rollOptions(null, "atk"), []);
  assert.deepEqual(rollOptions(p85, "nope"), []);
});

test("extended Lv 85 SPD rolls score with the standard SPD weight", () => {
  const epic = computeScore(getProfile(85), { spd: 5 });
  assert.equal(round2(epic.total), 10);
});

test("effective stats stack every enhancement roll landed on a substat", () => {
  const stats = { atk: "6", hp: 5, def: "", spd: 3, cc: "", cd: 0, eff: "", er: "" };
  const plusThree = {
    atk: ["4", 5, "6"],
    hp: [],
    spd: [""],
  };
  const eff = effectiveStats(stats, plusThree);
  assert.equal(eff.atk, 21);
  assert.equal(eff.hp, 5);
  assert.equal(eff.spd, 3);
  assert.equal(eff.def, 0);
});

test("count and effective stage follow the number of added rolls", () => {
  const plusThree = { atk: ["4", "5"], hp: [], spd: ["3"] };
  assert.equal(countPlusThree(plusThree), 3);
  assert.equal(countPlusThree({}), 0);
  assert.equal(effectiveStage(0, 3), 9);
  assert.equal(effectiveStage(9, 2), 15);
  assert.equal(effectiveStage(0, 9), 15);
  assert.equal(effectiveStage(12, 1), 15);
});

test("score uses the stacked value for a substat with multiple rolls", () => {
  const p = getProfile(85);
  const base = { atk: 6, hp: 0, def: 0, spd: 0, cc: 0, cd: 0, eff: 0, er: 0 };
  const plusThree = { atk: [4, 5] };
  const score = computeScore(p, effectiveStats(base, plusThree));
  assert.equal(round2(score.total), 15);
  assert.equal(round2(score.rows[0].points), 15);
});

const blankStats = () => ({ atk: "", hp: "", def: "", spd: "", cc: "", cd: "", eff: "", er: "" });
const blankRolls = () => ({ atk: [], hp: [], def: [], spd: [], cc: [], cd: [], eff: [], er: [] });
const blankFlatRolls = () => ({ atk: 0, hp: 0, def: 0 });
const flatsWith = (n) => normalizeFlats(null, n);

test("Greater mod gem uses the level 88-or-lower base roll maximums", () => {
  assert.deepEqual(GREATER_MOD_MAX, { pct: 8, spd: 4, cc: 4, cd: 7 });
  assert.equal(GREATER_MOD_MAX.cc, 4); // one lower than a normal roll
});

test("mod gem is disabled off, on Lv88, or with no eligible substat", () => {
  const p85 = getProfile(85);
  const p88 = getProfile(88);
  const stats = Object.assign(blankStats(), { atk: 4, hp: 5 });
  assert.equal(bestGreaterModGain("off", p85, stats, blankRolls(), 5), null);
  assert.equal(bestGreaterModGain("any", p88, stats, blankRolls(), 5), null);
  assert.equal(bestGreaterModGain("any", p85, blankStats(), blankRolls(), 5), null);
});

test("same-stat mode keeps the higher value and picks the best source", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4, hp: 5, spd: 3 });
  const gem = bestGreaterModGain("same", p, stats, blankRolls(), 5);
  assert.equal(gem.points, 4);
  assert.equal(gem.sourceKey, "atk");
  assert.equal(gem.targetKey, "atk");
  assert.equal(gem.targetValue, 8);
});

test("same-stat mod cannot lower a value above the table maximum", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 9 });
  assert.equal(bestGreaterModGain("same", p, stats, blankRolls(), 0), null);
  const stats2 = Object.assign(blankStats(), { atk: 6 });
  const gem = bestGreaterModGain("same", p, stats2, blankRolls(), 0);
  assert.equal(gem.targetValue, 8);
  assert.equal(round2(gem.points), 2);
});

test("a substat that received a roll is not an eligible gem source", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4, hp: 5, spd: 3 });
  const rolls = Object.assign(blankRolls(), { atk: ["4"] });
  const gem = bestGreaterModGain("same", p, stats, rolls, 4);
  assert.equal(gem.sourceKey, "hp");
  assert.equal(round2(gem.points), 3);

  const allRolled = Object.assign(blankRolls(), { atk: ["4"], hp: ["4"], spd: ["2"] });
  assert.equal(bestGreaterModGain("same", p, stats, allRolled, 2), null);
});

test("any-stat mode excludes stats already on the gear", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4, spd: 3 });
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 5);
  assert.equal(gem.sourceKey, "atk");
  assert.notEqual(gem.targetKey, "spd");
  assert.equal(gem.points, 4);
});

test("any-stat mode allows Crit Chance but prefers a higher-value target", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), {
    atk: 4, hp: 4, def: 4, spd: 3, cd: 7, eff: 4, er: 4,
  });
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 5);
  assert.ok(gem);
  assert.equal(gem.targetKey, gem.sourceKey);
  assert.notEqual(gem.targetKey, "cc");
});

test("a lone substat cannot be modded while rolls remain", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  assert.equal(bestGreaterModGain("any", p, stats, blankRolls(), 5), null);
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 0);
  assert.equal(gem.points, 4);
});

test("reachability stays raw — no gem points are folded into best-case", () => {
  const p85 = getProfile(85);
  const p88 = getProfile(88);
  const rows = buildReachability(p85, 0, 14, true);
  assert.equal(rows[0].bestCase, 14);
  assert.equal(rows[5].bestCase, 54); // 14 + 5*8
  assert.ok(rows.every((row) => row.gemPoints === undefined));

  const l88 = buildReachability(p88, 0, 14, true);
  assert.equal(l88[5].bestCase, 64); // 14 + 5*10

  const past = buildReachability(p85, 9, 14, true);
  assert.equal(past[0].bestCase, null);
  assert.equal(past[5].bestCase, 30); // 14 + 2*8
});

test("flat count is clamped to an integer from 0 to 3", () => {
  assert.equal(normalizeFlatCount(undefined), 0);
  assert.equal(normalizeFlatCount(null), 0);
  assert.equal(normalizeFlatCount("abc"), 0);
  assert.equal(normalizeFlatCount(-2), 0);
  assert.equal(normalizeFlatCount(2.9), 2);
  assert.equal(normalizeFlatCount(7), 3);
  assert.equal(normalizeFlatCount("3"), 3);
});

test("flat adjustment needs a good flat and never changes the score", () => {
  const p85 = getProfile(85);
  const p88 = getProfile(88);
  const stats = Object.assign(blankStats(), { atk: 8, spd: 4 });
  assert.equal(computeScore(p85, stats).total, 16); // 8 + 4*2
  assert.equal(computeScore(p85, stats, 3, 7).total, 16); // extra args are ignored

  // A legacy flat count has no Good marker, so it never lowers the Bench.
  assert.equal(resolveFlatAdjustment(p85, 0), 0);
  assert.equal(resolveFlatAdjustment(p85, 1), 0);
  assert.equal(resolveFlatAdjustment(p85, 2), 0);
  assert.equal(resolveFlatAdjustment(p85, 3), 0);

  const good = normalizeFlats({ hp: { present: true, good: true } });
  const bad = normalizeFlats({ hp: { present: true, good: false } });
  assert.equal(round2(resolveFlatAdjustment(p85, 1, undefined, blankFlatRolls(), good)), 6.08);
  assert.equal(round2(resolveFlatAdjustment(p85, 1, undefined, { atk: 0, hp: 2, def: 0 }, good)), 18.24);
  assert.equal(resolveFlatAdjustment(p85, 1, undefined, { atk: 0, hp: 2, def: 0 }, bad), 0);

  // Invalid overrides fall back to the Lv85 default of 6.08.
  assert.equal(round2(resolveFlatAdjustment(p85, 1, 0, blankFlatRolls(), good)), 6.08);
  assert.equal(round2(resolveFlatAdjustment(p85, 1, -3, blankFlatRolls(), good)), 6.08);

  // A custom Target / roll scales the counted rolls.
  assert.equal(resolveFlatAdjustment(p85, 1, 7, { atk: 0, hp: 1, def: 0 }, good), 14);

  // Lv88 Epic ignores flats entirely.
  assert.equal(resolveFlatAdjustment(p88, 3, 8.04, { atk: 0, hp: 2, def: 0 }, good), 0);
});

test("flat adjustment lowers the Bench column and changes the verdict", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 10 }); // score 10, unaffected by flats
  const score = computeScore(p, stats);
  const flats = normalizeFlats({
    hp: { present: true, good: true },
    def: { present: true, good: false },
  });
  assert.equal(score.total, 10);
  assert.equal(round2(resolveFlatAdjustment(p, 2, undefined, blankFlatRolls(), flats)), 6.08);

  const flat = buildReachability(p, 0, score.total, true, undefined, 2, blankFlatRolls(), flats);
  assert.deepEqual(
    flat.map((row) => round2(row.benchmark)),
    [18.24, 24.32, 30.4, 36.48, 42.56, 48.64]
  );

  // Best case is unchanged by flats: 10 + 5 × 8 = 50.
  const unchanged = buildReachability(p, 0, score.total, true);
  assert.equal(unchanged[5].benchmark, 54.72);
  assert.equal(unchanged[5].bestCase, 50);
  assert.equal(unchanged[5].reachable, false); // 50 < 54.72

  assert.equal(flat[5].bestCase, 50);
  assert.equal(flat[5].reachable, true); // 50 ≥ 48.64
  assert.equal(flat[5].state, "reachable");

  // Past stages show the reduced Bench too.
  const past = buildReachability(p, 9, score.total, true, undefined, 2, blankFlatRolls(), flats);
  assert.equal(round2(past[0].benchmark), 18.24);
  assert.equal(past[0].state, "past");

  // A gear with no flats keeps the original benchmark table.
  const plain = buildReachability(p, 0, score.total, true);
  assert.deepEqual(
    plain.map((row) => round2(row.benchmark)),
    [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]
  );
});

test("a good flat lowers the Bench column by one target per roll", () => {
  const p = getProfile(85);
  const score = computeScore(p, blankStats());
  assert.equal(score.total, 0);
  const flats = normalizeFlats({ hp: { present: true, good: true } });
  assert.equal(round2(resolveFlatAdjustment(p, 1, undefined, blankFlatRolls(), flats)), 6.08);

  const rows = buildReachability(p, 0, score.total, true, undefined, 1, blankFlatRolls(), flats);
  assert.deepEqual(
    rows.map((row) => round2(row.benchmark)),
    [18.24, 24.32, 30.4, 36.48, 42.56, 48.64]
  );

  // An unmarked flat leaves the Bench untouched.
  const bad = normalizeFlats({ hp: { present: true, good: false } });
  assert.deepEqual(
    buildReachability(p, 0, score.total, true, undefined, 1, blankFlatRolls(), bad)
      .map((row) => round2(row.benchmark)),
    [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]
  );

  // An edited target changes the benchmark base and the flat adjustment.
  const custom = buildReachability(p, 0, score.total, true, 7, 1, blankFlatRolls(), flats);
  assert.equal(custom[0].benchmark, 21); // 4 × 7 − 7
});

test("flats lower the Bench but never add gem points to best-case", () => {
  const p = getProfile(85);
  const flats = normalizeFlats({
    hp: { present: true, good: true },
    def: { present: true, good: false },
  });
  const rows = buildReachability(p, 0, 14, true, undefined, 2, { atk: 0, hp: 1, def: 0 }, flats);
  assert.equal(round2(rows[5].benchmark), 42.56); // 54.72 − (1 base + 1 good roll)
  assert.equal(rows[5].bestCase, 54); // 14 + 5*8, no gem component
  assert.ok(rows.every((row) => row.gemPoints === undefined));
});

test("Greater mod ranges match the reference table", () => {
  assert.deepEqual(GREATER_MOD_RANGE.pct, { min: 4, max: 8 });
  assert.deepEqual(GREATER_MOD_RANGE.spd, { min: 2, max: 4 });
  assert.deepEqual(GREATER_MOD_RANGE.cc, { min: 2, max: 4 });
  assert.deepEqual(GREATER_MOD_RANGE.cd, { min: 4, max: 7 });
});

test("flat stats are eligible gem sources at one base roll, good or bad", () => {
  const p = getProfile(85);
  const goodFlat = normalizeFlats({ hp: { present: true, good: true } });
  const gem = bestGreaterModGain("any", p, blankStats(), blankRolls(), 0, goodFlat, blankFlatRolls());
  assert.ok(gem);
  assert.equal(gem.sourceKey, "hp");
  assert.equal(gem.sourceLabel, "Flat HP");
  assert.equal(gem.sourcePoints, 0);
  assert.equal(gem.points, 8); // base roll -> ATK% 8
  assert.deepEqual(gem.eligibleKeys, ["hp"]);
});

test("an added roll disqualifies a flat but not another source", () => {
  const p = getProfile(85);
  const flats = normalizeFlats({ hp: { present: true, good: false } });
  const flatRolls = { atk: 0, hp: 1, def: 0 };
  assert.equal(bestGreaterModGain("any", p, blankStats(), blankRolls(), 0, flats, flatRolls), null);

  const stats = Object.assign(blankStats(), { atk: 4 });
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 0, flats, flatRolls);
  assert.equal(gem.sourceKey, "atk");
  assert.deepEqual(gem.eligibleKeys, ["atk"]);
});

test("a flat target scores zero points and lowers the Bench by Target/roll", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 0, normalizeFlats(), blankFlatRolls(), 7);
  assert.ok(gem.flat);
  assert.equal(gem.flat.points, 0);
  assert.equal(gem.flat.benchReduction, 7);
  assert.equal(gem.flat.targetLabel, "Flat ATK");
  assert.equal(gem.points, 4); // ATK% 4 → 8 is the best score option
});

test("Crit Chance is a valid Greater target", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), {
    atk: 8, hp: 8, def: 8, spd: 4, cd: 7, eff: 8, er: 8,
  });
  const flats = normalizeFlats({ hp: { present: true, good: false } });
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 0, flats, blankFlatRolls());
  assert.equal(gem.targetKey, "cc");
  assert.equal(round2(gem.points), 6.4); // 4 × 8/5
});

test("a flat counts as a destination for remaining rolls", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const flats = normalizeFlats({ hp: { present: true, good: false } });
  // One percentage substat plus one flat leaves somewhere for the roll to land.
  assert.ok(bestGreaterModGain("any", p, stats, blankRolls(), 3, flats, blankFlatRolls()));
  // Without the flat, the single source cannot stay at one base roll.
  assert.equal(bestGreaterModGain("any", p, stats, blankRolls(), 3), null);
});

test("flat state is tracked per stat, with category only meaningful when present", () => {
  const flats = normalizeFlats();
  assert.deepEqual(FLAT_STAT_KEYS, ["atk", "hp", "def"]);
  assert.deepEqual(FLAT_CATEGORIES, ["none", "good", "fine"]);
  assert.equal(countPresentFlats(flats), 0);
  assert.equal(countGoodFlats(flats), 0);
  assert.equal(countFineFlats(flats), 0);
  assert.equal(countMarkedFlats(flats), 0);

  flats.hp.present = true;
  flats.hp.category = "good";
  flats.def.present = true; // unmarked flat
  assert.equal(countPresentFlats(flats), 2);
  assert.equal(countGoodFlats(flats), 1);
  assert.equal(countFineFlats(flats), 0);
  assert.equal(countMarkedFlats(flats), 1);
  assert.equal(countBadFlats(flats), 1);
  assert.deepEqual(countedFlatKeys(flats), ["hp"]);
  assert.equal(calc.FLAT_LABELS.hp, "Flat HP");

  // A category on an absent flat never counts.
  flats.atk.category = "fine";
  assert.equal(countFineFlats(flats), 0);
  assert.deepEqual(countedFlatKeys(flats), ["hp"]);
});

test("legacy flat count migrates to unmarked flats; legacy good becomes Good", () => {
  const migrated = normalizeFlats(null, 2);
  assert.deepEqual(migrated, {
    atk: { present: true, category: "none" },
    hp: { present: true, category: "none" },
    def: { present: false, category: "none" },
  });

  // A saved per-stat payload wins over the legacy count. A legacy `good: true`
  // becomes "good"; multiple flats may now be marked independently.
  const saved = normalizeFlats({
    atk: { present: true, good: true },
    def: { present: true, category: "fine" },
  }, 1);
  assert.equal(saved.atk.category, "good");
  assert.equal(saved.hp.present, false);
  assert.equal(saved.hp.category, "none");
  assert.equal(saved.def.present, true);
  assert.equal(saved.def.category, "fine");
  assert.equal(calc.goodFlatKey(saved), "atk");
  assert.deepEqual(countedFlatKeys(saved), ["atk", "def"]);
  assert.equal(calc.goodFlatKey(normalizeFlats()), null);
  assert.deepEqual(countedFlatKeys(null), []);
  assert.deepEqual(countedFlatKeys(), []);

  // An explicit "none" wins over a stale legacy flag.
  assert.equal(flatCategory({ present: true, category: "none", good: true }), "none");
});

test("flat rolls are counted per flat and never affect the score", () => {
  const rolls = normalizeFlatRolls({ atk: 2, hp: "1", def: -4, spd: 9 });
  assert.deepEqual(rolls, { atk: 2, hp: 1, def: 0 });
  assert.equal(countFlatRolls(rolls), 3);
  assert.equal(countFlatRolls(), 0);
  assert.equal(countFlatRolls({ atk: 99, hp: 99, def: 99 }), 297);
});

test("only a good flat's base roll and added rolls count", () => {
  const p = getProfile(85);
  const bad = normalizeFlats({ hp: { present: true, good: false } });
  const good = normalizeFlats({ hp: { present: true, good: true } });
  assert.equal(resolveFlatAdjustment(p, 1, undefined, blankFlatRolls(), bad), 0);
  assert.equal(resolveFlatAdjustment(p, 1, undefined, { atk: 0, hp: 1, def: 0 }, bad), 0);
  assert.equal(resolveFlatAdjustment(p, 1, undefined, { atk: 0, hp: 2, def: 0 }, bad), 0);
  assert.equal(round2(resolveFlatAdjustment(p, 1, undefined, blankFlatRolls(), good)), 6.08);
  assert.equal(round2(resolveFlatAdjustment(p, 1, undefined, { atk: 0, hp: 1, def: 0 }, good)), 12.16);
  assert.equal(round2(resolveFlatAdjustment(p, 1, undefined, { atk: 0, hp: 2, def: 0 }, good)), 18.24);

  const both = normalizeFlats({
    hp: { present: true, good: true },
    def: { present: true, good: false },
  });
  assert.equal(round2(resolveFlatAdjustment(p, 2, undefined, { atk: 0, hp: 1, def: 2 }, both)), 12.16);

  // The editable Target / roll scales the counting rolls.
  assert.equal(resolveFlatAdjustment(p, 1, 7, { atk: 0, hp: 1, def: 0 }, good), 14);
  assert.equal(resolveFlatAdjustment(p, 1, 7, { atk: 0, hp: 1, def: 0 }, bad), 0);
  // Lv 88 ignores flats entirely.
  assert.equal(resolveFlatAdjustment(getProfile(88), 1, undefined, { atk: 0, hp: 2, def: 0 }, good), 0);
});

test("flat breakdown lists one component per marked flat and lowers the Bench", () => {
  const p = getProfile(85);
  const flats = normalizeFlats({
    hp: { present: true, category: "good" },
    def: { present: true, category: "fine" },
  });
  const rolls = { atk: 0, hp: 1, def: 2 };
  const parts = calc.flatAdjustmentParts(p, flats, rolls, undefined);

  assert.deepEqual(parts.map((part) => part.key), ["hp", "def"]);
  assert.deepEqual(parts.map((part) => part.category), ["good", "fine"]);
  assert.equal(parts[0].label, "Flat HP (Good) base roll + 1 added roll");
  assert.equal(round2(parts[0].points), 12.16);
  assert.equal(parts[1].label, "Flat DEF (Fine) base roll only");
  assert.equal(round2(parts[1].points), 6.08);
  assert.equal(parts[1].added, 0);
  assert.equal(calc.flatAdjustmentParts(getProfile(88), flats, rolls).length, 0);

  const adjustment = resolveFlatAdjustment(p, countPresentFlats(flats), undefined, rolls, flats);
  assert.equal(round2(adjustment), 18.24);
  assert.equal(round2(parts.reduce((sum, part) => sum + part.points, 0)), round2(adjustment));
  const rows = buildReachability(p, 0, 0, true, undefined, countPresentFlats(flats), rolls, flats);
  assert.equal(round2(rows[5].benchmark), 36.48); // 54.72 − 18.24
  assert.deepEqual(
    rows.map((row) => round2(row.benchmark)),
    [6.08, 12.16, 18.24, 24.32, 30.4, 36.48]
  );
});

test("added rolls lower Bench only on a good flat", () => {
  const p = getProfile(85);
  const good = normalizeFlats({ hp: { present: true, good: true } });
  const bad = normalizeFlats({ hp: { present: true, good: false } });
  const flatten = (flats, rolls) =>
    buildReachability(p, 0, 0, true, undefined, 1, rolls, flats).map((row) => round2(row.benchmark));

  assert.deepEqual(flatten(good, blankFlatRolls()), [18.24, 24.32, 30.4, 36.48, 42.56, 48.64]);
  assert.deepEqual(flatten(good, { atk: 0, hp: 1, def: 0 }), [12.16, 18.24, 24.32, 30.4, 36.48, 42.56]);
  assert.deepEqual(flatten(good, { atk: 0, hp: 2, def: 0 }), [6.08, 12.16, 18.24, 24.32, 30.4, 36.48]);

  // An unmarked flat and its rolls never lower Bench.
  const baseline = [24.32, 30.4, 36.48, 42.56, 48.64, 54.72];
  assert.deepEqual(flatten(bad, blankFlatRolls()), baseline);
  assert.deepEqual(flatten(bad, { atk: 0, hp: 2, def: 0 }), baseline);

  // The projection is raw: best-case never contains a gem component.
  const rows = buildReachability(p, 0, 14, true, undefined, 1, blankFlatRolls(), good);
  assert.equal(rows[5].bestCase, 54); // 14 + 5*8
  assert.ok(rows.every((row) => row.gemPoints === undefined));
});

test("a Fine flat counts only its base roll, no matter how many rolls land on it", () => {
  const p = getProfile(85);
  const fine = normalizeFlats({ hp: { present: true, category: "fine" } });
  const none = normalizeFlats({ hp: { present: true, category: "none" } });
  const flatten = (flats, rolls) =>
    buildReachability(p, 0, 0, true, undefined, 1, rolls, flats).map((row) => round2(row.benchmark));
  const fineLine = [18.24, 24.32, 30.4, 36.48, 42.56, 48.64];
  const baseline = [24.32, 30.4, 36.48, 42.56, 48.64, 54.72];

  assert.deepEqual(flatten(fine, blankFlatRolls()), fineLine);
  assert.deepEqual(flatten(fine, { atk: 0, hp: 1, def: 0 }), fineLine);
  assert.deepEqual(flatten(fine, { atk: 0, hp: 4, def: 0 }), fineLine);
  assert.equal(round2(resolveFlatAdjustment(p, 1, 7, { atk: 0, hp: 2, def: 0 }, fine)), 7);
  assert.equal(resolveFlatAdjustment(getProfile(88), 1, undefined, { atk: 0, hp: 2, def: 0 }, fine), 0);

  // An unmarked flat leaves the Bench alone even with added rolls.
  assert.deepEqual(flatten(none, { atk: 0, hp: 4, def: 0 }), baseline);

  // The projection is raw: best-case never contains a gem component.
  const rows = buildReachability(p, 0, 14, true, undefined, 1, blankFlatRolls(), fine);
  assert.equal(rows[5].bestCase, 54); // 14 + 5*8
  assert.ok(rows.every((row) => row.gemPoints === undefined));
});

test("deriveFromSlots maps four ordered slots to calculation inputs", () => {
  const d = deriveFromSlots([
    { kind: "pct", key: "atk", value: "6", rolls: ["4", "5"], good: false },
    { kind: "flat", key: "hp", value: "", rolls: ["flat"], good: true },
    { kind: "", key: "", value: "", rolls: [], good: false },
    { kind: "pct", key: "spd", value: "3", rolls: [], good: false },
  ]);
  assert.equal(d.stats.atk, "6");
  assert.deepEqual(d.plusThree.atk, ["4", "5"]);
  assert.deepEqual(d.flats.hp, { present: true, category: "good" });
  assert.equal(d.slots[1].category, "good");
  assert.equal(d.slots[0].category, "none");
  assert.equal(d.flatRolls.hp, 1);
  assert.equal(d.stats.spd, "3");
  assert.equal(d.slots.length, 4);
  assert.equal(calc.deriveFromSlots().slots.length, 4);
});

test("deriveFromSlots carries the Fine category and ignores it on percentage stats", () => {
  const d = deriveFromSlots([
    { kind: "flat", key: "def", value: "", rolls: ["flat", "flat"], category: "fine" },
    { kind: "flat", key: "hp", value: "", rolls: [], category: "good" },
    { kind: "pct", key: "atk", value: "4", rolls: [], category: "fine" },
    { kind: "", key: "", value: "", rolls: [] },
  ]);
  assert.equal(d.flats.def.category, "fine");
  assert.equal(d.slots[0].category, "fine");
  assert.equal(d.flatRolls.def, 2);
  assert.equal(d.flats.hp.category, "good");
  assert.equal(d.slots[1].category, "good");
  assert.equal(d.slots[2].category, "none"); // only flats carry a category
  assert.deepEqual(countedFlatKeys(d.flats), ["hp", "def"]);
});

test("Lv88 score stacks added rolls into the base value", () => {
  const d = deriveFromSlots([
    { kind: "pct", key: "hp", value: "8", rolls: [], good: false },
    { kind: "pct", key: "atk", value: "8", rolls: [], good: false },
    { kind: "pct", key: "cc", value: "5", rolls: ["5"], good: false },
    { kind: "pct", key: "cd", value: "8", rolls: ["7"], good: false },
  ]);
  const p = getProfile(88);
  const effective = effectiveStats(d.stats, d.plusThree);
  assert.equal(effective.cc, 10);
  assert.equal(effective.cd, 15);
  assert.equal(round2(computeScore(p, effective).total), 53.19);

  const baseOnly = round2(computeScore(p, d.stats).total);
  assert.equal(baseOnly, 36.11); // the stale score the packaged app showed
});

test("deriveFromSlots rejects duplicates and invalid picks", () => {
  const d = deriveFromSlots([
    { kind: "pct", key: "atk", value: "4", rolls: [], good: false },
    { kind: "pct", key: "atk", value: "9", rolls: [], good: false },
    { kind: "flat", key: "nope", value: "", rolls: [], good: false },
    { kind: "", key: "", value: "", rolls: [], good: false },
  ]);
  assert.equal(d.stats.atk, "4");
  assert.equal(d.slots[1].kind, "");
  assert.equal(d.slots[2].kind, "");
  assert.equal(countPresentFlats(d.flats), 0);
});

test("modConversions describes the four conversion categories", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const flats = normalizeFlats({ hp: { present: true, good: false } });
  const out = modConversions(p, stats, blankRolls(), flats, blankFlatRolls(), 0);
  assert.deepEqual(out.map(function (c) { return c.key; }), ["flatToPct", "pctToFlat", "sameType", "flatToFine"]);

  const flatToPct = out.find(function (c) { return c.key === "flatToPct"; });
  assert.equal(flatToPct.benchDelta, 0); // an unmarked flat was not lowering Bench
  assert.equal(flatToPct.scoreDelta, 8);

  const pctToFlat = out.find(function (c) { return c.key === "pctToFlat"; });
  assert.equal(pctToFlat.benchDelta, -6.08); // the added flat always lowers Bench
  assert.equal(pctToFlat.scoreDelta, -4); // source points removed
  assert.ok(pctToFlat.detail.startsWith("Bench −6.08"));

  const same = out.find(function (c) { return c.key === "sameType"; });
  assert.equal(same.benchDelta, 0);
  assert.equal(same.scoreDelta, 4);
});

test("reachability deltas shift Bench and best-case for a conversion", () => {
  const p = getProfile(85);
  const badArgs = [p, 0, 4, true, undefined, 1, blankFlatRolls(), normalizeFlats({ hp: { present: true, good: false } })];
  const raw = buildReachability.apply(null, badArgs);
  assert.equal(raw[5].benchmark, 54.72);
  assert.equal(raw[5].bestCase, 44);

  const pctToFlat = buildReachability.apply(null, badArgs.concat([{ scoreDelta: -4, benchDelta: -6.08 }]));
  assert.equal(round2(pctToFlat[5].benchmark), 48.64);
  assert.equal(pctToFlat[5].bestCase, 40);

  const goodArgs = [p, 0, 4, true, undefined, 1, blankFlatRolls(), normalizeFlats({ hp: { present: true, good: true } })];
  assert.equal(buildReachability.apply(null, goodArgs)[5].benchmark, 48.64);
  const flatToPct = buildReachability.apply(null, goodArgs.concat([{ scoreDelta: 8, benchDelta: 6.08 }]));
  assert.equal(round2(flatToPct[5].benchmark), 54.72);
  assert.equal(flatToPct[5].bestCase, 52);
});

test("substat slot overflow is reported but does not block scoring", () => {
  const threeBase = Object.assign(blankStats(), { atk: 4, hp: 5, spd: 3 });
  assert.equal(substatOverflow(1, threeBase), null); // exactly four slots
  assert.deepEqual(substatOverflow(3, threeBase), { flats: 3, base: 3, total: 6, max: 4 });
  assert.equal(substatOverflow(0, threeBase), null);
  assert.equal(substatOverflow(2, blankStats()), null);

  // The score is still calculated with an invalid combination; the adjustment
  // is reported rather than blocking it.
  assert.equal(computeScore(getProfile(85), threeBase).total, 15);
  assert.equal(resolveFlatAdjustment(getProfile(85), 3), 0); // no Good marker
});

test("Good and Fine flats each count; added rolls count only on Good", () => {
  const p = getProfile(85);
  const mixed = normalizeFlats({
    atk: { present: true, category: "good" },
    hp: { present: true, category: "fine" },
    def: { present: true, category: "none" },
  });
  const rolls = { atk: 2, hp: 5, def: 3 };
  assert.equal(calc.goodFlatKey(mixed), "atk");
  assert.deepEqual(countedFlatKeys(mixed), ["atk", "hp"]);
  // Good: (1 + 2) × 6.08 = 18.24; Fine: 1 × 6.08 = 6.08 -> 24.32 total.
  assert.equal(round2(resolveFlatAdjustment(p, 3, undefined, rolls, mixed)), 24.32);
  const parts = calc.flatAdjustmentParts(p, mixed, rolls, undefined);
  assert.deepEqual(parts.map((part) => part.key), ["atk", "hp"]);
  assert.equal(round2(parts[0].points), 18.24);
  assert.equal(round2(parts[1].points), 6.08);
  const rows = buildReachability(p, 0, 0, true, undefined, 3, rolls, mixed);
  assert.equal(round2(rows[5].benchmark), 30.4); // 54.72 − 24.32

  // Two Fine flats stack at one Target / roll each, regardless of added rolls.
  const twoFine = normalizeFlats({
    atk: { present: true, category: "fine" },
    hp: { present: true, category: "fine" },
  });
  assert.deepEqual(countedFlatKeys(twoFine), ["atk", "hp"]);
  assert.equal(round2(resolveFlatAdjustment(p, 2, undefined, { atk: 1, hp: 9, def: 0 }, twoFine)), 12.16);

  // Two Good flats both count their own added rolls.
  const twoGood = normalizeFlats({
    atk: { present: true, category: "good" },
    hp: { present: true, category: "good" },
  });
  assert.equal(round2(resolveFlatAdjustment(p, 2, undefined, { atk: 1, hp: 3, def: 0 }, twoGood)), 36.48);

  // With no marked flats, nothing contributes and the Bench stays at baseline.
  const none = normalizeFlats({
    hp: { present: true, category: "none" },
    def: { present: true, category: "none" },
  });
  const otherRolls = { atk: 0, hp: 5, def: 5 };
  assert.deepEqual(countedFlatKeys(none), []);
  assert.equal(resolveFlatAdjustment(p, 2, undefined, otherRolls, none), 0);
  assert.deepEqual(calc.flatAdjustmentParts(p, none, otherRolls, undefined), []);
  assert.deepEqual(
    buildReachability(p, 0, 0, true, undefined, 2, otherRolls, none)
      .map((row) => round2(row.benchmark)),
    [24.32, 30.4, 36.48, 42.56, 48.64, 54.72]
  );
});

test("mod gem adds always lower Bench; only removing a good flat restores it", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const twoFlats = normalizeFlats({
    hp: { present: true, good: false },
    def: { present: true, good: false },
  });
  const conv = modConversions(p, stats, blankRolls(), twoFlats, blankFlatRolls(), 0);
  assert.equal(conv.find((c) => c.key === "flatToPct").benchDelta, 0); // no good flat removed
  assert.equal(conv.find((c) => c.key === "pctToFlat").benchDelta, -6.08); // adding a flat always counts

  // Removing the good flat restores one Target/roll; adding a flat always drops it.
  const oneGood = normalizeFlats({ hp: { present: true, good: true } });
  assert.equal(
    modConversions(p, stats, blankRolls(), oneGood, blankFlatRolls(), 0)
      .find((c) => c.key === "flatToPct").benchDelta,
    6.08
  );
  assert.equal(
    modConversions(p, stats, blankRolls(), normalizeFlats(), blankFlatRolls(), 0)
      .find((c) => c.key === "pctToFlat").benchDelta,
    -6.08
  );
  assert.ok(
    modConversions(p, stats, blankRolls(), twoFlats, blankFlatRolls(), 0)
      .find((c) => c.key === "pctToFlat").detail.startsWith("Bench −6.08")
  );

  // The live flat conversion is offered even when a flat is already on the gear.
  const gem = bestGreaterModGain("any", p, stats, blankRolls(), 0, oneGood, blankFlatRolls());
  assert.ok(gem.flat);
  assert.equal(gem.flat.benchReduction, 6.08);
});

test("an unmarked flat can be modded into a Fine flat", () => {
  const p = getProfile(85);
  const stats = blankStats();
  const none = normalizeFlats({ hp: { present: true, category: "none" } });

  const any = bestGreaterModGain("any", p, stats, blankRolls(), 0, none, blankFlatRolls());
  assert.ok(any.fine);
  assert.equal(any.fine.sourceKey, "hp");
  assert.equal(any.fine.sourceLabel, "Flat HP");
  assert.equal(any.fine.targetKey, "hp");
  assert.equal(any.fine.targetLabel, "Flat HP (Fine)");
  assert.equal(any.fine.benchReduction, 6.08);
  assert.equal(any.fine.points, 0);
  assert.equal(any.benchReduction, 6.08);
  assert.equal(any.sourceLabel, "Flat HP");
  // The score conversion (flat -> ATK%) remains the primary plan; the Fine
  // conversion is shown alongside it.
  assert.ok(any.score);
  assert.equal(any.targetKey, "atk");

  // It is a same-stat conversion, so Same-stat mode allows it too.
  const same = bestGreaterModGain("same", p, stats, blankRolls(), 0, none, blankFlatRolls());
  assert.ok(same.fine);
  assert.equal(same.fine.benchReduction, 6.08);
  assert.equal(bestGreaterModGain("off", p, stats, blankRolls(), 0, none, blankFlatRolls()), null);
  assert.equal(bestGreaterModGain("any", getProfile(88), stats, blankRolls(), 0, none, blankFlatRolls()), null);

  // Marked flats and flats with added rolls cannot be the source.
  const good = normalizeFlats({ hp: { present: true, category: "good" } });
  const fine = normalizeFlats({ hp: { present: true, category: "fine" } });
  const goodGem = bestGreaterModGain("any", p, stats, blankRolls(), 0, good, blankFlatRolls());
  const fineGem = bestGreaterModGain("any", p, stats, blankRolls(), 0, fine, blankFlatRolls());
  assert.equal(goodGem.fine, null); // a marked flat can still be a score source
  assert.equal(fineGem.fine, null);
  assert.equal(bestGreaterModGain("any", p, stats, blankRolls(), 0, none, { atk: 0, hp: 1, def: 0 }), null);

  // A custom Target / roll scales the Bench reduction.
  assert.equal(bestGreaterModGain("any", p, stats, blankRolls(), 0, none, blankFlatRolls(), 7).fine.benchReduction, 7);

  // A score conversion can be projected alongside it; it remains primary.
  const withPct = Object.assign(blankStats(), { atk: 4 });
  const both = bestGreaterModGain("any", p, withPct, blankRolls(), 0, none, blankFlatRolls());
  assert.ok(both.score);
  assert.ok(both.fine);
  assert.equal(both.sourceKey, both.score.sourceKey); // score conversion stays primary
});

test("mod gem restores a Fine flat's base roll and prefers marked sources", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const convFor = (flats) =>
    modConversions(p, stats, blankRolls(), flats, blankFlatRolls(), 0).find((c) => c.key === "flatToPct");

  const oneFine = normalizeFlats({ hp: { present: true, category: "fine" } });
  const fineConv = convFor(oneFine);
  assert.equal(fineConv.benchDelta, 6.08);
  assert.equal(fineConv.detail, "Bench +6.08 (fine flat removed) · +8.00 pts");

  // A marked flat is preferred as the source over an unmarked one.
  const mixed = normalizeFlats({
    atk: { present: true, category: "none" },
    hp: { present: true, category: "fine" },
  });
  assert.equal(convFor(mixed).sourceLabel, "Flat HP");
  assert.equal(convFor(mixed).benchDelta, 6.08);

  // Good outranks Fine when both are eligible sources.
  const both = normalizeFlats({
    atk: { present: true, category: "fine" },
    hp: { present: true, category: "good" },
  });
  assert.equal(convFor(both).sourceLabel, "Flat HP");
  assert.equal(convFor(both).benchDelta, 6.08);
});

test("modConversions offers unmarked flat -> Fine flat with a Bench drop", () => {
  const p = getProfile(85);
  const stats = Object.assign(blankStats(), { atk: 4 });
  const convFor = (flats, flatRolls) =>
    modConversions(p, stats, blankRolls(), flats, flatRolls || blankFlatRolls(), 0);
  const none = normalizeFlats({ hp: { present: true, category: "none" } });

  const out = convFor(none);
  assert.deepEqual(out.map((c) => c.key), ["flatToPct", "pctToFlat", "sameType", "flatToFine"]);
  const fineConv = out.find((c) => c.key === "flatToFine");
  assert.equal(fineConv.sourceLabel, "Flat HP");
  assert.equal(fineConv.targetLabel, "Flat HP (Fine)");
  assert.equal(fineConv.scoreDelta, 0);
  assert.equal(fineConv.benchDelta, -6.08);
  assert.equal(fineConv.detail, "Bench −6.08 (fine flat base roll) · +0.00 pts");

  // Marked flats, rolled flats and absent flats cannot be the source.
  const good = normalizeFlats({ hp: { present: true, category: "good" } });
  const fine = normalizeFlats({ hp: { present: true, category: "fine" } });
  assert.equal(convFor(good).some((c) => c.key === "flatToFine"), false);
  assert.equal(convFor(fine).some((c) => c.key === "flatToFine"), false);
  assert.equal(convFor(none, { atk: 0, hp: 1, def: 0 }).some((c) => c.key === "flatToFine"), false);
  assert.equal(convFor(normalizeFlats()).some((c) => c.key === "flatToFine"), false);

  // The delta lowers Bench by one target but leaves best-case untouched.
  const args = [p, 0, 4, true, undefined, 1, blankFlatRolls(), none];
  const base = buildReachability.apply(null, args);
  const modded = buildReachability.apply(null, args.concat([{
    scoreDelta: fineConv.scoreDelta,
    benchDelta: fineConv.benchDelta,
    bestCaseBonus: fineConv.bestCaseBonus,
  }]));
  assert.equal(round2(base[5].benchmark), 54.72); // unmarked flat has no effect
  assert.equal(round2(modded[5].benchmark), 48.64);
  assert.equal(modded[5].bestCase, base[5].bestCase);
});
