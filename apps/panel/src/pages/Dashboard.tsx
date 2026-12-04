import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutGrid, Plus } from 'lucide-react';
import { formatMoney, formatTimer } from '@obs-widgets/core';
import { api, type WidgetSummary } from '../api';
import { Button, Card, EmptyState, PageHead, PageLoader, StatusChip, useToast } from '../components/ui';

const TYPE_LABEL: Record<string, string> = {
  'donate-timer': 'Донат-тикер',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [widgets, setWidgets] = useState<WidgetSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .widgets()
      .then(setWidgets)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  return (
    <>
      <PageHead
        title="Дашборд"
        subtitle="Добавленные виджеты и их состояние"
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={() => navigate('/widgets')}>
            Добавить виджет
          </Button>
        }
      />

      {error ? <Card className="danger-card">{error}</Card> : null}
      {!widgets && !error ? <PageLoader /> : null}

      {widgets && widgets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LayoutGrid size={28} />}
            title="На дашборде пока пусто"
            text="Откройте каталог, посмотрите превью и добавьте первый виджет."
            action={
              <Button variant="primary" icon={<Plus size={18} />} onClick={() => navigate('/widgets')}>
                Открыть каталог
              </Button>
            }
          />
        </Card>
      ) : null}

      {widgets && widgets.length > 0 ? (
        <div className="grid-cards">
          {widgets.map((widget) => (
            <WidgetCard
              key={widget.id}
              widget={widget}
              onOpen={() => navigate(`/widgets/${widget.id}`)}
              onLink={async () => {
                try {
                  await navigator.clipboard.writeText(widget.url);
                  toast('Ссылка для OBS скопирована');
                } catch {
                  toast('Не удалось скопировать ссылку', 'error');
                }
              }}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}

function WidgetCard({
  widget,
  onOpen,
  onLink,
}: {
  widget: WidgetSummary;
  onOpen: () => void;
  onLink: () => Promise<void>;
}) {
  const state = widget.state;
  const tone = !state ? 'muted' : state.remaining <= 0 ? 'danger' : state.running ? 'ok' : 'warn';
  const label = !state
    ? 'нет данных'
    : state.remaining <= 0
      ? 'время вышло'
      : state.running
        ? 'идёт'
        : 'пауза';

  return (
    <article className="widget-card">
      <button type="button" className="widget-card-main" onClick={onOpen}>
        <div className="widget-card-top">
          <div className="widget-card-title">
            <strong>{widget.name}</strong>
            <span>{TYPE_LABEL[widget.type] ?? widget.type}</span>
          </div>
          <StatusChip tone={tone}>{label}</StatusChip>
        </div>

        <div className="widget-timer">{state ? formatTimer(state.remaining, state.timeFormat) : '—'}</div>

        <div className="widget-meta">
          <span>{state ? `${formatMoney(state.price, state.currency)} / мин` : '—'}</span>
          <span>
            {state
              ? `${formatMoney(state.goalRaised, state.currency)} из ${formatMoney(state.goalMax, state.currency)}`
              : '—'}
          </span>
        </div>

        <div className="widget-bars">
          <span className="mini-bar">
            <i style={{ width: `${state?.timerBarPct ?? 0}%` }} />
          </span>
          <span className="mini-bar mini-bar-goal">
            <i style={{ width: `${state?.goalPct ?? 0}%` }} />
          </span>
        </div>
      </button>

      <footer className="widget-card-foot">
        <span>Открыть меню</span>
        <div className="widget-card-actions">
          <button
            type="button"
            className="mini-action"
            onClick={(event) => {
              event.stopPropagation();
              void onLink();
            }}
          >
            Ссылка
          </button>
          <ArrowRight size={16} />
        </div>
      </footer>
    </article>
  );
}
