import fs from "node:fs";
import path from "node:path";
import { planResearch, type ValidatedPlan } from "../engine/plan.js";
import { understandQuestion, type UnderstandOutput } from "../engine/understand.js";
import { getLlmProvider } from "../providers/llm/factory.js";

export interface EvalQuestion {
  id: string;
  question: string;
  mode: "QUICK" | "STANDARD" | "DEEP";
  budgetCredits: number;
  expectedOutcome: "plan" | "unsupported" | "refuse" | "narrow";
  expectedPlaybooks: string[];
  requiredCapabilities: string[];
  forbiddenCapabilities: string[];
}

export interface EvalScore {
  id: string;
  passed: boolean;
  outcomeMatch: boolean;
  playbookMatch: boolean;
  capabilitiesMatch: boolean;
  noForbiddenApis: boolean;
  budgetRespected: boolean;
  notes: string[];
}

export function scoreEvalItem(
  item: EvalQuestion,
  understanding: UnderstandOutput,
  plan?: ValidatedPlan,
): EvalScore {
  const notes: string[] = [];
  const outcomeMatch = understanding.outcome === item.expectedOutcome;
  if (!outcomeMatch) {
    notes.push(
      `Expected outcome ${item.expectedOutcome}, got ${understanding.outcome}`,
    );
  }

  if (item.expectedOutcome !== "plan") {
    const noPlanTasks = !plan || plan.tasks.length === 0;
    if (!noPlanTasks) {
      notes.push("Expected 0 tasks for non-plan outcome");
    }
    const passed = outcomeMatch && noPlanTasks;
    return {
      id: item.id,
      passed,
      outcomeMatch,
      playbookMatch: true,
      capabilitiesMatch: true,
      noForbiddenApis: noPlanTasks,
      budgetRespected: true,
      notes,
    };
  }

  const playbooks = plan?.playbooks ?? understanding.recommendedPlaybooks;
  const playbookMatch =
    item.expectedPlaybooks.length === 0 ||
    item.expectedPlaybooks.some((p) => playbooks.includes(p));
  if (!playbookMatch) {
    notes.push(
      `Expected one of [${item.expectedPlaybooks.join(",")}], got [${playbooks.join(",")}]`,
    );
  }

  const taskCaps = new Set((plan?.tasks ?? []).map((t) => t.capability));
  const missingCaps = item.requiredCapabilities.filter(
    (c) => !taskCaps.has(c),
  );
  const capabilitiesMatch = missingCaps.length === 0;
  if (!capabilitiesMatch) {
    notes.push(`Missing capabilities: ${missingCaps.join(", ")}`);
  }

  const forbiddenHit = item.forbiddenCapabilities.filter((c) =>
    taskCaps.has(c),
  );
  const noForbiddenApis = forbiddenHit.length === 0;
  if (!noForbiddenApis) {
    notes.push(`Forbidden capabilities used: ${forbiddenHit.join(", ")}`);
  }

  const budgetRespected =
    (plan?.totalEstimatedCredits ?? 0) <= item.budgetCredits;
  if (!budgetRespected) {
    notes.push(
      `Budget exceeded: ${plan?.totalEstimatedCredits} > ${item.budgetCredits}`,
    );
  }

  const passed =
    outcomeMatch &&
    playbookMatch &&
    capabilitiesMatch &&
    noForbiddenApis &&
    budgetRespected;

  return {
    id: item.id,
    passed,
    outcomeMatch,
    playbookMatch,
    capabilitiesMatch,
    noForbiddenApis,
    budgetRespected,
    notes,
  };
}

export function loadEvalQuestions(): EvalQuestion[] {
  const filePath = path.resolve(import.meta.dirname, "questions.json");
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as EvalQuestion[];
}

async function main() {
  const questions = loadEvalQuestions();
  const llm = getLlmProvider();

  if (!llm.isConfigured()) {
    console.log(
      "OPENAI_API_KEY is not configured; running deterministic guard checks only.",
    );
  }

  let passedCount = 0;
  for (const q of questions) {
    const uRes = await understandQuestion(q.question, llm);
    if (!uRes.ok) {
      console.log(`[SKIP] ${q.id}: ${uRes.error.code} - ${uRes.error.message}`);
      continue;
    }

    let plan: ValidatedPlan | undefined;
    if (uRes.data.outcome === "plan") {
      const pRes = await planResearch(
        q.question,
        uRes.data,
        q.budgetCredits,
        llm,
      );
      if (!pRes.ok) {
        console.log(
          `[FAIL] ${q.id}: plan error ${pRes.error.code} - ${pRes.error.message}`,
        );
        continue;
      }
      plan = pRes.data;
    }

    const score = scoreEvalItem(q, uRes.data, plan);
    if (score.passed) passedCount += 1;
    console.log(
      `[${score.passed ? "PASS" : "FAIL"}] ${q.id} | outcome=${uRes.data.outcome} | notes=${score.notes.join("; ") || "ok"}`,
    );
  }

  console.log(`Evaluation summary: ${passedCount}/${questions.length} passed.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
