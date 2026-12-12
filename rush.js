(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    try { tg.ready(); tg.expand(); } catch (_) {}
  }

  const STORAGE_KEY = "krolya_rabbit_rush_v9";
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

  const elAvatarImg = document.getElementById("user-avatar-img");
  const elHeaderSub = document.getElementById("header-sub");
  const elSoundBtn = document.getElementById("btn-sound-toggle");
  const elBalance = document.getElementById("balance-val");
  const elArena = document.getElementById("arena-card");
  const elStatusPill = document.getElementById("status-pill");
  const elStatusText = document.getElementById("status-text");
  const elRound = document.getElementById("round-id");
  const elGradTop = document.getElementById("grad-stop-top");
  const elGradBot = document.getElementById("grad-stop-bot");
  const elCurveArea = document.getElementById("curve-area");
  const elCurveLine = document.getElementById("curve-line");
  const elCurveDot = document.getElementById("curve-dot");
  const elMult = document.getElementById("mult-value");
  const elSubStatus = document.getElementById("mult-sub");
  const elRunner = document.getElementById("runner-sprite");
  const elRunnerImg = document.getElementById("runner-img");
  const elHistory = document.getElementById("history-row");
  const elBetMinus = document.getElementById("btn-bet-minus");
  const elBetInput = document.getElementById("bet-input");
  const elBetPlus = document.getElementById("btn-bet-plus");
  const elAutoInput = document.getElementById("auto-mult-input");
  const elAutoToggle = document.getElementById("auto-toggle");
  const elActionBtn = document.getElementById("main-action-btn");

  const qs = new URLSearchParams(window.location.search);
  const API_PRIMARY = (qs.get("api") || "").replace(/\/+$/, "");
  const API_BACKUP = (qs.get("api2") || API_PRIMARY).replace(/\/+$/, "");
  const UID_PARAM = qs.get("uid") || "";
  const SIG_PARAM = qs.get("sig") || "";
  const INIT_DATA = (tg && tg.initData) || "";
  const IS_ONLINE = Boolean(API_PRIMARY && (INIT_DATA || (UID_PARAM && SIG_PARAM)));

  // Тост-уведомления об ошибках и событиях
  const toastEl = document.createElement("div");
  toastEl.style.cssText = [
    "position:fixed",
    "top:16px",
    "left:50%",
    "transform:translateX(-50%) translateY(-20px)",
    "background:#232732",
    "color:#f5f6f8",
    "border:1px solid #f87171",
    "padding:10px 16px",
    "border-radius:14px",
    "font-size:13px",
    "font-weight:700",
    "z-index:9999",
    "opacity:0",
    "pointer-events:none",
    "transition:all 0.22s ease",
    "max-width:90%",
    "text-align:center",
    "box-shadow:0 8px 24px rgba(0,0,0,0.55)"
  ].join(";");
  document.body.appendChild(toastEl);

  let toastTimer = null;
  function showToast(msg, type = "error") {
    toastEl.textContent = msg;
    toastEl.style.borderColor = type === "win" ? "#4ade80" : (type === "info" ? "#ddfa78" : "#f87171");
    toastEl.style.opacity = "1";
    toastEl.style.transform = "translateX(-50%) translateY(0)";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.opacity = "0";
      toastEl.style.transform = "translateX(-50%) translateY(-20px)";
    }, 2600);
  }

  // Звуки Web Audio API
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

  function estimateElapsedFromMult(m) {
    if (m <= 1.0) return 0;
    let lo = 0, hi = 25;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) * 0.5;
      const val = 1.0 + (mid * 0.18) + (Math.pow(mid, 1.65) * 0.06);
      if (val < m) lo = mid; else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  function setupProfileAndAssets() {
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (u && elHeaderSub) {
      elHeaderSub.textContent = u.username ? `@${u.username}` : (u.first_name || "АРКАДА · КРАШ");
    }
    const rabbitPath = "./rabbit.svg?v=9";
    if (elRunnerImg) elRunnerImg.src = rabbitPath;
    if (elAvatarImg) {
      if (u && u.photo_url) {
        elAvatarImg.src = u.photo_url;
        elAvatarImg.onerror = () => { elAvatarImg.onerror = null; elAvatarImg.src = rabbitPath; };
      } else {
        elAvatarImg.src = rabbitPath;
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
    if (elStatusPill) elStatusPill.className = `status-pill ${pillCls}`.trim();
    if (elStatusText) elStatusText.textContent = badgeText;
    if (elSubStatus) elSubStatus.textContent = subText;
  }

  function updateGraphVisual(elapsedSec, isCrashed, isCashed) {
    const progress = Math.min(1, elapsedSec / 8.0);
    const startX = 14;
    const startY = 170;
    const endX = startX + progress * 250;
    const endY = startY - Math.pow(progress, 1.3) * 118;
    const ctrlX = startX + (endX - startX) * 0.55;
    const ctrlY = startY - (startY - endY) * 0.16;

    const dLine = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;
    const dArea = `${dLine} L ${endX} ${startY} L ${startX} ${startY} Z`;
    const strokeCol = isCrashed ? "#f87171" : (isCashed ? "#4ade80" : "#ddfa78");

    if (elCurveLine) {
      elCurveLine.setAttribute("d", dLine);
      elCurveLine.setAttribute("stroke", strokeCol);
    }
    if (elCurveArea) elCurveArea.setAttribute("d", dArea);
    if (elCurveDot) {
      elCurveDot.setAttribute("cx", String(endX));
      elCurveDot.setAttribute("cy", String(endY));
      elCurveDot.setAttribute("fill", strokeCol);
    }
    if (elGradTop) elGradTop.setAttribute("stop-color", strokeCol);
    if (elGradBot) elGradBot.setAttribute("stop-color", strokeCol);

    if (elRunner) {
      const xPct = (endX / 360) * 100;
      const yPct = (endY / 185) * 100;
      elRunner.style.right = "auto";
      elRunner.style.bottom = "auto";
      elRunner.style.left = `calc(${xPct}% - 44px)`;
      elRunner.style.top = `calc(${yPct}% - 68px)`;
    }
  }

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

  function updateLocalActionButton() {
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
      setButtonState("lime", queuedNextBet ? "Ставка принята (отменить)" : "Ставка на следующий раунд", false);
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
    showToast(`Вы забрали +${fmt(winAmount)} 🪙 (${fmt(multToUse)}×)!`, "win");
    setStatus("", "ВЫИГРЫШ ЗАФИКСИРОВАН", `Забрано +${fmt(winAmount)} 🪙 · ждём финиш раунда`);
    updateLocalActionButton();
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
    updateLocalActionButton();

    setTimeout(() => {
      const startWithBet = queuedNextBet;
      queuedNextBet = false;
      startLocalRound(startWithBet);
    }, 2400);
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
    updateLocalActionButton();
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
      const betVal = Math.max(10, Math.round(state.bet));
      if (state.balance < betVal) {
        showToast(`Недостаточно монет (нужно ${betVal} 🪙, баланс: ${fmt(state.balance)})`, "error");
        withBet = false;
      } else {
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
    setStatus("", "РАУНД ИДЁТ", activeBet > 0 ? `Ставка ${fmt(activeBet)} 🪙 в игре` : "Ставки закрыты");
    updateLocalActionButton();

    if (crashPoint <= 1.00) {
      setTimeout(() => finishLocalCrash(), 280);
      return;
    }
    rafId = requestAnimationFrame(localLoop);
  }

  // ==================== ОНЛАЙН РЕЖИМ (БЕСПРЕРЫВНЫЙ ЖИВОЙ СТОЛ НА СЕРВЕРЕ) ====================
  let serverLastStatus = "";
  let serverAutoSent = false;
  let serverSmoothRaf = null;
  let serverAnchorTime = 0;
  let serverAnchorElapsed = 0;
  let serverFlyingCashed = false;
  let serverNextRoundTimer = null;

  function stopServerSmoothLoop() {
    if (serverSmoothRaf) {
      cancelAnimationFrame(serverSmoothRaf);
      serverSmoothRaf = null;
    }
  }

  function startServerSmoothLoop() {
    stopServerSmoothLoop();
    const step = (nowTs) => {
      if (phase !== "running") return;
      const dt = Math.max(0, (nowTs - serverAnchorTime) / 1000);
      const estElapsed = serverAnchorElapsed + dt;
      const estMult = calcMultiplierAtElapsed(estElapsed);
      if (elMult) elMult.textContent = `${fmt(estMult)}×`;
      updateGraphVisual(estElapsed, false, serverFlyingCashed);
      serverSmoothRaf = requestAnimationFrame(step);
    };
    serverSmoothRaf = requestAnimationFrame(step);
  }

  async function syncServerLoop() {
    const res = await apiRequest("/api/crash/state", "GET");
    if (!res.ok || !res.data || res.data.error) {
      if (res.data && res.data.error && serverLastStatus === "") {
        showToast(res.data.error, "error");
      }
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
    serverFlyingCashed = Boolean(hasWonBet);

    if (d.status === "betting") {
      stopServerSmoothLoop();
      clearTimeout(serverNextRoundTimer);
      serverNextRoundTimer = null;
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
      setStatus("waiting", "ОЖИДАНИЕ СТАВОК", "Сделайте ставку — забег стартует автоматически");
      setButtonState("lime", `Поставить ${Math.round(state.bet)} 🪙`, false);
    } else if (d.status === "countdown") {
      stopServerSmoothLoop();
      clearTimeout(serverNextRoundTimer);
      serverNextRoundTimer = null;
      phase = "countdown";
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
      setStatus(
        "waiting",
        `СТАРТ ЧЕРЕЗ ${d.countdown_left} С`,
        myBet ? `Ваша ставка ${myBet.amount} 🪙 принята` : "Успейте сделать ставку!"
      );
      if (myBet) setButtonState("lime", `Отменить ставку (${myBet.amount} 🪙)`, false);
      else setButtonState("lime", `Поставить ${Math.round(state.bet)} 🪙`, false);
    } else if (d.status === "flying") {
      clearTimeout(serverNextRoundTimer);
      serverNextRoundTimer = null;
      if (serverLastStatus !== "flying") {
        playStartSound();
        lastTickStep = 0;
      }
      phase = "running";
      serverAnchorTime = performance.now();
      serverAnchorElapsed = estimateElapsedFromMult(m);
      if (elArena) elArena.classList.remove("crashed");
      if (elMult) {
        elMult.classList.remove("crashed");
        if (hasWonBet) elMult.classList.add("cashed");
      }
      if (elRunner) {
        elRunner.classList.remove("crashed");
        elRunner.classList.add("running");
      }
      if (!serverSmoothRaf) startServerSmoothLoop();

      const tickStep = Math.floor((m - 1.0) / 0.25);
      if (tickStep > lastTickStep) {
        lastTickStep = tickStep;
        playTickSound(m);
      }

      if (hasWonBet) {
        setStatus("", "ВЫИГРЫШ ЗАФИКСИРОВАН", `Забрано +${myBet.win} 🪙 на ${fmt(myBet.cashout_mult)}× · забег продолжается`);
        setButtonState("disabled", `Забрано +${myBet.win} 🪙`, true);
      } else if (hasPlayingBet) {
        setStatus("", "РАУНД ИДЁТ", `Ставка ${myBet.amount} 🪙 в игре`);
        const potential = Math.floor(myBet.amount * m);
        setButtonState("cashout", `Забрать ${potential} 🪙`, m < 1.05);
        if (!serverAutoSent && state.autoCashoutEnabled && m >= state.autoCashoutTarget && m >= 1.05) {
          serverAutoSent = true;
          apiRequest("/api/crash/cashout", "POST", {}).then((rOut) => {
            if (rOut.ok && rOut.data && rOut.data.my_bet) {
              playCashoutSound();
              showToast(`Автовывод: +${rOut.data.my_bet.win} 🪙!`, "win");
            } else if (rOut.data && rOut.data.error) {
              showToast(rOut.data.error, "error");
            }
          });
        }
      } else {
        setStatus("", "РАУНД ИДЁТ", "Ставки закрыты");
        setButtonState("disabled", "Раунд идёт...", true);
      }
    } else if (d.status === "crashed") {
      stopServerSmoothLoop();
      if (serverLastStatus !== "crashed") {
        playCrashSound();
        state.roundNumber += 1;
        saveState();
        if (elRound) elRound.textContent = `РАУНД #${state.roundNumber}`;
        if (myBet && myBet.status === "lost") {
          showToast(`Кролик упал на ${fmt(m)}×! Ставка ${myBet.amount} 🪙 сгорела`, "error");
        }
      }
      phase = "crashed";
      if (elArena) {
        elArena.classList.remove("crashed");
        void elArena.offsetWidth;
        elArena.classList.add("crashed");
      }
      if (elMult) {
        elMult.classList.remove("cashed");
        elMult.classList.add("crashed");
        elMult.textContent = `${fmt(m)}×`;
      }
      if (elRunner) {
        elRunner.classList.remove("running");
        elRunner.classList.add("crashed");
      }
      updateGraphVisual(estimateElapsedFromMult(m), true, false);
      setStatus("crashed", "КРАШ", `Забег завершён на ${fmt(m)}× · новый раунд через 3 с`);
      setButtonState("lime", "Новый раунд", false);

      if (!serverNextRoundTimer) {
        serverNextRoundTimer = setTimeout(async () => {
          serverNextRoundTimer = null;
          if (phase === "crashed") await apiRequest("/api/crash/next", "POST", {});
        }, 3000);
      }
    }

    serverLastStatus = d.status;
    setTimeout(syncServerLoop, d.status === "flying" ? 280 : 650);
  }

  function syncBetInputDisplay() {
    if (elBetInput) elBetInput.value = fmt(state.bet);
  }
  function syncAutoInputDisplay() {
    if (elAutoInput) elAutoInput.value = `${String(state.autoCashoutTarget).replace(".", ",")}×`;
  }

  if (elBetInput) {
    syncBetInputDisplay();
    elBetInput.addEventListener("change", () => {
      let v = parseFloat(String(elBetInput.value).replace(",", ".").replace(/[^\d.]/g, ""));
      if (isNaN(v) || v < 10) v = 10;
      if (v > 100000) v = 100000;
      state.bet = Math.round(v * 100) / 100;
      syncBetInputDisplay();
      saveState();
      if (!IS_ONLINE) updateLocalActionButton();
    });
  }

  elBetMinus?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.max(10, Math.round((state.bet - 5) * 100) / 100);
    syncBetInputDisplay();
    saveState();
    if (!IS_ONLINE) updateLocalActionButton();
  });

  elBetPlus?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.min(100000, Math.round((state.bet + 5) * 100) / 100);
    syncBetInputDisplay();
    saveState();
    if (!IS_ONLINE) updateLocalActionButton();
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      playClickSound();
      const mult = parseFloat(btn.dataset.mult || "1");
      if (!isNaN(mult) && mult > 0) {
        let nextBet = Math.round(state.bet * mult * 100) / 100;
        if (nextBet < 10) nextBet = 10;
        if (nextBet > 100000) nextBet = 100000;
        state.bet = nextBet;
        syncBetInputDisplay();
        saveState();
        if (!IS_ONLINE) updateLocalActionButton();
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
    syncAutoInputDisplay();
    elAutoInput.addEventListener("change", () => {
      let v = parseFloat(String(elAutoInput.value).replace(",", ".").replace(/[^\d.]/g, ""));
      if (isNaN(v) || v < 1.05) v = 1.05;
      if (v > 50.0) v = 50.0;
      state.autoCashoutTarget = Math.round(v * 100) / 100;
      syncAutoInputDisplay();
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
      const betAmount = Math.round(state.bet);
      if (phase === "idle") {
        playClickSound();
        if (betAmount < 10) return showToast("Минимальная ставка — 10 монет", "error");
        if (state.balance < betAmount) return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
        const rBet = await apiRequest("/api/crash/bet", "POST", { amount: betAmount });
        if (!rBet.ok && rBet.data && rBet.data.error) showToast(rBet.data.error, "error");
        else if (rBet.ok) showToast(`Ставка ${betAmount} 🪙 принята!`, "info");
      } else if (phase === "countdown") {
        playClickSound();
        const isCancel = (elActionBtn.textContent || "").includes("Отменить");
        if (isCancel) {
          const rCanc = await apiRequest("/api/crash/cancel", "POST", {});
          if (!rCanc.ok && rCanc.data && rCanc.data.error) showToast(rCanc.data.error, "error");
          else if (rCanc.ok) showToast("Ставка отменена, монеты возвращены", "info");
        } else {
          if (betAmount < 10) return showToast("Минимальная ставка — 10 монет", "error");
          if (state.balance < betAmount) return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
          const rBet = await apiRequest("/api/crash/bet", "POST", { amount: betAmount });
          if (!rBet.ok && rBet.data && rBet.data.error) showToast(rBet.data.error, "error");
          else if (rBet.ok) showToast(`Ставка ${betAmount} 🪙 принята!`, "info");
        }
      } else if (phase === "running") {
        const rOut = await apiRequest("/api/crash/cashout", "POST", {});
        if (rOut.ok && rOut.data && rOut.data.my_bet) {
          playCashoutSound();
          showToast(`Вы забрали +${rOut.data.my_bet.win} 🪙!`, "win");
        } else if (rOut.data && rOut.data.error) {
          showToast(rOut.data.error, "error");
        }
      } else if (phase === "crashed") {
        playClickSound();
        clearTimeout(serverNextRoundTimer);
        serverNextRoundTimer = null;
        await apiRequest("/api/crash/next", "POST", {});
      }
      return;
    }

    if (phase === "running") {
      if (activeBet > 0 && !cashedOut) performLocalCashout(currentMult);
      else {
        playClickSound();
        if (!queuedNextBet && state.balance < Math.round(state.bet)) {
          return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
        }
        queuedNextBet = !queuedNextBet;
        updateLocalActionButton();
      }
    } else if (phase === "crashed") {
      playClickSound();
      if (!queuedNextBet && state.balance < Math.round(state.bet)) {
        return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
      }
      queuedNextBet = !queuedNextBet;
      updateLocalActionButton();
    } else {
      startLocalRound(true);
    }
  });

  setupProfileAndAssets();
  updateSoundIcon();
  renderBalance();
  renderHistory();
  if (elRound) elRound.textContent = `РАУНД #${state.roundNumber}`;

  if (IS_ONLINE) syncServerLoop();
  else startLocalRound(false);
})();
