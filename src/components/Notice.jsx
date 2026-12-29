import Icon from "./Icon";

export default function Notice({ type = "error", children }) {
  if (!children) return null;
  return (
    <p className={`notice notice-${type}`} role={type === "error" ? "alert" : "status"}>
      <Icon name={type === "error" ? "alert" : "check"} size={18} />
      <span>{children}</span>
    </p>
  );
}
