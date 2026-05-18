/* === Deutsch Quest – Full Game Engine === */
(function () {
  "use strict";

  // ===== CONSTANTS =====
  const STORAGE_KEY = "deutschQuestSave_v2";
  const XP_PER_CORRECT = 10;
  const XP_PER_LEVEL = 120;
  const MATCHING_PAIRS = 6;

  // ===== STATE =====
  const defaultSettings = {
    rounds: 10,
    lives: 3,
    timer: 12,
    dailyGoal: 5,
    sound: true,
    tts: true,
    hints: true,
  };

  const defaultProfile = {
    xp: 0,
    playerLevel: 1,
    dayStreak: 0,
    lastPlayDate: null,
    gamesPlayed: 0,
    totalCorrect: 0,
    totalAnswered: 0,
    bestStreak: 0,
    achievements: [],
    modesPlayed: [],
    hardWords: [],
    modeStats: {},
    dailyGames: 0,
    dailyDate: null,
    history: [],
  };

  const state = {
    level: "B1",
    mode: null,
    questions: [],
    index: 0,
    correct: 0,
    bestStreak: 0,
    streak: 0,
    lives: 3,
    answered: false,
    timerInterval: null,
    timerValue: 0,
    settings: { ...defaultSettings },
    profile: { ...defaultProfile },
  };

  // ===== DOM HELPERS =====
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  function showScreen(id) {
    $$(".screen").forEach((s) => s.classList.remove("active"));
    $(id).classList.add("active");
  }

  // ===== PERSISTENCE =====
  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data.profile) state.profile = { ...defaultProfile, ...data.profile };
        if (data.settings) state.settings = { ...defaultSettings, ...data.settings };
        if (data.level) state.level = data.level;
      }
    } catch (e) { /* ignore */ }
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        profile: state.profile,
        settings: state.settings,
        level: state.level,
      }));
    } catch (e) { /* ignore */ }
  }

  // ===== UTILITIES =====
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function normalize(s) {
    return s.toLowerCase().trim().replace(/\s+/g, " ").replace(/[.,!?;:]+$/g, "");
  }

  function normalizeLoose(s) {
    return normalize(s).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
  }

  function today() {
    return new Date().toISOString().split("T")[0];
  }

  // ===== TOAST NOTIFICATIONS =====
  function showToast(message, type = "info") {
    const container = $("#toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 3000);
  }

  // ===== SOUND (simple beeps via AudioContext) =====
  function playSound(type) {
    if (!state.settings.sound) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.value = 0.1;
      if (type === "correct") { osc.frequency.value = 600; osc.type = "sine"; }
      else if (type === "wrong") { osc.frequency.value = 200; osc.type = "square"; }
      else { osc.frequency.value = 440; osc.type = "sine"; }
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch (e) { /* no audio support */ }
  }

  // ===== TEXT-TO-SPEECH =====
  function speak(text) {
    if (!state.settings.tts) return;
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = "de-DE";
    utt.rate = 0.85;
    const voices = window.speechSynthesis.getVoices();
    const deVoice = voices.find(v => v.lang.startsWith("de"));
    if (deVoice) utt.voice = deVoice;
    window.speechSynthesis.speak(utt);
  }

  // ===== HUD UPDATE =====
  function updateHUD() {
    $("#stat-level").textContent = state.profile.playerLevel;
    $("#stat-xp").textContent = state.profile.xp;
    $("#stat-streak").textContent = state.profile.dayStreak;
    updateDailyGoal();
    updateHomeBadges();
  }

  function updateDailyGoal() {
    const goal = state.settings.dailyGoal;
    const done = state.profile.dailyDate === today() ? state.profile.dailyGames : 0;
    const pct = Math.min(100, Math.round((done / goal) * 100));
    $("#daily-goal-fill").style.width = pct + "%";
    $("#daily-goal-text").textContent = `${done}/${goal}`;
  }

  function updateHomeBadges() {
    const p = state.profile;
    $("#home-level-badge").textContent = `Level ${p.playerLevel}`;
    $("#home-xp-badge").textContent = `${p.xp} XP`;
    $("#home-streak-badge").textContent = `${p.dayStreak} day streak`;
  }

  function updateLives() {
    const el = $("#lives-display");
    if (!el) return;
    const max = state.settings.lives;
    if (max >= 99) { el.innerHTML = "&#9829; ∞"; return; }
    let html = "";
    for (let i = 0; i < max; i++) {
      html += i < state.lives ? '<span style="color:var(--error)">&#9829;</span>' : '<span style="color:var(--text-muted)">&#9825;</span>';
    }
    el.innerHTML = html;
  }

  function updateReviewQueue() {
    const count = state.profile.hardWords.length;
    $("#review-count").innerHTML = `You have <strong>${count}</strong> word${count !== 1 ? "s" : ""} to review.`;
    $("#btn-review").disabled = count === 0;
  }



  // ===== DAY STREAK LOGIC =====
  function updateDayStreak() {
    const t = today();
    if (state.profile.lastPlayDate === t) return;
    const last = state.profile.lastPlayDate;
    if (last) {
      const diff = (new Date(t) - new Date(last)) / (1000 * 60 * 60 * 24);
      if (diff === 1) {
        state.profile.dayStreak++;
      } else if (diff > 1) {
        state.profile.dayStreak = 1;
      }
    } else {
      state.profile.dayStreak = 1;
    }
    state.profile.lastPlayDate = t;
    // Reset daily games if new day
    if (state.profile.dailyDate !== t) {
      state.profile.dailyGames = 0;
      state.profile.dailyDate = t;
    }
    saveData();
  }

  // ===== QUESTION GENERATORS =====
  function generateQuestions(mode, level, count) {
    const pool = [];
    if (mode === "mixed") {
      ["vocab", "articles", "conjugation", "cloze", "sentence"].forEach((m) => {
        const items = GAME_DATA[m][level] || [];
        items.forEach((it) => pool.push({ mode: m, item: it }));
      });
    } else if (mode === "review") {
      // Build questions from hard words
      state.profile.hardWords.forEach((hw) => {
        pool.push({ mode: "vocab", item: { en: hw.en, de: hw.de, note: hw.note || "" } });
      });
    } else {
      const items = GAME_DATA[mode][level] || [];
      items.forEach((it) => pool.push({ mode, item: it }));
    }
    return shuffle(pool).slice(0, count);
  }

  function vocabChoices(correctItem, levelData) {
    const others = levelData.filter((x) => x.de !== correctItem.de);
    const distractors = shuffle(others).slice(0, 3).map((x) => x.de);
    return shuffle([correctItem.de, ...distractors]);
  }

  // ===== GAME FLOW =====

  function startMatchingGame() {
    state.mode = "matching";
    if (!state.profile.modesPlayed.includes("matching")) {
      state.profile.modesPlayed.push("matching");
    }
    showScreen("#screen-matching");
    renderMatchingGame();
  }

  function renderQuestion() {
    const q = state.questions[state.index];
    state.answered = false;
    $("#feedback").classList.add("hidden");
    $("#feedback").classList.remove("correct", "wrong");

    // Update progress
    const total = state.questions.length;
    $("#round-current").textContent = state.index + 1;
    $("#round-total").textContent = total;
    $("#progress-fill").style.width = `${(state.index / total) * 100}%`;
    updateLives();

    const promptEl = $("#question-prompt");
    const hintEl = $("#question-hint");
    const typeEl = $("#question-type");
    const answerArea = $("#answer-area");
    answerArea.innerHTML = "";
    hintEl.textContent = "";

    // Clear timer
    clearInterval(state.timerInterval);

    switch (q.mode) {
      case "vocab": renderVocab(q.item, promptEl, typeEl, hintEl, answerArea); break;
      case "articles": renderArticle(q.item, promptEl, typeEl, hintEl, answerArea); break;
      case "conjugation": renderConjugation(q.item, promptEl, typeEl, hintEl, answerArea); break;
      case "cloze": renderCloze(q.item, promptEl, typeEl, hintEl, answerArea); break;
      case "sentence": renderSentence(q.item, promptEl, typeEl, hintEl, answerArea); break;
      case "listening": renderListening(q.item, promptEl, typeEl, hintEl, answerArea); break;
    }

    // Start timer for timed mode
    if (state.mode === "timed") startTimer();
  }

  // ===== TIMER (Speed Round) =====
  function startTimer() {
    state.timerValue = state.settings.timer;
    $("#timer-value").textContent = state.timerValue;
    clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      state.timerValue--;
      $("#timer-value").textContent = state.timerValue;
      if (state.timerValue <= 0) {
        clearInterval(state.timerInterval);
        if (!state.answered) {
          // Time's up - treat as wrong
          const q = state.questions[state.index];
          const correctAnswer = getCorrectAnswer(q);
          handleAnswer(false, correctAnswer, "Time's up! Try to answer faster next time.");
        }
      }
    }, 1000);
  }

  function getCorrectAnswer(q) {
    switch (q.mode) {
      case "vocab": return q.item.de;
      case "articles": return `${q.item.article} ${q.item.noun}`;
      case "conjugation": return q.item.answer;
      case "cloze": return q.item.answer;
      case "sentence": return q.item.words.join(" ");
      case "listening": return q.item.en;
      default: return "";
    }
  }



  // ===== RENDER: VOCAB =====
  function renderVocab(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Vocabulary";
    promptEl.textContent = `How do you say "${item.en}" in German?`;
    if (state.settings.hints) hintEl.textContent = "Choose the correct translation.";

    const levelData = GAME_DATA.vocab[state.level] || [];
    const choices = vocabChoices(item, levelData);

    choices.forEach((choice) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = choice;
      btn.addEventListener("click", () => handleChoice(btn, choice === item.de, item.de, item.note));
      area.appendChild(btn);
    });
  }

  // ===== RENDER: ARTICLES =====
  function renderArticle(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Articles";
    promptEl.innerHTML = `<em style="color:var(--primary)">___</em> ${item.noun}`;
    if (state.settings.hints) hintEl.textContent = "Choose der, die, or das.";

    ["der", "die", "das"].forEach((art) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = art;
      btn.style.textAlign = "center";
      btn.style.fontSize = "1.2rem";
      btn.addEventListener("click", () => handleChoice(btn, art === item.article, `${item.article} ${item.noun}`, item.note));
      area.appendChild(btn);
    });
  }

  // ===== RENDER: CONJUGATION =====
  function renderConjugation(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = `Conjugation · ${item.tense}`;
    promptEl.innerHTML = `<em style="color:var(--primary)">${item.infinitive}</em> (${item.english})<br/>
      <span style="font-size:1.1rem;color:var(--text-dim)">${item.person} &rarr; ?</span>`;
    if (state.settings.hints) hintEl.textContent = `Type the correct form for "${item.person}" in ${item.tense}.`;

    const input = document.createElement("input");
    input.className = "text-input";
    input.type = "text";
    input.placeholder = "Type your answer…";
    input.autocomplete = "off";
    input.spellcheck = false;
    area.appendChild(input);

    const submit = document.createElement("button");
    submit.className = "btn-primary";
    submit.textContent = "Check";
    area.appendChild(submit);

    const check = () => {
      if (state.answered) return;
      const val = input.value.trim();
      if (!val) return;
      const ok = normalizeLoose(val) === normalizeLoose(item.answer) || normalize(val) === normalize(item.answer);
      input.disabled = true;
      submit.disabled = true;
      input.style.borderColor = ok ? "var(--success)" : "var(--error)";
      handleAnswer(ok, item.answer, item.note);
    };

    submit.addEventListener("click", check);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") check(); });
    setTimeout(() => input.focus(), 80);
  }

  // ===== RENDER: CLOZE =====
  function renderCloze(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Fill the Gap";
    promptEl.innerHTML = item.sentence.replace("___", '<span class="blank">___</span>');
    if (state.settings.hints) hintEl.textContent = item.translation;

    shuffle(item.choices.slice()).forEach((choice) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = choice;
      btn.style.textAlign = "center";
      btn.addEventListener("click", () => handleChoice(btn, choice === item.answer, item.answer, item.note));
      area.appendChild(btn);
    });
  }

  // ===== RENDER: SENTENCE BUILDER =====
  function renderSentence(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Sentence Builder";
    promptEl.textContent = `"${item.english}"`;
    if (state.settings.hints) hintEl.textContent = "Tap words in the correct order.";

    const slots = document.createElement("div");
    slots.className = "word-slots";
    area.appendChild(slots);

    const bank = document.createElement("div");
    bank.className = "word-bank";
    area.appendChild(bank);

    const submit = document.createElement("button");
    submit.className = "btn-primary";
    submit.textContent = "Check";
    submit.disabled = true;
    area.appendChild(submit);

    const placedOrder = [];
    const shuffled = shuffle(item.words.slice());

    shuffled.forEach((word) => {
      const chip = document.createElement("button");
      chip.className = "word-chip";
      chip.textContent = word;
      chip.addEventListener("click", () => {
        if (chip.classList.contains("placed")) return;
        chip.classList.add("placed");
        const slotChip = document.createElement("button");
        slotChip.className = "word-chip in-slot";
        slotChip.textContent = word;
        slotChip.addEventListener("click", () => {
          slotChip.remove();
          chip.classList.remove("placed");
          const i = placedOrder.indexOf(slotChip);
          if (i >= 0) placedOrder.splice(i, 1);
          submit.disabled = placedOrder.length !== item.words.length;
        });
        slots.appendChild(slotChip);
        placedOrder.push(slotChip);
        submit.disabled = placedOrder.length !== item.words.length;
      });
      bank.appendChild(chip);
    });

    submit.addEventListener("click", () => {
      if (state.answered) return;
      const built = placedOrder.map((c) => c.textContent).join(" ");
      const correct = item.words.join(" ");
      const ok = built === correct;
      submit.disabled = true;
      handleAnswer(ok, correct, item.note);
    });
  }

  // ===== RENDER: LISTENING =====
  function renderListening(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Listening";
    promptEl.innerHTML = "Listen and choose the correct meaning:";
    if (state.settings.hints) hintEl.textContent = "Click the speaker to hear the word/phrase.";

    // Speaker button
    const speakerBtn = document.createElement("button");
    speakerBtn.className = "listen-btn";
    speakerBtn.innerHTML = "&#128266;";
    speakerBtn.addEventListener("click", () => speak(item.de));
    area.appendChild(speakerBtn);

    // Auto-play on render
    setTimeout(() => speak(item.de), 300);

    // Build choices from other listening items
    const levelData = GAME_DATA.listening[state.level] || [];
    const others = levelData.filter(x => x.en !== item.en);
    const distractors = shuffle(others).slice(0, 3).map(x => x.en);
    const choices = shuffle([item.en, ...distractors]);

    choices.forEach((choice) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = choice;
      btn.addEventListener("click", () => handleChoice(btn, choice === item.en, item.en, `"${item.de}" = ${item.en}. ${item.note || ""}`));
      area.appendChild(btn);
    });
  }



  // ===== MATCHING GAME =====
  let matchingState = { selected: null, pairs: [], matched: 0, total: 0 };

  function renderMatchingGame() {
    const grid = $("#matching-grid");
    grid.innerHTML = "";
    const levelData = GAME_DATA.matching[state.level] || [];
    const pairs = shuffle(levelData).slice(0, MATCHING_PAIRS);
    matchingState = { selected: null, pairs, matched: 0, total: MATCHING_PAIRS };

    // Create cards: one German, one English for each pair
    const cards = [];
    pairs.forEach((pair, idx) => {
      cards.push({ text: pair.de, pairIdx: idx, lang: "de" });
      cards.push({ text: pair.en, pairIdx: idx, lang: "en" });
    });

    const shuffledCards = shuffle(cards);

    shuffledCards.forEach((card) => {
      const el = document.createElement("div");
      el.className = "match-card";
      el.textContent = card.text;
      el.dataset.pairIdx = card.pairIdx;
      el.dataset.lang = card.lang;
      el.addEventListener("click", () => handleMatchClick(el));
      grid.appendChild(el);
    });

    $("#matching-pairs-left").textContent = MATCHING_PAIRS;
    $("#matching-progress-fill").style.width = "0%";
  }

  function handleMatchClick(el) {
    if (el.classList.contains("matched")) return;

    if (matchingState.selected === null) {
      // First selection
      el.classList.add("selected");
      matchingState.selected = el;
    } else if (matchingState.selected === el) {
      // Deselect
      el.classList.remove("selected");
      matchingState.selected = null;
    } else {
      // Second selection - check match
      const first = matchingState.selected;
      const firstIdx = first.dataset.pairIdx;
      const secondIdx = el.dataset.pairIdx;
      const firstLang = first.dataset.lang;
      const secondLang = el.dataset.lang;

      if (firstIdx === secondIdx && firstLang !== secondLang) {
        // Match!
        first.classList.remove("selected");
        first.classList.add("matched");
        el.classList.add("matched");
        matchingState.matched++;
        playSound("correct");

        const pct = (matchingState.matched / matchingState.total) * 100;
        $("#matching-progress-fill").style.width = pct + "%";
        $("#matching-pairs-left").textContent = matchingState.total - matchingState.matched;

        if (matchingState.matched === matchingState.total) {
          // All matched!
          setTimeout(() => finishMatchingGame(), 600);
        }
      } else {
        // No match
        first.classList.remove("selected");
        first.classList.add("wrong-match");
        el.classList.add("wrong-match");
        playSound("wrong");
        setTimeout(() => {
          first.classList.remove("wrong-match");
          el.classList.remove("wrong-match");
        }, 500);
      }
      matchingState.selected = null;
    }
  }

  function finishMatchingGame() {
    state.correct = MATCHING_PAIRS;
    state.bestStreak = MATCHING_PAIRS;
    const xpEarned = MATCHING_PAIRS * XP_PER_CORRECT;
    state.profile.xp += xpEarned;
    state.profile.totalCorrect += MATCHING_PAIRS;
    state.profile.totalAnswered += MATCHING_PAIRS;
    state.profile.gamesPlayed++;
    state.profile.dailyGames++;
    updateDayStreak();
    checkLevelUp();
    const newAch = checkAchievements();
    saveData();
    showResult(MATCHING_PAIRS, MATCHING_PAIRS, MATCHING_PAIRS, xpEarned, newAch);
  }

  // ===== ANSWER HANDLING =====
  function handleChoice(btn, isCorrect, correctAnswer, note) {
    if (state.answered) return;
    $$("#answer-area .choice").forEach((b) => {
      b.disabled = true;
      if (b.textContent === correctAnswer) b.classList.add("correct");
    });
    if (!isCorrect) btn.classList.add("wrong");
    handleAnswer(isCorrect, correctAnswer, note);
  }

  function handleAnswer(isCorrect, correctAnswer, note) {
    if (state.answered) return;
    state.answered = true;
    clearInterval(state.timerInterval);

    const fb = $("#feedback");
    fb.classList.remove("hidden", "correct", "wrong");

    if (isCorrect) {
      state.correct++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      const streakBonus = Math.floor(state.streak / 3) * 2;
      state.profile.xp += XP_PER_CORRECT + streakBonus;
      state.profile.totalCorrect++;

      fb.classList.add("correct");
      $("#feedback-icon").textContent = "✅";
      $("#feedback-text").textContent = pickPraise();
      $("#feedback-explain").innerHTML = note ? `<strong>Tip:</strong> ${note}` : "";
      playSound("correct");
    } else {
      state.streak = 0;
      if (state.settings.lives < 99) state.lives--;

      fb.classList.add("wrong");
      $("#feedback-icon").textContent = "❌";
      $("#feedback-text").innerHTML = `Correct: <strong style="color:var(--primary)">${correctAnswer}</strong>`;
      $("#feedback-explain").innerHTML = note ? `<strong>Why:</strong> ${note}` : "";
      playSound("wrong");

      $("#game-card").classList.add("shake");
      setTimeout(() => $("#game-card").classList.remove("shake"), 400);
    }

    state.profile.totalAnswered++;
    updateLives();
    checkLevelUp();
    saveData();
    updateHUD();

    // Show/hide mark-hard button
    const markBtn = $("#btn-mark-hard");
    if (markBtn) markBtn.style.display = isCorrect ? "none" : "inline-flex";

    $("#btn-next").focus();
  }

  function pickPraise() {
    const phrases = ["Sehr gut! 🎯", "Genau! ✨", "Super! 🌟", "Richtig! 👍", "Ausgezeichnet! 🏆", "Wunderbar! 💫", "Klasse! 🚀", "Perfekt! 💯"];
    return pick(phrases);
  }

  function nextQuestion() {
    if (state.lives <= 0) { finishGame(true); return; }
    state.index++;
    if (state.index >= state.questions.length) { finishGame(false); return; }
    renderQuestion();
  }

  // ===== MARK HARD =====
  function markHard() {
    const q = state.questions[state.index];
    if (!q) return;
    let word = null;
    if (q.mode === "vocab") word = { de: q.item.de, en: q.item.en, note: q.item.note };
    else if (q.mode === "articles") word = { de: `${q.item.article} ${q.item.noun}`, en: q.item.noun, note: q.item.note };
    else if (q.mode === "conjugation") word = { de: q.item.answer, en: `${q.item.infinitive} (${q.item.person}, ${q.item.tense})`, note: q.item.note };
    else if (q.mode === "cloze") word = { de: q.item.answer, en: q.item.translation, note: q.item.note };
    else if (q.mode === "listening") word = { de: q.item.de, en: q.item.en, note: q.item.note };

    if (word) {
      // Avoid duplicates
      const exists = state.profile.hardWords.find(w => w.de === word.de);
      if (!exists) {
        state.profile.hardWords.push({ ...word, mistakes: 1, added: today() });
        showToast("Marked as hard - will appear in reviews!", "info");
      } else {
        exists.mistakes = (exists.mistakes || 0) + 1;
        showToast("Already in review queue (mistake count updated).", "info");
      }
      saveData();
      updateReviewQueue();
    }
  }



  // ===== FINISH GAME =====
  function finishGame(gameOver) {
    clearInterval(state.timerInterval);
    state.profile.gamesPlayed++;
    state.profile.dailyGames++;
    if (state.bestStreak > state.profile.bestStreak) {
      state.profile.bestStreak = state.bestStreak;
    }

    // Track mode stats
    const modeKey = `${state.mode}_${state.level}`;
    if (!state.profile.modeStats[modeKey]) state.profile.modeStats[modeKey] = { correct: 0, total: 0 };
    state.profile.modeStats[modeKey].correct += state.correct;
    state.profile.modeStats[modeKey].total += state.index + 1;

    // Add to history
    state.profile.history.push({
      date: today(),
      mode: state.mode,
      level: state.level,
      correct: state.correct,
      total: state.questions.length,
      xp: state.correct * XP_PER_CORRECT,
    });
    // Keep last 50 history entries
    if (state.profile.history.length > 50) state.profile.history = state.profile.history.slice(-50);

    updateDayStreak();
    const newAch = checkAchievements();
    saveData();
    updateHUD();

    if (gameOver) {
      $("#gameover-score").textContent = `You got ${state.correct} out of ${state.index + 1} correct.`;
      showScreen("#screen-gameover");
      return;
    }

    const total = state.questions.length;
    const xpEarned = state.correct * XP_PER_CORRECT;
    showResult(state.correct, total, state.bestStreak, xpEarned, newAch);
  }

  function showResult(correct, total, bestStreak, xpEarned, newAchievements) {
    const pct = Math.round((correct / total) * 100);
    $("#result-correct").textContent = correct;
    $("#result-streak").textContent = bestStreak;
    $("#result-xp").textContent = xpEarned;

    let title, emoji;
    if (pct === 100) { title = "Perfekt! Du bist ein Genie!"; emoji = "🏆"; }
    else if (pct >= 80) { title = "Sehr gut!"; emoji = "🌟"; }
    else if (pct >= 60) { title = "Gut gemacht!"; emoji = "👍"; }
    else if (pct >= 40) { title = "Nicht schlecht!"; emoji = "💪"; }
    else { title = "Übung macht den Meister!"; emoji = "📚"; }

    $("#result-title").textContent = title;
    $("#result-emoji").textContent = emoji;
    $("#result-score").textContent = `${pct}% (${correct}/${total}) on ${state.level} ${prettyMode(state.mode)}`;

    // Show new achievements
    const achSection = $("#result-achievements");
    if (newAchievements.length > 0) {
      achSection.classList.remove("hidden");
      achSection.innerHTML = "<h4>🏆 New Achievements Unlocked!</h4>";
      newAchievements.forEach(a => {
        achSection.innerHTML += `<div class="achievement-unlocked"><span class="ach-icon">${a.icon}</span> <strong>${a.title}</strong> – ${a.desc}</div>`;
        showToast(`🏆 ${a.title} unlocked!`, "achievement");
      });
    } else {
      achSection.classList.add("hidden");
    }

    showScreen("#screen-result");
  }

  function prettyMode(m) {
    return ({ vocab: "Vocabulary", articles: "Articles", conjugation: "Conjugation", cloze: "Fill the Gap", sentence: "Sentence Builder", matching: "Matching", listening: "Listening", timed: "Speed Round", mixed: "Mixed Challenge", review: "Review" })[m] || m;
  }

  // ===== LEVEL UP =====
  function checkLevelUp() {
    const newLevel = Math.floor(state.profile.xp / XP_PER_LEVEL) + 1;
    if (newLevel > state.profile.playerLevel) {
      state.profile.playerLevel = newLevel;
      showToast(`⭐ Level Up! You're now Level ${newLevel}!`, "success");
    }
  }

  // ===== ACHIEVEMENTS =====
  function checkAchievements() {
    const p = state.profile;
    const newlyUnlocked = [];
    const defs = GAME_DATA.achievements || [];

    defs.forEach(ach => {
      if (p.achievements.includes(ach.id)) return;
      let unlocked = false;

      switch (ach.id) {
        case "first_game": unlocked = p.gamesPlayed >= 1; break;
        case "ten_games": unlocked = p.gamesPlayed >= 10; break;
        case "fifty_games": unlocked = p.gamesPlayed >= 50; break;
        case "streak_3": unlocked = p.bestStreak >= 3; break;
        case "streak_7": unlocked = p.bestStreak >= 7; break;
        case "streak_10": unlocked = p.bestStreak >= 10; break;
        case "perfect": unlocked = state.correct === state.questions.length && state.questions.length > 0; break;
        case "level_5": unlocked = p.playerLevel >= 5; break;
        case "level_10": unlocked = p.playerLevel >= 10; break;
        case "xp_500": unlocked = p.xp >= 500; break;
        case "xp_2000": unlocked = p.xp >= 2000; break;
        case "all_modes": unlocked = p.modesPlayed.length >= 7; break;
        case "daily_3": unlocked = p.dayStreak >= 3; break;
        case "daily_7": unlocked = p.dayStreak >= 7; break;
        case "articles_master": unlocked = (p.modeStats["articles_A2"]?.correct || 0) + (p.modeStats["articles_B1"]?.correct || 0) + (p.modeStats["articles_B2"]?.correct || 0) >= 50; break;
        case "vocab_master": unlocked = (p.modeStats["vocab_A2"]?.correct || 0) + (p.modeStats["vocab_B1"]?.correct || 0) + (p.modeStats["vocab_B2"]?.correct || 0) >= 100; break;
        case "speed_demon": unlocked = state.mode === "timed" && state.correct === state.questions.length && state.questions.length > 0; break;
        case "b2_player": unlocked = state.level === "B2" && p.gamesPlayed >= 1; break;
      }

      if (unlocked) {
        p.achievements.push(ach.id);
        newlyUnlocked.push(ach);
      }
    });

    return newlyUnlocked;
  }



  // ===== DASHBOARD / STATS =====
  function renderStats() {
    const p = state.profile;
    $("#stats-level").textContent = p.playerLevel;
    $("#stats-xp").textContent = p.xp;
    $("#stats-streak").textContent = p.dayStreak;
    $("#stats-games").textContent = p.gamesPlayed;
    $("#stats-correct").textContent = p.totalCorrect;
    const acc = p.totalAnswered > 0 ? Math.round((p.totalCorrect / p.totalAnswered) * 100) : 0;
    $("#stats-accuracy").textContent = acc + "%";

    // Activity chart (last 7 days)
    const chart = $("#activity-chart");
    chart.innerHTML = "";
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push(d.toISOString().split("T")[0]);
    }
    const maxGames = Math.max(1, ...days.map(d => p.history.filter(h => h.date === d).length));
    days.forEach(d => {
      const count = p.history.filter(h => h.date === d).length;
      const height = Math.max(4, (count / maxGames) * 80);
      const bar = document.createElement("div");
      bar.className = "activity-bar";
      bar.style.height = height + "px";
      const label = document.createElement("span");
      label.className = "activity-bar-label";
      const dayName = new Date(d).toLocaleDateString("en", { weekday: "short" });
      label.textContent = dayName;
      bar.appendChild(label);
      bar.title = `${count} game${count !== 1 ? "s" : ""} on ${d}`;
      chart.appendChild(bar);
    });

    // Mastery bars
    const bars = $("#mastery-bars");
    bars.innerHTML = "";
    const modes = ["vocab", "articles", "conjugation", "cloze", "sentence"];
    modes.forEach(mode => {
      let totalCorrect = 0;
      let totalQ = 0;
      ["A2", "B1", "B2"].forEach(lv => {
        const key = `${mode}_${lv}`;
        if (p.modeStats[key]) {
          totalCorrect += p.modeStats[key].correct;
          totalQ += p.modeStats[key].total;
        }
      });
      const pct = totalQ > 0 ? Math.round((totalCorrect / totalQ) * 100) : 0;
      const row = document.createElement("div");
      row.className = "mastery-row";
      row.innerHTML = `
        <span class="mastery-label">${prettyMode(mode)}</span>
        <div class="mastery-bar-bg"><div class="mastery-bar-fill" style="width:${pct}%"></div></div>
        <span class="mastery-value">${pct}%</span>
      `;
      bars.appendChild(row);
    });

    // Hard words
    const hardList = $("#hard-words-list");
    if (p.hardWords.length === 0) {
      hardList.innerHTML = '<p class="text-dim">No hard words marked yet. Play some rounds!</p>';
    } else {
      hardList.innerHTML = "";
      p.hardWords.slice(0, 20).forEach(w => {
        const item = document.createElement("div");
        item.className = "hard-word-item";
        item.innerHTML = `<span class="hard-word-de">${w.de}</span><span class="hard-word-en">${w.en}</span><span class="hard-word-count">×${w.mistakes || 1}</span>`;
        hardList.appendChild(item);
      });
    }

    showScreen("#screen-stats");
  }

  // ===== ACHIEVEMENTS SCREEN =====
  function renderAchievements() {
    const grid = $("#achievements-grid");
    grid.innerHTML = "";
    const defs = GAME_DATA.achievements || [];
    const unlocked = state.profile.achievements;

    defs.forEach(ach => {
      const isUnlocked = unlocked.includes(ach.id);
      const card = document.createElement("div");
      card.className = `achievement-card ${isUnlocked ? "unlocked" : "locked"}`;
      card.innerHTML = `
        <span class="ach-icon">${ach.icon}</span>
        <div class="ach-info">
          <div class="ach-title">${ach.title}</div>
          <div class="ach-desc">${ach.desc}</div>
        </div>
        ${isUnlocked ? '<span class="ach-check">✓</span>' : ""}
      `;
      grid.appendChild(card);
    });

    showScreen("#screen-achievements");
  }

  // ===== SETTINGS =====
  function loadSettings() {
    $("#setting-rounds").value = state.settings.rounds;
    $("#setting-lives").value = state.settings.lives;
    $("#setting-timer").value = state.settings.timer;
    $("#setting-daily-goal").value = state.settings.dailyGoal;
    $("#setting-sound").checked = state.settings.sound;
    $("#setting-tts").checked = state.settings.tts;
    $("#setting-hints").checked = state.settings.hints;
  }

  function saveSettings() {
    state.settings.rounds = parseInt($("#setting-rounds").value) || 10;
    state.settings.lives = parseInt($("#setting-lives").value) || 3;
    state.settings.timer = parseInt($("#setting-timer").value) || 12;
    state.settings.dailyGoal = parseInt($("#setting-daily-goal").value) || 5;
    state.settings.sound = $("#setting-sound").checked;
    state.settings.tts = $("#setting-tts").checked;
    state.settings.hints = $("#setting-hints").checked;
    saveData();
  }

  function exportData() {
    const data = JSON.stringify({ profile: state.profile, settings: state.settings, level: state.level }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "deutsch_quest_backup.json";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Data exported!", "success");
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.profile) state.profile = { ...defaultProfile, ...data.profile };
        if (data.settings) state.settings = { ...defaultSettings, ...data.settings };
        if (data.level) state.level = data.level;
        saveData();
        updateHUD();
        loadSettings();
        showToast("Data imported successfully!", "success");
      } catch (err) {
        showToast("Invalid file format.", "error");
      }
    };
    reader.readAsText(file);
  }

  function resetAll() {
    if (!confirm("Reset ALL progress? This cannot be undone!")) return;
    state.profile = { ...defaultProfile };
    state.settings = { ...defaultSettings };
    state.level = "B1";
    saveData();
    updateHUD();
    loadSettings();
    showToast("All progress reset.", "info");
    showScreen("#screen-home");
  }



  // ===== INITIALIZATION =====
  function init() {
    loadData();
    updateHUD();
    updateReviewQueue();

    // Level buttons
    $$(".level-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.level === state.level);
      b.addEventListener("click", () => {
        state.level = b.dataset.level;
        $$(".level-btn").forEach((x) => x.classList.toggle("active", x === b));
        saveData();
        updateReviewQueue();
      });
    });

    // Mode cards
    $$(".mode-card").forEach((card) => {
      card.addEventListener("click", () => {
        const mode = card.dataset.mode;
        if (mode === "matching") {
          startMatchingGame();
        } else if (mode === "listening") {
          startGame("listening");
        } else if (mode === "timed") {
          startGame("timed");
        } else {
          startGame(mode);
        }
      });
    });

    // Navigation buttons
    $("#btn-back").addEventListener("click", () => {
      clearInterval(state.timerInterval);
      showScreen("#screen-home");
    });
    $("#btn-back-matching").addEventListener("click", () => showScreen("#screen-home"));
    $("#btn-next").addEventListener("click", nextQuestion);
    $("#btn-mark-hard").addEventListener("click", markHard);
    $("#btn-again").addEventListener("click", () => startGame(state.mode));
    $("#btn-home").addEventListener("click", () => { showScreen("#screen-home"); updateReviewQueue(); });
    $("#btn-retry").addEventListener("click", () => startGame(state.mode));
    $("#btn-home2").addEventListener("click", () => { showScreen("#screen-home"); updateReviewQueue(); });

    // Review button
    $("#btn-review").addEventListener("click", () => startGame("review"));

    // HUD buttons
    $("#btn-stats").addEventListener("click", renderStats);
    $("#btn-achievements").addEventListener("click", renderAchievements);
    $("#btn-settings").addEventListener("click", () => {
      loadSettings();
      showScreen("#screen-settings");
    });

    // Settings back buttons
    $("#btn-stats-back").addEventListener("click", () => showScreen("#screen-home"));
    $("#btn-ach-back").addEventListener("click", () => showScreen("#screen-home"));
    $("#btn-settings-back").addEventListener("click", () => {
      saveSettings();
      showScreen("#screen-home");
    });

    // Settings controls (auto-save on change)
    ["setting-rounds", "setting-lives", "setting-timer", "setting-daily-goal"].forEach(id => {
      $(`#${id}`).addEventListener("change", saveSettings);
    });
    ["setting-sound", "setting-tts", "setting-hints"].forEach(id => {
      $(`#${id}`).addEventListener("change", saveSettings);
    });

    // Danger zone
    $("#btn-reset").addEventListener("click", resetAll);
    $("#btn-export").addEventListener("click", exportData);
    $("#btn-import").addEventListener("click", () => $("#import-file").click());
    $("#import-file").addEventListener("change", (e) => {
      if (e.target.files[0]) importData(e.target.files[0]);
    });

    // Keyboard shortcut: Enter to advance
    document.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && state.answered && !$("#feedback").classList.contains("hidden")) {
        nextQuestion();
      }
    });

    // Preload TTS voices
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }
  }

  // Boot
  document.addEventListener("DOMContentLoaded", init);

  // ===== startGame – handles all modes =====
  function startGame(mode) {
    state.mode = mode;
    let count = state.settings.rounds;
    let questions;

    if (mode === "timed") {
      const pool = [];
      ["vocab", "articles", "cloze"].forEach((m) => {
        const items = GAME_DATA[m][state.level] || [];
        items.forEach((it) => pool.push({ mode: m, item: it }));
      });
      questions = shuffle(pool).slice(0, count);
    } else if (mode === "listening") {
      const items = GAME_DATA.listening[state.level] || [];
      questions = shuffle(items.map(it => ({ mode: "listening", item: it }))).slice(0, count);
    } else if (mode === "review") {
      const hw = state.profile.hardWords;
      questions = shuffle(hw.map(w => ({ mode: "vocab", item: { en: w.en, de: w.de, note: w.note || "" } }))).slice(0, count);
    } else if (mode === "mixed") {
      const pool = [];
      ["vocab", "articles", "conjugation", "cloze", "sentence"].forEach((m) => {
        const items = GAME_DATA[m][state.level] || [];
        items.forEach((it) => pool.push({ mode: m, item: it }));
      });
      questions = shuffle(pool).slice(0, count);
    } else {
      const items = GAME_DATA[mode][state.level] || [];
      questions = shuffle(items.map(it => ({ mode, item: it }))).slice(0, count);
    }

    if (!questions || questions.length === 0) {
      showToast("No questions available for this level/mode.", "error");
      return;
    }

    state.questions = questions;
    state.index = 0;
    state.correct = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.lives = state.settings.lives;
    state.answered = false;

    if (!state.profile.modesPlayed.includes(mode) && mode !== "review") {
      state.profile.modesPlayed.push(mode);
    }

    updateHUD();
    updateLives();
    showScreen("#screen-game");

    if (mode === "timed") {
      $("#timer-display").classList.remove("hidden");
    } else {
      $("#timer-display").classList.add("hidden");
    }

    renderQuestion();
  }

})();
