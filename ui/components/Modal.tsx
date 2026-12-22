import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

// A native dialog opened with showModal(): Escape closes it, focus stays inside it and goes back to the button that
// opened it, and the page behind cannot be reached. A click on the dimmed page around it closes it too.
export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children }) => {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!isOpen || !el) return;
    el.showModal();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
    // The page behind stays still while the dialog is open, and scrolls again however the dialog goes away.
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
      el.close();
    };
  }, [isOpen]);

  // Every way out goes through the dialog's own close(), which hands focus back, then tells the opener.
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="m-auto p-0 w-[calc(100%-2rem)] max-w-3xl max-h-[85vh] overflow-hidden rounded-2xl bg-bonewhite text-charcoal shadow-2xl backdrop:bg-charcoal/60 backdrop:backdrop-blur-sm"
    >
      {isOpen && (
        <div className="flex flex-col max-h-[85vh]">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4 border-b border-olive/10 bg-softclay/50">
            <h2 id={titleId} className="text-lg sm:text-xl font-bold text-charcoal">{title}</h2>
            <button
              type="button"
              aria-label={t('alerts.close')}
              onClick={() => dialog.current?.close()}
              className="shrink-0 p-2 rounded-full text-charcoal/70 hover:bg-olive/10 hover:text-danger transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-olive/60"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="p-4 sm:p-6 overflow-y-auto overscroll-contain bg-noise">{children}</div>
        </div>
      )}
    </dialog>
  );
};
