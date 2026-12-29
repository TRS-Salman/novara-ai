# Novara AI

**An honest browser AI-agent demo — local demo engine, not a real LLM.**

Novara AI is a polished, no-build chat application that runs entirely in the
browser. Its replies come from a transparent, rule-based engine written in
plain JavaScript: no model is downloaded, no data leaves your device, and the
interface says so clearly. It demonstrates the product and engineering patterns
of an AI assistant — tool modes, conversation memory, streaming replies,
settings for connecting a real backend — without pretending to be something it
is not.

> **Local demo engine — not a real LLM.** For real model answers, connect your
> own secure backend (see [Connecting a real model](#connecting-a-real-model)).
> Never put an API key in browser code.

## Features

- **Five tool modes** — General Chat, Summarise, Plan, Explain Code, and
  Brainstorm, switchable from the sidebar or with `Alt+1` … `Alt+5`.
- **Genuinely useful local heuristics**
  - *Summarise*: extractive summarisation — sentences scored by content-word
    frequency with an early-sentence bonus, returned in original order.
  - *Plan*: five-step structured plans, with templates for study, travel,
    building a product, and fitness, plus a generic fallback.
  - *Explain Code*: detects language, function names, loops, conditionals,
    async code, DOM and network calls, and explains them in plain English.
  - *Brainstorm*: eight structured idea angles for any topic.
  - *Helpers*: safe maths evaluation (hand-written parser, no `eval`),
    percentages and square roots, unit conversion (km/miles, kg/pounds,
    metres/feet, litres/gallons, °C/°F), and date arithmetic.
- **In-session conversation memory** — tell Novara your name or what you are
  learning, then ask "What is my name?" or "What am I learning?" later. Memory
  lives only in the tab and is shown in the sidebar.
- **Chat UX** — suggested prompts per mode, typing indicator, word-by-word
  streaming effect, character count, auto-growing composer, export transcript
  as a `.txt` file, and clear chat.
- **Keyboard shortcuts** — `Enter` to send, `Shift+Enter` for a new line,
  `Ctrl/⌘+K` to focus the composer, `Ctrl/⌘+Shift+L` to clear.
- **Responsive and accessible** — collapsible sidebar on mobile, ARIA labels
  and live regions, visible focus states, skip link, and
  `prefers-reduced-motion` support.
- **Safe rendering** — all user text is HTML-escaped before a small,
  allow-list markdown renderer (bold, italics, inline code, lists) runs.

## Quick start

No build step and no dependencies. Serve the folder with any static server
(ES modules require `http://`, not `file://`):

```bash
cd novara-ai
python3 -m http.server 8000
# then open http://localhost:8000
```

Or with Node:

```bash
npx serve .
```

## Try it

| Mode | Example prompt |
| --- | --- |
| General Chat | `My name is Alex and I am learning JavaScript` → then `What is my name?` |
| Summarise | Paste any article-length paragraph |
| Plan | `Make a plan to learn Python in 8 weeks` |
| Explain Code | Paste a JavaScript or Python snippet |
| Brainstorm | `Brainstorm ideas for a final-year project` |
| Helpers | `What is 15 percent of 240?` · `Convert 10 km to miles` · `Days between 2026-01-01 and 2026-12-31` |

Type `help` in the chat for the full list.

## Project structure

```text
novara-ai/
├── index.html          # App shell: sidebar, chat, composer, settings dialog
├── src/
│   ├── styles.css      # Dark, responsive, accessible styling
│   ├── app.js          # DOM wiring: rendering, streaming, settings, export
│   └── agent.js        # Core logic — pure, separable, unit-tested
├── tests/
│   └── agent.test.js   # node:test suite for the core logic
├── package.json
├── LICENSE             # MIT
└── README.md
```

The core engine (`src/agent.js`) has no DOM dependencies, so the same code
runs in the browser and under Node's test runner. Key exports:
`generateResponse`, `detectIntent`, `summariseText`, `generatePlan`,
`explainCode`, `brainstorm`, `evaluateMath`, `convertUnits`,
`createMemory` / `updateMemory`.

## Tests

Requires Node 18 or newer. There is nothing to install.

```bash
npm test        # node --test tests/agent.test.js
npm run check   # syntax-check all JavaScript files
```

The suite covers extractive summarisation, intent detection, plan generation,
code explanation, brainstorming, conversation memory, safe maths, unit
conversion, and date helpers.

## Connecting a real model

The Settings panel (sidebar → **Settings / connect a backend**) lets you point
Novara at a backend you control:

- **Endpoint**: a URL that accepts `POST` JSON
  `{ "model": "...", "messages": [{ "role": "user", "content": "..." }] }`
  and returns `{ "reply": "..." }` (OpenAI-style
  `choices[0].message.content` is also accepted).
- **Model**: passed through to your backend.
- **API key**: avoid this. If you paste one, it is kept **in memory for the
  tab only** — never written to `localStorage`, `sessionStorage`, cookies, or
  disk — and sent only to your endpoint. Browser-held keys can still leak, so
  the safe design is a **backend proxy that holds the provider key
  server-side** and exposes a narrow chat endpoint to the browser.
- If the backend is unreachable or returns an error, Novara falls back to the
  local demo engine and says so in the reply.

Example backend sketch (Node/Express-style pseudocode):

```js
// Server side only — the provider key never reaches the browser.
app.post("/api/chat", async (req, res) => {
  const { model, messages } = req.body;
  const upstream = await fetch("https://provider.example.com/v1/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.PROVIDER_API_KEY}`,
    },
    body: JSON.stringify({ model, messages }),
  });
  const data = await upstream.json();
  res.json({ reply: data.choices[0].message.content });
});
```

## Design notes and limitations

- **Honesty first.** The UI, the identity answer, and this README all label
  Novara as a local demo engine. It has no general world knowledge and says so
  instead of hallucinating an answer.
- **Privacy by default.** With no backend connected, nothing you type leaves
  the device. There is no analytics, tracking, or storage.
- **Heuristics, not understanding.** Summaries extract existing sentences;
  code explanations pattern-match common constructs; plans are structured
  templates. They are useful and predictable, but they are not reasoning.
- **No persistence.** Refreshing the page clears the conversation and memory.
  Export the transcript if you want to keep it.

## Roadmap ideas

- Optional `localStorage` persistence for conversations (opt-in).
- More summary controls (target length, bullet output).
- Additional code languages and line-by-line annotations.
- A reference backend implementation in a separate repository.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Md Tayeafur Rahman Salman.
