import {
  Activity,
  Box,
  FileText,
  KeyRound,
  Layers,
  LogOut,
  RotateCcw,
  Server,
  Terminal,
  Users,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import type { AuthUser } from '../types/domain';

interface AppLayoutProps {
  user: AuthUser;
  onLogout: () => void;
}

export function AppLayout({ user, onLogout }: AppLayoutProps) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Terminal size={18} />
          </div>
          <div>
            <div className="brand-title">Aponti Deploy</div>
            <div className="brand-sub">Terabits PaaS • MVP</div>
          </div>
        </div>

        <nav className="nav-list">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Activity size={17} />
            Visão Geral
          </NavLink>
          <NavLink
            to="/servers"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Server size={17} />
            Servidores VPS
          </NavLink>
          <NavLink
            to="/apps"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Box size={17} />
            Aplicações
          </NavLink>
          <NavLink
            to="/deploys"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <RotateCcw size={17} />
            Deploys &amp; Rollback
          </NavLink>
          <NavLink
            to="/users"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Users size={17} />
            Usuários &amp; Acessos
          </NavLink>
          <NavLink
            to="/integrations"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <KeyRound size={17} />
            Integrações (Admin)
          </NavLink>
          <NavLink
            to="/audit"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <FileText size={17} />
            Auditoria
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div
              className="user-avatar"
              style={{
                display: 'grid',
                placeItems: 'center',
                background: 'var(--accent-cyan-dim)',
                color: 'var(--accent-cyan)',
                fontWeight: 700,
                fontSize: '0.82rem',
              }}
            >
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="user-name">
                {user.name} <span className="badge badge-neutral mono">{user.role}</span>
              </div>
              <div className="user-org mono">{user.email}</div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
            <LogOut size={14} />
            Sair
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.84rem' }}>
            <Layers size={15} color="#38bdf8" />
            <span style={{ color: 'var(--text-secondary)' }}>Sessão:</span>
            <strong className="mono">{user.email}</strong>
          </div>

          <span className="wireframe-pill">
            Wireframe Interativo • Dados simulados (sem API FastAPI conectada)
          </span>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
