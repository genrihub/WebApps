(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    try { tg.ready(); tg.expand(); } catch (_) {}
  }

  const STORAGE_KEY = "krolya_rabbit_rush_v6";
  const DEFAULT_STATE = {
    balance: 1000.0,
    bet: 10.0,
    autoCashoutEnabled: true,
    autoCashoutTarget: 2.0,
    roundNumber: 1,
    soundEnabled: true,
    history: [3.56, 5.88, 1.24, 2.81, 1.92]
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const p = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...p,
        history: Array.isArray(p.history) ? p.history.slice(0, 8) : [...DEFAULT_STATE.history]
      };
    } catch (_) {
      return { ...DEFAULT_STATE };
    }
  }

  let state = loadState();
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function byIdOrSel(ids, selectors) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) return el;
    }
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  const elBalance = byIdOrSel(["balance-value", "balance-val"], [".balance-val", ".balance-value"]);
  const elRound = byIdOrSel(["round-number", "round-id"], [".round-id", ".round-number"]);
  const elStatusBadge = byIdOrSel(["round-status-badge", "status-pill"], [".status-pill"]);
  const elStatusText = byIdOrSel(["round-status-text"], [".status-pill span:last-child"]);
  const elMult = byIdOrSel(["multiplier-display", "mult-value"], [".mult-value", ".multiplier"]);
  const elSubStatus = byIdOrSel(["round-substatus", "mult-sub"], [".mult-sub", ".round-substatus"]);
  const elArena = byIdOrSel(["arena-card"], [".arena-card"]);
  const elRunner = byIdOrSel(["runner-sprite"], [".runner-sprite"]);
  const elCurveLine = byIdOrSel(["curve-line"], ["svg path[id*='line']", ".curve-line"]);
  const elCurveArea = byIdOrSel(["curve-area"], ["svg path[id*='area']", ".curve-area"]);
  const elHistory = byIdOrSel(["history-strip", "history-row"], [".history-row", ".history-strip"]);
  const elBetInput = byIdOrSel(["bet-input"], [".bet-input"]);
  const elAutoToggle = byIdOrSel(["auto-cashout-toggle"], [".switch input", "input[type='checkbox']"]);
  const elAutoInput = byIdOrSel(["auto-cashout-input"], [".auto-mult-input", ".auto-input"]);
  const elActionBtn = byIdOrSel(["main-action-btn"], [".action-btn"]);
  const elSoundBtn = byIdOrSel(["sound-toggle-btn"], [".sound-btn"]);

  const qs = new URLSearchParams(window.location.search);
  const API_PRIMARY = (qs.get("api") || "").replace(/\/+$/, "");
  const API_BACKUP = (qs.get("api2") || API_PRIMARY).replace(/\/+$/, "");
  const UID_PARAM = qs.get("uid") || "";
  const SIG_PARAM = qs.get("sig") || "";
  const INIT_DATA = (tg && tg.initData) || "";
  const IS_ONLINE = Boolean(API_PRIMARY && (INIT_DATA || (UID_PARAM && SIG_PARAM)));

  // Web Audio API
  let audioCtx = null;
  function getAudioCtx() {
    if (!state.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, type, duration, gainVal, delay = 0) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const playClickSound = () => playTone(540, "sine", 0.06, 0.05);
  const playStartSound = () => {
    playTone(320, "triangle", 0.12, 0.07, 0);
    playTone(480, "triangle", 0.16, 0.07, 0.07);
  };
  const playTickSound = (m) => playTone(Math.min(1100, 380 + m * 35), "sine", 0.045, 0.03);
  const playCashoutSound = () => {
    playTone(523.25, "triangle", 0.16, 0.09, 0);
    playTone(659.25, "triangle", 0.16, 0.09, 0.08);
    playTone(783.99, "triangle", 0.28, 0.11, 0.16);
  };
  const playCrashSound = () => {
    playTone(150, "sawtooth", 0.25, 0.11, 0);
    playTone(85, "sawtooth", 0.35, 0.12, 0.08);
  };

  function generateCrashPoint() {
    const r = Math.random();
    if (r < 0.09) return 1.00;
    const val = 0.91 / (1.0 - r);
    return Math.round(Math.min(50.0, Math.max(1.01, val)) * 100) / 100;
  }

  function calcMultiplierAtElapsed(elapsedSec) {
    const raw = 1.0 + (elapsedSec * 0.18) + (Math.pow(elapsedSec, 1.65) * 0.06);
    return Math.round(raw * 100) / 100;
  }

  function setupProfileAndAssets() {
    const avatarImg = byIdOrSel(["user-avatar-img"], [".brand-icon img"]);
    const subTitle = document.querySelector(".brand-sub");
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;

    if (u && subTitle) {
      subTitle.textContent = u.username ? `@${u.username}` : (u.first_name || "АРКАДА · КРАШ");
    }

    const candidates = ["./rabbit.svg?v=7", "./rabbit.png?v=7"];
    if (elRunner) {
      const rImg = elRunner.tagName === "IMG" ? elRunner : elRunner.querySelector("img");
      if (rImg) {
        let i = 0;
        rImg.onerror = () => {
          i += 1;
          if (i < candidates.length) rImg.src = candidates[i];
        };
        rImg.src = candidates[0];
      }
    }

    if (avatarImg) {
      if (u && u.photo_url) {
        avatarImg.src = u.photo_url;
        avatarImg.onerror = () => { avatarImg.onerror = null; avatarImg.src = candidates[0]; };
      } else {
        avatarImg.src = candidates[0];
      }
    }
  }

  const fmt = (n) => Number(n).toFixed(2).replace(".", ",");

  function renderBalance(highlightWin = false) {
    if (!elBalance) return;
    elBalance.textContent = fmt(state.balance);
    if (highlightWin) {
      elBalance.classList.add("win");
      setTimeout(() => elBalance.classList.remove("win"), 1200);
    }
  }

  function renderHistory() {
    if (!elHistory) return;
    elHistory.innerHTML = "";
    state.history.slice(0, 6).forEach((val) => {
      const pill = document.createElement("span");
      let cls = "hist-pill";
      if (val < 1.5) cls += " low";
      else if (val >= 5.0) cls += " high";
      pill.className = cls;
      pill.textContent = `${fmt(val)}×`;
      elHistory.appendChild(pill);
    });
  }

  function updateSoundIcon() {
    if (!elSoundBtn) return;
    elSoundBtn.textContent = state.soundEnabled ? "🔊" : "🔇";
    elSoundBtn.classList.toggle("muted", !state.soundEnabled);
  }

  function setStatus(pillCls, badgeText, subText) {
    if (elStatusBadge) elStatusBadge.className = `status-pill ${pillCls}`.trim();
    if (elStatusText) elStatusText.textContent = badgeText;
    else if (elStatusBadge) elStatusBadge.textContent = badgeText;
    if (elSubStatus) elSubStatus.textContent = subText;
  }

  // Плавная отрисовка кривой без выхода кролика за пределы арены
  function updateGraphVisual(elapsedSec, isCrashed, isCashed) {
    const progress = Math.min(1, elapsedSec / 8.0);
    const startX = 24;
    const startY = 148;
    const endX = startX + progress * 250;
    const endY = startY - Math.pow(progress, 1.35) * 108;
    const ctrlX = startX + (endX - startX) * 0.55;
    const ctrlY = startY - (startY - endY) * 0.2;

    const dLine = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;
    const dArea = `${dLine} L ${endX} ${startY} L ${startX} ${startY} Z`;

    if (elCurveLine) {
      elCurveLine.setAttribute("d", dLine);
      elCurveLine.style.stroke = isCrashed ? "#f87171" : (isCashed ? "#4ade80" : "#ddfa78");
    }
    if (elCurveArea) elCurveArea.setAttribute("d", dArea);

    if (elRunner) {
      // Двигаем кролика через CSS right/bottom в рамках арены (right: 14px, bottom: 24px в rush.css)
      const liftY = Math.round(progress * 26);
      const shiftX = Math.round((1 - progress) * 12);
      elRunner.style.left = "";
      elRunner.style.top = "";
      elRunner.style.right = `${14 + shiftX}px`;
      elRunner.style.bottom = `${24 + liftY}px`;
    }
  }

  // ==================== ОНЛАЙН РЕЖИМ (ЖИВОЙ СЕРВЕР RENDER) ====================
  async function apiRequest(path, method = "GET", bodyObj = null) {
    const sep = path.includes("?") ? "&" : "?";
    const authQs = `uid=${encodeURIComponent(UID_PARAM)}&sig=${encodeURIComponent(SIG_PARAM)}`;
    const urls = [API_PRIMARY, API_BACKUP].filter(Boolean);

    for (const base of urls) {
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
        const resp = await fetch(`${base}${path}${sep}${authQs}`, opts);
        const data = await resp.json();
        return { ok: resp.ok, status: resp.status, data };
      } catch (_) {}
    }
    return { ok: false, status: 0, data: { error: "Нет связи с сервером" } };
  }

  let phase = "idle";
  let currentMult = 1.00;
  let crashPoint = 1.50;
  let roundStartTs = 0;
  let activeBet = 0;
  let cashedOut = false;
  let cashedOutMult = 0;
  let queuedNextBet = false;
  let lastTickStep = 0;
  let rafId = null;

  function setButtonState(cls, text, disabled = false) {
    if (!elActionBtn) return;
    elActionBtn.className = `action-btn ${cls}`.trim();
    elActionBtn.textContent = text;
    elActionBtn.disabled = disabled;
  }

  function updateActionButton() {
    if (!elActionBtn) return;
    if (phase === "running") {
      if (activeBet > 0 && !cashedOut) {
        setButtonState("cashout", `Забрать ${fmt(activeBet * currentMult)} 🪙`, false);
      } else if (queuedNextBet) {
        setButtonState("lime", "Ставка принята (отменить)", false);
      } else {
        setButtonState("lime", "Ставка на следующий раунд", false);
      }
    } else if (phase === "crashed") {
      if (queuedNextBet) {
        setButtonState("lime", "Ставка принята (отменить)", false);
      } else {
        setButtonState("lime", "Ставка на следующий раунд", false);
      }
    } else {
      setButtonState("lime", `Поставить ${fmt(state.bet)} 🪙`, false);
    }
  }

  function performLocalCashout(multToUse) {
    if (phase !== "running" || activeBet <= 0 || cashedOut) return;
    cashedOut = true;
    cashedOutMult = multToUse;
    const winAmount = Math.round(activeBet * multToUse * 100) / 100;
    state.balance = Math.round((state.balance + winAmount) * 100) / 100;
    saveState();
    renderBalance(true);
    playCashoutSound();
    if (elMult) elMult.classList.add("cashed");
    setStatus("", "ВЫИГРЫШ ЗАФИКСИРОВАН", `Вы забрали +${fmt(winAmount)} 🪙 на ${fmt(multToUse)}×`);
    updateActionButton();
  }

  function finishLocalCrash() {
    phase = "crashed";
    currentMult = crashPoint;
    if (elMult) {
      elMult.textContent = `${fmt(crashPoint)}×`;
      elMult.classList.remove("cashed");
      elMult.classList.add("crashed");
    }
    if (elArena) {
      elArena.classList.remove("crashed");
      void elArena.offsetWidth;
      elArena.classList.add("crashed");
    }
    if (elRunner) {
      elRunner.classList.remove("running");
      elRunner.classList.add("crashed");
    }
    updateGraphVisual(Math.min(8, (performance.now() - roundStartTs) / 1000), true, false);
    playCrashSound();

    if (activeBet > 0 && !cashedOut) {
      setStatus("crashed", "КРАШ", `Забег завершён · ставка ${fmt(activeBet)} 🪙 сгорела`);
    } else if (cashedOut) {
      setStatus("crashed", "КРАШ", `Забег завершён · ваш выигрыш ${fmt(activeBet * cashedOutMult)} 🪙`);
    } else {
      setStatus("crashed", "КРАШ", "Забег завершён");
    }

    state.history.unshift(crashPoint);
    state.history = state.history.slice(0, 8);
    state.roundNumber += 1;
    saveState();
    renderHistory();
    updateActionButton();

    setTimeout(() => {
      const startWithBet = queuedNextBet;
      queuedNextBet = false;
      startLocalRound(startWithBet);
    }, 2300);
  }

  function localLoop(nowTs) {
    if (phase !== "running") return;
    const elapsedSec = Math.max(0, (nowTs - roundStartTs) / 1000);
    const nextMult = calcMultiplierAtElapsed(elapsedSec);

    if (nextMult >= crashPoint) {
      finishLocalCrash();
      return;
    }

    currentMult = nextMult;
    if (elMult) elMult.textContent = `${fmt(currentMult)}×`;

    const tickStep = Math.floor((currentMult - 1.0) / 0.25);
    if (tickStep > lastTickStep) {
      lastTickStep = tickStep;
      playTickSound(currentMult);
    }

    if (
      activeBet > 0 &&
      !cashedOut &&
      state.autoCashoutEnabled &&
      state.autoCashoutTarget >= 1.05 &&
      currentMult >= state.autoCashoutTarget
    ) {
      performLocalCashout(state.autoCashoutTarget);
    }

    updateGraphVisual(elapsedSec, false, cashedOut);
    updateActionButton();
    rafId = requestAnimationFrame(localLoop);
  }

  function startLocalRound(withBet) {
    if (rafId) cancelAnimationFrame(rafId);
    if (elRound) elRound.textContent = `РАУНД #${state.roundNumber}`;

    activeBet = 0;
    cashedOut = false;
    cashedOutMult = 0;
    lastTickStep = 0;

    if (withBet) {
      const betVal = Math.max(1, Math.round(state.bet * 100) / 100);
      if (state.balance < betVal) {
        if (state.balance < 1) state.balance = 1000.0;
        else withBet = false;
      }
      if (withBet) {
        state.balance = Math.round((state.balance - betVal) * 100) / 100;
        activeBet = betVal;
        saveState();
        renderBalance();
      }
    }

    crashPoint = generateCrashPoint();
    currentMult = 1.00;
    phase = "running";
    roundStartTs = performance.now();

    if (elArena) elArena.classList.remove("crashed");
    if (elMult) {
      elMult.classList.remove("crashed", "cashed");
      elMult.textContent = "1,00×";
    }
    if (elRunner) {
      elRunner.classList.remove("crashed");
      elRunner.classList.add("running");
    }
    updateGraphVisual(0, false, false);

    playStartSound();
    setStatus(
      "",
      "РАУНД ИДЁТ",
      activeBet > 0 ? `Ставка ${fmt(activeBet)} 🪙 в игре` : "Ставки закрыты"
    );
    updateActionButton();

    if (crashPoint <= 1.00) {
      setTimeout(() => finishLocalCrash(), 260);
      return;
    }

    rafId = requestAnimationFrame(localLoop);
  }

  let serverLastStatus = "";
  let serverAutoSent = false;

  async function syncServerLoop() {
    const res = await apiRequest("/api/crash/state", "GET");
    if (!res.ok || !res.data || res.data.error) {
      setTimeout(syncServerLoop, 1200);
      return;
    }
    const d = res.data;
    state.balance = Number(d.balance ?? state.balance);
    renderBalance();

    if (Array.isArray(d.history) && d.history.length) {
      state.history = d.history.map(Number);
      renderHistory();
    }

    const myBet = d.my_bet;
    const hasPlayingBet = myBet && myBet.status === "playing";
    const hasWonBet = myBet && myBet.status === "won";
    const m = Number(d.mult || 1.0);
    currentMult = m;

    if (d.status === "betting") {
      phase = "idle";
      serverAutoSent = false;
      if (elArena) elArena.classList.remove("crashed");
      if (elMult) {
        elMult.classList.remove("crashed", "cashed");
        elMult.textContent = "1,00×";
      }
      if (elRunner) {
        elRunner.classList.remove("crashed");
        elRunner.classList.add("running");
      }
      updateGraphVisual(0, false, false);
      setStatus("waiting", "ОЖИДАНИЕ СТАВОК", "Сделайте ставку для старта забега");
      setButtonState("lime", `Поставить ${Math.round(state.bet)} 🪙`, false);
    } else if (d.status === "countdown") {
      phase = "countdown";
      serverAutoSent = false;
      if (elArena) elArena.classList.remove("crashed");
      if (elMult) {
        elMult.classList.remove("crashed", "cashed");
        elMult.textContent = "1,00×";
      }
      updateGraphVisual(0, false, false);
      setStatus("waiting", `СТАРТ ЧЕРЕЗ ${d.countdown_left} С`, myBet ? `Ваша ставка ${myBet.amount} 🪙 принята` : "Успейте сделать ставку!");
      if (myBet) {
        setButtonState("lime", `Отменить ставку (${myBet.amount} 🪙)`, false);
      } else {
        setButtonState("lime", `Поставить ${Math.round(state.bet)} 🪙`, false);
      }
    } else if (d.status === "flying") {
      if (serverLastStatus !== "flying") {
        playStartSound();
        lastTickStep = 0;
      }
      phase = "running";
      if (elArena) elArena.classList.remove("crashed");
      if (elMult) {
        elMult.classList.remove("crashed");
        if (hasWonBet) elMult.classList.add("cashed");
        elMult.textContent = `${fmt(m)}×`;
      }
      if (elRunner) {
        elRunner.classList.remove("crashed");
        elRunner.classList.add("running");
      }
      const approxSec = Math.max(0, (m - 1.0) / 0.35);
      updateGraphVisual(approxSec, false, hasWonBet);

      const tickStep = Math.floor((m - 1.0) / 0.25);
      if (tickStep > lastTickStep) {
        lastTickStep = tickStep;
        playTickSound(m);
      }

      if (hasWonBet) {
        setStatus("", "ВЫИГРЫШ ЗАФИКСИРОВАН", `Забрано +${myBet.win} 🪙 на ${fmt(myBet.cashout_mult)}×`);
        setButtonState("disabled", `Забрано +${myBet.win} 🪙`, true);
      } else if (hasPlayingBet) {
        setStatus("", "РАУНД ИДЁТ", `Ставка ${myBet.amount} 🪙 в игре`);
        const potential = Math.floor(myBet.amount * m);
        setButtonState("cashout", `Забрать ${potential} 🪙`, m < 1.05);

        if (!serverAutoSent && state.autoCashoutEnabled && m >= state.autoCashoutTarget && m >= 1.05) {
          serverAutoSent = true;
          apiRequest("/api/crash/cashout", "POST", {}).then((rOut) => {
            if (rOut.ok) playCashoutSound();
          });
        }
      } else {
        setStatus("", "РАУНД ИДЁТ", "Ставки закрыты");
        setButtonState("disabled", "Раунд идёт...", true);
      }
    } else if (d.status === "crashed") {
      if (serverLastStatus !== "crashed") {
        playCrashSound();
        state.roundNumber += 1;
        saveState();
        if (elRound) elRound.textContent = `РАУНД #${state.roundNumber}`;
      }
      phase = "crashed";
      if (elArena) elArena.classList.add("crashed");
      if (elMult) {
        elMult.classList.remove("cashed");
        elMult.classList.add("crashed");
        elMult.textContent = `${fmt(m)}×`;
      }
      if (elRunner) {
        elRunner.classList.remove("running");
        elRunner.classList.add("crashed");
      }
      updateGraphVisual(5, true, false);
      setStatus("crashed", "КРАШ", `Забег завершён на ${fmt(m)}×`);
      setButtonState("lime", "Новый раунд", false);
    }

    serverLastStatus = d.status;
    setTimeout(syncServerLoop, d.status === "flying" ? 260 : 650);
  }

  if (elBetInput) {
    elBetInput.value = state.bet.toFixed(2);
    elBetInput.addEventListener("change", () => {
      let v = parseFloat(String(elBetInput.value).replace(",", "."));
      if (isNaN(v) || v < 1) v = 1;
      if (v > 100000) v = 100000;
      state.bet = Math.round(v * 100) / 100;
      elBetInput.value = state.bet.toFixed(2);
      saveState();
      if (!IS_ONLINE) updateActionButton();
    });
  }

  const minusBtn = byIdOrSel(["bet-minus"], [".stepper-box .step-btn:first-child"]);
  const plusBtn = byIdOrSel(["bet-plus"], [".stepper-box .step-btn:last-child"]);

  minusBtn?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.max(1, Math.round((state.bet - 5) * 100) / 100);
    if (elBetInput) elBetInput.value = state.bet.toFixed(2);
    saveState();
    if (!IS_ONLINE) updateActionButton();
  });

  plusBtn?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.min(100000, Math.round((state.bet + 5) * 100) / 100);
    if (elBetInput) elBetInput.value = state.bet.toFixed(2);
    saveState();
    if (!IS_ONLINE) updateActionButton();
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      playClickSound();
      let mult = parseFloat(btn.dataset.mult || "");
      if (isNaN(mult)) {
        const txt = (btn.textContent || "").replace("×", "").replace("x", "").replace(",", ".").trim();
        mult = parseFloat(txt);
      }
      if (!isNaN(mult) && mult > 0) {
        let nextBet = Math.round(state.bet * mult * 100) / 100;
        if (nextBet < 1) nextBet = 1;
        if (nextBet > 100000) nextBet = 100000;
        state.bet = nextBet;
        if (elBetInput) elBetInput.value = state.bet.toFixed(2);
        saveState();
        if (!IS_ONLINE) updateActionButton();
      }
      btn.classList.add("active");
      setTimeout(() => btn.classList.remove("active"), 180);
    });
  });

  if (elAutoToggle) {
    elAutoToggle.checked = Boolean(state.autoCashoutEnabled);
    elAutoToggle.addEventListener("change", () => {
      playClickSound();
      state.autoCashoutEnabled = elAutoToggle.checked;
      saveState();
    });
  }

  if (elAutoInput) {
    elAutoInput.value = state.autoCashoutTarget.toFixed(2);
    elAutoInput.addEventListener("change", () => {
      let v = parseFloat(String(elAutoInput.value).replace(",", "."));
      if (isNaN(v) || v < 1.05) v = 1.05;
      if (v > 50.0) v = 50.0;
      state.autoCashoutTarget = Math.round(v * 100) / 100;
      elAutoInput.value = state.autoCashoutTarget.toFixed(2);
      saveState();
    });
  }

  elSoundBtn?.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    updateSoundIcon();
    if (state.soundEnabled) playClickSound();
    saveState();
  });

  elActionBtn?.addEventListener("click", async () => {
    getAudioCtx();

    if (IS_ONLINE) {
      if (phase === "idle") {
        playClickSound();
        await apiRequest("/api/crash/bet", "POST", { amount: Math.max(10, Math.round(state.bet)) });
      } else if (phase === "countdown") {
        playClickSound();
        const isCancel = (elActionBtn.textContent || "").includes("Отменить");
        if (isCancel) {
          await apiRequest("/api/crash/cancel", "POST", {});
        } else {
          await apiRequest("/api/crash/bet", "POST", { amount: Math.max(10, Math.round(state.bet)) });
        }
      } else if (phase === "running") {
        const rOut = await apiRequest("/api/crash/cashout", "POST", {});
        if (rOut.ok) playCashoutSound();
      } else if (phase === "crashed") {
        playClickSound();
        await apiRequest("/api/crash/next", "POST", {});
      }
      return;
    }

    if (phase === "running") {
      if (activeBet > 0 && !cashedOut) {
        performLocalCashout(currentMult);
      } else {
        playClickSound();
        queuedNextBet = !queuedNextBet;
        updateActionButton();
      }
    } else if (phase === "crashed") {
      playClickSound();
      queuedNextBet = !queuedNextBet;
      updateActionButton();
    } else {
      startLocalRound(true);
    }
  });

  setupProfileAndAssets();
  updateSoundIcon();
  renderBalance();
  renderHistory();
  if (elRound) elRound.textContent = `РАУНД #${state.roundNumber}`;

  if (IS_ONLINE) {
    syncServerLoop();
  } else {
    startLocalRound(false);
  }
})();
