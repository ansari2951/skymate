// Structured task plan tracker for multi-step SkyMate goals.
// Turns chained/complex commands into trackable pending -> running -> done -> failed steps.

function createTaskPlan(goal, stepLabels = []) {
  const steps = stepLabels.map((label, idx) => ({
    id: idx + 1,
    label: String(label || `Step ${idx + 1}`),
    status: "pending", // "pending" | "running" | "done" | "failed" | "skipped"
  }));

  function mark(index, status) {
    if (steps[index]) steps[index].status = status;
  }

  function snapshot() {
    const done = steps.filter((s) => s.status === "done").length;
    return {
      goal,
      total: steps.length,
      done,
      percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
      steps: steps.map((s) => ({ ...s })),
    };
  }

  return { mark, snapshot };
}

module.exports = { createTaskPlan };
