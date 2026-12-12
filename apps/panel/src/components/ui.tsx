import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Check, Copy, Palette } from 'lucide-react';

// ------------------------------------------------------------------ toasts

type ToastItem = { id: number; message: string; tone: 'ok' | 'error' };
type PushToast = (message: string, tone?: 'ok' | 'error') => void;

const ToastContext = createContext<PushToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback<PushToast>((message, tone = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-host" aria-live="polite">
        {items.slice(-3).map((item, index, visible) => (
          <div
            key={item.id}
            className={`toast toast-${item.tone} ${index === 0 && visible.length === 3 ? 'toast-fade' : ''}`}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): PushToast {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}

// ------------------------------------------------------------------ buttons

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  loading?: boolean;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={`btn btn-${variant} btn-${size} ${className}`.trim()}
    >
      {loading ? <span className="spinner" aria-hidden /> : icon}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
};

export function IconButton({ label, children, className = '', ...rest }: IconButtonProps) {
  return (
    <button type="button" {...rest} aria-label={label} title={label} className={`icon-btn ${className}`.trim()}>
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ layout

export function Card({
  children,
  className = '',
  padded = true,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
} & HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={`card ${padded ? 'card-padded' : ''} ${className}`.trim()}>
      {children}
    </section>
  );
}

export function PageHead({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  const headRef = useRef<HTMLElement | null>(null);
  const [headHidden, setHeadHidden] = useState(false);

  useEffect(() => {
    const node = headRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => setHeadHidden(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <header className="page-head" ref={headRef}>
        <div className="page-head-main">
          {back}
          <div>
            <h1 className="page-title">{title}</h1>
            {subtitle ? <p className="page-sub">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </header>
      {back && headHidden ? <div className="floating-back">{back}</div> : null}
    </>
  );
}

export function StatusChip({
  tone,
  children,
}: {
  tone: 'ok' | 'warn' | 'muted' | 'danger';
  children: ReactNode;
}) {
  return (
    <span className={`chip chip-${tone}`}>
      <i />
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ forms

export function Field({
  label,
  help,
  children,
  htmlFor,
}: {
  label: string;
  help?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}

export function TextInput({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      onDragStart={(event) => {
        event.preventDefault();
        rest.onDragStart?.(event);
      }}
      className={`input ${className}`.trim()}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  onCommit,
  min,
  max,
  className = '',
  ...rest
}: {
  value: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  min?: number;
  max?: number;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const commit = () => {
    const parsed = Number(draft.replace(',', '.'));
    let next = Number.isFinite(parsed) ? parsed : (min ?? 0);
    if (typeof min === 'number') next = Math.max(min, next);
    if (typeof max === 'number') next = Math.min(max, next);
    const step = Number(rest.step);
    if (Number.isFinite(step) && step > 0) {
      next = Math.round(next / step) * step;
      next = Math.round(next * 1e6) / 1e6;
      if (typeof min === 'number') next = Math.max(min, next);
      if (typeof max === 'number') next = Math.min(max, next);
    }
    setDraft(String(next));
    onChange(next);
    onCommit?.(next);
  };

  const sanitize = (raw: string): string => {
    let value = raw.replace(/[^\d.,-]/g, '');
    if (typeof min === 'number' && min >= 0) {
      value = value.replace(/-/g, '');
    } else {
      value = value.replace(/(?!^)-/g, '');
    }
    const separator = value.search(/[.,]/);
    if (separator !== -1) {
      value =
        value.slice(0, separator + 1) +
        value.slice(separator + 1).replace(/[.,]/g, '');
    }
    return value.slice(0, 14);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      maxLength={14}
      className={`input ${className}`.trim()}
      value={focused ? draft : String(value)}
      onFocus={(event) => {
        setFocused(true);
        setDraft(String(value));
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const raw = sanitize(event.target.value);
        setDraft(raw);
        if (raw.trim() !== '' && raw !== '-' && raw !== '.' && raw !== ',') {
          const parsed = Number(raw.replace(',', '.'));
          if (Number.isFinite(parsed)) onChange(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onDragStart={(event) => event.preventDefault()}
    />
  );
}

export function TextArea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...rest}
      onDragStart={(event) => {
        event.preventDefault();
        rest.onDragStart?.(event);
      }}
      className={`input textarea ${className}`.trim()}
    />
  );
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={`input select ${className}`.trim()}>
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  help,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <div className="switch-row">
      <div className="switch-text">
        <span className="switch-label">{label}</span>
        {help ? <p className="field-help">{help}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}

export function RangeField({
  value,
  min,
  max,
  step,
  onChange,
  label,
  help,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  label: string;
  help?: string;
}) {
  return (
    <div className="field">
      <div className="range-head">
        <span className="field-label">{label}</span>
        <span className="range-value">{value}</span>
      </div>
      <input
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}

export function ColorField({
  value,
  onChange,
  label,
  help,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  help?: string;
  disabled?: boolean;
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="color-row">
        <label
          className="color-swatch"
          title={label}
          style={{ '--swatch-color': value } as CSSProperties}
        >
          <Palette size={26} strokeWidth={1.6} aria-hidden />
          <span className="color-swatch-dot" style={{ background: value }} />
          <input
            type="color"
            value={value}
            aria-label={label}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
        <input
          className="input mono"
          value={value}
          aria-label={`${label}, HEX`}
          disabled={disabled}
          spellCheck={false}
          onDragStart={(event) => event.preventDefault()}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const input = document.createElement('textarea');
      input.value = value;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="copy-field">
      <code>{value}</code>
      <button type="button" className="copy-btn" onClick={copy} aria-label="Скопировать ссылку">
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? 'Скопировано' : 'Копировать'}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ misc

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h2>{title}</h2>
      {text ? <p>{text}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ height = 20, width = '100%' }: { height?: number; width?: string }) {
  return <span className="skeleton" style={{ height, width }} />;
}

export function PageLoader() {
  return (
    <div className="page-loader">
      <Skeleton height={28} width="220px" />
      <Skeleton height={120} />
      <Skeleton height={120} />
    </div>
  );
}
