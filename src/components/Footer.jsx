import { Link } from "react-router-dom";
import { useAuth } from "../auth-context";
import Logo from "./Logo";

export default function Footer() {
  const { user } = useAuth();
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link to="/" className="wordmark wordmark-light">
            <Logo />
            <span>
              Campus<span className="wordmark-hub">Hub</span>
            </span>
          </Link>
          <p>Every club and every event on campus, in one place. Made for students, run by students.</p>
        </div>
        <nav aria-label="Explore" className="footer-col">
          <h2>Explore</h2>
          <Link to="/events">Workshops &amp; Events</Link>
          <Link to="/clubs">Clubs</Link>
          <Link to="/clubs/rankings">Club rankings</Link>
        </nav>
        <nav aria-label="Account" className="footer-col">
          <h2>Account</h2>
          {user ? (
            <>
              {user.role !== "SUPER_ADMIN" && <Link to="/me">My space</Link>}
              <Link to="/settings">Settings</Link>
            </>
          ) : (
            <>
              <Link to="/register">Create an account</Link>
              <Link to="/login">Log in</Link>
            </>
          )}
        </nav>
        <div className="footer-col">
          <h2>For clubs</h2>
          <p>Post events, sell tickets through PayHere and scan QR passes at the door.</p>
        </div>
      </div>
      <div className="footer-copy">
        <span>© {new Date().getFullYear()} CampusHub</span>
        <span>Made by students, for clubs and events on campus</span>
      </div>
    </footer>
  );
}
