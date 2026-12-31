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
    heroic85: Object.freeze(
      Object.assign({}, L85_COMMON_RANGES, {
        spd: Object.freeze({ min: 1, max: 4 }), // 1 is rare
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

  // GS scoring: the Lv 85 weights are applied to both levels, so a roll's
  // points depend only on its raw stat value and kind, never on gear level.
  // (Lv 88's former native weights — 10-point, then normalized 8-point — are
  // retired; see the Lv 88 target derivation near canonicalPerRoll.)
  const L88_WEIGHTS = L85_WEIGHTS;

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
    heroic85: Object.freeze({
      key: "heroic85",
      level: 85,
      rarity: "Heroic",
      label: "Lv 85 Heroic",
      // Heroic gear starts with 3 base rolls (8 total at +15). Its target
      // mirrors the Epic 85 target (see targetProfilePerRoll); perRoll here
      // is only the fallback default.
      baseRolls: 3,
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
      // Default is derived from the Lv 85 default (6.08 + average reforge
      // gain per roll); see derivedEpic88PerRoll. maxRollPoints is the
      // average GS maximum across kinds ((5×9 + 10 + 48/5 + 64/7) / 8), used
      // only as the reachability fallback when no per-piece maximum is given.
      perRoll: 23881793 / 3225600,
      maxRollPoints: 2581 / 280,
      system: "GS",
      weights: L88_WEIGHTS,
    }),
  });

  function getProfile(level, rarity) {
    const lv = Number(level);
    const rar = String(rarity || "").toLowerCase();
    if (lv === 88) return PROFILES.epic88;
    if (lv === 85) return rar === "heroic" ? PROFILES.heroic85 : PROFILES.epic85;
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

  // Target per roll may be stored as a number or as a reduced fraction string
  // (e.g. "213/35"). The fraction string is the precise stored form; every
  // calculation uses its unrounded value and rounding happens only when
  // displaying (fmt / toFixed at the display sites).
  function gcd(a, b) {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y) {
      const t = y;
      y = x % y;
      x = t;
    }
    return x;
  }

  // Reduced { num, den } (den > 0) for a fraction-form string such as "213/35";
  // anything else — decimals, non-integers, zero denominator, non-positive
  // value, integers beyond the safe range — returns null.
  function parsePerRollFraction(raw) {
    if (typeof raw !== "string") return null;
    const match = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(raw.trim());
    if (!match) return null;
    let num = Number(match[1]);
    let den = Number(match[2]);
    if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) return null;
    if (!(num / den > 0)) return null;
    const divisor = gcd(num, den);
    num /= divisor;
    den /= divisor;
    if (den < 0) {
      num = -num;
      den = -den;
    }
    return { num: num, den: den };
  }

  // The unrounded numeric value of a target per roll (number, decimal string,
  // or fraction string), or null when invalid.
  function parsePerRollValue(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const fraction = parsePerRollFraction(trimmed);
    if (fraction) return fraction.num / fraction.den;
    if (trimmed.indexOf("/") !== -1 || /^[+-]?0x/i.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // The stored form of a target per roll: a reduced fraction string for
  // fraction input (or an integer number when the reduced denominator is 1),
  // a number for decimal input, or null when invalid.
  function canonicalPerRoll(raw) {
    const fraction = parsePerRollFraction(raw);
    if (fraction) {
      return fraction.den === 1 ? fraction.num : fraction.num + "/" + fraction.den;
    }
    return parsePerRollValue(raw);
  }

  // Scale a stored target per roll by num/den, staying in canonical stored
  // form (fraction strings scale exactly: "201/25" × 4/5 → "804/125");
  // invalid input returns null. Used once, when migrating pre-v3 saves whose
  // Lv 88 targets were stored on the former 10-point scale.
  function scalePerRollBy(raw, num, den) {
    const fraction = parsePerRollFraction(raw);
    if (fraction) {
      let scaledNum = fraction.num * num;
      let scaledDen = fraction.den * den;
      if (!Number.isSafeInteger(scaledNum) || !Number.isSafeInteger(scaledDen)) {
        return canonicalPerRoll((fraction.num / fraction.den) * (num / den));
      }
      const divisor = gcd(scaledNum, scaledDen);
      scaledNum /= divisor;
      scaledDen /= divisor;
      return scaledDen === 1 ? scaledNum : scaledNum + "/" + scaledDen;
    }
    const value = parsePerRollValue(raw);
    return value === null ? null : canonicalPerRoll(value * (num / den));
  }

  // The Lv 88 target per roll is derived from the Lv 85 target: an Lv 88
  // piece must match the Lv 85 piece's post-reforge total, so its per-roll
  // target adds the average reforge gain per roll (average total reforge
  // gain 854029/71680 spread over 9 rolls). Fraction targets shift exactly;
  // the inverse shift back-solves the Lv 85 target from an Lv 88 entry.
  const AVG_REFORGE_PER_ROLL_NUM = 854029;
  const AVG_REFORGE_PER_ROLL_DEN = 645120;

  function shiftCanonicalPerRoll(canonical, deltaNum, deltaDen) {
    if (typeof canonical === "string") {
      const fraction = parsePerRollFraction(canonical);
      if (!fraction) return null;
      const num = fraction.num * deltaDen + deltaNum * fraction.den;
      const den = fraction.den * deltaDen;
      if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den)) {
        return canonicalPerRoll(fraction.num / fraction.den + deltaNum / deltaDen);
      }
      if (num <= 0) return null;
      const divisor = gcd(num, den);
      const reducedNum = num / divisor;
      const reducedDen = den / divisor;
      return reducedDen === 1 ? reducedNum : reducedNum + "/" + reducedDen;
    }
    return canonicalPerRoll(canonical + deltaNum / deltaDen);
  }

  function derivedEpic88PerRoll(raw85) {
    const canonical85 = canonicalPerRoll(raw85);
    if (canonical85 === null) return PROFILES.epic88.perRoll;
    const shifted = shiftCanonicalPerRoll(canonical85, AVG_REFORGE_PER_ROLL_NUM, AVG_REFORGE_PER_ROLL_DEN);
    return shifted === null ? PROFILES.epic88.perRoll : shifted;
  }

  function epic85PerRollFromEpic88(raw88) {
    const canonical88 = canonicalPerRoll(raw88);
    if (canonical88 === null) return null;
    return shiftCanonicalPerRoll(canonical88, -AVG_REFORGE_PER_ROLL_NUM, AVG_REFORGE_PER_ROLL_DEN);
  }

  // Text for a Target / roll box: the stored form verbatim (fraction strings
  // shown as typed, reduced), or "" when there is no valid stored value.
  function formatPerRollInput(stored) {
    const canonical = canonicalPerRoll(stored);
    return canonical === null ? "" : String(canonical);
  }

  // Benchmark for one stage from the precise fraction when the target was
  // entered as one — (rolls * num) / den is a single correctly-rounded
  // division — otherwise the plain rolls * target double product.
  function benchmarkForRolls(perRoll, rolls, target) {
    const fraction = parsePerRollFraction(perRoll);
    if (fraction && Number.isSafeInteger(rolls * fraction.num)) {
      return (rolls * fraction.num) / fraction.den;
    }
    return rolls * target;
  }

  // The target per roll is user-adjustable; an invalid override falls back to
  // the profile's reference value. PROFILES is frozen and never mutated.
  function resolvePerRoll(profile, perRoll) {
    const n = parsePerRollValue(perRoll);
    return n !== null ? n : profile.perRoll;
  }

  // ---------- Target profiles ----------
  // A target profile is a user-named pair of Target/roll values, one per gear
  // profile (epic85 / epic88). The app keeps exactly one active; every bench
  // and reachability number reads the active profile's value for the gear's
  // level. This is layered on top of PROFILES (the Lv85/Lv88 gear definitions
  // above), whose perRoll values are only the defaults a pair falls back to.
  const DEFAULT_TARGET_PROFILE_ID = "default";

  function targetProfilePerRoll(perRoll) {
    const raw85 = perRoll && typeof perRoll === "object" ? perRoll.epic85 : undefined;
    const stored85 = canonicalPerRoll(raw85);
    const epic85 = stored85 === null ? PROFILES.epic85.perRoll : stored85;
    // The Lv 88 target is always derived from Lv 85 (see
    // derivedEpic88PerRoll); any stored epic88 value is superseded.
    // Heroic 85 mirrors the Epic 85 target exactly.
    return { epic85: epic85, epic88: derivedEpic88PerRoll(epic85), heroic85: epic85 };
  }

  // The Default profile carries any legacy {epic85, epic88} targets, or the
  // gear-profile defaults when there is no usable legacy value.
  function defaultTargetProfiles(legacyPerRoll) {
    return [
      {
        id: DEFAULT_TARGET_PROFILE_ID,
        name: "Default",
        perRoll: targetProfilePerRoll(legacyPerRoll),
      },
    ];
  }

  // Normalize a saved profile list: unique ids and names, positive targets
  // (invalid ones fall back to the gear defaults), at least one profile.
  // An empty/invalid list migrates to a Default profile from legacy targets.
  function normalizeTargetProfiles(raw, legacyPerRoll) {
    if (!Array.isArray(raw)) return defaultTargetProfiles(legacyPerRoll);
    const usedIds = Object.create(null);
    const usedNames = Object.create(null);
    const out = [];
    raw.forEach(function (entry, index) {
      if (!entry || typeof entry !== "object") return;
      let id = typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : "";
      if (!id || usedIds[id]) {
        id = "profile-" + (index + 1);
        let suffix = 1;
        while (usedIds[id]) {
          suffix += 1;
          id = "profile-" + (index + 1) + "-" + suffix;
        }
      }
      usedIds[id] = true;
      const trimmed = typeof entry.name === "string" ? entry.name.trim() : "";
      let name = trimmed || "Profile " + (index + 1);
      if (usedNames[name.toLowerCase()]) {
        let n = 2;
        while (usedNames[(name + " (" + n + ")").toLowerCase()]) n += 1;
        name = name + " (" + n + ")";
      }
      usedNames[name.toLowerCase()] = true;
      out.push({ id: id, name: name, perRoll: targetProfilePerRoll(entry.perRoll) });
    });
    return out.length ? out : defaultTargetProfiles(legacyPerRoll);
  }

  function getTargetProfile(profiles, activeId) {
    const list = Array.isArray(profiles) ? profiles : [];
    const found = list.find(function (profile) {
      return profile && profile.id === activeId;
    });
    return found || list.find(function (profile) { return profile && profile.id === DEFAULT_TARGET_PROFILE_ID; }) || list[0] || null;
  }

  // The Default profile and the last remaining profile cannot be deleted.
  function canDeleteTargetProfile(profiles, id) {
    const list = Array.isArray(profiles) ? profiles : [];
    if (!list.some(function (profile) { return profile && profile.id === id; })) return false;
    if (id === DEFAULT_TARGET_PROFILE_ID) return false;
    return list.length > 1;
  }

  // ---------- Useful-substat units ----------
  // A unit is a user-named hero/build with a set of useful substats. Useful
  // entries are "kind:key" ids ("pct:atk", "pct:spd", "flat:atk", ...), so a
  // percentage stat and its flat variant stay distinct. Units carry no target
  // of their own: benchmarks keep using the active Target profile unchanged,
  // and this model only changes which substats' points count. The list may
  // be empty and the active unit null (feature off, raw scoring untouched).
  function isValidUsefulStatId(id) {
    if (typeof id !== "string") return false;
    const sep = id.indexOf(":");
    if (sep <= 0) return false;
    const kind = id.slice(0, sep);
    const key = id.slice(sep + 1);
    if (kind === "pct") return STATS.some(function (s) { return s.key === key; });
    if (kind === "flat") return FLAT_STAT_KEYS.indexOf(key) !== -1;
    return false;
  }

  function normalizeUsefulStats(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    raw.forEach(function (id) {
      if (isValidUsefulStatId(id) && out.indexOf(id) === -1) out.push(id);
    });
    return out;
  }

  function normalizeUnits(raw) {
    if (!Array.isArray(raw)) return [];
    const usedIds = Object.create(null);
    const usedNames = Object.create(null);
    const out = [];
    raw.forEach(function (entry, index) {
      if (!entry || typeof entry !== "object") return;
      let id = typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : "";
      if (!id || usedIds[id]) {
        id = "unit-" + (index + 1);
        let suffix = 1;
        while (usedIds[id]) { id = "unit-" + (index + 1) + "-" + suffix; suffix += 1; }
      }
      usedIds[id] = true;
      let name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : "";
      if (!name) name = "Unit " + (index + 1);
      if (usedNames[name.toLowerCase()]) {
        let n = 2;
        while (usedNames[(name + " (" + n + ")").toLowerCase()]) n += 1;
        name = name + " (" + n + ")";
      }
      usedNames[name.toLowerCase()] = true;
      out.push({
        id: id,
        name: name,
        usefulStats: normalizeUsefulStats(entry.usefulStats),
        prio: normalizePrioConfig(entry.prio),
      });
    });
    return out;
  }

  function getUnit(units, id) {
    if (!Array.isArray(units)) return null;
    return units.find(function (u) { return u && u.id === id; }) || null;
  }

  function isUsefulStat(usefulStats, kind, key) {
    return Array.isArray(usefulStats) && usefulStats.indexOf(kind + ":" + key) !== -1;
  }

  // Points a useful flat contributes (Lv 85 only): Fribbels coefficients ×
  // estimated flat value. Every present flat counts regardless of the old
  // Good/Fine/none category, which no longer affects scoring.
  function usefulFlatPoints(profile, key, flats, flatRolls, usefulStats) {
    if (!profile || profile.level !== 85) return 0;
    if (!isUsefulStat(usefulStats, "flat", key)) return 0;
    if (!flats || !flats[key] || !flats[key].present) return 0;
    return countedFlatGsPoints(profile, key, flats, flatRolls);
  }

  // Useful-only score for a gear: weighted points of useful %/SPD lines plus
  // counted points of useful flats. Raw computeScore is untouched.
  function computeUsefulScore(profile, stats, plusThree, flats, flatRolls, usefulStats) {
    const score = computeScore(profile, effectiveStats(stats, plusThree));
    const useful = normalizeUsefulStats(usefulStats);
    let total = 0;
    const rows = score.rows.map(function (row) {
      const usefulPoints = isUsefulStat(useful, "pct", row.key) ? row.points : 0;
      total += usefulPoints;
      return Object.assign({}, row, { useful: usefulPoints > 0 || isUsefulStat(useful, "pct", row.key), usefulPoints: usefulPoints });
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      total += usefulFlatPoints(profile, key, flats, flatRolls, useful);
    });
    return { total: total, rows: rows };
  }

  // Useful-stat ids ("kind:key") for slots the user marked useful directly
  // on the gear (Calculator tab). Feeding this list into the useful-score
  // helpers switches that gear's evaluation to the useful method.
  function markedUsefulStats(slots) {
    if (!Array.isArray(slots)) return [];
    const out = [];
    slots.forEach(function (slot) {
      if (slot && slot.kind && slot.useful) {
        const id = slot.kind + ":" + slot.key;
        if (out.indexOf(id) === -1) out.push(id);
      }
    });
    return out;
  }

  function usefulLineCount(slots, usefulStats) {
    if (!Array.isArray(slots)) return 0;
    return slots.filter(function (slot) {
      return slot && slot.kind && isUsefulStat(usefulStats, slot.kind, slot.key);
    }).length;
  }

  // Rolls that actually count toward useful points: base + added rolls on
  // useful % lines; on useful flats, base + added rolls (Lv 85 only).
  function countedUsefulRolls(profile, slots, usefulStats) {
    if (!Array.isArray(slots)) return 0;
    return slots.reduce(function (sum, slot) {
      if (!slot || !slot.kind || !isUsefulStat(usefulStats, slot.kind, slot.key)) return sum;
      const added = Array.isArray(slot.rolls) ? slot.rolls.length : 0;
      if (slot.kind === "pct") return sum + 1 + added;
      if (!profile || profile.level !== 85) return sum;
      return sum + 1 + added;
    }, 0);
  }

  // True when a future enhancement roll could still add useful points.
  function canGainUseful(profile, slots, usefulStats) {
    if (!Array.isArray(slots)) return false;
    return slots.some(function (slot) {
      if (!slot || !slot.kind || !isUsefulStat(usefulStats, slot.kind, slot.key)) return false;
      if (slot.kind === "pct") return true;
      return Boolean(profile) && profile.level === 85;
    });
  }

  function expectedUsefulRolls(usefulLines, occupiedLines, stage) {
    if (!(occupiedLines > 0) || !(usefulLines > 0)) return 0;
    return usefulLines + (Number(stage) / 3) * (usefulLines / occupiedLines);
  }

  function meanGsPerRoll(profile, statKey) {
    const stat = STATS.find(function (s) { return s.key === statKey; });
    if (!stat || !profile || !ROLL_RANGES[profile.key]) return 0;
    const range = ROLL_RANGES[profile.key][stat.kind];
    if (!range) return 0;
    // SPD uses the standard 2-4 range for averages (rare 5 excluded).
    const hi = stat.kind === "spd" && profile.key === "epic85" ? 4 : range.max;
    return ((range.min + hi) / 2) * profile.weights[stat.key];
  }

  // Expected reforge gain (GS points) per substat by kind category, from
  // the Lv85 reforge table (tools/calculations.py): raw gain by enhancement
  // rolls received, weighted by Binomial(5, 1/4) and the kind's GS weight.
  // pct 3101/1024, spd 1279/512, cc 18/5, cd 145/56.
  const REFORGE_RAW = Object.freeze({
    pct: Object.freeze([1, 3, 4, 5, 7, 8]),
    spd: Object.freeze([0, 1, 2, 3, 4, 4]),
    cc: Object.freeze([1, 2, 3, 4, 5, 6]),
    cd: Object.freeze([1, 2, 3, 4, 6, 7]),
  });

  function expectedReforgePoints() {
    // Enhancement rolls landing on one specific substat ~ Binomial(5, 1/4).
    const binom5 = [1, 5, 10, 10, 5, 1];
    const weights = binom5.map(function (c, k) { return c * Math.pow(0.25, k) * Math.pow(0.75, 5 - k); });
    const out = {};
    Object.keys(REFORGE_RAW).forEach(function (cat) {
      const stat = STATS.find(function (s) { return s.kind === cat; });
      const w = stat ? PROFILES.epic85.weights[stat.key] : 1;
      out[cat] = REFORGE_RAW[cat].reduce(function (sum, gain, k) { return sum + weights[k] * gain * w; }, 0);
    });
    return out;
  }

  // Recalculated target/roll for counted substats: the average of the
  // counted kinds' expected GS per roll. At Lv88 the basis is the Lv85
  // average plus the counted kinds' average reforge gain spread over the
  // counted rolls at +15 (ΣE/(n+5)) — mirroring the profile derivation
  // T88 = T85 + 854029/645120. Flats contribute at Lv85 only (Lv88 gate).
  // Returns null when no counted kind contributes (callers fall back to
  // the profile target).
  // Per-kind breakdown behind countedTargetPerRoll, for display:
  // [{kind, key, label, avg, cat}] over the kinds that contribute (scoring
  // kinds always; flats at Lv85 only). At Lv88, avg is the Lv85 basis value.
  function countedTargetBreakdown(profile, countedSlots) {
    if (!profile || !Array.isArray(countedSlots)) return [];
    const basis = profile.level === 88 ? PROFILES.epic85 : profile;
    const out = [];
    countedSlots.forEach(function (slot) {
      if (!slot || !slot.kind) return;
      if (slot.kind === "pct") {
        const stat = STATS.find(function (s) { return s.key === slot.key; });
        out.push({
          kind: "pct", key: slot.key, cat: stat ? stat.kind : "pct",
          label: stat ? stat.label + stat.suffix : slot.key,
          avg: meanGsPerRoll(basis, slot.key),
        });
      } else if (slot.kind === "flat" && profile.level === 85) {
        out.push({
          kind: "flat", key: slot.key, cat: "flat",
          label: FLAT_LABELS[slot.key],
          avg: flatGsPerRoll(profile, slot.key),
        });
      }
    });
    return out;
  }

  // Reforge gain per counted roll at Lv88 (0 at Lv85): ΣE[kind] / (n+5)
  // over the contributing counted kinds.
  function countedReforgeGainPerRoll(profile, countedSlots) {
    if (!profile || profile.level !== 88) return 0;
    const breakdown = countedTargetBreakdown(profile, countedSlots);
    if (!breakdown.length) return 0;
    const expected = expectedReforgePoints();
    const sum = breakdown.reduce(function (acc, b) { return acc + (expected[b.cat] || 0); }, 0);
    return sum / (breakdown.length + 5);
  }

  // Lv88 flat-main penalty (GS points to ADD to the Bench): an Lv88
  // Weapon/Helmet main is slightly below its reforged Lv85 counterpart
  // (Atk 515 vs 525, Hp 2765 vs 2835; Armor 310 vs 310 = no difference).
  // GS itself is substats-only, while the Bench derives from the
  // post-reforge total — so the substats must compensate for the weaker
  // main, raising the Bench by the shortfall. Returns the positive bench
  // delta for the slot, or 0 when not applicable.
  const REFORGED_MAIN_VALUES = Object.freeze({ Attack: 525, Health: 2835, Defense: 310 });
  function lv88FlatMainPenalty(slot) {
    const mainType = slot === "Weapon" ? "Attack" : slot === "Helmet" ? "Health" : null;
    if (!mainType) return 0;
    const key = mainType === "Attack" ? "atk" : "hp";
    const lv88Value = FRIBBELS_MAIN_VALUES[88][mainType];
    return (REFORGED_MAIN_VALUES[mainType] - lv88Value) * FRIBBELS_FLAT_GS_COEFF[key];
  }

  function countedTargetPerRoll(profile, countedSlots) {
    const breakdown = countedTargetBreakdown(profile, countedSlots);
    if (!breakdown.length) return null;
    const avg = breakdown.reduce(function (sum, b) { return sum + b.avg; }, 0) / breakdown.length;
    return profile.level === 88
      ? avg + countedReforgeGainPerRoll(profile, countedSlots)
      : avg;
  }

  // Expected useful GS at a stage for this gear's useful lines, assuming
  // average roll values and enhancement rolls spread uniformly over the
  // occupied substats (at +15 with 4 lines: 2.25 expected rolls per line).
  function expectedUsefulGs(profile, slots, usefulStats, stage) {
    if (!profile || !Array.isArray(slots)) return 0;
    const occupied = slots.filter(function (s) { return s && s.kind; });
    if (!occupied.length) return 0;
    const perLineRolls = 1 + (Number(stage) / 3) / occupied.length;
    return occupied.reduce(function (sum, slot) {
      if (!isUsefulStat(usefulStats, slot.kind, slot.key)) return sum;
      if (slot.kind === "pct") return sum + perLineRolls * meanGsPerRoll(profile, slot.key);
      if (profile.level !== 85) return sum;
      return sum + perLineRolls * flatGsPerRoll(profile, slot.key);
    }, 0);
  }

  // Useful Bench depends on n, the number of useful lines on the gear,
  // instead of the full 9 rolls: Target/roll x (n + stage/3) counts the n
  // base rolls plus the enhancement rolls up to the stage. At +15 this is
  // Target/roll x (5 + n) GS (36.48 / 42.56 / 48.64 / 54.72 at the default
  // 6.08 for n = 1-4), coinciding with the raw Bench at n = 4.
  function usefulBenchmark(profile, perRoll, stage, usefulLines) {
    const target = resolvePerRoll(profile, perRoll);
    const n = Math.max(0, Math.min(4, Number(usefulLines) || 0));
    const fraction = parsePerRollFraction(perRoll);
    const thirds = 3 * n + Number(stage); // useful rolls in thirds: n + stage/3
    if (fraction && Number.isSafeInteger(thirds * fraction.num)) {
      return (thirds * fraction.num) / (3 * fraction.den);
    }
    return (thirds / 3) * target;
  }

  // Useful reachability: the Bench is the n-dependent useful bench above
  // (options.usefulLines; without it, the raw rolls x Target/roll bench).
  // Best case assumes every remaining roll lands on a useful line at max
  // value, and only when such a line can still gain (see canGainUseful).
  function buildUsefulReachability(profile, currentStage, usefulScore, perRoll, options) {
    const opts = options || {};
    const target = resolvePerRoll(profile, perRoll);
    const currentRolls = rollsAt(profile, currentStage);
    const maxRollPoints = profile.maxRollPoints;
    return STAGES.map(function (stage) {
      const rolls = rollsAt(profile, stage);
      const benchmark = (opts.usefulLines == null
        ? benchmarkForRolls(perRoll, rolls, target)
        : (Number.isFinite(Number(opts.countedTarget)) && Number(opts.countedTarget) > 0
            ? (Math.max(0, Math.min(4, Number(opts.usefulLines) || 0)) + Number(stage) / 3) * Number(opts.countedTarget)
            : usefulBenchmark(profile, perRoll, stage, opts.usefulLines))) + (Number(opts.benchDelta) || 0);
      const remaining = Math.max(0, rolls - currentRolls);
      if (stage < currentStage) {
        return { stage: stage, rolls: rolls, benchmark: benchmark, bestCase: null, remaining: 0, state: "past", reachable: null };
      }
      if (!opts.hasGear) {
        return { stage: stage, rolls: rolls, benchmark: benchmark, bestCase: null, remaining: remaining, state: "empty", reachable: null };
      }
      const bestCase = usefulScore + (opts.canGainUseful ? remaining * maxRollPoints : 0);
      const reachable = bestCase + 1e-9 >= benchmark;
      const state = stage === currentStage
        ? (reachable ? "met" : "below")
        : (reachable ? "reachable" : "unreachable");
      return { stage: stage, rolls: rolls, benchmark: benchmark, bestCase: bestCase, remaining: remaining, state: state, reachable: reachable };
    });
  }

  // ---------- Fribbels prio ----------
  // Replication of Fribbels' Substat Priority score (its priorityFilter.js):
  // each stat contributes (# of max rolls) x (user weight -1..3), summed per
  // piece and rounded; a build's prio is the sum of its 6 pieces' rounded
  // scores. Max-roll denominators are fixed (8/4/5/7) at both gear levels and
  // set bonuses never count. Flat ATK/HP/DEF (substats and mains) are
  // converted to %-of-base rolls using the target hero's base stats. The
  // enhancement view uses substats only (includeMain false); the Fribbels
  // roster view includes the main stat exactly like Fribbels does.
  const PRIO_KEYS = Object.freeze(["atk", "hp", "def", "spd", "cc", "cd", "eff", "er"]);
  const PRIO_DENOM = Object.freeze({ atk: 8, hp: 8, def: 8, spd: 4, cc: 5, cd: 7, eff: 8, er: 8 });
  const PRIO_FLAT_BASE = Object.freeze({ atk: "atk", hp: "hp", def: "def" });
  // Fribbels stat type names for mains / substats, keyed by prio key.
  const PRIO_PCT_TYPE = Object.freeze({
    atk: "AttackPercent", hp: "HealthPercent", def: "DefensePercent",
    eff: "EffectivenessPercent", er: "EffectResistancePercent",
    spd: "Speed", cc: "CriticalHitChancePercent", cd: "CriticalHitDamagePercent",
  });
  const PRIO_FLAT_TYPE = Object.freeze({ atk: "Attack", hp: "Health", def: "Defense" });
  // Fribbels optimizationRequest field per prio key.
  const PRIO_REQUEST_FIELD = Object.freeze({
    atk: "inputAtkPriority", hp: "inputHpPriority", def: "inputDefPriority",
    spd: "inputSpdPriority", cc: "inputCrPriority", cd: "inputCdPriority",
    eff: "inputEffPriority", er: "inputResPriority",
  });

  function normalizePrioWeight(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return 0;
    return Math.max(-1, Math.min(3, n));
  }

  // A unit's optional prio config: { weights: {key: -1..3}, base: {atk,hp,def},
  // predictReforges, sourceName }. Null when absent/incomplete (feature off),
  // so saves from before prio existed load unchanged.
  function normalizePrioConfig(raw) {
    if (!raw || typeof raw !== "object") return null;
    const base = raw.base && typeof raw.base === "object" ? raw.base : {};
    const baseOut = {};
    for (const key of ["atk", "hp", "def"]) {
      const n = Number(base[key]);
      if (!Number.isFinite(n) || n <= 0) return null;
      baseOut[key] = n;
    }
    const weights = {};
    const rawWeights = raw.weights && typeof raw.weights === "object" ? raw.weights : {};
    PRIO_KEYS.forEach(function (key) { weights[key] = normalizePrioWeight(rawWeights[key]); });
    return {
      weights: weights,
      base: baseOut,
      predictReforges: Boolean(raw.predictReforges),
      sourceName: typeof raw.sourceName === "string" && raw.sourceName.trim() ? raw.sourceName.trim() : null,
    };
  }

  // input: { pct: {atk,hp,def,eff,er,spd,cc,cd}, flat: {atk,hp,def},
  //          main: { type: FribbelsType, value } | null }
  // weights/base use app prio keys. options.includeMain adds the main stat.
  function computePrio(input, baseStats, weights, options) {
    const pct = (input && input.pct) || {};
    const flat = (input && input.flat) || {};
    const main = options && options.includeMain ? (input && input.main) || null : null;
    const mainPct = function (key) {
      return main && main.type === PRIO_PCT_TYPE[key] ? parseValue(main.value) : 0;
    };
    const mainFlat = function (key) {
      return main && main.type === PRIO_FLAT_TYPE[key] ? parseValue(main.value) : 0;
    };
    const rolls = {};
    PRIO_KEYS.forEach(function (key) {
      let value = parseValue(pct[key]) + mainPct(key);
      if (Object.prototype.hasOwnProperty.call(PRIO_FLAT_BASE, key)) {
        const base = Number(baseStats && baseStats[PRIO_FLAT_BASE[key]]);
        const flatTotal = parseValue(flat[key]) + mainFlat(key);
        if (Number.isFinite(base) && base > 0) value += (flatTotal / base) * 100;
      }
      rolls[key] = value / PRIO_DENOM[key];
    });
    const contributions = {};
    let score = 0;
    PRIO_KEYS.forEach(function (key) {
      contributions[key] = rolls[key] * normalizePrioWeight(weights && weights[key]);
      score += contributions[key];
    });
    return { rolls: rolls, contributions: contributions, score: score, priority: Math.round(score) };
  }

  // Prios input from a Fribbels-shaped item (augmented or reforged stats).
  function prioInputFromFribbelsItem(item, useReforged) {
    const stats = (useReforged ? item && item.reforgedStats : item && item.augmentedStats) || null;
    const pct = {};
    const flat = {};
    PRIO_KEYS.forEach(function (key) { pct[key] = 0; });
    FLAT_STAT_KEYS.forEach(function (key) { flat[key] = 0; });
    if (stats) {
      PRIO_KEYS.forEach(function (key) {
        const v = stats[PRIO_PCT_TYPE[key]];
        if (Number.isFinite(Number(v))) pct[key] = Number(v);
      });
      FLAT_STAT_KEYS.forEach(function (key) {
        const v = stats[PRIO_FLAT_TYPE[key]];
        if (Number.isFinite(Number(v))) flat[key] = Number(v);
      });
      return {
        pct: pct,
        flat: flat,
        main: { type: stats.mainType || (item.main && item.main.type) || "", value: stats.mainValue != null ? stats.mainValue : item.main && item.main.value },
      };
    }
    // Fallback: rebuild from main/substats arrays.
    if (item && item.main) {
      PRIO_KEYS.forEach(function (key) {
        (item.substats || []).forEach(function (sub) {
          if (sub.type === PRIO_PCT_TYPE[key]) pct[key] = Number(sub.value) || 0;
        });
      });
      FLAT_STAT_KEYS.forEach(function (key) {
        (item.substats || []).forEach(function (sub) {
          if (sub.type === PRIO_FLAT_TYPE[key]) flat[key] = Number(sub.value) || 0;
        });
      });
      return { pct: pct, flat: flat, main: { type: item.main.type, value: item.main.value } };
    }
    return { pct: pct, flat: flat, main: null };
  }

  // Prio config (weights + base) carried by a Fribbels hero record.
  function prioConfigFromFribbelsHero(hero) {
    const req = (hero && hero.optimizationRequest) || {};
    const weights = {};
    PRIO_KEYS.forEach(function (key) { weights[key] = normalizePrioWeight(req[PRIO_REQUEST_FIELD[key]]); });
    const baseStats = (hero && hero.baseStats) || {};
    const base = {
      atk: Number(req.atk != null ? req.atk : baseStats.atk),
      hp: Number(req.hp != null ? req.hp : baseStats.hp),
      def: Number(req.def != null ? req.def : baseStats.def),
    };
    if (!base.atk || !base.hp || !base.def) return null;
    return {
      weights: weights,
      base: base,
      predictReforges: Boolean(req.inputPredictReforges),
      sourceName: hero && hero.name ? String(hero.name) : null,
    };
  }

  // Fribbels-faithful build prio for one hero record: main stat included,
  // each piece rounded then summed (sets never count).
  function prioBuildForHero(hero) {
    const config = prioConfigFromFribbelsHero(hero);
    if (!config) return null;
    const equipment = (hero && hero.equipment) || {};
    const pieces = [];
    let total = 0;
    Object.keys(equipment).forEach(function (slot) {
      const item = equipment[slot];
      if (!item) return;
      const result = computePrio(prioInputFromFribbelsItem(item, config.predictReforges), config.base, config.weights, { includeMain: true });
      pieces.push({
        slot: slot,
        gear: item.gear || slot,
        set: item.set || "",
        mainType: item.main && item.main.type ? item.main.type : "",
        mainValue: item.main ? item.main.value : null,
        score: result.score,
        priority: result.priority,
        rolls: result.rolls,
        contributions: result.contributions,
        id: item.id != null ? String(item.id) : "",
      });
      total += result.priority;
    });
    return { config: config, pieces: pieces, total: total };
  }

  // Prios input from the gear being built in the Calculator (substats only).
  // Flat values: explicit override, else the slot's stored numeric total
  // when present, else the per-roll suggestion × roll count (legacy saves).
  function prioInputFromGear(profile, data, flatValues) {
    const pct = effectiveStats(data.stats, data.plusThree);
    const flat = { atk: 0, hp: 0, def: 0 };
    FLAT_STAT_KEYS.forEach(function (key) {
      const extra = flatValues && Number(flatValues[key]);
      if (Number.isFinite(extra) && extra > 0) {
        flat[key] = extra;
        return;
      }
      const slot = (data.slots || []).find(function (s) { return s.kind === "flat" && s.key === key; });
      if (slot) {
        const stored = slotTotalValue(slot);
        if (stored > 0) {
          flat[key] = stored;
          return;
        }
        const rolls = 1 + (Array.isArray(slot.rolls) ? slot.rolls.length : 0);
        flat[key] = fribbelsFlatSuggestion(profile.level, key, rolls);
      }
    });
    return { pct: pct, flat: flat, main: null };
  }

  // Best prio gain from one remaining enhancement roll, which must land on an
  // occupied substat line at maximum value (as in-game). Returns 0 when the
  // gear has no slots yet.
  function prioBestRollGain(profile, data, prioConfig) {
    if (!profile || !data || !prioConfig) return 0;
    let best = null;
    (data.slots || []).forEach(function (slot) {
      if (!slot.kind) return;
      let gain;
      if (slot.kind === "flat") {
        const perRoll = fribbelsFlatSuggestion(profile.level, slot.key, 1);
        gain = ((perRoll / prioConfig.base[slot.key]) * 100 / 8) * normalizePrioWeight(prioConfig.weights[slot.key]);
      } else {
        const stat = STATS.find(function (s) { return s.key === slot.key; });
        const range = stat && ROLL_RANGES[profile.key] && ROLL_RANGES[profile.key][stat.kind];
        if (!range) return;
        gain = (range.max / PRIO_DENOM[slot.key]) * normalizePrioWeight(prioConfig.weights[slot.key]);
      }
      if (best == null || gain > best) best = gain;
    });
    return best == null ? 0 : best;
  }

  // Live (subs-only) prio for the gear being built plus its best-case
  // projection to +15. current is a computePrio result for the same gear.
  function prioProjection(profile, data, prioConfig, current, displayStage) {
    const remaining = Math.max(0, totalRolls(profile) - rollsAt(profile, displayStage));
    const perRollGain = prioBestRollGain(profile, data, prioConfig);
    const projectedScore = current.score + remaining * perRollGain;
    return {
      remaining: remaining,
      perRollGain: perRollGain,
      projectedScore: projectedScore,
      projectedPriority: Math.round(projectedScore),
    };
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
  // (Legacy: scoring no longer gates on marks — see presentFlatKeys.)
  function countedFlatKeys(flats) {
    return FLAT_STAT_KEYS.filter(function (key) {
      return flatCategory(flats && flats[key]) !== "none";
    });
  }

  // Every present flat counts toward GS (Fribbels-faithful), in ATK/HP/DEF order.
  function presentFlatKeys(flats) {
    return FLAT_STAT_KEYS.filter(function (key) {
      return Boolean(flats && flats[key] && flats[key].present);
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
        normalized.push({ kind: "", key: "", value: "", rolls: [], category: "none", useful: false });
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
        value: raw.value == null ? "" : String(raw.value),
        rolls: rolls,
        category: flat ? normalizeFlatCategory(raw.category, raw.good) : "none",
        useful: Boolean(raw.useful),
      });
      if (flat) {
        // Numeric total (base + added roll values) when the slot carries
        // real values; legacy "flat" placeholder rolls parse to 0, which
        // leaves value null and scoring falls back to estimates.
        const total = parseValue(normalized[i].value) + rolls.reduce(function (sum, roll) {
          return sum + parseValue(roll);
        }, 0);
        flats[key] = { present: true, category: normalized[i].category, value: total > 0 ? total : null };
        flatRolls[key] = rolls.length;
      } else {
        stats[key] = normalized[i].value;
        plusThree[key] = rolls;
      }
    }
    return { stats: stats, plusThree: plusThree, flats: flats, flatRolls: flatRolls, slots: normalized };
  }

  // Flat ATK / HP / DEF score on Lv 85 Epic in this app (Lv 88 ignores
  // flats, as before; benchmarks are unchanged). Every present flat counts
  // at Fribbels' GS coefficients × its estimated value (suggested per-roll
  // value × roll count), regardless of the legacy Good/Fine/none category,
  // which no longer affects scoring. The Bench itself stays rolls × target.
  function flatRollCount(flatRolls, key) {
    const n = Number(flatRolls && flatRolls[key]);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function resolveFlatAdjustment(profile, flatCount, perRoll, flatRolls, flats) {
    if (!profile || profile.level !== 85) return 0;
    return presentFlatKeys(flats).reduce(function (sum, key) {
      return sum + countedFlatGsPoints(profile, key, flats, flatRolls);
    }, 0);
  }

  // One score component per present flat, in ATK / HP / DEF order.
  function flatAdjustmentParts(profile, flats, flatRolls, perRoll) {
    if (!profile || profile.level !== 85) return [];
    return presentFlatKeys(flats).map(function (key) {
      const added = flatRollCount(flatRolls, key);
      const detail = added
        ? "base roll + " + added + " added " + (added === 1 ? "roll" : "rolls")
        : "base roll";
      const points = countedFlatGsPoints(profile, key, flats, flatRolls);
      return {
        key: key,
        category: flatCategory(flats && flats[key]),
        good: false,
        label: FLAT_LABELS[key] + " " + detail,
        added: added,
        points: points,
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
      const benchmark = benchmarkForRolls(perRoll, rolls, target);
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
        points: countedFlatGsPoints(profile, key, flatValues, flatAdded),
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

    // A mod conversion that adds a flat adds that flat kind's base-roll GS
    // points (Fribbels coefficients), even when flats are already present.
    // The best absent kind wins (Def > Atk > Hp at Lv85 by per-roll points).
    // A plain flat -> flat reroll has no score gain and is skipped.
    let bestFlat = null;
    if (mode === "any") {
      let bestKind = emptyFlats[0] || null;
      emptyFlats.forEach(function (key) {
        if (bestKind == null || flatGsPerRoll(profile, key) > flatGsPerRoll(profile, bestKind)) bestKind = key;
      });
      sources.forEach(function (source) {
        if (source.isFlat || !bestKind) return;
        if (bestFlat) return;
        bestFlat = {
          sourceKey: source.key,
          sourceLabel: source.label,
          sourceValue: source.value,
          sourcePoints: source.points,
          targetKey: bestKind,
          targetLabel: FLAT_LABELS[bestKind],
          targetValue: 0,
          targetPoints: 0,
          scoreBonus: flatGsPerRoll(profile, bestKind),
          points: 0,
        };
      });
    }

    if (!bestScore && !bestFlat) return null;
    const primary = bestScore || bestFlat;
    return Object.assign({}, primary, {
      score: bestScore,
      flat: bestFlat,
      fine: null,
      scoreBonus: bestFlat ? bestFlat.scoreBonus : 0,
      eligibleKeys: sources.map(function (source) { return source.key; }),
    });
  }

  // The six conversion categories offered in the Mod gem tab. Each source
  // must still be at one base roll. A flat contributes the maximum points of
  // a percentage roll to the gear score, so conversions that add, remove or
  // mark a flat express that effect as a score delta.
  function modConversions(profile, stats, plusThree, flats, flatRolls, remainingRolls, perRoll) {
    if (!profile || profile.level !== 85) return [];
    const values = stats || {};
    const added = plusThree || {};
    const flatValues = flats || {};
    const flatAdded = flatRolls || {};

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
      return {
        key: key,
        label: FLAT_LABELS[key],
        category: flatCategory(flatValues[key]),
        points: countedFlatGsPoints(profile, key, flatValues, flatAdded),
        index: index,
      };
    });
    // Convert away the flat whose counted points are smallest, so the least
    // score is lost; ties keep ATK / HP / DEF order.
    flatSources.sort(function (a, b) { return a.points - b.points || a.index - b.index; });
    const removedBonus = flatSources.length ? flatSources[0].points : 0;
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

    // A scoring stat becomes a flat: the source's points disappear and the
    // new flat's base roll adds that kind's Fribbels GS points. The absent
    // kind with the most base-roll points wins (Def > Atk > Hp at Lv85).
    if (pctSources.length && absentFlats.length) {
      let source = pctSources[0];
      pctSources.forEach(function (stat) {
        if (stat.points < source.points) source = stat;
      });
      let targetFlat = absentFlats[0];
      absentFlats.forEach(function (f) {
        if (flatGsPerRoll(profile, f.key) > flatGsPerRoll(profile, targetFlat.key)) targetFlat = f;
      });
      const bonus = flatGsPerRoll(profile, targetFlat.key);
      out.push({
        key: "pctToFlat",
        label: "% → flat stat",
        sourceLabel: source.label,
        targetLabel: targetFlat.label,
        scoreDelta: bonus - source.points,
        benchDelta: 0,
        bestCaseBonus: 0,
        flatBonusAdded: bonus,
        detail: "Score +" + fmt(bonus) + " (flat added) · −" + fmt(source.points) + " pts",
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
      }
    }
    return out;
  }

  // Useful-scored counterpart of modConversions: the same six categories and
  // eligibility rules, but each conversion is chosen to maximise the change
  // in useful points (useful after - useful before on the affected lines),
  // which can differ from the raw-score best. Mode is honoured here: "same"
  // allows only same-stat conversions (reroll and flat->Fine), "any" allows
  // all categories, "off" allows none. Each result carries the projected
  // useful score and whether remaining rolls could still gain useful points
  // after that conversion. With absentTargetsUseful, absent stats/flats count
  // as useful targets (the Mod gem tab: a newly modded-in line can be marked
  // useful), while the current score still uses only the marked set.
  function usefulModConversions(profile, stats, plusThree, flats, flatRolls, remainingRolls, mode, usefulStats, absentTargetsUseful) {
    if (!profile || profile.level !== 85 || !mode || mode === "off") return [];
    let useful = normalizeUsefulStats(usefulStats);
    const values = stats || {};
    const flatValues = flats || {};
    const flatAdded = flatRolls || {};
    const currentUseful = computeUsefulScore(profile, values, plusThree, flatValues, flatAdded, useful).total;
    if (absentTargetsUseful) {
      const extended = useful.slice();
      STATS.forEach(function (stat) {
        const id = "pct:" + stat.key;
        if (Boolean(GREATER_MOD_MAX[stat.kind]) && parseValue(values[stat.key]) === 0 &&
            extended.indexOf(id) === -1) extended.push(id);
      });
      FLAT_STAT_KEYS.forEach(function (key) {
        const id = "flat:" + key;
        if (!(flatValues[key] && flatValues[key].present) && extended.indexOf(id) === -1) {
          extended.push(id);
        }
      });
      useful = extended;
    }

    const pctSources = STATS.filter(function (stat) {
      const rolls = Array.isArray((plusThree || {})[stat.key]) ? plusThree[stat.key] : [];
      return parseValue(values[stat.key]) > 0 && !rolls.length;
    }).map(function (stat) {
      const base = parseValue(values[stat.key]);
      const points = base * profile.weights[stat.key];
      return {
        key: stat.key, kind: stat.kind, label: stat.label + stat.suffix, base: base, points: points,
        usefulPoints: isUsefulStat(useful, "pct", stat.key) ? points : 0,
      };
    });
    const countedFlat = function (key) { return countedFlatGsPoints(profile, key, flatValues, flatAdded); };
    const flatSources = FLAT_STAT_KEYS.filter(function (key) {
      const flat = flatValues[key];
      const rolls = Number(flatAdded[key]);
      return Boolean(flat && flat.present) && !(Number.isFinite(rolls) && rolls > 0);
    }).map(function (key) {
      return {
        key: key, label: FLAT_LABELS[key], category: flatCategory(flatValues[key]),
        points: countedFlat(key),
        usefulPoints: isUsefulStat(useful, "flat", key) ? countedFlat(key) : 0,
      };
    });
    const emptyStats = STATS.filter(function (stat) {
      return Boolean(GREATER_MOD_MAX[stat.kind]) && parseValue(values[stat.key]) === 0;
    }).map(function (stat) {
      const points = GREATER_MOD_MAX[stat.kind] * profile.weights[stat.key];
      return {
        key: stat.key, kind: stat.kind, label: stat.label + stat.suffix, points: points,
        usefulPoints: isUsefulStat(useful, "pct", stat.key) ? points : 0,
      };
    });
    const absentFlats = FLAT_STAT_KEYS.filter(function (key) {
      return !(flatValues[key] && flatValues[key].present);
    });
    const existingCount =
      STATS.filter(function (stat) { return parseValue(values[stat.key]) > 0; }).length +
      FLAT_STAT_KEYS.filter(function (key) { return Boolean(flatValues[key] && flatValues[key].present); }).length;
    if (Number(remainingRolls) > 0 && existingCount < 2) return [];

    function slotsFrom(statsObj, flatsObj) {
      const slots = [];
      STATS.forEach(function (stat) {
        if (parseValue(statsObj[stat.key]) > 0) slots.push({ kind: "pct", key: stat.key, rolls: [] });
      });
      FLAT_STAT_KEYS.forEach(function (key) {
        const flat = flatsObj[key];
        if (flat && flat.present) slots.push({ kind: "flat", key: key, rolls: [], category: flatCategory(flat) });
      });
      return slots;
    }

    function finish(conv, mutate) {
      const modStats = Object.assign({}, values);
      const modFlats = {};
      FLAT_STAT_KEYS.forEach(function (key) { modFlats[key] = Object.assign({}, flatValues[key] || {}); });
      mutate(modStats, modFlats);
      const afterSlots = slotsFrom(modStats, modFlats);
      conv.canGainAfter = canGainUseful(profile, afterSlots, useful);
      conv.usefulLinesAfter = usefulLineCount(afterSlots, useful);
      conv.countedTarget = countedTargetPerRoll(profile, afterSlots.filter(function (s) {
        return isUsefulStat(useful, s.kind, s.key);
      }));
      conv.projectedUsefulScore = currentUseful + conv.usefulDelta;
      return conv;
    }

    const isAny = mode === "any";
    const out = [];

    // Flat -> % (Any only): best useful delta over source x empty target.
    if (isAny && flatSources.length && emptyStats.length) {
      let best = null;
      flatSources.forEach(function (source) {
        emptyStats.forEach(function (target) {
          const usefulDelta = target.usefulPoints - source.usefulPoints;
          const rawDelta = target.points - source.points;
          if (!best || usefulDelta > best.usefulDelta + 1e-9 ||
              (Math.abs(usefulDelta - best.usefulDelta) <= 1e-9 && rawDelta > best.rawDelta + 1e-9)) {
            best = { source: source, target: target, usefulDelta: usefulDelta, rawDelta: rawDelta };
          }
        });
      });
      out.push(finish({
        key: "flatToPct", label: "Flat stat \u2192 %",
        sourceLabel: best.source.label, targetLabel: best.target.label,
        usefulDelta: best.usefulDelta,
        detail: "Useful " + (best.usefulDelta >= 0 ? "+" : "") + fmt(best.usefulDelta) + " pts (" + best.source.label + " \u2192 " + best.target.label + ")",
      }, function (modStats, modFlats) {
        modFlats[best.source.key].present = false;
        modStats[best.target.key] = "1";
      }));
    }

    // % -> flat (Any only): a useful absent flat is preferred as the target
    // (highest base-roll points among preferred kinds); the source losing
    // the fewest useful points wins.
    if (isAny && pctSources.length && absentFlats.length) {
      const usefulFlats = absentFlats.filter(function (key) { return isUsefulStat(useful, "flat", key); });
      const candidates = usefulFlats.length ? usefulFlats : absentFlats;
      let targetFlat = candidates[0];
      candidates.forEach(function (key) {
        if (flatGsPerRoll(profile, key) > flatGsPerRoll(profile, targetFlat)) targetFlat = key;
      });
      let bestSource = pctSources[0];
      pctSources.forEach(function (source) {
        if (source.usefulPoints < bestSource.usefulPoints - 1e-9 ||
            (Math.abs(source.usefulPoints - bestSource.usefulPoints) <= 1e-9 && source.points < bestSource.points - 1e-9)) {
          bestSource = source;
        }
      });
      const usefulDelta = (isUsefulStat(useful, "flat", targetFlat) ? flatGsPerRoll(profile, targetFlat) : 0) - bestSource.usefulPoints;
      out.push(finish({
        key: "pctToFlat", label: "% \u2192 flat stat",
        sourceLabel: bestSource.label, targetLabel: FLAT_LABELS[targetFlat],
        usefulDelta: usefulDelta,
        detail: "Useful " + (usefulDelta >= 0 ? "+" : "") + fmt(usefulDelta) + " pts (" + bestSource.label + " \u2192 " + FLAT_LABELS[targetFlat] + ")",
      }, function (modStats, modFlats) {
        delete modStats[bestSource.key];
        modFlats[targetFlat] = { present: true };
      }));
    }

    // % -> % (same-stat reroll in Same mode; any empty target in Any mode).
    let bestSameType = null;
    if (pctSources.length) {
      pctSources.forEach(function (source) {
        const selfTarget = {
          key: source.key,
          label: source.label,
          points: Math.max(source.base, GREATER_MOD_MAX[source.kind]) * profile.weights[source.key],
        };
        selfTarget.usefulPoints = isUsefulStat(useful, "pct", source.key) ? selfTarget.points : 0;
        const candidates = [selfTarget].concat(
          isAny ? emptyStats.filter(function (t) { return t.key !== source.key; }) : []
        );
        candidates.forEach(function (target) {
          const usefulDelta = target.usefulPoints - source.usefulPoints;
          const rawDelta = target.points - source.points;
          if (!bestSameType || usefulDelta > bestSameType.usefulDelta + 1e-9 ||
              (Math.abs(usefulDelta - bestSameType.usefulDelta) <= 1e-9 && rawDelta > bestSameType.rawDelta + 1e-9)) {
            bestSameType = {
              source: source, target: target, usefulDelta: usefulDelta, rawDelta: rawDelta,
              sameKey: target.key === source.key,
            };
          }
        });
      });
      if (bestSameType && bestSameType.usefulDelta > 1e-9) {
        const b = bestSameType;
        out.push(finish({
          key: "sameType", label: "% \u2192 %",
          sourceLabel: b.source.label, targetLabel: b.target.label,
          usefulDelta: b.usefulDelta,
          detail: "Useful +" + fmt(b.usefulDelta) + " pts (" + b.source.label + " \u2192 " + b.target.label + ")",
        }, function (modStats) {
          if (!b.sameKey) { delete modStats[b.source.key]; modStats[b.target.key] = "1"; }
        }));
      }
    }
    return out;
  }

  // Overall best useful conversion across categories (highest useful
  // delta), or null when no conversion is possible in the given mode.
  function bestUsefulModConversion(profile, stats, plusThree, flats, flatRolls, remainingRolls, mode, usefulStats, absentTargetsUseful) {
    const conversions = usefulModConversions(profile, stats, plusThree, flats, flatRolls, remainingRolls, mode, usefulStats, absentTargetsUseful);
    if (!conversions.length) return null;
    return conversions.reduce(function (best, conv) {
      return !best || conv.usefulDelta > best.usefulDelta + 1e-9 ? conv : best;
    }, null);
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
      const benchmark = benchmarkForRolls(perRoll, rolls, target) + benchDelta;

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

  // ---------- Fribbels sync ----------
  // Converts a Calculator gear snapshot into a Fribbels optimizer item for
  // fribbels_data.json. Fribbels' loader (loadSavedData + ItemAugmenter)
  // recomputes augmented/reforged stats and allowedMods from main+substats,
  // so those are mirrored here only to keep the file internally consistent.
  // It also zeroes the level of a +15 gear with fewer than 4 substats, so
  // sync requires exactly four occupied slots.

  const FRIBBELS_GEAR_SLOTS = Object.freeze(["Weapon", "Helmet", "Armor", "Necklace", "Ring", "Boots"]);

  const FRIBBELS_SETS = Object.freeze([
    "CounterSet", "CriticalSet", "DefenseSet", "DestructionSet", "FervorSet",
    "HealthSet", "HitSet", "ImmunitySet", "LifestealSet", "PenetrationSet",
    "ProtectionSet", "PursuitSet", "ResistSet", "ReversalSet", "RiposteSet",
    "SpeedSet", "TorrentSet", "WarfareSet", "WeakeningSet",
  ]);

  const FRIBBELS_MAIN_TYPES_BY_GEAR = Object.freeze({
    Weapon: Object.freeze(["Attack"]),
    Helmet: Object.freeze(["Health"]),
    Armor: Object.freeze(["Defense"]),
    Necklace: Object.freeze([
      "AttackPercent", "HealthPercent", "DefensePercent",
      "CriticalHitChancePercent", "CriticalHitDamagePercent",
      "Attack", "Health", "Defense",
    ]),
    Ring: Object.freeze([
      "AttackPercent", "HealthPercent", "DefensePercent",
      "EffectivenessPercent", "EffectResistancePercent",
      "Attack", "Health", "Defense",
    ]),
    Boots: Object.freeze([
      "AttackPercent", "HealthPercent", "DefensePercent", "Speed",
      "Attack", "Health", "Defense",
    ]),
  });

  // Canonical main-stat values by gear level (in-game fixed values).
  const FRIBBELS_MAIN_VALUES = Object.freeze({
    85: Object.freeze({
      Attack: 500, Health: 2700, Defense: 300, Speed: 40,
      AttackPercent: 60, HealthPercent: 60, DefensePercent: 60,
      EffectivenessPercent: 60, EffectResistancePercent: 60,
      CriticalHitChancePercent: 55, CriticalHitDamagePercent: 65,
    }),
    88: Object.freeze({
      Attack: 515, Health: 2765, Defense: 310, Speed: 45,
      AttackPercent: 65, HealthPercent: 65, DefensePercent: 65,
      EffectivenessPercent: 65, EffectResistancePercent: 65,
      CriticalHitChancePercent: 60, CriticalHitDamagePercent: 70,
    }),
  });

  // Suggested per-roll flat values (medians from a real Fribbels export);
  // used to prefill the sync modal's flat inputs and as the fallback
  // estimate for flat slots that carry no numeric values (legacy saves).
  const FRIBBELS_FLAT_SUGGESTED_PER_ROLL = Object.freeze({
    85: Object.freeze({ atk: 40, hp: 180, def: 30 }),
    88: Object.freeze({ atk: 34, hp: 218, def: 30 }),
  });

  // In-game flat roll value ranges (from Fribbels' reforge generation
  // tables: base × modifier, ceil/floor to integers). Used for the flat
  // base-roll / added-roll dropdowns; custom typing is still allowed.
  const FLAT_ROLL_RANGES = Object.freeze({
    85: Object.freeze({
      atk: Object.freeze({ min: 34, max: 46 }),
      def: Object.freeze({ min: 28, max: 35 }),
      hp: Object.freeze({ min: 158, max: 202 }),
    }),
    88: Object.freeze({
      atk: Object.freeze({ min: 38, max: 53 }),
      def: Object.freeze({ min: 32, max: 40 }),
      hp: Object.freeze({ min: 179, max: 229 }),
    }),
  });

  function flatRollOptions(profile, key) {
    const byLevel = profile && FLAT_ROLL_RANGES[profile.level];
    const range = byLevel && byLevel[key];
    if (!range) return [];
    const out = [];
    for (let v = range.min; v <= range.max; v += 1) out.push(v);
    return out;
  }

  // Fribbels GS flat coefficients (ItemDb.calculateWss): GS points per flat
  // point, as exact fractions of its decimal literals
  // (Atk 3.46/39, Def 4.99/31, Hp 3.09/174).
  const FRIBBELS_FLAT_GS_COEFF = Object.freeze({
    atk: 173 / 1950,
    def: 499 / 3100,
    hp: 103 / 5800,
  });

  // Estimated GS points of one flat roll of the given kind at this level:
  // suggested per-roll value × Fribbels coefficient. Lv85: Atk ≈3.55,
  // Def ≈4.83, Hp ≈3.20. Returns 0 outside the Lv85 flat gate (see
  // flatGsGate) — callers decide level handling; this helper is level-aware
  // only through the suggestion table.
  function flatGsPerRoll(profile, key) {
    if (!profile || !FRIBBELS_FLAT_GS_COEFF[key]) return 0;
    return fribbelsFlatSuggestion(profile.level, key, 1) * FRIBBELS_FLAT_GS_COEFF[key];
  }

  // Exact GS points for a known flat total value (entered roll values).
  function flatGsPointsForValue(key, totalValue) {
    const coeff = FRIBBELS_FLAT_GS_COEFF[key];
    return coeff ? coeff * parseValue(totalValue) : 0;
  }

  // Counted flat points for one kind: exact from the stored numeric total
  // when present (flats[key].value, set by deriveFromSlots), else the
  // per-roll estimate × roll count (legacy saves without values).
  function countedFlatGsPoints(profile, key, flats, flatRolls) {
    const entry = flats && flats[key];
    if (entry && Number.isFinite(Number(entry.value)) && Number(entry.value) > 0) {
      return flatGsPointsForValue(key, entry.value);
    }
    return (1 + flatRollCount(flatRolls, key)) * flatGsPerRoll(profile, key);
  }

  const FRIBBELS_STAT_TYPE = Object.freeze({
    atk: "AttackPercent", hp: "HealthPercent", def: "DefensePercent",
    eff: "EffectivenessPercent", er: "EffectResistancePercent", spd: "Speed",
    cc: "CriticalHitChancePercent", cd: "CriticalHitDamagePercent",
  });

  const FRIBBELS_FLAT_TYPE = Object.freeze({ atk: "Attack", hp: "Health", def: "Defense" });

  function fribbelsMainValue(level, mainType) {
    const byLevel = FRIBBELS_MAIN_VALUES[Number(level)];
    const value = byLevel ? Number(byLevel[mainType]) : 0;
    return Number.isFinite(value) ? value : 0;
  }

  function fribbelsFlatSuggestion(level, key, rolls) {
    const byLevel = FRIBBELS_FLAT_SUGGESTED_PER_ROLL[Number(level)];
    const perRoll = byLevel ? Number(byLevel[key]) : 0;
    const count = Math.max(1, Math.floor(Number(rolls)) || 1);
    return Number.isFinite(perRoll) && perRoll > 0 ? perRoll * count : 0;
  }

  function fribbelsClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function fribbelsHeroReferencedIds(heroes) {
    const ids = Object.create(null);
    (Array.isArray(heroes) ? heroes : []).forEach(function (hero) {
      const equipment = (hero && hero.equipment) || {};
      Object.keys(equipment).forEach(function (slot) {
        const gear = equipment[slot];
        if (gear && gear.id) ids[String(gear.id)] = true;
      });
    });
    return ids;
  }

  // Clone an existing item from the Fribbels file as the template for a new
  // one, so every key and type matches what Fribbels itself produces.
  function fribbelsTemplateFor(items, gear, level) {
    if (!Array.isArray(items)) return null;
    const isUnequipped = function (item) { return Boolean(item && !item.equippedById); };
    const template =
      items.find(function (i) { return i.gear === gear && Number(i.level) === Number(level) && i.rank === "Epic" && isUnequipped(i); }) ||
      items.find(function (i) { return i.gear === gear && Number(i.level) === Number(level) && i.rank === "Epic"; }) ||
      items.find(function (i) { return i.gear === gear && isUnequipped(i); }) ||
      items.find(function (i) { return i.gear === gear; }) ||
      items[0] ||
      null;
    return template ? fribbelsClone(template) : null;
  }

  function fribbelsBaseItem() {
    return {
      gear: "Weapon", rank: "Epic", set: "SpeedSet", enhance: 15, level: 85,
      main: { type: "Attack", value: 500 }, substats: [], name: "Unknown",
      augmentedStats: {}, reforgedStats: {},
      id: "", ingameId: "", ingameEquippedId: "",
      equippedById: null, equippedByName: null,
      locked: false, disableMods: false, reforgeable: 0, upgradeable: 0,
      convertable: 0, alreadyEquipped: 0, priority: 0,
      wss: 0, reforgedWss: 0, dpsWss: 0, supportWss: 0, combatWss: 0,
      duplicateId: "", allowedMods: "",
    };
  }

  // Mirrors Fribbels' ItemAugmenter.augmentStats/augmentReforgeStats for a
  // non-reforgeable +15 item (Fribbels recomputes on load either way).
  const FRIBBELS_AUGMENT_KEYS = [
    "AttackPercent", "HealthPercent", "DefensePercent", "Attack", "Health",
    "Defense", "Speed", "CriticalHitChancePercent", "CriticalHitDamagePercent",
    "EffectivenessPercent", "EffectResistancePercent",
  ];

  function fribbelsZeroStats() {
    const out = {};
    FRIBBELS_AUGMENT_KEYS.forEach(function (key) { out[key] = 0; });
    return out;
  }

  function fribbelsAugment(item) {
    const augmented = fribbelsZeroStats();
    augmented.mainType = item.main.type;
    augmented.mainValue = item.main.value;
    let allowedMods = [
      "Attack", "AttackPercent", "Defense", "DefensePercent", "Health",
      "HealthPercent", "Speed", "CriticalHitChancePercent",
      "CriticalHitDamagePercent", "EffectivenessPercent", "EffectResistancePercent",
    ];
    allowedMods.splice(allowedMods.indexOf(item.main.type), 1);
    item.substats.forEach(function (subStat) {
      augmented[subStat.type] = subStat.value;
      if (!subStat.modified) allowedMods.splice(allowedMods.indexOf(subStat.type), 1);
    });
    if (item.gear === "Weapon") {
      allowedMods.splice(allowedMods.indexOf("Defense"), 1);
      allowedMods.splice(allowedMods.indexOf("DefensePercent"), 1);
    }
    if (item.gear === "Armor") {
      allowedMods.splice(allowedMods.indexOf("Attack"), 1);
      allowedMods.splice(allowedMods.indexOf("AttackPercent"), 1);
    }
    item.augmentedStats = augmented;
    item.allowedMods = "|" + allowedMods.join("|") + "|";

    const reforged = fribbelsZeroStats();
    reforged.mainType = item.main.type;
    reforged.mainValue = item.main.value;
    item.substats.forEach(function (subStat) { reforged[subStat.type] = subStat.value; });
    item.reforgedStats = reforged;
    item.reforgeable = 0;
    item.upgradeable = item.enhance < 15 ? 1 : 0;
    return item;
  }

  function slotTotalValue(slot) {
    const rolls = Array.isArray(slot.rolls) ? slot.rolls : [];
    return parseValue(slot.value) + rolls.reduce(function (sum, roll) {
      return sum + parseValue(roll);
    }, 0);
  }

  // Fribbels roll counts (base roll + enhancement rolls) per slot. A gear
  // rolled up through the enhancement-roll panel already sums to 9 at +15;
  // a gear built by setting +15 and typing totals has unrecorded rolls, so
  // the missing ones are allocated where the total value can still be split
  // into in-range single rolls. Totals (and thus scores) never change.
  function allocateFribbelsRolls(slots, profile) {
    const entries = [];
    slots.forEach(function (slot, index) {
      if (!slot.kind) return;
      entries.push({
        index: index,
        slot: slot,
        rolls: 1 + (Array.isArray(slot.rolls) ? slot.rolls.length : 0),
        total: slot.kind === "flat" ? 0 : slotTotalValue(slot),
      });
    });
    let remaining = totalRolls(profile) -
      entries.reduce(function (sum, entry) { return sum + entry.rolls; }, 0);
    if (remaining < 0) {
      throw new Error("This gear has more rolls than a +15 piece can have; remove some enhancement rolls before syncing.");
    }
    const hadMissingRolls = remaining > 0;
    // Feasible final roll-count range per stat: the total must be splittable
    // into in-range single rolls. A count on the way up may be infeasible
    // (e.g. 30 over 2 rolls), so look at the whole range, not one step.
    entries.forEach(function (entry) {
      if (entry.slot.kind === "flat") {
        entry.minRolls = 1;
        entry.maxRolls = Infinity;
        return;
      }
      const stat = STATS.find(function (s) { return s.key === entry.slot.key; });
      const range = stat && ROLL_RANGES[profile.key] && ROLL_RANGES[profile.key][stat.kind];
      entry.minRolls = range ? Math.ceil(entry.total / range.max) : entry.rolls;
      entry.maxRolls = range ? Math.floor(entry.total / range.min) : entry.rolls;
    });
    while (remaining > 0) {
      // Stats still below their feasible minimum must grow first; then
      // percentage stats by average roll value, then flats, in slot order.
      const ordered = entries.slice().sort(function (a, b) {
        const mustGrow = function (e) { return e.rolls < e.minRolls ? 0 : 1; };
        if (mustGrow(a) !== mustGrow(b)) return mustGrow(a) - mustGrow(b);
        const rank = function (e) { return e.slot.kind === "flat" ? 1 : 0; };
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        const avg = function (e) { return e.rolls ? e.total / e.rolls : 0; };
        if (avg(a) !== avg(b)) return avg(b) - avg(a);
        return a.index - b.index;
      });
      const target = ordered.find(function (entry) { return entry.rolls < entry.maxRolls; });
      if (!target) {
        throw new Error("Cannot tell how the unrecorded enhancement rolls are distributed on this gear. Add the rolls with the Add enhancement roll box (instead of only setting +15), then sync again.");
      }
      target.rolls += 1;
      remaining -= 1;
    }
    // Only gears with unrecorded rolls needed the allocation above; a gear
    // whose rolls are fully recorded keeps its totals even if a value sits
    // outside the usual single-roll ranges (e.g. a gemmed 2% Crit Chance).
    const infeasible = hadMissingRolls && entries.some(function (entry) {
      return entry.slot.kind !== "flat" &&
        (entry.rolls < entry.minRolls || entry.rolls > entry.maxRolls);
    });
    if (infeasible) {
      throw new Error("Cannot tell how the unrecorded enhancement rolls are distributed on this gear. Add the rolls with the Add enhancement roll box (instead of only setting +15), then sync again.");
    }
    const out = {};
    entries.forEach(function (entry) { out[entry.index] = entry.rolls; });
    return out;
  }

  function fribbelsNewId(items) {
    const taken = Object.create(null);
    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (item && item.id) taken[String(item.id)] = true;
    });
    let id = "";
    do {
      id = "e7gearsheet-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
    } while (taken[id]);
    return id;
  }

  // snapshot: {level, stage, slots} as stored in the app state.
  // meta: {gear, set, mainType}. options: {flatValues, items, template, id,
  // mainValue}. Throws Error with a user-facing message on invalid input.
  function toFribbelsItem(snapshot, meta, options) {
    const opts = options || {};
    if (!snapshot || typeof snapshot !== "object") {
      throw new Error("No gear to sync.");
    }
    const profile = getProfile(snapshot.level, snapshot.rarity);
    if (!profile) {
      throw new Error("Fribbels sync supports Lv 85/88 Epic gear only.");
    }
    // Heroic pieces carry 3 substats; Fribbels' loader flags +12 gear with
    // fewer than 4 substats (display level 0), but the piece and its stats
    // still sync and store normally — see README note.
    const gearName = meta && meta.gear;
    if (FRIBBELS_GEAR_SLOTS.indexOf(gearName) === -1) {
      throw new Error("Pick a gear slot (Weapon, Helmet, Armor, Necklace, Ring, Boots).");
    }
    const setName = meta && meta.set;
    if (FRIBBELS_SETS.indexOf(setName) === -1) {
      throw new Error("Pick one of the known gear sets.");
    }
    const mainType = meta && meta.mainType;
    if (FRIBBELS_MAIN_TYPES_BY_GEAR[gearName].indexOf(mainType) === -1) {
      throw new Error("That main stat cannot appear on a " + gearName + ".");
    }

    const derived = deriveFromSlots(snapshot.slots);
    // A flat main cannot share its stat with a flat substat on the same
    // piece (the game never rolls that combination, and Fribbels' prio
    // would count both). Percent mains are unaffected.
    const flatMainKey = FLAT_STAT_KEYS.find(function (key) { return FRIBBELS_FLAT_TYPE[key] === mainType; }) || null;
    if (flatMainKey && derived.slots.some(function (slot) { return slot.kind === "flat" && slot.key === flatMainKey; })) {
      throw new Error("Flat " + flatMainKey.toUpperCase() + " main cannot be combined with a Flat " + flatMainKey.toUpperCase() + " substat on the same gear.");
    }
    const occupied = derived.slots.filter(function (slot) { return Boolean(slot.kind); });
    if (occupied.length !== profile.baseRolls) {
      throw new Error("Fribbels sync needs exactly " + profile.baseRolls + " substats for " + profile.label + " — it discards +15 gear with fewer. This gear has " + occupied.length + ".");
    }
    const addedRolls = derived.slots.reduce(function (sum, slot) {
      return sum + (Array.isArray(slot.rolls) ? slot.rolls.length : 0);
    }, 0);
    if (effectiveStage(snapshot.stage || 0, addedRolls) !== 15) {
      throw new Error("Fribbels sync is available at +15 only.");
    }
    const rollCounts = allocateFribbelsRolls(derived.slots, profile);
    const flatValues = opts.flatValues || {};

    const substats = [];
    derived.slots.forEach(function (slot, index) {
      if (!slot.kind) return;
      if (slot.kind === "flat") {
        const value = Number(flatValues[slot.key]) || slotTotalValue(slot);
        if (!Number.isFinite(value) || value <= 0) {
          throw new Error("Enter the total value of " + FLAT_LABELS[slot.key] + ".");
        }
        substats.push({
          type: FRIBBELS_FLAT_TYPE[slot.key],
          value: Math.round(value),
          rolls: rollCounts[index],
          modified: false,
        });
      } else {
        const total = slotTotalValue(slot);
        if (total <= 0) {
          throw new Error("Every percentage substat needs a value before syncing.");
        }
        substats.push({
          type: FRIBBELS_STAT_TYPE[slot.key],
          value: total,
          rolls: rollCounts[index],
          modified: false,
        });
      }
    });

    const items = Array.isArray(opts.items) ? opts.items : [];
    const item = opts.template
      ? fribbelsClone(opts.template)
      : (fribbelsTemplateFor(items, gearName, profile.level) || fribbelsBaseItem());
    delete item.op;

    const mainValue = opts.mainValue != null && Number(opts.mainValue) > 0
      ? Number(opts.mainValue)
      : fribbelsMainValue(profile.level, mainType);

    item.gear = gearName;
    item.rank = profile.rarity || "Epic";
    item.set = setName;
    item.enhance = 15;
    item.level = profile.level;
    item.main = { type: mainType, value: mainValue };
    item.substats = substats;
    item.name = "Unknown";
    const id = opts.id ? String(opts.id) : fribbelsNewId(items);
    item.id = id;
    item.ingameId = id;
    item.ingameEquippedId = "";
    item.equippedById = null;
    item.equippedByName = null;
    item.alreadyEquipped = 0;
    item.duplicateId = "";
    item.locked = false;
    item.priority = 0;
    item.wss = 0;
    item.reforgedWss = 0;
    item.dpsWss = 0;
    item.supportWss = 0;
    item.combatWss = 0;
    return fribbelsAugment(item);
  }

  // Returns a new {heroes, items} with newItem merged in and, when safe, the
  // previously synced item removed. Heroes are returned untouched; a piece
  // referenced by a hero's equipment is never replaced or removed.
  function mergeFribbelsData(data, newItem, previousId) {
    if (!data || !Array.isArray(data.heroes) || !Array.isArray(data.items)) {
      throw new Error("Invalid Fribbels data: expected an object with heroes and items arrays.");
    }
    if (!newItem || !newItem.id) {
      throw new Error("The synced gear has no id.");
    }
    const referenced = fribbelsHeroReferencedIds(data.heroes);
    const items = data.items.slice();
    let replaced = false;
    let removedPrevious = false;
    const index = items.findIndex(function (item) { return item && String(item.id) === String(newItem.id); });
    if (index !== -1) {
      if (referenced[String(newItem.id)]) {
        throw new Error("That gear is already equipped on a hero in the Fribbels file; refusing to overwrite it.");
      }
      items[index] = newItem;
      replaced = true;
    } else {
      if (previousId && String(previousId) !== String(newItem.id) && !referenced[String(previousId)]) {
        const prevIndex = items.findIndex(function (item) {
          return item && String(item.id) === String(previousId);
        });
        if (prevIndex !== -1) {
          items.splice(prevIndex, 1);
          removedPrevious = true;
        }
      }
      items.push(newItem);
    }
    return {
      data: { heroes: data.heroes, items: items },
      replaced: replaced,
      removedPrevious: removedPrevious,
    };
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
    presentFlatKeys: presentFlatKeys,
    flatGsPerRoll: flatGsPerRoll,
    flatGsPointsForValue: flatGsPointsForValue,
    flatRollOptions: flatRollOptions,
    normalizeFlats: normalizeFlats,
    normalizeFlatRolls: normalizeFlatRolls,
    countFlatRolls: countFlatRolls,
    deriveFromSlots: deriveFromSlots,
    resolveFlatAdjustment: resolveFlatAdjustment,
    flatAdjustmentParts: flatAdjustmentParts,
    substatOverflow: substatOverflow,
    bestGreaterModGain: bestGreaterModGain,
    modConversions: modConversions,
    usefulModConversions: usefulModConversions,
    bestUsefulModConversion: bestUsefulModConversion,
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
    parsePerRollValue: parsePerRollValue,
    parsePerRollFraction: parsePerRollFraction,
    canonicalPerRoll: canonicalPerRoll,
    scalePerRollBy: scalePerRollBy,
    derivedEpic88PerRoll: derivedEpic88PerRoll,
    epic85PerRollFromEpic88: epic85PerRollFromEpic88,
    formatPerRollInput: formatPerRollInput,
    DEFAULT_TARGET_PROFILE_ID: DEFAULT_TARGET_PROFILE_ID,
    defaultTargetProfiles: defaultTargetProfiles,
    normalizeTargetProfiles: normalizeTargetProfiles,
    getTargetProfile: getTargetProfile,
    canDeleteTargetProfile: canDeleteTargetProfile,
    normalizeUsefulStats: normalizeUsefulStats,
    normalizeUnits: normalizeUnits,
    getUnit: getUnit,
    PRIO_KEYS: PRIO_KEYS,
    PRIO_DENOM: PRIO_DENOM,
    normalizePrioConfig: normalizePrioConfig,
    normalizePrioWeight: normalizePrioWeight,
    computePrio: computePrio,
    prioInputFromFribbelsItem: prioInputFromFribbelsItem,
    prioConfigFromFribbelsHero: prioConfigFromFribbelsHero,
    prioBuildForHero: prioBuildForHero,
    prioInputFromGear: prioInputFromGear,
    prioBestRollGain: prioBestRollGain,
    prioProjection: prioProjection,
    isUsefulStat: isUsefulStat,
    computeUsefulScore: computeUsefulScore,
    markedUsefulStats: markedUsefulStats,
    usefulLineCount: usefulLineCount,
    countedUsefulRolls: countedUsefulRolls,
    canGainUseful: canGainUseful,
    expectedUsefulRolls: expectedUsefulRolls,
    expectedUsefulGs: expectedUsefulGs,
    buildUsefulReachability: buildUsefulReachability,
    usefulBenchmark: usefulBenchmark,
    countedTargetPerRoll: countedTargetPerRoll,
    countedTargetBreakdown: countedTargetBreakdown,
    countedReforgeGainPerRoll: countedReforgeGainPerRoll,
    lv88FlatMainPenalty: lv88FlatMainPenalty,
    round2: round2,
    fmt: fmt,
    weightLabel: weightLabel,
    formatStage: formatStage,
    FRIBBELS_GEAR_SLOTS: FRIBBELS_GEAR_SLOTS,
    FRIBBELS_SETS: FRIBBELS_SETS,
    FRIBBELS_MAIN_TYPES_BY_GEAR: FRIBBELS_MAIN_TYPES_BY_GEAR,
    fribbelsMainValue: fribbelsMainValue,
    fribbelsFlatSuggestion: fribbelsFlatSuggestion,
    fribbelsHeroReferencedIds: fribbelsHeroReferencedIds,
    fribbelsTemplateFor: fribbelsTemplateFor,
    toFribbelsItem: toFribbelsItem,
    mergeFribbelsData: mergeFribbelsData,
  };
});
