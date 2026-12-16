// Кроля RolePlay — Игровая логика (app.js v2 — Live API)

const tg = window.Telegram && window.Telegram.WebApp;
if (tg) {
  try {
    tg.ready();
    tg.expand();
    if (tg.setHeaderColor) tg.setHeaderColor("#121419");
    if (tg.setBackgroundColor) tg.setBackgroundColor("#121419");
  } catch (_) {}
}

const qs = new URLSearchParams(window.location.search);
const FALLBACK_API = ["https:/", "https://onrender.com"].join("/");
const API_BASE = (qs.get("api") || FALLBACK_API).replace(/\/+$/, "");
const UID_PARAM = qs.get("uid") || "";
const SIG_PARAM = qs.get("sig") || "";
const INIT_DATA = (tg && tg.initData) || "";
const IS_ONLINE = Boolean(INIT_DATA || (UID_PARAM && SIG_PARAM));

const DEFAULT_STATE = {
  tag: "KROL",
  name: "Орден Белого Кролика",
  level: 1,
  roleTitle: "Участник",
  atWar: false,
  treasury: 0,
  personalBalance: 0,
  garrison: 20,
  influence: 10,
  livingStandard: 100,
  taxRate: 30,
  membersCount: 1,
  maxMembers: 5,
  mapSize: 3,
  factoryLvl: 0,
  estIncome: 0,
  incomeReady: false,
  ksc: 100,
  xp: 0,
  bpLevel: 0,
  isVip: false,
  selectedBaseCell: "B2",
  baseSectors: {
    B2: { id: "B2", x: 1, y: 1, b_type: "hq", name: "Резиденция", icon: "👑", lvl: 1, hp: 250, maxHp: 250 }
  },
  war: {
    timer: 90,
    cp: 6,
    maxCp: 10,
    selectedUnit: "infantry",
    units: { infantry: 16, tank: 5, pmc: 6, mortar: 5 },
    targets: {
      A2: { id: "A2", name: "Баррикада", icon: "🧱", hp: 100, maxHp: 100 },
      B2: { id: "B2", name: "Штаб [VIBE]", icon: "🏰", hp: 300, maxHp: 300 },
      C2: { id: "C2", name: "Башня огня", icon: "🗼", hp: 140, maxHp: 140 },
      D2: { id: "D2", name: "Гарнизон", icon: "💂", hp: 110, maxHp: 110 },
      B3: { id: "B3", name: "Генератор", icon: "🔋", hp: 120, maxHp: 120 },
      C3: { id: "C3", name: "Реактор", icon: "☢️", hp: 130, maxHp: 130 }
    }
  },
  bpTab: "free",
  bpRewards: [],
  requests: [],
  members: [],
  salarySeconds: 7 * 86400
};

let state = JSON.parse(JSON.stringify(DEFAULT_STATE));

function fmt(num) {
  return Math.round(Number(num) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

async function clanApi(path, method = "GET", bodyObj = null) {
  if (!IS_ONLINE) return null;
  const sep = path.includes("?") ? "&" : "?";
  const authQs = `uid=${encodeURIComponent(UID_PARAM)}&sig=${encodeURIComponent(SIG_PARAM)}`;
  try {
    const opts = {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Tg-Init-Data": INIT_DATA,
        "X-Pinggy-No-Screen": "1"
      }
    };
    if (bodyObj) opts.body = JSON.stringify(bodyObj);
    const resp = await fetch(`${API_BASE}${path}${sep}${authQs}`, opts);
    const data = await resp.json();
    if (!resp.ok || data.error) {
      showToast(data.error || "Ошибка сервера");
      return null;
    }
    applyServerPayload(data);
    if (data.toast) showToast(data.toast);
    return data;
  } catch (_) {
    showToast("Нет связи с сервером");
    return null;
  }
}

function applyServerPayload(d) {
  if (!d) return;
  if (d.has_clan === false) {
    showToast("Вы пока не состоите в клане!");
    return;
  }
  const prevSelected = state.selectedBaseCell;
  const prevWar = state.war;
  const prevBpTab = state.bpTab;

  state = {
    ...state,
    ...d,
    selectedBaseCell: prevSelected,
    war: prevWar,
    bpTab: prevBpTab
  };
  renderAll();
}
// Navigation
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.target;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    const targetEl = document.getElementById(target);
    if (targetEl) targetEl.classList.add("active");
    renderAll();
  });
});

document.getElementById("btn-go-bp")?.addEventListener("click", () => {
  document.querySelector('.nav-item[data-target="screen-pass"]')?.click();
});

// 1. HQ Logic
document.getElementById("btn-collect-income")?.addEventListener("click", async () => {
  if (!state.incomeReady) return;
  if (IS_ONLINE) {
    await clanApi("/api/clan/collect", "POST", {});
    return;
  }
  state.treasury += state.estIncome || 240;
  state.incomeReady = false;
  renderAll();
  showToast("Доход зачислен в казну!");
});

document.querySelectorAll("[data-deposit]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const amount = Number(btn.dataset.deposit);
    if (IS_ONLINE) {
      await clanApi("/api/clan/deposit", "POST", { amount });
      return;
    }
    if (state.personalBalance < amount) return showToast("Недостаточно личных монет");
    state.personalBalance -= amount;
    state.treasury += amount;
    renderAll();
    showToast(`Внесено +${fmt(amount)} монет`);
  });
});

document.getElementById("btn-hire-troops")?.addEventListener("click", async () => {
  if (IS_ONLINE) {
    await clanApi("/api/clan/hire", "POST", {});
    return;
  }
  if (state.treasury < 250) return showToast("Нужно 250 монет в казне");
  state.treasury -= 250;
  state.garrison += 10;
  renderAll();
  showToast("Нанято +10 бойцов!");
});

// 2. Base Grid Logic (динамический размер 3x3 .. 8x8)
const ALL_COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];

function parseCellCoords(code) {
  const colIdx = Math.max(0, ALL_COLS.indexOf(code[0]));
  const rowIdx = Math.max(0, (parseInt(code.slice(1), 10) || 1) - 1);
  return { x: colIdx, y: rowIdx };
}

function renderBaseGrid() {
  const sz = Math.min(8, Math.max(3, Number(state.mapSize) || 3));
  const cols = ALL_COLS.slice(0, sz);

  const badgeEl = document.querySelector("#screen-base .badge-pill");
  if (badgeEl) badgeEl.textContent = `${sz} × ${sz}`;

  const coordsTop = document.querySelector("#screen-base .grid-coords-top");
  if (coordsTop) {
    coordsTop.style.gridTemplateColumns = `16px repeat(${sz}, 1fr)`;
    coordsTop.innerHTML = `<span></span>` + cols.map((c) => `<span>${c}</span>`).join("");
  }

  const container = document.getElementById("base-grid");
  if (!container) return;
  container.innerHTML = "";

  const curCoords = parseCellCoords(state.selectedBaseCell);
  if (curCoords.x >= sz || curCoords.y >= sz) {
    state.selectedBaseCell = "B2";
  }

  for (let r = 1; r <= sz; r++) {
    const rowEl = document.createElement("div");
    rowEl.className = "grid-row";
    rowEl.style.gridTemplateColumns = `16px repeat(${sz}, 1fr)`;
    rowEl.innerHTML = `<div class="row-label">${r}</div>`;

    cols.forEach((c) => {
      const code = `${c}${r}`;
      const sec = state.baseSectors[code];
      const cell = document.createElement("div");
      cell.className = "cell" + (sec ? "" : " empty") + (state.selectedBaseCell === code ? " selected" : "");
      if (sec) {
        const fontSz = sz >= 6 ? "13px" : (sz === 5 ? "15px" : "18px");
        cell.innerHTML = `<span style="font-size:${fontSz};">${sec.icon}</span>`;
      }
      cell.addEventListener("click", () => {
        state.selectedBaseCell = code;
        renderBaseScreen();
      });
      rowEl.appendChild(cell);
    });
    container.appendChild(rowEl);
  }
}

function renderBaseScreen() {
  renderBaseGrid();
  const code = state.selectedBaseCell;
  const sec = state.baseSectors[code];

  const inspTag = document.querySelector("#screen-base .insp-tag");
  if (inspTag) inspTag.textContent = `${state.tag} / БАЗА`;
  document.getElementById("base-insp-code").textContent = code;
  document.getElementById("base-treasury-mirror").textContent = fmt(state.treasury);

  let maxInd = 0;
  let maxWork = 0;
  Object.values(state.baseSectors).forEach((s) => {
    if (s.b_type === "industry") maxInd = Math.max(maxInd, s.lvl);
    if (s.b_type === "workshop") maxWork = Math.max(maxWork, s.lvl);
  });
  document.getElementById("base-stat-factory").textContent = maxInd > 0 ? `Уровень ${maxInd} ›` : "Не построено ›";
  document.getElementById("base-stat-repair").textContent = maxWork > 0 ? `Уровень ${maxWork} ›` : "Не построено ›";

  const upBtn = document.getElementById("btn-upgrade-sector");
  if (sec) {
    const cleanName = sec.name.replace(/^[^\wА-Яа-яЁё]+/, "");
    document.getElementById("base-insp-name").textContent = cleanName.split(" ")[0];
    document.getElementById("base-insp-lvl").textContent = `Уровень ${sec.lvl}`;
    document.getElementById("base-card-title").textContent = cleanName;
    document.getElementById("base-card-sub").textContent = `Сектор ${code} · Уровень ${sec.lvl}`;
    document.getElementById("base-card-hp").textContent = `🛡️ ${sec.hp} / ${sec.maxHp}`;
    document.getElementById("base-hp-bar").style.width = `${Math.round((sec.hp / Math.max(1, sec.maxHp)) * 100)}%`;

    const baseCost = { industry: 400, recruit: 450, weapon: 500, wall: 250, fortress: 550, workshop: 400 }[sec.b_type] || 500;
    const upCost = baseCost * sec.lvl;
    upBtn.textContent = `+ Улучшить (${fmt(upCost)})`;
  } else {
    document.getElementById("base-insp-name").textContent = "Пусто";
    document.getElementById("base-insp-lvl").textContent = "Свободный сектор";
    document.getElementById("base-card-title").textContent = `Сектор ${code} свободен`;
    document.getElementById("base-card-sub").textContent = "Возвести промышленный цех";
    document.getElementById("base-card-hp").textContent = "🛡️ 0 / 0";
    document.getElementById("base-hp-bar").style.width = "0%";
    upBtn.textContent = "+ Построить цех (400)";
  }
}

document.getElementById("btn-upgrade-sector")?.addEventListener("click", async () => {
  const { x, y } = parseCellCoords(state.selectedBaseCell);
  const sec = state.baseSectors[state.selectedBaseCell];
  if (IS_ONLINE) {
    await clanApi("/api/clan/sector", "POST", {
      action: "build_or_upgrade",
      x,
      y,
      b_type: sec ? sec.b_type : "industry"
    });
    return;
  }
  showToast("Доступно при запуске через Telegram-бота");
});

document.getElementById("btn-repair-sector")?.addEventListener("click", async () => {
  const { x, y } = parseCellCoords(state.selectedBaseCell);
  if (IS_ONLINE) {
    await clanApi("/api/clan/sector", "POST", { action: "repair", x, y });
    return;
  }
  showToast("Доступно при запуске через Telegram-бота");
});

// 3. War Screen Logic
const UNIT_DAMAGE = { infantry: 45, tank: 95, pmc: 70, mortar: 85 };

document.querySelectorAll(".unit-card").forEach((card) => {
  card.addEventListener("click", () => {
    document.querySelectorAll(".unit-card").forEach((c) => c.classList.remove("active"));
    card.classList.add("active");
    state.war.selectedUnit = card.dataset.unit;
  });
});

function renderWarScreen() {
  const grid = document.getElementById("war-grid");
  if (!grid) return;
  grid.innerHTML = "";
  const genAlive = state.war.targets.B3 && state.war.targets.B3.hp > 0;
  const cols = ["A", "B", "C", "D"];

  ["1", "2", "3", "4"].forEach((r) => {
    const rowEl = document.createElement("div");
    rowEl.className = "grid-row";
    rowEl.innerHTML = `<div class="row-label">${r}</div>`;
    cols.forEach((c) => {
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

  const targetsArr = Object.values(state.war.targets);
  const totalMax = targetsArr.reduce((s, t) => s + t.maxHp, 0) || 1;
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
  if (code === "B2" && genAlive) return showToast("Сначала уничтожьте Генератор в B3!");

  const u = state.war.selectedUnit;
  if (state.war.units[u] <= 0) return showToast("Отряды этого типа закончились");

  state.war.units[u] -= 1;
  const dmg = UNIT_DAMAGE[u] || 50;
  t.hp = Math.max(0, t.hp - dmg);

  showToast(t.hp === 0 ? `💥 ${t.name} (${code}) уничтожен!` : `Атака по ${t.name}: -${dmg} HP`);
  renderWarScreen();
}

document.getElementById("btn-war-volley")?.addEventListener("click", () => {
  if (state.war.cp < 2) return showToast("Нужно 2 ОК");
  const alive = Object.values(state.war.targets).filter((t) => t.hp > 0);
  if (!alive.length) return showToast("Все цели уже уничтожены!");
  state.war.cp -= 2;
  alive.forEach((t) => {
    if (!(t.id === "B2" && state.war.targets.B3.hp > 0)) t.hp = Math.max(0, t.hp - 55);
  });
  renderWarScreen();
  showToast("🔥 Артзалп штаба накрыл вражеские позиции!");
});

document.getElementById("btn-war-reset")?.addEventListener("click", () => {
  state.war = JSON.parse(JSON.stringify(DEFAULT_STATE.war));
  renderWarScreen();
  showToast("Поле тренировочного штурма обновлено");
});

// 4. Battle Pass Logic
document.querySelectorAll(".bp-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".bp-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.bpTab = tab.dataset.bptab;
    renderBattlePass();
  });
});

function renderBattlePass() {
  const list = document.getElementById("bp-rewards-list");
  if (!list) return;
  list.innerHTML = "";

  const vipTabBtn = document.querySelector('.bp-tab[data-bptab="vip"]');
  if (vipTabBtn) vipTabBtn.textContent = state.isVip ? "💎 VIP" : "🔒 VIP";

  const items = (state.bpRewards || []).filter((r) => r.track === state.bpTab);
  const readyCount = (state.bpRewards || []).filter((r) => r.status === "ready").length;

  document.getElementById("bp-lvl-title").textContent = `Уровень ${state.bpLevel} / 15`;
  document.getElementById("bp-xp-text").textContent = `${fmt(state.xp)} очков`;
  document.getElementById("bp-avail-count").textContent = `${readyCount} доступны`;

  const rem = Math.max(0, 100 - (state.xp % 100));
  document.getElementById("bp-next-lvl").textContent = state.bpLevel < 15 ? `${rem} очков до ур. ${state.bpLevel + 1}` : "Максимальный уровень!";
  document.getElementById("bp-xp-bar").style.width = `${state.bpLevel >= 15 ? 100 : (state.xp % 100)}%`;

  items.forEach((item) => {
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

    row.querySelector("button").addEventListener("click", async () => {
      if (item.status !== "ready") return;
      if (IS_ONLINE) {
        await clanApi("/api/clan/bp_claim", "POST", { track: item.track });
      }
    });

    list.appendChild(row);
  });

  const claimAllBtn = document.getElementById("btn-claim-all-bp");
  if (claimAllBtn) claimAllBtn.disabled = readyCount === 0;
}

document.getElementById("btn-claim-all-bp")?.addEventListener("click", async () => {
  if (IS_ONLINE) {
    await clanApi("/api/clan/bp_claim", "POST", { track: "all" });
  }
});
// 5. Roster Logic
function renderRoster() {
  const reqList = document.getElementById("roster-requests-list");
  if (!reqList) return;
  reqList.innerHTML = "";

  const reqs = state.requests || [];
  document.getElementById("roster-req-count").textContent = `${reqs.length} ожидают`;
  document.getElementById("roster-cap-badge").textContent = `${state.membersCount} / ${state.maxMembers}`;

  const demoTag = document.querySelector(".salary-box .badge-pill");
  if (demoTag && IS_ONLINE) demoTag.textContent = "АКТИВЕН";

  if (!reqs.length) {
    reqList.innerHTML = `<div class="card" style="text-align:center; color:var(--text-secondary); font-size:13px;">Новых заявок пока нет</div>`;
  } else {
    reqs.forEach((req) => {
      const card = document.createElement("div");
      card.className = "card card-row";
      card.innerHTML = `
        <div>
          <div style="font-size:15px; font-weight:700;">${req.nick}</div>
          <div style="font-size:12px; color:var(--text-secondary);">Баланс ${fmt(req.deposit)} монет · Осталось ${req.hours} ч.</div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn-lime" style="padding:8px 14px; font-size:13px;" data-acc="${req.id}" type="button">Принять</button>
          <button class="btn-dark" style="padding:8px 11px;" data-dec="${req.id}" type="button">✕</button>
        </div>
      `;
      card.querySelector(`[data-acc="${req.id}"]`).addEventListener("click", async () => {
        if (IS_ONLINE) await clanApi("/api/clan/app_decide", "POST", { app_id: req.id, decision: "accept" });
      });
      card.querySelector(`[data-dec="${req.id}"]`).addEventListener("click", async () => {
        if (IS_ONLINE) await clanApi("/api/clan/app_decide", "POST", { app_id: req.id, decision: "decline" });
      });
      reqList.appendChild(card);
    });
  }

  const memList = document.getElementById("roster-members-list");
  if (!memList) return;
  memList.innerHTML = "";
  const sorted = [...(state.members || [])].sort((a, b) => b.ksc - a.ksc);
  const sumKsc = sorted.reduce((s, m) => s + Number(m.ksc || 0), 0) || 1;

  sorted.forEach((m, idx) => {
    const share = ((Number(m.ksc || 0) / sumKsc) * 100).toFixed(1).replace(".", ",");
    const row = document.createElement("div");
    row.className = "card card-row";
    row.style.marginBottom = "8px";
    row.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="rank-num">${String(idx + 1).padStart(2, "0")}</div>
        <div>
          <div style="font-size:14px; font-weight:700;">${m.nick}</div>
          <div style="font-size:12px; color:var(--text-secondary);">${m.role}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:14px; font-weight:800;">${Number(m.ksc || 0).toFixed(1).replace(".", ",")} KSC</div>
        <div style="font-size:11px; color:var(--accent-amber); font-weight:700;">Доля ${share}%</div>
      </div>
    `;
    memList.appendChild(row);
  });
}

// Render All
function renderAll() {
  const tagEl = document.querySelector(".clan-tag");
  if (tagEl) tagEl.textContent = state.tag;
  document.getElementById("hq-clan-lvl").textContent = `УРОВЕНЬ ${state.level}`;

  const nameEl = document.querySelector(".clan-name");
  if (nameEl) nameEl.textContent = state.name;

  const statusSpan = document.querySelector(".clan-status span:last-child");
  const statusDot = document.querySelector(".clan-status .status-dot");
  if (statusSpan) statusSpan.textContent = state.atWar ? "Военное положение" : "Мирное время";
  if (statusDot) statusDot.style.background = state.atWar ? "#f87171" : "#ddfa78";

  const roleEl = document.querySelector(".clan-role");
  if (roleEl) roleEl.textContent = state.roleTitle;

  document.getElementById("val-treasury").textContent = fmt(state.treasury);
  document.getElementById("val-garrison").textContent = fmt(state.garrison);
  document.getElementById("val-influence").textContent = fmt(state.influence);
  document.getElementById("val-personal-balance").textContent = fmt(state.personalBalance);
  document.getElementById("val-hp-pct").textContent = `${state.livingStandard}%`;
  document.getElementById("val-members-count").textContent = `${state.membersCount} / ${state.maxMembers}`;

  const taxEl = document.querySelector("#screen-hq .sub-stats-bar span:nth-child(2) strong");
  if (taxEl) taxEl.textContent = `${state.taxRate}%`;

  const fLvl = Number(state.factoryLvl) || 0;
  document.getElementById("hq-factory-sub").textContent = fLvl > 0 ? `Промышленность · Сумм. ур. ${fLvl}` : "Промышленность не построена";
  document.getElementById("hq-income-amount").textContent = fLvl > 0 ? `+${fmt(state.estIncome)} монет` : "0 монет";

  const incBtn = document.getElementById("btn-collect-income");
  incBtn.disabled = !state.incomeReady;
  incBtn.textContent = state.incomeReady ? "🪙 Собрать доход" : (fLvl > 0 ? "⏳ Доход копится (раз в час)" : "🏗 Постройте цех на Базе");

  const remXp = Math.max(0, 100 - (state.xp % 100));
  document.getElementById("hq-next-goal").textContent = state.bpLevel < 15
    ? `Ещё ${remXp} очков до ${state.bpLevel + 1}-го уровня пропуска`
    : "Все 15 уровней боевого пропуска открыты!";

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
if (IS_ONLINE) {
  clanApi("/api/clan/state", "GET");
}
