import assert from "node:assert/strict";
import { buildBudgetSummary } from "./dashboard.budget";

// Pure maths only: this test never touches a database.
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const base = { startDate: day("2026-01-01"), expectedEndDate: day("2026-01-11") };

// Earned = budget x progress, planned = budget x planned progress, SPI = earned / planned.
{
  const { projects, totals } = buildBudgetSummary([
    { id: "a", name: "A", totalBudget: 1000, progress: 40, plannedProgress: 50, ...base },
  ]);
  assert.equal(projects[0].earnedValue, 400);
  assert.equal(projects[0].plannedValue, 500);
  assert.equal(projects[0].remainingValue, 600);
  assert.equal(projects[0].scheduleVariance, -100);
  assert.equal(projects[0].spi, 0.8);
  // Behind pace: a 10 day plan at SPI 0.8 finishes after 12.5 days, which is 3 days late (rounded).
  assert.equal(projects[0].forecastSlipDays, 3);
  assert.equal(totals.earnedPercent, 40);
  assert.equal(totals.plannedPercent, 50);
  assert.equal(totals.spi, 0.8);
}

// Projects without a budget are left out and counted, never treated as zero-peso projects.
{
  const { projects, totals } = buildBudgetSummary([
    { id: "a", name: "A", totalBudget: 1000, progress: 100, plannedProgress: 100, ...base },
    { id: "b", name: "B", totalBudget: null, progress: 10, plannedProgress: 10, ...base },
    { id: "c", name: "C", totalBudget: 0, progress: 10, plannedProgress: 10, ...base },
  ]);
  assert.equal(projects.length, 1);
  assert.equal(totals.excludedCount, 2);
  assert.equal(totals.budget, 1000);
  // Finished work has no forecast to give.
  assert.equal(projects[0].forecastEndDate, null);
  assert.equal(projects[0].forecastSlipDays, null);
}

// Nothing planned yet: no SPI and no forecast instead of a divide-by-zero.
{
  const { projects, totals } = buildBudgetSummary([
    { id: "a", name: "A", totalBudget: 500, progress: 0, plannedProgress: 0, ...base },
    { id: "b", name: "B", totalBudget: 500, progress: 5, plannedProgress: null, ...base },
  ]);
  for (const project of projects) {
    assert.equal(project.spi, null);
    assert.equal(project.forecastEndDate, null);
  }
  assert.equal(totals.spi, null);
}

// Progress outside 0-100 is clamped; the forecast never exceeds 5x the planned length.
{
  const { projects } = buildBudgetSummary([
    { id: "a", name: "A", totalBudget: 100, progress: 130, plannedProgress: 120, ...base },
    { id: "b", name: "B", totalBudget: 100, progress: 0.01, plannedProgress: 90, ...base },
  ]);
  const a = projects.find((p) => p.id === "a")!;
  const b = projects.find((p) => p.id === "b")!;
  assert.equal(a.progress, 100);
  assert.equal(a.earnedValue, 100);
  assert.equal(b.forecastSlipDays, 40); // capped at 5x the 10 day plan = 50 days, 40 days late
}

// The list starts with the project furthest behind schedule.
{
  const { projects } = buildBudgetSummary([
    { id: "ahead", name: "Ahead", totalBudget: 1000, progress: 60, plannedProgress: 50, ...base },
    { id: "behind", name: "Behind", totalBudget: 1000, progress: 10, plannedProgress: 50, ...base },
  ]);
  assert.equal(projects[0].id, "behind");
}

console.log("dashboard budget tests passed");
