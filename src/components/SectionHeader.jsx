/**
 * The heading block that opens a section: a small label, the title, an optional line under it,
 * and an optional action (usually a "See all" link) on the right.
 */
export default function SectionHeader({ eyebrow, title, text, action, id, as = "h2" }) {
  const Heading = as;
  return (
    <div className="section-header">
      <div className="section-header-text">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <Heading id={id}>{title}</Heading>
        {text && <p>{text}</p>}
      </div>
      {action}
    </div>
  );
}
