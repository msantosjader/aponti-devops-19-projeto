import {
  Activity,
  ArrowRight,
  Box,
  FileText,
  KeyRound,
  RotateCcw,
  Search,
  Server,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';
import { platformService } from '../services/platformService';
import type { Application, AuthUser, VpsServer } from '../types/domain';
import { canConfigureIntegrations, canManageUsers } from '../utils/rbac';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  onOpenApiConfig: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  detail: string;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  user,
  onOpenApiConfig,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [apps, setApps] = useState<Application[]>([]);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useKeyboardShortcut({ key: 'Escape', ctrlOrMeta: false, enabled: open }, onClose);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    Promise.all([platformService.listApps(), platformService.listServers()]).then(
      ([appList, srvList]) => {
        setApps(appList);
        setServers(srvList);
      },
    );
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (to: string) => {
      navigate(to);
      onClose();
    };

    const nav: PaletteItem[] = [
      { id: 'nav-home', group: 'Navegação', label: 'Visão Geral', detail: 'KPIs, frota e deploys recentes', action: () => go('/') },
      { id: 'nav-servers', group: 'Navegação', label: 'Servidores VPS', detail: 'Telemetria SSH e planos Terraform', action: () => go('/servers') },
      { id: 'nav-apps', group: 'Navegação', label: 'Aplicações', detail: 'Serviços Docker/GHCR e ambientes', action: () => go('/apps') },
      { id: 'nav-deploys', group: 'Navegação', label: 'Deploys & Rollback', detail: 'Histórico consolidado e logs', action: () => go('/deploys') },
      { id: 'nav-audit', group: 'Navegação', label: 'Trilha de Auditoria', detail: 'Eventos imutáveis e CSV', action: () => go('/audit') },
    ];

    if (canManageUsers(user.role)) {
      nav.push({
        id: 'nav-users',
        group: 'Navegação',
        label: 'Usuários & Acessos',
        detail: 'Gestão de perfis RBAC',
        action: () => go('/users'),
      });
    }
    if (canConfigureIntegrations(user.role)) {
      nav.push({
        id: 'nav-integrations',
        group: 'Navegação',
        label: 'Integrações GitHub',
        detail: 'Organização e PAT GHCR',
        action: () => go('/integrations'),
      });
    }

    const appItems: PaletteItem[] = apps.map((app) => ({
      id: `app-${app.id}`,
      group: 'Aplicações',
      label: app.name,
      detail: `${app.stack} · ${app.environments.map((e) => e.environment).join(', ')}`,
      action: () => go(`/apps/${app.id}`),
    }));

    const serverItems: PaletteItem[] = servers.map((srv) => ({
      id: `srv-${srv.id}`,
      group: 'Servidores VPS',
      label: srv.name,
      detail: `${srv.host}:${srv.sshPort} · ${srv.status}`,
      action: () => go('/servers'),
    }));

    const actionItems: PaletteItem[] = [
      {
        id: 'act-api',
        group: 'Ações rápidas',
        label: 'Configurar Backend FastAPI',
        detail: 'Alternar Modo Local / API Real e testar /health',
        action: () => {
          onClose();
          onOpenApiConfig();
        },
      },
    ];

    const all = [...appItems, ...serverItems, ...nav, ...actionItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((item) =>
      `${item.label} ${item.detail} ${item.group}`.toLowerCase().includes(q),
    );
  }, [apps, servers, query, user.role, navigate, onClose, onOpenApiConfig]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const renderGroupIcon = (group: string) => {
    if (group === 'Aplicações') return <Box size={14} className="text-blue-400 shrink-0" />;
    if (group === 'Servidores VPS') return <Server size={14} className="text-sky-400 shrink-0" />;
    if (group === 'Ações rápidas')
      return <SlidersHorizontal size={14} className="text-blue-400 shrink-0" />;
    return <Activity size={14} className="text-slate-400 shrink-0" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-xs pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos rápidos"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-xl surface-modal overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-blue-950/80">
          <Search size={16} className="text-blue-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ir para aplicação, servidor VPS, tela ou ação..."
            aria-label="Pesquisar comandos, aplicações e servidores"
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800/80"
            aria-label="Fechar busca rápida"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              Nenhum resultado encontrado para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.action}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-blue-600/20 text-white' : 'text-slate-300 hover:bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderGroupIcon(item.group)}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {item.label}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {item.group} · {item.detail}
                      </div>
                    </div>
                  </div>
                  <ArrowRight
                    size={14}
                    className={`shrink-0 ${isSelected ? 'text-blue-400' : 'text-slate-600'}`}
                    aria-hidden="true"
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#060a14] border-t border-blue-950/70 flex items-center justify-between text-[11px] font-mono text-slate-500">
          <span>↑↓ navegar · Enter abrir · Esc fechar</span>
          <span className="inline-flex items-center gap-2 text-slate-400">
            <RotateCcw size={11} aria-hidden="true" />
            <KeyRound size={11} aria-hidden="true" />
            <Users size={11} aria-hidden="true" />
            <FileText size={11} aria-hidden="true" />
          </span>
        </div>
      </div>
    </div>
  );
}
