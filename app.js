const STORAGE_KEY = "jluFichaOnline.v2";
const THEME_KEY = "jluFichaOnline.theme";
const COLOR_KEY = "jluFichaOnline.colors";
const DEFAULT_POWER_ROWS = 18;

const qs = (selector, root = document) => root.querySelector(selector);
const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const numberValue = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const setOutput = (id, value) => {
  const output = qs(`#${id}`);
  if (output) output.value = String(value);
};

const debounce = (callback, delay = 160) => {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), delay);
  };
};

const powerRows = qs("#powerRows");
const template = qs("#powerRowTemplate");
const saveState = qs("#saveState");
const themeToggle = qs("#themeToggle");
const colorControls = qsa("[data-color-var]");
let isApplyingState = false;

function applyTheme(theme) {
  const isDark = theme === "dark";
  if (isDark) {
    document.documentElement.dataset.theme = "dark";
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  if (themeToggle) themeToggle.checked = isDark;
}

function saveTheme(theme) {
  applyTheme(theme);
  localStorage.setItem(THEME_KEY, theme);
  syncColorControls();
}

function componentToHex(value) {
  return Math.max(0, Math.min(255, Number(value) || 0))
    .toString(16)
    .padStart(2, "0");
}

function colorToHex(value, fallback = "#000000") {
  const clean = String(value || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(clean)) return clean.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toLowerCase();
  }

  const rgb = clean.match(/^rgba?\(([^)]+)\)$/i);
  if (!rgb) return fallback;

  const parts = rgb[1].split(",").map((part) => parseFloat(part.trim()));
  if (parts.length < 3 || parts.some((part, index) => index < 3 && Number.isNaN(part))) {
    return fallback;
  }

  return `#${componentToHex(parts[0])}${componentToHex(parts[1])}${componentToHex(parts[2])}`;
}

function currentCssColor(name) {
  return colorToHex(getComputedStyle(document.documentElement).getPropertyValue(name));
}

function applyColorPalette(colors = {}) {
  Object.entries(colors).forEach(([name, value]) => {
    if (name.startsWith("--")) {
      document.documentElement.style.setProperty(name, value);
    }
  });
}

function collectColorPalette() {
  return Object.fromEntries(
    colorControls.map((control) => [control.dataset.colorVar, control.value])
  );
}

function syncColorControls() {
  colorControls.forEach((control) => {
    control.value = currentCssColor(control.dataset.colorVar);
  });
}

function saveColorPalette() {
  const colors = collectColorPalette();
  applyColorPalette(colors);
  localStorage.setItem(COLOR_KEY, JSON.stringify(colors));
}

function resetColorPalette() {
  colorControls.forEach((control) => {
    document.documentElement.style.removeProperty(control.dataset.colorVar);
  });
  localStorage.removeItem(COLOR_KEY);
  syncColorControls();
}

function applyContrastPalette() {
  const colors = {
    "--paper": "#050505",
    "--sheet": "#111111",
    "--ink": "#ffffff",
    "--line": "#ffffff",
    "--muted": "#d6d6d6",
    "--soft-line": "#777777",
    "--field": "#1e1e1e",
    "--field-focus": "#2b2b2b",
    "--choice": "#000000",
    "--button": "#ffdd2d",
    "--button-ink": "#000000",
    "--cool": "#00e5ff",
    "--accent": "#ff3b4f",
    "--warn": "#ffdd2d",
    "--table-focus": "#262626",
    "--shadow": "#000000",
  };
  applyColorPalette(colors);
  syncColorControls();
  localStorage.setItem(COLOR_KEY, JSON.stringify(colors));
}

function blankPowers(count = DEFAULT_POWER_ROWS) {
  return Array.from({ length: count }, () => ({ name: "", pax: "" }));
}

function createPowerRow(power = {}) {
  const row = template.content.firstElementChild.cloneNode(true);
  qs(".power-name", row).value = power.name || "";
  qs(".power-pax", row).value = power.pax ?? "";
  qs(".remove-row", row).addEventListener("click", () => {
    row.remove();
    if (!powerRows.children.length) addPowerRow();
    saveAndCalculate();
  });
  qsa("input", row).forEach((input) => {
    input.addEventListener("input", saveAndCalculate);
  });
  powerRows.appendChild(row);
}

function renderPowers(powers = blankPowers()) {
  powerRows.innerHTML = "";
  const rows = powers.length ? powers : blankPowers();
  rows.forEach(createPowerRow);
}

function addPowerRow() {
  createPowerRow({ name: "", pax: "" });
  saveAndCalculate();
}

function collectPowers() {
  return qsa("tr", powerRows).map((row) => ({
    name: qs(".power-name", row).value,
    pax: qs(".power-pax", row).value,
  }));
}

function collectState() {
  const state = { fields: {}, powers: collectPowers() };
  qsa("[data-field]").forEach((field) => {
    const key = field.dataset.field;
    if (field.type === "radio") {
      if (field.checked) state.fields[key] = field.value;
      return;
    }
    if (field.type === "checkbox") {
      state.fields[key] = field.checked;
      return;
    }
    state.fields[key] = field.value;
  });
  return state;
}

function applyState(state = {}) {
  isApplyingState = true;
  const fields = state.fields || {};
  qsa("[data-field]").forEach((field) => {
    const key = field.dataset.field;
    if (field.type === "radio") {
      field.checked = fields[key] === field.value;
      return;
    }
    if (field.type === "checkbox") {
      field.checked = Boolean(fields[key]);
      return;
    }
    field.value = fields[key] ?? "";
  });
  renderPowers(state.powers || blankPowers());
  isApplyingState = false;
  calculate();
}

function calculate() {
  const data = collectState().fields;
  const powers = collectPowers();
  const powersPax = powers.reduce((sum, power) => sum + numberValue(power.pax), 0);
  const paxTotal = numberValue(data.paxTotal);
  const paxAvailable = paxTotal - powersPax;

  const spiritMod = numberValue(data.attrSpiritMod);
  const precisionMod = numberValue(data.attrPrecisionMod);
  const resistanceMod = numberValue(data.attrResistanceMod);
  const powerTotal = numberValue(data.attrPowerTotal);
  const spiritTotal = numberValue(data.attrSpiritTotal);

  const determinationTotal = numberValue(data.determinationBase) + spiritMod + numberValue(data.determinationBought);
  const attackTotal = numberValue(data.attackBase) + precisionMod + numberValue(data.attackMod);
  const defenseTotal = numberValue(data.defenseBase) + resistanceMod + numberValue(data.defenseMod);

  const damageAttribute = data.damageSource === "spirit" ? spiritTotal : powerTotal;
  const damageDie = data.damageDie || "d6";
  const damageTotal = damageAttribute + numberValue(data.damageBonus);

  const penalty = data.condDefeated
    ? "X"
    : data.condBadlyHurt
      ? "-4"
      : data.condHurt
        ? "-2"
        : data.condScratched
          ? "-1"
          : "0";

  setOutput("paxSpent", powersPax);
  setOutput("paxAvailable", paxAvailable);
  setOutput("powersPax", powersPax);
  setOutput("spiritMod", spiritMod);
  setOutput("determinationTotal", determinationTotal);
  setOutput("attackPrecision", precisionMod);
  setOutput("attackTotal", attackTotal);
  setOutput("defenseResistance", resistanceMod);
  setOutput("defenseTotal", defenseTotal);
  setOutput("conditionPenalty", penalty);
  setOutput("damageTotal", `${damageTotal} + ${damageDie.toUpperCase()}`);
}

function save() {
  if (isApplyingState) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(collectState()));
  saveState.textContent = "Salvo";
}

const saveSoon = debounce(save);

function saveAndCalculate() {
  calculate();
  saveState.textContent = "Editando";
  saveSoon();
}

function load() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    applyState({
      fields: {
        damageSource: "power",
        damageDie: "d6",
      },
      powers: blankPowers(),
    });
    return;
  }

  try {
    applyState(JSON.parse(raw));
  } catch {
    applyState({ fields: {}, powers: blankPowers() });
  }
}

function exportSheet() {
  const hero = qs("#heroName").value.trim() || "ficha-jlu";
  const safeName = hero
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "ficha-jlu";

  const blob = new Blob([JSON.stringify(collectState(), null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${safeName}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function importSheet(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const state = JSON.parse(String(reader.result));
      applyState(state);
      save();
    } catch {
      saveState.textContent = "JSON inválido";
    }
  });
  reader.readAsText(file);
}

function clearSheet() {
  const ok = window.confirm("Limpar todos os campos desta ficha?");
  if (!ok) return;
  localStorage.removeItem(STORAGE_KEY);
  applyState({
    fields: {
      damageSource: "power",
      damageDie: "d6",
    },
    powers: blankPowers(),
  });
  save();
}

function switchTab(tabName) {
  qsa("[data-tab]").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.tab === tabName);
  });
  qsa("[data-pane]").forEach((pane) => {
    pane.classList.toggle("is-active", pane.dataset.pane === tabName);
  });
}

qsa("[data-field]").forEach((field) => {
  field.addEventListener("input", saveAndCalculate);
  field.addEventListener("change", saveAndCalculate);
});

qsa("[data-tab]").forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

qs("#addPower").addEventListener("click", addPowerRow);
qs("#printSheet").addEventListener("click", () => window.print());
qs("#exportSheet").addEventListener("click", exportSheet);
qs("#importSheet").addEventListener("click", () => qs("#importFile").click());
qs("#importFile").addEventListener("change", (event) => {
  importSheet(event.target.files[0]);
  event.target.value = "";
});
qs("#clearSheet").addEventListener("click", clearSheet);
themeToggle.addEventListener("change", () => {
  saveTheme(themeToggle.checked ? "dark" : "light");
});
colorControls.forEach((control) => {
  control.addEventListener("input", saveColorPalette);
});
qs("#resetColors").addEventListener("click", resetColorPalette);
qs("#contrastColors").addEventListener("click", applyContrastPalette);

applyTheme(localStorage.getItem(THEME_KEY));
try {
  applyColorPalette(JSON.parse(localStorage.getItem(COLOR_KEY) || "{}"));
} catch {
  localStorage.removeItem(COLOR_KEY);
}
syncColorControls();
load();
