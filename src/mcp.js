#!/usr/bin/env node
// Zero-dependency stdio MCP Server for SkyMate (src/mcp.js)
// Lets Claude Code, Codex, Cursor, OpenCode, or Antigravity inspect and drive SkyMate safely.
// Inspired by Open Skydive's desktop/mcp.mjs.

const path = require("node:path");
const { understandIntent } = require("./brain");
const { classifyRisk, needsApproval, validateAiAction } = require("./guard");
const { isActionAllowedInGuideMode } = require("./session-policy");
const { listControls } = require("./accessibility");
const { extractTextFromImage } = require("./ocr");
const { defaultWorkflows, parseWorkflowInvocation } = require("./workflows");
const { runDoctor } = require("./doctor");
const pkg = require("../package.json");

const TOOLS = [
  {
    name: "skymate_doctor",
    description: "Run read-only SkyMate health diagnostics (Node, Electron, scripts, speech, Win32 daemon). Never captures the screen or prints API keys.",
    inputSchema: {
      type: "object",
      properties: {
        liveChecks: { type: "boolean", description: "Run live Speech & Win32 daemon probes (default true)." },
      },
    },
  },
  {
    name: "skymate_parse",
    description: "Parse a Roman Urdu, Hinglish, Hindi, or English command using SkyMate's offline fuzzy Intent Brain without executing it.",
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string", description: "Natural language command to parse." },
      },
    },
  },
  {
    name: "skymate_controls",
    description: "List clickable buttons, hyperlinks, and menu items in the active Windows foreground window via UI Automation.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional partial button/control name filter." },
      },
    },
  },
  {
    name: "skymate_workflows",
    description: "List saved parameterized SkyMate workflows or expand a workflow invocation.",
    inputSchema: {
      type: "object",
      properties: {
        invoke: { type: "string", description: "Optional workflow command, e.g. 'workflow yt_search lofi music'." },
      },
    },
  },
  {
    name: "skymate_ocr",
    description: "Extract text from a local image file using built-in offline Windows Media OCR.",
    inputSchema: {
      type: "object",
      required: ["imagePath"],
      properties: {
        imagePath: { type: "string", description: "Path to a local PNG/JPG image file." },
      },
    },
  },
  {
    name: "skymate_act",
    description: "Validate and optionally simulate a SkyMate desktop action against safety, Guide-Only, and approval rules. Defaults to dryRun=true.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "object", description: "Action object (e.g., { type: 'click', x: 100, y: 200, target: 'Save' })." },
        guideOnly: { type: "boolean", description: "If true, block all mutating actions." },
        approvalMode: { type: "string", enum: ["matters", "all", "never"] },
        dryRun: { type: "boolean", description: "Preview only without executing (default true)." },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case "skymate_doctor": {
      const report = await runDoctor({ liveChecks: args.liveChecks !== false });
      return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }], isError: !report.ok };
    }
    case "skymate_parse": {
      const cmd = String(args.command || "").trim();
      const wf = parseWorkflowInvocation(cmd, defaultWorkflows);
      const actions = wf?.found
        ? wf.expandedSteps.flatMap((s) => understandIntent(s) || [])
        : understandIntent(cmd);
      const payload = {
        command: cmd,
        mode: wf?.found ? "workflow" : actions ? "local" : "ai_fallback",
        workflow: wf?.found ? wf.workflow.id : null,
        actions: (actions || []).map((a) => ({
          ...a,
          risk: classifyRisk(a),
          needsApproval: needsApproval(a, "matters").ask,
        })),
      };
      return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
    }
    case "skymate_controls": {
      const controls = await listControls(args.query || "");
      return { content: [{ type: "text", text: JSON.stringify({ count: controls.length, controls }, null, 2) }] };
    }
    case "skymate_workflows": {
      if (args.invoke) {
        const res = parseWorkflowInvocation(args.invoke, defaultWorkflows);
        return { content: [{ type: "text", text: JSON.stringify(res || { found: false }, null, 2) }] };
      }
      return { content: [{ type: "text", text: JSON.stringify({ workflows: defaultWorkflows }, null, 2) }] };
    }
    case "skymate_ocr": {
      const res = await extractTextFromImage(String(args.imagePath || ""));
      return { content: [{ type: "text", text: JSON.stringify(res, null, 2) }], isError: !res.ok };
    }
    case "skymate_act": {
      const action = args.action;
      const valid = validateAiAction(action);
      if (!valid.valid) {
        return {
          content: [{ type: "text", text: JSON.stringify({ ok: false, error: valid.error }, null, 2) }],
          isError: true,
        };
      }
      const guideOnly = Boolean(args.guideOnly);
      const allowedInGuide = !guideOnly || isActionAllowedInGuideMode(action);
      const approval = needsApproval(action, args.approvalMode || "matters");
      const dryRun = args.dryRun !== false;
      const response = {
        ok: allowedInGuide,
        dryRun,
        allowedInGuideOnly: allowedInGuide,
        risk: approval.risk,
        needsApproval: approval.ask,
        message: !allowedInGuide
          ? "Blocked by Guide-Only mode."
          : dryRun
          ? "Validated safely (dry-run — no OS input sent)."
          : "Use SkyMate desktop app or CLI --execute for live desktop input.",
      };
      return { content: [{ type: "text", text: JSON.stringify(response, null, 2) }], isError: !allowedInGuide };
    }
    default:
      return {
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
        isError: true,
      };
  }
}

async function handleRpcRequest(req) {
  if (!req || typeof req !== "object") return null;
  const { id, method, params } = req;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "skymate-mcp", version: pkg.version },
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    try {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      return { jsonrpc: "2.0", id, result };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: `Tool error: ${err.message}` }], isError: true },
      };
    }
  }
  if (id === undefined) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function getPrintConfig(client = "claude") {
  const mcpPath = path.resolve(__dirname, "mcp.js");
  const entry = {
    command: "node",
    args: [mcpPath],
  };
  switch (String(client || "").toLowerCase()) {
    case "codex":
      return `codex mcp add skymate -- node "${mcpPath}"`;
    case "opencode":
      return JSON.stringify({ mcp: { skymate: { type: "local", command: ["node", mcpPath] } } }, null, 2);
    case "cursor":
    case "claude":
    case "antigravity":
    default:
      return JSON.stringify({ mcpServers: { skymate: entry } }, null, 2);
  }
}

function startStdioServer() {
  let buf = "";

  function writeMessage(msg) {
    process.stdout.write(JSON.stringify(msg) + "\n");
  }

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", async (chunk) => {
    buf += chunk;
    // Support newline-delimited JSON-RPC (standard modern MCP stdio)
    let nl;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line || line.startsWith("Content-Length:")) continue;
      try {
        const req = JSON.parse(line);
        const res = await handleRpcRequest(req);
        if (res) writeMessage(res);
      } catch {
        // Ignore malformed lines
      }
    }
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes("--status")) {
    runDoctor({ liveChecks: false }).then((r) => {
      console.log(
        JSON.stringify(
          {
            server: "skymate-mcp",
            version: pkg.version,
            tools: TOOLS.map((t) => t.name),
            ok: r.ok,
            platform: r.platform,
            dryRunDefault: true,
          },
          null,
          2
        )
      );
      process.exit(0);
    });
  } else if (args.includes("--print-config")) {
    const idx = args.indexOf("--print-config");
    console.log(getPrintConfig(args[idx + 1] || "claude"));
  } else {
    startStdioServer();
  }
}

module.exports = { TOOLS, handleToolCall, handleRpcRequest, getPrintConfig };
