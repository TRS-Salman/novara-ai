/**
 * Novara AI — local demo engine.
 *
 * This module is intentionally separable from the DOM so it can be unit
 * tested in Node and reused in the browser. It is a rule-based engine,
 * NOT a real large language model. It does extractive summarisation,
 * structured planning, code-explanation heuristics, brainstorming, and
 * small maths / date / unit helpers entirely on the device.
 */

export const MODES = ["chat", "summarise", "plan", "code", "brainstorm"];

export const MODE_LABELS = {
  chat: "General Chat",
  summarise: "Summarise",
  plan: "Plan",
  code: "Explain Code",
  brainstorm: "Brainstorm",
};

const STOP_WORDS = new Set(
  ("a an the and or but if then else when at by for with about against between into through during before after above below to from up down in out on off over under again further once here there all any both each few more most other some such no nor not only own same so than too very can will just should now i you he she it we they me him her us them my your his its our their mine yours am is are was were be been being have has had having do does did doing would shall may might must as of this that these those").split(" ")
);

/* ------------------------------ utilities ------------------------------ */

export function cleanText(text = "") {
  return String(text).replace(/\s+/g, " ").trim();
}

export function splitSentences(text = "") {
  const cleaned = String(text).replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  // Split on sentence terminators while keeping abbreviations reasonably intact.
  const parts = cleaned.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
  return parts.map((s) => s.trim()).filter((s) => s.length > 1);
}

function titleCase(str = "") {
  return cleanText(str).replace(/\b\w/g, (c) => c.toUpperCase());
}

function stripLeading(text, patterns) {
  let out = cleanText(text);
  for (const pattern of patterns) out = out.replace(pattern, "").trim();
  return out.replace(/^[:\-\s]+/, "").trim();
}

/* ------------------------------ memory --------------------------------- */

export function createMemory() {
  return { name: null, topic: null, goal: null, lastIntent: null, turnCount: 0 };
}

export function extractName(text = "") {
  const m = String(text).match(
    /\b(?:my name is|i am called|call me|i'm|i am)\s+([A-Za-z][a-zA-Z'-]{1,30}(?:\s+[A-Za-z][a-zA-Z'-]{1,30})?)\b/i
  );
  if (!m) return null;
  const candidate = m[1].trim();
  const blocked = /^(happy|sad|fine|good|here|looking|trying|working|learning|studying|building|planning|going|a|an|the|not|sorry|ready|interested|from|in|on)$/i;
  if (blocked.test(candidate.split(" ")[0])) return null;
  // Avoid swallowing a following common verb phrase ("I am Sarah and ...").
  return titleCase(candidate.replace(/\s+(and|but|from|in|the)$/i, ""));
}

export function extractTopic(text = "") {
  const patterns = [
    /\b(?:i(?:'m| am) (?:learning|studying|working on|interested in|building))\s+(.+?)(?:\.|!|\?|$)/i,
    /\b(?:my (?:goal|project|topic) is(?: to)?)\s+(.+?)(?:\.|!|\?|$)/i,
    /\b(?:help me (?:learn|plan|build|study))\s+(.+?)(?:\.|!|\?|$)/i,
  ];
  for (const pattern of patterns) {
    const m = String(text).match(pattern);
    if (m && cleanText(m[1]).length >= 3) return cleanText(m[1]).slice(0, 90);
  }
  return null;
}

/** Return a new memory object updated from a user message (pure). */
export function updateMemory(memory = createMemory(), text = "") {
  const next = { ...createMemory(), ...memory, turnCount: (memory.turnCount || 0) + 1 };
  const name = extractName(text);
  if (name) next.name = name;
  const topic = extractTopic(text);
  if (topic) {
    next.topic = topic;
    if (/\bgoal\b/i.test(text)) next.goal = topic;
  }
  return next;
}

/* --------------------------- intent detection --------------------------- */

export function detectIntent(text = "", mode = "chat") {
  const raw = String(text);
  const t = raw.toLowerCase().trim();
  if (!t) return "empty";
  if (/what('?s| is) my name|who am i|do you remember my name/.test(t)) return "recall-name";
  if (/what (am i|was i) (learning|working on|studying)|what('?s| is) my (goal|topic|project)|remind me what/.test(t)) return "recall-topic";
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t) && t.length < 40) return "greeting";
  if (/\b(thank you|thanks|cheers)\b/.test(t) && t.length < 60) return "thanks";
  if (/who are you|what are you|are you (a )?(real )?(ai|llm|chatgpt)|how do you work/.test(t)) return "identity";
  if (/^(help|what can you do|show (me )?commands?|options)\b/.test(t)) return "help";
  if (/\b(convert|how many|how much is)\b/.test(t) && /\b(km|miles?|kg|lb|lbs|pounds?|celsius|fahrenheit|metres?|meters?|feet|ft|inches|litres?|liters?|gallons?)\b/.test(t)) return "unit";
  if (/\b(days? (between|until|from)|how many days|what day|add \d+ days?|date in \d+ days?)\b/.test(t)) return "date";
  if (looksLikeMath(t)) return "math";
  if (mode === "summarise" || /^(summari[sz]e|tl;?dr|shorten)\b/.test(t)) return "summarise";
  if (mode === "plan" || /\b(make|create|give me|build) (a |an )?(plan|roadmap|schedule|checklist)\b|\bplan (for|to)\b/.test(t)) return "plan";
  if (mode === "code" || looksLikeCode(raw) || /\b(explain|what does) (this )?(code|function|snippet)\b/.test(t)) return "code";
  if (mode === "brainstorm" || /\b(brainstorm|ideas? for|give me ideas|suggest (some )?ideas)\b/.test(t)) return "brainstorm";
  if (/^(tell me more|go on|continue|expand|more detail|why|how so)\b/.test(t)) return "follow-up";
  if (/\b(shorter|make it short|in one (line|sentence))\b/.test(t)) return "shorten-last";
  return "chat";
}

export function looksLikeCode(text = "") {
  const t = String(text);
  const signals = [
    /\b(function|const|let|var|return|class|import|export|def|print|console\.log|if\s*\(|for\s*\(|while\s*\(|=>|async|await)\b/,
    /[{};]\s*$/m,
    /^\s{2,}\S+/m,
  ];
  return signals.filter((re) => re.test(t)).length >= 2 || /```/.test(t);
}

export function looksLikeMath(text = "") {
  const t = cleanText(text).toLowerCase().replace(/^(what is|calculate|compute|solve|how much is)\s+/, "").replace(/\?$/, "").trim();
  if (!/\d/.test(t)) return false;
  if (/^[\d\s+\-*/().%^x×÷]+$/.test(t) && /[+\-*/%^x×÷]/.test(t)) return true;
  if (/\d+\s*(percent|%)\s+of\s+\d+/.test(t)) return true;
  if (/\bsquare root of \d+/.test(t)) return true;
  return false;
}

/* ----------------------------- summarisation ---------------------------- */

/**
 * Extractive summary: score sentences by normalised content-word frequency,
 * with a small bonus for early sentences, then restore original order.
 */
export function summariseText(text = "", maxSentences = 3) {
  const body = stripLeading(text, [/^(summari[sz]e|tl;?dr|shorten)( this)?[:\s]*/i]);
  const sentences = splitSentences(body);
  if (sentences.length === 0) {
    return { summary: "", sentences: [], originalCount: 0, wordCount: 0 };
  }
  const wordCount = cleanText(body).split(/\s+/).filter(Boolean).length;
  if (sentences.length <= maxSentences) {
    return { summary: sentences.join(" "), sentences, originalCount: sentences.length, wordCount };
  }
  const freq = new Map();
  for (const word of body.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || []) {
    if (!STOP_WORDS.has(word)) freq.set(word, (freq.get(word) || 0) + 1);
  }
  const scored = sentences.map((sentence, index) => {
    const words = sentence.toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
    const content = words.filter((w) => !STOP_WORDS.has(w));
    const raw = content.reduce((sum, w) => sum + (freq.get(w) || 0), 0);
    const score = raw / Math.max(4, Math.sqrt(words.length)) + (index === 0 ? 1.5 : index === 1 ? 0.5 : 0);
    return { sentence, index, score };
  });
  const chosen = [...scored].sort((a, b) => b.score - a.score).slice(0, maxSentences).sort((a, b) => a.index - b.index);
  return {
    summary: chosen.map((c) => c.sentence).join(" "),
    sentences: chosen.map((c) => c.sentence),
    originalCount: sentences.length,
    wordCount,
  };
}

/* -------------------------------- planning ------------------------------ */

const PLAN_TEMPLATES = [
  {
    match: /\b(study|learn|exam|revision|course|python|javascript|programming|language|maths?|science)\b/i,
    phases: [
      ["Define the target", "Write the exact outcome and deadline, then list the topics or skills it requires."],
      ["Build foundations", "Work through core concepts in short daily sessions; take notes in your own words."],
      ["Practise actively", "Do exercises, past questions, or small projects. Recall beats re-reading."],
      ["Review and test", "Use spaced repetition and timed practice; log every mistake and revisit it."],
      ["Final check", "Simulate real conditions, fix the weakest areas, and rest before the deadline."],
    ],
  },
  {
    match: /\b(trip|travel|holiday|vacation|visit|flight|itinerary)\b/i,
    phases: [
      ["Set budget and dates", "Fix your total budget, travel dates, and must-see places before booking anything."],
      ["Book the big pieces", "Compare transport and stays, check cancellation terms, then book the essentials."],
      ["Plan each day loosely", "Group sights by area, leave buffer time, and keep one flexible half-day."],
      ["Prepare documents and money", "Check passport/visa rules, insurance, payment cards, and offline maps."],
      ["Pack and confirm", "Pack light, confirm bookings, and save copies of key documents offline."],
    ],
  },
  {
    match: /\b(app|website|software|project|build|portfolio|startup|business|product)\b/i,
    phases: [
      ["Define the problem", "Name the user, the problem, and the smallest version that would be genuinely useful."],
      ["Sketch and scope", "List must-have features, cut everything else, and sketch the main screens or flow."],
      ["Build a first version", "Ship the core end-to-end, even if rough. Small, working beats large, unfinished."],
      ["Test with real users", "Watch a few people use it, note where they hesitate, and fix the top issues."],
      ["Polish and launch", "Add tests, a clear README, accessibility checks, then share it and gather feedback."],
    ],
  },
  {
    match: /\b(fitness|run|gym|health|weight|exercise|marathon)\b/i,
    phases: [
      ["Baseline and goal", "Record where you are now and set a specific, measurable, realistic target."],
      ["Weekly routine", "Schedule sessions you can actually keep; consistency matters more than intensity."],
      ["Progress gradually", "Increase load or distance a little each week and track every session."],
      ["Recover well", "Prioritise sleep, protein, hydration, and rest days to avoid injury."],
      ["Review monthly", "Compare against your baseline, adjust the plan, and set the next milestone."],
    ],
  },
];

const GENERIC_PHASES = [
  ["Clarify the outcome", "Write down what done looks like, why it matters, and any deadline or constraint."],
  ["Break it down", "Split the goal into small tasks that each take under an hour where possible."],
  ["Start with the first step", "Do the smallest useful action today to build momentum."],
  ["Review weekly", "Check progress, remove blockers, and re-order the remaining tasks."],
  ["Finish and reflect", "Complete the final checks, share the result, and note what you learned."],
];

export function generatePlan(topicInput = "") {
  const topic = stripLeading(topicInput, [
    /^(please\s+)?(make|create|give me|build|write)\s+(a\s+|an\s+)?(plan|roadmap|schedule|checklist)\s*(for|to)?\s*/i,
    /^plan\s+(for|to)\s*/i,
    /^how (do|can) i\s+/i,
  ]) || "your goal";
  const template = PLAN_TEMPLATES.find((t) => t.match.test(topic));
  const phases = template ? template.phases : GENERIC_PHASES;
  const steps = phases.map(([title, detail], i) => ({
    step: i + 1,
    title,
    detail,
  }));
  const text = [
    `Here is a practical plan for **${topic}**:`,
    "",
    ...steps.map((s) => `${s.step}. **${s.title}** — ${s.detail}`),
    "",
    "Tip: put step 1 in your calendar today. A plan you start beats a perfect plan you postpone.",
  ].join("\n");
  return { topic, steps, text };
}

/* ----------------------------- code explanation ------------------------- */

const CODE_FEATURES = [
  [/\b(async|await|Promise|\.then\()\b/, "Asynchronous code: it waits for operations (such as network or file work) without blocking everything else."],
  [/\b(class|extends|constructor)\b/, "Defines a class — a blueprint for creating objects with shared data and behaviour."],
  [/\b(function|def\s+\w+|=>)\b/, "Defines a function: a reusable block that can take inputs and return a result."],
  [/\b(for|while)\b/, "Contains a loop, so a block of code runs repeatedly until a condition is met."],
  [/\b(if|else|elif|switch|case)\b/, "Uses conditional branching: different paths run depending on whether conditions are true."],
  [/\b(const|let|var)\b/, "Declares variables. `const` values are not reassigned; `let` values can change."],
  [/\b(return)\b/, "Returns a value to whoever called the function, ending that function call."],
  [/\b(import|require\(|from\s+\w+\s+import)\b/, "Imports code from another module or library instead of rewriting it."],
  [/\b(console\.log|print\(|System\.out)\b/, "Prints output, usually for debugging or showing a result to the user."],
  [/\b(try|catch|except|finally)\b/, "Handles errors gracefully instead of crashing when something goes wrong."],
  [/\b(map|filter|reduce|forEach)\s*\(/, "Transforms a list/array with a higher-order method rather than a manual loop."],
  [/\b(addEventListener|onclick|querySelector|getElementById)\b/, "Interacts with the web page (DOM), such as responding to clicks or reading elements."],
  [/\bfetch\(|axios|requests\./, "Makes a network request, typically to load data from an API."],
];

export function explainCode(codeInput = "") {
  const code = String(codeInput).replace(/```[a-z]*\n?/gi, "").replace(/```/g, "").trim();
  const stripped = stripLeading(code, [/^(explain|what does)( this)?( code| function| snippet)?[:\s]*/i]);
  const body = stripped.length > 10 ? stripped : code;
  const lines = body.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { text: "Paste some code and I will walk through what it does, line by line in plain English.", features: [], lineCount: 0 };
  }
  const features = CODE_FEATURES.filter(([re]) => re.test(body)).map(([, note]) => note);
  const language = /\bdef\s+\w+\(|print\(|elif\b/.test(body)
    ? "Python"
    : /\b(const|let|function|=>|console\.log)\b/.test(body)
      ? "JavaScript"
      : /\b(public\s+static|System\.out)\b/.test(body)
        ? "Java"
        : "code";
  const fnNames = [...body.matchAll(/(?:function|def)\s+([A-Za-z_]\w*)|(?:const|let)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s*)?\(/g)]
    .map((m) => m[1] || m[2])
    .filter(Boolean);
  const parts = [
    `This looks like **${language}** (${lines.length} non-empty line${lines.length === 1 ? "" : "s"}).`,
    "",
  ];
  if (fnNames.length) parts.push(`It defines: ${fnNames.map((n) => `\`${n}\``).join(", ")}.`, "");
  if (features.length) {
    parts.push("**What is happening:**", ...features.map((f) => `- ${f}`), "");
  } else {
    parts.push("It appears to be a short sequence of statements executed top to bottom.", "");
  }
  parts.push(
    "**How to read it:** start at the top, track how each variable changes, and follow the order functions are called — not just the order they are defined.",
    "",
    "_Note: this is a heuristic explanation from the local demo engine. For exact behaviour, run the code and check it against its tests._"
  );
  return { text: parts.join("\n"), features, lineCount: lines.length, language };
}

/* ------------------------------ brainstorm ------------------------------ */

export function brainstorm(topicInput = "") {
  const topic = stripLeading(topicInput, [
    /^(please\s+)?brainstorm\s*(ideas\s*)?(for|about)?\s*/i,
    /^(give me|suggest)\s+(some\s+)?ideas\s*(for|about)?\s*/i,
    /^ideas\s+(for|about)\s*/i,
  ]) || "your idea";
  const label = topic.replace(/\.$/, "");
  const ideas = [
    { title: "Start with the audience", detail: `List the three people who would care most about ${label}, and what each of them needs.` },
    { title: "The smallest useful version", detail: `What is the tiniest version of ${label} you could finish this week and show someone?` },
    { title: "Borrow from another field", detail: `How would a chef, a teacher, or a game designer approach ${label}? Steal one idea from each.` },
    { title: "Remove, do not add", detail: `What could you take away from ${label} to make it clearer, cheaper, or faster?` },
    { title: "Make it a series", detail: `Turn ${label} into a repeatable format: part 1, part 2, part 3 — momentum beats a one-off.` },
    { title: "Add a constraint", detail: `Try ${label} with one hard limit: one hour, no budget, or only tools you already own.` },
    { title: "Teach it", detail: `Explain ${label} to a beginner in five sentences. The gaps you find are your next ideas.` },
    { title: "Combine two things", detail: `Pair ${label} with something you already enjoy. Unusual combinations are memorable.` },
  ];
  const text = [
    `Here are ideas for **${label}**:`,
    "",
    ...ideas.map((idea, i) => `${i + 1}. **${idea.title}** — ${idea.detail}`),
    "",
    "Want me to turn one of these into a step-by-step plan? Switch to Plan mode and name the idea.",
  ].join("\n");
  return { topic: label, ideas, text };
}

/* --------------------------------- maths -------------------------------- */

/** Safe arithmetic evaluator (tokeniser + recursive descent, no eval). */
export function evaluateMath(input = "") {
  let expr = cleanText(input).toLowerCase()
    .replace(/^(what is|calculate|compute|solve|how much is)\s+/, "")
    .replace(/\?$/, "")
    .replace(/×|x(?=\s*\d|\s*\()/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, "")
    .trim();

  const percent = expr.match(/^(-?[\d.]+)\s*(?:percent|%)\s+of\s+(-?[\d.]+)$/);
  if (percent) {
    const value = (Number(percent[1]) / 100) * Number(percent[2]);
    return { ok: true, expression: expr, value: round(value) };
  }
  const sqrt = expr.match(/^square root of (-?[\d.]+)$/);
  if (sqrt) {
    const n = Number(sqrt[1]);
    if (n < 0) return { ok: false, error: "Square roots of negative numbers are not real numbers." };
    return { ok: true, expression: expr, value: round(Math.sqrt(n)) };
  }
  if (!/^[\d\s+\-*/().%^]+$/.test(expr) || !/\d/.test(expr)) {
    return { ok: false, error: "I could not read that as a maths expression. Try something like `12 * (3 + 4)`." };
  }
  const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/().%^]/g) || [];
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpression() {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = next();
      const rhs = parseTerm();
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }
  function parseTerm() {
    let value = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = next();
      const rhs = parsePower();
      if ((op === "/" || op === "%") && rhs === 0) throw new Error("Division by zero is undefined.");
      value = op === "*" ? value * rhs : op === "/" ? value / rhs : value % rhs;
    }
    return value;
  }
  function parsePower() {
    const base = parseUnary();
    if (peek() === "^") {
      next();
      return base ** parsePower(); // right-associative
    }
    return base;
  }
  function parseUnary() {
    if (peek() === "-") { next(); return -parseUnary(); }
    if (peek() === "+") { next(); return parseUnary(); }
    return parseAtom();
  }
  function parseAtom() {
    const token = next();
    if (token === "(") {
      const value = parseExpression();
      if (next() !== ")") throw new Error("Missing closing bracket.");
      return value;
    }
    const value = Number(token);
    if (Number.isNaN(value)) throw new Error("Unexpected token in expression.");
    return value;
  }

  try {
    const value = parseExpression();
    if (pos !== tokens.length) throw new Error("I could not read the whole expression.");
    if (!Number.isFinite(value)) throw new Error("That result is not a finite number.");
    return { ok: true, expression: expr, value: round(value) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function round(value) {
  return Math.round(value * 1e10) / 1e10;
}

/* --------------------------------- units -------------------------------- */

const UNIT_TABLE = {
  km: { base: "m", factor: 1000, label: "kilometres" },
  kilometre: { base: "m", factor: 1000, label: "kilometres" },
  kilometres: { base: "m", factor: 1000, label: "kilometres" },
  mile: { base: "m", factor: 1609.344, label: "miles" },
  miles: { base: "m", factor: 1609.344, label: "miles" },
  m: { base: "m", factor: 1, label: "metres" },
  metre: { base: "m", factor: 1, label: "metres" },
  metres: { base: "m", factor: 1, label: "metres" },
  meter: { base: "m", factor: 1, label: "metres" },
  meters: { base: "m", factor: 1, label: "metres" },
  feet: { base: "m", factor: 0.3048, label: "feet" },
  ft: { base: "m", factor: 0.3048, label: "feet" },
  inch: { base: "m", factor: 0.0254, label: "inches" },
  inches: { base: "m", factor: 0.0254, label: "inches" },
  kg: { base: "kg", factor: 1, label: "kilograms" },
  kilogram: { base: "kg", factor: 1, label: "kilograms" },
  kilograms: { base: "kg", factor: 1, label: "kilograms" },
  lb: { base: "kg", factor: 0.45359237, label: "pounds" },
  lbs: { base: "kg", factor: 0.45359237, label: "pounds" },
  pound: { base: "kg", factor: 0.45359237, label: "pounds" },
  pounds: { base: "kg", factor: 0.45359237, label: "pounds" },
  litre: { base: "l", factor: 1, label: "litres" },
  litres: { base: "l", factor: 1, label: "litres" },
  liter: { base: "l", factor: 1, label: "litres" },
  liters: { base: "l", factor: 1, label: "litres" },
  gallon: { base: "l", factor: 4.54609, label: "imperial gallons" },
  gallons: { base: "l", factor: 4.54609, label: "imperial gallons" },
};

export function convertUnits(value, from, to) {
  const f = String(from || "").toLowerCase();
  const t = String(to || "").toLowerCase();
  if (f.startsWith("celsius") || f === "c") {
    if (t.startsWith("fahrenheit") || t === "f") return { ok: true, value: round(value * 9 / 5 + 32), fromLabel: "°C", toLabel: "°F" };
  }
  if (f.startsWith("fahrenheit") || f === "f") {
    if (t.startsWith("celsius") || t === "c") return { ok: true, value: round((value - 32) * 5 / 9), fromLabel: "°F", toLabel: "°C" };
  }
  const fromUnit = UNIT_TABLE[f];
  const toUnit = UNIT_TABLE[t];
  if (!fromUnit || !toUnit) return { ok: false, error: "I do not know one of those units yet. Try km/miles, kg/pounds, metres/feet, litres/gallons, or Celsius/Fahrenheit." };
  if (fromUnit.base !== toUnit.base) return { ok: false, error: `Those units measure different things (${fromUnit.label} vs ${toUnit.label}), so they cannot be converted.` };
  return { ok: true, value: round((value * fromUnit.factor) / toUnit.factor), fromLabel: fromUnit.label, toLabel: toUnit.label };
}

export function parseUnitRequest(text = "") {
  const m = cleanText(text).toLowerCase().match(
    /(?:convert\s+)?(-?[\d.]+)\s*(?:degrees?\s*)?(km|kilometres?|miles?|metres?|meters?|feet|ft|inches|kg|kilograms?|lbs?|pounds?|litres?|liters?|gallons?|celsius|fahrenheit)\s+(?:to|in)\s+(?:degrees?\s*)?(km|kilometres?|miles?|metres?|meters?|feet|ft|inches|kg|kilograms?|lbs?|pounds?|litres?|liters?|gallons?|celsius|fahrenheit)/
  );
  if (!m) return null;
  return { value: Number(m[1]), from: m[2], to: m[3] };
}

/* --------------------------------- dates -------------------------------- */

export function daysBetween(startISO, endISO) {
  const start = new Date(`${startISO}T00:00:00Z`);
  const end = new Date(`${endISO}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / 86400000);
}

export function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date)) return null;
  date.setUTCDate(date.getUTCDate() + Number(days));
  return date.toISOString().slice(0, 10);
}

function dateHelper(text, now = new Date()) {
  const t = cleanText(text).toLowerCase();
  const isoDates = t.match(/\d{4}-\d{2}-\d{2}/g) || [];
  if (isoDates.length >= 2 && /between|from|until/.test(t)) {
    const days = daysBetween(isoDates[0], isoDates[1]);
    if (days !== null) return `There are **${Math.abs(days)} days** between ${isoDates[0]} and ${isoDates[1]}${days < 0 ? " (the second date is earlier)" : ""}.`;
  }
  const addMatch = t.match(/(?:add\s+(\d+)\s+days?\s+(?:to\s+)?(\d{4}-\d{2}-\d{2})|(\d{4}-\d{2}-\d{2})\s+(?:plus|\+)\s+(\d+)\s+days?|date in (\d+) days?)/);
  if (addMatch) {
    const days = Number(addMatch[1] || addMatch[4] || addMatch[5]);
    const base = addMatch[2] || addMatch[3] || now.toISOString().slice(0, 10);
    const result = addDays(base, days);
    if (result) return `${days} days after ${base} is **${result}**.`;
  }
  if (/what day|today/.test(t)) {
    const formatted = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return `Today is **${formatted}** (based on your device clock).`;
  }
  return "Try a date question like `days between 2026-01-01 and 2026-12-31`, `add 30 days to 2026-01-01`, or `what day is it today?`.";
}

/* ----------------------------- main responder --------------------------- */

const HELP_TEXT = [
  "Here is what this local demo can genuinely do:",
  "",
  "- **Summarise** — paste a paragraph and get an extractive summary (key sentences, in order).",
  "- **Plan** — turn a goal into a five-step structured plan.",
  "- **Explain Code** — paste a snippet for a plain-English walkthrough.",
  "- **Brainstorm** — get eight structured idea angles for any topic.",
  "- **Helpers** — maths (`12 * (3 + 4)`, `15 percent of 240`), units (`convert 10 km to miles`), and dates (`days between 2026-01-01 and 2026-06-01`).",
  "- **Memory** — tell me your name or what you are learning, then ask me about it later in this session.",
  "",
  "_I am a local demo engine, not a real LLM, so I do not have general world knowledge. Connect a secure backend (see Settings) for real model answers._",
].join("\n");

export function generateResponse(input = "", context = {}) {
  const mode = MODES.includes(context.mode) ? context.mode : "chat";
  const history = Array.isArray(context.history) ? context.history : [];
  const previousMemory = context.memory || createMemory();
  const memory = updateMemory(previousMemory, input);
  const intent = detectIntent(input, mode);
  memory.lastIntent = intent;
  const name = memory.name;
  const greetName = name ? `, ${name.split(" ")[0]}` : "";
  let text;

  switch (intent) {
    case "empty":
      text = "Type a message, or pick a suggested prompt to get started.";
      break;
    case "greeting":
      text = name
        ? `Hello again${greetName}. What would you like to work on — a summary, a plan, some code, or ideas?`
        : "Hello! I am Novara, a local demo assistant. Tell me your name if you like, or pick a tool on the left: Summarise, Plan, Explain Code, or Brainstorm.";
      break;
    case "thanks":
      text = `You are welcome${greetName}. Anything else you would like to summarise, plan, explain, or brainstorm?`;
      break;
    case "identity":
      text = "I am **Novara AI**, a browser demo with a local rule-based engine — **not a real LLM**. My replies are generated on your device with heuristics for summarising, planning, code explanation, brainstorming, maths, units, and dates. To get real model answers, connect a secure backend in Settings; never put an API key directly in browser code.";
      break;
    case "help":
      text = HELP_TEXT;
      break;
    case "recall-name":
      text = name
        ? `Your name is **${name}** — you told me earlier in this session. I only remember it until you clear the chat or close the page.`
        : "You have not told me your name yet in this session. Try: \"My name is Alex.\"";
      break;
    case "recall-topic":
      text = memory.topic
        ? `Earlier you mentioned: **${memory.topic}**. Want a plan for it? Switch to Plan mode and ask me to plan it.`
        : "You have not told me a topic or goal yet. Try: \"I am learning Python\" or \"My goal is to build a portfolio.\"";
      break;
    case "math": {
      const result = evaluateMath(input);
      text = result.ok ? `\`${result.expression}\` = **${result.value}**` : result.error;
      break;
    }
    case "unit": {
      const parsed = parseUnitRequest(input);
      if (!parsed) {
        text = "Try a conversion like `convert 10 km to miles` or `convert 20 celsius to fahrenheit`.";
      } else {
        const result = convertUnits(parsed.value, parsed.from, parsed.to);
        text = result.ok
          ? `**${parsed.value} ${result.fromLabel}** = **${result.value} ${result.toLabel}**`
          : result.error;
      }
      break;
    }
    case "date":
      text = dateHelper(input, context.now instanceof Date ? context.now : new Date());
      break;
    case "summarise": {
      const result = summariseText(input, 3);
      if (!result.summary) {
        text = "Paste the text you want summarised (a paragraph or more works best) and I will extract its key sentences.";
      } else if (result.originalCount <= 3) {
        text = `That text is already short (${result.originalCount} sentence${result.originalCount === 1 ? "" : "s"}), so here it is as-is:\n\n${result.summary}\n\nPaste something longer for a real summary.`;
      } else {
        text = `**Summary** (${result.sentences.length} of ${result.originalCount} sentences, from ${result.wordCount} words):\n\n${result.summary}`;
      }
      break;
    }
    case "plan": {
      const topicText = cleanText(input).length < 8 && memory.topic ? memory.topic : input;
      text = generatePlan(topicText).text;
      break;
    }
    case "code":
      text = explainCode(input).text;
      break;
    case "brainstorm": {
      const topicText = cleanText(input).length < 8 && memory.topic ? memory.topic : input;
      text = brainstorm(topicText).text;
      break;
    }
    case "follow-up": {
      const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
      text = lastAssistant
        ? `To go deeper, pick a direction: ask me to **plan** it step by step, **brainstorm** alternatives, or paste related text to **summarise**.${memory.topic ? ` We were talking about **${memory.topic}**.` : ""}`
        : "Tell me a topic first — for example, \"I am learning JavaScript\" — then I can help you plan or brainstorm around it.";
      break;
    }
    case "shorten-last": {
      const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
      if (!lastAssistant) {
        text = "There is nothing to shorten yet. Ask me something first.";
      } else {
        const result = summariseText(lastAssistant.content.replace(/[*_`#>-]/g, " "), 1);
        text = result.summary ? `In short: ${result.summary}` : "In short: see my previous message.";
      }
      break;
    }
    default: {
      // General chat: acknowledge memory, then route to a useful tool.
      const justLearnedName = name && previousMemory.name !== name;
      const justLearnedTopic = memory.topic && previousMemory.topic !== memory.topic;
      if (justLearnedName && justLearnedTopic) {
        text = `Nice to meet you, **${name}**. I will remember for this session that you are focused on **${memory.topic}**. Want a plan for it, or ideas to get started?`;
      } else if (justLearnedName) {
        text = `Nice to meet you, **${name}**. I will remember that for this session. What are you working on at the moment?`;
      } else if (justLearnedTopic) {
        text = `Got it${greetName} — noted for this session: **${memory.topic}**. I can make a step-by-step plan, brainstorm ideas, or summarise material about it. Which would help most?`;
      } else if (/\?$/.test(cleanText(input))) {
        text = `Good question${greetName}. As a local demo engine (not a real LLM) I cannot answer open-ended questions from world knowledge, but I can help if you reframe it: ask me to **plan** it, **brainstorm** options, **summarise** text about it, or try a maths, unit, or date helper. For real model answers, connect a secure backend in Settings.`;
      } else {
        text = `Noted${greetName}. I am a local demo engine, so my strengths are structured tasks: summarising text, building plans, explaining code, brainstorming, and maths/unit/date helpers. Try one of the suggested prompts, or type **help**.`;
      }
    }
  }

  return { text, intent, mode, memory };
}
