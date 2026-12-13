import { COMMON_QUESTIONS, FIELD_TYPES, isStudentIdLabel, newKey } from "./fields";
import QuestionInput from "./QuestionInput";

const MAX_FIELDS = 15;

/** Lets the club admin add the extra questions students answer when they register. */
export default function FieldBuilder({ fields, onChange, pastQuestions = [] }) {
  // Questions this club asked before come first, then the common ones.
  const pool = [...pastQuestions.filter((q) => !isStudentIdLabel(q.label)), ...COMMON_QUESTIONS];
  const update = (i, patch) => onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const remove = (i) => onChange(fields.filter((_, j) => j !== i));
  const move = (i, delta) => {
    const next = [...fields];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    onChange(next);
  };
  const add = () =>
    onChange([...fields, { key: newKey(), label: "", type: "text", required: true, optionsText: "" }]);

  return (
    <fieldset className="builder">
      <legend>Registration questions</legend>
      <p className="hint">
        Name, email and <strong>student ID</strong> are always collected. Add anything else you need, such as
        faculty or T-shirt size. Suggestions appear while you type.
      </p>

      {fields.map((f, i) => (
        <div className="builder-row" key={f.key}>
          <div className="builder-main">
            <QuestionInput
              index={i}
              value={f.label}
              pool={pool}
              exclude={fields.map((other) => other.label)}
              onChange={(label) => update(i, { label })}
              onPick={(q) => update(i, { label: q.label, type: q.type, optionsText: (q.options ?? []).join("\n") })}
            />
            <label className="field">
              <span>Answer type</span>
              <select value={f.type} onChange={(e) => update(i, { type: e.target.value })}>
                {FIELD_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {isStudentIdLabel(f.label) && (
              <p className="builder-warn">Student ID is already asked on every registration, so you can remove this question.</p>
            )}
            {f.type === "select" && (
              <label className="field builder-options">
                <span>Options (one per line, at least 2)</span>
                <textarea
                  rows={3}
                  required
                  value={f.optionsText}
                  onChange={(e) => update(i, { optionsText: e.target.value })}
                />
              </label>
            )}
          </div>
          <div className="builder-tools">
            <label className="check">
              <input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} />
              Required
            </label>
            <div className="builder-buttons">
              <button type="button" className="icon-btn" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move question ${i + 1} down`}
                disabled={i === fields.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button type="button" className="icon-btn danger" aria-label={`Remove question ${i + 1}`} onClick={() => remove(i)}>
                ×
              </button>
            </div>
          </div>
        </div>
      ))}

      <button type="button" className="btn btn-ghost btn-small" onClick={add} disabled={fields.length >= MAX_FIELDS}>
        + Add question
      </button>
    </fieldset>
  );
}
