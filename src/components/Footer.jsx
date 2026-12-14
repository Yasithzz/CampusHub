import { Link } from "react-router-dom";
import { useAuth } from "../auth-context";
import Logo from "./Logo";

export default function Footer() {
  const { user } = useAuth();
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link to="/" className="wordmark">
            <Logo />
            CampusHub
          </Link>
          <p>Campus events and student clubs, all in one place.</p>
        </div>
        <nav aria-label="Footer" className="footer-links">
          <Link to="/events">Events</Link>
          <Link to="/clubs">Clubs</Link>
          <Link to="/clubs/rankings">Rankings</Link>
          {user ? (
            <Link to="/settings">Settings</Link>
          ) : (
            <>
              <Link to="/register">Create an account</Link>
              <Link to="/login">Log in</Link>
            </>
          )}
        </nav>
      </div>
      <p className="footer-copy">© {new Date().getFullYear()} CampusHub</p>
    </footer>
  );
}
