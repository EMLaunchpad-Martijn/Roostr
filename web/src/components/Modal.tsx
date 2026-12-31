"use client";

import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  /** Het id van de titel van het venster. */
  labelledBy: string;
  /**
   * Sluit het venster (Escape, of de browser die het sluit). Zonder onClose kan het venster niet met Escape
   * dicht, bv. als er eerst een keuze nodig is.
   */
  onClose?: () => void;
  /** Extra klassen; de standaard legt het venster over het hele scherm met een donkere achtergrond. */
  className?: string;
  children: ReactNode;
} & { [data: `data-${string}`]: string | boolean | undefined };

const base = "fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-center justify-center bg-ink-deep/40 p-4 backdrop:bg-transparent open:flex";

/**
 * Een venster dat de rest van de pagina afschermt (een echte modale dialog): de focus springt erin en blijft
 * erin met Tab, Escape sluit het, een schermlezer leest alleen het venster, en bij het sluiten keert de focus
 * terug naar de knop waarmee het openging.
 */
export function Modal({ labelledBy, onClose, className = "", children, ...data }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={`${base} ${className}`}
      onCancel={(e) => {
        // Escape: het venster sluit via de pagina (die het weghaalt), niet zelf.
        e.preventDefault();
        close.current?.();
      }}
      onClose={() => {
        // Sloot de browser het toch (bv. twee keer Escape), dan beslist de pagina; kan het niet dicht, dan blijft het open.
        if (close.current) close.current();
        else if (ref.current && !ref.current.open) ref.current.showModal();
      }}
      {...data}
    >
      {children}
    </dialog>
  );
}
