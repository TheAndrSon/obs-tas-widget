import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, Sparkles } from 'lucide-react';
import { formatMoney, formatSeconds, type WidgetManifest } from '@obs-widgets/core';
import { api, type WidgetSummary } from '../api';
import { Sheet } from '../components/Sheet';
import {
  Button,
  Card,
  EmptyState,
  PageHead,
  PageLoader,
  StatusChip,
  useToast,
} from '../components/ui';

const TYPE_LABEL: Record<string, string> = {
  'donate-timer': 'Донат-тикер',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [widgets, setWidgets] = useState<WidgetSummary[] | null>(null);
  const [catalog, setCatalog] = useState<WidgetManifest[]>([]);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.widgets(), api.catalog()])
      .then(([list, manifests]) => {
        setWidgets(list);
        setCatalog(manifests);
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  const create = async (type: string) => {
    setCreating(type);
    try {
      const widget = await api.createWidget(type);
      toast('Виджет создан');
      navigate(`/widgets/${widget.id}`);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setCreating(null);
    }
  };

  return (
    <>
      <PageHead
        title="Виджеты"
        subtitle="Оверлеи для OBS и управление ими"
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={() => setSheet(true)}>
            Создать
          </Button>
        }
      />

      {error ? <Card className="danger-card">{error}</Card> : null}
      {!widgets && !error ? <PageLoader /> : null}

      {widgets && widgets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Sparkles size={28} />}
            title="Пока нет виджетов"
            text="Создайте первый донат-тикер и добавьте его в OBS."
            action={
              <Button variant="primary" icon={<Plus size={18} />} onClick={() => setSheet(true)}>
                Создать виджет
              </Button>
            }
          />
        </Card>
      ) : null}

      {widgets && widgets.length > 0 ? (
        <div className="grid-cards">
          {widgets.map((widget) => (
            <WidgetCard key={widget.id} widget={widget} onOpen={() => navigate(`/widgets/${widget.id}`)} />
          ))}
        </div>
      ) : null}

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Новый виджет">
        <div className="catalog">
          {catalog.map((manifest) => (
            <button
              key={manifest.id}
              type="button"
              className="catalog-item"
              disabled={creating !== null}
              onClick={() => void create(manifest.id)}
            >
              <div className="catalog-icon">
                <Sparkles size={20} />
              </div>
              <div className="catalog-text">
                <strong>{manifest.name}</strong>
                <span>
                  {TYPE_LABEL[manifest.id] ?? manifest.id} · {manifest.size.w}×{manifest.size.h}
                </span>
              </div>
              <ArrowRight size={18} className="catalog-arrow" />
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

function WidgetCard({ widget, onOpen }: { widget: WidgetSummary; onOpen: () => void }) {
  const state = widget.state;
  const tone = !state ? 'muted' : state.remaining <= 0 ? 'danger' : state.running ? 'ok' : 'warn';
  const label = !state ? 'нет данных' : state.remaining <= 0 ? 'время вышло' : state.running ? 'идёт' : 'пауза';

  return (
    <button type="button" className="widget-card" onClick={onOpen}>
      <div className="widget-card-top">
        <div className="widget-card-title">
          <strong>{widget.name}</strong>
          <span>{TYPE_LABEL[widget.type] ?? widget.type}</span>
        </div>
        <StatusChip tone={tone}>{label}</StatusChip>
      </div>

      <div className="widget-timer">{state ? formatSeconds(state.remaining) : '—'}</div>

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

      <div className="widget-card-foot">
        <span>Открыть</span>
        <ArrowRight size={16} />
      </div>
    </button>
  );
}
