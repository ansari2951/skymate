const test = require("node:test");
const assert = require("node:assert/strict");

const { parseCommand } = require("../src/commands");
const { romanize } = require("../src/hinglish");
const { classifyRisk, needsApproval, validateAiAction } = require("../src/guard");
const { extractJson } = require("../src/ai");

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
