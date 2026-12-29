/** A grey placeholder block that shimmers while content loads. */
export default function Skeleton({ width = "100%", height = 16, className = "" }) {
  return <span className={`skeleton ${className}`} style={{ width, height }} aria-hidden="true" />;
}
