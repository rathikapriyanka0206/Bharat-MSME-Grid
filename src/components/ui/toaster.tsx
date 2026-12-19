import { X } from 'lucide-react';
import { useToast } from '@/src/hooks/use-toast';
import { cn } from '@/src/lib/utils';

export function Toaster() {
  const { toasts, dismiss } = useToast();

  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className={cn(
            'flex items-start justify-between gap-3 rounded-xl border p-4 shadow-xl backdrop-blur-md transition-all',
            item.variant === 'destructive'
              ? 'border-[#FF5656]/50 bg-[#1B1111] text-white'
              : 'border-white/15 bg-[#121212] text-white'
          )}
        >
          <div className="space-y-1">
            {item.title && <p className="text-sm font-semibold leading-none">{item.title}</p>}
            {item.description && (
              <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5656]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
