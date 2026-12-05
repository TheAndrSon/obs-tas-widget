import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Button } from './ui';
import { Sheet } from './Sheet';

type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type ConfirmRequest = ConfirmOptions & { resolve: (value: boolean) => void };

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setRequest({ ...options, resolve });
      }),
    [],
  );

  const close = (value: boolean) => {
    request?.resolve(value);
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Sheet
        open={Boolean(request)}
        onClose={() => close(false)}
        title={request?.title ?? 'Подтвердите действие'}
      >
        {request ? (
          <div className="confirm-dialog">
            <p>{request.message}</p>
            <div className="sheet-actions">
              <Button type="button" variant="ghost" onClick={() => close(false)}>
                {request.cancelLabel ?? 'Отмена'}
              </Button>
              <Button
                type="button"
                variant={request.danger ? 'danger' : 'primary'}
                onClick={() => close(true)}
              >
                {request.confirmLabel ?? 'Подтвердить'}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm must be used inside ConfirmProvider');
  return context;
}
