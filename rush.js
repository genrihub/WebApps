(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    try { tg.ready(); tg.expand(); } catch (_) {}
  }

  const STORAGE_KEY = "krolya_rabbit_rush_v4";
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

  // Безопасный поиск элементов по списку возможных ID или селекторов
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

  const elBalance = byIdOrSel(["balance-value", "balance-val", "user-balance"], [".balance-value", ".balance-amount"]);
  const elRound = byIdOrSel(["round-number", "round-id", "round-num"], [".round-number", ".round-badge", ".round-label"]);
  const elStatusBadge = byIdOrSel(["round-status-badge", "status-pill", "round-status"], [".status-pill", ".round-status"]);
  const elStatusText = byIdOrSel(["round-status-text", "status-text"], [".status-pill span:last-child", ".status-text"]);
  const elMult = byIdOrSel(["multiplier-display", "mult-value", "coeff-value"], [".multiplier", ".coeff-value", ".mult-display"]);
  const elSubStatus = byIdOrSel(["round-substatus", "sub-status", "round-hint"], [".round-substatus", ".sub-status"]);
  const elArena = byIdOrSel(["arena-card", "graph-arena", "game-arena"], [".arena-card", ".arena"]);
  const elRunner = byIdOrSel(["runner-sprite", "rabbit-runner", "runner"], [".runner-sprite", ".runner"]);
  const elCurveLine = byIdOrSel(["curve-line", "graph-line"], ["svg path[id*='line']", ".curve-line"]);
  const elCurveArea = byIdOrSel(["curve-area", "graph-area"], ["svg path[id*='area']", ".curve-area"]);
  const elHistory = byIdOrSel(["history-strip", "recent-rounds", "history-list"], [".history-strip", ".history-row"]);
  const elBetInput = byIdOrSel(["bet-input", "stake-input"], [".bet-input", "input[type='number']"]);
  const elAutoToggle = byIdOrSel(["auto-cashout-toggle", "auto-toggle"], ["input[type='checkbox']"]);
  const elAutoInput = byIdOrSel(["auto-cashout-input", "auto-input"], [".auto-input", ".autocashout-input"]);
  const elActionBtn = byIdOrSel(["main-action-btn", "action-btn", "bet-btn"], [".action-btn", ".main-btn", "button.primary"]);
  const elSoundBtn = byIdOrSel(["sound-toggle-btn", "sound-btn"], [".sound-btn", "#sound-toggle"]);

  // Web Audio API Synthesizer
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

  // Точная формула краша из web_admin.py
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
    const avatarImg = byIdOrSel(["user-avatar-img", "profile-avatar"], [".brand-logo img", ".avatar img"]);
    const subTitle = document.querySelector(".brand-sub");
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;

    if (u && subTitle) {
      subTitle.textContent = u.username ? `@${u.username}` : (u.first_name || "АРКАДА · КРАШ");
    }

    const candidates = ["./rabbit.svg?v=5", "./rabbit.png?v=5"];
    const fallbackSvg = "data:image/svg+xml;utf8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="36" r="20" fill="#ddfa78"/><ellipse cx="24" cy="14" rx="5" ry="14" fill="#ddfa78"/><ellipse cx="40" cy="14" rx="5" ry="14" fill="#ddfa78"/><rect x="18" y="28" width="28" height="10" rx="5" fill="#121419"/></svg>'
    );

    if (elRunner) {
      const rImg = elRunner.tagName === "IMG" ? elRunner : elRunner.querySelector("img");
      if (rImg) {
        let i = 0;
        rImg.onerror = () => {
          i += 1;
          if (i < candidates.length) rImg.src = candidates[i];
          else { rImg.onerror = null; rImg.src = fallbackSvg; }
        };
        rImg.src = candidates[0];
      }
    }

    if (avatarImg) {
      if (u && u.photo_url) {
        avatarImg.src = u.photo_url;
        avatarImg.onerror = () => { avatarImg.onerror = null; avatarImg.src = candidates[0]; };
      } else {
        let i = 0;
        avatarImg.onerror = () => {
          i += 1;
          if (i < candidates.length) avatarImg.src = candidates[i];
          else { avatarImg.onerror = null; avatarImg.src = fallbackSvg; }
        };
        avatarImg.src = candidates[0];
      }
    }
  }

  const fmt = (n) => Number(n).toFixed(2).replace(".", ",");

  function renderBalance() {
    if (elBalance) elBalance.textContent = fmt(state.balance);
  }

  function renderHistory() {
    if (!elHistory) return;
    elHistory.innerHTML = "";
    state.history.slice(0, 6).forEach((val) => {
      const chip = document.createElement("span");
      let cls = "hist-chip ";
      if (val < 1.5) cls += "low";
      else if (val < 3.0) cls += "mid";
      else if (val < 7.0) cls += "high";
      else cls += "mega";
      chip.className = cls;
      chip.textContent = `${fmt(val)}×`;
      elHistory.appendChild(chip);
    });
  }

  function updateSoundIcon() {
    if (elSoundBtn) elSoundBtn.textContent = state.soundEnabled ? "🔊" : "🔇";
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

  function setStatus(type, badgeText, subText) {
    if (elStatusBadge) elStatusBadge.className = `status-pill ${type}`;
    if (elStatusText) elStatusText.textContent = badgeText;
    else if (elStatusBadge) elStatusBadge.textContent = badgeText;
    if (elSubStatus) elSubStatus.textContent = subText;
  }

  function updateGraphVisual(elapsedSec, isCrashed) {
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
      elCurveLine.style.stroke = isCrashed ? "#f87171" : (cashedOut ? "#4ade80" : "#ddfa78");
    }
    if (elCurveArea) elCurveArea.setAttribute("d", dArea);

    if (elRunner) {
      const pctX = (endX / 340) * 100;
      const pctY = (endY / 170) * 100;
      elRunner.style.left = `${Math.min(82, Math.max(8, pctX))}%`;
      elRunner.style.top = `${Math.min(78, Math.max(14, pctY))}%`;
    }
  }

  function updateActionButton() {
    if (!elActionBtn) return;
    if (phase === "running") {
      if (activeBet > 0 && !cashedOut) {
        elActionBtn.className = "action-btn cashout";
        elActionBtn.disabled = false;
        elActionBtn.textContent = `Забрать ${fmt(activeBet * currentMult)} 🪙`;
      } else if (queuedNextBet) {
        elActionBtn.className = "action-btn queued";
        elActionBtn.disabled = false;
        elActionBtn.textContent = "Ставка принята (отменить)";
      } else {
        elActionBtn.className = "action-btn";
        elActionBtn.disabled = false;
        elActionBtn.textContent = "Ставка на следующий раунд";
      }
    } else if (phase === "crashed") {
      elActionBtn.className = queuedNextBet ? "action-btn queued" : "action-btn";
      elActionBtn.disabled = false;
      elActionBtn.textContent = queuedNextBet ? "Ставка принята (отменить)" : "Ставка на следующий раунд";
    } else {
      elActionBtn.className = "action-btn";
      elActionBtn.disabled = false;
      elActionBtn.textContent = `Поставить ${fmt(state.bet)} 🪙`;
    }
  }

  function performCashout(multToUse) {
    if (phase !== "running" || activeBet <= 0 || cashedOut) return;
    cashedOut = true;
    cashedOutMult = multToUse;
    const winAmount = Math.round(activeBet * multToUse * 100) / 100;
    state.balance = Math.round((state.balance + winAmount) * 100) / 100;
    saveState();
    renderBalance();
    playCashoutSound();
    setStatus("won", "АВТОВЫВОД СРАБОТАЛ", `Выигрыш зафиксирован на ${fmt(multToUse)}× (+${fmt(winAmount)} 🪙)`);
    updateActionButton();
  }

  function finishCrash() {
    phase = "crashed";
    currentMult = crashPoint;
    if (elMult) {
      elMult.textContent = `${fmt(crashPoint)}×`;
      elMult.classList.add("crashed");
    }
    if (elArena) {
      elArena.classList.remove("shake");
      void elArena.offsetWidth;
      elArena.classList.add("shake");
    }
    if (elRunner) {
      elRunner.classList.remove("running");
      elRunner.classList.add("crashed");
    }
    updateGraphVisual(Math.min(8, (performance.now() - roundStartTs) / 1000), true);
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
      startNewRound(startWithBet);
    }, 2200);
  }

  function loop(nowTs) {
    if (phase !== "running") return;
    const elapsedSec = Math.max(0, (nowTs - roundStartTs) / 1000);
    const nextMult = calcMultiplierAtElapsed(elapsedSec);

    if (nextMult >= crashPoint) {
      finishCrash();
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
      state.autoCashoutTarget >= 1.01 &&
      currentMult >= state.autoCashoutTarget
    ) {
      performCashout(state.autoCashoutTarget);
    }

    updateGraphVisual(elapsedSec, false);
    updateActionButton();
    rafId = requestAnimationFrame(loop);
  }

  function startNewRound(withBet) {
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

    if (elMult) {
      elMult.classList.remove("crashed");
      elMult.textContent = "1,00×";
    }
    if (elRunner) {
      elRunner.classList.remove("crashed");
      elRunner.classList.add("running");
      elRunner.style.left = "14%";
      elRunner.style.top = "68%";
    }
    updateGraphVisual(0, false);

    playStartSound();
    setStatus(
      "running",
      "РАУНД ИДЁТ",
      activeBet > 0 ? `Ставка ${fmt(activeBet)} 🪙 в игре` : "Ставки закрыты"
    );
    updateActionButton();

    if (crashPoint <= 1.00) {
      setTimeout(() => finishCrash(), 250);
      return;
    }

    rafId = requestAnimationFrame(loop);
  }

  // Привязка обработчиков ко всем кнопкам
  if (elBetInput) {
    elBetInput.value = state.bet.toFixed(2);
    elBetInput.addEventListener("change", () => {
      let v = parseFloat(String(elBetInput.value).replace(",", "."));
      if (isNaN(v) || v < 1) v = 1;
      if (v > 100000) v = 100000;
      state.bet = Math.round(v * 100) / 100;
      elBetInput.value = state.bet.toFixed(2);
      saveState();
      updateActionButton();
    });
  }

  const minusBtn = byIdOrSel(["bet-minus", "btn-minus"], [".stepper-btn:first-child"]);
  const plusBtn = byIdOrSel(["bet-plus", "btn-plus"], [".stepper-btn:last-child"]);

  minusBtn?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.max(1, Math.round((state.bet - 5) * 100) / 100);
    if (elBetInput) elBetInput.value = state.bet.toFixed(2);
    saveState();
    updateActionButton();
  });

  plusBtn?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.min(100000, Math.round((state.bet + 5) * 100) / 100);
    if (elBetInput) elBetInput.value = state.bet.toFixed(2);
    saveState();
    updateActionButton();
  });

  document.querySelectorAll(".preset-btn, [data-mult]").forEach((btn) => {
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
        updateActionButton();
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

  elActionBtn?.addEventListener("click", () => {
    getAudioCtx();
    if (phase === "running") {
      if (activeBet > 0 && !cashedOut) {
        performCashout(currentMult);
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
      startNewRound(true);
    }
  });

  // Запуск
  setupProfileAndAssets();
  updateSoundIcon();
  renderBalance();
  renderHistory();
  startNewRound(false);
})();
