const test = require("node:test");
const assert = require("node:assert/strict");

const { parseCommand } = require("../src/commands");
const { romanize } = require("../src/hinglish");
const { classifyRisk, needsApproval, validateAiAction, validateRouterStep } = require("../src/guard");
const { extractJson, dedupeTranscript } = require("../src/ai");
const { listLanguages, languageCode, languageInstructions, isLatinIndic } = require("../src/languages");
const { parseYouTubeSearchHtml, parseOrdinalIndex, extractYouTubeSearchQuery } = require("../src/youtube");
const {
  isSafePublicUrl,
  extractEmailsFromText,
  isAllowedUserPath,
  buildGmailComposeUrl,
  formatDraftCard,
  createDirSafe,
  findFilesSafe,
  getSystemSnapshot,
} = require("../src/agent-tools");
const {
  isAgentGoal,
  shouldRouteToAgentFirst,
  isDraftApprovalCommand,
  isDraftCancelCommand,
  isDraftRevisionCommand,
  runAgentLoop,
} = require("../src/agent");
const {
  validateAndNormalizeToolCall,
  verifyToolObservation,
  checkHonestFinish,
} = require("../src/agent-verifier");
const { FEMALE_VOICES, isAllowedVoice, cleanSpeechText, synthesizeFemaleVoice } = require("../src/tts");
const { isValidEmail, formatRfcMessage, sendSmtpEmail } = require("../src/email");
const { findBrowserExecutable, detectCaptchaSignal } = require("../src/browser-agent");
const { createContextMemory } = require("../src/context-memory");
const { createBrainMemory } = require("../src/brain-memory");
const { compareVersions, checkForUpdates } = require("../src/updates");
const { createDoubleSpaceDetector } = require("../src/double-space");
const { buildGeminiLiveUrl, buildSetupPayload, buildAudioChunkPayload } = require("../src/realtime");
const { providerIds, listPublicProviders, validateApiKeyFormat } = require("../src/providers");
const { getPlatformController } = require("../src/platforms");
const { findBestControl } = require("../src/accessibility");
const { extractTextFromImage } = require("../src/ocr");
const { createTaskPlan } = require("../src/task-plan");
const { createLoopGuard, redactSensitive, frameFingerprint, didFrameChange } = require("../src/evidence");
const { understandIntent, safeEvalMath, tryMathOrConversion, isConversationalFollowUp } = require("../src/brain");
const { parseReminder, createReminderManager } = require("../src/reminders");
const {
  createRevisionGuard,
  isActionAllowedInGuideMode,
  normalizeExcludedApps,
  isExcludedWindow,
  pacingDelayMs,
  normalizeRegion,
  mapPointFromCapture,
} = require("../src/session-policy");
const {
  defaultWorkflows,
  extractVariables,
  renderWorkflow,
  normalizeWorkflow,
  parseWorkflowInvocation,
} = require("../src/workflows");
const { runDoctor, formatDoctorText } = require("../src/doctor");
const { inspectCommand } = require("../bin/skymate-cli");
const { TOOLS, handleRpcRequest, handleToolCall, getPrintConfig } = require("../src/mcp");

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
  assert.equal(understandIntent("yt pe lofi song lgao")[0].type, "play_youtube");
  assert.equal(understandIntent("yt pe lofi song lgao")[0].index, 1);
  assert.match(understandIntent("yt pe lofi song lgao")[0].query, /lofi song/i);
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

test("privacy region crop normalization and coordinate mapping work cleanly", () => {
  const clamped = normalizeRegion({ x: -20, y: 100, width: 800, height: 600 }, { width: 1920, height: 1080 });
  assert.deepEqual(clamped, { x: 0, y: 100, width: 800, height: 600 });
  assert.equal(normalizeRegion({ x: 0, y: 0, width: 10, height: 10 }, { width: 1920, height: 1080 }), null);

  const pt = mapPointFromCapture(200, 150, { originX: 400, originY: 100, scaleX: 1.5, scaleY: 2 });
  assert.deepEqual(pt, { x: 700, y: 400 });

  assert.equal(isActionAllowedInGuideMode({ type: "select_region" }), true);
  assert.equal(isActionAllowedInGuideMode({ type: "clear_region" }), true);
  assert.equal(isActionAllowedInGuideMode({ type: "run_doctor" }), true);
  assert.equal(understandIntent("area select karo")[0].type, "select_region");
  assert.equal(understandIntent("clear area")[0].type, "clear_region");
  assert.equal(understandIntent("doctor check")[0].type, "run_doctor");
});

test("parameterized workflows extract variables, render, and parse invocations", () => {
  assert.deepEqual(extractVariables(["YouTube pe {{query}} search karo"]), ["query"]);
  const wf = normalizeWorkflow({ name: "Demo Note", steps: "Notepad kholo\nlikho {{text}}" });
  assert.deepEqual(renderWorkflow(wf, { text: "Salam" }), ["Notepad kholo", "likho Salam"]);
  assert.throws(() => renderWorkflow(wf, {}), /Missing workflow value/);

  const inv = parseWorkflowInvocation("workflow yt_search lofi music", defaultWorkflows);
  assert.equal(inv.found, true);
  assert.equal(inv.expandedSteps[0], "YouTube pe lofi music search karo");

  const multi = parseWorkflowInvocation("workflow remind_me 5 chai piyo", defaultWorkflows);
  assert.equal(multi.found, true);
  assert.equal(multi.expandedSteps[0], "5 minute baad chai piyo ka yaad dila dena");

  const missing = parseWorkflowInvocation("workflow nonexistent foo", defaultWorkflows);
  assert.equal(missing.found, false);
});

test("doctor runs read-only checks without leaking secrets or capturing screen", async () => {
  const report = await runDoctor({ liveChecks: false });
  assert.equal(report.ok, true);
  assert.equal(report.privacy.screenCaptured, false);
  assert.equal(report.privacy.secretsPrinted, false);
  assert.match(formatDoctorText(report), /SkyMate Doctor/);
});

test("CLI inspector previews local, workflow, and guide-only plans safely", () => {
  const plan = inspectCommand("Chrome kholo", { guideOnly: true });
  assert.equal(plan.mode, "local");
  assert.equal(plan.actions[0].allowedInGuideOnly, false);

  const wfPlan = inspectCommand("workflow yt_search nodejs tutorial");
  assert.equal(wfPlan.mode, "workflow");
  assert.equal(wfPlan.actions[0].action.type, "open_url");

  const fallback = inspectCommand("Click the blue Sign In button on the webpage");
  assert.equal(fallback.mode, "ai_fallback");
});

test("MCP server handles initialize, tools/list, parse, act dry-run, and print-config", async () => {
  const initRes = await handleRpcRequest({ id: 1, method: "initialize" });
  assert.equal(initRes.result.serverInfo.name, "skymate-mcp");

  const listRes = await handleRpcRequest({ id: 2, method: "tools/list" });
  assert.equal(listRes.result.tools.length, TOOLS.length);
  assert.ok(listRes.result.tools.some((t) => t.name === "skymate_doctor"));
  assert.ok(listRes.result.tools.some((t) => t.name === "skymate_act"));

  const parseRes = await handleToolCall("skymate_parse", { command: "notepd open krdo" });
  const parsed = JSON.parse(parseRes.content[0].text);
  assert.equal(parsed.actions[0].app, "notepad");

  const blocked = await handleToolCall("skymate_act", {
    action: { type: "click", x: 100, y: 200, target: "Pay now" },
    guideOnly: true,
    dryRun: true,
  });
  assert.equal(blocked.isError, true);

  assert.match(getPrintConfig("claude"), /mcpServers/);
  assert.match(getPrintConfig("codex"), /codex mcp add skymate/);
  assert.match(getPrintConfig("opencode"), /"skymate"/);
});

test("brain v2.0 eliminates false screenshot/folder/chat traps", () => {
  // Regression 1: "Open Chrome and search YouTube for lofi music." MUST NOT open Music folder
  const yt = understandIntent("Open Chrome and search YouTube for lofi music.");
  assert.equal(yt[0].type, "open_url");
  assert.match(yt[0].url, /youtube\.com\/results\?search_query=lofi%20music/);

  // Regression 2: "Chrome kholo aur usme github kholo" MUST NOT fuzzy-match "kholo" -> "photo" screenshot
  const comp = understandIntent("Chrome kholo aur usme github kholo");
  assert.ok(comp === null || !comp.some((a) => a.type === "screenshot"));

  // Regression 3: "Is screen pe kya hai batao" MUST return null so AI Vision sees the screen
  assert.equal(understandIntent("Is screen pe kya hai batao"), null);
  assert.equal(understandIntent("Ye error samjhao"), null);
  assert.equal(understandIntent("What is on the screen?"), null);

  // Explicit folder requests still work cleanly
  assert.equal(understandIntent("Music folder kholo")[0].folder, "music");
  assert.equal(understandIntent("Downloads kholo")[0].folder, "downloads");
});

test("brain v3.0 persistent memory, teachable aliases, math, follow-ups, and router guard", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "skymate-mem-"));
  try {
    const m1 = createBrainMemory(tmpDir);
    assert.equal(m1.rememberFact("mera naam Faizan hai").key, "user_name");
    assert.equal(m1.rememberFact("API key sk-abcdefghijklmnop1234").text.includes("[REDACTED_KEY]"), true);
    m1.teachAlias("work mode", "Chrome aur Notepad side by side laga do");
    m1.record({ command: "Python kya hai?", reply: "Python ek easy programming language hai.", site: "youtube", app: "chrome" });

    // Reload from disk to prove persistence across restarts
    const m2 = createBrainMemory(tmpDir);
    assert.equal(m2.factCount, 2);
    assert.equal(m2.aliasCount, 1);
    assert.equal(m2.resolveFollowUp("work mode"), "Chrome aur Notepad side by side laga do");
    assert.equal(m2.resolveFollowUp("usme lofi search karo"), "youtube pe lofi search karo");
    assert.equal(m2.resolveFollowUp("isko close karo"), "chrome band karo");
    assert.equal(m2.chatTurnsForAi(4).length, 2);
    assert.match(m2.formatMemoryReply(), /Faizan/);
    assert.equal(m2.forgetFact("Faizan").removed, 1);
    m2.clear("all");
    assert.equal(m2.factCount, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Safe offline math & conversions (no eval)
  assert.equal(safeEvalMath("25*14"), 350);
  assert.equal(safeEvalMath("(10+5)*2"), 30);
  assert.equal(safeEvalMath("10/0"), null);
  assert.equal(tryMathOrConversion("500 ka 18% kitna hai"), "500 ka 18% = 90");
  assert.equal(tryMathOrConversion("10 gb to mb"), "10 gb = 10240 mb");
  assert.equal(tryMathOrConversion("0 c to f"), "0 c = 32 f");

  // Brain v3.0 intents
  assert.equal(understandIntent("jab main study start boloon to YouTube pe lofi search karo")[0].type, "teach_alias");
  assert.equal(understandIntent("yaad rakho mujhe dark mode pasand hai")[0].type, "remember_fact");
  assert.equal(understandIntent("mera naam Faizan hai")[0].type, "remember_fact");
  assert.equal(understandIntent("kya yaad hai")[0].type, "list_memory");
  assert.equal(understandIntent("bhool jao dark mode")[0].type, "forget_fact");
  assert.equal(understandIntent("memory clear karo")[0].type, "clear_memory");
  assert.equal(understandIntent("dobara karo")[0].type, "repeat_last");
  assert.equal(understandIntent("dobara bolo")[0].kind, "reply");
  assert.equal(understandIntent("refresh karo")[0].keys, "{F5}");
  assert.equal(understandIntent("25 * 14 kitna hota hai")[0].reply, "25*14 = 350");

  // Multi-turn follow-up detection
  assert.equal(isConversationalFollowUp("ek example do", "Python loop repeat karta hai"), true);
  assert.equal(isConversationalFollowUp("Chrome kholo", "Python loop repeat karta hai"), false);

  // Router step validation & risk classification
  assert.equal(validateRouterStep({ type: "open_url", url: "https://github.com" }).valid, true);
  assert.equal(validateRouterStep({ type: "open_url", url: "javascript:alert(1)" }).valid, false);
  assert.equal(validateRouterStep({ type: "open_folder", folder: "system32" }).valid, false);
  assert.equal(validateRouterStep({ type: "click_number", number: 99 }).valid, false);
  assert.equal(validateRouterStep({ type: "eval", code: "x" }).valid, false);
  assert.equal(classifyRisk({ type: "lock_screen" }), "run");

  // Guide-only mode allows read/memory ops but blocks OS actions
  assert.equal(isActionAllowedInGuideMode({ type: "list_memory" }), true);
  assert.equal(isActionAllowedInGuideMode({ type: "lock_screen" }), false);

  // Visual change verification fingerprint
  const fp1 = frameFingerprint("A".repeat(400));
  const fp2 = frameFingerprint("A".repeat(400));
  const fp3 = frameFingerprint("B".repeat(400));
  assert.equal(didFrameChange(fp1, fp2), false);
  assert.equal(didFrameChange(fp1, fp3), true);
});

test("v3.1.0 multi-language catalog (80+), anti-loop deduper, and clean language routing", () => {
  const langs = listLanguages();
  assert.ok(langs.length >= 80, `expected 80+ languages, got ${langs.length}`);
  assert.equal(langs[0].id, "auto");
  assert.equal(languageCode("english"), "en");
  assert.equal(languageCode("hindi"), "hi");
  assert.equal(languageCode("roman_urdu"), "roman_urdu");
  assert.equal(languageCode("pa-Arab"), "pa-Arab");
  assert.equal(languageCode("invalid-lang"), "auto");

  assert.equal(isLatinIndic("roman_urdu"), true);
  assert.equal(isLatinIndic("hinglish"), true);
  assert.equal(isLatinIndic("ur"), false);
  assert.equal(isLatinIndic("ar"), false);
  assert.match(languageInstructions("roman_urdu", { short: true }), /Roman Urdu/i);
  assert.match(languageInstructions("auto", { short: true }), /EXACT SAME language/i);
  assert.match(languageInstructions("fr", { short: true }), /French/i);

  // Dedupe hallucinated audio loops from trailing silence
  assert.equal(
    dedupeTranscript("Roman Urdu mein baat karo yaar Roman Urdu mein Roman Urdu mein"),
    "Roman Urdu mein baat karo yaar"
  );
  assert.equal(
    dedupeTranscript("Chrome kholo kholo kholo kholo"),
    "Chrome kholo"
  );
  assert.equal(dedupeTranscript("Open Chrome and search YouTube"), "Open Chrome and search YouTube");
});

test("v3.2.0 direct YouTube playback, ordinal selection, and result caching", () => {
  const sampleHtml = `<script>var ytInitialData = {"contents":{"a":{"videoRenderer":{"videoId":"W1y8blwMLxY","title":{"runs":[{"text":"Barbaad Song #1"}]},"ownerText":{"runs":[{"text":"YRF"}]}}},"b":{"videoRenderer":{"videoId":"YTE6LWAlAcE","title":{"runs":[{"text":"Barbaad Song #2"}]},"ownerText":{"runs":[{"text":"Vibe Bird"}]}}}};</script>`;
  const videos = parseYouTubeSearchHtml(sampleHtml, 5);
  assert.equal(videos.length, 2);
  assert.equal(videos[1].id, "YTE6LWAlAcE");
  assert.equal(videos[1].url, "https://www.youtube.com/watch?v=YTE6LWAlAcE");
  assert.equal(extractYouTubeSearchQuery("https://www.youtube.com/results?search_query=barbad+song"), "barbad song");

  assert.equal(parseOrdinalIndex("dosre number wala song"), 2);
  assert.equal(parseOrdinalIndex("teesra wala viral song"), 3);
  assert.equal(parseOrdinalIndex("play 1st video"), 1);

  const b1 = understandIntent("Yaar main tumhe keh raha hoon barbad song ke dusre number wala open karo, laga do.");
  assert.equal(b1[0].type, "play_youtube");
  assert.equal(b1[0].index, 2);
  assert.match(b1[0].query, /barbad/i);

  const b2 = understandIntent("dosre number wala song open karo");
  assert.equal(b2[0].type, "play_youtube");
  assert.equal(b2[0].index, 2);
  assert.equal(b2[0].query, "");

  // Ensure router guard validates play_youtube cleanly
  assert.equal(validateRouterStep({ type: "play_youtube", query: "barbad", index: 2 }).valid, true);
  assert.equal(validateRouterStep({ type: "play_youtube", query: "barbad", index: 99 }).valid, false);
  // Ensure explicit search-only still returns open_url
  assert.equal(understandIntent("Open Chrome and search YouTube for lofi music.")[0].type, "open_url");
});

test("v4.0.0 autonomous ReAct agent tools, safety guards, draft approval loop", async () => {
  // SSRF & secret file safety guards
  assert.equal(isSafePublicUrl("https://www.iana.org/contact"), true);
  assert.equal(isSafePublicUrl("http://127.0.0.1:8080/admin"), false);
  assert.equal(isSafePublicUrl("http://192.168.1.1/"), false);
  assert.equal(isSafePublicUrl("file:///C:/Windows/System32"), false);

  const os = require("node:os");
  const path = require("node:path");
  assert.equal(isAllowedUserPath(path.join(os.homedir(), "SkyMate-Files", "outreach.txt")), true);
  assert.equal(isAllowedUserPath(path.join(os.homedir(), "Downloads", ".env")), false);
  assert.equal(isAllowedUserPath(path.join(os.homedir(), "AppData", "Roaming", "skymate", "config.json")), false);

  // Email extraction skips image/junk domains
  const emails = extractEmailsFromText("Contact info@acme.io or logo@2x.png or test@example.com or sales@acme.io");
  assert.deepEqual(emails, ["info@acme.io", "sales@acme.io"]);

  // Gmail compose pre-fill URL
  const compose = buildGmailComposeUrl({ to: "info@acme.io", subject: "SEO Idea", body: "Hello team" });
  assert.match(compose, /mail\.google\.com\/mail\/\?/);
  assert.match(compose, /to=info%40acme\.io/);

  // Agent triggers & approval triggers
  assert.equal(isAgentGoal("iana.org ki email uthao aur outreach draft bana ke dikhao"), true);
  assert.equal(isAgentGoal("Downloads folder mein files list karo"), true);
  assert.equal(isAgentGoal("Chrome kholo"), false);
  assert.equal(isAgentGoal("barbad song lagao"), false);
  assert.equal(isDraftApprovalCommand("haan bhej do"), true);
  assert.equal(isDraftApprovalCommand("approve"), true);
  assert.equal(isDraftCancelCommand("nahi cancel karo"), true);
  assert.equal(isDraftRevisionCommand("thoda short karo"), true);

  // Full ReAct loop simulation: extract_company_contacts -> save_email_draft -> finish(needs_approval)
  let turn = 0;
  const calls = [];
  const res = await runAgentLoop({
    goal: "iana.org ki email uthao aur draft banao",
    maxSteps: 5,
    callModel: async () => {
      turn++;
      if (turn === 1) return JSON.stringify({ thought: "Fetch contact emails", action: "extract_company_contacts", args: { urlOrDomain: "iana.org" } });
      if (turn === 2) return JSON.stringify({ thought: "Save draft", action: "save_email_draft", args: { to: "iana@iana.org", subject: "Partnership", body: "Hi IANA team", company: "IANA" } });
      return JSON.stringify({ thought: "Wait for user approval", action: "finish", args: { reply: "Draft ready hai, approve karein?", needs_approval: true } });
    },
    executeTool: async (action, args) => {
      calls.push(action);
      if (action === "extract_company_contacts") return { ok: true, emails: ["iana@iana.org"], title: "IANA" };
      if (action === "save_email_draft") return { ok: true, draft: { ...args, id: "d1", status: "awaiting_approval" } };
      return { ok: false };
    },
  });
  assert.deepEqual(calls, ["extract_company_contacts", "save_email_draft"]);
  assert.equal(res.needsApproval, true);
  assert.equal(res.lastDraft.to, "iana@iana.org");
  assert.match(formatDraftCard(res.lastDraft), /iana@iana\.org/);
});

test("v5.0.0 female neural TTS, Gmail SMTP framing & mock send, Chrome CDP helpers", async () => {
  const { EventEmitter } = require("node:events");
  // Female voice catalog & cleaning
  assert.ok(FEMALE_VOICES.some((v) => v.id === "Aoede"));
  assert.ok(FEMALE_VOICES.some((v) => v.id === "windows_female"));
  assert.equal(isAllowedVoice("Aoede"), true);
  assert.equal(isAllowedVoice("fake_voice"), false);
  assert.equal(cleanSpeechText("Hello `world` https://x.com **test**"), "Hello world test");

  const ttsRes = await synthesizeFemaleVoice({
    apiKey: "test-key",
    text: "Salam Faizan",
    voiceName: "Aoede",
    fetchFn: async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: "UklGRg==" } }] } }],
      }),
    }),
  });
  assert.equal(ttsRes.ok, true);
  assert.equal(ttsRes.voiceName, "Aoede");
  assert.equal(ttsRes.mimeType, "audio/wav");

  // SMTP formatting & full mock TLS protocol handshake
  assert.equal(isValidEmail("faizan@example.org"), true);
  assert.equal(isValidEmail("bad-email"), false);
  const rfc = formatRfcMessage({ from: "a@b.com", to: "c@d.com", subject: "Salam", body: "Line 1\nLine 2" });
  assert.match(rfc, /From: a@b\.com/);
  assert.match(rfc, /Content-Transfer-Encoding: base64/);

  const sentLines = [];
  const smtpRes = await sendSmtpEmail({
    user: "a@gmail.com",
    pass: "abcd efgh ijkl mnop",
    to: "client@acme.io",
    subject: "SEO Outreach",
    body: "Hello team",
    connectFn: () => {
      const sock = new EventEmitter();
      sock.write = (data) => {
        const s = String(data).trim();
        sentLines.push(s.slice(0, 30));
        setImmediate(() => {
          if (s.startsWith("EHLO")) sock.emit("data", "250-smtp.gmail.com\r\n250 OK\r\n");
          else if (s === "AUTH LOGIN") sock.emit("data", "334 VXNlcm5hbWU6\r\n");
          else if (sentLines.length === 3) sock.emit("data", "334 UGFzc3dvcmQ6\r\n");
          else if (sentLines.length === 4) sock.emit("data", "235 2.7.0 Accepted\r\n");
          else if (s.startsWith("MAIL FROM")) sock.emit("data", "250 2.1.0 OK\r\n");
          else if (s.startsWith("RCPT TO")) sock.emit("data", "250 2.1.5 OK\r\n");
          else if (s === "DATA") sock.emit("data", "354 Go ahead\r\n");
          else if (s.endsWith(".")) sock.emit("data", "250 2.0.0 OK queued\r\n");
        });
      };
      sock.end = () => {};
      sock.destroy = () => {};
      setImmediate(() => sock.emit("data", "220 smtp.gmail.com ESMTP\r\n"));
      return sock;
    },
  });
  assert.equal(smtpRes.ok, true);
  assert.equal(smtpRes.to, "client@acme.io");

  // Browser CDP detection & CAPTCHA guard
  assert.ok(typeof findBrowserExecutable() === "string");
  assert.equal(detectCaptchaSignal("Please verify you are human", "https://example.com"), true);
  assert.equal(detectCaptchaSignal("Welcome to IANA contact page", "https://iana.org/contact"), false);
});

test("v6.0.0 universal Agent-First routing and real system/file tools", () => {
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");

  // Agent-First keeps tiny 0ms reflexes local while sending ALL open-ended goals to the ReAct Agent!
  assert.equal(shouldRouteToAgentFirst("Chrome kholo", [{ type: "open_app", app: "chrome" }], { agentFirstMode: true }), false);
  assert.equal(shouldRouteToAgentFirst("Barbaad song lagao", [{ type: "play_youtube", query: "barbaad", index: 1 }], { agentFirstMode: true }), false);
  assert.equal(shouldRouteToAgentFirst("scroll down", [{ type: "scroll", direction: "down" }], { agentFirstMode: true }), false);
  assert.equal(shouldRouteToAgentFirst("500 ka 18%", [{ type: "done", reply: "500 ka 18% = 90" }], { agentFirstMode: true }), false);
  assert.equal(shouldRouteToAgentFirst("SkyMate tum kya kya kar sakte ho?", null, { agentFirstMode: true }), true);
  assert.equal(shouldRouteToAgentFirst("Mere laptop ki RAM aur disk check karke Desktop pe report save karo", null, { agentFirstMode: true }), true);
  assert.equal(shouldRouteToAgentFirst("Notepad kholo aur aaj ke 5 tasks ki checklist bana ke save karo", [{ type: "open_app" }, { type: "type_text" }], { agentFirstMode: true }), true);
  assert.equal(shouldRouteToAgentFirst("random question about coding", null, { agentFirstMode: false }), false);

  // Real system info snapshot
  const sys = getSystemSnapshot();
  assert.equal(sys.ok, true);
  assert.ok(Number(sys.ramTotalGb) > 0);
  assert.ok(sys.cpuCores >= 1);

  // Safe create_dir + find_files inside SkyMate-Files (no double folder nesting!)
  const { resolveSafeUserPath } = require("../src/agent-tools");
  assert.equal(resolveSafeUserPath("SkyMate-Files/report.txt"), path.join(os.homedir(), "SkyMate-Files", "report.txt"));
  assert.equal(resolveSafeUserPath("Desktop/notes.txt"), path.join(os.homedir(), "Desktop", "notes.txt"));
  assert.equal(resolveSafeUserPath("Downloads/a.pdf"), path.join(os.homedir(), "Downloads", "a.pdf"));
  const testFolderName = `SkyMate-Files/_v6_test_${Date.now()}`;
  const created = createDirSafe(testFolderName);
  assert.equal(created.ok, true);
  try {
    const sampleFile = path.join(created.dir, "hello-report.txt");
    fs.writeFileSync(sampleFile, "ok", "utf8");
    const found = findFilesSafe("hello-report", testFolderName);
    assert.equal(found.ok, true);
    assert.equal(found.count, 1);
  } finally {
    fs.rmSync(created.dir, { recursive: true, force: true });
  }
});

test("v6.1.0 hybrid fast commands + anti-mistake verifier & honesty self-correction", async () => {
  // Fast explicit commands stay 0ms instant (even with "aur" or "batao"!)
  assert.equal(
    shouldRouteToAgentFirst("Chrome aur Notepad side by side laga do", [{ type: "arrange_window", op: "side_by_side", target: "chrome", secondTarget: "notepad" }], { agentFirstMode: true }),
    false
  );
  assert.equal(
    shouldRouteToAgentFirst("Notepad kholo aur likho Meeting at 10", [{ type: "open_app", app: "notepad" }, { type: "type_text", text: "Meeting at 10" }], { agentFirstMode: true }),
    false
  );
  assert.equal(
    shouldRouteToAgentFirst("battery kitni hai?", [{ type: "battery_status" }], { agentFirstMode: true }),
    false
  );
  assert.equal(
    shouldRouteToAgentFirst("wifi status batao", [{ type: "wifi_status" }], { agentFirstMode: true }),
    false
  );
  // Open-ended / file / email / research goals go to Verified Agent
  assert.equal(shouldRouteToAgentFirst("Desktop pe report.txt banao aur RAM likho", null, { agentFirstMode: true }), true);

  // Pre-execution validation & normalization
  assert.equal(validateAndNormalizeToolCall("fake_tool", {}).valid, false);
  assert.equal(validateAndNormalizeToolCall("write_file", { filePath: "a.txt", content: "" }).valid, false);
  assert.equal(validateAndNormalizeToolCall("save_email_draft", { to: "not-an-email", subject: "Hi", body: "Test" }).valid, false);
  assert.equal(validateAndNormalizeToolCall("open_url", { url: "http://127.0.0.1:8080" }).valid, false);
  const ytNorm = validateAndNormalizeToolCall("play_youtube", { query: "barbaad", index: "second" });
  assert.equal(ytNorm.valid, true);
  assert.equal(ytNorm.args.index, 2);
  const urlNorm = validateAndNormalizeToolCall("fetch_webpage", { url: "iana.org" });
  assert.equal(urlNorm.valid, true);
  assert.equal(urlNorm.args.url, "https://iana.org");

  // Post-execution disk verification catches missing file even if tool claims ok:true
  assert.equal(verifyToolObservation("write_file", { ok: true, path: "C:\\__definitely_missing_skymate__.txt", bytes: 10 }).verified, false);

  // Honesty gate catches fabricated emails, unsaved files, and fake "email sent" claims
  assert.equal(checkHonestFinish({ goal: "save", reply: "Maine report file save kar di hai!", trace: [] }).ok, false);
  assert.equal(checkHonestFinish({ goal: "email", reply: "Email contact@fake-company.io ko bhej di!", trace: [] }).ok, false);
  assert.equal(checkHonestFinish({ goal: "draft", reply: "Draft ready hai!", trace: [], lastDraft: null }).ok, false);

  // End-to-end self-correction inside runAgentLoop:
  // Turn 1 lies ("file save kar di!"), Verifier blocks it -> Turn 2 calls real write_file -> Turn 3 succeeds honestly!
  const os = require("node:os");
  const path = require("node:path");
  const fs = require("node:fs");
  const tmpFile = path.join(os.tmpdir(), `skymate-verify-${Date.now()}.txt`);
  let turn = 0;
  const events = [];
  try {
    const res = await runAgentLoop({
      goal: "report file save karo",
      maxSteps: 5,
      callModel: async () => {
        turn++;
        if (turn === 1) return JSON.stringify({ thought: "Finish early", action: "finish", args: { reply: "Maine report file save kar di hai!" } });
        if (turn === 2) return JSON.stringify({ thought: "Actually save the file now", action: "write_file", args: { filePath: tmpFile, content: "Verified content" } });
        return JSON.stringify({ thought: "Now verified", action: "finish", args: { reply: "Maine report file save kar di hai!" } });
      },
      executeTool: async (action, args) => {
        if (action === "write_file") {
          fs.writeFileSync(args.filePath, args.content, "utf8");
          return { ok: true, path: args.filePath, bytes: Buffer.byteLength(args.content, "utf8") };
        }
        return { ok: false };
      },
      onStep: (e) => events.push(e.action),
    });
    assert.equal(turn, 3);
    assert.ok(events.includes("verify"));
    assert.ok(events.includes("write_file"));
    assert.equal(fs.existsSync(tmpFile), true);
    assert.equal(res.ok, true);
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
});
