// Parameterized saved workflows for SkyMate (inspired by Opensky workflows).
// Supports {{variable}} placeholders and safe multi-step command expansion.

const defaultWorkflows = [
  {
    id: "yt_search",
    name: "YouTube Search",
    description: "YouTube pe koi bhi topic search karo",
    steps: ["YouTube pe {{query}} search karo"],
  },
  {
    id: "google_search",
    name: "Google Search",
    description: "Google pe quick search karo",
    steps: ["Google pe {{query}} search karo"],
  },
  {
    id: "quick_note",
    name: "Quick Note",
    description: "Notepad kholo aur text type karo",
    steps: ["Notepad kholo", "likho {{text}}"],
  },
  {
    id: "study_mode",
    name: "Study Mode",
    description: "Notepad + lofi music + side by side",
    steps: ["Notepad kholo", "YouTube pe lofi music search karo"],
  },
  {
    id: "remind_me",
    name: "Quick Reminder",
    description: "Timer/reminder set karo",
    steps: ["{{minutes}} minute baad {{text}} ka yaad dila dena"],
  },
];

function extractVariables(steps = []) {
  const vars = new Set();
  for (const step of steps) {
    const matches = String(step || "").matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
    for (const m of matches) vars.add(m[1]);
  }
  return [...vars];
}

function renderWorkflow(workflow, values = {}) {
  if (!workflow || !Array.isArray(workflow.steps)) {
    throw new Error("Invalid workflow definition.");
  }
  const required = extractVariables(workflow.steps);
  const missing = required.filter(
    (k) => values[k] === undefined || String(values[k]).trim() === ""
  );
  if (missing.length) {
    throw new Error(`Missing workflow value(s): ${missing.join(", ")}`);
  }

  return workflow.steps.map((step) =>
    String(step).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) =>
      String(values[key]).trim()
    )
  );
}

function normalizeWorkflow(input) {
  if (!input || typeof input !== "object") return null;
  const name = String(input.name || "").trim().slice(0, 60);
  const rawSteps = Array.isArray(input.steps)
    ? input.steps
    : String(input.steps || "").split(/\r?\n/);
  const steps = rawSteps.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 12);
  if (!name || !steps.length) return null;
  const id = String(
    input.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || Date.now()
  ).slice(0, 48);
  return {
    id,
    name,
    description: String(input.description || "").trim().slice(0, 140),
    steps,
    variables: extractVariables(steps),
  };
}

// Parse natural invocations like:
//   "workflow yt_search lofi music"
//   "run workflow study_mode"
//   "workflow chalao quick_note Meeting at 10"
function parseWorkflowInvocation(raw, workflows = defaultWorkflows) {
  const text = String(raw || "").trim();
  const match =
    /^(?:(?:run|chala|chalao)\s+)?workflow(?:\s+(?:run|chalao|chala))?\s+([a-zA-Z0-9_-]+)(?:\s+([\s\S]+))?$/i.exec(
      text
    );
  if (!match) return null;
  const target = match[1].toLowerCase();
  const argText = (match[2] || "").trim();
  const wf = workflows.find(
    (w) =>
      w.id.toLowerCase() === target ||
      w.name.toLowerCase().replace(/\s+/g, "_") === target ||
      w.name.toLowerCase() === target
  );
  if (!wf) {
    return { found: false, requestedId: match[1] };
  }

  const vars = extractVariables(wf.steps);
  const values = {};
  if (vars.length === 1 && argText) {
    values[vars[0]] = argText;
  } else if (vars.length > 1 && argText) {
    // Support key=value pairs or whitespace-split positional values
    const kv = [...argText.matchAll(/([a-zA-Z0-9_]+)=("([^"]+)"|[^\s]+)/g)];
    if (kv.length) {
      for (const m of kv) values[m[1]] = m[3] || m[2];
    } else {
      const parts = argText.split(/\s+/);
      vars.forEach((v, idx) => {
        if (idx === vars.length - 1) values[v] = parts.slice(idx).join(" ");
        else if (parts[idx]) values[v] = parts[idx];
      });
    }
  }

  const expandedSteps = renderWorkflow(wf, values);
  return {
    found: true,
    workflow: wf,
    values,
    expandedSteps,
  };
}

module.exports = {
  defaultWorkflows,
  extractVariables,
  renderWorkflow,
  normalizeWorkflow,
  parseWorkflowInvocation,
};
