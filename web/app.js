(function () {
  "use strict";

  const {
    STAGES,
    STATS,
    PROFILES,
    getProfile,
    rollsAt,
    totalRolls,
    computeScore,
    rollOptions,
    effectiveStats,
    countPlusThree,
    effectiveStage,
    parseValue,
    buildBenchmarkTable,
    buildReachability,
    bestGreaterModGain,
    FLAT_STAT_KEYS,
    FLAT_LABELS,
    countPresentFlats,
    countGoodFlats,
    normalizeFlats,
    normalizeFlatRolls,
    countFlatRolls,
    resolveFlatAdjustment,
    flatAdjustmentParts,
    substatOverflow,
    fmt,
    formatStage,
  } = window.E7Calc;

  const STORAGE_KEY = "e7-gear-sheet-v1";

  const state = {
    level: 85,
    perRoll: Object.fromEntries(
      Object.values(PROFILES).map(function (profile) {
        return [profile.key, profile.perRoll];
      })
    ),
    stage: 0,
    flats: normalizeFlats(),
    flatRolls: normalizeFlatRolls(),
    stats: Object.fromEntries(STATS.map((stat) => [stat.key, ""])),
    plusThree: Object.fromEntries(STATS.map((stat) => [stat.key, []])),
    baseOrder: [],
    theme: "dark",
    view: "calculator",
    modGemMode: "any",
  };

  const els = {
    saveStatus: document.getElementById("save-status"),
    themeToggle: document.getElementById("theme-toggle"),
    clearStats: document.getElementById("clear-stats"),
    formulaText: document.getElementById("formula-text"),
    profileChip: document.getElementById("profile-chip"),
    levelControl: document.getElementById("level-control"),
    targetPerRoll: document.getElementById("target-per-roll"),
    flatControl: document.getElementById("flat-control"),
    flatSummary: document.getElementById("flat-summary"),
    flatError: document.getElementById("flat-error"),
    flatNote: document.getElementById("flat-note"),
    enhanceControl: document.getElementById("enhance-control"),
    rollCount: document.getElementById("roll-count"),
    statRows: document.getElementById("stat-rows"),
    totalScore: document.getElementById("total-score"),
    reachRows: document.getElementById("reach-rows"),
    reachNote: document.getElementById("reach-note"),
    modGemControl: document.getElementById("mod-gem-control"),
    modGemLive: document.getElementById("mod-gem-live"),
    modPlan: document.getElementById("mod-plan"),
    benchGrid: document.getElementById("bench-grid"),
    rollTarget: document.getElementById("roll-target"),
    rollValueLabel: document.getElementById("roll-value-label"),
    rollValue: document.getElementById("roll-value"),
    addRoll: document.getElementById("add-roll"),
    tallyCount: document.getElementById("tally-count"),
    tallyStage: document.getElementById("tally-stage"),
    tallyRolls: document.getElementById("tally-rolls"),
    tallyScore: document.getElementById("tally-score"),
    rollLog: document.getElementById("roll-log"),
    rollHint: document.getElementById("roll-hint"),
  };

  let saveTimer = null;
  let statusTimer = null;
  let hydrated = false;
  let lastProfileKey = "";
  const chipSignatures = {};
  let targetSignature = "";
  let valueSignature = "";
  let targetInputProfileKey = "";
  let rowOrderSignature = null;
  let flatSignature = null;

  function currentProfile() {
    return getProfile(state.level);
  }

  function presentFlatCount() {
    return countPresentFlats(state.flats);
  }

  function totalRollCount() {
    return countPlusThree(state.plusThree) + countFlatRolls(state.flatRolls);
  }

  function buildStatRows() {
    STATS.forEach((stat) => {
      const tr = document.createElement("tr");
      tr.dataset.stat = stat.key;
      tr.innerHTML =
        '<td><div class="stat-cell">' +
        '<span class="stat-dot ' + stat.kind + '"></span>' +
        '<span class="stat-name">' + stat.label + "</span>" +
        '<span class="stat-suffix">' + stat.suffix + "</span>" +
        '<span class="base-tag">BASE</span>' +
        '<select class="roll-select base-roll" data-role="base-roll" data-key="' + stat.key +
        '" aria-label="Base value for ' + stat.label + '"></select>' +
        "</div></td>" +
        '<td class="value-cell"><div class="value-wrap">' +
        '<input type="number" min="0" step="0.1" inputmode="decimal" placeholder="custom" id="stat-' +
        stat.key +
        '" data-key="' + stat.key + '" aria-label="' + stat.label + stat.suffix + '">' +
        '<span class="value-projection" hidden></span>' +
        "</div>" +
        '<div class="plus3-list" data-role="plus3-list" data-key="' + stat.key + '"></div>' +
        "</td>" +
        '<td class="points-cell is-zero">0.00</td>';
      els.statRows.appendChild(tr);
    });
  }

  function selectMarkup(options, placeholder) {
    return (
      '<option value="">' + placeholder + "</option>" +
      options
        .map(function (value) {
          return '<option value="' + value + '">' + value + "</option>";
        })
        .join("")
    );
  }

  function syncRollOptions(profile) {
    STATS.forEach(function (stat) {
      const tr = els.statRows.querySelector('tr[data-stat="' + stat.key + '"]');
      if (!tr) return;
      const options = rollOptions(profile, stat.key);
      const base = tr.querySelector('[data-role="base-roll"]');
      if (base) {
        base.innerHTML = selectMarkup(options, "base");
        base.value = "";
      }
    });
  }

  function reconcilePlusThree(profile) {
    STATS.forEach(function (stat) {
      const options = rollOptions(profile, stat.key);
      state.plusThree[stat.key] = state.plusThree[stat.key].map(function (value) {
        const valid = options.some(function (v) {
          return String(v) === String(value);
        });
        return valid ? String(value) : String(options[0]);
      });
    });
  }

  // Enhancement rolls and flat rolls share one budget of nine rolls. Trimming
  // removes normal rolls first, then flat rolls, in reverse entry order.
  function trimRollsTo(max) {
    let excess = totalRollCount() - max;
    while (excess > 0) {
      let removed = false;
      for (let i = STATS.length - 1; i >= 0 && excess > 0; i -= 1) {
        const rolls = state.plusThree[STATS[i].key];
        if (rolls.length) {
          rolls.pop();
          excess -= 1;
          removed = true;
        }
      }
      for (let i = FLAT_STAT_KEYS.length - 1; i >= 0 && excess > 0; i -= 1) {
        const key = FLAT_STAT_KEYS[i];
        if (state.flatRolls[key] > 0) {
          state.flatRolls[key] -= 1;
          excess -= 1;
          removed = true;
        }
      }
      if (!removed) break;
    }
  }

  function trimRolls() {
    trimRollsTo(Math.max(0, Math.floor((15 - state.stage) / 3)));
  }

  // Substats with a base value, in the order their base value was first set.
  // This is also the order used by the Add enhancement roll dropdown.
  function baseSubstats() {
    return state.baseOrder
      .map(function (key) {
        return STATS.find(function (stat) {
          return stat.key === key;
        });
      })
      .filter(function (stat) {
        return stat && parseValue(state.stats[stat.key]) > 0;
      });
  }

  // A base value appearing appends the stat; clearing it removes the stat so
  // re-entering it later puts it at the bottom of the group.
  function updateBaseOrder(key, value) {
    const index = state.baseOrder.indexOf(key);
    if (parseValue(value) > 0) {
      if (index === -1) state.baseOrder.push(key);
    } else if (index !== -1) {
      state.baseOrder.splice(index, 1);
    }
  }

  // Rebuild a valid order from a saved payload. Older saves have no baseOrder,
  // so any base-valued stat missing from it is added in default order.
  function normalizeBaseOrder(order, stats) {
    const seen = new Set();
    const keys = [];
    (Array.isArray(order) ? order : []).forEach(function (key) {
      const stat = STATS.find(function (s) {
        return s.key === key;
      });
      if (stat && !seen.has(key) && parseValue(stats[key]) > 0) {
        seen.add(key);
        keys.push(key);
      }
    });
    STATS.forEach(function (stat) {
      if (parseValue(stats[stat.key]) > 0 && !seen.has(stat.key)) {
        seen.add(stat.key);
        keys.push(stat.key);
      }
    });
    return keys;
  }

  // Base-valued substats first in entry order, empty ones below in default order.
  function displayOrder() {
    const withBase = baseSubstats();
    const withBaseKeys = new Set(withBase.map(function (stat) {
      return stat.key;
    }));
    const withoutBase = STATS.filter(function (stat) {
      return !withBaseKeys.has(stat.key);
    });
    return withBase.concat(withoutBase);
  }

  // Move the existing rows (never rebuild them) so input state and focus are
  // preserved. Only reorder when the set of base-valued stats actually changes.
  function syncStatRowOrder() {
    const order = displayOrder();
    const signature = order
      .map(function (stat) {
        return stat.key;
      })
      .join(",");
    if (signature === rowOrderSignature) return;
    rowOrderSignature = signature;

    const active = document.activeElement;
    const restoreFocus = Boolean(
      active && els.statRows.contains(active) && active.dataset && active.dataset.key
    );
    let selectionStart = null;
    let selectionEnd = null;
    if (restoreFocus && typeof active.selectionStart === "number") {
      try {
        selectionStart = active.selectionStart;
        selectionEnd = active.selectionEnd;
      } catch (err) {
        selectionStart = null;
        selectionEnd = null;
      }
    }

    order.forEach(function (stat) {
      const tr = els.statRows.querySelector('tr[data-stat="' + stat.key + '"]');
      if (tr) els.statRows.appendChild(tr);
    });

    if (restoreFocus && document.contains(active)) {
      active.focus();
      if (selectionStart !== null) {
        try {
          active.setSelectionRange(selectionStart, selectionEnd);
        } catch (err) {
          // Some browsers reject selection ranges on number inputs.
        }
      }
    }
  }

  function addEnhancementRoll(key, value) {
    if (!key || effectiveStage(state.stage, totalRollCount()) >= 15) return;
    const options = rollOptions(currentProfile(), key);
    const valid = options.some(function (v) {
      return String(v) === String(value);
    });
    if (valid) state.plusThree[key].push(String(value));
  }

  // A flat roll uses one enhancement step but adds no score.
  function addFlatRoll(key) {
    if (FLAT_STAT_KEYS.indexOf(key) === -1) return;
    if (!state.flats[key].present) return;
    if (effectiveStage(state.stage, totalRollCount()) >= 15) return;
    state.flatRolls[key] += 1;
  }

  function syncAddRollControls(profile, displayStage, score) {
    const keys = baseSubstats().map(function (stat) {
      return stat.key;
    });
    const flatKeys = profile.key === "epic85"
      ? FLAT_STAT_KEYS.filter(function (key) {
          return state.flats[key].present;
        })
      : [];
    const targetSig = profile.key + "|" + keys.join(",") + "|" + flatKeys.join(",");
    if (targetSig !== targetSignature) {
      targetSignature = targetSig;
      els.rollTarget.innerHTML = keys
        .map(function (key) {
          const stat = STATS.find(function (s) {
            return s.key === key;
          });
          return '<option value="' + key + '">' + stat.label + stat.suffix + "</option>";
        })
        .concat(
          flatKeys.map(function (key) {
            return '<option value="flat:' + key + '">' + FLAT_LABELS[key] + "</option>";
          })
        )
        .join("");
    }
    const fallback = flatKeys.length ? "flat:" + flatKeys[0] : "";
    const targetKey = els.rollTarget.value || keys[0] || fallback;
    const targetExists = Array.prototype.some.call(els.rollTarget.options, function (option) {
      return option.value === targetKey;
    });
    els.rollTarget.value = targetExists ? targetKey : "";

    const isFlat = String(targetKey).indexOf("flat:") === 0;
    const valueSig = profile.key + "|" + targetKey;
    if (valueSig !== valueSignature) {
      valueSignature = valueSig;
      if (isFlat) {
        els.rollValue.innerHTML = '<option value="flat">flat roll</option>';
        els.rollValue.value = "flat";
      } else {
        const options = rollOptions(profile, targetKey);
        els.rollValue.innerHTML = options
          .map(function (value) {
            return '<option value="' + value + '">' + value + "</option>";
          })
          .join("");
        els.rollValue.value = options.length ? String(options[0]) : "";
      }
      els.rollValueLabel.textContent = isFlat ? "Flat roll" : "Roll value";
    }

    const full = displayStage >= 15;
    els.addRoll.disabled = full || !targetKey || !els.rollValue.value;
    els.addRoll.title = full ? "Gear is already at +15" : "";
    els.tallyCount.textContent = String(totalRollCount());
    els.tallyStage.textContent = formatStage(displayStage);
    els.tallyRolls.textContent = rollsAt(profile, displayStage) + " / " + totalRolls(profile);
    els.tallyScore.textContent = fmt(score.total);
    els.rollHint.textContent = keys.length === 0 && flatKeys.length === 0
      ? "Enter the gear's base substat values or mark a flat stat in the setup bar first."
      : full
      ? "This gear is at +15; no further enhancement rolls remain."
      : "Pick a base substat (or a present flat stat) and a roll, then add it. Base values stay unchanged.";
  }

  function renderRollLog() {
    const entries = [];
    STATS.forEach(function (stat) {
      state.plusThree[stat.key].forEach(function (value, index) {
        entries.push({
          key: stat.key,
          index: index,
          label: stat.label + stat.suffix,
          value: value,
        });
      });
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      const count = state.flatRolls[key];
      for (let i = 0; i < count; i += 1) {
        entries.push({
          flat: true,
          key: key,
          index: i,
          label: FLAT_LABELS[key],
          good: state.flats[key].good,
        });
      }
    });
    els.rollLog.innerHTML = entries.length
      ? entries
          .map(function (entry) {
            const classes = "log-entry" +
              (entry.flat ? " is-flat" : "") +
              (entry.flat && entry.good ? " is-good" : "");
            const tag = entry.flat
              ? entry.good
                ? '<span class="flat-good-tag">good</span>'
                : '<span class="flat-bad-tag">flat</span>'
              : "";
            const value = entry.flat
              ? '<span class="log-value">FLAT</span>'
              : '<span class="log-value">+' + fmt(parseValue(entry.value)) + "</span>";
            const role = entry.flat ? "remove-flat-roll" : "remove-log-roll";
            return (
              '<span class="' + classes + '">' +
              '<span class="log-stat">' + entry.label + " " + tag + "</span>" +
              value +
              '<button class="log-remove" type="button" data-role="' + role + '" data-key="' + entry.key +
              '" data-index="' + entry.index + '" aria-label="Remove ' + entry.label + " roll " + (entry.index + 1) +
              '" title="Remove this roll">×</button>' +
              "</span>"
            );
          })
          .join("")
      : '<span class="log-empty">No enhancement rolls added yet.</span>';
  }

  // Each flat (ATK / HP / DEF) is toggled individually; at most one can be
  // good. The good flat lowers the Bench by one target per roll on it, while
  // bad flats use the max-roll rule. Flat rolls share the nine-roll budget
  // with normal +3 rolls but add no score.
  function renderFlatControls(profile) {
    const flatAllowed = profile.key === "epic85";
    const signature = profile.key + "|" + FLAT_STAT_KEYS.map(function (key) {
      const flat = state.flats[key];
      return key + ":" + Number(flat.present) + Number(flat.good) + ":" + state.flatRolls[key];
    }).join("|");
    if (signature === flatSignature) return;
    flatSignature = signature;

    els.flatControl.innerHTML = FLAT_STAT_KEYS.map(function (key) {
      const flat = state.flats[key];
      const label = FLAT_LABELS[key];
      const chips = [];
      for (let i = 0; i < state.flatRolls[key]; i += 1) {
        chips.push(
          '<span class="flat-roll-chip' + (flat.good ? " is-good" : "") + '">' +
          (flat.good ? "good" : "flat") +
          '<button type="button" data-role="remove-flat-roll" data-key="' + key + '" data-index="' + i + '"' +
          (flatAllowed ? "" : " disabled") +
          ' aria-label="Remove ' + label + " roll " + (i + 1) + '" title="Remove this roll">×</button>' +
          "</span>"
        );
      }
      const presentTitle = flatAllowed ? "" : ' title="Flat stats only apply to Lv 85 gear"';
      const goodDisabled = !flatAllowed || !flat.present;
      const goodTitle = !flatAllowed
        ? "Flat stats only apply to Lv 85 gear"
        : flat.present
        ? "Rolls landing here are fine"
        : "Mark this flat as present first";
      return (
        '<div class="flat-row" data-flat-key="' + key + '">' +
        '<button class="flat-toggle' + (flat.present ? " is-active" : "") + '" type="button" data-role="flat-present"' +
        ' data-key="' + key + '" aria-pressed="' + String(flat.present) + '"' +
        (flatAllowed ? "" : " disabled") + presentTitle + ">" + label + "</button>" +
        '<button class="flat-toggle good' + (flat.good ? " is-active" : "") + '" type="button" data-role="flat-good"' +
        ' data-key="' + key + '" aria-pressed="' + String(flat.good) + '"' +
        (goodDisabled ? " disabled" : "") + ' title="' + goodTitle + '">Good</button>' +
        '<span class="flat-rolls">' +
        (chips.length ? chips.join("") : '<span class="flat-roll-count">base only</span>') +
        "</span></div>"
      );
    }).join("");

    const total = flatAllowed ? presentFlatCount() : 0;
    const good = flatAllowed ? countGoodFlats(state.flats) : 0;
    els.flatSummary.innerHTML = total
      ? total + " flat" + (total === 1 ? "" : "s") +
        (good ? ' · <span class="good">' + good + " good</span>" : " · none good")
      : "";
  }

  function removeFlatRoll(key) {
    if (FLAT_STAT_KEYS.indexOf(key) === -1) return;
    if (state.flatRolls[key] > 0) state.flatRolls[key] -= 1;
  }

  function renderChips(profile) {
    STATS.forEach(function (stat) {
      const container = els.statRows.querySelector(
        'tr[data-stat="' + stat.key + '"] [data-role="plus3-list"]'
      );
      if (!container) return;
      const rolls = state.plusThree[stat.key];
      const signature = profile.key + "|" + rolls.join(",");
      if (chipSignatures[stat.key] === signature) return;
      chipSignatures[stat.key] = signature;
      const options = rollOptions(profile, stat.key);
      container.innerHTML = rolls
        .map(function (value, index) {
          return (
            '<div class="plus3-chip">' +
            '<span class="chip-tag">+3</span>' +
            '<span class="chip-index">' + (index + 1) + "</span>" +
            '<select class="roll-select chip-roll" data-role="chip-roll" data-key="' + stat.key +
            '" data-index="' + index + '" aria-label="Enhancement roll ' + (index + 1) + " value for " + stat.label + '">' +
            selectMarkup(options, "roll value") +
            "</select>" +
            '<button class="chip-remove" type="button" data-role="remove-plus3" data-key="' + stat.key +
            '" data-index="' + index + '" aria-label="Remove enhancement roll ' + (index + 1) + " for " + stat.label +
            '" title="Remove this roll">×</button>' +
            "</div>"
          );
        })
        .join("");
      Array.prototype.forEach.call(container.querySelectorAll('[data-role="chip-roll"]'), function (select, index) {
        select.value = rolls[index];
      });
    });
  }

  function benchmarkSystem(profile) {
    return profile.key === "epic88" ? "10-point system" : "8-point system";
  }

  function buildBenchmarkCards() {
    els.benchGrid.innerHTML = "";
    Object.values(PROFILES).forEach((profile) => {
      const target = state.perRoll[profile.key];
      const rows = buildBenchmarkTable(profile, target);
      const card = document.createElement("article");
      card.className = "bench-card";
      card.dataset.profile = profile.key;
      card.innerHTML =
        '<div class="bench-card-head">' +
        "<div><span class=\"bench-kicker\">" + benchmarkSystem(profile) + "</span><h3>" + profile.label + "</h3></div>" +
        '<span class="bench-badge">' + fmt(target) + " / roll</span>" +
        "</div>" +
        '<div class="bench-facts">' +
        "<span>" + profile.baseRolls + " base rolls</span>" +
        "<span>" + totalRolls(profile) + " at +15</span>" +
        "<span>max " + profile.maxRollPoints + " pts</span>" +
        "</div>" +
        '<table class="bench-table">' +
        "<thead><tr><th>Stage</th><th>Rolls</th><th>Calculation</th><th>Benchmark</th></tr></thead>" +
        "<tbody>" +
        rows
          .map(function (row) {
            return (
              '<tr data-stage="' + row.stage + '">' +
              "<td>" + formatStage(row.stage) + "</td>" +
              "<td>" + row.rolls + "</td>" +
              '<td class="formula">' + row.formula + "</td>" +
              '<td class="bench-value">' + fmt(row.benchmark) + "</td>" +
              "</tr>"
            );
          })
          .join("") +
        "</tbody></table>" +
        '<p class="bench-note">Cumulative targets, not automatic comparisons.</p>';
      els.benchGrid.appendChild(card);
    });
  }

  function setSelected(container, attr, value, skipDisabled) {
    container.querySelectorAll("button").forEach((btn) => {
      if (skipDisabled && btn.disabled) return;
      const active = String(btn.dataset[attr]) === String(value);
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function formulaFor(level) {
    if (level === 88) {
      return "= (ATK% + HP% + DEF% + EFF% + ER%) × 10/9 + SPD × 2 + CC% × 5/3 + CD% × 5/4";
    }
    return "= ATK% + HP% + DEF% + EFF% + ER% + SPD × 2 + CC% × 8/5 + CD% × 8/7";
  }

  function resultLabel(row) {
    switch (row.state) {
      case "met":
        return '<span class="result good">Met</span>';
      case "below":
        return '<span class="result bad">Below</span>';
      case "reachable":
        return '<span class="result good">Reachable</span>';
      case "unreachable":
        return '<span class="result bad">Not reachable</span>';
      default:
        return '<span class="result neutral">—</span>';
    }
  }

  function renderReach(rows, profile, stage, detail) {
    function benchTitle(row) {
      const base = row.rolls + " rolls × " + fmt(detail.target);
      if (!detail.parts.length) return base + " = " + fmt(row.benchmark) + " Bench";
      let text = base + " = " + fmt(row.rolls * detail.target);
      detail.parts.forEach(function (part) {
        text += "\n− " + fmt(part.points) + " " + part.label;
      });
      return text + "\n= " + fmt(row.benchmark) + " Bench";
    }

    els.reachRows.innerHTML = rows
      .map(function (row) {
        const isCurrent = row.stage === stage;
        const best = row.bestCase == null ? "—" : fmt(row.bestCase);
        const classes = [isCurrent ? "is-current" : "", row.state === "past" ? "is-past" : ""].filter(Boolean).join(" ");
        const title = row.remaining > 0 ? row.remaining + " remaining roll(s)" : "no remaining rolls";
        return (
          '<tr class="' + classes + '" data-stage="' + row.stage + '">' +
          "<td>" + formatStage(row.stage) + (isCurrent ? '<span class="now-tag">current</span>' : "") + "</td>" +
          "<td>" + row.rolls + "</td>" +
          '<td title="' + benchTitle(row) + '">' + fmt(row.benchmark) + "</td>" +
          '<td title="' + title + '">' + best + "</td>" +
          "<td>" + resultLabel(row) + "</td>" +
          "</tr>"
        );
      })
      .join("");

    const remaining = totalRolls(profile) - rollsAt(profile, stage);
    let note;
    if (rows[0] && rows[0].state === "empty") {
      note = "Enter at least one substat to calculate best-case reachability. Benchmarks are shown for reference.";
    } else if (remaining > 0) {
      note =
        "Best-case = current score + " +
        profile.maxRollPoints +
        " pts per remaining roll (" +
        remaining +
        " to +15). A stage is reachable when its best-case meets its benchmark.";
    } else {
      note = "This gear is at +15; no further upgrades remain.";
    }
    if (detail.adjustment > 0) {
      note += " The flat stat adjustment of " + fmt(detail.adjustment) +
        " pts lowers every Bench value; the gear score is unchanged.";
    }
    els.reachNote.textContent = note;
  }

  // Live mod-gem calculation for the gear's current enhancement stage. This
  // tab owns the projection; reachability on the Calculator tab stays raw.
  function renderModGemTab(profile, score, hasStats, stage, target, flatAdjustment) {
    const remaining = totalRolls(profile) - rollsAt(profile, stage);
    const flatCount = presentFlatCount();
    const usable = profile.level === 85 && state.modGemMode !== "off" && (hasStats || flatCount > 0);
    const gem = usable
      ? bestGreaterModGain(
          state.modGemMode,
          profile,
          state.stats,
          state.plusThree,
          remaining,
          state.flats,
          state.flatRolls,
          target
        )
      : null;

    const eligible = [];
    STATS.forEach(function (stat) {
      const rolls = state.plusThree[stat.key] || [];
      if (parseValue(state.stats[stat.key]) > 0 && rolls.length === 0) {
        eligible.push(stat.label + stat.suffix + " " + fmt(parseValue(state.stats[stat.key])));
      }
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      const flat = state.flats[key];
      if (flat && flat.present && state.flatRolls[key] === 0) {
        eligible.push(FLAT_LABELS[key] + " (base roll only)");
      }
    });

    let reason = null;
    if (profile.level !== 85) reason = "Mod gems apply to Lv 85 gear only.";
    else if (state.modGemMode === "off") reason = "Gem is Off — choose Same stat or Any stat to project a conversion.";
    else if (!hasStats && flatCount === 0) reason = "Enter a substat or mark a flat stat first.";
    else if (!gem) reason = "No eligible base roll can be modded for a gain at this stage.";

    let live =
      '<div class="modgem-live-head">Live at ' + formatStage(stage) + "</div>" +
      '<div class="modgem-live-row">' +
      "<span>Gear score <strong>" + fmt(score.total) + "</strong></span>" +
      "<span>Remaining rolls <strong>" + remaining + "</strong></span>" +
      "<span>Eligible sources <strong>" + (eligible.length ? eligible.join(", ") : "none") + "</strong></span>" +
      "</div>";
    if (gem && gem.score) {
      live +=
        '<div class="modgem-live-row">' +
        "<span>Gem points <strong>+" + fmt(gem.points) + "</strong></span>" +
        "<span>Projected with gem <strong>" + fmt(score.total + gem.points) + "</strong></span>" +
        "</div>";
    }
    if (gem && gem.flat) {
      const bench = rollsAt(profile, stage) * target - flatAdjustment;
      live +=
        '<div class="modgem-live-row">' +
        "<span>Score points <strong>+0.00</strong></span>" +
        "<span>Bench <strong>" + fmt(bench) + "</strong> → <strong>" +
        fmt(bench - gem.flat.benchReduction) + "</strong> after mod</span>" +
        "</div>";
    }
    if (!gem || (!gem.score && !gem.flat)) {
      live += '<div class="modgem-live-empty">' + reason + "</div>";
    }
    els.modGemLive.innerHTML = live;

    if (gem) {
      const modeText = state.modGemMode === "same" ? "Same stat" : "Any stat";
      const gain = gem.flat && !gem.score
        ? "−" + fmt(gem.flat.benchReduction) + " Bench"
        : "+" + fmt(gem.points) + " pts";
      els.modPlan.innerHTML =
        '<div class="mod-plan-head"><strong>Greater mod gem · ' + modeText +
        '</strong><span>1 base roll kept</span></div>' +
        '<div class="mod-plan-flow">' +
        '<span class="mod-plan-label">FROM</span>' +
        '<span class="mod-plan-stat">' + gem.sourceLabel + "</span>" +
        '<span class="mod-plan-value">' + fmt(gem.sourceValue) + "</span>" +
        '<span class="mod-plan-arrow">→</span>' +
        '<span class="mod-plan-label">TO</span>' +
        '<span class="mod-plan-stat">' + gem.targetLabel + "</span>" +
        '<span class="mod-plan-value">' + fmt(gem.targetValue) + "</span>" +
        '<span class="mod-plan-gain">' + gain + "</span>" +
        "</div>";
    } else {
      els.modPlan.innerHTML =
        '<div class="mod-plan-head"><strong>Greater mod gem</strong></div>' +
        '<div class="mod-plan-empty">' + reason + "</div>";
    }
  }

  function renderBenchmarks(profile, stage) {
    els.benchGrid.querySelectorAll(".bench-card").forEach((card) => {
      const active = card.dataset.profile === profile.key;
      card.classList.toggle("is-active", active);
      card.querySelectorAll("tbody tr").forEach((tr) => {
        tr.classList.toggle("is-current", active && Number(tr.dataset.stage) === stage);
      });
    });
  }

  function renderTabs() {
    document.querySelectorAll(".sheet-tab").forEach((btn) => {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".sheet-view").forEach((view) => {
      const active = view.id === "view-" + state.view;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    });
  }

  function render() {
    const profile = currentProfile();
    if (!profile) return;

    if (profile.key !== lastProfileKey) {
      syncRollOptions(profile);
      reconcilePlusThree(profile);
      lastProfileKey = profile.key;
    }

    syncStatRowOrder();
    renderChips(profile);
    renderFlatControls(profile);
    const effective = effectiveStats(state.stats, state.plusThree);
    const target = state.perRoll[profile.key];
    const score = computeScore(profile, effective);
    const flatCount = presentFlatCount();
    const flatParts = flatAdjustmentParts(profile, state.flats, state.flatRolls, target);
    const flatAdjustment = resolveFlatAdjustment(profile, flatCount, target, state.flatRolls);
    const hasStats = score.rows.some((row) => row.value > 0);
    const displayStage = effectiveStage(state.stage, totalRollCount());
    const currentRolls = rollsAt(profile, displayStage);
    const finalRolls = totalRolls(profile);

    setSelected(els.levelControl, "level", state.level, false);

    const flatAllowed = profile.key === "epic85";
    const overflow = flatAllowed ? substatOverflow(flatCount, state.stats) : null;
    els.flatError.hidden = !overflow;
    els.flatError.textContent = overflow
      ? "Too many substats: " + overflow.flats + " flat + " + overflow.base +
        " base = " + overflow.total + " (max " + overflow.max + "). Check the flat count or base values."
      : "";

    const modDisabled = profile.level !== 85;
    els.modGemControl.querySelectorAll("button").forEach((btn) => {
      btn.disabled = modDisabled;
      btn.title = modDisabled ? "Mod gems only apply to Lv 85 gear" : "";
    });
    setSelected(els.modGemControl, "modGem", state.modGemMode, true);

    setSelected(els.enhanceControl, "stage", displayStage, false);

    els.formulaText.textContent = formulaFor(state.level);
    els.profileChip.textContent = profile.label;
    if (profile.key !== targetInputProfileKey || document.activeElement !== els.targetPerRoll) {
      targetInputProfileKey = profile.key;
      els.targetPerRoll.value = String(state.perRoll[profile.key]);
    }
    els.rollCount.textContent = currentRolls + " / " + finalRolls;

    score.rows.forEach((row) => {
      const tr = els.statRows.querySelector('tr[data-stat="' + row.key + '"]');
      if (!tr) return;
      const pointsCell = tr.querySelector(".points-cell");
      pointsCell.textContent = fmt(row.points);
      pointsCell.classList.toggle("is-zero", row.points === 0);

      const rolls = state.plusThree[row.key];
      const options = rollOptions(profile, row.key);
      const baseSelect = tr.querySelector('[data-role="base-roll"]');
      const projection = tr.querySelector(".value-projection");

      if (baseSelect) {
        baseSelect.value = options.some((v) => String(v) === String(state.stats[row.key]))
          ? state.stats[row.key]
          : "";
      }
      tr.classList.toggle("has-plus3", rolls.length > 0);
      if (projection) {
        projection.hidden = rolls.length === 0;
        projection.textContent = rolls.length ? "→ " + fmt(effective[row.key]) : "";
        projection.title = rolls.length
          ? fmt(parseValue(state.stats[row.key])) +
            " + " +
            rolls.map(function (value) {
              return fmt(parseValue(value));
            }).join(" + ") +
            " = " +
            fmt(effective[row.key])
          : "";
      }
    });

    els.totalScore.textContent = fmt(score.total);

    els.flatNote.hidden = flatAdjustment === 0;
    els.flatNote.textContent = flatAdjustment > 0
      ? "Flat stats do not change this score; they lower every Bench value by " +
        fmt(flatAdjustment) + " (" +
        flatParts.map(function (part) {
          return part.label + " = " + fmt(part.points);
        }).join("; ") + ")."
      : "";

    syncAddRollControls(profile, displayStage, score);
    renderRollLog();
    const reachRows = buildReachability(
      profile,
      displayStage,
      score.total,
      hasStats,
      target,
      flatCount,
      state.flatRolls
    );
    renderReach(reachRows, profile, displayStage, {
      target: target,
      parts: flatParts,
      adjustment: flatAdjustment,
    });

    renderModGemTab(profile, score, hasStats, displayStage, target, flatAdjustment);
    buildBenchmarkCards();
    renderBenchmarks(profile, displayStage);
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    const label = state.theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    els.themeToggle.setAttribute("aria-label", label);
    els.themeToggle.title = label;
  }

  function flashStatus(text, saved) {
    els.saveStatus.textContent = text;
    els.saveStatus.classList.toggle("is-saved", Boolean(saved));
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () {
      els.saveStatus.textContent = "Ready";
      els.saveStatus.classList.remove("is-saved");
    }, 1300);
  }

  function saveState() {
    const payload = {
      version: 1,
      level: state.level,
      perRoll: Object.assign({}, state.perRoll),
      stage: state.stage,
      flats: Object.fromEntries(
        FLAT_STAT_KEYS.map(function (key) {
          return [key, Object.assign({}, state.flats[key])];
        })
      ),
      flatRolls: Object.assign({}, state.flatRolls),
      stats: Object.assign({}, state.stats),
      baseOrder: state.baseOrder.slice(),
      plusThree: Object.fromEntries(
        STATS.map(function (stat) {
          return [stat.key, state.plusThree[stat.key].slice()];
        })
      ),
      theme: state.theme,
      view: state.view,
      modGemMode: state.modGemMode,
    };
    try {
      const api = window.pywebview && window.pywebview.api;
      if (api && typeof api.save_state === "function") {
        const promise = api.save_state(payload);
        if (promise && typeof promise.catch === "function") promise.catch(function () {});
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      }
      flashStatus("Saved", true);
    } catch (err) {
      console.warn("Could not save state", err);
      flashStatus("Not saved", false);
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 220);
  }

  function applySaved(saved) {
    if (!saved || typeof saved !== "object") return;
    const lv = Number(saved.level);
    if (lv === 85 || lv === 88) state.level = lv;
    if (saved.perRoll && typeof saved.perRoll === "object") {
      Object.values(PROFILES).forEach(function (profile) {
        const n = Number(saved.perRoll[profile.key]);
        if (Number.isFinite(n) && n > 0) state.perRoll[profile.key] = n;
      });
    }
    const st = Number(saved.stage);
    if (STAGES.includes(st)) state.stage = st;
    // Older saves only stored a flat count; migrate it to absent/present
    // flats with no "good" markers so their behavior is unchanged.
    state.flats = normalizeFlats(saved.flats, saved.flatCount);
    state.flatRolls = normalizeFlatRolls(saved.flatRolls);
    if (saved.stats && typeof saved.stats === "object") {
      STATS.forEach(function (stat) {
        const value = saved.stats[stat.key];
        state.stats[stat.key] = value == null ? "" : String(value);
      });
    }
    state.baseOrder = normalizeBaseOrder(saved.baseOrder, state.stats);
    if (saved.plusThree && typeof saved.plusThree === "object") {
      STATS.forEach(function (stat) {
        const entry = saved.plusThree[stat.key];
        if (Array.isArray(entry)) {
          state.plusThree[stat.key] = entry.map(function (value) {
            return value == null ? "" : String(value);
          });
        } else if (entry && typeof entry === "object" && entry.active) {
          // Migrate the previous single-roll shape.
          state.plusThree[stat.key] = [entry.roll == null ? "" : String(entry.roll)];
        }
      });
    }
    trimRolls();
    if (saved.theme === "dark" || saved.theme === "light") state.theme = saved.theme;
    if (["calculator", "modgem", "benchmarks", "reference"].indexOf(saved.view) !== -1) state.view = saved.view;
    if (["off", "same", "any"].indexOf(saved.modGemMode) !== -1) state.modGemMode = saved.modGemMode;
    syncInputs();
  }

  function syncInputs() {
    STATS.forEach(function (stat) {
      const input = document.getElementById("stat-" + stat.key);
      if (input) input.value = state.stats[stat.key] || "";
    });
  }

  async function loadSaved(fromApi) {
    if (hydrated) return;
    let saved = null;
    try {
      if (fromApi && window.pywebview && window.pywebview.api && typeof window.pywebview.api.load_state === "function") {
        saved = await window.pywebview.api.load_state();
      } else {
        const raw = localStorage.getItem(STORAGE_KEY);
        saved = raw ? JSON.parse(raw) : null;
      }
    } catch (err) {
      console.warn("Could not load state", err);
    }
    applySaved(saved);
    hydrated = true;
    applyTheme();
    render();
    renderTabs();
    flashStatus("Ready", false);
  }

  function init() {
    buildStatRows();
    applyTheme();
    render();
    renderTabs();

    const api = window.pywebview && window.pywebview.api;
    if (api && typeof api.load_state === "function") {
      loadSaved(true);
    } else {
      window.addEventListener("pywebviewready", function () {
        loadSaved(true);
      }, { once: true });
      setTimeout(function () {
        if (!hydrated) loadSaved(Boolean(window.pywebview && window.pywebview.api));
      }, 1200);
    }
  }

  els.modGemControl.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-mod-gem]");
    if (!btn || btn.disabled) return;
    state.modGemMode = btn.dataset.modGem;
    render();
    scheduleSave();
  });

  els.levelControl.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-level]");
    if (!btn || btn.disabled) return;
    state.level = Number(btn.dataset.level);
    render();
    scheduleSave();
  });

  els.flatControl.addEventListener("click", function (event) {
    const present = event.target.closest('button[data-role="flat-present"]');
    if (present && !present.disabled) {
      const key = present.dataset.key;
      if (FLAT_STAT_KEYS.indexOf(key) !== -1) {
        state.flats[key].present = !state.flats[key].present;
        if (!state.flats[key].present) {
          state.flats[key].good = false;
          state.flatRolls[key] = 0;
        }
        render();
        scheduleSave();
      }
      return;
    }
    const good = event.target.closest('button[data-role="flat-good"]');
    if (good && !good.disabled) {
      const key = good.dataset.key;
      if (FLAT_STAT_KEYS.indexOf(key) !== -1 && state.flats[key].present) {
        const next = !state.flats[key].good;
        // Only one flat can be good: marking another moves the marker.
        FLAT_STAT_KEYS.forEach(function (other) {
          state.flats[other].good = other === key ? next : false;
        });
        render();
        scheduleSave();
      }
      return;
    }
    const remove = event.target.closest('button[data-role="remove-flat-roll"]');
    if (remove && !remove.disabled) {
      removeFlatRoll(remove.dataset.key);
      render();
      scheduleSave();
    }
  });

  els.targetPerRoll.addEventListener("input", function (event) {
    const n = Number(event.target.value);
    const profile = currentProfile();
    if (profile && event.target.value !== "" && Number.isFinite(n) && n > 0) {
      state.perRoll[profile.key] = n;
    }
    render();
    scheduleSave();
  });

  els.targetPerRoll.addEventListener("change", function () {
    const profile = currentProfile();
    if (profile) els.targetPerRoll.value = String(state.perRoll[profile.key]);
  });

  els.enhanceControl.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-stage]");
    if (!btn || btn.disabled) return;
    const desired = Number(btn.dataset.stage);
    trimRolls();
    trimRollsTo(Math.floor(desired / 3));
    state.stage = Math.max(0, desired - 3 * totalRollCount());
    render();
    scheduleSave();
  });

  els.statRows.addEventListener("input", function (event) {
    const input = event.target.closest("input[data-key]");
    if (!input) return;
    state.stats[input.dataset.key] = input.value;
    updateBaseOrder(input.dataset.key, input.value);
    render();
    scheduleSave();
  });

  els.statRows.addEventListener("change", function (event) {
    const base = event.target.closest('select[data-role="base-roll"]');
    if (base) {
      state.stats[base.dataset.key] = base.value;
      updateBaseOrder(base.dataset.key, base.value);
      syncInputs();
      render();
      scheduleSave();
      return;
    }
    // A roll picker only edits that roll. It must never touch state.stats,
    // which holds the base value set by the BASE picker / number input.
    const chip = event.target.closest('select[data-role="chip-roll"]');
    if (chip) {
      const rolls = state.plusThree[chip.dataset.key];
      const index = Number(chip.dataset.index);
      if (rolls && index >= 0 && index < rolls.length) {
        rolls[index] = chip.value;
        render();
        scheduleSave();
      }
    }
  });

  els.statRows.addEventListener("click", function (event) {
    const remove = event.target.closest('button[data-role="remove-plus3"]');
    if (remove) {
      const rolls = state.plusThree[remove.dataset.key];
      const index = Number(remove.dataset.index);
      if (rolls && index >= 0 && index < rolls.length) {
        rolls.splice(index, 1);
        render();
        scheduleSave();
      }
    }
  });

  els.rollTarget.addEventListener("change", function () {
    valueSignature = "";
    render();
  });

  els.addRoll.addEventListener("click", function () {
    const target = els.rollTarget.value;
    if (String(target).indexOf("flat:") === 0) {
      addFlatRoll(target.slice(5));
    } else {
      addEnhancementRoll(target, els.rollValue.value);
    }
    render();
    scheduleSave();
  });

  els.rollLog.addEventListener("click", function (event) {
    const remove = event.target.closest('button[data-role="remove-log-roll"]');
    if (remove) {
      const rolls = state.plusThree[remove.dataset.key];
      const index = Number(remove.dataset.index);
      if (rolls && index >= 0 && index < rolls.length) {
        rolls.splice(index, 1);
        render();
        scheduleSave();
      }
      return;
    }
    const flat = event.target.closest('button[data-role="remove-flat-roll"]');
    if (flat) {
      removeFlatRoll(flat.dataset.key);
      render();
      scheduleSave();
    }
  });

  els.statRows.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    const inputs = Array.from(els.statRows.querySelectorAll("input[data-key]"));
    const index = inputs.indexOf(event.target);
    if (index !== -1) {
      event.preventDefault();
      inputs[(index + 1) % inputs.length].focus();
    }
  });

  els.statRows.addEventListener("wheel", function (event) {
    if (event.target.matches("input[type=number]")) event.target.blur();
  }, { passive: true });

  els.clearStats.addEventListener("click", function () {
    STATS.forEach(function (stat) {
      state.stats[stat.key] = "";
      state.plusThree[stat.key] = [];
    });
    state.baseOrder = [];
    state.flats = normalizeFlats();
    state.flatRolls = normalizeFlatRolls();
    syncInputs();
    render();
    scheduleSave();
    flashStatus("Cleared", false);
  });

  els.themeToggle.addEventListener("click", function () {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    scheduleSave();
  });

  document.querySelector(".sheet-tabs").addEventListener("click", function (event) {
    const btn = event.target.closest(".sheet-tab");
    if (!btn) return;
    state.view = btn.dataset.view;
    renderTabs();
    scheduleSave();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
