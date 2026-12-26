import { useRef, useState, type FormEvent } from "react";
import { DEFAULT_REVIEW_INTERVALS, LISTENING_TARGET } from "./review-progress";

type Props = {
  intervals: number[];
  disabled: boolean;
  onSave: (intervals: number[]) => void;
};

export default function ReviewSettings({ intervals, disabled, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => intervals.map(String));
  const [error, setError] = useState("");

  const openSettings = () => {
    setDraft(intervals.map(String));
    setError("");
    dialogRef.current?.showModal();
  };
  const closeSettings = () => dialogRef.current?.close();

  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = draft.map(Number);
    if (!draft.every((value) => /^\d+$/.test(value.trim())) ||
        !parsed.every((value) => Number.isSafeInteger(value) && value > 0)) {
      setError("每次複習間隔都要填大於 0 的整數天。");
      return;
    }
    try {
      onSave(parsed);
      closeSettings();
    } catch {
      setError("這次沒有存成功，請確認瀏覽器允許儲存資料後再試。");
    }
  };

  return (
    <>
      <button type="button" className="progress-nav-link" disabled={disabled} onClick={openSettings}>
        複習設定
      </button>
      <dialog ref={dialogRef} className="review-settings" aria-labelledby="review-settings-heading">
        <h2 id="review-settings-heading">複習設定</h2>
        <p>每次從最後聽懂的時間起算。儲存會立即更新各單元的複習時間，累計 {LISTENING_TARGET} 次聽懂後完成。</p>
        <form onSubmit={saveSettings}>
          <fieldset>
            <legend>每次複習前的等待天數</legend>
            <div className="review-settings__intervals">
              {draft.map((value, index) => (
                <label key={index}>
                  <span>第 {index + 1} 次複習</span>
                  <span>
                    <input type="number" min="1" step="1" inputMode="numeric" required value={value}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setDraft((current) => current.map((entry, i) => i === index ? nextValue : entry));
                        setError("");
                      }}
                    />
                    天
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p className="review-settings__error" role="alert">{error}</p>}
          <div className="review-settings__actions">
            <button type="button" onClick={() => { setDraft(DEFAULT_REVIEW_INTERVALS.map(String)); setError(""); }}>
              恢復預設值
            </button>
            <button type="button" onClick={closeSettings}>取消</button>
            <button type="submit" className="button button--primary">儲存設定</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
