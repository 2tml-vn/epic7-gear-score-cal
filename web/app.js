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
    resolvePerRoll,
    parsePerRollValue,
    canonicalPerRoll,
    derivedEpic88PerRoll,
    epic85PerRollFromEpic88,
    formatPerRollInput,
    DEFAULT_TARGET_PROFILE_ID,
    defaultTargetProfiles,
    normalizeTargetProfiles,
    getTargetProfile,
    canDeleteTargetProfile,
    normalizeUnits,
    getUnit,
    isUsefulStat,
    computeUsefulScore,
    markedUsefulStats,
    usefulLineCount,
    countedUsefulRolls,
    canGainUseful,
    expectedUsefulRolls,
    expectedUsefulGs,
    buildUsefulReachability,
    usefulModConversions,
    bestUsefulModConversion,
    usefulBenchmark,
    countedTargetPerRoll,
    countedTargetBreakdown,
    countedReforgeGainPerRoll,
    lv88FlatMainPenalty,
    PRIO_KEYS,
    computePrio,
    flatGsPerRoll,
    flatGsPointsForValue,
    flatRollOptions,
    prioConfigFromFribbelsHero,
    prioBuildForHero,
    prioInputFromGear,
    prioProjection,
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

  const emptySlot = () => ({ kind: "", key: "", value: "", rolls: [], category: "none", useful: false });

  const state = {
    level: 85,
    rarity: "Epic",
    lv88MainSlot: null,
    lv88MainPenaltyApply: false,
    // User-named target profiles: each carries its own Target/roll pair, one
    // per gear level. Exactly one is active; switching it never touches the
    // gear (level, stage, slots, rolls), so it can happen mid-enhancement.
    targetProfiles: defaultTargetProfiles(),
    activeTargetProfileId: DEFAULT_TARGET_PROFILE_ID,
    // Useful-substat units (hero/build name + useful substat set). Separate
    // from target profiles; the list may be empty with no active unit, in
    // which case the Useful tab prompts for creation and everything else is
    // exactly as before.
    units: [],
    activeUnitId: null,
    stage: 0,
    slots: Array.from({ length: SLOT_COUNT }, emptySlot),
    theme: "dark",
    view: "calculator",
    modGemMode: "any",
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
    rarityControl: document.getElementById("rarity-control"),
    lv88SlotControl: document.getElementById("lv88-slot-control"),
    lv88PenaltyApply: document.getElementById("lv88-penalty-apply"),
    lv88PenaltyNote: document.getElementById("lv88-penalty-note"),
    targetPerRoll: document.getElementById("target-per-roll"),
    targetPerRollApprox: document.getElementById("target-per-roll-approx"),
    enhanceControl: document.getElementById("enhance-control"),
    rollCount: document.getElementById("roll-count"),
    statRows: document.getElementById("stat-rows"),
    totalScore: document.getElementById("total-score"),
    totalLabel: document.getElementById("total-label"),
    reachRows: document.getElementById("reach-rows"),
    reachNote: document.getElementById("reach-note"),
    modGemControl: document.getElementById("mod-gem-control"),
    modGemLive: document.getElementById("mod-gem-live"),
    modPlan: document.getElementById("mod-plan"),
    profileSelect: document.getElementById("target-profile-select"),
    benchmarkProfileSelect: document.getElementById("benchmark-profile-select"),
    profileNew: document.getElementById("profile-new"),
    profileEdit: document.getElementById("profile-edit"),
    profileDuplicate: document.getElementById("profile-duplicate"),
    profileDelete: document.getElementById("profile-delete"),
    profileDialog: document.getElementById("profile-dialog"),
    profileForm: document.getElementById("profile-form"),
    profileDialogTitle: document.getElementById("profile-dialog-title"),
    profileDialogSummary: document.getElementById("profile-dialog-summary"),
    profileFields: document.getElementById("profile-fields"),
    profileName: document.getElementById("profile-name"),
    profileTarget85: document.getElementById("profile-target-85"),
    profileTarget85Approx: document.getElementById("profile-target-85-approx"),
    profileTarget88: document.getElementById("profile-target-88"),
    profileTarget88Approx: document.getElementById("profile-target-88-approx"),
    profileError: document.getElementById("profile-error"),
    profileCancel: document.getElementById("profile-cancel"),
    profileConfirm: document.getElementById("profile-confirm"),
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
    unitSelect: document.getElementById("unit-select"),
    unitNew: document.getElementById("unit-new"),
    unitEdit: document.getElementById("unit-edit"),
    unitDuplicate: document.getElementById("unit-duplicate"),
    unitDelete: document.getElementById("unit-delete"),
    unitChip: document.getElementById("unit-chip"),
    unitEmpty: document.getElementById("unit-empty"),
    unitBody: document.getElementById("unit-body"),
    unitSummary: document.getElementById("unit-summary"),
    usefulRows: document.getElementById("useful-rows"),
    usefulTotal: document.getElementById("useful-total"),
    usefulRawTotal: document.getElementById("useful-raw-total"),
    usefulReachRows: document.getElementById("useful-reach-rows"),
    usefulReachNote: document.getElementById("useful-reach-note"),
    usefulModGemControl: document.getElementById("useful-modgem-control"),
    usefulModGemConversions: document.getElementById("useful-modgem-conversions"),
    unitDialog: document.getElementById("unit-dialog"),
    unitForm: document.getElementById("unit-form"),
    unitDialogTitle: document.getElementById("unit-dialog-title"),
    unitDialogSummary: document.getElementById("unit-dialog-summary"),
    unitFields: document.getElementById("unit-fields"),
    unitName: document.getElementById("unit-name"),
    unitError: document.getElementById("unit-error"),
    unitCancel: document.getElementById("unit-cancel"),
    unitConfirm: document.getElementById("unit-confirm"),
    benchGrid: document.getElementById("bench-grid"),
    modgemConversions: document.getElementById("modgem-conversions"),
    flatNote: document.getElementById("flat-note"),
    gearPrioBody: document.getElementById("gear-prio-body"),
    effectiveTargetBody: document.getElementById("effective-target-body"),
    prioRefresh: document.getElementById("prio-refresh"),
    prioStatus: document.getElementById("prio-status"),
    prioSearch: document.getElementById("prio-search"),
    prioRows: document.getElementById("prio-rows"),
    prioDetail: document.getElementById("prio-detail"),
    unitPrioEnabled: document.getElementById("unit-prio-enabled"),
    unitPrioFields: document.getElementById("unit-prio-fields"),
    unitPrioImport: document.getElementById("unit-prio-import"),
    unitPrioImportBtn: document.getElementById("unit-prio-import-btn"),
    unitPrioSource: document.getElementById("unit-prio-source"),
    unitPrioBaseAtk: document.getElementById("unit-prio-base-atk"),
    unitPrioBaseHp: document.getElementById("unit-prio-base-hp"),
    unitPrioBaseDef: document.getElementById("unit-prio-base-def"),
    unitPrioReforge: document.getElementById("unit-prio-reforge"),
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
  let profileSelectSignature = "";
  let profileDialogMode = "new";
  let profileDialogTargetId = null;
  let unitSelectSignature = "";
  let unitDialogMode = "new";
  let unitDialogTargetId = null;
  let unitPrioSourceName = null;
  // Fribbels roster cache for the Prio tab (never persisted): heroes/items as
  // last fetched live from Fribbels (or the fribbels_data.json fallback).
  let fribbelsLiveData = null;
  let fribbelsLiveSource = "";
  let fribbelsLiveAt = null;
  let prioSelectedHeroId = null;
  let prioRenderSig = "";

  function currentProfile() {
    return getProfile(state.level, state.rarity);
  }

  // Bench offset (positive: substats must compensate) when applied
  // for the selected Weapon/Helmet slot; 0 otherwise.
  function lv88PenaltyDelta() {
    return state.level === 88 && state.lv88MainPenaltyApply && state.lv88MainSlot
      ? lv88FlatMainPenalty(state.lv88MainSlot)
      : 0;
  }

  function activeTargetProfile() {
    return getTargetProfile(state.targetProfiles, state.activeTargetProfileId);
  }

  function activeUnit() {
    return getUnit(state.units, state.activeUnitId);
  }

  // The active profile's Target/roll for a gear profile, with the gear
  // profile's own default as fallback.
  function activeTargetFor(gearProfile) {
    const targetProfile = activeTargetProfile();
    return resolvePerRoll(
      gearProfile,
      targetProfile && targetProfile.perRoll ? targetProfile.perRoll[gearProfile.key] : undefined
    );
  }

  // The active profile's stored Target/roll for a gear profile, exactly as
  // stored (number or reduced fraction string like "213/35"), with the gear
  // profile's own default as fallback. Benchmarks receive this stored form so
  // fraction targets calculate from the precise fraction; displays use the
  // resolved number from activeTargetFor above.
  function storedTargetFor(gearProfile) {
    const targetProfile = activeTargetProfile();
    const stored = targetProfile && targetProfile.perRoll ? targetProfile.perRoll[gearProfile.key] : undefined;
    return stored === undefined ? gearProfile.perRoll : stored;
  }

  function storedTargetInput(gearProfile) {
    return formatPerRollInput(storedTargetFor(gearProfile));
  }

  // Show the decimal approximation beside a Target / roll box iff its current
  // text is a fraction. Display-only: the readout is never parsed back, saved,
  // or used in any calculation.
  function syncApprox(inputEl, approxEl) {
    if (!inputEl || !approxEl) return;
    const canonical = canonicalPerRoll(inputEl.value);
    const value = typeof canonical === "string" ? parsePerRollValue(canonical) : null;
    if (value === null) {
      approxEl.hidden = true;
      approxEl.textContent = "";
      return;
    }
    approxEl.textContent = "≈ " + fmt(value, 6);
    approxEl.hidden = false;
  }

  // The profile dialog's Lv 88 field is auto-derived from its Lv 85 field
  // (Lv 85 target + average reforge gain per roll); keep it in sync live and
  // refresh both approximation readouts.
  function syncDialog88From85() {
    const canonical85 = canonicalPerRoll(els.profileTarget85.value);
    els.profileTarget88.value = canonical85 === null ? "" : formatPerRollInput(derivedEpic88PerRoll(canonical85));
    syncApprox(els.profileTarget85, els.profileTarget85Approx);
    syncApprox(els.profileTarget88, els.profileTarget88Approx);
  }

  // Switching the active target profile only changes which pair of targets
  // the benchmarks use. It intentionally works mid-enhancement: level, stage,
  // slots and rolls are all left exactly as they are.
  function setActiveTargetProfile(id) {
    const targetProfile = getTargetProfile(state.targetProfiles, id);
    if (!targetProfile || state.activeTargetProfileId === targetProfile.id) {
      render();
      return;
    }
    state.activeTargetProfileId = targetProfile.id;
    render();
    scheduleSave();
  }

  // Switching the active unit only changes the Useful tab evaluation; the
  // gear and every raw score are left exactly as they are.
  function setActiveUnit(id) {
    const unit = getUnit(state.units, id);
    state.activeUnitId = unit ? unit.id : null;
    render();
    scheduleSave();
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
        '<button class="slot-useful" type="button" data-role="slot-useful" data-slot="' + i +
        '" aria-pressed="false" title="Count this substat toward GS and the counted Bench">Count</button>' +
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
    const keepUseful = Boolean(state.slots[index] && state.slots[index].useful);
    state.slots[index] = { kind: kind, key: key, value: "", rolls: [], category: "none", useful: keepUseful };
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
      const options = flatRollOptions(currentProfile(), slot.key);
      const valid = options.some(function (v) { return String(v) === String(value); });
      if (valid) slot.rolls.push(String(value));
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

  function renderSlots(profile, score, usefulMode) {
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
      const usefulBtn = tr.querySelector('[data-role="slot-useful"]');
      const projection = tr.querySelector(".value-projection");

      const isValued = isPct || isFlat;
      base.hidden = !isValued;
      input.hidden = !isValued;
      marker.hidden = true;
      if (usefulBtn) {
        const marked = Boolean(slot.kind && slot.useful);
        usefulBtn.hidden = !slot.kind;
        usefulBtn.classList.toggle("is-active", marked);
        usefulBtn.setAttribute("aria-pressed", String(marked));
        usefulBtn.title = marked
          ? "Counted: included in GS and the counted Bench (click to unmark)"
          : "Count this substat: GS and Bench then cover counted substats only";
      }
      tr.classList.toggle("is-useful", Boolean(slot.kind && slot.useful));

      if (isValued) {
        const sig = profile.key + "|" + slot.kind + "|" + slot.key;
        if (pickerSignatures[i] !== sig) {
          pickerSignatures[i] = sig;
          base.innerHTML = selectMarkup(isPct ? rollOptions(profile, slot.key) : flatRollOptions(profile, slot.key), "base");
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

      const rowsSig = profile.key + "|" + slot.kind + "|" + slot.key + "|" + slot.rolls.join(",");
      const container = tr.querySelector('[data-role="slot-rolls"]');
      if (chipSignatures[i] !== rowsSig) {
        chipSignatures[i] = rowsSig;
        const options = isPct ? rollOptions(profile, slot.key) : flatRollOptions(profile, slot.key);
        const flatTag = "FLAT";
        const flatClass = " is-flat";
        container.innerHTML = slot.rolls
          .map(function (roll, index) {
            if (isFlat) {
              return (
                '<div class="plus3-chip">' +
                '<span class="chip-tag' + flatClass + '">' + flatTag + "</span>" +
                '<span class="chip-index">' + (index + 1) + "</span>" +
                '<select class="roll-select chip-roll" data-role="chip-roll" data-slot="' + i +
                '" data-index="' + index + '">' +
                options.map(function (v) { return '<option value="' + v + '">' + v + "</option>"; }).join("") +
                "</select>" +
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
        if (isValued) {
          Array.prototype.forEach.call(container.querySelectorAll('[data-role="chip-roll"]'), function (select, index) {
            select.value = slot.rolls[index];
          });
        }
      }

      const pointsCell = tr.querySelector(".points-cell");
      const row = isPct
        ? score.rows.find(function (item) { return item.key === slot.key; })
        : null;
      const points = usefulMode
        ? (!slot.useful ? 0 : isFlat ? flatSlotPoints(profile, slot) : row ? row.points : 0)
        : row ? row.points : 0;
      pointsCell.textContent = fmt(points);
      pointsCell.classList.toggle("is-zero", points === 0);
      tr.classList.toggle("has-plus3", slot.rolls.length > 0);
    });
  }

  function syncAddRollControls(profile, displayStage, scoreTotal, usefulTotal) {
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
          const options = flatRollOptions(profile, slot.key);
          panel.value.innerHTML = options
            .map(function (value) { return '<option value="' + value + '">' + value + "</option>"; })
            .join("");
          panel.value.value = options.length ? String(options[0]) : "";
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
      panel.tallyScore.textContent = fmt(usefulTotal != null ? usefulTotal : scoreTotal);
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
        });
      });
    });
    const html = entries.length
      ? entries
          .map(function (entry) {
            const classes = "log-entry" +
              (entry.flat ? " is-flat" : "");
            const value = entry.flat
              ? '<span class="log-value">' + (parseValue(entry.value) > 0 ? "+" + fmt(parseValue(entry.value)) : "FLAT") + "</span>"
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
    return profile.key === "epic88" ? "GS scoring" : "8-point system";
  }

  // Benchmarks show the active target profile only: one card per gear level,
  // each using that profile's target for the level.
  function buildBenchmarkCards() {
    els.benchGrid.innerHTML = "";
    const targetProfile = activeTargetProfile();
    Object.values(PROFILES).forEach(function (profile) {
      const target = targetProfile && targetProfile.perRoll
        ? resolvePerRoll(profile, targetProfile.perRoll[profile.key])
        : profile.perRoll;
      const storedTarget = targetProfile && targetProfile.perRoll
        ? targetProfile.perRoll[profile.key]
        : target;
      const rows = buildBenchmarkTable(profile, storedTarget);
      const card = document.createElement("article");
      card.className = "bench-card";
      card.dataset.gearProfile = profile.key;
      card.innerHTML =
        '<div class="bench-card-head">' +
        "<div><span class=\"bench-kicker\">" + escapeHtml(targetProfile ? targetProfile.name : "") + " · " + benchmarkSystem(profile) + "</span><h3>" + profile.label + "</h3></div>" +
        '<span class="bench-badge">' + fmt(target) + " / roll</span>" +
        "</div>" +
        '<div class="bench-facts">' +
        "<span>" + profile.baseRolls + " base rolls</span>" +
        "<span>" + totalRolls(profile) + " at +15</span>" +
        "<span>max " + (profile.key === "epic88" ? "9–10 GS pts" : profile.maxRollPoints + " pts") + "</span>" +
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
    // GS scoring: the same (Lv 85) formula applies at both levels.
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
      const base = detail.benchFormula
        ? detail.benchFormula + " = " + fmt(row.benchmark) + " Bench"
        : row.rolls + " rolls × " + fmt(detail.target) + " = " + fmt(row.benchmark) + " Bench";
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
        "Best-case = current score + " + (profile.key === "epic88" ? fmt(profile.maxRollPoints) + " pts (average max)" : profile.maxRollPoints + " pts") +
        " per remaining roll (" + remaining + " to +15). A stage is reachable when its best-case meets its benchmark.";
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

  function renderUnitControls() {
    const unit = activeUnit();
    const sig = state.units
      .map(function (u) { return u.id + ":" + u.name + ":" + u.usefulStats.join(",") + ":" + (u.prio ? "prio" : ""); })
      .join("|");
    if (els.unitSelect) {
      if (sig !== unitSelectSignature) {
        els.unitSelect.innerHTML =
          '<option value="">— no unit —</option>' +
          state.units
            .map(function (u) { return '<option value="' + escapeHtml(u.id) + '">' + escapeHtml(u.name) + "</option>"; })
            .join("");
      }
      els.unitSelect.value = unit ? unit.id : "";
    }
    unitSelectSignature = sig;
    const hasUnit = Boolean(unit);
    els.unitEdit.disabled = !hasUnit;
    els.unitDuplicate.disabled = !hasUnit;
    els.unitDelete.disabled = !hasUnit;
    els.unitDelete.title = hasUnit ? "Delete the active unit" : "";
    els.unitChip.hidden = !hasUnit;
    if (hasUnit) els.unitChip.textContent = unit.name + " · " + unit.usefulStats.length + " useful" + (unit.prio ? " · prio" : "");
  }

  function flatSlotPoints(profile, slot) {
    if (!profile || profile.level !== 85 || slot.kind !== "flat") return 0;
    const rolls = Array.isArray(slot.rolls) ? slot.rolls : [];
    const total = parseValue(slot.value) + rolls.reduce(function (sum, roll) { return sum + parseValue(roll); }, 0);
    if (total > 0) return flatGsPointsForValue(slot.key, total);
    return (1 + rolls.length) * flatGsPerRoll(profile, slot.key);
  }

  const PRIO_LABELS = { atk: "Atk", hp: "Hp", def: "Def", spd: "Spd", cc: "Cr", cd: "Cd", eff: "Eff", er: "Res" };

  function prioBreakdownLines(result) {
    return PRIO_KEYS
      .filter(function (key) { return result.rolls[key] !== 0 || result.contributions[key] !== 0; })
      .map(function (key) {
        const c = result.contributions[key];
        return "<li>" + PRIO_LABELS[key] + " " + fmt(result.rolls[key]) + " rolls → " + (c > 0 ? "+" : "") + fmt(c) + "</li>";
      })
      .join("");
  }

  // Subs-only prio for the gear being built, under a unit's prio config.
  // Recomputed on every render, so it tracks rolls, stage trims and edits
  // live through the enhancement process. No main stat, no set bonus.
  function gearPrioForUnit(profile, data, unit, displayStage) {
    if (!unit || !unit.prio) return null;
    const current = computePrio(prioInputFromGear(profile, data, null), unit.prio.base, unit.prio.weights, { includeMain: false });
    const projected = prioProjection(profile, data, unit.prio, current, displayStage);
    return { current: current, projected: projected };
  }

  // Explicit effective target/roll box: profile target in raw mode, the
  // counted-kinds average in count mode.
  function renderEffectiveTarget(profile, usefulMode, countedSlots, countedTarget, displayStage, target) {
    const body = els.effectiveTargetBody;
    if (!body) return;
    if (usefulMode && countedTarget != null) {
      const breakdown = countedTargetBreakdown(profile, countedSlots);
      const n = countedSlots.length;
      body.innerHTML =
        '<div class="prio-big">' + fmt(countedTarget) + ' <span class="muted">counted average · ' + n + " counted</span></div>" +
        '<ul class="prio-breakdown">' +
        breakdown.map(function (b) {
          return "<li>" + escapeHtml(b.label) + " " + fmt(b.avg) + "</li>";
        }).join("") +
        "</ul>" +
        (profile.level === 88
          ? "<div>+ reforge gain/roll <strong>" + fmt(countedReforgeGainPerRoll(profile, countedSlots)) + "</strong> <span class=\"muted\">(Lv85 average + reforge, like the Lv88 profile target)</span></div>"
          : "") +
        "<div>Bench now: <strong>" + fmt(countedTarget * (n + displayStage / 3)) + "</strong> · at +15: <strong>" +
        fmt(countedTarget * (n + 5)) + "</strong></div>";
      return;
    }
    body.innerHTML =
      '<div class="prio-big">' + fmt(target) + ' <span class="muted">profile target</span></div>' +
      (usefulMode
        ? '<p class="hint">Counted flats do not contribute to the average at Lv 88, so the profile target still applies.</p>'
        : '<p class="hint">Mark Count on substats to recalculate the target/roll from the counted kinds.</p>');
  }

  function renderGearPrio(profile, data, displayStage) {
    const body = els.gearPrioBody;
    if (!body) return;
    const unit = activeUnit();
    if (!unit || !unit.prio) {
      body.innerHTML = unit
        ? '<p class="hint">Unit <strong>' + escapeHtml(unit.name) + "</strong> has no prio config. Add one on the Useful tab (Edit unit → Fribbels prio) — weights and base stats can be imported from Fribbels.</p>"
        : '<p class="hint">Select a unit with a prio config (Useful tab → Edit unit) to see this gear\'s prio live while enhancing.</p>';
      return;
    }
    const gp = gearPrioForUnit(profile, data, unit, displayStage);
    const hasFlat = data.slots.some(function (s) { return s.kind === "flat"; });
    const proj = gp.projected;
    body.innerHTML =
      '<div class="prio-big">' + gp.current.priority + ' <span class="muted">prio · ' + escapeHtml(unit.name) + "</span></div>" +
      (proj.remaining > 0
        ? '<div>Best case at +15: <strong>' + proj.projectedPriority + "</strong> <span class=\"muted\">(" + proj.remaining +
          " rolls left × best +" + fmt(proj.perRollGain) + "/roll)</span></div>"
        : '<div class="muted">Gear is at +15 — current prio is final (subs only).</div>') +
      '<ul class="prio-breakdown">' + prioBreakdownLines(gp.current) + "</ul>" +
      '<p class="hint">Raw score ' + fmt(gp.current.score) + ", rounded per piece like Fribbels. Substats only — main stat and set bonuses never count here." +
      (hasFlat ? " Flat values are estimated from per-roll suggestions." : "") + "</p>";
  }

  // ---------- Fribbels Prio tab (live roster) ----------
  function prioBuilds() {
    if (!fribbelsLiveData || !Array.isArray(fribbelsLiveData.heroes)) return [];
    return fribbelsLiveData.heroes
      .map(function (hero) { return { hero: hero, build: prioBuildForHero(hero) }; })
      .filter(function (entry) { return entry.build; });
  }

  function renderPrioTab() {
    if (!els.prioRows) return;
    const q = (els.prioSearch && els.prioSearch.value || "").trim().toLowerCase();
    const sig = [fribbelsLiveAt ? fribbelsLiveAt.getTime() : 0, q, prioSelectedHeroId || "",
      fribbelsLiveData ? fribbelsLiveData.heroes.length : 0].join("|");
    if (sig === prioRenderSig) return;
    prioRenderSig = sig;
    if (!fribbelsLiveData) {
      els.prioRows.innerHTML = '<tr><td colspan="4" class="muted">No data yet. Press “Refresh from Fribbels”.</td></tr>';
      els.prioDetail.hidden = true;
      return;
    }
    const entries = prioBuilds().filter(function (entry) {
      return !q || String(entry.hero.name || "").toLowerCase().indexOf(q) !== -1;
    });
    els.prioRows.innerHTML = entries.length
      ? entries.map(function (entry) {
          const h = entry.hero;
          const cfg = entry.build.config;
          const weights = PRIO_KEYS.map(function (k) { return cfg.weights[k]; }).join(" / ");
          return (
            '<tr data-hero-id="' + escapeHtml(h.id) + '"' + (h.id === prioSelectedHeroId ? ' class="is-selected"' : "") + ">" +
            "<td>" + escapeHtml(h.name || "") + "</td>" +
            "<td><strong>" + entry.build.total + "</strong></td>" +
            "<td>" + weights + "</td>" +
            "<td>" + cfg.base.atk + " / " + cfg.base.hp + " / " + cfg.base.def + "</td>" +
            "</tr>"
          );
        }).join("")
      : '<tr><td colspan="4" class="muted">No heroes match the search.</td></tr>';

    const selected = entries.find(function (e) { return e.hero.id === prioSelectedHeroId; }) ||
      prioBuilds().find(function (e) { return e.hero.id === prioSelectedHeroId; });
    if (!selected) {
      els.prioDetail.hidden = true;
      return;
    }
    const cfg = selected.build.config;
    els.prioDetail.hidden = false;
    els.prioDetail.innerHTML =
      "<h3>" + escapeHtml(selected.hero.name || "") + " — build prio " + selected.build.total + "</h3>" +
      '<div class="table-wrap"><table class="reach-table prio-table"><thead><tr>' +
      "<th>Slot</th><th>Set</th><th>Main</th><th>Prio</th><th>Weighted rolls</th></tr></thead><tbody>" +
      selected.build.pieces.map(function (p) {
        const parts = PRIO_KEYS
          .filter(function (k) { return p.contributions[k] !== 0; })
          .map(function (k) { return PRIO_LABELS[k] + " " + (p.contributions[k] > 0 ? "+" : "") + fmt(p.contributions[k]); })
          .join(" · ");
        return "<tr><td>" + escapeHtml(p.slot) + "</td><td>" + escapeHtml(p.set) + "</td><td>" +
          escapeHtml(p.mainType) + " " + escapeHtml(p.mainValue) + "</td><td><strong>" + p.priority +
          "</strong></td><td>" + (parts || "—") + "</td></tr>";
      }).join("") +
      "</tbody></table></div>" +
      '<p class="hint">Weights Atk/Hp/Def/Spd/Cr/Cd/Eff/Res = ' + PRIO_KEYS.map(function (k) { return cfg.weights[k]; }).join("/") +
      "; base " + cfg.base.atk + "/" + cfg.base.hp + "/" + cfg.base.def +
      (cfg.predictReforges ? "; reforged stats predicted like Fribbels" : "") +
      ". Main stat included, sets excluded — exactly Fribbels' prio.</p>";
  }

  async function fetchFribbelsLive() {
    if (els.prioStatus) els.prioStatus.textContent = "Loading Fribbels data…";
    const api = window.pywebview && window.pywebview.api;
    const errors = [];
    let data = null;
    let source = "";
    async function tryLivePost(path, body) {
      const r = await fetch("http://127.0.0.1:8130" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(path + " HTTP " + r.status);
      return r.json();
    }
    try {
      if (api && typeof api.read_fribbels_live === "function") {
        const res = await api.read_fribbels_live();
        if (res && res.ok && res.data) { data = res.data; source = "live Fribbels (localhost:8130)"; }
        else errors.push((res && res.error) || "Live read failed.");
      } else {
        const heroesRes = await tryLivePost("/heroes/getAllHeroes", { useReforgeStats: false });
        const itemsRes = await tryLivePost("/items/getAllItems", {});
        if (heroesRes && itemsRes && Array.isArray(heroesRes.heroes) && Array.isArray(itemsRes.items)) {
          data = { heroes: heroesRes.heroes, items: itemsRes.items };
          source = "live Fribbels (localhost:8130)";
        }
      }
    } catch (err) {
      errors.push("Live fetch failed: " + err.message);
    }
    if (!data) {
      try {
        if (api && typeof api.read_fribbels_data === "function") {
          const res = await api.read_fribbels_data();
          if (res && res.ok && res.data) { data = res.data; source = "fribbels_data.json (file fallback)"; }
          else errors.push((res && res.error) || "File read failed.");
        }
      } catch (err) {
        errors.push("File read failed: " + err.message);
      }
    }
    if (!data) {
      if (els.prioStatus) els.prioStatus.textContent = "Could not load Fribbels data. " + errors.join(" ");
      return;
    }
    fribbelsLiveData = data;
    fribbelsLiveSource = source;
    fribbelsLiveAt = new Date();
    prioRenderSig = "";
    if (els.prioStatus) {
      els.prioStatus.textContent = "Loaded " + data.heroes.length + " heroes / " + data.items.length +
        " items from " + source + " at " + fribbelsLiveAt.toLocaleTimeString() + "." +
        (data.heroes.length ? "" : " Fribbels is reachable but has no data loaded — open Fribbels and load your save first.");
    }
    populateUnitPrioImport();
    renderPrioTab();
  }

  function renderUsefulTab(profile, data, score, flatAdjustment, displayStage, target) {
    renderUnitControls();
    const unit = activeUnit();
    els.unitEmpty.hidden = Boolean(unit);
    els.unitBody.hidden = !unit;
    if (!unit) return;

    const useful = computeUsefulScore(profile, data.stats, data.plusThree, data.flats, data.flatRolls, unit.usefulStats);
    const rawTotal = score.total + flatAdjustment;
    const occupied = data.slots.filter(function (s) { return s.kind; });
    const lines = usefulLineCount(data.slots, unit.usefulStats);
    const countedRolls = countedUsefulRolls(profile, data.slots, unit.usefulStats);
    const pointsByKey = Object.create(null);
    score.rows.forEach(function (row) { pointsByKey[row.key] = row.points; });

    els.usefulRows.innerHTML = data.slots
      .map(function (slot, i) {
        const isUseful = Boolean(slot.kind) && isUsefulStat(unit.usefulStats, slot.kind, slot.key);
        const rawPoints = !slot.kind ? 0 : slot.kind === "flat" ? flatSlotPoints(profile, slot) : (pointsByKey[slot.key] || 0);
        const usefulPoints = isUseful ? rawPoints : 0;
        const rolls = !slot.kind ? "—" : String(1 + (Array.isArray(slot.rolls) ? slot.rolls.length : 0)) + " rolls";
        return (
          '<tr class="' + (isUseful ? "is-useful" : "") + '">' +
          "<td>" + (i + 1) + "</td>" +
          "<td>" + escapeHtml(slotLabel(slot)) + "</td>" +
          '<td class="' + (isUseful ? "useful-yes" : "") + '">' + (!slot.kind ? "—" : isUseful ? "Useful" : "—") + "</td>" +
          "<td>" + fmt(usefulPoints) + ' <span class="muted">(' + rolls + ")</span></td>" +
          "<td>" + fmt(rawPoints) + "</td>" +
          "</tr>"
        );
      })
      .join("");
    els.usefulTotal.textContent = fmt(useful.total);
    els.usefulRawTotal.textContent = fmt(rawTotal);

    const expectedRolls15 = expectedUsefulRolls(lines, occupied.length, 15);
    const expectedGs15 = expectedUsefulGs(profile, data.slots, unit.usefulStats, 15);
    const countedSlots = data.slots.filter(function (s) {
      return Boolean(s.kind) && isUsefulStat(unit.usefulStats, s.kind, s.key);
    });
    const countedTarget = countedTargetPerRoll(profile, countedSlots);
    const benchCurrent = countedTarget != null
      ? countedTarget * (lines + displayStage / 3)
      : usefulBenchmark(profile, storedTargetFor(profile), displayStage, lines);
    const share = rawTotal > 0 ? (useful.total / rawTotal) * 100 : 0;
    els.unitSummary.innerHTML =
      "<span>Unit <strong>" + escapeHtml(unit.name) + "</strong></span>" +
      "<span>Useful lines <strong>" + lines + " / " + occupied.length + "</strong></span>" +
      "<span>Counted useful rolls <strong>" + countedRolls + "</strong></span>" +
      "<span>Expected useful rolls at +15 <strong>" + fmt(expectedRolls15) + "</strong></span>" +
      "<span>Expected useful GS at +15 <strong>" + fmt(expectedGs15) + "</strong></span>" +
      "<span>Useful share of raw GS <strong>" + share.toFixed(1) + "%</strong></span>" +
      (countedTarget != null ? "<span>Counted target/roll <strong>" + fmt(countedTarget) + "</strong></span>" : "") +
      "<span>Bench at current stage <strong>" + fmt(benchCurrent) + "</strong></span>";
    const gp = gearPrioForUnit(profile, data, unit, displayStage);
    if (gp) {
      els.unitSummary.innerHTML +=
        "<span>Prio (subs) <strong>" + gp.current.priority + "</strong></span>" +
        "<span>Projected +15 prio <strong>" + gp.projected.projectedPriority + "</strong></span>";
    }

    const canGain = canGainUseful(profile, data.slots, unit.usefulStats);
    const rows = buildUsefulReachability(profile, displayStage, useful.total, storedTargetFor(profile), {
      hasGear: occupied.length > 0,
      canGainUseful: canGain,
      usefulLines: lines,
      countedTarget: countedTarget,
      benchDelta: lv88PenaltyDelta(),
    });
    els.usefulReachRows.innerHTML = rows
      .map(function (row) {
        const isCurrent = row.stage === displayStage;
        const classes = [isCurrent ? "is-current" : "", row.state === "past" ? "is-past" : ""].filter(Boolean).join(" ");
        const best = row.bestCase == null ? "—" : fmt(row.bestCase);
        const title = row.remaining + " remaining roll(s)";
        return (
          '<tr class="' + classes + '" data-stage="' + row.stage + '">' +
          "<td>" + formatStage(row.stage) + (isCurrent ? '<span class="now-tag">current</span>' : "") + "</td>" +
          "<td>" + row.rolls + "</td>" +
          "<td>" + fmt(row.benchmark) + "</td>" +
          '<td title="' + title + '">' + best + "</td>" +
          "<td>" + resultLabel(row) + "</td>" +
          "</tr>"
        );
      })
      .join("");
    const remaining = totalRolls(profile) - rollsAt(profile, displayStage);
    if (!occupied.length) {
      els.usefulReachNote.textContent = "Fill at least one slot (Calculator tab) to calculate useful reachability. The useful Bench is Target / roll × (useful lines + stage/3).";
    } else if (remaining <= 0) {
      els.usefulReachNote.textContent = "This gear is at +15; no further upgrades remain. Useful Bench = Target / roll × (5 + useful lines).";
    } else if (canGain) {
      els.usefulReachNote.textContent = "Useful Bench = Target / roll × (useful lines + stage/3). Best-case useful GS = current useful GS + " + fmt(profile.maxRollPoints) + " pts per remaining roll (" + remaining + " to +15), assuming every remaining roll lands on a useful substat at maximum value.";
    } else {
      els.usefulReachNote.textContent = "Useful Bench = Target / roll × (useful lines + stage/3). No remaining enhancement roll can add useful GS (no useful line present), so useful best case stays at the current useful GS.";
    }
    renderUsefulModGem(profile, data, displayStage, unit);
  }

  // Per-category Greater mod gem projections scored by useful points. The
  // selector above shares state.modGemMode with the Mod gem tab; each table
  // uses the useful Bench for its post-conversion useful line count and
  // starts from that conversion's projected useful score.
  function renderUsefulModGem(profile, data, displayStage, unit) {
    const container = els.usefulModGemConversions;
    if (!container) return;
    if (profile.level !== 85) {
      container.innerHTML = '<p class="mod-plan-empty">Mod gems apply to Lv 85 gear only.</p>';
      return;
    }
    if (state.modGemMode === "off") {
      container.innerHTML = '<p class="mod-plan-empty">Gem is Off — choose Same stat or Any stat to project useful conversions.</p>';
      return;
    }
    const remaining = totalRolls(profile) - rollsAt(profile, displayStage);
    const conversions = usefulModConversions(
      profile, data.stats, data.plusThree, data.flats, data.flatRolls,
      remaining, state.modGemMode, unit.usefulStats
    );
    if (!conversions.length) {
      container.innerHTML = '<p class="mod-plan-empty">No conversion is possible with the current substats at this stage.</p>';
      return;
    }
    renderUsefulModTables(container, conversions, profile, displayStage);
  }

  // One useful reachability table per conversion: projected useful score,
  // useful Bench for the post-conversion line count. Shared by the Useful
  // tab and (in Calculator useful mode) the Mod gem tab.
  function renderUsefulModTables(container, conversions, profile, displayStage) {
    container.innerHTML = conversions
      .map(function (conv, index) {
        return (
          '<section class="sheet-panel conversion-panel" data-conversion="' + conv.key + '">' +
          '<div class="panel-heading compact"><h2>' + escapeHtml(conv.label) + "</h2>" +
          '<span class="conversion-flow">' + escapeHtml(conv.sourceLabel) + " \u2192 " + escapeHtml(conv.targetLabel) + "</span></div>" +
          '<div class="table-wrap"><table class="reach-table">' +
          "<thead><tr><th>Stage</th><th>Rolls</th><th>Bench</th><th>Best case</th><th>Result</th></tr></thead>" +
          '<tbody data-useful-modgem-rows="' + index + '"></tbody></table></div>' +
          '<p class="hint" data-useful-modgem-note="' + index + '"></p>' +
          "</section>"
        );
      })
      .join("");
    conversions.forEach(function (conv, index) {
      const rows = buildUsefulReachability(profile, displayStage, conv.projectedUsefulScore, storedTargetFor(profile), {
        hasGear: true,
        canGainUseful: conv.canGainAfter,
        usefulLines: conv.usefulLinesAfter,
        countedTarget: conv.countedTarget,
        benchDelta: lv88PenaltyDelta(),
      });
      container.querySelector('[data-useful-modgem-rows="' + index + '"]').innerHTML = rows
        .map(function (row) {
          const isCurrent = row.stage === displayStage;
          const classes = [isCurrent ? "is-current" : "", row.state === "past" ? "is-past" : ""].filter(Boolean).join(" ");
          const best = row.bestCase == null ? "\u2014" : fmt(row.bestCase);
          return (
            '<tr class="' + classes + '" data-stage="' + row.stage + '">' +
            "<td>" + formatStage(row.stage) + (isCurrent ? '<span class="now-tag">current</span>' : "") + "</td>" +
            "<td>" + row.rolls + "</td>" +
            "<td>" + fmt(row.benchmark) + "</td>" +
            "<td>" + best + "</td>" +
            "<td>" + resultLabel(row) + "</td>" +
            "</tr>"
          );
        })
        .join("");
      container.querySelector('[data-useful-modgem-note="' + index + '"]').textContent =
        conv.detail + " \u00b7 Projected useful GS " + fmt(conv.projectedUsefulScore) + " \u00b7 Useful Bench for " + conv.usefulLinesAfter + " useful line(s) after conversion. " +
        (conv.canGainAfter
          ? "Remaining rolls can still land on a useful substat after this conversion."
          : "No remaining roll can add useful GS after this conversion.");
    });
  }

  function renderModGemTab(profile, score, hasStats, stage, target, flatAdjustment, data, usefulMode, markedStats, usefulCalc) {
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
        eligible.push(FLAT_LABELS[key] + " (base roll only)");
      }
    });

    // Useful mirror: when the Calculator is in useful mode (slots marked),
    // the live panel scores the best conversion by useful points instead.
    if (usefulMode && profile.level === 85 && usefulCalc) {
      const best = state.modGemMode !== "off" && (hasStats || flatCount > 0)
        ? bestUsefulModConversion(profile, data.stats, data.plusThree, data.flats, data.flatRolls, remaining, state.modGemMode, markedStats, true)
        : null;
      let uReason = null;
      if (state.modGemMode === "off") uReason = "Gem is Off \u2014 choose Same stat or Any stat to project a useful conversion.";
      else if (!hasStats && flatCount === 0) uReason = "Fill a slot with a substat first.";
      else if (!best || best.usefulDelta <= 1e-9) uReason = "No eligible base roll can be modded for a useful gain at this stage.";
      let live =
        '<div class="modgem-live-head">Live at ' + formatStage(stage) + " \u00b7 Useful mode (" + markedStats.length + " marked)</div>" +
        '<div class="modgem-live-row">' +
        "<span>Useful GS <strong>" + fmt(usefulCalc.total) + "</strong></span>" +
        "<span>Remaining rolls <strong>" + remaining + "</strong></span>" +
        "<span>Eligible sources <strong>" + (eligible.length ? eligible.join(", ") : "none") + "</strong></span>" +
        "</div>";
      if (!uReason) {
        live +=
          '<div class="modgem-live-row">' +
          "<span>Useful gain <strong>+" + fmt(best.usefulDelta) + "</strong></span>" +
          "<span>Projected useful GS <strong>" + fmt(best.projectedUsefulScore) + "</strong></span>" +
          "</div>";
      } else {
        live += '<div class="modgem-live-empty">' + uReason + "</div>";
      }
      els.modGemLive.innerHTML = live;
      if (!uReason) {
        const modeText = state.modGemMode === "same" ? "Same stat" : "Any stat";
        els.modPlan.innerHTML =
          '<div class="mod-plan-head"><strong>Greater mod gem \u00b7 ' + modeText +
          '</strong><span>Useful mode \u00b7 1 base roll kept</span></div>' +
          '<div class="mod-plan-flow">' +
          '<span class="mod-plan-label">FROM</span>' +
          '<span class="mod-plan-stat">' + escapeHtml(best.sourceLabel) + "</span>" +
          '<span class="mod-plan-arrow">\u2192</span>' +
          '<span class="mod-plan-label">TO</span>' +
          '<span class="mod-plan-stat">' + escapeHtml(best.targetLabel) + "</span>" +
          '<span class="mod-plan-gain">Useful +' + fmt(best.usefulDelta) + " pts</span>" +
          "</div>";
      } else {
        els.modPlan.innerHTML =
          '<div class="mod-plan-head"><strong>Greater mod gem</strong></div>' +
          '<div class="mod-plan-empty">' + uReason + "</div>";
      }
      return;
    }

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
    if (!gem || (!gem.score && !gem.flat)) {
      live += '<div class="modgem-live-empty">' + reason + "</div>";
    }
    els.modGemLive.innerHTML = live;

    if (gem) {
      const modeText = state.modGemMode === "same" ? "Same stat" : "Any stat";
      const flatOnly = !gem.score && gem.flat;
      const bonus = gem.flat ? gem.flat.scoreBonus : 0;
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
  // so the Mod gem tab can render the same set.
  function renderConversionTables(container, profile, score, hasStats, stage, target, flatAdjustment, data, usefulMode, markedStats) {
    const remaining = totalRolls(profile) - rollsAt(profile, stage);
    // Useful mirror: same per-category tables, scored by useful points and
    // respecting the Off/Same/Any selector (as on the Useful tab).
    if (usefulMode && profile.level === 85) {
      if (state.modGemMode === "off") {
        container.innerHTML =
          '<div class="sheet-panel conversion-panel">' +
          '<p class="mod-plan-empty">Gem is Off \u2014 choose Same stat or Any stat to project useful conversions.</p></div>';
        return;
      }
      const usefulConversions = usefulModConversions(
        profile, data.stats, data.plusThree, data.flats, data.flatRolls,
        remaining, state.modGemMode, markedStats, true
      );
      if (!usefulConversions.length) {
        container.innerHTML =
          '<div class="sheet-panel conversion-panel">' +
          '<p class="mod-plan-empty">No conversion is possible with the current substats at this stage.</p></div>';
        return;
      }
      renderUsefulModTables(container, usefulConversions, profile, stage);
      return;
    }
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
          label: "mod: flat added",
          points: conv.flatBonusAdded,
        });
      }
      const rows = buildReachability(
        profile,
        stage,
        score.total,
        hasStats,
        storedTargetFor(profile),
        countPresentFlats(data.flats),
        data.flatRolls,
        data.flats,
        {
          scoreDelta: conv.scoreDelta,
          benchDelta: conv.benchDelta + lv88PenaltyDelta(),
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

  function renderModgemConversions(profile, score, hasStats, stage, target, flatAdjustment, data, usefulMode, markedStats) {
    renderConversionTables(els.modgemConversions, profile, score, hasStats, stage, target, flatAdjustment, data, usefulMode, markedStats);
  }

  // Gear snapshot for Fribbels sync: level, stage and the four slots.
  function gearSnapshot() {
    return {
      level: state.level,
      rarity: state.rarity,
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
    };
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
    if (occupied.length !== currentProfile().baseRolls) {
      flashStatus("Sync needs " + currentProfile().baseRolls + " substats", false);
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
      const storedTotal = parseValue(slot.value) + slot.rolls.reduce(function (sum, roll) { return sum + parseValue(roll); }, 0);
      input.value = String(storedTotal > 0 ? Math.round(storedTotal) : fribbelsFlatSuggestion(state.level, slot.key, rolls));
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
      const hasLiveBridge = api && typeof api.read_fribbels_live === "function";
      let data = { heroes: [], items: [] };
      let liveOk = false;
      if (hasLiveBridge) {
        // Live-or-nothing: never merge into a fribbels_data.json snapshot,
        // which could be older than Fribbels' current state and would roll
        // back scanner/editor changes when loaded back into Fribbels.
        let live = null;
        try {
          live = await api.read_fribbels_live();
        } catch (err) {
          live = null;
        }
        if (live && live.ok && live.data && (live.data.heroes || []).length) {
          data = live.data;
          liveOk = true;
        } else if (live && live.ok) {
          showSyncError("Fribbels is running but no save is loaded there yet. Load your save in Fribbels, then Sync again — the gear goes straight in, no import needed. Nothing was written.");
          return;
        } else {
          showSyncError("Fribbels isn't running. Open Fribbels (your save loads automatically), then Sync again — the gear goes straight in, no import needed. Nothing was written.");
          return;
        }
      }
      // Additive sync: every sync creates a new piece with a fresh id.
      // Previously synced pieces are never reused/overwritten or deleted.
      const item = toFribbelsItem(gearSnapshot(), meta, {
        flatValues: flatValues,
        items: data.items,
      });
      if (liveOk) {
        if (typeof api.sync_fribbels_live !== "function") {
          showSyncError("This app build cannot sync live to Fribbels. Restart E7 Gear Sheet (rebuild the exe) and try again. Nothing was written.");
          return;
        }
        const synced = await api.sync_fribbels_live(item);
        if (!synced || !synced.ok) {
          showSyncError((synced && synced.error) || "Live sync to Fribbels failed.");
          return;
        }
        state.lastFribbelsItemId = item.id;
        state.lastFribbelsMeta = meta;
        closeFribbelsSync();
        scheduleSave();
        flashStatus(
          "Synced live to Fribbels ✓" +
            (synced.warning ? " — " + synced.warning : ""),
          true
        );
        return;
      }
      // Browser-only mode (no desktop bridge, so no live Fribbels access):
      // download a gear-only fribbels_data.json as before.
      const merged = mergeFribbelsData(data, item, null);
      const blob = new Blob([JSON.stringify(merged.data)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "fribbels_data.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      state.lastFribbelsItemId = item.id;
      state.lastFribbelsMeta = meta;
      closeFribbelsSync();
      scheduleSave();
      flashStatus("Downloaded fribbels_data.json (browser mode: no heroes)", true);
    } catch (err) {
      showSyncError(err && err.message ? err.message : String(err));
    } finally {
      els.syncConfirm.disabled = false;
    }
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
      const rolls = Number(data.flatRolls[key]) || 0;
      lines.push(FLAT_LABELS[key] + " base roll" + (rolls ? " + " + rolls + " roll" + (rolls === 1 ? "" : "s") : ""));
    });
    return lines;
  }

  function renderBenchmarks(profile, stage) {
    els.benchGrid.querySelectorAll(".bench-card").forEach(function (card) {
      const active = card.dataset.gearProfile === profile.key;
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
    const target = activeTargetFor(profile);
    const score = computeScore(profile, effectiveStats(data.stats, data.plusThree));
    const flatCount = countPresentFlats(data.flats);
    const flatParts = flatAdjustmentParts(profile, data.flats, data.flatRolls, target);
    const flatAdjustment = resolveFlatAdjustment(profile, flatCount, target, data.flatRolls, data.flats);
    const hasStats = score.rows.some(function (row) { return row.value > 0; });
    const displayStage = effectiveStage(state.stage, totalRollCount());
    // Gear-local useful marks (rows toggled Useful above): any mark switches
    // the Calculator evaluation to the useful method for the marked slots.
    const markedStats = markedUsefulStats(data.slots);
    const usefulMode = markedStats.length > 0;
    const usefulCalc = usefulMode
      ? computeUsefulScore(profile, data.stats, data.plusThree, data.flats, data.flatRolls, markedStats)
      : null;

    setSelected(els.levelControl, "level", state.level, false);
    if (els.rarityControl) {
      els.rarityControl.querySelectorAll("button").forEach(function (btn) {
        const disabled = state.level === 88 && btn.dataset.rarity === "Heroic";
        btn.disabled = disabled;
        btn.title = disabled ? "Lv 88 Heroic gear is not part of this model" : "";
      });
      setSelected(els.rarityControl, "rarity", state.rarity, true);
    }
    if (els.lv88SlotControl) {
      const at88 = state.level === 88;
      els.lv88SlotControl.querySelectorAll("button").forEach(function (btn) {
        btn.disabled = !at88;
        btn.title = at88 ? "" : "Lv88 flat main penalty applies at Lv 88 only";
      });
      setSelected(els.lv88SlotControl, "lv88slot", state.lv88MainSlot || "", true);
      if (els.lv88PenaltyApply) {
        const canApply = at88 && Boolean(state.lv88MainSlot);
        els.lv88PenaltyApply.disabled = !canApply;
        els.lv88PenaltyApply.classList.toggle("is-active", Boolean(state.lv88MainPenaltyApply));
        els.lv88PenaltyApply.setAttribute("aria-pressed", String(Boolean(state.lv88MainPenaltyApply)));
        els.lv88PenaltyApply.title = !at88
          ? "Lv88 flat main penalty applies at Lv 88 only"
          : !state.lv88MainSlot
          ? "Pick Weapon or Helmet first"
          : "Adjust every Bench by the Lv88-vs-reforged main difference";
      }
      if (els.lv88PenaltyNote) {
        const delta = lv88PenaltyDelta();
        els.lv88PenaltyNote.hidden = delta === 0;
        if (delta !== 0) {
          els.lv88PenaltyNote.textContent =
            "Bench +" + fmt(delta) + " GS (" + state.lv88MainSlot + " Lv88 flat main below reforged Lv85 — substats must compensate)";
        }
      }
    }
    setSelected(els.enhanceControl, "stage", displayStage, false);
    const occupiedCount = state.slots.filter(function (slot) { return Boolean(slot.kind); }).length;
    const canSync = displayStage === 15 && occupiedCount === profile.baseRolls;
    els.syncToFribbels.disabled = !canSync;
    els.syncToFribbels.title = canSync
      ? "Send this +15 gear straight into Fribbels (Fribbels must be open with your save loaded)"
      : displayStage !== 15
      ? "Only +15 gear can be synced to Fribbels"
      : "Fribbels sync needs exactly " + profile.baseRolls + " substats for " + profile.label;
    els.modGemControl.querySelectorAll("button").forEach(function (btn) {
      btn.disabled = profile.level !== 85;
      btn.title = profile.level !== 85 ? "Mod gems only apply to Lv 85 gear" : "";
    });
    setSelected(els.modGemControl, "modGem", state.modGemMode, true);
    if (els.usefulModGemControl) {
      els.usefulModGemControl.querySelectorAll("button").forEach(function (btn) {
        btn.disabled = profile.level !== 85;
        btn.title = profile.level !== 85 ? "Mod gems only apply to Lv 85 gear" : "";
      });
      setSelected(els.usefulModGemControl, "modGem", state.modGemMode, true);
    }

    els.formulaText.textContent = formulaFor(state.level);
    const activeProfile = activeTargetProfile();
    els.profileChip.textContent = profile.label + (activeProfile ? " · " + activeProfile.name : "");
    const targetKey = (activeProfile ? activeProfile.id : "") + "|" + profile.key;
    if (targetKey !== targetInputProfileKey || document.activeElement !== els.targetPerRoll) {
      targetInputProfileKey = targetKey;
      els.targetPerRoll.value = storedTargetInput(profile);
    }
    syncApprox(els.targetPerRoll, els.targetPerRollApprox);
    renderProfileControls();
    els.rollCount.textContent = rollsAt(profile, displayStage) + " / " + totalRolls(profile);
    els.totalScore.textContent = fmt(usefulMode ? usefulCalc.total : score.total + flatAdjustment);
    if (els.totalLabel) els.totalLabel.textContent = usefulMode ? "TOTAL COUNTED GS" : "TOTAL GEAR SCORE";

    renderSlots(profile, score, usefulMode);
    els.flatNote.hidden = flatAdjustment === 0;
    els.flatNote.textContent = flatAdjustment > 0
      ? "Flats add Fribbels GS points (coefficient × value — entered roll values when present, estimated otherwise; per roll: Flat ATK " + fmt(flatGsPerRoll(profile, "atk")) +
        ", Flat DEF " + fmt(flatGsPerRoll(profile, "def")) + ", Flat HP " + fmt(flatGsPerRoll(profile, "hp")) + "). Flats add " +
        fmt(flatAdjustment) + " (" +
        flatParts.map(function (part) { return part.label + " = " + fmt(part.points); }).join("; ") + "). The Bench is unchanged."
      : "";

    syncAddRollControls(profile, displayStage, score.total + flatAdjustment, usefulMode ? usefulCalc.total : null);
    renderRollLog();
    const countedSlots = usefulMode
      ? data.slots.filter(function (s) { return Boolean(s.kind) && markedStats.indexOf(s.kind + ":" + s.key) !== -1; })
      : [];
    const countedTarget = usefulMode ? countedTargetPerRoll(profile, countedSlots) : null;
    const penaltyDelta = lv88PenaltyDelta();
    const reachRows = usefulMode
      ? buildUsefulReachability(profile, displayStage, usefulCalc.total, storedTargetFor(profile), {
          hasGear: occupiedCount > 0,
          canGainUseful: canGainUseful(profile, data.slots, markedStats),
          usefulLines: markedStats.length,
          countedTarget: countedTarget,
          benchDelta: penaltyDelta,
        })
      : buildReachability(
          profile,
          displayStage,
          score.total,
          hasStats,
          storedTargetFor(profile),
          flatCount,
          data.flatRolls,
          data.flats,
          { benchDelta: penaltyDelta }
        );
    const reachDetail = usefulMode
      ? {
          target: countedTarget != null ? countedTarget : target,
          benchFormula: countedTarget != null
            ? "counted target " + fmt(countedTarget) + " × (" + markedStats.length + " counted + stage/3)"
            : null,
          parts: [],
          adjustment: 0,
          extraNote: "Count mode: only the " + markedStats.length + " counted substat(s) count; target/roll recalculated as their average (" +
            (countedTarget != null ? fmt(countedTarget) : fmt(target)) + "), Bench = that × (counted + stage/3). Clear all Count marks to return to raw scoring.",
        }
      : {
          target: target,
          parts: flatParts,
          adjustment: flatAdjustment,
        };
    renderReach(reachRows, profile, displayStage, reachDetail);
    renderGearPrio(profile, data, displayStage);
    renderEffectiveTarget(profile, usefulMode, countedSlots, countedTarget, displayStage, target);
    renderPrioTab();
    renderUsefulTab(profile, data, score, flatAdjustment, displayStage, target);
    renderModGemTab(profile, score, hasStats, displayStage, target, flatAdjustment, data, usefulMode, markedStats, usefulCalc);
    renderModgemConversions(profile, score, hasStats, displayStage, target, flatAdjustment, data, usefulMode, markedStats);
    buildBenchmarkCards();
    renderBenchmarks(profile, displayStage);
  }

  // Keep both profile selectors (Calculator setup bar and Benchmarks header)
  // in sync with the one active profile. Options are rebuilt only when the
  // profile list itself changes, so an open dropdown is not clobbered.
  function renderProfileControls() {
    const activeProfile = activeTargetProfile();
    const sig = state.targetProfiles
      .map(function (profile) { return profile.id + ":" + profile.name; })
      .join("|");
    [els.profileSelect, els.benchmarkProfileSelect].forEach(function (select) {
      if (!select) return;
      if (sig !== profileSelectSignature) {
        select.innerHTML = state.targetProfiles
          .map(function (profile) {
            return '<option value="' + escapeHtml(profile.id) + '">' + escapeHtml(profile.name) + "</option>";
          })
          .join("");
      }
      select.value = activeProfile ? activeProfile.id : "";
    });
    profileSelectSignature = sig;
    const canDelete = activeProfile && canDeleteTargetProfile(state.targetProfiles, activeProfile.id);
    const hasActive = Boolean(activeProfile);
    els.profileEdit.disabled = !hasActive;
    els.profileDuplicate.disabled = !hasActive;
    els.profileDelete.disabled = !canDelete;
    els.profileDelete.title = !hasActive
      ? ""
      : activeProfile.id === DEFAULT_TARGET_PROFILE_ID
      ? "The Default profile cannot be deleted"
      : !canDelete
      ? "The last profile cannot be deleted"
      : "Delete the active profile";
  }

  function uniqueProfileName(base, excludeId) {
    const taken = Object.create(null);
    state.targetProfiles.forEach(function (profile) {
      if (profile.id !== excludeId) taken[profile.name.toLowerCase()] = true;
    });
    if (!taken[base.toLowerCase()]) return base;
    let n = 2;
    while (taken[(base + " (" + n + ")").toLowerCase()]) n += 1;
    return base + " (" + n + ")";
  }

  function newProfileId() {
    let id = "";
    do {
      id = "profile-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    } while (state.targetProfiles.some(function (profile) { return profile.id === id; }));
    return id;
  }

  function showProfileError(message) {
    els.profileError.textContent = message;
    els.profileError.hidden = !message;
  }

  function closeProfileDialog() {
    if (typeof els.profileDialog.close === "function") {
      if (els.profileDialog.open) els.profileDialog.close();
    } else {
      els.profileDialog.removeAttribute("open");
    }
  }

  function openProfileDialog(mode) {
    const activeProfile = activeTargetProfile();
    if (!activeProfile && mode !== "new") return;
    profileDialogMode = mode;
    profileDialogTargetId = activeProfile ? activeProfile.id : null;
    showProfileError("");
    const isDelete = mode === "delete";
    els.profileFields.hidden = isDelete;
    els.profileConfirm.className = isDelete ? "button danger" : "button primary";
    if (mode === "new") {
      els.profileDialogTitle.textContent = "New profile";
      els.profileDialogSummary.textContent = "A profile stores one Target / roll for Lv 85 and one for Lv 88.";
      els.profileName.value = "";
      els.profileTarget85.value = formatPerRollInput(PROFILES.epic85.perRoll);
      els.profileTarget88.value = formatPerRollInput(PROFILES.epic88.perRoll);
      els.profileConfirm.textContent = "Create profile";
    } else if (mode === "duplicate") {
      els.profileDialogTitle.textContent = "Duplicate profile";
      els.profileDialogSummary.textContent = "Copy of \"" + activeProfile.name + "\" — adjust the name and targets if you like.";
      els.profileName.value = uniqueProfileName(activeProfile.name + " copy", null);
      els.profileTarget85.value = formatPerRollInput(activeProfile.perRoll.epic85);
      els.profileTarget88.value = formatPerRollInput(activeProfile.perRoll.epic88);
      els.profileConfirm.textContent = "Create duplicate";
    } else if (mode === "edit") {
      els.profileDialogTitle.textContent = "Edit profile";
      els.profileDialogSummary.textContent = "Changes apply to this profile only, at any enhancement stage.";
      els.profileName.value = activeProfile.name;
      els.profileTarget85.value = formatPerRollInput(activeProfile.perRoll.epic85);
      els.profileTarget88.value = formatPerRollInput(activeProfile.perRoll.epic88);
      els.profileConfirm.textContent = "Save profile";
    } else {
      els.profileDialogTitle.textContent = "Delete profile";
      els.profileDialogSummary.textContent =
        "Delete \"" + activeProfile.name + "\" (Lv 85 " + fmt(resolvePerRoll(PROFILES.epic85, activeProfile.perRoll.epic85)) +
        " / roll, Lv 88 " + fmt(resolvePerRoll(PROFILES.epic88, activeProfile.perRoll.epic88)) + " / roll)? This cannot be undone.";
      els.profileConfirm.textContent = "Delete profile";
    }
    if (!isDelete) {
      syncDialog88From85();
    }
    if (typeof els.profileDialog.showModal === "function") {
      if (!els.profileDialog.open) els.profileDialog.showModal();
    } else {
      els.profileDialog.setAttribute("open", "");
    }
    if (!isDelete) els.profileName.focus();
  }

  function confirmProfileDialog(event) {
    event.preventDefault();
    const mode = profileDialogMode;
    if (mode === "delete") {
      const id = profileDialogTargetId;
      if (!canDeleteTargetProfile(state.targetProfiles, id)) {
        showProfileError("This profile cannot be deleted.");
        return;
      }
      state.targetProfiles = state.targetProfiles.filter(function (profile) { return profile.id !== id; });
      if (state.activeTargetProfileId === id) {
        const fallback = getTargetProfile(state.targetProfiles, DEFAULT_TARGET_PROFILE_ID);
        state.activeTargetProfileId = fallback ? fallback.id : state.targetProfiles[0].id;
      }
      closeProfileDialog();
      render();
      scheduleSave();
      flashStatus("Profile deleted", false);
      return;
    }
    const name = els.profileName.value.trim();
    if (!name) {
      showProfileError("Enter a profile name.");
      els.profileName.focus();
      return;
    }
    const excludeId = mode === "edit" ? profileDialogTargetId : null;
    const duplicate = state.targetProfiles.some(function (profile) {
      return profile.id !== excludeId && profile.name.toLowerCase() === name.toLowerCase();
    });
    if (duplicate) {
      showProfileError("A profile with that name already exists.");
      els.profileName.focus();
      return;
    }
    const target85 = canonicalPerRoll(els.profileTarget85.value);
    if (target85 === null) {
      showProfileError("Lv 85 target must be a positive number or fraction (e.g. 227/35). Lv 88 is derived from it automatically.");
      return;
    }
    const perRoll = { epic85: target85, epic88: derivedEpic88PerRoll(target85), heroic85: target85 };
    if (mode === "edit") {
      const targetProfile = state.targetProfiles.find(function (profile) { return profile.id === profileDialogTargetId; });
      if (!targetProfile) {
        closeProfileDialog();
        return;
      }
      targetProfile.name = name;
      targetProfile.perRoll = perRoll;
      closeProfileDialog();
      render();
      scheduleSave();
      flashStatus("Profile saved", true);
      return;
    }
    const created = { id: newProfileId(), name: name, perRoll: perRoll };
    state.targetProfiles.push(created);
    state.activeTargetProfileId = created.id;
    closeProfileDialog();
    render();
    scheduleSave();
    flashStatus(mode === "duplicate" ? "Profile duplicated" : "Profile created", true);
  }

  function showUnitError(message) {
    els.unitError.textContent = message;
    els.unitError.hidden = !message;
  }

  function closeUnitDialog() {
    if (typeof els.unitDialog.close === "function") {
      if (els.unitDialog.open) els.unitDialog.close();
    } else {
      els.unitDialog.removeAttribute("open");
    }
  }

  function unitStatInputs() {
    return Array.prototype.slice.call(els.unitDialog.querySelectorAll("[data-useful-stat]"));
  }

  function setUnitDialogStats(list) {
    unitStatInputs().forEach(function (input) {
      input.checked = list.indexOf(input.dataset.usefulStat) !== -1;
    });
  }

  function selectedUnitStats() {
    return unitStatInputs()
      .filter(function (input) { return input.checked; })
      .map(function (input) { return input.dataset.usefulStat; });
  }

  function uniqueUnitName(base, excludeId) {
    const taken = Object.create(null);
    state.units.forEach(function (unit) {
      if (unit.id !== excludeId) taken[unit.name.toLowerCase()] = true;
    });
    if (!taken[base.toLowerCase()]) return base;
    let n = 2;
    while (taken[(base + " (" + n + ")").toLowerCase()]) n += 1;
    return base + " (" + n + ")";
  }

  function newUnitId() {
    let id = "";
    do {
      id = "unit-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    } while (state.units.some(function (unit) { return unit.id === id; }));
    return id;
  }

  function prioWeightInputs() {
    if (!els.unitDialog) return [];
    return Array.prototype.slice.call(els.unitDialog.querySelectorAll("[data-prio-weight]"));
  }

  function populateUnitPrioImport() {
    if (!els.unitPrioImport) return;
    const heroes = (fribbelsLiveData && fribbelsLiveData.heroes) || [];
    els.unitPrioImport.innerHTML =
      '<option value="">— Fribbels hero —</option>' +
      heroes.map(function (h) {
        return '<option value="' + escapeHtml(h.id) + '">' + escapeHtml(h.name || "") + "</option>";
      }).join("");
  }

  function setUnitDialogPrio(config) {
    unitPrioSourceName = config && config.sourceName ? config.sourceName : null;
    if (!els.unitPrioEnabled) return;
    els.unitPrioEnabled.checked = Boolean(config);
    els.unitPrioFields.hidden = !config;
    els.unitPrioBaseAtk.value = config ? String(config.base.atk) : "";
    els.unitPrioBaseHp.value = config ? String(config.base.hp) : "";
    els.unitPrioBaseDef.value = config ? String(config.base.def) : "";
    els.unitPrioReforge.checked = Boolean(config && config.predictReforges);
    prioWeightInputs().forEach(function (input) {
      input.value = config ? String(config.weights[input.dataset.prioWeight] || 0) : "0";
    });
    if (els.unitPrioSource) {
      els.unitPrioSource.textContent = config
        ? (config.sourceName ? "Imported from Fribbels hero “" + config.sourceName + "” — edit freely; nothing is sent back to Fribbels." : "Manual prio config.")
        : "";
    }
  }

  // Returns { config } or { error } from the dialog's prio fields.
  function readUnitDialogPrio() {
    if (!els.unitPrioEnabled || !els.unitPrioEnabled.checked) return { config: null };
    const base = {
      atk: Number(els.unitPrioBaseAtk.value),
      hp: Number(els.unitPrioBaseHp.value),
      def: Number(els.unitPrioBaseDef.value),
    };
    if (!base.atk || base.atk <= 0 || !base.hp || base.hp <= 0 || !base.def || base.def <= 0) {
      return { error: "Enter positive base ATK / HP / DEF for prio, or import them from a Fribbels hero." };
    }
    const weights = {};
    for (const input of prioWeightInputs()) {
      const raw = input.value.trim();
      const n = Number(raw);
      if (raw === "" || !Number.isInteger(n) || n < -1 || n > 3) {
        return { error: "Prio weights must be whole numbers from -1 to 3 (" + PRIO_LABELS[input.dataset.prioWeight] + ")." };
      }
      weights[input.dataset.prioWeight] = n;
    }
    return {
      config: {
        weights: weights,
        base: base,
        predictReforges: Boolean(els.unitPrioReforge.checked),
        sourceName: unitPrioSourceName,
      },
    };
  }

  function openUnitDialog(mode) {
    const unit = activeUnit();
    if (!unit && mode !== "new") return;
    unitDialogMode = mode;
    unitDialogTargetId = unit ? unit.id : null;
    showUnitError("");
    const isDelete = mode === "delete";
    els.unitFields.hidden = isDelete;
    els.unitConfirm.className = isDelete ? "button danger" : "button primary";
    populateUnitPrioImport();
    if (mode === "new") {
      els.unitDialogTitle.textContent = "New unit";
      els.unitDialogSummary.textContent = "Name it after a hero or build, then pick its useful substats.";
      els.unitName.value = "";
      setUnitDialogStats([]);
      setUnitDialogPrio(null);
      els.unitConfirm.textContent = "Create unit";
    } else if (mode === "duplicate") {
      els.unitDialogTitle.textContent = "Duplicate unit";
      els.unitDialogSummary.textContent = "Copy of \"" + unit.name + "\" — adjust the name and useful substats if you like.";
      els.unitName.value = uniqueUnitName(unit.name + " copy", null);
      setUnitDialogStats(unit.usefulStats.slice());
      setUnitDialogPrio(unit.prio ? JSON.parse(JSON.stringify(unit.prio)) : null);
      els.unitConfirm.textContent = "Create duplicate";
    } else if (mode === "edit") {
      els.unitDialogTitle.textContent = "Edit unit";
      els.unitDialogSummary.textContent = "Changes apply to this unit only, at any enhancement stage.";
      els.unitName.value = unit.name;
      setUnitDialogStats(unit.usefulStats.slice());
      setUnitDialogPrio(unit.prio ? JSON.parse(JSON.stringify(unit.prio)) : null);
      els.unitConfirm.textContent = "Save unit";
    } else {
      els.unitDialogTitle.textContent = "Delete unit";
      els.unitDialogSummary.textContent = "Delete \"" + unit.name + "\"? This cannot be undone. The gear itself is not touched.";
      els.unitConfirm.textContent = "Delete unit";
    }
    if (typeof els.unitDialog.showModal === "function") {
      if (!els.unitDialog.open) els.unitDialog.showModal();
    } else {
      els.unitDialog.setAttribute("open", "");
    }
    if (!isDelete) els.unitName.focus();
  }

  function confirmUnitDialog(event) {
    event.preventDefault();
    const mode = unitDialogMode;
    if (mode === "delete") {
      const id = unitDialogTargetId;
      state.units = state.units.filter(function (unit) { return unit.id !== id; });
      if (state.activeUnitId === id) state.activeUnitId = null;
      closeUnitDialog();
      render();
      scheduleSave();
      flashStatus("Unit deleted", false);
      return;
    }
    const name = els.unitName.value.trim();
    if (!name) {
      showUnitError("Enter a unit name.");
      els.unitName.focus();
      return;
    }
    const excludeId = mode === "edit" ? unitDialogTargetId : null;
    const duplicate = state.units.some(function (unit) {
      return unit.id !== excludeId && unit.name.toLowerCase() === name.toLowerCase();
    });
    if (duplicate) {
      showUnitError("A unit with that name already exists.");
      els.unitName.focus();
      return;
    }
    const usefulStats = selectedUnitStats();
    if (!usefulStats.length) {
      showUnitError("Pick at least one useful substat.");
      return;
    }
    const prioRead = readUnitDialogPrio();
    if (prioRead.error) {
      showUnitError(prioRead.error);
      return;
    }
    if (mode === "edit") {
      const unit = state.units.find(function (u) { return u.id === unitDialogTargetId; });
      if (!unit) { closeUnitDialog(); return; }
      unit.name = name;
      unit.usefulStats = usefulStats;
      unit.prio = prioRead.config;
      state.activeUnitId = unit.id;
      closeUnitDialog();
      render();
      scheduleSave();
      flashStatus("Unit saved", true);
      return;
    }
    const created = { id: newUnitId(), name: name, usefulStats: usefulStats, prio: prioRead.config };
    state.units.push(created);
    state.activeUnitId = created.id;
    closeUnitDialog();
    render();
    scheduleSave();
    flashStatus(mode === "duplicate" ? "Unit duplicated" : "Unit created", true);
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
      version: 5,
      level: state.level,
      rarity: state.rarity,
      lv88MainSlot: state.lv88MainSlot,
      lv88MainPenaltyApply: Boolean(state.lv88MainPenaltyApply),
      units: state.units.map(function (unit) {
        return {
          id: unit.id,
          name: unit.name,
          usefulStats: unit.usefulStats.slice(),
          prio: unit.prio ? JSON.parse(JSON.stringify(unit.prio)) : null,
        };
      }),
      activeUnitId: state.activeUnitId,
      targetProfiles: state.targetProfiles.map(function (profile) {
        return {
          id: profile.id,
          name: profile.name,
          perRoll: Object.assign({}, profile.perRoll),
        };
      }),
      activeTargetProfileId: state.activeTargetProfileId,
      stage: state.stage,
      slots: state.slots.map(function (slot) {
        return {
          kind: slot.kind,
          key: slot.key,
          value: slot.value,
          rolls: slot.rolls.slice(),
          category: normalizeFlatCategory(slot.category, slot.good),
          useful: Boolean(slot.useful),
        };
      }),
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
          useful: Boolean(raw.useful),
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

  function applySaved(saved) {
    if (!saved || typeof saved !== "object") return;
    const lv = Number(saved.level);
    if (lv === 85 || lv === 88) state.level = lv;
    if (saved.rarity === "Epic" || saved.rarity === "Heroic") state.rarity = saved.rarity;
    if (state.level === 88) state.rarity = "Epic";
    if (saved.lv88MainSlot === "Weapon" || saved.lv88MainSlot === "Helmet") {
      state.lv88MainSlot = saved.lv88MainSlot;
    }
    state.lv88MainPenaltyApply = Boolean(saved.lv88MainPenaltyApply);
    // Target profiles (v2), migrating a legacy v1 per-{epic85,epic88} save
    // into a Default profile carrying those values. Any legacy inventory in
    // the save is intentionally ignored and dropped on the next save.
    // Since v4 the Lv 88 target is derived from Lv 85 (GS scoring plus the
    // average reforge gain per roll), so normalization recomputes every
    // epic88 value from epic85 and supersedes whatever older saves stored.
    if (Array.isArray(saved.targetProfiles)) {
      state.targetProfiles = normalizeTargetProfiles(saved.targetProfiles, saved.perRoll);
    } else {
      state.targetProfiles = defaultTargetProfiles(saved.perRoll);
    }
    const activeProfile = getTargetProfile(state.targetProfiles, saved.activeTargetProfileId);
    if (activeProfile) state.activeTargetProfileId = activeProfile.id;
    // Useful units (v5): absent in older saves, which load with no units and
    // no active unit — raw scoring and every other tab are unchanged.
    state.units = Array.isArray(saved.units) ? normalizeUnits(saved.units) : [];
    state.activeUnitId = getUnit(state.units, saved.activeUnitId) ? saved.activeUnitId : null;
    const st = Number(saved.stage);
    if (STAGES.includes(st)) state.stage = st;
    state.slots = slotsFromSaved(saved);
    trimRolls();
    if (saved.theme === "dark" || saved.theme === "light") state.theme = saved.theme;
    if (["calculator", "useful", "prio", "modgem", "benchmarks", "reference"].indexOf(saved.view) !== -1) state.view = saved.view;
    if (["off", "same", "any"].indexOf(saved.modGemMode) !== -1) state.modGemMode = saved.modGemMode;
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

  // The Useful tab's selector drives the same shared modGemMode state.
  if (els.usefulModGemControl) {
    els.usefulModGemControl.addEventListener("click", function (event) {
      const btn = event.target.closest("button[data-mod-gem]");
      if (!btn || btn.disabled) return;
      state.modGemMode = btn.dataset.modGem;
      render();
      scheduleSave();
    });
  }

  els.levelControl.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-level]");
    if (!btn || btn.disabled) return;
    state.level = Number(btn.dataset.level);
    if (state.level === 88) state.rarity = "Epic";
    render();
    scheduleSave();
  });

  if (els.rarityControl) {
    els.rarityControl.addEventListener("click", function (event) {
      const btn = event.target.closest("button[data-rarity]");
      if (!btn || btn.disabled) return;
      state.rarity = btn.dataset.rarity;
      render();
      scheduleSave();
    });
  }

  if (els.lv88SlotControl) {
    els.lv88SlotControl.addEventListener("click", function (event) {
      const btn = event.target.closest("button[data-lv88slot]");
      if (!btn || btn.disabled) return;
      state.lv88MainSlot = state.lv88MainSlot === btn.dataset.lv88slot ? null : btn.dataset.lv88slot;
      if (!state.lv88MainSlot) state.lv88MainPenaltyApply = false;
      render();
      scheduleSave();
    });
  }
  if (els.lv88PenaltyApply) {
    els.lv88PenaltyApply.addEventListener("click", function () {
      if (els.lv88PenaltyApply.disabled) return;
      state.lv88MainPenaltyApply = !state.lv88MainPenaltyApply;
      render();
      scheduleSave();
    });
  }

  els.targetPerRoll.addEventListener("input", function (event) {
    const profile = currentProfile();
    const targetProfile = activeTargetProfile();
    // The Lv 85 target is the single source of truth: editing at Lv 85 sets
    // it directly, editing at Lv 88 back-solves it (Lv 88 is derived).
    // Stage, slots and rolls are untouched, so this also works mid-enhancement.
    // Invalid or partial input (e.g. "213/") assigns nothing, as before.
    if (profile && targetProfile) {
      const epic85 = profile.key === "epic88"
        ? epic85PerRollFromEpic88(event.target.value)
        : canonicalPerRoll(event.target.value);
      if (epic85 !== null) {
        targetProfile.perRoll.epic85 = epic85;
        targetProfile.perRoll.epic88 = derivedEpic88PerRoll(epic85);
        targetProfile.perRoll.heroic85 = epic85;
      }
    }
    syncApprox(event.target, els.targetPerRollApprox);
    render();
    scheduleSave();
  });

  els.targetPerRoll.addEventListener("change", function () {
    const profile = currentProfile();
    if (profile) {
      els.targetPerRoll.value = storedTargetInput(profile);
      syncApprox(els.targetPerRoll, els.targetPerRollApprox);
    }
  });

  // The profile dialog's Lv 88 field auto-derives from its Lv 85 field live
  // (the Lv 88 input itself is read-only); nothing is saved until confirmed.
  els.profileTarget85.addEventListener("input", function () {
    syncDialog88From85();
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
    const usefulBtn = event.target.closest('[data-role="slot-useful"]');
    if (usefulBtn && !usefulBtn.disabled) {
      const slot = state.slots[Number(usefulBtn.dataset.slot)];
      if (slot && slot.kind) {
        slot.useful = !slot.useful;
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

  // Both selectors drive the same active profile; switching never touches
  // the gear, so it is safe at any enhancement stage.
  [els.profileSelect, els.benchmarkProfileSelect].forEach(function (select) {
    if (!select) return;
    select.addEventListener("change", function (event) {
      setActiveTargetProfile(event.target.value);
    });
  });

  els.profileNew.addEventListener("click", function () { openProfileDialog("new"); });
  els.profileEdit.addEventListener("click", function () { openProfileDialog("edit"); });
  els.profileDuplicate.addEventListener("click", function () { openProfileDialog("duplicate"); });
  els.profileDelete.addEventListener("click", function () { openProfileDialog("delete"); });
  els.profileForm.addEventListener("submit", confirmProfileDialog);
  els.profileCancel.addEventListener("click", closeProfileDialog);

  els.unitSelect.addEventListener("change", function (event) {
    setActiveUnit(event.target.value);
  });
  els.unitNew.addEventListener("click", function () { openUnitDialog("new"); });
  els.unitEdit.addEventListener("click", function () { openUnitDialog("edit"); });
  els.unitDuplicate.addEventListener("click", function () { openUnitDialog("duplicate"); });
  els.unitDelete.addEventListener("click", function () { openUnitDialog("delete"); });
  els.unitForm.addEventListener("submit", confirmUnitDialog);
  els.unitCancel.addEventListener("click", closeUnitDialog);

  if (els.unitPrioEnabled) {
    els.unitPrioEnabled.addEventListener("change", function () {
      els.unitPrioFields.hidden = !els.unitPrioEnabled.checked;
    });
  }
  if (els.unitPrioImportBtn) {
    els.unitPrioImportBtn.addEventListener("click", function () {
      const heroes = (fribbelsLiveData && fribbelsLiveData.heroes) || [];
      const hero = heroes.find(function (h) { return String(h.id) === els.unitPrioImport.value; });
      if (!hero) {
        showUnitError("No Fribbels data loaded yet — open the Prio tab, press Refresh, then try again.");
        return;
      }
      const config = prioConfigFromFribbelsHero(hero);
      if (!config) {
        showUnitError("That hero has no usable prio weights/base stats in Fribbels.");
        return;
      }
      els.unitPrioEnabled.checked = true;
      setUnitDialogPrio(config);
      if (!els.unitName.value.trim()) els.unitName.value = hero.name || "";
      showUnitError("");
      flashStatus("Imported prio from " + (hero.name || "hero"), true);
    });
  }

  if (els.prioRefresh) {
    els.prioRefresh.addEventListener("click", function () { fetchFribbelsLive(); });
  }
  if (els.prioSearch) {
    els.prioSearch.addEventListener("input", function () { renderPrioTab(); });
  }
  if (els.prioRows) {
    els.prioRows.addEventListener("click", function (event) {
      const tr = event.target.closest("tr[data-hero-id]");
      if (!tr) return;
      prioSelectedHeroId = tr.dataset.heroId;
      prioRenderSig = "";
      renderPrioTab();
    });
  }

  els.syncToFribbels.addEventListener("click", openFribbelsSync);

  els.syncSlot.addEventListener("change", function () {
    syncMainOptions(els.syncSlot.value, els.syncMainType.value);
  });

  els.syncForm.addEventListener("submit", function (event) {
    event.preventDefault();
    confirmFribbelsSync();
  });

  els.syncCancel.addEventListener("click", closeFribbelsSync);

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
