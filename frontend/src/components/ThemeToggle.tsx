import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isLight ? 'Ativar modo escuro' : 'Ativar modo claro'}
      title={isLight ? 'Ativar modo escuro' : 'Ativar modo claro'}
      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border border-blue-950/80 bg-[#0c1426] hover:bg-[#111d36] text-slate-300 hover:text-white transition-colors shrink-0 ${className}`}
    >
      {isLight ? (
        <Moon size={15} className="text-blue-600" aria-hidden="true" />
      ) : (
        <Sun size={15} className="text-amber-300" aria-hidden="true" />
      )}
    </button>
  );
}
