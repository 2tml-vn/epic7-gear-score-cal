(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.E7Calc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STAGES = [0, 3, 6, 9, 12, 15];

  // A gear has four base substat slots. Only ATK, HP and DEF have flat
  // variants, and each can appear at most once.
  const MAX_BASE_SUBSTATS = 4;
  const MAX_FLAT_STATS = 3;

  // Only ATK / HP / DEF have flat variants, and each can appear at most once.
  const FLAT_STAT_KEYS = Object.freeze(["atk", "hp", "def"]);
  const FLAT_LABELS = Object.freeze({ atk: "Flat ATK", hp: "Flat HP", def: "Flat DEF" });

  // A flat is unmarked ("none") by default. Marking it "good" counts its base
  // roll plus every added roll toward the Bench; "fine" counts only its base
  // roll. Every flat is marked independently.
  const FLAT_CATEGORIES = Object.freeze(["none", "good", "fine"]);

  function normalizeFlatCategory(category, legacyGood) {
    if (FLAT_CATEGORIES.indexOf(category) !== -1) return category;
    return legacyGood ? "good" : "none";
  }

  function flatCategory(flat) {
    if (!flat || !flat.present) return "none";
    return normalizeFlatCategory(flat.category, flat.good);
  }

  const STATS = [
    { key: "atk", label: "ATK", suffix: "%", kind: "pct" },
    { key: "hp", label: "HP", suffix: "%", kind: "pct" },
    { key: "def", label: "DEF", suffix: "%", kind: "pct" },
    { key: "eff", label: "EFFECTIVENESS", suffix: "%", kind: "pct" },
    { key: "er", label: "EFFECT RESIST", suffix: "%", kind: "pct" },
    { key: "spd", label: "SPD", suffix: "", kind: "spd" },
    { key: "cc", label: "CRIT CHANCE", suffix: "%", kind: "cc" },
    { key: "cd", label: "CRIT DAMAGE", suffix: "%", kind: "cd" },
  ];

  // Single-roll ranges from the in-game reference table, keyed by gear profile and stat kind.
  const L85_COMMON_RANGES = Object.freeze({
    pct: Object.freeze({ min: 4, max: 8 }),
    cc: Object.freeze({ min: 3, max: 5 }),
    cd: Object.freeze({ min: 4, max: 7 }),
  });

  const ROLL_RANGES = Object.freeze({
    epic85: Object.freeze(
      Object.assign({}, L85_COMMON_RANGES, {
        spd: Object.freeze({ min: 2, max: 5 }), // 5 is rare
      })
    ),
    epic88: Object.freeze({
      pct: Object.freeze({ min: 5, max: 9 }),
      spd: Object.freeze({ min: 3, max: 5 }),
      cc: Object.freeze({ min: 3, max: 6 }),
      cd: Object.freeze({ min: 4, max: 8 }),
    }),
  });

  // Greater substat modification gem, base-roll values for gear item level 88
  // or lower. Crit Chance's mod value is one lower than a normal roll.
  const GREATER_MOD_MAX = Object.freeze({
    pct: 8,
    spd: 4,
    cc: 4,
    cd: 7,
  });

  // Full Greater gem base-roll ranges ("88 or lower"), from the reference table.
  const GREATER_MOD_RANGE = Object.freeze({
    pct: Object.freeze({ min: 4, max: 8 }),
    spd: Object.freeze({ min: 2, max: 4 }),
    cc: Object.freeze({ min: 2, max: 4 }),
    cd: Object.freeze({ min: 4, max: 7 }),
  });

  // Scoring weights are written as exact fractions; calculations keep full
  // precision and only the display layer rounds.
  const L85_WEIGHTS = Object.freeze({
    atk: 1,
    hp: 1,
    def: 1,
    eff: 1,
    er: 1,
    spd: 2,
    cc: 8 / 5,
    cd: 8 / 7,
  });

  const L88_WEIGHTS = Object.freeze({
    atk: 10 / 9,
    hp: 10 / 9,
    def: 10 / 9,
    eff: 10 / 9,
    er: 10 / 9,
    spd: 2,
    cc: 5 / 3,
    cd: 5 / 4,
  });

  const PROFILES = Object.freeze({
    epic85: Object.freeze({
      key: "epic85",
      level: 85,
      rarity: "Epic",
      label: "Lv 85 Epic",
      baseRolls: 4,
      perRoll: 6.08,
      maxRollPoints: 8,
      system: "8-point",
      weights: L85_WEIGHTS,
    }),
    epic88: Object.freeze({
      key: "epic88",
      level: 88,
      rarity: "Epic",
      label: "Lv 88 Epic",
      baseRolls: 4,
      perRoll: 8.04,
      maxRollPoints: 10,
      system: "10-point",
      weights: L88_WEIGHTS,
    }),
  });

  function getProfile(level) {
    const lv = Number(level);
    if (lv === 88) return PROFILES.epic88;
    if (lv === 85) return PROFILES.epic85;
    return null;
  }

  function rollsAt(profile, stage) {
    return profile.baseRolls + Number(stage) / 3;
  }

  function totalRolls(profile) {
    return rollsAt(profile, 15);
  }

  function parseValue(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function rollOptions(profile, statKey) {
    const stat = STATS.find(function (s) {
      return s.key === statKey;
    });
    if (!stat || !profile) return [];
    const byKind = ROLL_RANGES[profile.key];
    const range = byKind && byKind[stat.kind];
    if (!range) return [];
    const list = [];
    for (let value = range.min; value <= range.max; value += 1) list.push(value);
    return list;
  }

  // Each entry in a stat's array is one enhancement roll that landed there.
  function effectiveStats(stats, plusThree) {
    const out = {};
    STATS.forEach(function (stat) {
      const base = parseValue(stats ? stats[stat.key] : 0);
      const rolls = plusThree && Array.isArray(plusThree[stat.key]) ? plusThree[stat.key] : [];
      const added = rolls.reduce(function (sum, value) {
        return sum + parseValue(value);
      }, 0);
      out[stat.key] = base + added;
    });
    return out;
  }

  function countPlusThree(plusThree) {
    return STATS.reduce(function (sum, stat) {
      const rolls = plusThree && Array.isArray(plusThree[stat.key]) ? plusThree[stat.key] : [];
      return sum + rolls.length;
    }, 0);
  }

  function effectiveStage(stage, count) {
    return Math.min(15, Number(stage) + 3 * Number(count));
  }

  function computeScore(profile, stats) {
    const rows = STATS.map(function (stat) {
      const value = parseValue(stats ? stats[stat.key] : 0);
      const weight = profile.weights[stat.key];
      const points = value * weight;
      return {
        key: stat.key,
        label: stat.label,
        suffix: stat.suffix,
        kind: stat.kind,
        value: value,
        weight: weight,
        points: points,
      };
    });
    const total = rows.reduce(function (sum, row) {
      return sum + row.points;
    }, 0);
    return { total: total, rows: rows };
  }

  // The target per roll is user-adjustable; an invalid override falls back to
  // the profile's reference value. PROFILES is frozen and never mutated.
  function resolvePerRoll(profile, perRoll) {
    const n = Number(perRoll);
    return Number.isFinite(n) && n > 0 ? n : profile.perRoll;
  }

  function normalizeFlatCount(flatCount) {
    const n = Math.floor(Number(flatCount));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(MAX_FLAT_STATS, n));
  }

  // Per-stat flat state: { atk: { present, category }, hp: {...}, def: {...} }.
  // "category" is "none", "good" or "fine"; only marked, present flats lower
  // the Bench. Every flat is marked independently.
  function countPresentFlats(flats) {
    return FLAT_STAT_KEYS.filter(function (key) {
      return Boolean(flats && flats[key] && flats[key].present);
    }).length;
  }

  function flatsByCategory(flats, category) {
    return FLAT_STAT_KEYS.filter(function (key) {
      return flatCategory(flats && flats[key]) === category;
    });
  }

  function countGoodFlats(flats) {
    return flatsByCategory(flats, "good").length;
  }

  function countFineFlats(flats) {
    return flatsByCategory(flats, "fine").length;
  }

  function countMarkedFlats(flats) {
    return countGoodFlats(flats) + countFineFlats(flats);
  }

  function countBadFlats(flats) {
    return countPresentFlats(flats) - countMarkedFlats(flats);
  }

  function goodFlatKey(flats) {
    return flatsByCategory(flats, "good")[0] || null;
  }

  // Every marked flat contributes a Bench component, in ATK / HP / DEF order.
  function countedFlatKeys(flats) {
    return FLAT_STAT_KEYS.filter(function (key) {
      return flatCategory(flats && flats[key]) !== "none";
    });
  }

  function normalizeFlats(flats, legacyFlatCount) {
    const out = {};
    FLAT_STAT_KEYS.forEach(function (key) {
      out[key] = { present: false, category: "none" };
    });
    if (flats && typeof flats === "object") {
      FLAT_STAT_KEYS.forEach(function (key) {
        const entry = flats[key] || {};
        const present = Boolean(entry.present);
        out[key] = {
          present: present,
          category: present ? normalizeFlatCategory(entry.category, entry.good) : "none",
        };
      });
    } else {
      const count = normalizeFlatCount(legacyFlatCount);
      FLAT_STAT_KEYS.slice(0, count).forEach(function (key) {
        out[key] = { present: true, category: "none" };
      });
    }
    return out;
  }

  // A roll that lands on a flat is worth no score, so only its count matters.
  function normalizeFlatRolls(flatRolls) {
    const out = {};
    FLAT_STAT_KEYS.forEach(function (key) {
      const n = Math.floor(Number(flatRolls && flatRolls[key]));
      out[key] = Number.isFinite(n) && n > 0 ? n : 0;
    });
    return out;
  }

  function countFlatRolls(flatRolls) {
    const counts = normalizeFlatRolls(flatRolls);
    return FLAT_STAT_KEYS.reduce(function (sum, key) {
      return sum + counts[key];
    }, 0);
  }

  // Four ordered slots are the single source of truth for the gear. Derive the
  // legacy shapes used by the scoring / benchmark / mod-gem math from them.
  // A stat may occupy only one slot; invalid or duplicate picks become empty.
  function deriveFromSlots(slots) {
    const stats = {};
    const plusThree = {};
    const flats = {};
    const flatRolls = {};
    STATS.forEach(function (stat) {
      stats[stat.key] = "";
      plusThree[stat.key] = [];
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      flats[key] = { present: false, category: "none" };
      flatRolls[key] = 0;
    });

    const normalized = [];
    const used = Object.create(null);
    for (let i = 0; i < MAX_BASE_SUBSTATS; i += 1) {
      const raw = (Array.isArray(slots) && slots[i]) || {};
      const kind = raw.kind === "pct" || raw.kind === "flat" ? raw.kind : "";
      const key = typeof raw.key === "string" ? raw.key : "";
      const valid = kind === "pct"
        ? STATS.some(function (stat) { return stat.key === key; })
        : kind === "flat"
        ? FLAT_STAT_KEYS.indexOf(key) !== -1
        : false;
      const id = kind + ":" + key;
      if (!valid || used[id]) {
        normalized.push({ kind: "", key: "", value: "", rolls: [], category: "none" });
        continue;
      }
      used[id] = true;
      const rolls = Array.isArray(raw.rolls)
        ? raw.rolls.map(function (value) { return value == null ? "" : String(value); })
        : [];
      const flat = kind === "flat";
      normalized.push({
        kind: kind,
        key: key,
        value: flat ? "" : (raw.value == null ? "" : String(raw.value)),
        rolls: rolls,
        category: flat ? normalizeFlatCategory(raw.category, raw.good) : "none",
      });
      if (flat) {
        flats[key] = { present: true, category: normalized[i].category };
        flatRolls[key] = rolls.length;
      } else {
        stats[key] = normalized[i].value;
        plusThree[key] = rolls;
      }
    }
    return { stats: stats, plusThree: plusThree, flats: flats, flatRolls: flatRolls, slots: normalized };
  }

  // Flat ATK / HP / DEF only exist on Lv 85 Epic in this app. Their numeric
  // value is irrelevant: each counted flat roll adds the maximum points of a
  // percentage roll (8 on Lv 85) to the gear score, because that roll cannot
  // land on a scoring substat. The Bench itself stays at rolls × target.
  //
  // A Good flat counts its base roll plus every roll added into it. A Fine
  // flat counts only its base roll. Unmarked flats and their rolls count for
  // nothing. Every marked flat contributes, and the components stack.
  function flatRollCount(flatRolls, key) {
    const n = Number(flatRolls && flatRolls[key]);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function resolveFlatAdjustment(profile, flatCount, perRoll, flatRolls, flats) {
    if (!profile || profile.level !== 85) return 0;
    const points = profile.maxRollPoints;
    return countedFlatKeys(flats).reduce(function (sum, key) {
      const category = flatCategory(flats && flats[key]);
      const added = category === "good" ? flatRollCount(flatRolls, key) : 0;
      return sum + (1 + added) * points;
    }, 0);
  }

  // One score component per marked flat, in ATK / HP / DEF order.
  function flatAdjustmentParts(profile, flats, flatRolls, perRoll) {
    if (!profile || profile.level !== 85) return [];
    const points = profile.maxRollPoints;
    return countedFlatKeys(flats).map(function (key) {
      const category = flatCategory(flats && flats[key]);
      const added = category === "good" ? flatRollCount(flatRolls, key) : 0;
      const detail = added
        ? "base roll + " + added + " added " + (added === 1 ? "roll" : "rolls")
        : category === "fine" ? "base roll only" : "base roll";
      return {
        key: key,
        category: category,
        good: category === "good",
        label: FLAT_LABELS[key] + " (" + (category === "good" ? "Good" : "Fine") + ") " + detail,
        added: added,
        points: (1 + added) * points,
      };
    });
  }

  // Display-only validation: every flat stat and every base-valued percentage
  // substat takes one of the gear's four substat slots. Scores are still
  // computed when the count is over the limit.
  function substatOverflow(flatCount, stats) {
    const flats = normalizeFlatCount(flatCount);
    const baseCount = STATS.filter(function (stat) {
      return parseValue(stats ? stats[stat.key] : 0) > 0;
    }).length;
    const total = flats + baseCount;
    return total > MAX_BASE_SUBSTATS
      ? { flats: flats, base: baseCount, total: total, max: MAX_BASE_SUBSTATS }
      : null;
  }

  function buildBenchmarkTable(profile, perRoll) {
    const target = resolvePerRoll(profile, perRoll);
    return STAGES.map(function (stage) {
      const rolls = rollsAt(profile, stage);
      const benchmark = rolls * target;
      return {
        stage: stage,
        rolls: rolls,
        benchmark: benchmark,
        formula: rolls + " × " + target.toFixed(2),
      };
    });
  }

  // One Greater gem per gear. Every substat on the gear — percentage or flat —
  // can be the source as long as only its base roll is there; an added roll of
  // any kind disqualifies it. Targets are empty stats (Crit Chance included)
  // plus flat ATK / HP / DEF that are not already on the gear. A flat target
  // scores zero points but adds a flat, lowering the Bench by one Target/roll.
  // All arithmetic is kept at full precision.
  function bestGreaterModGain(mode, profile, stats, plusThree, remainingRolls, flats, flatRolls, perRoll) {
    if (!profile || profile.level !== 85 || !mode || mode === "off") return null;
    const values = stats || {};
    const added = plusThree || {};
    const flatValues = flats || {};
    const flatAdded = flatRolls || {};
    const flatPoints = profile.maxRollPoints;

    const sources = [];
    STATS.forEach(function (stat) {
      const base = parseValue(values[stat.key]);
      if (base <= 0) return;
      const rolls = Array.isArray(added[stat.key]) ? added[stat.key] : [];
      if (rolls.length) return;
      sources.push({
        key: stat.key,
        kind: stat.kind,
        label: stat.label + stat.suffix,
        value: base,
        points: base * profile.weights[stat.key],
        isFlat: false,
      });
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      const flat = flatValues[key];
      if (!flat || !flat.present) return;
      const rolls = Number(flatAdded[key]);
      if (Number.isFinite(rolls) && rolls > 0) return;
      sources.push({
        key: key,
        kind: "flat",
        label: FLAT_LABELS[key],
        category: flatCategory(flat),
        value: 0,
        points: 0,
        isFlat: true,
      });
    });
    if (!sources.length) return null;

    // Every remaining roll needs somewhere to land other than the source, so
    // both percentage stats and flats count as existing destinations.
    const existingCount =
      STATS.filter(function (stat) { return parseValue(values[stat.key]) > 0; }).length +
      FLAT_STAT_KEYS.filter(function (key) {
        return Boolean(flatValues[key] && flatValues[key].present);
      }).length;
    if (Number(remainingRolls) > 0 && existingCount < 2) return null;

    const emptyStats = STATS.filter(function (stat) {
      return parseValue(values[stat.key]) === 0;
    });
    const emptyFlats = FLAT_STAT_KEYS.filter(function (key) {
      return !(flatValues[key] && flatValues[key].present);
    });

    let bestScore = null;
    sources.forEach(function (source) {
      const targets = mode === "any"
        ? [source].concat(emptyStats.filter(function (stat) { return stat.key !== source.key; }))
        : [source];
      targets.forEach(function (target) {
        const maxValue = GREATER_MOD_MAX[target.kind];
        if (!maxValue) return; // flats have no Greater score value
        const newValue = target.key === source.key
          ? Math.max(source.value, maxValue)
          : maxValue;
        const gain = newValue * profile.weights[target.key] - source.points;
        if (gain <= 1e-9) return;
        if (bestScore && gain <= bestScore.points + 1e-9) return;
        bestScore = {
          points: gain,
          sourceKey: source.key,
          sourceLabel: source.label,
          sourceValue: source.value,
          sourcePoints: source.points,
          targetKey: target.key,
          targetLabel: target.label,
          targetValue: newValue,
          targetPoints: newValue * profile.weights[target.key],
        };
      });
    });

    // A mod conversion that adds a flat always adds the maximum points of a
    // percentage roll to the gear score, even when flats are already present.
    // A plain flat -> flat reroll has no score gain and is skipped; marking a
    // flat Fine is handled separately below.
    let bestFlat = null;
    if (mode === "any") {
      sources.forEach(function (source) {
        if (source.isFlat || !emptyFlats.length) return;
        if (bestFlat) return;
        bestFlat = {
          sourceKey: source.key,
          sourceLabel: source.label,
          sourceValue: source.value,
          sourcePoints: source.points,
          targetKey: emptyFlats[0],
          targetLabel: FLAT_LABELS[emptyFlats[0]],
          targetValue: 0,
          targetPoints: 0,
          scoreBonus: flatPoints,
          points: 0,
        };
      });
    }

    // An unmarked flat can be modded into a Fine flat: the same flat stays,
    // but its base roll now adds the maximum percentage-roll points to the
    // gear score. This is a same-stat conversion, so both Same stat and Any
    // stat modes allow it.
    let bestFine = null;
    sources.forEach(function (source) {
      if (!source.isFlat || source.category !== "none") return;
      if (bestFine) return;
      bestFine = {
        sourceKey: source.key,
        sourceLabel: source.label,
        sourceValue: 0,
        sourcePoints: 0,
        targetKey: source.key,
        targetLabel: FLAT_LABELS[source.key] + " (Fine)",
        targetValue: 0,
        targetPoints: 0,
        scoreBonus: flatPoints,
        points: 0,
      };
    });

    if (!bestScore && !bestFlat && !bestFine) return null;
    const primary = bestScore || bestFlat || bestFine;
    return Object.assign({}, primary, {
      score: bestScore,
      flat: bestFlat,
      fine: bestFine,
      scoreBonus: bestFlat ? bestFlat.scoreBonus : bestFine ? bestFine.scoreBonus : 0,
      eligibleKeys: sources.map(function (source) { return source.key; }),
    });
  }

  // The five conversion categories offered in the Mod gem tab. Each source
  // must still be at one base roll. A flat contributes the maximum points of
  // a percentage roll to the gear score, so conversions that add, remove or
  // mark a flat express that effect as a score delta.
  function modConversions(profile, stats, plusThree, flats, flatRolls, remainingRolls, perRoll) {
    if (!profile || profile.level !== 85) return [];
    const values = stats || {};
    const added = plusThree || {};
    const flatValues = flats || {};
    const flatAdded = flatRolls || {};
    const flatPoints = profile.maxRollPoints;

    const pctSources = STATS.filter(function (stat) {
      const rolls = Array.isArray(added[stat.key]) ? added[stat.key] : [];
      return parseValue(values[stat.key]) > 0 && !rolls.length;
    }).map(function (stat) {
      const base = parseValue(values[stat.key]);
      return {
        key: stat.key,
        label: stat.label + stat.suffix,
        base: base,
        points: base * profile.weights[stat.key],
      };
    });
    const flatSources = FLAT_STAT_KEYS.filter(function (key) {
      const flat = flatValues[key];
      const rolls = Number(flatAdded[key]);
      return Boolean(flat && flat.present) && !(Number.isFinite(rolls) && rolls > 0);
    }).map(function (key, index) {
      const category = flatCategory(flatValues[key]);
      return {
        key: key,
        label: FLAT_LABELS[key],
        category: category,
        points: 0,
        index: index,
        rank: category === "good" ? 0 : category === "fine" ? 1 : 2,
      };
    });
    // Prefer a marked flat as the source so converting it away removes its
    // base-roll score bonus; an unmarked flat has no bonus to remove. Good is
    // preferred over Fine, then ATK / HP / DEF order is kept.
    flatSources.sort(function (a, b) { return a.rank - b.rank || a.index - b.index; });
    const sourceCategory = flatSources.length ? flatSources[0].category : "none";
    const removedBonus = sourceCategory === "none" ? 0 : flatPoints;
    const unmarkedFlats = flatSources.filter(function (source) {
      return source.category === "none";
    });
    // Unmarked flats regardless of added rolls, in ATK / HP / DEF order. Only
    // the % → % + Fine flat case uses this list: marking such a flat Fine
    // counts its base roll (+8) while its added rolls still count for nothing,
    // exactly as they did while unmarked.
    const unmarkedFlatsAnyRolls = FLAT_STAT_KEYS.filter(function (key) {
      return Boolean(flatValues[key] && flatValues[key].present) &&
        flatCategory(flatValues[key]) === "none";
    }).map(function (key) {
      return { key: key, label: FLAT_LABELS[key] };
    });
    const emptyStats = STATS.filter(function (stat) {
      return Boolean(GREATER_MOD_MAX[stat.kind]) && parseValue(values[stat.key]) === 0;
    }).map(function (stat) {
      return {
        key: stat.key,
        label: stat.label + stat.suffix,
        points: GREATER_MOD_MAX[stat.kind] * profile.weights[stat.key],
      };
    });
    const absentFlats = FLAT_STAT_KEYS.filter(function (key) {
      return !(flatValues[key] && flatValues[key].present);
    }).map(function (key) {
      return { key: key, label: FLAT_LABELS[key] };
    });

    const existingCount =
      STATS.filter(function (stat) { return parseValue(values[stat.key]) > 0; }).length +
      FLAT_STAT_KEYS.filter(function (key) {
        return Boolean(flatValues[key] && flatValues[key].present);
      }).length;
    if (Number(remainingRolls) > 0 && existingCount < 2) return [];

    const out = [];

    // A flat becomes a scoring stat: the new stat's points are gained and a
    // marked flat's score bonus is removed.
    if (flatSources.length && emptyStats.length) {
      let bestTarget = emptyStats[0];
      emptyStats.forEach(function (stat) {
        if (stat.points > bestTarget.points) bestTarget = stat;
      });
      const delta = bestTarget.points - removedBonus;
      out.push({
        key: "flatToPct",
        label: "Flat stat → %",
        sourceLabel: flatSources[0].label,
        targetLabel: bestTarget.label,
        scoreDelta: delta,
        benchDelta: 0,
        bestCaseBonus: 0,
        sourceFlatKey: flatSources[0].key,
        flatBonusRemoved: removedBonus,
        detail: (removedBonus
          ? "Score −" + fmt(removedBonus) + " (flat bonus removed) · "
          : "") + "+" + fmt(bestTarget.points) + " pts",
      });
    }

    // A scoring stat becomes a Fine flat: the source's points disappear and
    // the new flat's base roll adds its maximum roll value to the score.
    if (pctSources.length && absentFlats.length) {
      let source = pctSources[0];
      pctSources.forEach(function (stat) {
        if (stat.points < source.points) source = stat;
      });
      out.push({
        key: "pctToFlat",
        label: "% → Fine flat stat",
        sourceLabel: source.label,
        targetLabel: absentFlats[0].label + " (Fine)",
        scoreDelta: flatPoints - source.points,
        benchDelta: 0,
        bestCaseBonus: 0,
        flatBonusAdded: flatPoints,
        detail: "Score +" + fmt(flatPoints) + " (fine flat added) · −" + fmt(source.points) + " pts",
      });
    }

    // Same-category conversions leave the score based on the stat change;
    // only flat → flat has no gain at all, so that case is omitted.
    if (pctSources.length) {
      let best = null;
      pctSources.forEach(function (source) {
        const targets = [source].concat(emptyStats.filter(function (stat) {
          return stat.key !== source.key;
        }));
        targets.forEach(function (targetStat) {
          const gain = targetStat.key === source.key
            ? (GREATER_MOD_MAX[STATS.find(function (stat) { return stat.key === source.key; }).kind] - source.base) *
              profile.weights[source.key]
            : targetStat.points - source.points;
          if (gain <= 1e-9) return;
          if (best && gain <= best.gain + 1e-9) return;
          best = { source: source, target: targetStat, gain: gain };
        });
      });
      if (best) {
        out.push({
          key: "sameType",
          label: "% → %",
          sourceLabel: best.source.label,
          targetLabel: best.target.label,
          scoreDelta: best.gain,
          benchDelta: 0,
          bestCaseBonus: 0,
          detail: "Score +" + fmt(best.gain) + " pts",
        });

        // The same % → % conversion with an unmarked flat on the gear also
        // marked Fine: the best % → % gain plus the flat's counted base roll.
        // The flat may carry added rolls; they count for nothing either way.
        if (unmarkedFlatsAnyRolls.length) {
          out.push({
            key: "pctToPctFineFlat",
            label: "% → % + Flat → Fine flat stat",
            sourceLabel: best.source.label,
            targetLabel: best.target.label,
            scoreDelta: best.gain + flatPoints,
            benchDelta: 0,
            bestCaseBonus: 0,
            flatBonusAdded: flatPoints,
            detail: "Score +" + fmt(best.gain) + " pts (% → %) · +" + fmt(flatPoints) +
              " (" + unmarkedFlatsAnyRolls[0].label + " marked Fine)",
          });
        }
      }
    }
    // An unmarked flat becomes a Fine flat: its base roll now adds the
    // maximum percentage-roll points to the gear score.
    if (unmarkedFlats.length) {
      const source = unmarkedFlats[0];
      out.push({
        key: "flatToFine",
        label: "Flat stat → Fine flat stat",
        sourceLabel: source.label,
        targetLabel: FLAT_LABELS[source.key] + " (Fine)",
        scoreDelta: flatPoints,
        benchDelta: 0,
        bestCaseBonus: 0,
        flatBonusAdded: flatPoints,
        detail: "Score +" + fmt(flatPoints) + " (fine flat base roll)",
      });
    }
    return out;
  }

  // Reachability projects the score (including any flat score bonus) and the
  // remaining rolls against a raw benchmark. Optional deltas let the Mod gem
  // tab show a conversion's score effect without changing the Calculator table.
  function buildReachability(profile, currentStage, currentScore, hasStats, perRoll, flatCount, flatRolls, flats, options) {
    const opts = options || {};
    const scoreDelta = Number(opts.scoreDelta) || 0;
    const benchDelta = Number(opts.benchDelta) || 0;
    const bestCaseBonus = Number(opts.bestCaseBonus) || 0;
    const currentRolls = rollsAt(profile, currentStage);
    const maxRollPoints = profile.maxRollPoints;
    const target = resolvePerRoll(profile, perRoll);
    const flatScore = resolveFlatAdjustment(profile, flatCount, perRoll, flatRolls, flats);

    return STAGES.map(function (stage) {
      const rolls = rollsAt(profile, stage);
      const benchmark = rolls * target + benchDelta;

      if (stage < currentStage) {
        return {
          stage: stage,
          rolls: rolls,
          benchmark: benchmark,
          bestCase: null,
          rawBestCase: null,
          remaining: 0,
          state: "past",
          reachable: null,
        };
      }

      const remaining = rolls - currentRolls;
      if (!hasStats) {
        return {
          stage: stage,
          rolls: rolls,
          benchmark: benchmark,
          bestCase: null,
          rawBestCase: null,
          remaining: remaining,
          state: "empty",
          reachable: null,
        };
      }

      const bestCase = currentScore + flatScore + scoreDelta + remaining * maxRollPoints + bestCaseBonus;
      const reachable = bestCase + 1e-9 >= benchmark;
      const state =
        stage === currentStage
          ? reachable
            ? "met"
            : "below"
          : reachable
          ? "reachable"
          : "unreachable";

      return {
        stage: stage,
        rolls: rolls,
        benchmark: benchmark,
        bestCase: bestCase,
        rawBestCase: bestCase,
        remaining: remaining,
        state: state,
        reachable: reachable,
      };
    });
  }

  function round2(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function fmt(value, digits) {
    const d = typeof digits === "number" ? digits : 2;
    return Number(value).toFixed(d);
  }

  function weightLabel(profile, key) {
    const w = profile.weights[key];
    return "×" + w.toFixed(3);
  }

  function formatStage(stage) {
    return "+" + Number(stage);
  }

  return {
    STAGES: STAGES,
    STATS: STATS,
    PROFILES: PROFILES,
    ROLL_RANGES: ROLL_RANGES,
    GREATER_MOD_MAX: GREATER_MOD_MAX,
    GREATER_MOD_RANGE: GREATER_MOD_RANGE,
    MAX_BASE_SUBSTATS: MAX_BASE_SUBSTATS,
    MAX_FLAT_STATS: MAX_FLAT_STATS,
    FLAT_STAT_KEYS: FLAT_STAT_KEYS,
    FLAT_LABELS: FLAT_LABELS,
    FLAT_CATEGORIES: FLAT_CATEGORIES,
    normalizeFlatCategory: normalizeFlatCategory,
    flatCategory: flatCategory,
    normalizeFlatCount: normalizeFlatCount,
    countPresentFlats: countPresentFlats,
    countGoodFlats: countGoodFlats,
    countFineFlats: countFineFlats,
    countMarkedFlats: countMarkedFlats,
    countBadFlats: countBadFlats,
    goodFlatKey: goodFlatKey,
    countedFlatKeys: countedFlatKeys,
    normalizeFlats: normalizeFlats,
    normalizeFlatRolls: normalizeFlatRolls,
    countFlatRolls: countFlatRolls,
    deriveFromSlots: deriveFromSlots,
    resolveFlatAdjustment: resolveFlatAdjustment,
    flatAdjustmentParts: flatAdjustmentParts,
    substatOverflow: substatOverflow,
    bestGreaterModGain: bestGreaterModGain,
    modConversions: modConversions,
    getProfile: getProfile,
    rollsAt: rollsAt,
    totalRolls: totalRolls,
    parseValue: parseValue,
    rollOptions: rollOptions,
    effectiveStats: effectiveStats,
    countPlusThree: countPlusThree,
    effectiveStage: effectiveStage,
    computeScore: computeScore,
    buildBenchmarkTable: buildBenchmarkTable,
    buildReachability: buildReachability,
    resolvePerRoll: resolvePerRoll,
    round2: round2,
    fmt: fmt,
    weightLabel: weightLabel,
    formatStage: formatStage,
  };
});
