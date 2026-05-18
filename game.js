/* === Deutsch Quest – Game Engine === */
(function () {
  "use strict";

  // ----- State -----
  const STORAGE_KEY = "deutschQuestSave";
  const ROUNDS_PER_GAME = 10;
  const XP_PER_CORRECT = 10;
  const XP_PER_LEVEL = 100;
  const MAX_LIVES = 3;

  const state = {
    level: "B1",         // CEFR level (A2/B1/B2)
    mode: null,          // current mode
    questions: [],       // current round queue
    index: 0,            // current question index
    correct: 0,          // correct count this game
    bestStreak: 0,       // best streak this game
    streak: 0,           // current streak this game
    lives: MAX_LIVES,    // lives remaining this game
    answered: false,     // current question answered
    // persisted profile
    profile: {
      xp: 0,
      playerLevel: 1,
      totalStreak: 0,    // best lifetime streak
    },
  };

  // ----- DOM helpers -----
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  function showScreen(id) {
    $$(".screen").forEach((s) => s.classList.remove("active"));
    $(id).classList.add("active");
  }

  // ----- Persistence -----
  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        state.profile = { ...state.profile, ...data.profile };
        if (data.level) state.level = data.level;
      }
    } catch (e) { /* ignore */ }
  }

  function saveProfile() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        profile: state.profile,
        level: state.level,
      }));
    } catch (e) { /* ignore */ }
  }

  function resetProfile() {
    state.profile = { xp: 0, playerLevel: 1, totalStreak: 0 };
    saveProfile();
    updateHUD();
  }

  // ----- HUD -----
  function updateHUD() {
    $("#stat-level").textContent = state.profile.playerLevel;
    $("#stat-xp").textContent = state.profile.xp;
    $("#stat-streak").textContent = state.streak;
    $("#stat-lives").textContent = "♥".repeat(state.lives) + "♡".repeat(MAX_LIVES - state.lives);
  }

  // ----- Utilities -----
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
    return s
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ")
      .replace(/[.,!?;:]+$/g, "")
      .replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
  }

  // ----- Question generators -----
  function generateQuestions(mode, level, count) {
    const pool = [];
    if (mode === "mixed") {
      ["vocab", "articles", "conjugation", "cloze", "sentence"].forEach((m) => {
        const items = GAME_DATA[m][level] || [];
        items.forEach((it) => pool.push({ mode: m, item: it }));
      });
    } else {
      const items = GAME_DATA[mode][level] || [];
      items.forEach((it) => pool.push({ mode, item: it }));
    }
    return shuffle(pool).slice(0, count);
  }

  // Build distractor options for vocab translation
  function vocabChoices(correctItem, levelData) {
    const others = levelData.filter((x) => x.de !== correctItem.de);
    const distractors = shuffle(others).slice(0, 3).map((x) => x.de);
    return shuffle([correctItem.de, ...distractors]);
  }

  function articleChoices() {
    return ["der", "die", "das"];
  }

  // ----- Render question -----
  function renderQuestion() {
    const q = state.questions[state.index];
    state.answered = false;
    $("#feedback").classList.add("hidden");
    $("#feedback").classList.remove("correct", "wrong");

    // Update progress
    $("#round-current").textContent = state.index + 1;
    $("#round-total").textContent = state.questions.length;
    $("#progress-fill").style.width = `${(state.index / state.questions.length) * 100}%`;

    const promptEl = $("#question-prompt");
    const hintEl = $("#question-hint");
    const typeEl = $("#question-type");
    const answerArea = $("#answer-area");
    answerArea.innerHTML = "";
    hintEl.textContent = "";

    switch (q.mode) {
      case "vocab":     return renderVocab(q.item, promptEl, typeEl, hintEl, answerArea);
      case "articles":  return renderArticle(q.item, promptEl, typeEl, hintEl, answerArea);
      case "conjugation": return renderConjugation(q.item, promptEl, typeEl, hintEl, answerArea);
      case "cloze":     return renderCloze(q.item, promptEl, typeEl, hintEl, answerArea);
      case "sentence":  return renderSentence(q.item, promptEl, typeEl, hintEl, answerArea);
    }
  }

  // --- Vocab: multiple choice translation ---
  function renderVocab(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Vocabulary";
    promptEl.textContent = `How do you say "${item.en}" in German?`;
    hintEl.textContent = "Choose the correct translation.";

    const levelData = GAME_DATA.vocab[state.level];
    const choices = vocabChoices(item, levelData);

    choices.forEach((choice) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = choice;
      btn.addEventListener("click", () => handleChoice(btn, choice === item.de, item.de, item.note));
      area.appendChild(btn);
    });
  }

  // --- Articles ---
  function renderArticle(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Articles";
    promptEl.innerHTML = `Which article fits? <em style="color:var(--primary)">___ ${item.noun}</em>`;
    hintEl.textContent = "Choose der, die, or das.";

    articleChoices().forEach((art) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = art;
      btn.style.textAlign = "center";
      btn.style.fontSize = "1.3rem";
      btn.addEventListener("click", () => handleChoice(btn, art === item.article, `${item.article} ${item.noun}`, item.note));
      area.appendChild(btn);
    });
  }

  // --- Conjugation: text input ---
  function renderConjugation(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = `Conjugation · ${item.tense}`;
    promptEl.innerHTML = `Conjugate <em style="color:var(--primary)">${item.infinitive}</em> (<small>${item.english}</small>)<br/>
      <span style="font-size:1.1rem;color:var(--text-dim)">${item.person} → </span>
      <span class="blank" id="conj-blank">?</span>`;
    hintEl.textContent = `Type the correct form for "${item.person}" in ${item.tense}.`;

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
      const ok = normalize(val) === normalize(item.answer);
      input.disabled = true;
      submit.disabled = true;
      if (ok) input.style.borderColor = "var(--success)";
      else input.style.borderColor = "var(--error)";
      handleAnswer(ok, item.answer, item.note);
    };

    submit.addEventListener("click", check);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") check(); });
    setTimeout(() => input.focus(), 50);
  }

  // --- Cloze: multiple choice ---
  function renderCloze(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Fill the Gap";
    const sentence = item.sentence.replace("___", `<span class="blank">___</span>`);
    promptEl.innerHTML = sentence;
    hintEl.textContent = item.translation;

    item.choices.forEach((choice) => {
      const btn = document.createElement("button");
      btn.className = "choice";
      btn.textContent = choice;
      btn.style.textAlign = "center";
      btn.addEventListener("click", () => handleChoice(btn, choice === item.answer, item.answer, item.note));
      area.appendChild(btn);
    });
  }

  // --- Sentence builder: tap words in order ---
  function renderSentence(item, promptEl, typeEl, hintEl, area) {
    typeEl.textContent = "Sentence Builder";
    promptEl.textContent = `Translate: "${item.english}"`;
    hintEl.textContent = "Tap the words in the correct order.";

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

    const placedOrder = []; // words in placement order

    const shuffled = shuffle(item.words.slice());
    shuffled.forEach((word, idx) => {
      const chip = document.createElement("button");
      chip.className = "word-chip";
      chip.textContent = word;
      chip.dataset.idx = idx;
      chip.addEventListener("click", () => {
        if (chip.classList.contains("placed")) return;
        chip.classList.add("placed");
        // create slot chip
        const slotChip = document.createElement("button");
        slotChip.className = "word-chip in-slot";
        slotChip.textContent = word;
        slotChip.addEventListener("click", () => {
          // remove from slot, restore in bank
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
      bank.querySelectorAll(".word-chip").forEach((c) => c.disabled = true);
      placedOrder.forEach((c) => c.disabled = true);
      handleAnswer(ok, correct, item.note);
    });
  }

  // ----- Answer handling -----
  function handleChoice(btn, isCorrect, correctAnswer, note) {
    if (state.answered) return;
    // disable all choices
    $$("#answer-area .choice").forEach((b) => {
      b.disabled = true;
      if (b.textContent === correctAnswer || b.textContent.endsWith(correctAnswer)) {
        b.classList.add("correct");
      }
    });
    if (!isCorrect) btn.classList.add("wrong");
    handleAnswer(isCorrect, correctAnswer, note);
  }

  function handleAnswer(isCorrect, correctAnswer, note) {
    state.answered = true;
    const fb = $("#feedback");
    fb.classList.remove("hidden");

    if (isCorrect) {
      state.correct++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      state.profile.xp += XP_PER_CORRECT + Math.floor(state.streak / 3) * 2; // small streak bonus
      // level up?
      const newLevel = Math.floor(state.profile.xp / XP_PER_LEVEL) + 1;
      if (newLevel > state.profile.playerLevel) {
        state.profile.playerLevel = newLevel;
      }
      fb.classList.add("correct");
      $("#feedback-icon").textContent = "✅";
      $("#feedback-text").textContent = pickPraise();
      $("#feedback-explain").innerHTML = note ? `<strong>Tip:</strong> ${note}` : "";
    } else {
      state.streak = 0;
      state.lives--;
      fb.classList.add("wrong");
      $("#feedback-icon").textContent = "❌";
      $("#feedback-text").innerHTML = `Correct answer: <strong style="color:var(--primary)">${correctAnswer}</strong>`;
      $("#feedback-explain").innerHTML = note ? `<strong>Why:</strong> ${note}` : "";
      $(".game-card").classList.add("shake");
      setTimeout(() => $(".game-card").classList.remove("shake"), 400);
    }

    saveProfile();
    updateHUD();
    $("#btn-next").focus();
  }

  function pickPraise() {
    const phrases = [
      "Sehr gut! 🎯", "Genau! ✨", "Super! 🌟", "Richtig! 👍",
      "Ausgezeichnet! 🏆", "Wunderbar! 💫", "Klasse! 🚀", "Perfekt! 💯",
    ];
    return phrases[Math.floor(Math.random() * phrases.length)];
  }

  function nextQuestion() {
    // Game over check
    if (state.lives <= 0) {
      finishGame(true);
      return;
    }
    state.index++;
    if (state.index >= state.questions.length) {
      finishGame(false);
      return;
    }
    renderQuestion();
  }

  // ----- Game flow -----
  function startGame(mode) {
    state.mode = mode;
    state.questions = generateQuestions(mode, state.level, ROUNDS_PER_GAME);
    if (state.questions.length === 0) {
      alert("No questions available for this level/mode.");
      return;
    }
    state.index = 0;
    state.correct = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.lives = MAX_LIVES;
    updateHUD();
    showScreen("#screen-game");
    renderQuestion();
  }

  function finishGame(gameOver) {
    // Update lifetime best streak
    if (state.bestStreak > state.profile.totalStreak) {
      state.profile.totalStreak = state.bestStreak;
    }
    saveProfile();

    if (gameOver) {
      $("#gameover-score").textContent = `You got ${state.correct} out of ${state.index + 1} correct.`;
      showScreen("#screen-gameover");
      return;
    }

    // Result screen
    const total = state.questions.length;
    const pct = Math.round((state.correct / total) * 100);
    $("#result-correct").textContent = state.correct;
    $("#result-streak").textContent = state.bestStreak;
    $("#result-xp").textContent = state.correct * XP_PER_CORRECT;

    let title, emoji;
    if (pct === 100)      { title = "Perfekt! Du bist ein Genie!"; emoji = "🏆"; }
    else if (pct >= 80)   { title = "Sehr gut!"; emoji = "🌟"; }
    else if (pct >= 60)   { title = "Gut gemacht!"; emoji = "👍"; }
    else if (pct >= 40)   { title = "Nicht schlecht – weiter üben!"; emoji = "💪"; }
    else                  { title = "Übung macht den Meister!"; emoji = "📚"; }

    $("#result-title").textContent = title;
    $("#result-emoji").textContent = emoji;
    $("#result-score").textContent = `You scored ${pct}% (${state.correct}/${total}) on ${state.level} ${prettyMode(state.mode)}.`;
    showScreen("#screen-result");
  }

  function prettyMode(m) {
    return ({
      vocab: "Vocabulary",
      articles: "Articles",
      conjugation: "Conjugation",
      cloze: "Fill the Gap",
      sentence: "Sentence Builder",
      mixed: "Mixed Challenge",
    })[m] || m;
  }

  // ----- Event wiring -----
  function init() {
    loadProfile();
    updateHUD();

    // Set initial level button active
    $$(".level-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.level === state.level);
      b.addEventListener("click", () => {
        state.level = b.dataset.level;
        $$(".level-btn").forEach((x) => x.classList.toggle("active", x === b));
        saveProfile();
      });
    });

    // Mode cards
    $$(".mode-card").forEach((card) => {
      card.addEventListener("click", () => startGame(card.dataset.mode));
    });

    // Navigation
    $("#btn-back").addEventListener("click", () => showScreen("#screen-home"));
    $("#btn-next").addEventListener("click", nextQuestion);
    $("#btn-again").addEventListener("click", () => startGame(state.mode));
    $("#btn-home").addEventListener("click", () => showScreen("#screen-home"));
    $("#btn-retry").addEventListener("click", () => startGame(state.mode));
    $("#btn-home2").addEventListener("click", () => showScreen("#screen-home"));

    // Reset progress
    $("#btn-reset").addEventListener("click", () => {
      if (confirm("Reset all progress (XP, level, streak)?")) {
        resetProfile();
      }
    });

    // Keyboard: Enter for "Next" after answer
    document.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && state.answered && !$("#feedback").classList.contains("hidden")) {
        const next = $("#btn-next");
        if (next && document.activeElement !== next) {
          // already handled via focus, but as a fallback:
        }
      }
    });
  }

  // Boot
  document.addEventListener("DOMContentLoaded", init);
})();
