import { useEffect, useId, useRef, type ReactNode } from "react";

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
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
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
      <h2 id={heading}>{title}</h2>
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
      <p>{confirmation.message}</p>
      <div className="dialog-actions">
        <button autoFocus onClick={close}>
          Cancel
        </button>
        <button
          className="danger"
          onClick={() => {
            close();
            confirmation.proceed();
          }}
        >
          {confirmation.action}
        </button>
      </div>
    </Modal>
  );
}
