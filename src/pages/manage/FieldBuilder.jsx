import { FIELD_TYPES, newKey } from "./fields";

const MAX_FIELDS = 15;

/** Lets the club admin add the extra questions students answer when they register. */
export default function FieldBuilder({ fields, onChange }) {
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
        Name and email are collected automatically. Add anything else you need from students, such as
        student ID, faculty or T-shirt size.
      </p>

      {fields.map((f, i) => (
        <div className="builder-row" key={f.key}>
          <div className="builder-main">
            <label className="field">
              <span>Question {i + 1}</span>
              <input
                required
                maxLength={120}
                value={f.label}
                placeholder="e.g. Student ID"
                onChange={(e) => update(i, { label: e.target.value })}
              />
            </label>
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
