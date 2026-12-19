import * as React from 'react';

export interface ToastItem {
  id: string;
  title?: string;
  description?: string;
  variant?: 'default' | 'destructive';
}

type ToastInput = Omit<ToastItem, 'id'>;
type Listener = (toasts: ToastItem[]) => void;

const TOAST_LIMIT = 3;
const TOAST_DURATION_MS = 3500;

let memoryToasts: ToastItem[] = [];
const listeners = new Set<Listener>();
let toastCounter = 0;

function emit() {
  listeners.forEach((listener) => listener(memoryToasts));
}

function dismissToast(id: string) {
  memoryToasts = memoryToasts.filter((item) => item.id !== id);
  emit();
}

export function toast(input: ToastInput) {
  toastCounter += 1;
  const id = String(toastCounter);
  const next: ToastItem = { id, variant: 'default', ...input };
  memoryToasts = [next, ...memoryToasts].slice(0, TOAST_LIMIT);
  emit();

  window.setTimeout(() => {
    dismissToast(id);
  }, TOAST_DURATION_MS);

  return {
    id,
    dismiss: () => dismissToast(id),
  };
}

export function useToast() {
  const [toasts, setToasts] = React.useState<ToastItem[]>(memoryToasts);

  React.useEffect(() => {
    listeners.add(setToasts);
    return () => {
      listeners.delete(setToasts);
    };
  }, []);

  return {
    toasts,
    toast,
    dismiss: dismissToast,
  };
}
