import assert from "node:assert/strict";
import test from "node:test";
import {
  LEARNING_PROGRESS_STORAGE_KEY,
  LEGACY_LEARNING_PROGRESS_STORAGE_KEY,
  LISTENING_TARGET,
  DEFAULT_REVIEW_INTERVALS,
  REVIEW_SETTINGS_STORAGE_KEY,
  compareReviewStatus,
  formatOverdueDays,
  getRecommendedStudyUnits,
  getReviewStatus,
  loadLearningProgress,
  loadReviewIntervals,
  saveListeningAttempt,
} from "../app/review-progress.ts";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
}

const first = new Date("2026-12-18T19:45:00+08:00");
const dayMs = 86_400_000;
const sheetIntervals = [1, 2, 4, 8, 16, 32, 64, 128, 256];
const statusFor = (attempts, now = first, intervals = DEFAULT_REVIEW_INTERVALS) => getReviewStatus(attempts, now, intervals);

test("records the first listening, reloads it, and undoes it without changing another lesson", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadLearningProgress(storage, [8]), { 8: [] });
  saveListeningAttempt(storage, 9, "record", first);
  assert.deepEqual(saveListeningAttempt(storage, 8, "record", first), {
    attempts: [first.toISOString()], changed: true,
  });
  const result = statusFor(loadLearningProgress(storage, [8])[8], first);
  assert.equal(result.listeningCount, 1);
  assert.equal(result.practiceMinutes, 40);
  assert.equal(result.dueAt, "2026-12-19T11:45:00.000Z");
  assert.equal(result.state, "upcoming");
  saveListeningAttempt(storage, 8, "undo", first);
  const reloaded = loadLearningProgress(storage, [8, 9]);
  assert.deepEqual(reloaded, { 8: [], 9: [first.toISOString()] });
  assert.equal(statusFor(reloaded[8], first).state, "unlearned");
});

test("schedules the nine review intervals from the last listening time", () => {
  assert.deepEqual([...DEFAULT_REVIEW_INTERVALS], [1, 3, 7, 15, 31, 63, 127, 255, 511]);
  const storage = memoryStorage();
  const intervals = [4, 6, 10, 18, 35, 70, 140, 280, 500];
  intervals.forEach((interval, index) => {
    const listenedAt = new Date(first.getTime() + index * 60_000);
    const { attempts } = saveListeningAttempt(storage, 8, "record", listenedAt);
    const status = statusFor(attempts, listenedAt, intervals);
    assert.equal(Date.parse(status.dueAt) - listenedAt.getTime(), interval * dayMs);
    assert.equal(status.listeningCount, index + 1);
  });
});

test("matches the spreadsheet's fourth-listening example and adds exact practice minutes", () => {
  const attempts = [
    "2025-07-28T21:37:58+08:00",
    "2025-08-04T22:00:38+08:00",
    "2025-10-12T19:40:27+08:00",
    "2025-10-20T13:55:29+08:00",
  ];
  const status = statusFor(attempts, first, sheetIntervals);
  assert.equal(status.dueAt, "2025-10-28T05:55:29.000Z");
  assert.equal(status.state, "overdue");
  assert.equal(formatOverdueDays(status.overdueDays), "416.2");
  assert.equal(status.practiceMinutes, 116);

  const counts = [3, 4, 4, 4, 5, 5, 5, 4, 2, 2, 4, 3, 5, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 2, 1];
  const totalMinutes = counts.reduce((sum, count) => {
    const entries = Array.from({ length: count }, () => first.toISOString());
    return sum + statusFor(entries, first).practiceMinutes;
  }, 0);
  assert.equal(totalMinutes, 1692);
});

test("caps at ten, then reopens the schedule if the tenth entry is undone", () => {
  const storage = memoryStorage();
  for (let i = 0; i < LISTENING_TARGET; i++) {
    saveListeningAttempt(storage, 8, "record", new Date(first.getTime() + i * 1000));
  }
  const ignored = saveListeningAttempt(storage, 8, "record", first);
  assert.equal(ignored.changed, false);
  const completed = statusFor(ignored.attempts, first);
  assert.equal(completed.listeningCount, 10);
  assert.equal(completed.practiceMinutes, 236);
  assert.equal(completed.state, "completed");
  assert.equal(completed.dueAt, null);
  const undone = saveListeningAttempt(storage, 8, "undo", first);
  const resumed = statusFor(undone.attempts, first);
  assert.equal(resumed.listeningCount, 9);
  assert.equal(Date.parse(resumed.dueAt) - Date.parse(resumed.lastListenedAt), DEFAULT_REVIEW_INTERVALS.at(-1) * dayMs);
});

test("places the longest overdue reviews first and sorts upcoming reviews by due time", () => {
  const statuses = [
    [],
    ["2026-12-17T22:00:00+08:00"],
    ["2026-12-10T19:45:00+08:00"],
    ["2026-12-17T20:00:00+08:00"],
    ["2026-12-15T19:45:00+08:00"],
  ].map((attempts) => statusFor(attempts, first));

  assert.deepEqual([...statuses].sort(compareReviewStatus), [
    statuses[2], statuses[4], statuses[3], statuses[1], statuses[0],
  ]);
  assert.equal(formatOverdueDays(0.01), "少於 0.1");
});

const recommendationRows = (records, now, intervals = DEFAULT_REVIEW_INTERVALS) =>
  records.map(([id, attempts]) => ({ scenario: { id }, status: statusFor(attempts, now, intervals) }));
const recommendedIds = (rows, now) => getRecommendedStudyUnits(rows, now).map(({ scenario }) => scenario.id);

test("fills up to three recommendations with overdue, due today, then unlearned units", () => {
  const now = new Date("2026-12-26T10:00:00+08:00");
  const rows = recommendationRows([
    [1, []],
    [10, ["2026-12-26T09:00:00+08:00"]],
    [5, ["2026-12-25T09:00:00+08:00"]],
    [2, []],
    [3, ["2026-12-25T18:00:00+08:00"]],
    [8, ["2026-12-23T10:00:00+08:00"]],
  ], now);

  assert.deepEqual(recommendedIds(rows, now), [8, 5, 3]);
  assert.deepEqual(recommendedIds(rows.filter(({ scenario }) => scenario.id !== 8), now), [5, 3, 1]);
  assert.deepEqual(recommendedIds(rows.filter(({ status }) => status.state !== "overdue"), now), [3, 1, 2]);
});

test("orders today's reviews by time and breaks equal due times by unit number", () => {
  const now = new Date("2026-12-26T10:00:00+08:00");
  const rows = recommendationRows([
    [2, ["2026-12-25T18:00:00+08:00"]],
    [9, ["2026-12-25T12:00:00+08:00"]],
    [5, ["2026-12-25T12:00:00+08:00"]],
    [1, []],
  ], now);

  assert.deepEqual(recommendedIds(rows, now), [5, 9, 2]);
  const pastAllDueTimes = new Date("2026-12-26T19:00:00+08:00");
  assert.deepEqual(recommendedIds(recommendationRows(
    rows.map(({ scenario, status }) => [scenario.id, status.attempts]),
    pastAllDueTimes,
  ), pastAllDueTimes), [5, 9, 2]);
});

test("uses midnight in Taiwan to identify today's reviews and preserves the exact overdue boundary", () => {
  const due = new Date("2026-12-27T00:00:00+08:00");
  const before = new Date(due.getTime() - 1);
  const after = new Date(due.getTime() + 1);
  const records = [
    [1, []],
    [5, ["2026-12-26T00:00:00+08:00"]],
    [8, ["2026-12-26T18:00:00+08:00"]],
  ];

  assert.deepEqual(recommendedIds(recommendationRows(records, before), before), [1]);
  const atDue = getRecommendedStudyUnits(recommendationRows(records, due), due);
  assert.deepEqual(atDue.map(({ scenario, status }) => [scenario.id, status.state]), [
    [5, "upcoming"], [8, "upcoming"], [1, "unlearned"],
  ]);
  assert.equal(getRecommendedStudyUnits(recommendationRows(records, after), after)[0].status.state, "overdue");
});

test("recommends the lowest unlearned unit numbers and excludes completed and future reviews", () => {
  const now = new Date("2026-12-26T10:00:00+08:00");
  const rows = recommendationRows([
    [10, Array(LISTENING_TARGET).fill("2026-12-23T10:00:00+08:00")],
    [1, ["2026-12-26T09:00:00+08:00"]],
    [9, []],
    [6, []],
    [8, []],
    [2, []],
  ], now);
  assert.deepEqual(recommendedIds(rows, now), [2, 6, 8]);
  assert.deepEqual(recommendedIds(rows.slice(0, 2), now), []);
});

test("carries over prior website timestamps without bringing back an undone record", () => {
  const storage = memoryStorage();
  const legacy = JSON.stringify({
    version: 1,
    settings: { maxReviews: 0, intervalsDays: [30] },
    scenarios: { 8: { learnedAt: first.toISOString(), reviews: [{ completedAt: "bad" }] } },
  });
  storage.setItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY, legacy);
  const status = statusFor(loadLearningProgress(storage, [8])[8], first, loadReviewIntervals(storage));
  assert.equal(status.listeningCount, 1);
  assert.equal(Date.parse(status.dueAt) - first.getTime(), 30 * dayMs);
  saveListeningAttempt(storage, 8, "undo", first);
  assert.deepEqual(loadLearningProgress(storage, [8])[8], []);
  assert.equal(storage.getItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY), legacy);
});

test("uses saved settings for existing records and reads old preferences where needed", () => {
  const storage = memoryStorage();
  const v1 = JSON.stringify({ version: 1, settings: { intervalsDays: [6, 12, 25] } });
  storage.setItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY, v1);
  const { attempts } = saveListeningAttempt(storage, 8, "record", first);
  const original = statusFor(attempts, first, loadReviewIntervals(storage));
  assert.equal(Date.parse(original.dueAt) - first.getTime(), 6 * dayMs);

  storage.setItem(REVIEW_SETTINGS_STORAGE_KEY, JSON.stringify([8, -1, null, 31]));
  const intervals = loadReviewIntervals(storage);
  assert.deepEqual(intervals.slice(0, 5), [8, 12, 25, 31, 31]);
  const updated = statusFor(loadLearningProgress(storage, [8])[8], first, intervals);
  assert.equal(Date.parse(updated.dueAt) - first.getTime(), 8 * dayMs);
  assert.equal(updated.lastListenedAt, original.lastListenedAt);
  assert.equal(updated.listeningCount, original.listeningCount);
  assert.equal(storage.getItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY), v1);
});

test("reads an eleventh legacy timestamp without counting extra minutes", () => {
  const storage = memoryStorage();
  const reviews = Array.from({ length: 10 }, (_, index) => ({
    completedAt: new Date(first.getTime() + (1 + index) * 1000).toISOString(),
  }));
  storage.setItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY, JSON.stringify({
    version: 1, scenarios: { 8: { learnedAt: first.toISOString(), reviews } },
  }));
  const status = statusFor(loadLearningProgress(storage, [8])[8], first);
  assert.equal(status.attempts.length, 11);
  assert.equal(status.lastListenedAt, reviews[9].completedAt);
  assert.equal(status.listeningCount, 10);
  assert.equal(status.practiceMinutes, 236);
});

test("handles invalid stored data and surfaces a failed write", () => {
  const storage = memoryStorage();
  storage.setItem(LEARNING_PROGRESS_STORAGE_KEY + 8, "{bad");
  assert.deepEqual(loadLearningProgress(storage, [8])[8], []);
  const denied = { ...storage, setItem() { throw new Error("Storage denied"); } };
  assert.throws(() => saveListeningAttempt(denied, 8, "record", first), /Storage denied/);
  assert.deepEqual(loadLearningProgress(storage, [8])[8], []);
});
