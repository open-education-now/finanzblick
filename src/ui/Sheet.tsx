import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Füllt auf dem Handy die ganze Höhe. */
  full?: boolean;
}

/**
 * Dialog auf Basis von <dialog>: Fokusfalle, Escape und die Zurück-Geste
 * von Android liefert der Browser.
 */
export function Sheet({ title, onClose, children, footer, full }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.querySelector<HTMLElement>('h2'))?.focus();

    // Auf dem iPhone verdeckt die Tastatur sonst den unteren Rand.
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport) return;
      dialog.style.setProperty('--sicht', `${viewport.height}px`);
      dialog.style.setProperty('--unten', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={full ? 'sheet voll' : 'sheet'}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        // Chrome schließt nach wiederholtem Zurück auch ohne unser Zutun.
        if (e.target === ref.current && ref.current?.isConnected && !ref.current.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !full) onClose();
      }}
    >
      <div className="sheet-innen">
        <header className="sheet-kopf">
          <h2 id={titleId} tabIndex={-1}>{title}</h2>
          <button type="button" className="icon-knopf" aria-label="Schließen" onClick={onClose}>
            <X size={22} />
          </button>
        </header>
        <div className="sheet-inhalt">{children}</div>
        {footer && <footer className="sheet-fuss">{footer}</footer>}
      </div>
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  text: ReactNode;
  action: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function Confirm({ title, text, action, danger, onConfirm, onClose }: ConfirmProps) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="knopf-reihe">
          <button type="button" className="knopf leise" onClick={onClose}>Abbrechen</button>
          <button type="button" className={danger ? 'knopf gefahr' : 'knopf'} onClick={onConfirm}>{action}</button>
        </div>
      }
    >
      <div className="text">{text}</div>
    </Sheet>
  );
}
