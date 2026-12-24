const test = require("node:test");
const assert = require("node:assert/strict");

const { parseCommand } = require("../src/commands");
const { romanize } = require("../src/hinglish");
const { classifyRisk, needsApproval, validateAiAction } = require("../src/guard");
const { extractJson } = require("../src/ai");
const { createContextMemory } = require("../src/context-memory");
const { compareVersions, checkForUpdates } = require("../src/updates");
const { createDoubleSpaceDetector } = require("../src/double-space");
const { buildGeminiLiveUrl, buildSetupPayload, buildAudioChunkPayload } = require("../src/realtime");
const { providerIds, listPublicProviders, validateApiKeyFormat } = require("../src/providers");
const { getPlatformController } = require("../src/platforms");
const { findBestControl } = require("../src/accessibility");
const { extractTextFromImage } = require("../src/ocr");
const { createTaskPlan } = require("../src/task-plan");
const { createLoopGuard, redactSensitive } = require("../src/evidence");
const { understandIntent } = require("../src/brain");
const { parseReminder, createReminderManager } = require("../src/reminders");
const {
  createRevisionGuard,
  isActionAllowedInGuideMode,
  normalizeExcludedApps,
  isExcludedWindow,
  pacingDelayMs,
} = require("../src/session-policy");

test("local Hinglish commands parse correctly", () => {
  assert.deepEqual(parseCommand("Notepad kholo")[0].type, "open_app");
  assert.equal(parseCommand("Chrome kholo")[0].app, "chrome");
  assert.equal(parseCommand("Hey SkyMate, neeche scroll karo")[0].direction, "down");
  assert.equal(parseCommand("Screenshot lo")[0].type, "screenshot");
  assert.equal(parseCommand("Desktop dikhao")[0].type, "show_desktop");
  assert.equal(parseCommand("YouTube kholo")[0].url, "https://www.youtube.com/");
  assert.match(
    parseCommand("YouTube pe lofi music search karo")[0].url,
    /youtube\.com\/results\?search_query=lofi%20music/
  );
  assert.match(
    parseCommand("Google pe nodejs tutorials search karo")[0].url,
    /google\.com\/search\?q=nodejs%20tutorials/
  );
});

test("Roman Urdu commands parse correctly", () => {
  assert.equal(parseCommand("Chrome khol dein")[0].app, "chrome");
  assert.equal(parseCommand("yaar zara chrome khol")[0].app, "chrome");
  assert.equal(parseCommand("bhai notepad open kar do")[0].app, "notepad");
  assert.equal(parseCommand("salam")[0].type, "done");
  assert.equal(parseCommand("awaz barhao")[0].keys, "{VOLUME_UP}");
  assert.equal(parseCommand("awaz kam karo")[0].keys, "{VOLUME_DOWN}");
  assert.equal(parseCommand("awaz band karo")[0].keys, "{VOLUME_MUTE}");
  assert.equal(parseCommand("neeche kar dein")[0].direction, "down");
  assert.equal(parseCommand("tasveer lo")[0].type, "screenshot");
  assert.equal(parseCommand("likh dein Assalam o Alaikum")[0].text, "Assalam o Alaikum");
});

test("window arrangement commands parse correctly", () => {
  const sbs = parseCommand("Chrome aur Notepad side by side laga do");
  assert.equal(sbs.length, 1);
  assert.equal(sbs[0].type, "arrange_window");
  assert.equal(sbs[0].op, "side_by_side");
  assert.equal(sbs[0].target, "chrome");
  assert.equal(sbs[0].secondTarget, "notepad");

  assert.equal(parseCommand("Chrome ko left side mein laga do")[0].op, "left");
  assert.equal(parseCommand("Notepad right side")[0].op, "right");
  assert.equal(parseCommand("Chrome minimize karo")[0].op, "minimize");
  assert.equal(parseCommand("Notepad maximize karo")[0].op, "maximize");
  assert.equal(parseCommand("Chrome band karo")[0].op, "close");
});

test("chained commands split cleanly", () => {
  const actions = parseCommand("Notepad kholo aur likho Meeting at 10");
  assert.equal(actions.length, 2);
  assert.equal(actions[0].type, "open_app");
  assert.equal(actions[1].type, "type_text");
  assert.equal(actions[1].text, "Meeting at 10");
});

test("unknown commands return null so AI handles them", () => {
  assert.equal(parseCommand("Click the blue Sign In button on screen"), null);
});

test("Devanagari text romanizes to Hinglish", () => {
  assert.equal(romanize("ठीक है, क्रोम खोल दिया"), "theek hai, Chrome khol diya");
  assert.equal(romanize("Already Hinglish"), "Already Hinglish");
});

test("safety classifier catches risky actions", () => {
  assert.equal(classifyRisk({ type: "click", target: "Pay now" }), "pay");
  assert.equal(classifyRisk({ type: "click", target: "Delete file" }), "delete");
  assert.equal(classifyRisk({ type: "click", target: "Send message" }), "send");
  assert.equal(classifyRisk({ type: "open_app", app: "powershell" }), "run");

  assert.equal(needsApproval({ type: "click", target: "Pay now" }, "matters").ask, true);
  assert.equal(needsApproval({ type: "scroll", direction: "down" }, "matters").ask, false);
  assert.equal(needsApproval({ type: "scroll", direction: "down" }, "all").ask, true);
  assert.equal(needsApproval({ type: "click", target: "Pay now" }, "never").ask, false);
});

test("validateAiAction enforces safe shapes", () => {
  assert.equal(validateAiAction({ type: "click", x: 100, y: 200 }).valid, true);
  assert.equal(validateAiAction({ type: "click", x: "bad", y: 200 }).valid, false);
  assert.equal(validateAiAction({ type: "open_url", url: "https://example.com" }).valid, true);
  assert.equal(validateAiAction({ type: "open_url", url: "file:///C:/Windows" }).valid, false);
  assert.equal(validateAiAction({ type: "eval" }).valid, false);
});

test("extractJson handles fenced and raw JSON", () => {
  assert.deepEqual(extractJson('```json\n{"type":"done","reply":"ok"}\n```'), {
    type: "done",
    reply: "ok",
  });
  assert.deepEqual(extractJson('Here: {"type":"wait","ms":500}'), {
    type: "wait",
    ms: 500,
  });
});

test("context memory resolves follow-ups for sites and apps", () => {
  const mem = createContextMemory();
  mem.record({ command: "YouTube kholo", site: "youtube" });
  assert.equal(mem.resolveFollowUp("usme naat search karo"), "youtube pe naat search karo");

  mem.record({ command: "Chrome kholo", app: "chrome" });
  assert.equal(mem.resolveFollowUp("isko left side laga do"), "chrome left side laga do");
  assert.equal(mem.resolveFollowUp("isse minimize karo"), "chrome minimize karo");
  assert.equal(mem.size, 2);

  mem.clear();
  assert.equal(mem.size, 0);
});

test("numbered overlay commands parse correctly", () => {
  assert.equal(parseCommand("numbers dikhao")[0].type, "show_numbers");
  assert.equal(parseCommand("numbers band karo")[0].type, "hide_numbers");
  assert.equal(parseCommand("5 pe click karo")[0].type, "click_number");
  assert.equal(parseCommand("5 pe click karo")[0].number, 5);
  assert.equal(parseCommand("click 12")[0].number, 12);
});

test("update checker compares semver tags cleanly", async () => {
  assert.equal(compareVersions("v0.3.0", "0.2.0"), 1);
  assert.equal(compareVersions("0.2.0", "0.2.0"), 0);
  assert.equal(compareVersions("0.1.9", "0.2.0"), -1);

  const res = await checkForUpdates({
    currentVersion: "0.2.0",
    fetchFn: async () => ({
      ok: true,
      json: async () => ({
        tag_name: "v0.3.0",
        html_url: "https://github.com/ansari2951/skymate/releases/tag/v0.3.0",
        body: "New features",
      }),
    }),
  });
  assert.equal(res.updateAvailable, true);
  assert.equal(res.latestVersion, "0.3.0");
});

test("double-space detector triggers only within window", () => {
  let hits = 0;
  const det = createDoubleSpaceDetector({ windowMs: 350, onTrigger: () => hits++ });
  assert.equal(det.tap(1000), false);
  assert.equal(det.tap(1200), true);
  assert.equal(hits, 1);
  assert.equal(det.tap(2000), false);
  assert.equal(det.tap(2500), false);
  assert.equal(hits, 1);
});

test("realtime helper builds Gemini Live URL and payload", () => {
  const url = buildGeminiLiveUrl("test-key");
  assert.match(url, /wss:\/\/generativelanguage\.googleapis\.com/);
  assert.match(url, /key=test-key/);
  const payload = buildSetupPayload({ language: "roman_urdu" });
  assert.match(payload.setup.model, /^models\//);
  assert.match(payload.setup.systemInstruction.parts[0].text, /Roman Urdu/);
});

test("providers registry exposes 11 providers and validates key prefixes", () => {
  assert.ok(providerIds.length >= 11);
  const list = listPublicProviders();
  assert.equal(list.length, providerIds.length);
  assert.ok(providerIds.includes("gemini"));
  assert.ok(providerIds.includes("groq"));
  assert.ok(providerIds.includes("deepseek"));
  assert.ok(providerIds.includes("ollama"));
  assert.ok(providerIds.includes("custom"));

  assert.equal(validateApiKeyFormat("openrouter", "sk-or-123").ok, true);
  assert.equal(validateApiKeyFormat("openrouter", "bad-key").ok, false);
  assert.equal(validateApiKeyFormat("gemini", "sk-wrong").ok, false);
  assert.equal(validateApiKeyFormat("vercel", "vck_abc").ok, true);
});

test("platform adapter selector resolves Windows controller", () => {
  const win = getPlatformController("win32");
  assert.equal(typeof win.openApp, "function");
  assert.equal(typeof win.arrangeWindow, "function");
});

test("accessibility finder matches exact and partial button names", () => {
  const controls = [
    { name: "Cancel", role: "button", x: 100, y: 200 },
    { name: "Save Changes", role: "button", x: 250, y: 200 },
  ];
  assert.equal(findBestControl(controls, "cancel").x, 100);
  assert.equal(findBestControl(controls, "save").x, 250);
  assert.equal(findBestControl(controls, "missing"), null);
});

test("realtime audio payload and OCR module export cleanly", () => {
  const audioPayload = buildAudioChunkPayload("AAECAw==");
  assert.equal(audioPayload.realtimeInput.mediaChunks[0].data, "AAECAw==");
  assert.equal(audioPayload.realtimeInput.mediaChunks[0].mimeType, "audio/pcm;rate=16000");
  assert.equal(typeof extractTextFromImage, "function");
});

test("task planner tracks progress cleanly", () => {
  const plan = createTaskPlan("Study setup", ["Open Notepad", "Open YouTube"]);
  plan.mark(0, "done");
  const snap = plan.snapshot();
  assert.equal(snap.total, 2);
  assert.equal(snap.done, 1);
  assert.equal(snap.percent, 50);
  assert.equal(snap.steps[0].status, "done");
  assert.equal(snap.steps[1].status, "pending");
});

test("loop guard stops repeated stuck actions and redacts secrets", () => {
  const guard = createLoopGuard({ maxRepeats: 2 });
  const click = { type: "click", x: 102, y: 198, target: "Next" };
  assert.equal(guard.record(click).repeated, false);
  assert.equal(guard.record(click).repeated, false);
  assert.equal(guard.record(click).repeated, true);
  guard.reset();
  assert.equal(guard.record(click).repeated, false);

  assert.equal(redactSensitive("my key is sk-abcdefghijklmnop1234"), "my key is [REDACTED_KEY]");
  assert.equal(redactSensitive("card 4111111111111111"), "card [REDACTED_NUMBER]");
});

test("brain understands typos, slang, and messy Roman Urdu", () => {
  assert.equal(understandIntent("notepd open krdo")[0].app, "notepad");
  assert.equal(understandIntent("chrom khol dy yr")[0].app, "chrome");
  assert.equal(understandIntent("watsapp khol")[0].url, "https://web.whatsapp.com/");
  assert.match(understandIntent("yt pe lofi song lgao")[0].url, /youtube\.com\/results\?search_query=lofi%20song/);
  assert.match(understandIntent("google pr pakistan weather")[0].url, /google\.com\/search\?q=pakistan%20weather/);
  assert.equal(understandIntent("screnshot ly lo")[0].type, "screenshot");
  assert.equal(understandIntent("dsktop dikha")[0].type, "show_desktop");
  assert.equal(understandIntent("awz kam kr")[0].keys, "{VOLUME_DOWN}");
  assert.equal(understandIntent("chup krwa do")[0].keys, "{VOLUME_MUTE}");
  assert.equal(understandIntent("niche kr")[0].direction, "down");
  assert.equal(understandIntent("time kya hua")[0].type, "done");
  assert.equal(understandIntent("date batao")[0].type, "done");
  assert.equal(understandIntent("aoa")[0].type, "done");
  assert.equal(understandIntent("Click the blue Submit button on the webpage"), null);
});

test("reminders, folders, clipboard, system info, and chat intents parse cleanly", () => {
  const rem = parseReminder("10 minute baad chai ka yaad dila dena");
  assert.equal(rem.amount, 10);
  assert.equal(rem.unitLabel, "minute");
  assert.equal(rem.ms, 600000);
  assert.match(rem.message, /chai/i);

  const mgr = createReminderManager();
  mgr.schedule({ ms: 60000, message: "test" });
  assert.equal(mgr.count, 1);
  mgr.clearAll();
  assert.equal(mgr.count, 0);

  assert.equal(understandIntent("15 minute baad meeting yaad dila dena")[0].type, "set_reminder");
  assert.equal(understandIntent("battery kitni hai?")[0].type, "battery_status");
  assert.equal(understandIntent("wifi status batao")[0].type, "wifi_status");
  assert.equal(understandIntent("screen lock karo")[0].type, "lock_screen");
  assert.equal(understandIntent("Downloads kholo")[0].type, "open_folder");
  assert.equal(understandIntent("latest screenshot dikhao")[0].type, "latest_screenshot");
  assert.equal(understandIntent("clipboard padh ke sunao")[0].type, "clipboard_read");
  assert.equal(understandIntent("jo copy kiya hai summarize karo")[0].type, "clipboard_ai");
  assert.equal(understandIntent("email draft likh do")[0].type, "ai_chat");
});

test("session policy enforces revisions, guide-only, exclusions, and pacing", () => {
  const guard = createRevisionGuard();
  const r1 = guard.next();
  assert.equal(guard.isCurrent(r1), true);
  const r2 = guard.next();
  assert.equal(guard.isCurrent(r1), false);
  assert.equal(guard.isCurrent(r2), true);

  assert.equal(isActionAllowedInGuideMode({ type: "click" }), false);
  assert.equal(isActionAllowedInGuideMode({ type: "type_text" }), false);
  assert.equal(isActionAllowedInGuideMode({ type: "done" }), true);
  assert.equal(isActionAllowedInGuideMode({ type: "show_numbers" }), true);

  const list = normalizeExcludedApps("1Password, Bank,  keepass ");
  assert.deepEqual(list, ["1password", "bank", "keepass"]);
  assert.equal(isExcludedWindow("My Bank Login - Chrome", list), "bank");
  assert.equal(isExcludedWindow("YouTube - Chrome", list), null);

  assert.equal(pacingDelayMs("fast"), 80);
  assert.equal(pacingDelayMs("balanced"), 280);
  assert.equal(pacingDelayMs("deliberate"), 900);
});
