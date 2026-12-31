import { Check, Copy, Loader2, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface TerminalLogViewerProps {
  title: string;
  subtitle?: string;
  logs: string[];
  isRunning?: boolean;
  maxHeightClass?: string;
  headerActions?: React.ReactNode;
}

export function TerminalLogViewer({
  title,
  subtitle,
  logs,
  isRunning = false,
  maxHeightClass = 'max-h-80',
  headerActions,
}: TerminalLogViewerProps) {
  const [copied, setCopied] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isRunning) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [logs.length, isRunning]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(logs.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="rounded-xl border border-blue-950/80 bg-[#04070e] text-slate-100 overflow-hidden shadow-[0_18px_40px_-14px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(147,197,253,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#0a1224] border-b border-blue-950/80">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal size={14} className="text-blue-400 shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-medium text-slate-100 truncate">{title}</span>
          {subtitle && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-slate-400 truncate">{subtitle}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {headerActions}
          {isRunning && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-blue-400">
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              <span>Ao vivo</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white bg-slate-900 hover:bg-blue-950/70 border border-blue-950/80 rounded-md transition-colors whitespace-nowrap shrink-0"
            aria-label="Copiar logs do terminal"
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
        </div>
      </div>

      <div
        className={`p-4 font-mono text-xs leading-6 overflow-y-auto terminal-scroll ${maxHeightClass}`}
        data-testid="terminal-log-output"
      >
        {logs.length === 0 ? (
          <p className="text-slate-500">Nenhuma linha de log registrada para esta execução.</p>
        ) : (
          logs.map((line, index) => {
            const isError = /ERRO|FALH|HTTP 5\d\d|ERROR/i.test(line);
            const isSuccess =
              /HTTP 200 OK|concluído com sucesso|finalizado com sucesso|ready|listening/i.test(
                line,
              );
            return (
              <div key={`${index}-${line.slice(0, 18)}`} className="flex gap-3">
                <span className="select-none text-slate-600 tabular-nums w-6 text-right shrink-0">
                  {index + 1}
                </span>
                <span
                  className={
                    isError
                      ? 'text-red-400 break-words'
                      : isSuccess
                        ? 'text-emerald-400 break-words'
                        : 'text-slate-200 break-words'
                  }
                >
                  {line}
                </span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}
