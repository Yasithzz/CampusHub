import { Suspense, lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import ProtectedRoute from "./components/ProtectedRoute";
import Home from "./pages/Home";
import Events from "./pages/Events";
import Clubs from "./pages/Clubs";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import MySpace from "./pages/MySpace";
import Manage from "./pages/Manage";
import AdminUsers from "./pages/AdminUsers";
import EventDetail from "./pages/EventDetail";
import ClubDetail from "./pages/ClubDetail";
import AlbumDetail from "./pages/AlbumDetail";
import MyTickets from "./pages/tickets/MyTickets";
import OrderStatus from "./pages/tickets/OrderStatus";
import TicketSales from "./pages/tickets/TicketSales";
import EventRegistrations from "./pages/EventRegistrations";
import Settings from "./pages/Settings";
import Rankings from "./pages/Rankings";

// The scanner carries a QR decoder, so it loads only when someone opens it.
const ScanTickets = lazy(() => import("./pages/tickets/ScanTickets"));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/clubs" element={<Clubs />} />
          <Route path="/clubs/rankings" element={<Rankings />} />
          <Route path="/clubs/:id" element={<ClubDetail />} />
          <Route path="/albums/:id" element={<AlbumDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route
            path="/me"
            element={
              <ProtectedRoute roles={["STUDENT", "CLUB_ADMIN"]}>
                <MySpace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Settings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage"
            element={
              <ProtectedRoute roles={["CLUB_ADMIN", "SUPER_ADMIN"]}>
                <Manage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tickets"
            element={
              <ProtectedRoute>
                <MyTickets />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders/:id"
            element={
              <ProtectedRoute>
                <OrderStatus />
              </ProtectedRoute>
            }
          />
          <Route
            path="/scan/:id"
            element={
              <ProtectedRoute>
                <Suspense fallback={<p className="empty">Loading the scanner…</p>}>
                  <ScanTickets />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage/events/:id/tickets"
            element={
              <ProtectedRoute roles={["CLUB_ADMIN", "SUPER_ADMIN"]}>
                <TicketSales />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manage/events/:id/registrations"
            element={
              <ProtectedRoute roles={["CLUB_ADMIN", "SUPER_ADMIN"]}>
                <EventRegistrations />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute roles={["SUPER_ADMIN"]}>
                <AdminUsers />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}
