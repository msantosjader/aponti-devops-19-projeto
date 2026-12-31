import { X } from 'lucide-react';
import { useState } from 'react';

export interface Feedback {
  type: 'success' | 'error';
  text: string;
}

interface FeedbackBannerProps {
  feedback: Feedback | null;
  onDismiss?: () => void;
}

export function FeedbackBanner({ feedback, onDismiss }: FeedbackBannerProps) {
  const [dismissedText, setDismissedText] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<Feedback | null>(feedback);

  if (feedback !== lastFeedback) {
    setLastFeedback(feedback);
    setDismissedText(null);
  }

  if (!feedback || dismissedText === feedback.text) return null;

  const isError = feedback.type === 'error';
  const handleDismiss = () => {
    setDismissedText(feedback.text);
    onDismiss?.();
  };

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-xl border text-sm flex items-start justify-between gap-3 ${
        isError
          ? 'border-red-500/40 bg-red-950/40 text-red-200'
          : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
      }`}
    >
      <span className="leading-relaxed">{feedback.text}</span>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Fechar aviso"
        className={`p-0.5 rounded-md shrink-0 transition-colors ${
          isError
            ? 'text-red-300/80 hover:text-red-100 hover:bg-red-900/50'
            : 'text-emerald-300/80 hover:text-emerald-100 hover:bg-emerald-900/50'
        }`}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
