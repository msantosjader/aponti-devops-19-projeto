export interface Feedback {
  type: 'success' | 'error';
  text: string;
}

export function FeedbackBanner({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  const isError = feedback.type === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-xl border text-sm ${
        isError
          ? 'border-red-500/40 bg-red-950/40 text-red-200'
          : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
      }`}
    >
      {feedback.text}
    </div>
  );
}
