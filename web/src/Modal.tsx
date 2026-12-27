import { tr } from "../../ui/i18n";
import { useLayoutEffect, useId, useRef, type ReactNode } from "react";

/** Native dialog supplies modal focus containment and keyboard dismissal. */
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      // React can remove the dialog before native focus restoration completes.
      queueMicrotask(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          document.activeElement === document.body &&
          !document.querySelector("dialog[open]")
        ) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"app-modal" + (wide ? " app-modal-wide" : "")}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <h2 id={heading}>{tr(title)}</h2>
      {children}
    </dialog>
  );
}

export type Confirmation = {
  title: string;
  message: string;
  action: string;
  proceed: () => void;
};

export function ConfirmDialog({
  confirmation,
  close,
}: {
  confirmation: Confirmation;
  close: () => void;
}) {
  return (
    <Modal title={confirmation.title} close={close}>
      <p>{tr(confirmation.message)}</p>
      <div className="dialog-actions">
        <button autoFocus onClick={close}>
          {tr("Cancel")}
        </button>
        <button
          className="danger"
          onClick={() => {
            close();
            confirmation.proceed();
          }}
        >
          {tr(confirmation.action)}
        </button>
      </div>
    </Modal>
  );
}
