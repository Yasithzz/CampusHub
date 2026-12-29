import Icon from "./Icon";

/** Shown when a list has nothing in it yet: says what is missing and what to do next. */
export function EmptyState({ icon = "inbox", title, children, action }) {
  return (
    <div className="state">
      <span className="state-icon">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {action}
      </div>
    </div>
  );
}

/** Shown when something failed to load, with a way to try again. */
export function ErrorState({ title = "This didn't load", children, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <span className="state-icon">
        <Icon name="alert" size={22} />
      </span>
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {onRetry && (
          <button type="button" className="btn btn-ghost btn-small" onClick={onRetry}>
            <Icon name="refresh" size={16} /> Try again
          </button>
        )}
      </div>
    </div>
  );
}
