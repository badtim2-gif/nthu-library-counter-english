export const LEARNING_PROGRESS_STORAGE_KEY = "nthu-library-learning-progress-v2:";
export const LEGACY_LEARNING_PROGRESS_STORAGE_KEY = "nthu-library-learning-progress-v1";
export const LISTENING_TARGET = 10;
export const REVIEW_TIME_ZONE = "Asia/Taipei";
export const REVIEW_SETTINGS_STORAGE_KEY = "nthu-library-review-intervals-v2";
export const DEFAULT_REVIEW_INTERVALS = Object.freeze(
  Array.from({ length: LISTENING_TARGET - 1 }, (_, index) => 2 ** (index + 1) - 1),
);
const PRACTICE_MINUTES = [40, 32, 24, 20, 20, 20, 20, 20, 20, 20] as const;
const DAY_MS = 86_400_000;
const reviewDayFormat = new Intl.DateTimeFormat("zh-TW", {
  timeZone: REVIEW_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

type ProgressStorage = Pick<Storage, "getItem" | "setItem">;
export type LearningProgressStore = Record<number, string[]>;
export type ReviewState = "unlearned" | "upcoming" | "overdue" | "completed";
export type ReviewStatus = {
  state: ReviewState;
  attempts: string[];
  listeningCount: number;
  lastListenedAt: string | null;
  dueAt: string | null;
  overdueDays: number;
  practiceMinutes: number;
};

function parseStoredJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeAttempts(values: unknown[]): string[] {
  return values
    .filter((value): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)))
    .slice(0, LISTENING_TARGET + 1)
    .map((value) => new Date(value).toISOString());
}

function loadLegacyStore(storage: ProgressStorage): Record<string, unknown> | null {
  const legacy = parseStoredJson(storage.getItem(LEGACY_LEARNING_PROGRESS_STORAGE_KEY));
  return isRecord(legacy) && legacy.version === 1 ? legacy : null;
}

function loadLegacyScenarios(storage: ProgressStorage): Record<string, unknown> {
  const scenarios = loadLegacyStore(storage)?.scenarios;
  return isRecord(scenarios) ? scenarios : {};
}

function validInterval(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function loadReviewIntervals(storage: ProgressStorage): number[] {
  const saved = parseStoredJson(storage.getItem(REVIEW_SETTINGS_STORAGE_KEY));
  const legacy = loadLegacyStore(storage)?.settings;
  const previous = isRecord(legacy) && Array.isArray(legacy.intervalsDays) ? legacy.intervalsDays : [];
  return DEFAULT_REVIEW_INTERVALS.map((fallback, index) =>
    (Array.isArray(saved) ? validInterval(saved[index]) : undefined) ??
    validInterval(previous[index]) ?? fallback,
  );
}

function loadAttempts(raw: string | null, legacy: unknown): string[] {
  if (raw !== null) {
    const attempts = parseStoredJson(raw);
    return Array.isArray(attempts) ? normalizeAttempts(attempts) : [];
  }
  if (!isRecord(legacy)) return [];
  const reviews = Array.isArray(legacy.reviews) ? legacy.reviews.filter(isRecord) : [];
  return normalizeAttempts([legacy.learnedAt, ...reviews.map((review) => review.completedAt)]);
}

export function loadLearningProgress(storage: ProgressStorage, scenarioIds: number[]): LearningProgressStore {
  const legacy = loadLegacyScenarios(storage);
  return Object.fromEntries(scenarioIds.map((id) => [
    id,
    loadAttempts(storage.getItem(LEARNING_PROGRESS_STORAGE_KEY + id), legacy[id]),
  ]));
}

export function saveListeningAttempt(
  storage: ProgressStorage, id: number, action: "record" | "undo", now: Date,
) {
  const key = LEARNING_PROGRESS_STORAGE_KEY + id;
  const raw = storage.getItem(key);
  const attempts = loadAttempts(raw, raw === null ? loadLegacyScenarios(storage)[id] : undefined);
  const next = action === "undo"
    ? attempts.slice(0, -1)
    : attempts.length < LISTENING_TARGET ? [...attempts, now.toISOString()] : attempts;
  const changed = next.length !== attempts.length;
  if (changed) storage.setItem(key, JSON.stringify(next));
  return { attempts: next, changed };
}

export function getReviewStatus(attempts: string[], now: Date, intervals: readonly number[]): ReviewStatus {
  const listeningCount = Math.min(attempts.length, LISTENING_TARGET);
  const lastListenedAt = attempts.at(-1) ?? null;
  const interval = listeningCount < LISTENING_TARGET ? intervals[listeningCount - 1] : undefined;
  const dueDate = new Date(lastListenedAt && interval ? Date.parse(lastListenedAt) + interval * DAY_MS : NaN);
  const dueTime = dueDate.getTime();
  const dueAt = Number.isFinite(dueTime) ? dueDate.toISOString() : null;
  const overdueDays = dueAt ? Math.max(0, (now.getTime() - dueTime) / DAY_MS) : 0;
  let state: ReviewState = "unlearned";
  if (listeningCount === LISTENING_TARGET) state = "completed";
  else if (overdueDays > 0) state = "overdue";
  else if (lastListenedAt) state = "upcoming";

  return {
    state, attempts, listeningCount, lastListenedAt, dueAt, overdueDays,
    practiceMinutes: PRACTICE_MINUTES.slice(0, listeningCount).reduce<number>((sum, minutes) => sum + minutes, 0),
  };
}

const statusOrder: Record<ReviewState, number> = { overdue: 0, upcoming: 1, unlearned: 2, completed: 3 };

export function compareReviewStatus(a: ReviewStatus, b: ReviewStatus): number {
  return statusOrder[a.state] - statusOrder[b.state] ||
    (a.dueAt && b.dueAt ? Date.parse(a.dueAt) - Date.parse(b.dueAt) : 0);
}

export function getRecommendedStudyUnits<T extends { id: number }>(
  rows: readonly { scenario: T; status: ReviewStatus }[],
  now: Date,
) {
  const today = reviewDayFormat.format(now);
  return rows
    .filter(({ status }) => {
      if (status.state === "overdue" || status.state === "unlearned") return true;
      return status.state === "upcoming" && status.dueAt !== null &&
        reviewDayFormat.format(new Date(status.dueAt)) === today;
    })
    .sort((a, b) => compareReviewStatus(a.status, b.status) || a.scenario.id - b.scenario.id)
    .slice(0, 3);
}

export function formatOverdueDays(days: number): string {
  return days > 0 && days < 0.05 ? "少於 0.1" : days.toFixed(1);
}
