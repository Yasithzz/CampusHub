import { useId, useState } from "react";
import { suggestQuestions } from "./fields";

/**
 * The question text box. While it has focus it shows a row of suggestions, like a phone keyboard:
 * tap one, or use ↑ ↓ and Enter. Picking one also sets a matching answer type.
 */
export default function QuestionInput({ index, value, onChange, onPick, pool, exclude }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const inputId = useId();
  const suggestions = open ? suggestQuestions(value, pool, exclude) : [];
  const show = suggestions.length > 0;

  const pick = (q) => {
    onPick(q);
    setActive(-1);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (!show) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(suggestions[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="field question-input">
      <label htmlFor={inputId}>Question {index + 1}</label>
      <input
        id={inputId}
        required
        maxLength={120}
        value={value}
        placeholder="Start typing, e.g. Faculty"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
      />
      {show && (
        <ul className="suggest" id={listId} role="listbox" aria-label="Suggested questions">
          {suggestions.map((q, i) => (
            <li
              key={q.label}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? "suggest-chip active" : "suggest-chip"}
              // keep focus in the text box so the click is not lost
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(q)}
            >
              {q.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
