// Кроля RolePlay — Игровая логика (app.js)

const DEFAULT_STATE = {
  treasury: 4850,
  personalBalance: 2500,
  garrison: 65,
  influence: 420,
  ksc: 640.5,
  xp: 440,
  bpLevel: 4,
  incomeReady: true,
  selectedBaseCell: "B2",
  baseSectors: {
    A1: { id: "A1", name: "Дозорный пост", icon: "💂", lvl: 2, hp: 180, maxHp: 180 },
    B1: { id: "B1", name: "Оружейная башня", icon: "🗼", lvl: 2, hp: 220, maxHp: 220 },
    A2: { id: "A2", name: "Укреплённая стена", icon: "🧱", lvl: 3, hp: 300, maxHp: 300 },
    B2: { id: "B2", name: "Цитадель Штаба", icon: "🏰", lvl: 3, hp: 410, maxHp: 410 },
    C2: { id: "C2", name: "Генератор щита", icon: "🔋", lvl: 2, hp: 240, maxHp: 240 },
    B3: { id: "B3", name: "Промышленный цех", icon: "🏭", lvl: 3, hp: 260, maxHp: 260 },
    C3: { id: "C3", name: "Рембаза", icon: "🔧", lvl: 1, hp: 150, maxHp: 150 },
    D4: { id: "D4", name: "Южный патруль", icon: "🛡️", lvl: 2, hp: 180, maxHp: 180 }
  },
  war: {
    timer: 90,
    cp: 6,
    maxCp: 10,
    selectedUnit: "infantry",
    units: { infantry: 16, tank: 5, pmc: 6, mortar: 5 },
    targets: {
      A2: { id: "A2", name: "Баррикада", icon: "🧱", hp: 100, maxHp: 100, shield: false },
      B2: { id: "B2", name: "Штаб [VIBE]", icon: "🏰", hp: 300, maxHp: 300, shield: true },
      C2: { id: "C2", name: "Башня огня", icon: "🗼", hp: 140, maxHp: 140, shield: false },
      D2: { id: "D2", name: "Гарнизон", icon: "💂", hp: 110, maxHp: 110, shield: false },
      B3: { id: "B3", name: "Генератор", icon: "🔋", hp: 120, maxHp: 120, shield: false },
      C3: { id: "C3", name: "Реактор", icon: "☢️", hp: 130, maxHp: 130, shield: false }
    }
  },
  bpTab: "free",
  bpRewards: [
    { lvl: 2, track: "free", desc: "+120 XP · +10 KSC · +60 монет", status: "claimed", coins: 60, ksc: 10, xp: 120 },
    { lvl: 3, track: "free", desc: "+120 XP · +10 KSC · +60 монет", status: "ready", coins: 60, ksc: 10, xp: 120 },
    { lvl: 4, track: "free", desc: "+120 XP · +10 KSC · +60 монет", status: "ready", coins: 60, ksc: 10, xp: 120 },
    { lvl: 5, track: "free", desc: "+120 XP · +10 KSC · +60 монет", status: "locked", coins: 60, ksc: 10, xp: 120 },
    { lvl: 2, track: "vip", desc: "+250 XP · +25 KSC · +200 монет", status: "ready", coins: 200, ksc: 25, xp: 250 },
    { lvl: 3, track: "vip", desc: "+250 XP · +25 KSC · +200 монет", status: "locked", coins: 200, ksc: 25, xp: 250 }
  ],
  requests: [
    { id: "r1", nick: "@alex_krol", deposit: 840, hours: 41 },
    { id: "r2", nick: "@mira_vibe", deposit: 1520, hours: 19 }
  ],
  members: [
    { nick: "@genri", role: "Великий Магистр · Командир", ksc: 640.5 },
    { nick: "@dima_rp", role: "Магистр · Командир", ksc: 412.0 },
    { nick: "@kate_fox", role: "Рыцарь", ksc: 268.4 },
    { nick: "@max_win", role: "Рыцарь", ksc: 201.0 }
  ],
  salarySeconds: 2 * 86400 + 14 * 3600 + 35 * 60
};

let state = loadState();

function loadState() {
  try {
    const saved = localStorage.getItem("krol_rp_clan_v1");
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function saveState() {
  try {
    localStorage.setItem("krol_rp_clan_v1", JSON.stringify(state));
  } catch (e) {}
}

function fmt(num) {
  return Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

// Telegram WebApp Init
if (window.Telegram && window.Telegram.WebApp) {
  const tg = window.Telegram.WebApp;
  tg.ready();
  tg.expand();
  if (tg.setHeaderColor) tg.setHeaderColor("#121419");
  if (tg.setBackgroundColor) tg.setBackgroundColor("#121419");
}

// Navigation
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.target;
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.getElementById(target).classList.add("active");
    renderAll();
  });
});

document.getElementById("btn-go-bp").addEventListener("click", () => {
  document.querySelector('.nav-item[data-target="screen-pass"]').click();
});

document.getElementById("btn-close-app").addEventListener("click", () => {
  if (window.Telegram && window.Telegram.WebApp) {
    window.Telegram.WebApp.close();
  } else {
    showToast("Закрытие Mini App (в Telegram)");
  }
});

document.getElementById("btn-reset-demo").addEventListener("click", () => {
  localStorage.removeItem("krol_rp_clan_v1");
  state = JSON.parse(JSON.stringify(DEFAULT_STATE));
  saveState();
  renderAll();
  showToast("Демо-состояние сброшено");
});

// 1. HQ Logic
document.getElementById("btn-collect-income").addEventListener("click", () => {
  if (!state.incomeReady) return;
  const factoryLvl = state.baseSectors.B3 ? state.baseSectors.B3.lvl : 3;
  const income = factoryLvl * 80;
  state.treasury += income;
  state.incomeReady = false;
  saveState();
  renderAll();
  showToast(`+${income} монет зачислено в казну!`);
});

document.querySelectorAll("[data-deposit]").forEach(btn => {
  btn.addEventListener("click", () => {
    const amount = Number(btn.dataset.deposit);
    if (state.personalBalance < amount) {
      showToast("Недостаточно личных монет");
      return;
    }
    state.personalBalance -= amount;
    state.treasury += amount;
    state.influence += Math.round(amount / 50);
    saveState();
    renderAll();
    showToast(`Внесено +${fmt(amount)} монет в казну`);
  });
});

document.getElementById("btn-hire-troops").addEventListener("click", () => {
  if (state.treasury < 250) {
    showToast("Нужно 250 монет в казне");
    return;
  }
  state.treasury -= 250;
  state.garrison += 10;
  saveState();
  renderAll();
  showToast("Нанято +10 бойцов в гарнизон!");
});

// 2. Base Grid Logic
const COLS = ["A", "B", "C", "D"];
const ROWS = ["1", "2", "3", "4"];

function renderBaseGrid() {
  const container = document.getElementById("base-grid");
  container.innerHTML = "";
  ROWS.forEach(r => {
    const rowEl = document.createElement("div");
    rowEl.className = "grid-row";
    rowEl.innerHTML = `<div class="row-label">${r}</div>`;
    COLS.forEach(c => {
      const code = c + r;
      const sec = state.baseSectors[code];
      const cell = document.createElement("div");
      cell.className = "cell" + (sec ? "" : " empty") + (state.selectedBaseCell === code ? " selected" : "");
      if (sec) cell.innerHTML = `<span style="font-size:18px;">${sec.icon}</span>`;
      cell.addEventListener("click", () => {
        state.selectedBaseCell = code;
        renderBaseScreen();
      });
      rowEl.appendChild(cell);
    });
    container.appendChild(rowEl);
  });
}

function renderBaseScreen() {
  renderBaseGrid();
  const code = state.selectedBaseCell;
  const sec = state.baseSectors[code];
  document.getElementById("base-insp-code").textContent = code;
  document.getElementById("base-treasury-mirror").textContent = fmt(state.treasury);

  const fLvl = state.baseSectors.B3 ? state.baseSectors.B3.lvl : 1;
  const rLvl = state.baseSectors.C3 ? state.baseSectors.C3.lvl : 1;
  document.getElementById("base-stat-factory").textContent = `Уровень ${fLvl} ›`;
  document.getElementById("base-stat-repair").textContent = `Уровень ${rLvl} ›`;

  if (sec) {
    document.getElementById("base-insp-name").textContent = sec.name.split(" ")[0];
    document.getElementById("base-insp-lvl").textContent = `Уровень ${sec.lvl}`;
    document.getElementById("base-card-title").textContent = sec.name;
    document.getElementById("base-card-sub").textContent = `Сектор ${code} · Уровень ${sec.lvl}`;
    document.getElementById("base-card-hp").textContent = `🛡️ ${sec.hp} / ${sec.maxHp}`;
    document.getElementById("base-hp-bar").style.width = `${Math.round((sec.hp / sec.maxHp) * 100)}%`;

    const upCost = sec.lvl * 100;
    const upBtn = document.getElementById("btn-upgrade-sector");
    upBtn.textContent = `+ Улучшить (${upCost})`;
    upBtn.disabled = false;
  } else {
    document.getElementById("base-insp-name").textContent = "Пусто";
    document.getElementById("base-insp-lvl").textContent = "Свободный сектор";
    document.getElementById("base-card-title").textContent = `Сектор ${code} свободен`;
    document.getElementById("base-card-sub").textContent = "Можно возвести укрепление";
    document.getElementById("base-card-hp").textContent = "🛡️ 0 / 0";
    document.getElementById("base-hp-bar").style.width = "0%";
    const upBtn = document.getElementById("btn-upgrade-sector");
    upBtn.textContent = "+ Построить (200)";
    upBtn.disabled = false;
  }
}

document.getElementById("btn-upgrade-sector").addEventListener("click", () => {
  const code = state.selectedBaseCell;
  const sec = state.baseSectors[code];
  if (!sec) {
    if (state.treasury < 200) return showToast("Нужно 200 монет в казне");
    state.treasury -= 200;
    state.baseSectors[code] = { id: code, name: "Застава", icon: "🛡️", lvl: 1, hp: 160, maxHp: 160 };
    state.influence += 15;
    saveState();
    renderAll();
    return showToast(`Построена Застава в секторе ${code}`);
  }
  const cost = sec.lvl * 100;
  if (state.treasury < cost) return showToast(`Нужно ${cost} монет в казне`);
  state.treasury -= cost;
  sec.lvl += 1;
  sec.maxHp += 60;
  sec.hp = sec.maxHp;
  state.influence += 20;
  saveState();
  renderAll();
  showToast(`${sec.name} улучшен до ур. ${sec.lvl}!`);
});

document.getElementById("btn-repair-sector").addEventListener("click", () => {
  const sec = state.baseSectors[state.selectedBaseCell];
  if (!sec) return showToast("В секторе нет постройки");
  if (sec.hp >= sec.maxHp) return showToast("Постройка уже в идеальном состоянии");
  if (state.treasury < 100) return showToast("Нужно 100 монет на ремонт");
  state.treasury -= 100;
  sec.hp = sec.maxHp;
  saveState();
  renderAll();
  showToast("Прочность полностью восстановлена");
});

// 3. War Screen Logic
const UNIT_DAMAGE = { infantry: 45, tank: 95, pmc: 70, mortar: 85 };

document.querySelectorAll(".unit-card").forEach(card => {
  card.addEventListener("click", () => {
    document.querySelectorAll(".unit-card").forEach(c => c.classList.remove("active"));
    card.classList.add("active");
    state.war.selectedUnit = card.dataset.unit;
    saveState();
  });
});

function renderWarScreen() {
  const grid = document.getElementById("war-grid");
  grid.innerHTML = "";
  const genAlive = state.war.targets.B3 && state.war.targets.B3.hp > 0;

  ROWS.forEach(r => {
    const rowEl = document.createElement("div");
    rowEl.className = "grid-row";
    rowEl.innerHTML = `<div class="row-label">${r}</div>`;
    COLS.forEach(c => {
      const code = c + r;
      const t = state.war.targets[code];
      const cell = document.createElement("div");
      const destroyed = t && t.hp <= 0;
      cell.className = "cell" + (!t ? " empty" : "") + (code === "B3" && !destroyed ? " selected" : "") + (destroyed ? " destroyed" : "");
      if (t) cell.innerHTML = `<span style="font-size:18px;">${destroyed ? "💥" : t.icon}</span>`;

      cell.addEventListener("click", () => attackSector(code));
      rowEl.appendChild(cell);
    });
    grid.appendChild(rowEl);
  });

  // Stats
  const targetsArr = Object.values(state.war.targets);
  const totalMax = targetsArr.reduce((s, t) => s + t.maxHp, 0);
  const totalCur = targetsArr.reduce((s, t) => s + Math.max(0, t.hp), 0);
  const pct = Math.round(((totalMax - totalCur) / totalMax) * 100);

  document.getElementById("war-destroyed-pct").textContent = `${pct}%`;
  document.getElementById("war-cp").textContent = `${state.war.cp} / ${state.war.maxCp} ОК`;

  let stars = "☆ ☆ ☆";
  if (pct >= 100) stars = "★ ★ ★";
  else if (pct >= 60) stars = "★ ★ ☆";
  else if (pct >= 30) stars = "★ ☆ ☆";
  document.getElementById("war-stars").textContent = stars;

  document.getElementById("war-hint").textContent = genAlive
    ? "⚡ Снесите генератор (B3), чтобы снять щит штаба."
    : "✅ Генератор уничтожен! Щит штаба [VIBE] снят — атакуйте B2!";

  document.getElementById("war-insp-code").textContent = genAlive ? "B3" : "B2";
  document.getElementById("war-insp-name").textContent = genAlive ? "Генератор" : "Штаб [VIBE]";
  document.getElementById("war-insp-sub").textContent = genAlive ? "Щит штаба" : "Главная цель";

  Object.entries(state.war.units).forEach(([u, cnt]) => {
    const el = document.getElementById(`unit-cnt-${u}`);
    if (el) el.textContent = `×${cnt}`;
  });
}

function attackSector(code) {
  const t = state.war.targets[code];
  if (!t) return showToast(`Сектор ${code} пуст — выберите цель`);
  if (t.hp <= 0) return showToast(`${t.name} уже разрушен`);

  const genAlive = state.war.targets.B3 && state.war.targets.B3.hp > 0;
  if (code === "B2" && genAlive) {
    return showToast("Сначала уничтожьте Генератор в B3!");
  }

  const u = state.war.selectedUnit;
  if (state.war.units[u] <= 0) return showToast("Отряды этого типа закончились");

  state.war.units[u] -= 1;
  const dmg = UNIT_DAMAGE[u] || 50;
  t.hp = Math.max(0, t.hp - dmg);

  if (t.hp === 0) {
    state.xp += 30;
    showToast(`💥 ${t.name} (${code}) уничтожен! +30 XP`);
  } else {
    showToast(`Атака по ${t.name}: -${dmg} HP (осталось ${t.hp})`);
  }
  saveState();
  renderAll();
}

document.getElementById("btn-war-volley").addEventListener("click", () => {
  if (state.war.cp < 2) return showToast("Недостаточно очков командования (нужно 2 ОК)");
  const alive = Object.values(state.war.targets).filter(t => t.hp > 0);
  if (!alive.length) return showToast("Все цели уже уничтожены!");
  state.war.cp -= 2;
  alive.forEach(t => {
    if (!(t.id === "B2" && state.war.targets.B3.hp > 0)) {
      t.hp = Math.max(0, t.hp - 55);
    }
  });
  saveState();
  renderAll();
  showToast("🔥 Артзалп штаба накрыл вражеские позиции!");
});

document.getElementById("btn-war-reset").addEventListener("click", () => {
  state.war = JSON.parse(JSON.stringify(DEFAULT_STATE.war));
  saveState();
  renderAll();
  showToast("Поле штурма обновлено");
});

// 4. Battle Pass Logic (строго по макету)
document.querySelectorAll(".bp-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".bp-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    state.bpTab = tab.dataset.bptab;
    renderBattlePass();
  });
});

function renderBattlePass() {
  const list = document.getElementById("bp-rewards-list");
  list.innerHTML = "";
  const items = state.bpRewards.filter(r => r.track === state.bpTab);
  const readyCount = state.bpRewards.filter(r => r.status === "ready").length;

  document.getElementById("bp-lvl-title").textContent = `Уровень ${state.bpLevel} / 15`;
  document.getElementById("bp-xp-text").textContent = `${state.xp} очков`;
  document.getElementById("bp-avail-count").textContent = `${readyCount} доступны`;

  const rem = Math.max(0, 500 - state.xp);
  document.getElementById("bp-next-lvl").textContent = rem > 0 ? `${rem} очков до ур. ${state.bpLevel + 1}` : "Доступен новый уровень!";
  document.getElementById("bp-xp-bar").style.width = `${Math.min(100, Math.round(((state.xp % 100) / 100) * 100))}%`;

  items.forEach(item => {
    const row = document.createElement("div");
    row.className = "reward-row" + (item.status === "ready" ? " ready" : "");

    let btnLabel = "Закрыто";
    if (item.status === "claimed") btnLabel = "Забрано";
    if (item.status === "ready") btnLabel = "Готово";

    row.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <span style="font-size:18px;">${item.status === "claimed" ? "✅" : item.status === "ready" ? "🎁" : "🔒"}</span>
        <div>
          <div style="font-size:14px; font-weight:700;">Уровень ${item.lvl}</div>
          <div style="font-size:12px; color:var(--text-secondary);">${item.desc}</div>
        </div>
      </div>
      <button class="reward-status-btn ${item.status}" type="button">${btnLabel}</button>
    `;

    row.querySelector("button").addEventListener("click", () => {
      if (item.status !== "ready") return;
      claimRewardItem(item);
    });

    list.appendChild(row);
  });

  const claimAllBtn = document.getElementById("btn-claim-all-bp");
  claimAllBtn.disabled = readyCount === 0;
}

function claimRewardItem(item) {
  item.status = "claimed";
  state.treasury += item.coins;
  state.ksc += item.ksc;
  state.xp += item.xp;
  if (state.members[0]) state.members[0].ksc = Number((state.members[0].ksc + item.ksc).toFixed(1));
  if (state.xp >= 500 && state.bpLevel < 5) state.bpLevel = 5;
  saveState();
  renderAll();
  showToast(`Награда ур. ${item.lvl} получена (+${item.coins} монет, +${item.ksc} KSC)`);
}

document.getElementById("btn-claim-all-bp").addEventListener("click", () => {
  const readyItems = state.bpRewards.filter(r => r.status === "ready");
  if (!readyItems.length) return;
  let totalCoins = 0;
  let totalKsc = 0;
  readyItems.forEach(item => {
    item.status = "claimed";
    state.treasury += item.coins;
    state.ksc += item.ksc;
    state.xp += item.xp;
    totalCoins += item.coins;
    totalKsc += item.ksc;
  });
  if (state.members[0]) state.members[0].ksc = Number((state.members[0].ksc + totalKsc).toFixed(1));
  if (state.xp >= 500 && state.bpLevel < 5) state.bpLevel = 5;
  saveState();
  renderAll();
  showToast(`Забрано всё: +${totalCoins} монет и +${totalKsc} KSC!`);
});

// 5. Roster Logic
function renderRoster() {
  const reqList = document.getElementById("roster-requests-list");
  reqList.innerHTML = "";
  document.getElementById("roster-req-count").textContent = `${state.requests.length} ожидают`;
  const totalMembers = 5 + state.members.length;
  document.getElementById("roster-cap-badge").textContent = `${totalMembers} / 16`;
  document.getElementById("val-members-count").textContent = `${totalMembers} / 16`;

  if (!state.requests.length) {
    reqList.innerHTML = `<div class="card" style="text-align:center; color:var(--text-secondary); font-size:13px;">Новых заявок пока нет</div>`;
  } else {
    state.requests.forEach(req => {
      const card = document.createElement("div");
      card.className = "card card-row";
      card.innerHTML = `
        <div>
          <div style="font-size:15px; font-weight:700;">${req.nick}</div>
          <div style="font-size:12px; color:var(--text-secondary);">${fmt(req.deposit)} монет · Осталось ${req.hours} ч.</div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-lime" style="padding:8px 14px; font-size:13px;" data-acc="${req.id}" type="button">Принять</button>
          <button class="btn-dark" style="padding:8px 11px;" data-dec="${req.id}" type="button">✕</button>
        </div>
      `;
      card.querySelector(`[data-acc="${req.id}"]`).addEventListener("click", () => {
        state.requests = state.requests.filter(r => r.id !== req.id);
        state.members.push({ nick: req.nick, role: "Новобранец", ksc: Number((req.deposit / 10).toFixed(1)) });
        state.treasury += req.deposit;
        saveState();
        renderAll();
        showToast(`${req.nick} принят в клан (+${fmt(req.deposit)} монет)`);
      });
      card.querySelector(`[data-dec="${req.id}"]`).addEventListener("click", () => {
        state.requests = state.requests.filter(r => r.id !== req.id);
        saveState();
        renderAll();
        showToast(`Заявка ${req.nick} отклонена`);
      });
      reqList.appendChild(card);
    });
  }

  const memList = document.getElementById("roster-members-list");
  memList.innerHTML = "";
  const sorted = [...state.members].sort((a, b) => b.ksc - a.ksc);
  const sumKsc = sorted.reduce((s, m) => s + m.ksc, 0) || 1;

  sorted.forEach((m, idx) => {
    const share = ((m.ksc / sumKsc) * 100).toFixed(1).replace(".", ",");
    const row = document.createElement("div");
    row.className = "card card-row";
    row.style.marginBottom = "8px";
    row.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="rank-num">0${idx + 1}</div>
        <div>
          <div style="font-size:14px; font-weight:700;">${m.nick}</div>
          <div style="font-size:12px; color:var(--text-secondary);">${m.role}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:14px; font-weight:800;">${m.ksc.toFixed(1).replace(".", ",")} KSC</div>
        <div style="font-size:11px; color:var(--accent-amber); font-weight:700;">Доля ${share}%</div>
      </div>
    `;
    memList.appendChild(row);
  });
}

// Render All
function renderAll() {
  document.getElementById("val-treasury").textContent = fmt(state.treasury);
  document.getElementById("val-garrison").textContent = fmt(state.garrison);
  document.getElementById("val-influence").textContent = fmt(state.influence);
  document.getElementById("val-personal-balance").textContent = fmt(state.personalBalance);

  const fLvl = state.baseSectors.B3 ? state.baseSectors.B3.lvl : 3;
  const income = fLvl * 80;
  document.getElementById("hq-factory-sub").textContent = `Промышленный цех · Ур. ${fLvl}`;
  document.getElementById("hq-income-amount").textContent = state.incomeReady ? `+${income} монет` : "Собрано";
  const incBtn = document.getElementById("btn-collect-income");
  incBtn.disabled = !state.incomeReady;
  incBtn.textContent = state.incomeReady ? "🪙 Собрать доход" : "✓ Доход собран";

  const remXp = Math.max(0, 500 - state.xp);
  document.getElementById("hq-next-goal").textContent = remXp > 0
    ? `Ещё ${remXp} очков до 5-го уровня пропуска`
    : "5-й уровень боевого пропуска открыт!";

  renderBaseScreen();
  renderWarScreen();
  renderBattlePass();
  renderRoster();
}

// Live Timers
setInterval(() => {
  if (state.war.timer > 0) {
    state.war.timer -= 1;
    const m = String(Math.floor(state.war.timer / 60)).padStart(2, "0");
    const s = String(state.war.timer % 60).padStart(2, "0");
    const timerEl = document.getElementById("war-timer");
    if (timerEl) timerEl.textContent = `${m}:${s}`;
  }
  if (state.salarySeconds > 0) {
    state.salarySeconds -= 1;
    const d = String(Math.floor(state.salarySeconds / 86400)).padStart(2, "0");
    const h = String(Math.floor((state.salarySeconds % 86400) / 3600)).padStart(2, "0");
    const min = String(Math.floor((state.salarySeconds % 3600) / 60)).padStart(2, "0");
    const salEl = document.getElementById("salary-timer");
    if (salEl) salEl.textContent = `${d} д ${h} ч ${min} мин`;
  }
}, 1000);

renderAll();
