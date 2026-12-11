import prisma from "../../config/prisma";
import { HolidayService } from "../admin/holidays/holiday.service";
import { manilaCalendarDay, plannedProgressAt } from "../progress/planned-progress";

/**
 * Budget and Earned Value for the main dashboard.
 *
 * There is NO actual-cost data in the system yet, so this is earned value, not spend:
 *   earned value  = budget x actual progress   (the value of the work already done)
 *   planned value = budget x planned progress  (what the schedule says should be done by today)
 *   SPI           = earned / planned           (below 1 means behind schedule)
 * Actual cost, CPI and cost forecasts need real expense entries and are intentionally not here.
 */

const DAY_MS = 86400000;
/** A project cannot forecast beyond this many times its planned length (a near-zero SPI would otherwise explode). */
const MAX_FORECAST_FACTOR = 5;

export interface BudgetInput {
  id: string;
  name: string;
  totalBudget: number | null;
  /** Actual progress, 0-100. */
  progress: number;
  /** Planned progress as of today, 0-100, or null when the schedule has no dates to plan from. */
  plannedProgress: number | null;
  startDate: Date | null;
  expectedEndDate: Date | null;
}

export interface BudgetProject {
  id: string;
  name: string;
  budget: number;
  earnedValue: number;
  plannedValue: number | null;
  remainingValue: number;
  /** Earned minus planned, in pesos. Negative = behind schedule. */
  scheduleVariance: number | null;
  /** Earned / planned. Null before anything was planned. */
  spi: number | null;
  progress: number;
  plannedProgress: number | null;
  expectedEndDate: string | null;
  /** Finish date if the work continues at the current pace. Null when it cannot be estimated or is complete. */
  forecastEndDate: string | null;
  /** Forecast finish minus planned finish, in days. Positive = late. */
  forecastSlipDays: number | null;
}

export interface BudgetSummary {
  totals: {
    budget: number;
    earnedValue: number;
    plannedValue: number;
    remainingValue: number;
    scheduleVariance: number;
    spi: number | null;
    earnedPercent: number;
    plannedPercent: number;
    projectCount: number;
    /** Active projects left out because they have no budget. */
    excludedCount: number;
  };
  projects: BudgetProject[];
}

const round = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
const clampPercent = (value: number) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));

export function buildBudgetSummary(inputs: BudgetInput[]): BudgetSummary {
  const budgeted = inputs.filter((input) => Number(input.totalBudget) > 0);
  const projects: BudgetProject[] = budgeted.map((input) => {
    const budget = Number(input.totalBudget);
    const progress = clampPercent(input.progress);
    const plannedProgress = input.plannedProgress === null ? null : clampPercent(input.plannedProgress);
    const earnedValue = (budget * progress) / 100;
    const plannedValue = plannedProgress === null ? null : (budget * plannedProgress) / 100;
    const spi = plannedValue !== null && plannedValue > 0 ? earnedValue / plannedValue : null;

    let forecastEndDate: Date | null = null;
    let forecastSlipDays: number | null = null;
    if (progress < 100 && spi !== null && spi > 0 && input.startDate && input.expectedEndDate) {
      const plannedLength = input.expectedEndDate.getTime() - input.startDate.getTime();
      if (plannedLength > 0) {
        const forecastLength = Math.min(plannedLength / spi, plannedLength * MAX_FORECAST_FACTOR);
        forecastEndDate = new Date(input.startDate.getTime() + forecastLength);
        forecastSlipDays = Math.round((forecastEndDate.getTime() - input.expectedEndDate.getTime()) / DAY_MS);
      }
    }

    return {
      id: input.id,
      name: input.name,
      budget: round(budget),
      earnedValue: round(earnedValue),
      plannedValue: plannedValue === null ? null : round(plannedValue),
      remainingValue: round(budget - earnedValue),
      scheduleVariance: plannedValue === null ? null : round(earnedValue - plannedValue),
      spi: spi === null ? null : round(spi, 3),
      progress: round(progress),
      plannedProgress: plannedProgress === null ? null : round(plannedProgress),
      expectedEndDate: input.expectedEndDate ? input.expectedEndDate.toISOString() : null,
      forecastEndDate: forecastEndDate ? forecastEndDate.toISOString() : null,
      forecastSlipDays,
    };
  });

  const sum = (pick: (project: BudgetProject) => number | null) =>
    projects.reduce((total, project) => total + (pick(project) ?? 0), 0);
  const budget = sum((p) => p.budget);
  const earnedValue = sum((p) => p.earnedValue);
  // Projects with no planned value yet count as 0 planned, so the portfolio SPI only compares like with like.
  const plannedValue = sum((p) => p.plannedValue);

  return {
    totals: {
      budget: round(budget),
      earnedValue: round(earnedValue),
      plannedValue: round(plannedValue),
      remainingValue: round(budget - earnedValue),
      scheduleVariance: round(earnedValue - plannedValue),
      spi: plannedValue > 0 ? round(earnedValue / plannedValue, 3) : null,
      earnedPercent: budget > 0 ? round((earnedValue / budget) * 100) : 0,
      plannedPercent: budget > 0 ? round((plannedValue / budget) * 100) : 0,
      projectCount: projects.length,
      excludedCount: inputs.length - budgeted.length,
    },
    // Most behind schedule first, so the list that gets cut short shows the projects that matter.
    projects: projects.sort((a, b) => (a.scheduleVariance ?? 0) - (b.scheduleVariance ?? 0)),
  };
}

type ScheduleProject = {
  id: string;
  isBudgeted: boolean;
  totalBudget: number | null;
  startDate: Date | null;
  expectedEndDate: Date | null;
  monday: boolean; tuesday: boolean; wednesday: boolean; thursday: boolean;
  friday: boolean; saturday: boolean; sunday: boolean;
  includeHolidays: boolean;
};

/**
 * Planned progress as of `asOf` for each budgeted project, weighted exactly like the project's own
 * S-curve (so the number matches the Project Dashboard). One batched query; no progress logs are read.
 */
export async function loadPlannedProgress(projects: ScheduleProject[], asOf: Date): Promise<Map<string, number | null>> {
  const result = new Map<string, number | null>();
  const wanted = projects.filter((project) => project.isBudgeted && Number(project.totalBudget) > 0);
  if (!wanted.length) return result;

  const starts = wanted.map((p) => p.startDate?.getTime()).filter((t): t is number => typeof t === "number");
  const ends = wanted.map((p) => p.expectedEndDate?.getTime()).filter((t): t is number => typeof t === "number");
  const holidays = starts.length && ends.length
    ? await HolidayService.getHolidaysInRange(new Date(Math.min(...starts)), new Date(Math.max(...ends))).catch(() => [])
    : [];
  const holidayKeys = new Set<string>(
    holidays.map((holiday: any) => manilaCalendarDay(new Date(holiday.date)).toISOString().slice(0, 10))
  );

  const subtasks = await prisma.subtask.findMany({
    where: { task: { scope: { projectId: { in: wanted.map((p) => p.id) } } } },
    select: {
      projectedStartDate: true,
      projectedEndDate: true,
      budgetPercent: true,
      task: { select: { scope: { select: { projectId: true, budgetPercent: true } } } },
    },
  });

  const today = manilaCalendarDay(asOf);
  const byProject = new Map(wanted.map((project) => [project.id, project]));
  const totals = new Map<string, { weighted: number; weight: number }>();
  for (const subtask of subtasks) {
    const projectId = subtask.task.scope.projectId;
    const project = byProject.get(projectId);
    if (!project) continue;
    const planned = plannedProgressAt(subtask, today, project, holidayKeys);
    if (planned === null) continue;
    const weight = (subtask.budgetPercent || subtask.task.scope.budgetPercent || 1) / 100;
    const entry = totals.get(projectId) ?? { weighted: 0, weight: 0 };
    entry.weighted += planned * weight;
    entry.weight += weight;
    totals.set(projectId, entry);
  }

  for (const project of wanted) {
    const entry = totals.get(project.id);
    result.set(project.id, entry && entry.weight > 0 ? entry.weighted / entry.weight : null);
  }
  return result;
}

