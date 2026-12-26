import type { MouseEvent } from "react";
import {
  LISTENING_TARGET,
  REVIEW_TIME_ZONE,
  formatOverdueDays,
  type ReviewState,
  type ReviewStatus,
} from "./review-progress";
import type { Scenario } from "./scenarios";

export const reviewStateLabels: Record<ReviewState, string> = {
  unlearned: "未開始",
  upcoming: "未到期",
  overdue: "逾期",
  completed: "已完成",
};

const dateTimeFormat = new Intl.DateTimeFormat("zh-TW", {
  timeZone: REVIEW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function ProgressTime({ value }: { value: string | null }) {
  return value ? <time dateTime={value}>{dateTimeFormat.format(new Date(value))}</time> : "—";
}

export function formatPracticeTime(minutes: number): string {
  if (minutes < 60) return `${minutes} 分鐘`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} 小時 ${remainder} 分鐘` : `${hours} 小時`;
}

export function reviewStatusLabel(status: ReviewStatus): string {
  return status.state === "overdue"
    ? `逾期 ${formatOverdueDays(status.overdueDays)} 天`
    : reviewStateLabels[status.state];
}

export type ProgressRow = { scenario: Scenario; status: ReviewStatus };
export type ProgressFilter = "all" | ReviewState;

type PanelProps = {
  rows: ProgressRow[];
  filter: ProgressFilter;
  onFilterChange: (filter: ProgressFilter) => void;
  onOpenLesson: (id: number) => void;
};

const filters: ProgressFilter[] = ["all", "overdue", "upcoming", "unlearned", "completed"];

export default function LearningProgressPanel({ rows, filter, onFilterChange, onOpenLesson }: PanelProps) {
  const visibleRows = filter === "all" ? rows : rows.filter(({ status }) => status.state === filter);
  const started = rows.filter(({ status }) => status.state !== "unlearned").length;
  const completed = rows.filter(({ status }) => status.state === "completed").length;
  const practiceMinutes = rows.reduce((sum, { status }) => sum + status.practiceMinutes, 0);
  const mostOverdue = rows.find(({ status }) => status.state === "overdue");

  const openLesson = (event: MouseEvent<HTMLAnchorElement>, id: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    onOpenLesson(id);
  };

  return (
    <section id="my-learning-progress" className="learning-progress" aria-labelledby="learning-progress-title" tabIndex={-1}>
      <div className="section-heading">
        <h2 id="learning-progress-title">我的學習進度</h2>
        <a className="progress-nav-link" href="#scenario-heading">回情境清單</a>
      </div>
      <p className="learning-progress__note">進度儲存在此瀏覽器。複習時間以臺灣時間顯示。</p>
      <div className="progress-overview" aria-label="我的學習進度摘要">
        <div><strong>{started}／{rows.length}</strong><span>已開始</span></div>
        <div><strong>{completed}／{rows.length}</strong><span>已完成</span></div>
        <div><strong>{formatPracticeTime(practiceMinutes)}</strong><span>預估練習時間</span></div>
      </div>
      <p className="learning-progress__priority">
        <strong>優先複習</strong>{" "}
        {mostOverdue ? (
          <>
            <a href="#lesson" onClick={(event) => openLesson(event, mostOverdue.scenario.id)}>
              {mostOverdue.scenario.shortTitle}
            </a>{" · "}{reviewStatusLabel(mostOverdue.status)}
          </>
        ) : "目前沒有逾期單元"}
      </p>
      <div className="learning-progress__filters" role="group" aria-label="依進度篩選">
        {filters.map((option) => (
          <button type="button" key={option} aria-pressed={filter === option} onClick={() => onFilterChange(option)}>
            {option === "all" ? "全部" : reviewStateLabels[option]}
          </button>
        ))}
      </div>
      {visibleRows.length === 0 && <p className="learning-progress__note" role="status">沒有符合篩選條件的單元。</p>}
      <ul className="learning-progress__rows">
        {visibleRows.map(({ scenario, status }) => (
          <li key={scenario.id} className="learning-progress__row">
            <div className="learning-progress__row-heading">
              <a href="#lesson" onClick={(event) => openLesson(event, scenario.id)}>
                {String(scenario.id).padStart(2, "0")} {scenario.shortTitle}
              </a>
              <span className={`scenario-status is-${status.state}`}>{reviewStatusLabel(status)}</span>
            </div>
            <dl>
              <div><dt>已聽懂</dt><dd>{status.listeningCount}／{LISTENING_TARGET} 次</dd></div>
              <div><dt>最後聽懂</dt><dd><ProgressTime value={status.lastListenedAt} /></dd></div>
              <div><dt>下次複習</dt><dd><ProgressTime value={status.dueAt} /></dd></div>
              <div><dt>預估練習時間</dt><dd>{formatPracticeTime(status.practiceMinutes)}</dd></div>
            </dl>
            {status.attempts.length > 0 && (
              <details>
                <summary aria-label={`聽懂紀錄：${scenario.shortTitle}`}>查看紀錄</summary>
                <ol>
                  {status.attempts.map((timestamp, index) => (
                    <li key={`${timestamp}-${index}`}>
                      <span>第 {index + 1} 次{index >= LISTENING_TARGET ? "（舊版紀錄）" : ""}</span>
                      <ProgressTime value={timestamp} />
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
