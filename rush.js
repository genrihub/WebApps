window.addEventListener("load", () => {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) {
    try { tg.ready(); tg.expand(); } catch (_) {}
  }

  const STORAGE_KEY = "krolya_rabbit_rush_v11";
  const DEFAULT_STATE = {
    balance: 1000.0,
    bet: 10.0,
    autoCashoutEnabled: true,
    autoCashoutTarget: 2.0,
    roundNumber: 1,
    soundEnabled: true,
    history: [1.24, 2.81, 1.08, 5.76, 1.92, 3.14]
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const p = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...p,
        history: Array.isArray(p.history) ? p.history.slice(0, 6) : [...DEFAULT_STATE.history]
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
  const elTrack = document.getElementById("track-section");
  const elNebula = document.getElementById("space-nebula");
  const elStarField = document.getElementById("star-field");
  const elGlowStop1 = document.getElementById("arena-glow-stop1");
  const elGlowStop2 = document.getElementById("arena-glow-stop2");
  const elHor1 = document.getElementById("arena-hor-1");
  const elHor2 = document.getElementById("arena-hor-2");
  const elHor3 = document.getElementById("arena-hor-3");
  const elStatusText = document.getElementById("status-text");
  const elRound = document.getElementById("round-id");
  const elMultKicker = document.getElementById("mult-kicker");
  const elMultValue = document.getElementById("mult-value");
  const elMultSub = document.getElementById("mult-sub");
  const elGraphArea = document.getElementById("graph-area");
  const elGraphTrail = document.getElementById("graph-trail");
  const elGraphLine = document.getElementById("graph-line-path");
  const elGraphPulse = document.getElementById("graph-pulse");
  const elGraphPoint = document.getElementById("graph-point");
  const elRacerWake = document.getElementById("racer-wake");
  const elRacerImpact = document.getElementById("racer-impact");
  const elRacerContainer = document.getElementById("racer-container");
  const elHistory = document.getElementById("history-row");
  const elBetMinus = document.getElementById("btn-bet-minus");
  const elBetInput = document.getElementById("bet-input");
  const elBetPlus = document.getElementById("btn-bet-plus");
  const elAutoInput = document.getElementById("auto-mult-input");
  const elAutoToggleBtn = document.getElementById("auto-toggle-btn");
  const elActionBtn = document.getElementById("main-action-btn");
  const elActionBtnText = document.getElementById("action-btn-text");
  const elActionBtnRight = document.getElementById("action-btn-right");
  const elCancelRingSvg = document.getElementById("cancel-progress-svg");
  const elCancelRingRect = document.getElementById("cancel-progress-rect");

  const qs = new URLSearchParams(window.location.search);
  const RENDER_URL = "https://" + "krolya-rp" + ".onrender.com";
  const API_PRIMARY = (qs.get("api") || RENDER_URL).replace(/\/+$/, "");
  const API_BACKUP = (qs.get("api2") || API_PRIMARY).replace(/\/+$/, "");
  const UID_PARAM = qs.get("uid") || "";
  const SIG_PARAM = qs.get("sig") || "";
  const INIT_DATA = (tg && tg.initData) || "";
  const IS_ONLINE = Boolean(API_PRIMARY && (INIT_DATA || (UID_PARAM && SIG_PARAM)));

  // Генерация 3 слоёв звёздного неба из Figma Make
  const starGroupEls = [];
  function initStarField() {
    if (!elStarField) return;
    elStarField.innerHTML = "";
    const colors = ["#c9ccff", "#aae4ff", "#ffdef5"];
    const SVG_NS = ["http:", "", "www.w3.org", "2000", "svg"].join("/");
    [0, 1, 2].forEach((layer) => {
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("fill", colors[layer]);
      g.style.transformOrigin = "center";
      const count = 34 - layer * 8;
      for (let i = 0; i < count; i++) {
        const c = document.createElementNS(SVG_NS, "circle");
        const x = (i * 137.51 + layer * 57) % 600;
        const y = (i * i * 19.17 + layer * 67) % 260;
        const r = 0.55 + layer * 0.42 + (i % 5) * 0.11;
        const alpha = 0.36 + (i % 7) * 0.09;
        c.setAttribute("cx", x.toFixed(1));
        c.setAttribute("cy", y.toFixed(1));
        c.setAttribute("r", r.toFixed(2));
        c.setAttribute("opacity", alpha.toFixed(2));
        g.appendChild(c);
      }
      elStarField.appendChild(g);
      starGroupEls.push(g);
    });
  }

  // Тост-уведомления
  const toastEl = document.createElement("div");
  toastEl.style.cssText = "position:fixed;top:16px;left:50%;transform:translateX(-50%) translateY(-20px);background:#232732;color:#f5f6f8;border:1px solid #f87171;padding:10px 16px;border-radius:14px;font-size:13px;font-weight:700;z-index:9999;opacity:0;pointer-events:none;transition:all 0.22s ease;max-width:90%;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,0.55);";
  document.body.appendChild(toastEl);

  let toastTimer = null;
  function showToast(msg, type = "error") {
    toastEl.textContent = msg;
    toastEl.style.borderColor = type === "win" ? "#4ade80" : (type === "info" ? "#d5ff59" : "#f87171");
    toastEl.style.opacity = "1";
    toastEl.style.transform = "translateX(-50%) translateY(0)";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.opacity = "0";
      toastEl.style.transform = "translateX(-50%) translateY(-20px)";
    }, 2500);
  }

  // Звуки Web Audio API
  let audioCtx = null;
  function getAudioCtx() {
    if (!state.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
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
  const playStartSound = () => { playTone(320, "triangle", 0.12, 0.07, 0); playTone(480, "triangle", 0.16, 0.07, 0.07); };
  const playTickSound = (m) => playTone(Math.min(1100, 380 + m * 35), "sine", 0.045, 0.03);
  const playCashoutSound = () => { playTone(523.25, "triangle", 0.16, 0.09, 0); playTone(659.25, "triangle", 0.16, 0.09, 0.08); playTone(783.99, "triangle", 0.28, 0.11, 0.16); };
  const playCrashSound = () => { playTone(150, "sawtooth", 0.25, 0.11, 0); playTone(85, "sawtooth", 0.35, 0.12, 0.08); };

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

  const fmt = (n, d = 2) => Number(n).toFixed(d).replace(".", ",");
  function setupProfileAndAssets() {
    const liveTg = window.Telegram && window.Telegram.WebApp;
    const u = liveTg && liveTg.initDataUnsafe && liveTg.initDataUnsafe.user;
    const uid = (u && u.id) || UID_PARAM;
    if (u && elHeaderSub) {
      elHeaderSub.textContent = u.username ? `@${u.username}` : (u.first_name || "АРКАДА · КРАШ");
    }
    const rabbitPath = "./rabbit.svg?v=11";
    const proxyAvatarUrl = (API_PRIMARY && uid) ? `${API_PRIMARY}/api/user/avatar?user_id=${uid}` : "";
    if (elAvatarImg) {
      if (u && u.photo_url) {
        elAvatarImg.src = u.photo_url;
        elAvatarImg.onerror = () => {
          elAvatarImg.onerror = null;
          elAvatarImg.src = proxyAvatarUrl || rabbitPath;
        };
      } else if (proxyAvatarUrl) {
        elAvatarImg.src = proxyAvatarUrl;
        elAvatarImg.onerror = () => { elAvatarImg.onerror = null; elAvatarImg.src = rabbitPath; };
      } else {
        elAvatarImg.src = rabbitPath;
      }
    }
  }

  function renderBalance(highlightWin = false) {
    if (!elBalance) return;
    elBalance.textContent = fmt(state.balance);
    if (highlightWin) {
      elBalance.classList.add("win");
      setTimeout(() => elBalance.classList.remove("win"), 1200);
    }
  }

  const elFeedList = document.getElementById("feed-list");
  const elFeedCount = document.getElementById("feed-count");

  function renderFeed(feedArr) {
    if (!elFeedList) return;
    const list = Array.isArray(feedArr) ? feedArr : [];
    if (elFeedCount) elFeedCount.textContent = `${list.length} игроков`;
    if (!list.length) {
      elFeedList.innerHTML = `<div class="feed-empty">Ставок в этом раунде пока нет</div>`;
      return;
    }
    elFeedList.innerHTML = "";
    list.forEach((b) => {
      const row = document.createElement("div");
      row.className = `feed-row ${b.status || ""}`.trim();
      let resText = "В игре";
      let resCls = "playing";
      if (b.status === "won") {
        resText = `+${b.win} 🪙 (${fmt(b.cashout_mult)}×)`;
        resCls = "won";
      } else if (b.status === "lost") {
        resText = `−${b.amount} 🪙`;
        resCls = "lost";
      }
      row.innerHTML = `
        <span class="feed-name">${b.name || "Игрок"}</span>
        <span class="feed-bet">${b.amount} 🪙</span>
        <span class="feed-res ${resCls}">${resText}</span>
      `;
      elFeedList.appendChild(row);
    });
  }

  function renderHistory() {
    if (!elHistory) return;
    elHistory.innerHTML = "";
    state.history.slice(0, 6).forEach((val) => {
      const span = document.createElement("span");
      span.className = val < 1.5 ? "low" : (val >= 4.0 ? "high" : "mid");
      span.textContent = `${fmt(val)}×`;
      elHistory.appendChild(span);
    });
  }

  function updateSoundIcon() {
    if (!elSoundBtn) return;
    elSoundBtn.textContent = state.soundEnabled ? "🔊" : "🔇";
    elSoundBtn.classList.toggle("active", Boolean(state.soundEnabled));
  }

  function updateTrackVisuals(phaseName, multVal, isCashed) {
    const isCrashed = phaseName === "crashed";
    const isWaiting = phaseName === "waiting";
    const isRunning = phaseName === "running";

    if (elTrack) {
      let cls = `track track--${phaseName}`;
      if (isCashed && isRunning) cls += " track--cashed";
      elTrack.className = cls;
    }

    const glowCol = isCrashed ? "#a8436b" : "#7053c9";
    if (elGlowStop1) elGlowStop1.setAttribute("stop-color", glowCol);
    if (elGlowStop2) elGlowStop2.setAttribute("stop-color", glowCol);
    if (elHor1) elHor1.setAttribute("stop-color", glowCol);
    if (elHor2) elHor2.setAttribute("stop-color", glowCol);
    if (elHor3) elHor3.setAttribute("stop-color", glowCol);

    const depth = isWaiting ? 0 : Math.min(1, Math.log(Math.max(1, multVal)) / Math.log(5.4));
    if (elTrack) {
      elTrack.style.setProperty("--pace", depth.toFixed(3));
      elTrack.style.setProperty("--runner-glow", `${(depth * 11).toFixed(1)}px`);
      elTrack.style.setProperty("--runner-hue", `${(depth * 85).toFixed(1)}deg`);
      elTrack.style.setProperty("--crash-skid", `${(14 + depth * 24).toFixed(1)}px`);
    }

    if (elNebula) {
      elNebula.style.transform = `translateX(${(-32 * depth).toFixed(1)}px) scale(${(1 + depth * 0.75).toFixed(3)})`;
      elNebula.style.opacity = (0.38 + depth * 0.62).toFixed(2);
    }

    starGroupEls.forEach((g, layer) => {
      const tx = -depth * (18 + layer * 32);
      const ty = depth * layer * 6;
      const sc = 1 + depth * (0.09 + layer * 0.19);
      g.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${sc.toFixed(3)})`;
      g.style.opacity = (0.36 + depth * 0.46 + layer * 0.07).toFixed(2);
    });

    const graphProgress = isWaiting ? 0.015 : depth;
    const graphX = 52 + graphProgress * 690;
    const graphY = 268 - Math.pow(graphProgress, 1.45) * 174;
    const graphPath = `M 52 268 C ${(52 + graphProgress * 170).toFixed(1)} 268, ${(graphX - graphProgress * 220).toFixed(1)} ${(graphY + graphProgress * 80).toFixed(1)}, ${graphX.toFixed(1)} ${graphY.toFixed(1)}`;

    if (elGraphArea) elGraphArea.setAttribute("d", `${graphPath} L ${graphX.toFixed(1)} 285 L 52 285 Z`);
    if (elGraphTrail) elGraphTrail.setAttribute("d", graphPath);
    if (elGraphLine) elGraphLine.setAttribute("d", graphPath);
    if (elGraphPulse) {
      elGraphPulse.setAttribute("cx", graphX.toFixed(1));
      elGraphPulse.setAttribute("cy", graphY.toFixed(1));
    }
    if (elGraphPoint) {
      elGraphPoint.setAttribute("cx", graphX.toFixed(1));
      elGraphPoint.setAttribute("cy", graphY.toFixed(1));
    }

    if (elRacerWake) elRacerWake.style.display = isRunning ? "block" : "none";
    if (elRacerImpact) elRacerImpact.style.display = isCrashed ? "block" : "none";

    if (elRacerContainer && isRunning && elRacerContainer.getAnimations) {
      const rate = 1 + depth * 1.45;
      elRacerContainer.getAnimations({ subtree: true }).forEach((anim) => {
        try { anim.updatePlaybackRate(rate); } catch (_) {}
      });
    }
  }
  function setMainButton(mode, leftText, rightText, disabled = false, cancelRatio = 0) {
    if (!elActionBtn) return;
    elActionBtn.className = "primary-action" + (mode === "cancel" ? " cancel-mode" : (mode === "cashout" ? " cashout-mode" : ""));
    elActionBtn.disabled = disabled;
    if (elActionBtnText) elActionBtnText.textContent = leftText;
    if (elActionBtnRight) elActionBtnRight.textContent = rightText;
    if (elCancelRingSvg) {
      elCancelRingSvg.style.display = mode === "cancel" ? "block" : "none";
      if (mode === "cancel" && elCancelRingRect) {
        const pct = Math.max(0, Math.min(100, cancelRatio * 100));
        elCancelRingRect.setAttribute("stroke-dasharray", `${pct.toFixed(1)} 100`);
      }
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
          headers: { "Content-Type": "application/json", "X-Tg-Init-Data": INIT_DATA, "X-Pinggy-No-Screen": "1" }
        };
        if (bodyObj) opts.body = JSON.stringify(bodyObj);
        const resp = await fetch(`${base}${path}${sep}${authQs}`, opts);
        const data = await resp.json();
        return { ok: resp.ok, status: resp.status, data };
      } catch (_) {}
    }
    return { ok: false, status: 0, data: { error: "Нет связи с сервером" } };
  }

  const COUNTDOWN_MS = 5000;
  const CRASH_PAUSE_MS = 2200;
  let localPhase = "waiting";
  let localStageStart = performance.now();
  let localCrashAt = 1.5;
  let localMult = 1.0;
  let localWager = null;
  let localCashedAt = null;
  let localLastTickStep = 0;

  function performLocalCashout(multToUse) {
    if (localPhase !== "running" || !localWager || localCashedAt !== null) return;
    localCashedAt = multToUse;
    const winAmount = Math.round(localWager.amount * multToUse * 100) / 100;
    state.balance = Math.round((state.balance + winAmount) * 100) / 100;
    saveState();
    renderBalance(true);
    playCashoutSound();
    showToast(`Вы забрали +${fmt(winAmount)} 🪙 (${fmt(multToUse)}×)!`, "win");
  }

  function startLocalLoop() {
    setInterval(() => {
      const now = performance.now();
      const elapsed = now - localStageStart;
      if (elRound) elRound.textContent = `РАУНД #${String(state.roundNumber).padStart(4, "0")}`;

      if (localPhase === "waiting") {
        if (elapsed >= COUNTDOWN_MS) {
          localPhase = "running";
          localStageStart = now;
          localCrashAt = generateCrashPoint();
          localMult = 1.0;
          localCashedAt = null;
          localLastTickStep = 0;
          playStartSound();
          return;
        }
        const rem = Math.max(0, COUNTDOWN_MS - elapsed);
        const secStr = `${fmt(rem / 1000, 1)} с`;
        if (elStatusText) elStatusText.textContent = "ДО СТАРТА";
        if (elMultKicker) elMultKicker.textContent = "ОБРАТНЫЙ ОТСЧЁТ";
        if (elMultValue) elMultValue.textContent = secStr;
        if (elMultSub) elMultSub.textContent = localWager ? "Ставка принята" : "Ставки открыты";
        updateTrackVisuals("waiting", 1, false);

        if (localWager) {
          setMainButton("cancel", "Отменить ставку", secStr, false, rem / COUNTDOWN_MS);
        } else {
          setMainButton("bet", "Сделать ставку", "→", state.bet > state.balance);
        }
      } else if (localPhase === "running") {
        const nextMult = calcMultiplierAtElapsed(elapsed / 1000);
        if (nextMult >= localCrashAt) {
          localMult = localCrashAt;
          localPhase = "crashed";
          localStageStart = now;
          playCrashSound();
          state.history = [localMult, ...state.history].slice(0, 6);
          state.roundNumber += 1;
          saveState();
          renderHistory();
          if (localWager && localCashedAt === null) {
            showToast(`Кролик упал на ${fmt(localMult)}×! Ставка ${fmt(localWager.amount)} 🪙 сгорела`, "error");
          }
          return;
        }

        localMult = nextMult;
        const tickStep = Math.floor((localMult - 1.0) / 0.25);
        if (tickStep > localLastTickStep) {
          localLastTickStep = tickStep;
          playTickSound(localMult);
        }

        if (localWager && localCashedAt === null && localWager.autoAt && localMult >= localWager.autoAt && localMult >= 1.05) {
          performLocalCashout(localWager.autoAt);
        }

        const isCashed = localCashedAt !== null;
        if (elStatusText) elStatusText.textContent = isCashed ? "АВТОВЫВОД СРАБОТАЛ" : "РАУНД ИДЁТ";
        if (elMultKicker) elMultKicker.textContent = "КОЭФФИЦИЕНТ";
        if (elMultValue) elMultValue.textContent = `${fmt(localMult)}×`;
        if (elMultSub) elMultSub.textContent = isCashed ? `Выигрыш зафиксирован на ${fmt(localCashedAt)}×` : "Ставки закрыты";
        updateTrackVisuals("running", localMult, isCashed);

        if (localWager && !isCashed) {
          const potWin = fmt(localWager.amount * localMult);
          setMainButton("cashout", `Забрать ${potWin} 🪙`, "→", localMult < 1.05);
        } else {
          setMainButton("bet", "Приём ставок закрыт", "→", true);
        }
      } else if (localPhase === "crashed") {
        if (elapsed >= CRASH_PAUSE_MS) {
          localPhase = "waiting";
          localStageStart = now;
          localWager = null;
          localCashedAt = null;
          return;
        }
        if (elStatusText) elStatusText.textContent = "КРАШ";
        if (elMultKicker) elMultKicker.textContent = "КОЭФФИЦИЕНТ";
        if (elMultValue) elMultValue.textContent = `${fmt(localMult)}×`;
        if (elMultSub) elMultSub.textContent = "Забег завершён";
        updateTrackVisuals("crashed", localMult, false);
        setMainButton("bet", "Приём ставок закрыт", "→", true);
      }
    }, 50);
  }
  let serverLastStatus = "", serverAutoSent = false, serverSmoothRaf = null, serverAnchorTime = 0, serverAnchorElapsed = 0, serverFlyingCashed = false, serverNextRoundTimer = null, serverPhase = "waiting", serverCdEndPerf = 0, serverCdTotal = 5.0, serverHasBetWaiting = false, serverLastMult = 1.0, serverClientPeakMult = 1.0;

  function stopServerSmoothLoop() {
    if (serverSmoothRaf) { cancelAnimationFrame(serverSmoothRaf); serverSmoothRaf = null; }
  }

  function startServerSmoothLoop() {
    stopServerSmoothLoop();
    const step = (nowTs) => {
      if (serverPhase === "waiting") {
        const remSec = Math.max(0, (serverCdEndPerf - nowTs) / 1000);
        const secStr = `${fmt(remSec, 1)} с`;
        if (elMultValue) elMultValue.textContent = secStr;
        if (serverHasBetWaiting) {
          if (elActionBtnRight) elActionBtnRight.textContent = secStr;
          if (elCancelRingRect) {
            const pct = Math.max(0, Math.min(100, (remSec / serverCdTotal) * 100));
            elCancelRingRect.setAttribute("stroke-dasharray", `${pct.toFixed(2)} 100`);
          }
        }
        serverSmoothRaf = requestAnimationFrame(step);
        return;
      }
      if (serverPhase !== "running") return;
      const dt = Math.max(0, (nowTs - serverAnchorTime) / 1000);
      const estElapsed = serverAnchorElapsed + dt;
      const rawEst = Math.max(serverLastMult, calcMultiplierAtElapsed(estElapsed));
      // Не даём цифре на экране откатываться назад между тиками сервера
      if (rawEst > serverClientPeakMult) {
        serverClientPeakMult = rawEst;
      }
      if (elMultValue) elMultValue.textContent = `${fmt(serverClientPeakMult)}×`;
      updateTrackVisuals("running", serverClientPeakMult, serverFlyingCashed);
      serverSmoothRaf = requestAnimationFrame(step);
    };
    serverSmoothRaf = requestAnimationFrame(step);
  }

  async function syncServerLoop() {
    const res = await apiRequest("/api/crash/state", "GET");
    if (!res.ok || !res.data || res.data.error) {
      if (res.data && res.data.error && serverLastStatus === "") showToast(res.data.error, "error");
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
    renderFeed(d.feed || []);

    const myBet = d.my_bet;
    const hasPlayingBet = myBet && myBet.status === "playing";
    const hasWonBet = myBet && myBet.status === "won";
    if (hasWonBet && !serverFlyingCashed && myBet.win > 0) {
      playCashoutSound();
      showToast(`Автовывод: +${myBet.win} 🪙 (${fmt(myBet.cashout_mult)}×)!`, "win");
    }
    const m = Number(d.mult || 1.0);
    serverFlyingCashed = Boolean(hasWonBet);

    if (elRound) elRound.textContent = `РАУНД #${String(state.roundNumber).padStart(4, "0")}`;

    if (d.status === "betting" || d.status === "countdown") {
      clearTimeout(serverNextRoundTimer);
      serverNextRoundTimer = null;
      serverPhase = "waiting";
      serverAutoSent = false;
      serverHasBetWaiting = Boolean(myBet);
      serverLastMult = 1.0;
      serverClientPeakMult = 1.0;

      const isCd = d.status === "countdown";
      const cdLeft = Number(d.countdown_left || 5.0);
      if (cdLeft > serverCdTotal) serverCdTotal = Math.ceil(cdLeft);
      if (serverLastStatus !== "countdown" && serverLastStatus !== "betting") serverCdTotal = Math.max(5.0, Math.ceil(cdLeft));
      serverCdEndPerf = performance.now() + cdLeft * 1000;

      const secStr = isCd ? `${fmt(cdLeft, 1)} с` : "5,0 с";

      if (elStatusText) elStatusText.textContent = "ДО СТАРТА";
      if (elMultKicker) elMultKicker.textContent = "ОБРАТНЫЙ ОТСЧЁТ";
      if (elMultSub) elMultSub.textContent = myBet ? `Ставка ${myBet.amount} 🪙 принята` : "Ставки открыты";
      updateTrackVisuals("waiting", 1, false);

      if (myBet) {
        setMainButton("cancel", "Отменить ставку", secStr, false, Math.min(1, cdLeft / serverCdTotal));
      } else {
        setMainButton("bet", "Сделать ставку", "→", Math.round(state.bet) > state.balance);
      }
      if (!serverSmoothRaf) startServerSmoothLoop();
    }
 else if (d.status === "flying") {
      clearTimeout(serverNextRoundTimer);
      serverNextRoundTimer = null;
      if (serverLastStatus !== "flying") { playStartSound(); localLastTickStep = 0; }
      serverPhase = "running";
      serverAnchorTime = performance.now();
      serverAnchorElapsed = estimateElapsedFromMult(m);
      if (!serverSmoothRaf) startServerSmoothLoop();

      const tickStep = Math.floor((m - 1.0) / 0.25);
      if (tickStep > localLastTickStep) { localLastTickStep = tickStep; playTickSound(m); }

      if (elStatusText) elStatusText.textContent = hasWonBet ? "АВТОВЫВОД СРАБОТАЛ" : "РАУНД ИДЁТ";
      if (elMultKicker) elMultKicker.textContent = "КОЭФФИЦИЕНТ";
      if (elMultSub) {
        elMultSub.textContent = hasWonBet
          ? `Выигрыш зафиксирован на ${fmt(myBet.cashout_mult)}× (+${myBet.win} 🪙)`
          : "Ставки закрыты";
      }

      if (hasPlayingBet) {
        const potential = Math.floor(myBet.amount * m);
        setMainButton("cashout", `Забрать ${potential} 🪙`, "→", m < 1.05);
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
        setMainButton("bet", "Приём ставок закрыт", "→", true);
      }
    } else if (d.status === "crashed") {
      stopServerSmoothLoop();
      if (serverLastStatus !== "crashed") {
        playCrashSound();
        state.roundNumber += 1;
        saveState();
        if (myBet && myBet.status === "lost") showToast(`Кролик упал на ${fmt(m)}×! Ставка ${myBet.amount} 🪙 сгорела`, "error");
      }
      serverPhase = "crashed";
      if (elStatusText) elStatusText.textContent = "КРАШ";
      if (elMultKicker) elMultKicker.textContent = "КОЭФФИЦИЕНТ";
      if (elMultValue) elMultValue.textContent = `${fmt(m)}×`;
      if (elMultSub) elMultSub.textContent = "Забег завершён";
      updateTrackVisuals("crashed", m, false);
      setMainButton("bet", "Приём ставок закрыт", "→", true);

      if (!serverNextRoundTimer) {
        serverNextRoundTimer = setTimeout(async () => {
          serverNextRoundTimer = null;
          if (serverPhase === "crashed") await apiRequest("/api/crash/next", "POST", {});
        }, 2500);
      }
    }

    serverLastStatus = d.status;
    setTimeout(syncServerLoop, d.status === "flying" ? 260 : 600);
  }
  function syncBetInputDisplay() { if (elBetInput) elBetInput.value = fmt(state.bet); }
  function syncAutoInputDisplay() { if (elAutoInput) elAutoInput.value = String(state.autoCashoutTarget).replace(".", ","); }

  if (elBetInput) {
    syncBetInputDisplay();
    elBetInput.addEventListener("change", () => {
      let v = parseFloat(String(elBetInput.value).replace(",", ".").replace(/[^\d.]/g, ""));
      if (isNaN(v) || v < 10) v = 10;
      if (v > 100000) v = 100000;
      state.bet = Math.round(v * 100) / 100;
      syncBetInputDisplay();
      saveState();
    });
  }

  elBetMinus?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.max(10, Math.round((state.bet - 5) * 100) / 100);
    syncBetInputDisplay();
    saveState();
  });

  elBetPlus?.addEventListener("click", () => {
    playClickSound();
    state.bet = Math.min(100000, Math.round((state.bet + 5) * 100) / 100);
    syncBetInputDisplay();
    saveState();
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
      }
      btn.classList.add("active");
      setTimeout(() => btn.classList.remove("active"), 180);
    });
  });

  if (elAutoToggleBtn) {
    elAutoToggleBtn.classList.toggle("on", Boolean(state.autoCashoutEnabled));
    elAutoToggleBtn.addEventListener("click", () => {
      playClickSound();
      state.autoCashoutEnabled = !state.autoCashoutEnabled;
      elAutoToggleBtn.classList.toggle("on", state.autoCashoutEnabled);
      elAutoToggleBtn.setAttribute("aria-checked", String(state.autoCashoutEnabled));
      saveState();
    });
  }

  if (elAutoInput) {
    syncAutoInputDisplay();
    elAutoInput.addEventListener("change", () => {
      let v = parseFloat(String(elAutoInput.value).replace(",", ".").replace(/[^\d.]/g, ""));
      if (isNaN(v) || v < 1.1) v = 1.1;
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
    const betAmount = Math.round(state.bet);

    if (IS_ONLINE) {
      if (serverPhase === "waiting") {
        playClickSound();
        const isCancel = elActionBtn.classList.contains("cancel-mode");
        if (isCancel) {
          const rCanc = await apiRequest("/api/crash/cancel", "POST", {});
          if (!rCanc.ok && rCanc.data && rCanc.data.error) showToast(rCanc.data.error, "error");
          else if (rCanc.ok) showToast("Ставка отменена, монеты возвращены", "info");
        } else {
          if (betAmount < 10) return showToast("Минимальная ставка — 10 монет", "error");
          if (state.balance < betAmount) return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
          const autoTarget = state.autoCashoutEnabled ? state.autoCashoutTarget : 0;
          const rBet = await apiRequest("/api/crash/bet", "POST", { amount: betAmount, auto_at: autoTarget });
          if (!rBet.ok && rBet.data && rBet.data.error) showToast(rBet.data.error, "error");
          else if (rBet.ok) showToast(`Ставка ${betAmount} 🪙 принята!`, "info");
        }
      } else if (serverPhase === "running") {
        if (serverFlyingCashed) return;
        elActionBtn.disabled = true;
        const rOut = await apiRequest("/api/crash/cashout", "POST", {});
        if (rOut.ok && rOut.data && rOut.data.my_bet) {
          serverFlyingCashed = true;
          state.balance = Number(rOut.data.balance ?? state.balance);
          renderBalance(true);
          renderFeed(rOut.data.feed || []);
          playCashoutSound();
          showToast(`Вы забрали +${rOut.data.my_bet.win} 🪙 (${fmt(rOut.data.my_bet.cashout_mult)}×)!`, "win");
          setMainButton("bet", "Выигрыш забран", "✓", true);
        } else {
          elActionBtn.disabled = false;
          if (rOut.data && rOut.data.error) showToast(rOut.data.error, "error");
        }
      }
      return;
    }

    if (localPhase === "waiting") {
      playClickSound();
      if (localWager) {
        state.balance = Math.round((state.balance + localWager.amount) * 100) / 100;
        localWager = null;
        saveState();
        renderBalance();
        showToast("Ставка отменена", "info");
      } else {
        if (betAmount < 10) return showToast("Минимальная ставка — 10 монет", "error");
        if (state.balance < betAmount) return showToast(`Недостаточно монет (баланс: ${fmt(state.balance)})`, "error");
        state.balance = Math.round((state.balance - betAmount) * 100) / 100;
        localWager = { amount: betAmount, autoAt: state.autoCashoutEnabled ? state.autoCashoutTarget : null };
        saveState();
        renderBalance();
        showToast(`Ставка ${betAmount} 🪙 принята!`, "info");
      }
    } else if (localPhase === "running" && localWager && localCashedAt === null) {
      performLocalCashout(localMult);
    }
  });

  initStarField();
  setupProfileAndAssets();
  updateSoundIcon();
  renderBalance();
  renderHistory();
  renderFeed([]);

  if (IS_ONLINE) syncServerLoop();
  else startLocalLoop();
});
