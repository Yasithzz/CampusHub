import { useEffect, useState } from "react";

/** A student ID box that only accepts letters, numbers and /, in capitals. */
export default function StudentIdInput({ value, onChange }) {
  const [warnedAt, setWarnedAt] = useState(0); // time a blocked character was typed

  // Keep the "only letters, numbers and /" warning on screen for a few seconds.
  useEffect(() => {
    if (!warnedAt) return undefined;
    const timer = setTimeout(() => setWarnedAt(0), 3000);
    return () => clearTimeout(timer);
  }, [warnedAt]);

  return (
    <label className="field">
      <span>
        Student ID<span className="req"> *</span>
      </span>
      <input
        required
        maxLength={30}
        pattern="[A-Za-z0-9/]+"
        title="Letters, numbers and / only"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={value}
        onChange={(e) => {
          if (/[^A-Za-z0-9/]/.test(e.target.value)) setWarnedAt(Date.now());
          onChange(e.target.value.replace(/[^A-Za-z0-9/]/g, "").toUpperCase());
        }}
      />
      {warnedAt ? (
        <small className="field-error">Only letters, numbers and / can be used.</small>
      ) : (
        <small className="hint">Letters, numbers and / only, e.g. IT21004567 or 2021/CS/045</small>
      )}
    </label>
  );
}
