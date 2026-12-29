import { useState } from "react";
import { api } from "../api";
import Icon from "./Icon";

/**
 * Ask to join a club, take the request back while it waits, or leave.
 * A club admin approves each request, so joining is not instant.
 */
export default function JoinButton({ club, onChanged, onError, small = false }) {
  const [busy, setBusy] = useState(false);
  const size = small ? " btn-small" : "";

  const run = async (action) => {
    setBusy(true);
    onError?.("");
    try {
      await action();
      await onChanged?.();
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (club.member) {
    return (
      <button
        type="button"
        className={`btn btn-ghost${size}`}
        disabled={busy}
        onClick={() =>
          window.confirm(`Leave ${club.name}? To join again you will need a club admin to approve you.`) &&
          run(() => api.del(`/clubs/${club.id}/join`))
        }
      >
        Leave club
      </button>
    );
  }
  if (club.requested) {
    return (
      <span className="join-pending">
        <span className="badge badge-pending" title="A club admin will approve or decline your request">
          <Icon name="hourglass" size={14} /> Request sent
        </span>
        <button
          type="button"
          className={`btn btn-ghost${size}`}
          disabled={busy}
          onClick={() => run(() => api.del(`/clubs/${club.id}/join`))}
        >
          Cancel request
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`btn btn-primary${size}`}
      disabled={busy}
      onClick={() => run(() => api.post(`/clubs/${club.id}/join`))}
    >
      {busy ? "Sending…" : "Request to join"}
    </button>
  );
}
