import { NavLink, Route, Routes } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Clients from "./pages/Clients";
import ClientDetail from "./pages/ClientDetail";
import Finance from "./pages/Finance";
import Settings from "./pages/Settings";
import { BrandMark, CalendarIcon, UsersIcon, CoinIcon, GearIcon } from "./icons";

function App() {
  return (
    <div className="app-shell">
      <nav className="sidebar">
        <div className="brand">
          <BrandMark />
          <div>
            Moj Trener
            <div className="brand-sub">Evidencija klijenata</div>
          </div>
        </div>
        <NavLink to="/" end className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          <CalendarIcon /> Danas
        </NavLink>
        <NavLink to="/klijenti" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          <UsersIcon /> Klijenti
        </NavLink>
        <NavLink to="/financije" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          <CoinIcon /> Financije
        </NavLink>
        <NavLink to="/postavke" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          <GearIcon /> Postavke
        </NavLink>
        <div className="sidebar-foot">Podaci se čuvaju lokalno u ovom pregledniku.</div>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/klijenti" element={<Clients />} />
          <Route path="/klijenti/:id" element={<ClientDetail />} />
          <Route path="/financije" element={<Finance />} />
          <Route path="/postavke" element={<Settings />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
