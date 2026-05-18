# Deutsch Quest 🇩🇪

A browser-based German learning game targeted at **A2 / B1 / B2** learners. No build tools, no dependencies — just open `index.html`.

## Features

- **6 game modes**
  - **Vocabulary** — multiple-choice English → German translations
  - **Articles** — der / die / das gender practice with grammar tips
  - **Verb Conjugation** — type-in conjugations across Präsens, Perfekt, Präteritum, Konjunktiv II, Plusquamperfekt, Passiv
  - **Fill the Gap** — cloze sentences with prepositions, articles, conjunctions
  - **Sentence Builder** — tap-to-arrange word order practice
  - **Mixed Challenge** — random questions from all modes
- **3 CEFR levels** — A2, B1, B2 — each with level-appropriate vocabulary and grammar
- **Game loop**
  - 10 rounds per session
  - 3 lives — game over if you run out
  - Streak system with bonus XP
  - Persistent profile (XP, level, best streak) via `localStorage`
- **Instant feedback** with grammar explanations on every question
- **Responsive design** — works on phone, tablet, desktop

## Run it

Just open `index.html` in any modern browser. That's it.

```bash
# Optional: serve locally
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Files

| File | Purpose |
|------|---------|
| `index.html` | App shell, screens, HUD |
| `styles.css` | Styling, animations, responsive layout |
| `data.js` | All learning content (vocab / articles / verbs / cloze / sentences) per CEFR level |
| `game.js` | Game engine: state, question rendering, scoring, persistence |

## Extending

To add more content, edit `data.js`. Each section is keyed by CEFR level (`A2`, `B1`, `B2`). The shapes are documented at the top of each section.

For example, to add a new vocab word:
```js
{ en: "the bridge", de: "die Brücke", note: "Feminine. Plural: die Brücken." }
```

Viel Erfolg beim Lernen! 🎓
