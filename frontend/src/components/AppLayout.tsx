import {
  Activity,
  Box,
  ChevronRight,
  FileText,
  KeyRound,
  LogOut,
  Menu,
  RotateCcw,
  Search,
  Server,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import apontiMark from '../assets/aponti-mark.svg';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';
import { getApiSettings } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser, UserRole } from '../types/domain';
import { canConfigureIntegrations, canManageUsers, getRoleLabel } from '../utils/rbac';
import { ApiConfigModal } from './ApiConfigModal';
import { CommandPalette } from './CommandPalette';

interface AppLayoutProps {
  user: AuthUser;
  onLogout: () => void;
  onSwitchUser: (user: AuthUser) => void;
  onRefreshKey: () => void;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Visão Geral',
  '/servers': 'Servidores VPS',
  '/apps': 'Aplicações',
  '/deploys': 'Deploys & Rollback',
  '/users': 'Usuários & Acessos',
  '/integrations': 'Integrações GitHub',
  '/audit': 'Auditoria',
};

const QUICK_SWITCH_EMAILS: Record<UserRole, string> = {
  admin: 'jader@terabits.com.br',
  developer: 'walisson@terabits.com.br',
  viewer: 'suporte@terabits.com.br',
};

export function AppLayout({
  user,
  onLogout,
  onSwitchUser,
  onRefreshKey,
}: AppLayoutProps) {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const apiSettings = getApiSettings();

  const togglePalette = useCallback(() => {
    setPaletteOpen((prev) => !prev);
  }, []);

  useKeyboardShortcut({ key: 'k', ctrlOrMeta: true }, togglePalette);

  const currentSection = location.pathname.startsWith('/apps/')
    ? 'Detalhes da Aplicação'
    : ROUTE_TITLES[location.pathname] ?? 'Visão Geral';

  const navItems = [
    { to: '/', label: 'Visão Geral', icon: Activity, end: true },
    { to: '/servers', label: 'Servidores VPS', icon: Server, end: false },
    { to: '/apps', label: 'Aplicações', icon: Box, end: false },
    { to: '/deploys', label: 'Deploys & Rollback', icon: RotateCcw, end: false },
    { to: '/audit', label: 'Auditoria', icon: FileText, end: false },
  ];

  const adminItems = [
    {
      to: '/users',
      label: 'Usuários & Acessos',
      icon: Users,
      visible: canManageUsers(user.role),
    },
    {
      to: '/integrations',
      label: 'Integrações GitHub',
      icon: KeyRound,
      visible: canConfigureIntegrations(user.role),
    },
  ].filter((item) => item.visible);

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const handleQuickRoleSwitch = async (nextRole: UserRole) => {
    if (nextRole === user.role) return;
    try {
      const switched = await platformService.loginQuickProfile(QUICK_SWITCH_EMAILS[nextRole]);
      onSwitchUser(switched);
    } catch {
      // ignore if user removed
    }
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#070c18] border-r border-blue-950/75 shadow-[8px_0_30px_-14px_rgba(0,0,0,0.85)]">
      <div className="px-5 py-5 border-b border-blue-950/70 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={apontiMark}
            alt=""
            aria-hidden="true"
            className="w-8 h-8 rounded-lg shrink-0 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.65)]"
          />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-tight text-white truncate">
              Aponti Deploy
            </div>
            <div className="text-xs text-slate-400 truncate">Terabits Tecnologia</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Fechar menu de navegação"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Menu principal">
        <div className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30 shadow-[0_6px_18px_-8px_rgba(37,99,235,0.55)]'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/90 border border-transparent'
                  }`
                }
              >
                <Icon size={16} className="shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {adminItems.length > 0 && (
          <div>
            <div className="px-3 mb-2 text-xs font-medium text-slate-500">Administração</div>
            <div className="space-y-1">
              {adminItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30 shadow-[0_6px_18px_-8px_rgba(37,99,235,0.55)]'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/90 border border-transparent'
                      }`
                    }
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-blue-950/70 space-y-3 bg-[#050914]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-950/80 border border-blue-800/60 text-blue-300 font-display text-xs font-bold grid place-items-center shrink-0">
            {initials || 'AP'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-100 truncate">{user.name}</div>
            <div className="text-xs text-blue-400 truncate">{getRoleLabel(user.role)}</div>
          </div>
        </div>
        <div className="font-mono text-[11px] text-slate-500 truncate">{user.email}</div>

        {apiSettings.mode === 'local' && (
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#090f1f] border border-blue-950/70 rounded-lg">
            {(['admin', 'developer', 'viewer'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleQuickRoleSwitch(r)}
                aria-label={`Alternar para perfil ${r}`}
                className={`py-1 text-[11px] font-medium rounded transition-colors capitalize ${
                  user.role === r
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r === 'developer' ? 'Dev' : r}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-900/90 hover:bg-slate-800 hover:text-white border border-blue-950/80 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Encerrar sessão</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#050810] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{renderSidebarContent()}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-[#070c18]/92 backdrop-blur-md border-b border-blue-950/75 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800/80"
              aria-label="Abrir menu de navegação"
            >
              <Menu size={18} />
            </button>
            <nav aria-label="Navegação estrutural" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap hidden sm:inline">
                Aponti Deploy
              </span>
              <ChevronRight
                size={14}
                className="text-slate-600 shrink-0 hidden sm:inline"
                aria-hidden="true"
              />
              <span className="font-semibold text-slate-100 truncate">{currentSection}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#0c1426] hover:bg-[#111d36] hover:text-white border border-blue-950/80 hover:border-blue-500/40 rounded-lg transition-all whitespace-nowrap shrink-0"
              aria-label="Abrir busca rápida (Ctrl+K)"
            >
              <Search size={13} className="text-blue-400" aria-hidden="true" />
              <span className="hidden sm:inline">Busca rápida</span>
              <span className="font-mono text-[11px] text-slate-500 hidden md:inline">Ctrl+K</span>
            </button>

            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0c1426] hover:bg-[#111d36] border border-blue-950/80 hover:border-blue-500/40 rounded-lg transition-all whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal size={14} className="text-blue-400" aria-hidden="true" />
              <span>{apiSettings.mode === 'api' ? 'API FastAPI' : 'Modo Local'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1360px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {paletteOpen && (
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          user={user}
          onOpenApiConfig={() => setApiModalOpen(true)}
        />
      )}

      <ApiConfigModal
        open={apiModalOpen}
        onClose={() => setApiModalOpen(false)}
        onSettingsChanged={onRefreshKey}
      />
    </div>
  );
}
