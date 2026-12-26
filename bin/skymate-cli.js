#!/usr/bin/env node
// SkyMate CLI (bin/skymate-cli.js)
// Run SkyMate brain parsing, doctor diagnostics, UI control lookup, workflows,
// or safe local commands directly from the terminal without launching Electron.

const { understandIntent } = require("../src/brain");
const { classifyRisk, needsApproval, validateAiAction } = require("../src/guard");
const { isActionAllowedInGuideMode } = require("../src/session-policy");
const { listControls } = require("../src/accessibility");
const { defaultWorkflows, parseWorkflowInvocation } = require("../src/workflows");
const { runDoctor, formatDoctorText } = require("../src/doctor");
const { createPsDaemon } = require("../src/ps-daemon");
const pkg = require("../package.json");

function printHelp() {
  console.log(`
SkyMate CLI v${pkg.version}

Usage:
  node bin/skymate-cli.js "<command>" [options]
  node bin/skymate-cli.js --doctor [--json] [--fast]
  node bin/skymate-cli.js --controls [query] [--json]
  node bin/skymate-cli.js --workflows [--json]

Options:
  --dry-run        Preview parsed actions without executing (default)
  --execute        Execute safe local actions on Windows (skips risky actions)
  --guide-only     Block all mutating actions (OpenSkydive-style)
  --allow-risky    Allow pay/delete/send/run actions when used with --execute
  --json           Output structured JSON
  --help, -h       Show this help message

Examples:
  node bin/skymate-cli.js "Chrome kholo"
  node bin/skymate-cli.js "Notepad kholo aur likho Salam" --dry-run
  node bin/skymate-cli.js "workflow yt_search lofi music"
  node bin/skymate-cli.js --doctor
`.trim());
}

function parseArgs(argv) {
  const flags = new Set();
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--") || arg === "-h") {
      flags.add(arg);
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function inspectCommand(text, { guideOnly = false, approvalMode = "matters" } = {}) {
  const wf = parseWorkflowInvocation(text, defaultWorkflows);
  const inputSteps = wf?.found ? wf.expandedSteps : [text];
  const actions = [];

  for (const step of inputSteps) {
    const parsed = understandIntent(step);
    if (!parsed) {
      return {
        ok: true,
        mode: "ai_fallback",
        input: text,
        workflow: wf?.found ? wf.workflow.id : null,
        actions: [],
        note: "Not a local command — requires AI Vision/Chat provider inside SkyMate desktop.",
      };
    }
    for (const action of parsed) {
      const risk = classifyRisk(action);
      const approval = needsApproval(action, approvalMode);
      const guideAllowed = !guideOnly || isActionAllowedInGuideMode(action);
      actions.push({
        action,
        risk,
        needsApproval: approval.ask,
        allowedInGuideOnly: guideAllowed,
      });
    }
  }

  return {
    ok: true,
    mode: wf?.found ? "workflow" : "local",
    input: text,
    workflow: wf?.found ? wf.workflow.id : null,
    actions,
  };
}

async function executeLocalAction(action) {
  if (action.type === "done") return action.reply || "Done";
  if (action.type === "open_url") {
    const { execFile } = require("node:child_process");
    return new Promise((resolve, reject) => {
      execFile("cmd.exe", ["/c", "start", "", action.url], { windowsHide: true }, (err) => {
        if (err) reject(err);
        else resolve(`Opened URL: ${action.url}`);
      });
    });
  }
  if (action.type === "open_app") {
    const { execFile } = require("node:child_process");
    return new Promise((resolve, reject) => {
      execFile("powershell.exe", ["-NoProfile", "-Command", `Start-Process -FilePath '${String(action.app).replace(/'/g, "''")}'`], { windowsHide: true }, (err) => {
        if (err) reject(err);
        else resolve(`Opened app: ${action.app}`);
      });
    });
  }
  if (["scroll", "click", "click_here", "double_click", "right_click", "show_desktop", "hotkey", "arrange_window"].includes(action.type)) {
    if (process.platform !== "win32") throw new Error(`Action "${action.type}" CLI execution supports Windows.`);
    const daemon = createPsDaemon();
    try {
      await daemon.start();
      if (action.type === "scroll") {
        await daemon.call("scroll", { delta: (action.direction === "up" ? 1 : -1) * 600 });
        return `Scrolled ${action.direction}`;
      }
      if (action.type === "show_desktop") {
        await daemon.call("desktop");
        return "Toggled desktop";
      }
      if (action.type === "hotkey") {
        const vks = { "{VOLUME_MUTE}": 0xad, "{VOLUME_DOWN}": 0xae, "{VOLUME_UP}": 0xaf };
        if (vks[action.keys]) await daemon.call("vk", { vk: vks[action.keys] });
        else await daemon.call("keys", { keys: action.keys });
        return `Pressed ${action.keys}`;
      }
      if (action.type === "arrange_window") {
        await daemon.call("arrange", {
          mode: action.op,
          target: action.target || "",
          secondTarget: action.secondTarget || "",
        });
        return action.label || "Window arranged";
      }
      await daemon.call("click", { kind: action.type, x: action.x ?? null, y: action.y ?? null });
      return `Executed ${action.type}`;
    } finally {
      daemon.stop();
    }
  }
  if (action.type === "type_text") {
    if (process.platform !== "win32") throw new Error("Typing CLI execution supports Windows.");
    const daemon = createPsDaemon();
    try {
      await daemon.start();
      const escaped = String(action.text || "").replace(/([+^%~(){}[\]])/g, "{$1}");
      await daemon.call("keys", { keys: escaped });
      return `Typed "${String(action.text || "").slice(0, 40)}"`;
    } finally {
      daemon.stop();
    }
  }
  return `Preview only (open SkyMate desktop for "${action.type}")`;
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const jsonMode = flags.has("--json");

  if (flags.has("--help") || flags.has("-h") || (!positional.length && !flags.has("--doctor") && !flags.has("--controls") && !flags.has("--workflows"))) {
    printHelp();
    process.exit(0);
  }

  if (flags.has("--doctor")) {
    const report = await runDoctor({ liveChecks: !flags.has("--fast") });
    console.log(jsonMode ? JSON.stringify(report, null, 2) : formatDoctorText(report));
    process.exit(report.ok ? 0 : 1);
  }

  if (flags.has("--workflows")) {
    if (jsonMode) console.log(JSON.stringify(defaultWorkflows, null, 2));
    else {
      console.log("Saved SkyMate Workflows:");
      for (const wf of defaultWorkflows) {
        console.log(`  - ${wf.id}: ${wf.name} — ${wf.steps.join(" → ")}`);
      }
    }
    return;
  }

  if (flags.has("--controls")) {
    const query = positional.join(" ");
    const controls = await listControls(query);
    if (jsonMode) console.log(JSON.stringify(controls, null, 2));
    else {
      console.log(`Active window controls (${controls.length}):`);
      for (const c of controls.slice(0, 30)) {
        console.log(`  [${c.role}] "${c.name}" (${c.x}, ${c.y})`);
      }
    }
    return;
  }

  const commandText = positional.join(" ").trim();
  const guideOnly = flags.has("--guide-only");
  const shouldExecute = flags.has("--execute") && !flags.has("--dry-run");
  const allowRisky = flags.has("--allow-risky");

  const plan = inspectCommand(commandText, { guideOnly });

  if (!shouldExecute) {
    if (jsonMode) console.log(JSON.stringify({ ...plan, dryRun: true }, null, 2));
    else {
      console.log(`Mode: ${plan.mode} (dry-run)`);
      if (plan.note) console.log(plan.note);
      for (let i = 0; i < plan.actions.length; i++) {
        const item = plan.actions[i];
        console.log(
          `  ${i + 1}. ${item.action.type} ${item.action.label || item.action.reply || item.action.app || item.action.url || ""}`.trim() +
            (item.risk ? ` [risk:${item.risk}]` : "") +
            (!item.allowedInGuideOnly ? " [BLOCKED in guide-only]" : "")
        );
      }
    }
    return;
  }

  const results = [];
  for (const item of plan.actions) {
    if (!item.allowedInGuideOnly) {
      results.push({ ok: false, skipped: true, reason: "Blocked by guide-only mode", action: item.action.type });
      continue;
    }
    if (item.needsApproval && !allowRisky) {
      results.push({ ok: false, skipped: true, reason: `Needs approval (risk: ${item.risk}). Re-run with --allow-risky.`, action: item.action.type });
      continue;
    }
    if (item.action.type === "open_url") {
      const check = validateAiAction(item.action);
      if (!check.valid) {
        results.push({ ok: false, reason: check.error, action: item.action.type });
        continue;
      }
    }
    const output = await executeLocalAction(item.action);
    results.push({ ok: true, output, action: item.action.type });
  }

  if (jsonMode) console.log(JSON.stringify({ ...plan, dryRun: false, results }, null, 2));
  else {
    for (const r of results) {
      console.log(r.ok ? `[OK] ${r.output}` : `[SKIP] ${r.action}: ${r.reason}`);
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("SkyMate CLI error:", err.message);
    process.exit(1);
  });
}

module.exports = { inspectCommand, parseArgs };
