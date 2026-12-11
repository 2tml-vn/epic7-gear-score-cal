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
    effectiveStats,
    rollOptions,
    deriveFromSlots,
    countFlatRolls,
    effectiveStage,
    parseValue,
    buildBenchmarkTable,
    buildReachability,
    bestGreaterModGain,
    modConversions,
    FLAT_STAT_KEYS,
    FLAT_LABELS,
    normalizeFlatCategory,
    countPresentFlats,
    normalizeFlats,
    normalizeFlatRolls,
    resolveFlatAdjustment,
    flatAdjustmentParts,
    fmt,
    formatStage,
    FRIBBELS_GEAR_SLOTS,
    FRIBBELS_SETS,
    FRIBBELS_MAIN_TYPES_BY_GEAR,
    fribbelsFlatSuggestion,
    fribbelsHeroReferencedIds,
    toFribbelsItem,
    mergeFribbelsData,
  } = window.E7Calc;

  const STORAGE_KEY = "e7-gear-sheet-v1";
  const SLOT_COUNT = 4;

  const emptySlot = () => ({ kind: "", key: "", value: "", rolls: [], category: "none" });

  const state = {
    level: 85,
    perRoll: Object.fromEntries(
      Object.values(PROFILES).map(function (profile) {
        return [profile.key, profile.perRoll];
      })
    ),
    stage: 0,
    slots: Array.from({ length: SLOT_COUNT }, emptySlot),
    theme: "dark",
    view: "calculator",
    modGemMode: "any",
    inventory: [],
    inventorySort: "saved",
    selectedInventoryId: null,
    lastFribbelsItemId: null,
    lastFribbelsMeta: null,
  };

  const els = {
    saveStatus: document.getElementById("save-status"),
    themeToggle: document.getElementById("theme-toggle"),
    clearStats: document.getElementById("clear-stats"),
    formulaText: document.getElementById("formula-text"),
    profileChip: document.getElementById("profile-chip"),
    levelControl: document.getElementById("level-control"),
    targetPerRoll: document.getElementById("target-per-roll"),
    enhanceControl: document.getElementById("enhance-control"),
    rollCount: document.getElementById("roll-count"),
    statRows: document.getElementById("stat-rows"),
    totalScore: document.getElementById("total-score"),
    reachRows: document.getElementById("reach-rows"),
    reachNote: document.getElementById("reach-note"),
    modGemControl: document.getElementById("mod-gem-control"),
    modGemLive: document.getElementById("mod-gem-live"),
    modPlan: document.getElementById("mod-plan"),
    saveToInventory: document.getElementById("save-to-inventory"),
    syncToFribbels: document.getElementById("sync-to-fribbels"),
    syncDialog: document.getElementById("fribbels-sync-dialog"),
    syncForm: document.getElementById("fribbels-sync-form"),
    syncSummary: document.getElementById("sync-gear-summary"),
    syncSlot: document.getElementById("sync-gear-slot"),
    syncSet: document.getElementById("sync-gear-set"),
    syncMainType: document.getElementById("sync-main-type"),
    syncFlatFields: document.getElementById("sync-flat-fields"),
    syncError: document.getElementById("sync-error"),
    syncConfirm: document.getElementById("sync-confirm"),
    syncCancel: document.getElementById("sync-cancel"),
    inventorySort: document.getElementById("inventory-sort"),
    inventoryList: document.getElementById("inventory-list"),
    inventoryDetail: document.getElementById("inventory-detail"),
    inventoryDetailTables: document.getElementById("inventory-detail-tables"),
    benchGrid: document.getElementById("bench-grid"),
    modgemConversions: document.getElementById("modgem-conversions"),
    flatNote: document.getElementById("flat-note"),
  };

  // The Calculator and Mod gem tabs each have an Add enhancement roll panel.
  // They edit the same gear, but keep their own selected target/roll cache.
  const rollPanels = Array.prototype.map.call(
    document.querySelectorAll("[data-roll-panel]"),
    function (root) {
      const find = function (role) { return root.querySelector('[data-role="' + role + '"]'); };
      return {
        key: root.dataset.rollPanel,
        target: find("roll-target"),
        value: find("roll-value"),
        valueLabel: find("roll-value-label"),
        add: find("add-roll"),
        tallyCount: find("tally-count"),
        tallyStage: find("tally-stage"),
        tallyRolls: find("tally-rolls"),
        tallyScore: find("tally-score"),
        log: find("roll-log"),
        hint: find("roll-hint"),
      };
    }
  );

  let saveTimer = null;
  let statusTimer = null;
  let hydrated = false;
  let lastProfileKey = "";
  const chipSignatures = {};
  const pickerSignatures = {};
  const targetSignatures = {};
  const valueSignatures = {};
  let targetInputProfileKey = "";

  function currentProfile() {
    return getProfile(state.level);
  }

  function derived() {
    return deriveFromSlots(state.slots);
  }

  function rollCountFromSlots(slots) {
    return (Array.isArray(slots) ? slots : []).reduce(function (sum, slot) {
      return sum + (slot && Array.isArray(slot.rolls) ? slot.rolls.length : 0);
    }, 0);
  }

  function totalRollCount() {
    return rollCountFromSlots(state.slots);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function slotLabel(slot) {
    if (!slot.kind) return "Empty";
    const stat = STATS.find(function (s) { return s.key === slot.key; });
    return slot.kind === "flat"
      ? FLAT_LABELS[slot.key]
      : stat
      ? stat.label + stat.suffix
      : slot.key;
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

  function statPickerOptions() {
    const pct = STATS.map(function (stat) {
      return { value: "pct:" + stat.key, label: stat.label + stat.suffix };
    });
    const flat = FLAT_STAT_KEYS.map(function (key) {
      return { value: "flat:" + key, label: FLAT_LABELS[key] };
    });
    return [{ value: "", label: "— empty —" }].concat(pct, flat);
  }

  function buildStatRows() {
    const options = statPickerOptions()
      .map(function (option) {
        return '<option value="' + option.value + '">' + option.label + "</option>";
      })
      .join("");
    for (let i = 0; i < SLOT_COUNT; i += 1) {
      const tr = document.createElement("tr");
      tr.dataset.slot = String(i);
      tr.innerHTML =
        '<td class="slot-col"><div class="slot-cell">' +
        '<span class="slot-num">' + (i + 1) + "</span>" +
        '<button class="slot-clear" type="button" data-role="slot-clear" data-slot="' + i +
        '" aria-label="Clear slot ' + (i + 1) + '" title="Clear this slot">×</button>' +
        "</div></td>" +
        '<td class="stat-col"><div class="stat-cell">' +
        '<select class="stat-picker" data-role="stat-picker" data-slot="' + i +
        '" aria-label="Substat for slot ' + (i + 1) + '">' + options + "</select>" +
        '<span class="stat-name"></span>' +
        '<span class="stat-suffix"></span>' +
        '<select class="roll-select base-roll" data-role="base-roll" data-slot="' + i +
        '" aria-label="Base value for slot ' + (i + 1) + '"></select>' +
        "</div></td>" +
        '<td class="value-cell"><div class="value-wrap">' +
        '<input type="number" min="0" step="0.1" inputmode="decimal" placeholder="custom" ' +
        'data-role="slot-value" data-slot="' + i + '" aria-label="Custom base value for slot ' + (i + 1) + '">' +
        '<span class="flat-tag-marker" hidden>base roll</span>' +
        '<button class="slot-good" type="button" data-role="slot-good" data-slot="' + i +
        '" aria-pressed="false" title="Good: base roll and added rolls lower every Bench">Good</button>' +
        '<button class="slot-fine" type="button" data-role="slot-fine" data-slot="' + i +
        '" aria-pressed="false" title="Fine: only the base roll lowers every Bench">Fine</button>' +
        '<span class="value-projection" hidden></span>' +
        "</div>" +
        '<div class="plus3-list" data-role="slot-rolls" data-slot="' + i + '"></div>' +
        "</td>" +
        '<td class="points-cell is-zero">0.00</td>';
      els.statRows.appendChild(tr);
    }
  }

  function setSlotStat(index, kind, key) {
    state.slots.forEach(function (slot, i) {
      if (i !== index && slot.kind === kind && slot.key === key) {
        state.slots[i] = emptySlot();
      }
    });
    state.slots[index] = { kind: kind, key: key, value: "", rolls: [], category: "none" };
  }

  function clearSlot(index) {
    state.slots[index] = emptySlot();
  }

  function addEnhancementRoll(slotIndex, value) {
    const slot = state.slots[slotIndex];
    if (!slot || !slot.kind) return;
    if (effectiveStage(state.stage, totalRollCount()) >= 15) return;
    if (slot.kind === "pct") {
      const options = rollOptions(currentProfile(), slot.key);
      const valid = options.some(function (v) { return String(v) === String(value); });
      if (valid) slot.rolls.push(String(value));
    } else {
      slot.rolls.push("flat");
    }
  }

  function trimRollsTo(max) {
    let excess = totalRollCount() - max;
    while (excess > 0) {
      let removed = false;
      for (let i = state.slots.length - 1; i >= 0 && excess > 0; i -= 1) {
        const rolls = state.slots[i].rolls;
        if (rolls.length) {
          rolls.pop();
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

  function renderSlots(profile, score) {
    const used = Object.create(null);
    state.slots.forEach(function (slot) {
      if (slot.kind) used[slot.kind + ":" + slot.key] = true;
    });

    state.slots.forEach(function (slot, i) {
      const tr = els.statRows.querySelector('tr[data-slot="' + i + '"]');
      if (!tr) return;
      const picker = tr.querySelector('[data-role="stat-picker"]');
      const value = slot.kind ? slot.kind + ":" + slot.key : "";
      picker.value = value;
      Array.prototype.forEach.call(picker.options, function (option) {
        option.disabled = Boolean(option.value && used[option.value] && option.value !== value);
      });

      const isPct = slot.kind === "pct";
      const isFlat = slot.kind === "flat";
      const base = tr.querySelector('[data-role="base-roll"]');
      const input = tr.querySelector('[data-role="slot-value"]');
      const stat = isPct ? STATS.find(function (s) { return s.key === slot.key; }) : null;
      const nameEl = tr.querySelector(".stat-name");
      const suffixEl = tr.querySelector(".stat-suffix");
      nameEl.textContent = isFlat
        ? FLAT_LABELS[slot.key]
        : stat ? stat.label : "";
      suffixEl.textContent = stat ? stat.suffix : "";
      const marker = tr.querySelector(".flat-tag-marker");
      const good = tr.querySelector('[data-role="slot-good"]');
      const fine = tr.querySelector('[data-role="slot-fine"]');
      const projection = tr.querySelector(".value-projection");
      const category = normalizeFlatCategory(slot.category, slot.good);

      base.hidden = !isPct;
      input.hidden = !isPct;
      marker.hidden = !isFlat;
      good.hidden = !isFlat;
      fine.hidden = !isFlat;
      good.classList.toggle("is-active", category === "good");
      good.setAttribute("aria-pressed", String(category === "good"));
      fine.classList.toggle("is-active", category === "fine");
      fine.setAttribute("aria-pressed", String(category === "fine"));
      good.disabled = fine.disabled = !isFlat || profile.key !== "epic85";
      good.title = profile.key !== "epic85"
        ? "Flat stats only apply to Lv 85 gear"
        : category === "good"
        ? "Clear the Good marker (back to none)"
        : "Mark Good: base roll and added rolls lower every Bench";
      fine.title = profile.key !== "epic85"
        ? "Flat stats only apply to Lv 85 gear"
        : category === "fine"
        ? "Clear the Fine marker (back to none)"
        : "Mark Fine: only the base roll lowers every Bench";

      if (isPct) {
        const sig = profile.key + "|" + slot.key;
        if (pickerSignatures[i] !== sig) {
          pickerSignatures[i] = sig;
          base.innerHTML = selectMarkup(rollOptions(profile, slot.key), "base");
        }
        const options = Array.prototype.map.call(base.options, function (option) { return option.value; });
        base.value = options.indexOf(String(slot.value)) !== -1 ? slot.value : "";
        if (document.activeElement !== input) input.value = slot.value;
        const total = parseValue(slot.value) + slot.rolls.reduce(function (sum, roll) {
          return sum + parseValue(roll);
        }, 0);
        projection.hidden = slot.rolls.length === 0;
        projection.textContent = slot.rolls.length ? "→ " + fmt(total) : "";
      } else {
        projection.hidden = true;
      }

      const rowsSig = profile.key + "|" + slot.kind + "|" + slot.key + "|" + slot.rolls.join(",") + "|" + category;
      const container = tr.querySelector('[data-role="slot-rolls"]');
      if (chipSignatures[i] !== rowsSig) {
        chipSignatures[i] = rowsSig;
        const options = isPct ? rollOptions(profile, slot.key) : [];
        const flatTag = category === "good" ? "GOOD" : category === "fine" ? "FINE" : "FLAT";
        const flatClass = category === "good" ? "" : category === "fine" ? " is-fine" : " is-flat";
        container.innerHTML = slot.rolls
          .map(function (roll, index) {
            if (isFlat) {
              return (
                '<div class="plus3-chip">' +
                '<span class="chip-tag' + flatClass + '">' + flatTag + "</span>" +
                '<span class="chip-index">' + (index + 1) + "</span>" +
                '<button class="chip-remove" type="button" data-role="remove-roll" data-slot="' + i +
                '" data-index="' + index + '" title="Remove this roll">×</button></div>'
              );
            }
            return (
              '<div class="plus3-chip">' +
              '<span class="chip-tag">+3</span>' +
              '<span class="chip-index">' + (index + 1) + "</span>" +
              '<select class="roll-select chip-roll" data-role="chip-roll" data-slot="' + i +
              '" data-index="' + index + '">' +
              options.map(function (v) { return '<option value="' + v + '">' + v + "</option>"; }).join("") +
              "</select>" +
              '<button class="chip-remove" type="button" data-role="remove-roll" data-slot="' + i +
              '" data-index="' + index + '" title="Remove this roll">×</button></div>'
            );
          })
          .join("");
        if (isPct) {
          Array.prototype.forEach.call(container.querySelectorAll('[data-role="chip-roll"]'), function (select, index) {
            select.value = slot.rolls[index];
          });
        }
      }

      const pointsCell = tr.querySelector(".points-cell");
      const row = isPct
        ? score.rows.find(function (item) { return item.key === slot.key; })
        : null;
      const points = row ? row.points : 0;
      pointsCell.textContent = fmt(points);
      pointsCell.classList.toggle("is-zero", points === 0);
      tr.classList.toggle("has-plus3", slot.rolls.length > 0);
    });
  }

  function syncAddRollControls(profile, displayStage, scoreTotal) {
    const occupied = state.slots
      .map(function (slot, index) { return { slot: slot, index: index }; })
      .filter(function (entry) { return Boolean(entry.slot.kind); });
    const occupiedSig = occupied.map(function (entry) {
      return entry.index + ":" + entry.slot.kind + ":" + entry.slot.key;
    }).join(",");
    const full = displayStage >= 15;

    rollPanels.forEach(function (panel) {
      const sig = profile.key + "|" + occupiedSig;
      if (sig !== targetSignatures[panel.key]) {
        targetSignatures[panel.key] = sig;
        panel.target.innerHTML = occupied
          .map(function (entry) {
            return (
              '<option value="slot:' + entry.index + '">Slot ' + (entry.index + 1) +
              " · " + slotLabel(entry.slot) + "</option>"
            );
          })
          .join("");
      }
      const targetKey = panel.target.value || (occupied.length ? "slot:" + occupied[0].index : "");
      const exists = Array.prototype.some.call(panel.target.options, function (option) {
        return option.value === targetKey;
      });
      panel.target.value = exists ? targetKey : "";

      const slotIndex = targetKey.indexOf("slot:") === 0 ? Number(targetKey.slice(5)) : -1;
      const slot = slotIndex >= 0 ? state.slots[slotIndex] : null;
      const isFlat = Boolean(slot && slot.kind === "flat");
      const valueSig = profile.key + "|" + targetKey;
      if (valueSig !== valueSignatures[panel.key]) {
        valueSignatures[panel.key] = valueSig;
        if (isFlat) {
          panel.value.innerHTML = '<option value="flat">flat roll</option>';
          panel.value.value = "flat";
        } else if (slot && slot.kind === "pct") {
          const options = rollOptions(profile, slot.key);
          panel.value.innerHTML = options
            .map(function (value) { return '<option value="' + value + '">' + value + "</option>"; })
            .join("");
          panel.value.value = options.length ? String(options[0]) : "";
        } else {
          panel.value.innerHTML = "";
          panel.value.value = "";
        }
        panel.valueLabel.textContent = isFlat ? "Flat roll" : "Roll value";
      }

      panel.add.disabled = full || !slot || !panel.value.value;
      panel.add.title = full ? "Gear is already at +15" : "";
      panel.tallyCount.textContent = String(totalRollCount());
      panel.tallyStage.textContent = formatStage(displayStage);
      panel.tallyRolls.textContent = rollsAt(profile, displayStage) + " / " + totalRolls(profile);
      panel.tallyScore.textContent = fmt(scoreTotal);
      panel.hint.textContent = occupied.length === 0
        ? "Pick a substat into a slot first."
        : full
        ? "This gear is at +15; no further enhancement rolls remain."
        : "Pick an occupied slot and a roll, then add it. Base values stay unchanged.";
    });
  }

  function renderRollLog() {
    const entries = [];
    state.slots.forEach(function (slot, index) {
      if (!slot.kind) return;
      slot.rolls.forEach(function (roll, rollIndex) {
        entries.push({
          slotIndex: index,
          index: rollIndex,
          label: "Slot " + (index + 1) + " · " + slotLabel(slot),
          value: roll,
          flat: slot.kind === "flat",
          category: normalizeFlatCategory(slot.category, slot.good),
        });
      });
    });
    const html = entries.length
      ? entries
          .map(function (entry) {
            const classes = "log-entry" +
              (entry.flat ? " is-flat" : "") +
              (entry.flat && entry.category === "good" ? " is-good" : "") +
              (entry.flat && entry.category === "fine" ? " is-fine" : "");
            const value = entry.flat
              ? '<span class="log-value">' +
                (entry.category === "good" ? "GOOD" : entry.category === "fine" ? "FINE" : "FLAT") +
                "</span>"
              : '<span class="log-value">+' + fmt(parseValue(entry.value)) + "</span>";
            return (
              '<span class="' + classes + '">' +
              '<span class="log-stat">' + entry.label + "</span>" +
              value +
              '<button class="log-remove" type="button" data-role="remove-roll" data-slot="' + entry.slotIndex +
              '" data-index="' + entry.index + '" title="Remove this roll">×</button>' +
              "</span>"
            );
          })
          .join("")
      : '<span class="log-empty">No enhancement rolls added yet.</span>';
    rollPanels.forEach(function (panel) { panel.log.innerHTML = html; });
  }

  function benchmarkSystem(profile) {
    return profile.key === "epic88" ? "10-point system" : "8-point system";
  }

  function buildBenchmarkCards() {
    els.benchGrid.innerHTML = "";
    Object.values(PROFILES).forEach(function (profile) {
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
    container.querySelectorAll("button").forEach(function (btn) {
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
      case "met": return '<span class="result good">Met</span>';
      case "below": return '<span class="result bad">Below</span>';
      case "reachable": return '<span class="result good">Reachable</span>';
      case "unreachable": return '<span class="result bad">Not reachable</span>';
      default: return '<span class="result neutral">—</span>';
    }
  }

  function renderReach(rows, profile, stage, detail, rowsEl, noteEl) {
    rowsEl = rowsEl || els.reachRows;
    noteEl = noteEl || els.reachNote;
    function benchTitle(row) {
      const base = row.rolls + " rolls × " + fmt(detail.target) + " = " + fmt(row.benchmark) + " Bench";
      if (!detail.parts.length) return base;
      let text = base + "\nScore includes +" + fmt(detail.adjustment) + " from marked flats:";
      detail.parts.forEach(function (part) {
        text += "\n+ " + fmt(part.points) + " " + part.label;
      });
      return text;
    }

    rowsEl.innerHTML = rows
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
      note = "Fill at least one slot to calculate best-case reachability. Benchmarks are shown for reference.";
    } else if (remaining > 0) {
      note =
        "Best-case = current score + " + profile.maxRollPoints +
        " pts per remaining roll (" + remaining + " to +15). A stage is reachable when its best-case meets its benchmark.";
    } else {
      note = "This gear is at +15; no further upgrades remain.";
    }
    if (detail.adjustment > 0) {
      note += " Marked flats add " + fmt(detail.adjustment) +
        " pts to the gear score and every best-case score; the Bench is unchanged.";
    }
    if (detail.extraNote) note += " " + detail.extraNote;
    noteEl.textContent = note;
  }

  function renderModGemTab(profile, score, hasStats, stage, target, flatAdjustment, data) {
    const gearScore = score.total + flatAdjustment;
    const remaining = totalRolls(profile) - rollsAt(profile, stage);
    const flatCount = countPresentFlats(data.flats);
    const usable = profile.level === 85 && state.modGemMode !== "off" && (hasStats || flatCount > 0);
    const gem = usable
      ? bestGreaterModGain(
          state.modGemMode,
          profile,
          data.stats,
          data.plusThree,
          remaining,
          data.flats,
          data.flatRolls,
          target
        )
      : null;

    const eligible = [];
    STATS.forEach(function (stat) {
      const rolls = data.plusThree[stat.key] || [];
      if (parseValue(data.stats[stat.key]) > 0 && rolls.length === 0) {
        eligible.push(stat.label + stat.suffix + " " + fmt(parseValue(data.stats[stat.key])));
      }
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      if (data.flats[key] && data.flats[key].present && data.flatRolls[key] === 0) {
        const cat = normalizeFlatCategory(data.flats[key].category, data.flats[key].good);
        eligible.push(FLAT_LABELS[key] + " (" + (cat === "none" ? "none, " : "") + "base roll only)");
      }
    });

    let reason = null;
    if (profile.level !== 85) reason = "Mod gems apply to Lv 85 gear only.";
    else if (state.modGemMode === "off") reason = "Gem is Off — choose Same stat or Any stat to project a conversion.";
    else if (!hasStats && flatCount === 0) reason = "Fill a slot with a substat first.";
    else if (!gem) reason = "No eligible base roll can be modded for a gain at this stage.";

    let live =
      '<div class="modgem-live-head">Live at ' + formatStage(stage) + "</div>" +
      '<div class="modgem-live-row">' +
      "<span>Gear score <strong>" + fmt(gearScore) + "</strong></span>" +
      "<span>Remaining rolls <strong>" + remaining + "</strong></span>" +
      "<span>Eligible sources <strong>" + (eligible.length ? eligible.join(", ") : "none") + "</strong></span>" +
      "</div>";
    if (gem && gem.score) {
      live +=
        '<div class="modgem-live-row">' +
        "<span>Gem points <strong>+" + fmt(gem.points) + "</strong></span>" +
        "<span>Projected with gem <strong>" + fmt(gearScore + gem.points) + "</strong></span>" +
        "</div>";
    }
    if (gem && gem.flat) {
      live +=
        '<div class="modgem-live-row">' +
        "<span>Score points <strong>+" + fmt(gem.flat.scoreBonus) + "</strong></span>" +
        "<span>Gear score <strong>" + fmt(gearScore) + "</strong> → <strong>" +
        fmt(gearScore + gem.flat.scoreBonus) + "</strong> after mod</span>" +
        "</div>";
    }
    if (gem && gem.fine) {
      live +=
        '<div class="modgem-live-row">' +
        "<span>Score points <strong>+" + fmt(gem.fine.scoreBonus) + "</strong></span>" +
        "<span>Gear score <strong>" + fmt(gearScore) + "</strong> → <strong>" +
        fmt(gearScore + gem.fine.scoreBonus) + "</strong> after mod (flat → Fine)</span>" +
        "</div>";
    }
    if (!gem || (!gem.score && !gem.flat && !gem.fine)) {
      live += '<div class="modgem-live-empty">' + reason + "</div>";
    }
    els.modGemLive.innerHTML = live;

    if (gem) {
      const modeText = state.modGemMode === "same" ? "Same stat" : "Any stat";
      const flatOnly = !gem.score && (gem.flat || gem.fine);
      const bonus = gem.flat ? gem.flat.scoreBonus : gem.fine ? gem.fine.scoreBonus : 0;
      const gain = flatOnly ? "+" + fmt(bonus) + " pts" : "+" + fmt(gem.points) + " pts";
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

  // One reachability table per conversion that is actually possible for the
  // given gear and stage. The deltas come from calc.js so the Bench and the
  // best-case score reflect that specific conversion. Container is passed in
  // so both the Mod gem tab and the Inventory detail can render the same set.
  function renderConversionTables(container, profile, score, hasStats, stage, target, flatAdjustment, data) {
    const remaining = totalRolls(profile) - rollsAt(profile, stage);
    const conversions = modConversions(
      profile,
      data.stats,
      data.plusThree,
      data.flats,
      data.flatRolls,
      remaining,
      target
    );
    if (!conversions.length) {
      container.innerHTML =
        '<div class="sheet-panel conversion-panel">' +
        '<p class="mod-plan-empty">No conversion is possible with the current substats at this stage.</p></div>';
      return;
    }

    container.innerHTML = conversions
      .map(function (conv, index) {
        return (
          '<section class="sheet-panel conversion-panel" data-conversion="' + conv.key + '">' +
          '<div class="panel-heading compact"><h2>' + conv.label + "</h2>" +
          '<span class="conversion-flow">' + conv.sourceLabel + " → " + conv.targetLabel + "</span></div>" +
          '<div class="table-wrap"><table class="reach-table">' +
          "<thead><tr><th>Stage</th><th>Rolls</th><th>Bench</th><th>Best case</th><th>Result</th></tr></thead>" +
          '<tbody data-conversion-rows="' + index + '"></tbody></table></div>' +
          '<p class="hint" data-conversion-note="' + index + '"></p>' +
          "</section>"
        );
      })
      .join("");

    const baseParts = flatAdjustmentParts(profile, data.flats, data.flatRolls, target);
    conversions.forEach(function (conv, index) {
      const parts = baseParts.filter(function (part) {
        return part.key !== conv.sourceFlatKey;
      });
      if (conv.flatBonusAdded) {
        parts.push({
          label: conv.key === "flatToFine" || conv.key === "pctToPctFineFlat" ? "mod: flat marked Fine" : "mod: fine flat added",
          points: conv.flatBonusAdded,
        });
      }
      const rows = buildReachability(
        profile,
        stage,
        score.total,
        hasStats,
        target,
        countPresentFlats(data.flats),
        data.flatRolls,
        data.flats,
        {
          scoreDelta: conv.scoreDelta,
          benchDelta: conv.benchDelta,
          bestCaseBonus: conv.bestCaseBonus,
        }
      );
      renderReach(
        rows,
        profile,
        stage,
        {
          target: target,
          parts: parts,
          adjustment: flatAdjustment + (conv.flatBonusAdded || 0) - (conv.flatBonusRemoved || 0),
          extraNote: conv.detail,
        },
        container.querySelector('[data-conversion-rows="' + index + '"]'),
        container.querySelector('[data-conversion-note="' + index + '"]')
      );
    });
  }

  function renderModgemConversions(profile, score, hasStats, stage, target, flatAdjustment, data) {
    renderConversionTables(els.modgemConversions, profile, score, hasStats, stage, target, flatAdjustment, data);
  }

  // Inventory entries are full gear snapshots: level, stage, the four slots
  // and both Target / roll values, so every calculation can be reproduced.
  function gearSnapshot() {
    return {
      level: state.level,
      stage: state.stage,
      perRoll: Object.assign({}, state.perRoll),
      slots: state.slots.map(function (slot) {
        return {
          kind: slot.kind,
          key: slot.key,
          value: slot.value,
          rolls: slot.rolls.slice(),
          category: normalizeFlatCategory(slot.category, slot.good),
        };
      }),
    };
  }

  function nextGearName() {
    const used = Object.create(null);
    state.inventory.forEach(function (item) { used[item.name] = true; });
    let n = 1;
    while (used["Gear " + n]) n += 1;
    return "Gear " + n;
  }

  function addToInventory() {
    if (effectiveStage(state.stage, totalRollCount()) !== 15) {
      flashStatus("Save at +15", false);
      return;
    }
    const id = "gear-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    state.inventory.push(Object.assign({ id: id, name: nextGearName() }, gearSnapshot()));
    state.selectedInventoryId = id;
    state.view = "inventory";
    renderTabs();
    render();
    scheduleSave();
    flashStatus("Gear saved", true);
  }

  function selectedGear() {
    return state.inventory.find(function (item) { return item.id === state.selectedInventoryId; }) || null;
  }

  function syncMainOptions(gear, preferred) {
    const mains = FRIBBELS_MAIN_TYPES_BY_GEAR[gear] || [];
    els.syncMainType.innerHTML = mains
      .map(function (main) { return '<option value="' + main + '">' + main + "</option>"; })
      .join("");
    els.syncMainType.value = mains.indexOf(preferred) !== -1 ? preferred : (mains[0] || "");
  }

  function openFribbelsSync() {
    if (effectiveStage(state.stage, totalRollCount()) !== 15) {
      flashStatus("Sync at +15", false);
      return;
    }
    const occupied = state.slots.filter(function (slot) { return Boolean(slot.kind); });
    if (occupied.length !== SLOT_COUNT) {
      flashStatus("Sync needs 4 substats", false);
      return;
    }
    els.syncError.hidden = true;
    els.syncError.textContent = "";
    els.syncSummary.textContent =
      currentProfile().label + " · " + gearSubstatLines(gearSnapshot(), derived()).join(" · ");

    const meta = state.lastFribbelsMeta || {};
    els.syncSlot.innerHTML = FRIBBELS_GEAR_SLOTS
      .map(function (gear) { return '<option value="' + gear + '">' + gear + "</option>"; })
      .join("");
    els.syncSlot.value = FRIBBELS_GEAR_SLOTS.indexOf(meta.gear) !== -1 ? meta.gear : "Weapon";
    els.syncSet.innerHTML = FRIBBELS_SETS
      .map(function (set) { return '<option value="' + set + '">' + set + "</option>"; })
      .join("");
    els.syncSet.value = FRIBBELS_SETS.indexOf(meta.set) !== -1 ? meta.set : "SpeedSet";
    syncMainOptions(els.syncSlot.value, meta.mainType);

    els.syncFlatFields.innerHTML = "";
    els.syncFlatFields.hidden = true;
    state.slots.forEach(function (slot) {
      if (slot.kind !== "flat") return;
      els.syncFlatFields.hidden = false;
      const label = document.createElement("label");
      label.className = "sync-field";
      const rolls = 1 + slot.rolls.length;
      label.innerHTML =
        "<span>" + FLAT_LABELS[slot.key] + " total value (" + rolls + (rolls === 1 ? " roll" : " rolls") + ")</span>";
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.step = "1";
      input.required = true;
      input.dataset.flatKey = slot.key;
      input.value = String(fribbelsFlatSuggestion(state.level, slot.key, rolls));
      input.setAttribute("aria-label", FLAT_LABELS[slot.key] + " total value");
      label.appendChild(input);
      els.syncFlatFields.appendChild(label);
    });

    if (typeof els.syncDialog.showModal === "function") {
      els.syncDialog.showModal();
    } else {
      els.syncDialog.setAttribute("open", "");
    }
  }

  function closeFribbelsSync() {
    if (typeof els.syncDialog.close === "function") els.syncDialog.close();
    else els.syncDialog.removeAttribute("open");
  }

  function showSyncError(message) {
    els.syncError.textContent = message;
    els.syncError.hidden = false;
  }

  async function confirmFribbelsSync() {
    const flatValues = {};
    let flatError = null;
    els.syncFlatFields.querySelectorAll("input[data-flat-key]").forEach(function (input) {
      const value = Number(input.value);
      if (!Number.isFinite(value) || value <= 0) {
        flatError = "Enter a positive total value for every flat substat.";
        return;
      }
      flatValues[input.dataset.flatKey] = value;
    });
    if (flatError) {
      showSyncError(flatError);
      return;
    }
    const meta = {
      gear: els.syncSlot.value,
      set: els.syncSet.value,
      mainType: els.syncMainType.value,
    };
    els.syncConfirm.disabled = true;
    try {
      const api = window.pywebview && window.pywebview.api;
      const hasBridge = api && typeof api.read_fribbels_data === "function" &&
        typeof api.write_fribbels_data === "function";
      let data = { heroes: [], items: [] };
      if (hasBridge) {
        const read = await api.read_fribbels_data();
        if (!read || !read.ok) {
          showSyncError((read && read.error) || "Could not read fribbels_data.json.");
          return;
        }
        data = read.data;
      }
      const referenced = fribbelsHeroReferencedIds(data.heroes);
      let reuseId = null;
      if (state.lastFribbelsItemId && !referenced[String(state.lastFribbelsItemId)] &&
          data.items.some(function (item) { return String(item.id) === String(state.lastFribbelsItemId); })) {
        reuseId = state.lastFribbelsItemId;
      }
      const item = toFribbelsItem(gearSnapshot(), meta, {
        flatValues: flatValues,
        items: data.items,
        id: reuseId || undefined,
      });
      const merged = mergeFribbelsData(data, item, state.lastFribbelsItemId);
      if (hasBridge) {
        const written = await api.write_fribbels_data(merged.data);
        if (!written || !written.ok) {
          showSyncError((written && written.error) || "Could not write fribbels_data.json.");
          return;
        }
      } else {
        // Browser-only fallback: download a gear-only file.
        const blob = new Blob([JSON.stringify(merged.data)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "fribbels_data.json";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }
      state.lastFribbelsItemId = item.id;
      state.lastFribbelsMeta = meta;
      closeFribbelsSync();
      scheduleSave();
      flashStatus(
        hasBridge
          ? "Synced to fribbels_data.json — load it in Fribbels"
          : "Downloaded fribbels_data.json (browser mode: no heroes)",
        true
      );
    } catch (err) {
      showSyncError(err && err.message ? err.message : String(err));
    } finally {
      els.syncConfirm.disabled = false;
    }
  }

  function gearScore(item) {
    const profile = getProfile(item.level);
    if (!profile) return 0;
    const data = deriveFromSlots(item.slots);
    const base = computeScore(profile, effectiveStats(data.stats, data.plusThree)).total;
    return base + resolveFlatAdjustment(profile, countPresentFlats(data.flats), profile.perRoll, data.flatRolls, data.flats);
  }

  // Compact substat lines: raw base value, effective total and roll count for
  // percentage stats; category and roll count for flats.
  function gearSubstatLines(item, data) {
    data = data || deriveFromSlots(item.slots);
    const lines = [];
    STATS.forEach(function (stat) {
      const base = parseValue(data.stats[stat.key]);
      if (base <= 0) return;
      const rolls = Array.isArray(data.plusThree[stat.key]) ? data.plusThree[stat.key] : [];
      const total = base + rolls.reduce(function (sum, roll) { return sum + parseValue(roll); }, 0);
      const suffix = rolls.length
        ? " → " + fmt(total) + " (+" + rolls.length + " roll" + (rolls.length === 1 ? "" : "s") + ")"
        : "";
      lines.push(stat.label + stat.suffix + " " + fmt(base) + suffix);
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      const flat = data.flats[key];
      if (!flat || !flat.present) return;
      const category = normalizeFlatCategory(flat.category, flat.good);
      const rolls = Number(data.flatRolls[key]) || 0;
      const label = FLAT_LABELS[key] +
        (category === "none" ? "" : " (" + (category === "good" ? "Good" : "Fine") + ")");
      lines.push(label + " base roll" + (rolls ? " + " + rolls + " roll" + (rolls === 1 ? "" : "s") : ""));
    });
    return lines;
  }

  function renderInventoryList() {
    if (!state.inventory.length) {
      els.inventoryList.innerHTML =
        '<p class="inventory-empty">No saved gears yet. Use <strong>Save to inventory</strong> on the Calculator tab at +15.</p>';
      return;
    }
    const items = state.inventory.slice();
    if (state.inventorySort === "name") {
      items.sort(function (a, b) { return a.name.localeCompare(b.name); });
    } else if (state.inventorySort === "score") {
      items.sort(function (a, b) { return gearScore(b) - gearScore(a); });
    }
    els.inventoryList.innerHTML = items.map(function (item) {
      const selected = item.id === state.selectedInventoryId;
      const profile = getProfile(item.level);
      const stage = effectiveStage(item.stage, rollCountFromSlots(item.slots));
      const signature = gearSubstatLines(item).join(" · ");
      return (
        '<div class="inventory-item' + (selected ? " is-selected" : "") + '" data-id="' + escapeHtml(item.id) + '">' +
        '<div class="inventory-item-main">' +
        '<input class="inventory-name" data-role="inventory-name" data-id="' + escapeHtml(item.id) +
        '" value="' + escapeHtml(item.name) + '" aria-label="Gear name" />' +
        '<span class="inventory-meta">' +
        escapeHtml((profile ? profile.label + " · " + formatStage(stage) + " · " : "") +
          fmt(gearScore(item)) + " pts") +
        "</span>" +
        '<span class="inventory-substats">' + escapeHtml(signature || "No substats") + "</span>" +
        "</div>" +
        '<button class="inventory-delete" type="button" data-role="inventory-delete" data-id="' + escapeHtml(item.id) +
        '" aria-label="Delete ' + escapeHtml(item.name) + '" title="Delete this gear">×</button>' +
        "</div>"
      );
    }).join("");
  }

  function renderInventoryDetail() {
    const item = selectedGear();
    if (!item) {
      els.inventoryDetail.innerHTML = '<p class="inventory-empty">Select a saved gear to see its details and mod gem methods.</p>';
      els.inventoryDetailTables.innerHTML = "";
      return;
    }
    const profile = getProfile(item.level);
    if (!profile) {
      els.inventoryDetail.innerHTML = '<p class="inventory-empty">This gear has an unsupported level.</p>';
      els.inventoryDetailTables.innerHTML = "";
      return;
    }
    const data = deriveFromSlots(item.slots);
    const savedTarget = Number(item.perRoll && item.perRoll[profile.key]);
    const target = Number.isFinite(savedTarget) && savedTarget > 0 ? savedTarget : profile.perRoll;
    const stage = effectiveStage(item.stage, rollCountFromSlots(item.slots));
    const score = computeScore(profile, effectiveStats(data.stats, data.plusThree));
    const hasStats = score.rows.some(function (row) { return row.value > 0; });
    const flatCount = countPresentFlats(data.flats);
    const flatAdjustment = resolveFlatAdjustment(profile, flatCount, target, data.flatRolls, data.flats);
    const occupied = item.slots.filter(function (slot) { return Boolean(slot && slot.kind); }).length;

    els.inventoryDetail.innerHTML =
      '<div class="inventory-detail-head"><div>' +
      "<h3>" + escapeHtml(item.name) + "</h3>" +
      "<p>" + profile.label + " · " + formatStage(stage) + " · Target / roll " + fmt(target) + "</p>" +
      '</div><div class="inventory-detail-actions">' +
      '<button class="button primary" type="button" data-role="inventory-load" data-id="' + escapeHtml(item.id) +
      '">Load into calculator</button></div></div>' +
      '<div class="inventory-stats">' +
      "<span>Gear score <strong>" + fmt(score.total + flatAdjustment) + "</strong></span>" +
      "<span>Bench now <strong>" + fmt(rollsAt(profile, stage) * target) + "</strong></span>" +
      "<span>Substats <strong>" + occupied + " / 4</strong></span>" +
      "</div>" +
      '<div class="inventory-substat-lines">' +
      gearSubstatLines(item, data).map(function (line) {
        return '<div class="inventory-substat-line">' + escapeHtml(line) + "</div>";
      }).join("") +
      "</div>" +
      '<p class="hint">All possible Greater mod conversions for this gear. One gem per gear; each table shows its own Bench and best case.</p>';

    if (profile.level !== 85) {
      els.inventoryDetailTables.innerHTML =
        '<div class="sheet-panel conversion-panel"><p class="mod-plan-empty">Mod gems apply to Lv 85 gear only.</p></div>';
    } else {
      renderConversionTables(els.inventoryDetailTables, profile, score, hasStats, stage, target, flatAdjustment, data);
    }
  }

  function renderInventory() {
    renderInventoryList();
    renderInventoryDetail();
  }

  function loadGear(item) {
    if (!item || !getProfile(item.level)) return;
    state.level = item.level;
    state.stage = STAGES.indexOf(Number(item.stage)) !== -1 ? Number(item.stage) : 0;
    state.perRoll = Object.assign({}, state.perRoll, item.perRoll || {});
    Object.values(PROFILES).forEach(function (profile) {
      const n = Number(state.perRoll[profile.key]);
      if (!Number.isFinite(n) || n <= 0) state.perRoll[profile.key] = profile.perRoll;
    });
    state.slots = slotsFromSaved({ slots: item.slots });
    trimRolls();
    state.view = "modgem";
    renderTabs();
    render();
    scheduleSave();
    flashStatus("Gear loaded", true);
  }

  function renderBenchmarks(profile, stage) {
    els.benchGrid.querySelectorAll(".bench-card").forEach(function (card) {
      const active = card.dataset.profile === profile.key;
      card.classList.toggle("is-active", active);
      card.querySelectorAll("tbody tr").forEach(function (tr) {
        tr.classList.toggle("is-current", active && Number(tr.dataset.stage) === stage);
      });
    });
  }

  function renderTabs() {
    document.querySelectorAll(".sheet-tab").forEach(function (btn) {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".sheet-view").forEach(function (view) {
      const active = view.id === "view-" + state.view;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    });
  }

  function render() {
    const profile = currentProfile();
    if (!profile) return;

    lastProfileKey = profile.key;
    const data = derived();
    const target = state.perRoll[profile.key];
    const score = computeScore(profile, effectiveStats(data.stats, data.plusThree));
    const flatCount = countPresentFlats(data.flats);
    const flatParts = flatAdjustmentParts(profile, data.flats, data.flatRolls, target);
    const flatAdjustment = resolveFlatAdjustment(profile, flatCount, target, data.flatRolls, data.flats);
    const hasStats = score.rows.some(function (row) { return row.value > 0; });
    const displayStage = effectiveStage(state.stage, totalRollCount());

    setSelected(els.levelControl, "level", state.level, false);
    setSelected(els.enhanceControl, "stage", displayStage, false);
    els.saveToInventory.disabled = displayStage !== 15;
    els.saveToInventory.title = displayStage === 15
      ? "Save this +15 gear to the inventory"
      : "Only +15 gear can be saved to the inventory";
    const occupiedCount = state.slots.filter(function (slot) { return Boolean(slot.kind); }).length;
    const canSync = displayStage === 15 && occupiedCount === SLOT_COUNT;
    els.syncToFribbels.disabled = !canSync;
    els.syncToFribbels.title = canSync
      ? "Write this +15 gear into fribbels_data.json so Fribbels can load it"
      : displayStage !== 15
      ? "Only +15 gear can be synced to Fribbels"
      : "Fribbels sync needs exactly 4 substats";
    els.modGemControl.querySelectorAll("button").forEach(function (btn) {
      btn.disabled = profile.level !== 85;
      btn.title = profile.level !== 85 ? "Mod gems only apply to Lv 85 gear" : "";
    });
    setSelected(els.modGemControl, "modGem", state.modGemMode, true);

    els.formulaText.textContent = formulaFor(state.level);
    els.profileChip.textContent = profile.label;
    if (profile.key !== targetInputProfileKey || document.activeElement !== els.targetPerRoll) {
      targetInputProfileKey = profile.key;
      els.targetPerRoll.value = String(state.perRoll[profile.key]);
    }
    els.rollCount.textContent = rollsAt(profile, displayStage) + " / " + totalRolls(profile);
    els.totalScore.textContent = fmt(score.total + flatAdjustment);

    renderSlots(profile, score);
    els.flatNote.hidden = flatAdjustment === 0;
    els.flatNote.textContent = flatAdjustment > 0
      ? "Each counted flat roll adds " + fmt(profile.maxRollPoints) +
        " points to the gear score (Good: base roll plus added rolls; Fine: base roll only). Marked flats add " +
        fmt(flatAdjustment) + " (" +
        flatParts.map(function (part) { return part.label + " = " + fmt(part.points); }).join("; ") + "). The Bench is unchanged."
      : "";

    syncAddRollControls(profile, displayStage, score.total + flatAdjustment);
    renderRollLog();
    const reachRows = buildReachability(
      profile,
      displayStage,
      score.total,
      hasStats,
      target,
      flatCount,
      data.flatRolls,
      data.flats
    );
    const reachDetail = {
      target: target,
      parts: flatParts,
      adjustment: flatAdjustment,
    };
    renderReach(reachRows, profile, displayStage, reachDetail);
    renderModGemTab(profile, score, hasStats, displayStage, target, flatAdjustment, data);
    renderModgemConversions(profile, score, hasStats, displayStage, target, flatAdjustment, data);
    buildBenchmarkCards();
    renderBenchmarks(profile, displayStage);
    renderInventory();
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
      slots: state.slots.map(function (slot) {
        return {
          kind: slot.kind,
          key: slot.key,
          value: slot.value,
          rolls: slot.rolls.slice(),
          category: normalizeFlatCategory(slot.category, slot.good),
        };
      }),
      inventory: state.inventory.map(function (item) {
        return {
          id: item.id,
          name: item.name,
          level: item.level,
          stage: item.stage,
          perRoll: Object.assign({}, item.perRoll),
          slots: item.slots.map(function (slot) {
            return {
              kind: slot.kind,
              key: slot.key,
              value: slot.value,
              rolls: slot.rolls.slice(),
              category: normalizeFlatCategory(slot.category, slot.good),
            };
          }),
        };
      }),
      inventorySort: state.inventorySort,
      theme: state.theme,
      view: state.view,
      modGemMode: state.modGemMode,
      lastFribbelsItemId: state.lastFribbelsItemId,
      lastFribbelsMeta: state.lastFribbelsMeta
        ? Object.assign({}, state.lastFribbelsMeta)
        : null,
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

  function slotsFromSaved(saved) {
    const out = Array.from({ length: SLOT_COUNT }, emptySlot);
    if (Array.isArray(saved.slots) && saved.slots.length) {
      for (let i = 0; i < SLOT_COUNT; i += 1) {
        const raw = saved.slots[i] || {};
        const kind = raw.kind === "pct" || raw.kind === "flat" ? raw.kind : "";
        out[i] = {
          kind: kind,
          key: typeof raw.key === "string" ? raw.key : "",
          value: raw.value == null ? "" : String(raw.value),
          rolls: Array.isArray(raw.rolls)
            ? raw.rolls.map(function (v) { return v == null ? "" : String(v); })
            : [],
          category: kind === "flat" ? normalizeFlatCategory(raw.category, raw.good) : "none",
        };
      }
      return out;
    }
    // Migrate an older save: base-valued percentage stats first in their
    // entered order, then present flats, up to four slots.
    const oldStats = (saved.stats && typeof saved.stats === "object") ? saved.stats : {};
    const oldRolls = (saved.plusThree && typeof saved.plusThree === "object") ? saved.plusThree : {};
    const oldFlats = normalizeFlats(saved.flats, saved.flatCount);
    const oldFlatRolls = normalizeFlatRolls(saved.flatRolls);
    const order = Array.isArray(saved.baseOrder) ? saved.baseOrder.slice() : [];
    STATS.forEach(function (stat) {
      if (order.indexOf(stat.key) === -1 && parseValue(oldStats[stat.key]) > 0) order.push(stat.key);
    });
    let index = 0;
    order.forEach(function (key) {
      if (index >= SLOT_COUNT || parseValue(oldStats[key]) <= 0) return;
      const rolls = Array.isArray(oldRolls[key]) ? oldRolls[key].slice() : [];
      out[index] = { kind: "pct", key: key, value: String(oldStats[key]), rolls: rolls, category: "none" };
      index += 1;
    });
    FLAT_STAT_KEYS.forEach(function (key) {
      if (index >= SLOT_COUNT || !oldFlats[key].present) return;
      out[index] = {
        kind: "flat",
        key: key,
        value: "",
        rolls: Array.from({ length: oldFlatRolls[key] }, function () { return "flat"; }),
        category: oldFlats[key].category,
      };
      index += 1;
    });
    return out;
  }

  function normalizeInventoryItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    const lv = Number(raw.level);
    if (lv !== 85 && lv !== 88) return null;
    const perRoll = {};
    Object.values(PROFILES).forEach(function (profile) {
      const n = Number(raw.perRoll && raw.perRoll[profile.key]);
      perRoll[profile.key] = Number.isFinite(n) && n > 0 ? n : profile.perRoll;
    });
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : "gear-" + Math.random().toString(36).slice(2),
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : "Gear",
      level: lv,
      stage: STAGES.indexOf(Number(raw.stage)) !== -1 ? Number(raw.stage) : 0,
      perRoll: perRoll,
      slots: slotsFromSaved({ slots: raw.slots }),
    };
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
    state.slots = slotsFromSaved(saved);
    trimRolls();
    if (saved.theme === "dark" || saved.theme === "light") state.theme = saved.theme;
    if (["calculator", "modgem", "inventory", "benchmarks", "reference"].indexOf(saved.view) !== -1) state.view = saved.view;
    if (["off", "same", "any"].indexOf(saved.modGemMode) !== -1) state.modGemMode = saved.modGemMode;
    if (Array.isArray(saved.inventory)) {
      state.inventory = saved.inventory.map(normalizeInventoryItem).filter(Boolean);
    }
    if (["saved", "name", "score"].indexOf(saved.inventorySort) !== -1) {
      state.inventorySort = saved.inventorySort;
    }
    if (typeof saved.lastFribbelsItemId === "string" && saved.lastFribbelsItemId) {
      state.lastFribbelsItemId = saved.lastFribbelsItemId;
    }
    if (saved.lastFribbelsMeta && typeof saved.lastFribbelsMeta === "object") {
      const meta = saved.lastFribbelsMeta;
      if (
        FRIBBELS_GEAR_SLOTS.indexOf(meta.gear) !== -1 &&
        FRIBBELS_SETS.indexOf(meta.set) !== -1 &&
        (FRIBBELS_MAIN_TYPES_BY_GEAR[meta.gear] || []).indexOf(meta.mainType) !== -1
      ) {
        state.lastFribbelsMeta = { gear: meta.gear, set: meta.set, mainType: meta.mainType };
      }
    }
    if (state.inventory.length && !state.inventory.some(function (item) {
      return item.id === state.selectedInventoryId;
    })) {
      state.selectedInventoryId = state.inventory[0].id;
    }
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
    const input = event.target.closest('[data-role="slot-value"]');
    if (!input) return;
    const index = Number(input.dataset.slot);
    if (state.slots[index]) {
      state.slots[index].value = input.value;
      render();
      scheduleSave();
    }
  });

  els.statRows.addEventListener("change", function (event) {
    const picker = event.target.closest('[data-role="stat-picker"]');
    if (picker) {
      const value = picker.value;
      const index = Number(picker.dataset.slot);
      if (value.indexOf("pct:") === 0) setSlotStat(index, "pct", value.slice(4));
      else if (value.indexOf("flat:") === 0) setSlotStat(index, "flat", value.slice(5));
      else clearSlot(index);
      render();
      scheduleSave();
      return;
    }
    const base = event.target.closest('[data-role="base-roll"]');
    if (base) {
      const index = Number(base.dataset.slot);
      if (state.slots[index]) {
        state.slots[index].value = base.value;
        render();
        scheduleSave();
      }
      return;
    }
    const chip = event.target.closest('[data-role="chip-roll"]');
    if (chip) {
      const index = Number(chip.dataset.slot);
      const rollIndex = Number(chip.dataset.index);
      const slot = state.slots[index];
      if (slot && rollIndex >= 0 && rollIndex < slot.rolls.length) {
        slot.rolls[rollIndex] = chip.value;
        render();
        scheduleSave();
      }
    }
  });

  els.statRows.addEventListener("click", function (event) {
    const clear = event.target.closest('[data-role="slot-clear"]');
    if (clear) {
      clearSlot(Number(clear.dataset.slot));
      render();
      scheduleSave();
      return;
    }
    const categoryBtn = event.target.closest('[data-role="slot-good"], [data-role="slot-fine"]');
    if (categoryBtn && !categoryBtn.disabled) {
      const slot = state.slots[Number(categoryBtn.dataset.slot)];
      if (slot && slot.kind === "flat") {
        const wanted = categoryBtn.dataset.role === "slot-good" ? "good" : "fine";
        // Each flat is independent: clicking a different category switches it,
        // clicking the active one returns it to none.
        slot.category = normalizeFlatCategory(slot.category, slot.good) === wanted ? "none" : wanted;
        render();
        scheduleSave();
      }
      return;
    }
    const remove = event.target.closest('[data-role="remove-roll"]');
    if (remove) {
      const slot = state.slots[Number(remove.dataset.slot)];
      const index = Number(remove.dataset.index);
      if (slot && index >= 0 && index < slot.rolls.length) {
        slot.rolls.splice(index, 1);
        render();
        scheduleSave();
      }
    }
  });

  rollPanels.forEach(function (panel) {
    panel.target.addEventListener("change", function () {
      valueSignatures[panel.key] = "";
      render();
    });

    panel.add.addEventListener("click", function () {
      const target = panel.target.value;
      if (target.indexOf("slot:") === 0) {
        addEnhancementRoll(Number(target.slice(5)), panel.value.value);
      }
      render();
      scheduleSave();
    });

    panel.log.addEventListener("click", function (event) {
      const remove = event.target.closest('[data-role="remove-roll"]');
      if (!remove) return;
      const slot = state.slots[Number(remove.dataset.slot)];
      const index = Number(remove.dataset.index);
      if (slot && index >= 0 && index < slot.rolls.length) {
        slot.rolls.splice(index, 1);
        render();
        scheduleSave();
      }
    });
  });

  els.statRows.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    const inputs = Array.from(els.statRows.querySelectorAll('[data-role="slot-value"]'));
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
    state.slots = Array.from({ length: SLOT_COUNT }, emptySlot);
    render();
    scheduleSave();
    flashStatus("Cleared", false);
  });

  els.themeToggle.addEventListener("click", function () {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    scheduleSave();
  });

  els.saveToInventory.addEventListener("click", addToInventory);

  els.syncToFribbels.addEventListener("click", openFribbelsSync);

  els.syncSlot.addEventListener("change", function () {
    syncMainOptions(els.syncSlot.value, els.syncMainType.value);
  });

  els.syncForm.addEventListener("submit", function (event) {
    event.preventDefault();
    confirmFribbelsSync();
  });

  els.syncCancel.addEventListener("click", closeFribbelsSync);

  els.inventorySort.addEventListener("change", function (event) {
    state.inventorySort = event.target.value;
    renderInventory();
    scheduleSave();
  });

  els.inventoryList.addEventListener("click", function (event) {
    const del = event.target.closest('[data-role="inventory-delete"]');
    if (del) {
      state.inventory = state.inventory.filter(function (item) { return item.id !== del.dataset.id; });
      if (state.selectedInventoryId === del.dataset.id) {
        state.selectedInventoryId = state.inventory.length ? state.inventory[0].id : null;
      }
      renderInventory();
      scheduleSave();
      flashStatus("Gear deleted", false);
      return;
    }
    if (event.target.closest('[data-role="inventory-name"]')) return;
    const item = event.target.closest(".inventory-item");
    if (!item) return;
    state.selectedInventoryId = item.dataset.id;
    renderInventory();
  });

  els.inventoryList.addEventListener("change", function (event) {
    const input = event.target.closest('[data-role="inventory-name"]');
    if (!input) return;
    const item = state.inventory.find(function (entry) { return entry.id === input.dataset.id; });
    if (!item) return;
    item.name = input.value.trim() || "Gear";
    renderInventory();
    scheduleSave();
  });

  els.inventoryDetail.addEventListener("click", function (event) {
    if (event.target.closest('[data-role="inventory-load"]')) loadGear(selectedGear());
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
