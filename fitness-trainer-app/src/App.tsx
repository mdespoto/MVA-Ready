import { NavLink, Route, Routes } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Clients from "./pages/Clients";
import ClientDetail from "./pages/ClientDetail";
import Finance from "./pages/Finance";
import Settings from "./pages/Settings";

function App() {
  return (
    <div className="app-shell">
      <nav className="sidebar">
        <div className="brand">🏋️ Moj Trener</div>
        <NavLink to="/" end className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          Danas
        </NavLink>
        <NavLink to="/klijenti" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          Klijenti
        </NavLink>
        <NavLink to="/financije" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          Financije
        </NavLink>
        <NavLink to="/postavke" className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}>
          Postavke
        </NavLink>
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
