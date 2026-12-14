import { Link, NavLink, useNavigate } from "react-router-dom";
import Avatar from "./Avatar";
import { useAuth } from "../auth-context";
import Logo from "./Logo";
import NotificationBell from "./NotificationBell";

const linkClass = ({ isActive }) => (isActive ? "nav-link active" : "nav-link");

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isSuper = user?.role === "SUPER_ADMIN";

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="wordmark">
          <Logo />
          CampusHub
        </Link>

        <nav aria-label="Main navigation" className="nav">
          <NavLink to="/" end className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/events" className={linkClass}>
            Events
          </NavLink>
          <NavLink to="/clubs" className={linkClass}>
            Clubs
          </NavLink>
          {/* Students and club admins have their own space; super admins look after clubs and users instead. */}
          {user && !isSuper && (
            <NavLink to="/me" className={linkClass}>
              My space
            </NavLink>
          )}
          {user?.role === "CLUB_ADMIN" && (
            <NavLink to="/manage" className={linkClass}>
              My clubs
            </NavLink>
          )}
          {isSuper && (
            <>
              <NavLink to="/manage" className={linkClass}>
                Manage clubs
              </NavLink>
              <NavLink to="/admin/users" className={linkClass}>
                Users
              </NavLink>
            </>
          )}
        </nav>

        <div className="auth-area">
          {user ? (
            <>
              <NotificationBell key={user.id} />
              <Link to="/settings" className="who" title="Account settings">
                <Avatar name={user.name} imageId={user.avatarId} className="who-avatar" />
                <span className="who-name">{user.name}</span>
                <span className="sr-only">, account settings</span>
              </Link>
              <button type="button" className="btn btn-ghost btn-small" onClick={handleLogout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-small">
                Log in
              </Link>
              <Link to="/register" className="btn btn-primary btn-small">
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
