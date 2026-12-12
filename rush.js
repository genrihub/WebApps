// Rabbit Rush — Игровая логика и Web Audio синтезатор (rush.js v7)
(() => {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  // --- Встроенный звуковой движок (Web Audio API) ---
  let soundEnabled = localStorage.getItem("rr_sound") !== "off";
  let audioCtx = null;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  document.addEventListener("pointerdown", () => ensureAudio(), { once: true });

  const SoundFX = {
    click() {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.05);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    },

    bet() {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      [440, 660].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.045);
        gain.gain.setValueAtTime(0.1, now + i * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 0.095);
      });
    },

    start() {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.28);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);
    },

    tick(mult) {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pitch = Math.min(340 + mult * 75, 1150);
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitch, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    },

    win() {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        gain.gain.setValueAtTime(0.13, now + idx * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.25);
      });
    },

    crash() {
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.48);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);

      const bufferSize = Math.floor(ctx.sampleRate * 0.22);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const noise = ctx.createBufferSource();
      const noiseGain = ctx.createGain();
      noise.buffer = buffer;
      noiseGain.gain.setValueAtTime(0.11, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);
    }
  };

  // Кнопка звука в шапке
  const soundBtn = document.getElementById("btn-sound-toggle");
  function updateSoundBtnUI() {
    if (!soundBtn) return;
    soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
    soundBtn.classList.toggle("muted", !soundEnabled);
  }
  updateSoundBtnUI();

  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      localStorage.setItem("rr_sound", soundEnabled ? "on" : "off");
      updateSoundBtnUI();
      if (soundEnabled) {
        ensureAudio();
        SoundFX.click();
      }
    });
  }

  // Настройка картинки кролика с авто-подбором
  const runnerImg = document.getElementById("runner-img");
  const fallbackRabbitSvg = "data:image/svg+xml;utf8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="34" r="18" fill="#1a1d24" stroke="#ddfa78" stroke-width="3"/><text x="32" y="40" font-size="22" text-anchor="middle" fill="#ddfa78">🐇</text></svg>'
  );

  if (runnerImg) {
    let triedPng = false;
    runnerImg.onerror = () => {
      if (!triedPng) {
        triedPng = true;
        runnerImg.src = "./rabbit.png";
      } else {
        runnerImg.src = fallbackRabbitSvg;
      }
    };
  }

  // Загрузка аватарки и имени профиля пользователя из Telegram
  const avatarImg = document.getElementById("user-avatar-img");
  const avatarBox = document.getElementById("user-avatar-box");
  const headerSub = document.getElementById("header-sub");

  function setLetterAvatar(letter) {
    if (avatarBox) {
      avatarBox.innerHTML = `<span style="font-weight:800;font-size:16px;color:#ddfa78;">${letter}</span>`;
    }
  }

  if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    const user = tg.initDataUnsafe.user;
    if (headerSub && user.first_name) {
      headerSub.textContent = user.username ? `@${user.username}` : user.first_name;
    }
    if (user.photo_url && avatarImg) {
      avatarImg.src = user.photo_url;
      avatarImg.onerror = () => {
        setLetterAvatar((user.first_name || "R")[0].toUpperCase());
      };
    } else if (user.first_name) {
      setLetterAvatar(user.first_name[0].toUpperCase());
    }
  } else if (avatarImg) {
    avatarImg.onerror = () => {
      setLetterAvatar("R");
    };
  }

  // Элементы интерфейса
  const balanceValEl = document.getElementById("balance-val");
  const arenaCardEl = document.getElementById("arena-card");
  const statusPillEl = document.getElementById("status-pill");
  const statusTextEl = document.getElementById("status-text");
  const roundIdEl = document.getElementById("round-id");
  const multValueEl = document.getElementById("mult-value");
  const multSubEl = document.getElementById("mult-sub");
  const runnerSpriteEl = document.getElementById("runner-sprite");

  const curveLineEl = document.getElementById("curve-line");
  const curveAreaEl = document.getElementById("curve-area");
  const curveDotEl = document.getElementById("curve-dot");
  const gradStopTopEl = document.getElementById("grad-stop-top");
  const gradStopBotEl = document.getElementById("grad-stop-bot");

  const historyRowEl = document.getElementById("history-row");
  const betInputEl = document.getElementById("bet-input");
  const btnMinusEl = document.getElementById("btn-bet-minus");
  const btnPlusEl = document.getElementById("btn-bet-plus");
  const presetBtns = document.querySelectorAll(".preset-btn");
  const autoMultInputEl = document.getElementById("auto-mult-input");
  const autoToggleEl = document.getElementById("auto-toggle");
  const mainActionBtn = document.getElementById("main-action-btn");

  // Состояние игры (чистый счётчик раундов с #1 без старого хвоста 8845)
  let balance = parseFloat(localStorage.getItem("rr_balance")) || 1280.76;
  let savedRound = parseInt(localStorage.getItem("rr_round_v2"), 10);
  let roundNumber = !isNaN(savedRound) && savedRound >= 1 ? savedRound : 1;
  let history = JSON.parse(localStorage.getItem("rr_history") || "null") || [3.56, 3.56, 5.88, 5.88, 1.24, 2.81];

  let phase = "WAITING";
  let currentMult = 1.00;
  let crashPoint = 2.00;
  let roundStartTime = 0;
  let waitStartTime = 0;
  let lastTickStep = 0;
  const WAIT_DURATION = 4200;

  let activeBet = 0;
  let queuedBet = 0;
  let cashedOut = false;

  function fmtNum(num) {
    return num.toFixed(2).replace(".", ",");
  }

  function parseInputFloat(str, fallback) {
    const cleaned = String(str).replace(",", ".").replace(/[^0-9.]/g, "");
    const val = parseFloat(cleaned);
    return isNaN(val) || val <= 0 ? fallback : val;
  }

  function saveState() {
    localStorage.setItem("rr_balance", balance.toFixed(2));
    localStorage.setItem("rr_round_v2", String(roundNumber));
    localStorage.setItem("rr_history", JSON.stringify(history.slice(0, 8)));
  }

  function updateBalanceUI(highlightWin = false) {
    balanceValEl.textContent = fmtNum(balance);
    if (highlightWin) {
      balanceValEl.classList.add("win");
      setTimeout(() => balanceValEl.classList.remove("win"), 900);
    }
  }

  function renderHistory() {
    historyRowEl.innerHTML = "";
    history.slice(0, 6).forEach((val) => {
      const pill = document.createElement("div");
      pill.className = "hist-pill";
      if (val >= 5.0) pill.classList.add("high");
      else if (val < 1.5) pill.classList.add("low");
      pill.textContent = fmtNum(val) + "×";
      historyRowEl.appendChild(pill);
    });
  }

  function generateCrashPoint() {
    const r = Math.random();
    if (r < 0.06) return 1.00;
    const raw = 0.96 / (1 - r);
    return Math.min(Math.max(1.02, Math.floor(raw * 100) / 100), 50.00);
  }

  function updateGraph(elapsedSec, isCrashed = false) {
    const progress = Math.min(elapsedSec / 8.5, 1);
    const endX = 10 + progress * 330;
    const normY = Math.min(Math.pow((currentMult - 1) / 3.5, 0.72), 1);
    const endY = 170 - normY * 135;

    const ctrlX = 10 + (endX - 10) * 0.55;
    const ctrlY = 170;

    const lineD = `M 10 170 Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
    const areaD = `${lineD} L ${endX.toFixed(1)} 170 L 10 170 Z`;

    curveLineEl.setAttribute("d", lineD);
    curveAreaEl.setAttribute("d", areaD);
    curveDotEl.setAttribute("cx", endX.toFixed(1));
    curveDotEl.setAttribute("cy", endY.toFixed(1));

    const strokeColor = isCrashed ? "#f87171" : "#ddfa78";
    curveLineEl.setAttribute("stroke", strokeColor);
    curveDotEl.setAttribute("fill", strokeColor);
    gradStopTopEl.setAttribute("stop-color", strokeColor);
    gradStopBotEl.setAttribute("stop-color", strokeColor);
  }

  function updateActionButton() {
    if (phase === "RUNNING") {
      if (activeBet > 0 && !cashedOut) {
        const winAmount = activeBet * currentMult;
        mainActionBtn.className = "action-btn cashout";
        mainActionBtn.disabled = false;
        mainActionBtn.textContent = `Забрать ${fmtNum(winAmount)}`;
      } else if (queuedBet > 0) {
        mainActionBtn.className = "action-btn disabled";
        mainActionBtn.disabled = false;
        mainActionBtn.textContent = `Отменить ставку (${fmtNum(queuedBet)})`;
      } else {
        mainActionBtn.className = "action-btn lime";
        mainActionBtn.disabled = false;
        mainActionBtn.textContent = "Ставка на следующий раунд";
      }
    } else {
      if (queuedBet > 0) {
        mainActionBtn.className = "action-btn disabled";
        mainActionBtn.disabled = false;
        mainActionBtn.textContent = `Ставка принята (${fmtNum(queuedBet)}) · Отменить`;
      } else {
        mainActionBtn.className = "action-btn lime";
        mainActionBtn.disabled = false;
        mainActionBtn.textContent = phase === "CRASHED" ? "Ставка на следующий раунд" : "Сделать ставку";
      }
    }
  }

  function performCashout() {
    if (phase !== "RUNNING" || activeBet <= 0 || cashedOut) return;
    cashedOut = true;
    const winAmount = activeBet * currentMult;
    balance += winAmount;
    saveState();
    updateBalanceUI(true);
    SoundFX.win();

    statusPillEl.className = "status-pill";
    statusTextEl.textContent = "ВЫИГРЫШ ЗАБРАН";
    multValueEl.classList.add("cashed");
    multSubEl.textContent = `Выигрыш зафиксирован на ${fmtNum(currentMult)}× (+${fmtNum(winAmount)})`;

    if (tg && tg.HapticFeedback) {
      tg.HapticFeedback.notificationOccurred("success");
    }
    updateActionButton();
  }

  function startRound() {
    phase = "RUNNING";
    currentMult = 1.00;
    lastTickStep = 0;
    crashPoint = generateCrashPoint();
    roundStartTime = performance.now();
    cashedOut = false;

    activeBet = queuedBet;
    queuedBet = 0;

    arenaCardEl.classList.remove("crashed");
    statusPillEl.className = "status-pill";
    statusTextEl.textContent = "РАУНД ИДЁТ";
    roundIdEl.textContent = `РАУНД #${roundNumber}`;

    multValueEl.className = "mult-value";
    multValueEl.textContent = "1,00×";
    multSubEl.textContent = activeBet > 0 ? `В игре ставка ${fmtNum(activeBet)}` : "Ставки закрыты";

    runnerSpriteEl.className = "runner-sprite";
    void runnerSpriteEl.offsetWidth;
    runnerSpriteEl.className = "runner-sprite running";

    SoundFX.start();
    updateGraph(0, false);
    updateActionButton();
  }

  function crashRound() {
    phase = "CRASHED";
    currentMult = crashPoint;
    waitStartTime = performance.now();

    arenaCardEl.classList.remove("crashed");
    void arenaCardEl.offsetWidth;
    arenaCardEl.classList.add("crashed");

    statusPillEl.className = "status-pill crashed";
    statusTextEl.textContent = "КРАШ";

    multValueEl.className = "mult-value crashed";
    multValueEl.textContent = `${fmtNum(crashPoint)}×`;
    multSubEl.textContent = "Забег завершён";

    runnerSpriteEl.className = "runner-sprite";
    void runnerSpriteEl.offsetWidth;
    runnerSpriteEl.className = "runner-sprite crashed";

    SoundFX.crash();
    updateGraph((crashPoint - 1) * 2.5, true);

    history.unshift(crashPoint);
    if (history.length > 8) history.pop();
    roundNumber += 1;
    activeBet = 0;
    saveState();
    renderHistory();

    if (tg && tg.HapticFeedback) {
      tg.HapticFeedback.notificationOccurred("error");
    }
    updateActionButton();
  }

  function startWaiting() {
    phase = "WAITING";
    arenaCardEl.classList.remove("crashed");
    statusPillEl.className = "status-pill waiting";
    statusTextEl.textContent = "ОЖИДАНИЕ СТАВОК";
    roundIdEl.textContent = `РАУНД #${roundNumber}`;

    multValueEl.className = "mult-value";
    multValueEl.textContent = "1,00×";
    runnerSpriteEl.className = "runner-sprite";
    updateGraph(0, false);
    updateActionButton();
  }

  function gameLoop(now) {
    if (phase === "RUNNING") {
      const elapsedSec = (now - roundStartTime) / 1000;
      currentMult = Math.pow(Math.E, 0.145 * elapsedSec);

      if (currentMult >= crashPoint) {
        crashRound();
      } else {
        multValueEl.textContent = `${fmtNum(currentMult)}×`;
        updateGraph(elapsedSec, false);

        const tickStep = Math.floor((currentMult - 1) / 0.25);
        if (tickStep > lastTickStep) {
          lastTickStep = tickStep;
          SoundFX.tick(currentMult);
        }

        if (activeBet > 0 && !cashedOut && autoToggleEl.checked) {
          const targetAuto = parseInputFloat(autoMultInputEl.value, 2.0);
          if (currentMult >= targetAuto) {
            performCashout();
          }
        }
        updateActionButton();
      }
    } else if (phase === "CRASHED") {
      if (now - waitStartTime >= 2200) {
        waitStartTime = now;
        startWaiting();
      }
    } else if (phase === "WAITING") {
      const leftSec = Math.max(0, (WAIT_DURATION - (now - waitStartTime)) / 1000);
      multSubEl.textContent = `Старт через ${leftSec.toFixed(1).replace(".", ",")} с`;
      if (leftSec <= 0) {
        startRound();
      }
    }

    requestAnimationFrame(gameLoop);
  }

  mainActionBtn.addEventListener("click", () => {
    if (phase === "RUNNING" && activeBet > 0 && !cashedOut) {
      performCashout();
      return;
    }

    if (queuedBet > 0) {
      balance += queuedBet;
      queuedBet = 0;
      saveState();
      updateBalanceUI();
      updateActionButton();
      SoundFX.click();
      return;
    }

    const betAmount = parseInputFloat(betInputEl.value, 10);
    if (betAmount > balance) {
      if (balance < 1) {
        balance = 1000.00;
        saveState();
        updateBalanceUI(true);
      } else {
        return;
      }
    }

    balance -= betAmount;
    queuedBet = betAmount;
    saveState();
    updateBalanceUI();
    updateActionButton();
    SoundFX.bet();

    if (tg && tg.HapticFeedback) {
      tg.HapticFeedback.impactOccurred("medium");
    }
  });

  function setBetAmount(val) {
    const clamped = Math.max(0.5, Math.min(val, 10000));
    betInputEl.value = fmtNum(clamped);
  }

  btnMinusEl.addEventListener("click", () => {
    SoundFX.click();
    const cur = parseInputFloat(betInputEl.value, 10);
    setBetAmount(cur - 5);
  });

  btnPlusEl.addEventListener("click", () => {
    SoundFX.click();
    const cur = parseInputFloat(betInputEl.value, 10);
    setBetAmount(cur + 5);
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      SoundFX.click();
      const mult = parseFloat(btn.dataset.mult);
      const cur = parseInputFloat(betInputEl.value, 10);
      setBetAmount(cur * mult);

      presetBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      setTimeout(() => btn.classList.remove("active"), 220);
    });
  });

  autoToggleEl.addEventListener("change", () => {
    SoundFX.click();
  });

  betInputEl.addEventListener("blur", () => {
    setBetAmount(parseInputFloat(betInputEl.value, 10));
  });

  autoMultInputEl.addEventListener("blur", () => {
    const val = Math.max(1.1, parseInputFloat(autoMultInputEl.value, 2.0));
    autoMultInputEl.value = `${String(val).replace(".", ",")}×`;
  });

  updateBalanceUI();
  renderHistory();
  startRound();
  requestAnimationFrame(gameLoop);
})();
