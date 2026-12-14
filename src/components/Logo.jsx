import { useId } from "react";

/**
 * The CampusHub mark: an open "C" around a glowing hub, with one node at its opening,
 * like a campus that people come into. Colours come from the brand gradient.
 */
export default function Logo({ className = "logo-mark" }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5b45f5" />
          <stop offset="0.55" stopColor="#9b4dff" />
          <stop offset="1" stopColor="#f0479b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="19" fill={`url(#${id}-bg)`} />
      <path
        className="logo-ring"
        d="M42.6 21.4A15 15 0 1 0 42.6 42.6"
        fill="none"
        stroke="#fff"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <circle className="logo-hub" cx="32" cy="32" r="5" fill="#c6f45e" />
      <circle className="logo-node" cx="49" cy="32" r="3.6" fill="#fff" />
    </svg>
  );
}
