import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import Notice from "../components/Notice";

const STEPS = ["email", "code", "password"];

/** Seconds left until a time, ticking down once a second. */
function useSecondsUntil(until) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
}

/** Forgot password: an emailed 6-digit code, then a new password. */
export default function ForgotPassword() {
  const { updateAccount } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState(location.state?.email ?? "");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [resendAt, setResendAt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const waitSeconds = useSecondsUntil(resendAt);

  const run = async (work) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (again = false) =>
    run(async () => {
      const sent = await api.post("/auth/forgot", { email });
      setMinutes(sent.minutes);
      setResendAt(Date.now() + sent.resendSeconds * 1000);
      setCode("");
      setStep("code");
      setNotice(again ? "We sent a new code. Use the newest email." : "");
    });

  const checkCode = (e) => {
    e.preventDefault();
    run(async () => {
      const { resetToken: token } = await api.post("/auth/forgot/verify", { email, code });
      setResetToken(token);
      setNotice("");
      setStep("password");
    });
  };

  const save = (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    run(async () => {
      const done = await api.post("/auth/forgot/reset", { email, resetToken, newPassword: password });
      updateAccount(done.user, done.token);
      navigate("/", { replace: true });
    });
  };

  const at = STEPS.indexOf(step);

  return (
    <div className="auth-card">
      <ol className="reset-steps" aria-label="Steps">
        {["Email", "Code", "New password"].map((label, i) => (
          <li key={label} className={i < at ? "done" : i === at ? "current" : undefined} aria-current={i === at ? "step" : undefined}>
            <span>{i < at ? "✓" : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {step === "email" && (
        <>
          <h1>Forgot your password?</h1>
          <p className="auth-sub">Enter the email you log in with. We'll send you a 6-digit code to reset your password.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCode();
            }}
          >
            <label className="field">
              <span>Email</span>
              <input type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <Notice>{error}</Notice>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Sending…" : "Send code"}
            </button>
          </form>
        </>
      )}

      {step === "code" && (
        <>
          <h1>Check your email</h1>
          <p className="auth-sub">
            If <strong>{email}</strong> has a CampusHub account, a 6-digit code is on its way. It works for {minutes} minutes.
            Check your spam folder if you can't see it.
          </p>
          <form onSubmit={checkCode}>
            <label className="field">
              <span>6-digit code</span>
              <input
                className="otp-input"
                required
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                placeholder="••••••"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </label>
            <Notice type="success">{notice}</Notice>
            <Notice>{error}</Notice>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Verify code"}
            </button>
          </form>
          <p className="reset-again">
            Didn't get it?{" "}
            <button type="button" className="link-button" disabled={busy || waitSeconds > 0} onClick={() => sendCode(true)}>
              {waitSeconds > 0 ? `Send a new code in ${waitSeconds}s` : "Send a new code"}
            </button>
            {" · "}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setStep("email");
                setError("");
                setNotice("");
              }}
            >
              Use another email
            </button>
          </p>
        </>
      )}

      {step === "password" && (
        <>
          <h1>Choose a new password</h1>
          <p className="auth-sub">Code verified. Your new password logs you in here and logs you out on other devices.</p>
          <form onSubmit={save}>
            <label className="field">
              <span>New password</span>
              <input
                type="password"
                required
                autoFocus
                minLength={6}
                maxLength={100}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <small className="hint">At least 6 characters.</small>
            </label>
            <label className="field">
              <span>Confirm new password</span>
              <input
                type="password"
                required
                minLength={6}
                maxLength={100}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            <Notice>{error}</Notice>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Saving…" : "Save password and log in"}
            </button>
          </form>
        </>
      )}

      <p className="auth-switch">
        Remembered it? <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}
