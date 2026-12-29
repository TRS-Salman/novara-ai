import { test } from "node:test";
import assert from "node:assert/strict";

import {
  addDays,
  brainstorm,
  convertUnits,
  createMemory,
  daysBetween,
  detectIntent,
  evaluateMath,
  explainCode,
  extractName,
  generatePlan,
  generateResponse,
  summariseText,
  updateMemory,
} from "../src/agent.js";

const ARTICLE = [
  "Regular exercise improves heart health for people of all ages.",
  "Studies show that adults who walk briskly for thirty minutes a day have lower blood pressure and stronger hearts.",
  "Exercise also improves mood, sleep quality, and concentration at work.",
  "Doctors recommend at least 150 minutes of moderate exercise each week for heart health.",
  "Even small amounts of exercise are better than none, and consistency matters more than intensity.",
  "The weather in spring can be unpredictable for outdoor exercise.",
].join(" ");

test("summariseText extracts key sentences in original order", () => {
  const result = summariseText(ARTICLE, 3);
  assert.equal(result.originalCount, 6);
  assert.equal(result.sentences.length, 3);
  assert.match(result.summary, /exercise/i);
  // Chosen sentences must appear in the same order as in the source.
  const positions = result.sentences.map((s) => ARTICLE.indexOf(s));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test("summariseText handles short and empty input", () => {
  assert.equal(summariseText("").summary, "");
  const short = summariseText("One sentence only.", 3);
  assert.equal(short.summary, "One sentence only.");
  assert.equal(short.originalCount, 1);
});

test("detectIntent recognises tools and helpers", () => {
  assert.equal(detectIntent("Hello there"), "greeting");
  assert.equal(detectIntent("Summarise this long article for me"), "summarise");
  assert.equal(detectIntent("Make a plan to learn Python"), "plan");
  assert.equal(detectIntent("Brainstorm ideas for a gift"), "brainstorm");
  assert.equal(detectIntent("What is 12 * (3 + 4)?"), "math");
  assert.equal(detectIntent("Convert 10 km to miles"), "unit");
  assert.equal(detectIntent("How many days between 2026-01-01 and 2026-02-01?"), "date");
  assert.equal(detectIntent("What is my name?"), "recall-name");
  assert.equal(detectIntent("anything", "code"), "code");
  assert.equal(detectIntent("anything", "summarise"), "summarise");
});

test("generatePlan returns five structured steps with the topic", () => {
  const plan = generatePlan("Make a plan to learn Python");
  assert.match(plan.topic, /learn Python/i);
  assert.equal(plan.steps.length, 5);
  assert.match(plan.text, /1\. \*\*/);
  assert.match(plan.text, /5\. \*\*/);
  // Topic-specific template (study) is selected.
  assert.match(plan.text, /foundations/i);
});

test("generatePlan falls back to generic phases", () => {
  const plan = generatePlan("organise my garage");
  assert.equal(plan.steps.length, 5);
  assert.match(plan.text, /Clarify the outcome/);
});

test("explainCode identifies language, functions, and features", () => {
  const result = explainCode(
    "function add(a, b) { return a + b; }\nconsole.log(add(2, 3));"
  );
  assert.equal(result.language, "JavaScript");
  assert.match(result.text, /`add`/);
  assert.match(result.text, /Returns a value/);
  assert.ok(result.features.length >= 2);
  assert.equal(explainCode("").lineCount, 0);
});

test("brainstorm returns eight ideas for the topic", () => {
  const result = brainstorm("Brainstorm ideas for a final-year project");
  assert.equal(result.ideas.length, 8);
  assert.match(result.text, /final-year project/i);
});

test("memory remembers name and topic across turns", () => {
  let memory = createMemory();
  let reply = generateResponse("My name is Alex and I am learning JavaScript", { memory });
  memory = reply.memory;
  assert.equal(memory.name, "Alex");
  assert.match(memory.topic, /JavaScript/i);
  assert.match(reply.text, /Alex/);

  reply = generateResponse("What is my name?", { memory });
  assert.match(reply.text, /Alex/);
  assert.equal(reply.intent, "recall-name");

  reply = generateResponse("What am I learning?", { memory: reply.memory });
  assert.match(reply.text, /JavaScript/i);
});

test("memory does not invent a name", () => {
  const reply = generateResponse("What is my name?", { memory: createMemory() });
  assert.match(reply.text, /not told me your name/i);
  assert.equal(extractName("I am happy today"), null);
  const updated = updateMemory(createMemory(), "Call me Sam");
  assert.equal(updated.name, "Sam");
});

test("evaluateMath is safe and correct", () => {
  assert.equal(evaluateMath("12 * (3 + 4)").value, 84);
  assert.equal(evaluateMath("What is 15 percent of 240?").value, 36);
  assert.equal(evaluateMath("2 ^ 10").value, 1024);
  assert.equal(evaluateMath("square root of 144").value, 12);
  assert.equal(evaluateMath("10 / 0").ok, false);
  assert.equal(evaluateMath("hello world").ok, false);
  // No eval: injected code is rejected, not executed.
  assert.equal(evaluateMath("process.exit(1)").ok, false);
});

test("convertUnits converts within a dimension and rejects mismatches", () => {
  const miles = convertUnits(10, "km", "miles");
  assert.equal(miles.ok, true);
  assert.ok(Math.abs(miles.value - 6.21371192) < 0.0001);
  assert.equal(convertUnits(20, "celsius", "fahrenheit").value, 68);
  assert.equal(convertUnits(5, "kg", "miles").ok, false);
  assert.equal(convertUnits(5, "furlongs", "miles").ok, false);
});

test("date helpers compute differences and offsets", () => {
  assert.equal(daysBetween("2026-01-01", "2026-01-31"), 30);
  assert.equal(addDays("2026-01-01", 30), "2026-01-31");
  const reply = generateResponse("Days between 2026-01-01 and 2026-12-31");
  assert.match(reply.text, /364 days/);
});

test("identity answer is honest about being a local demo", () => {
  const reply = generateResponse("Are you a real AI?");
  assert.match(reply.text, /not a real LLM/i);
  assert.match(reply.text, /local/i);
});

test("follow-up and shorten use conversation history", () => {
  const history = [
    { role: "user", content: "Make a plan to learn Python" },
    { role: "assistant", content: "First define the target. Then build foundations. Then practise daily." },
  ];
  const shorter = generateResponse("Make it shorter", { history });
  assert.match(shorter.text, /In short:/);
  const more = generateResponse("Tell me more", { history });
  assert.match(more.text, /plan|brainstorm|summarise/i);
});
