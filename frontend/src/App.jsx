import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Layers } from 'lucide-react';
import LandingPage from './pages/LandingPage.jsx';
import SystemStatusPage from './pages/SystemStatusPage.jsx';

function Navbar() {
  return (
    <header className="sp-navbar">
      <div className="sp-container sp-navbar-inner">
        <NavLink to="/" className="sp-brand">
          <span className="sp-brand-badge">
            <Layers size={18} />
          </span>
          <span>StockPilot</span>
        </NavLink>
        <nav className="sp-nav-links" aria-label="Main navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `sp-nav-link${isActive ? ' active' : ''}`}
          >
            Overview
          </NavLink>
          <NavLink
            to="/status"
            className={({ isActive }) => `sp-nav-link${isActive ? ' active' : ''}`}
          >
            System Status
          </NavLink>
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Navbar />
      <main>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/status" element={<SystemStatusPage />} />
          <Route path="*" element={<LandingPage />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
