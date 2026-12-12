import React, { useEffect, useId, useRef } from 'react';

/**
 * Modal confirmation using the native <dialog>: the browser handles focus
 * containment, Esc, the inert page behind it, and returning focus afterwards.
 * onClose(confirmed) runs however it closes; Esc counts as "no".
 */
export default function ConfirmDialog({ open, title, children, confirmLabel = 'OK', cancelLabel = 'Cancel', destructive = false, onClose }) {
  const ref = useRef(null);
  const safeRef = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start on the safe choice: Cancel for destructive actions, otherwise the main button.
      safeRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    const handleClose = () => {
      const confirmed = dialog.returnValue === 'confirm';
      dialog.returnValue = ''; // browsers differ on clearing it after Esc
      onCloseRef.current?.(confirmed);
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  const confirmClass = destructive
    ? 'bg-red-600 text-white hover:bg-red-700'
    : 'bg-indigo-600 text-white hover:bg-indigo-700';

  return (
    <dialog ref={ref} aria-labelledby={titleId} closedby="any" className="rounded-lg shadow-xl p-0 max-w-md w-[calc(100%-2rem)] backdrop:bg-black/50">
      <form method="dialog" className="p-6">
        <h1 id={titleId} className="text-lg font-bold text-gray-800 mb-2">{title}</h1>
        <div className="text-gray-700 mb-4">{children}</div>
        <div className="flex gap-3 justify-end">
          {cancelLabel && (
            <button value="cancel" ref={destructive ? safeRef : undefined} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300">
              {cancelLabel}
            </button>
          )}
          <button value="confirm" ref={destructive ? undefined : safeRef} className={`px-4 py-2 rounded-lg ${confirmClass}`}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
