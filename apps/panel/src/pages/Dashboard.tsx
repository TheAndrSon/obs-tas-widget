import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutGrid, Plus } from 'lucide-react';
import {
  formatMoney,
  formatTimer,
  type AuctionLotsState,
  type AuctionRulesWidgetState,
  type AuctionTimerWidgetState,
  type GoalBarState,
  type PriceTagState,
  type PrizeBarState,
  type QueueState,
  type RouletteState,
  type TimerPublicState,
} from '@obs-widgets/core';
import { api, type WidgetSummary } from '../api';
import { Button, Card, EmptyState, PageHead, PageLoader, StatusChip, useToast } from '../components/ui';
import { WIDGET_GROUPS, widgetCountLabel, widgetGroup } from '../widget-groups';

const TYPE_LABEL: Record<string, string> = {
  'donate-timer': 'Таймер',
  'price-tag': 'Цена за минуту',
  'goal-bar': 'Полоска доната',
  'prize-bar': 'Призовая полоска',
  roulette: 'Призовая рулетка',
  'auction-wheel': 'Колесо удачи',
  'auction-lots': 'Лоты аукциона',
  'auction-timer': 'Таймер аукциона',
  'auction-rules': 'Правила аукциона',
  queue: 'Очередь заданий',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [widgets, setWidgets] = useState<WidgetSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () => {
      api
        .widgets()
        .then((list) => {
          if (alive) {
            setWidgets(list);
            setError('');
          }
        })
        .catch((reason: Error) => {
          if (alive) setError(reason.message);
        });
    };

    load();
    const interval = window.setInterval(load, 2000);
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', load);
    };
  }, []);

  return (
    <>
      <PageHead
        title="Дашборд"
        subtitle="Добавленные виджеты и их состояние в реальном времени"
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
        <div className="dashboard-groups">
          {[
            ...WIDGET_GROUPS.map((group) => ({
              group,
              items: widgets
                .filter((widget) => widgetGroup(widget.type).id === group.id)
                .sort((a, b) => group.types.indexOf(a.type) - group.types.indexOf(b.type)),
            })),
            {
              group: {
                id: 'other',
                title: 'Другие виджеты',
                description: 'Самостоятельные виджеты без общей логики.',
                types: [],
              },
              items: widgets.filter((widget) => widgetGroup(widget.type).id === 'other'),
            },
          ]
            .filter((entry) => entry.items.length > 0)
            .map(({ group, items }) => (
              <section className="widget-group" key={group.id}>
                <div className="widget-group-head">
                  <div>
                    <h2>{group.title}</h2>
                    <p>{group.description}</p>
                  </div>
                  <span className="catalog-group-count">{widgetCountLabel(items.length)}</span>
                </div>
                <div className="widget-group-grid">
                  {items.map((widget) => (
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
              </section>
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
  const timer = widget.type === 'donate-timer' ? (widget.state as TimerPublicState | null) : null;
  const price = widget.type === 'price-tag' ? (widget.state as PriceTagState | null) : null;
  const goal = widget.type === 'goal-bar' ? (widget.state as GoalBarState | null) : null;
  const prize = widget.type === 'prize-bar' ? (widget.state as PrizeBarState | null) : null;
  const roulette =
    widget.type === 'roulette' || widget.type === 'auction-wheel'
      ? (widget.state as RouletteState | null)
      : null;
  const queue = widget.type === 'queue' ? (widget.state as QueueState | null) : null;
  const auctionLots = widget.type === 'auction-lots' ? (widget.state as AuctionLotsState | null) : null;
  const auctionTimer = widget.type === 'auction-timer' ? (widget.state as AuctionTimerWidgetState | null) : null;
  const auctionRules = widget.type === 'auction-rules' ? (widget.state as AuctionRulesWidgetState | null) : null;

  let tone: 'ok' | 'warn' | 'muted' | 'danger' = 'muted';
  let label = 'нет данных';

  if (timer) {
    tone = timer.remaining <= 0 ? 'danger' : timer.running ? 'ok' : 'warn';
    label = timer.remaining <= 0 ? 'время вышло' : timer.running ? 'идёт' : 'пауза';
  } else if (price) {
    tone = price.price > 0 ? 'ok' : 'warn';
    label = price.price > 0 ? 'активен' : 'нет источника';
  } else if (goal) {
    tone = 'ok';
    label = 'активен';
  } else if (prize) {
    tone = prize.active ? 'ok' : 'warn';
    label = prize.active ? `сегментов: ${prize.passed}` : 'выключена';
  } else if (roulette) {
    tone = roulette.spinning ? 'ok' : roulette.pending > 0 ? 'warn' : 'muted';
    label = roulette.spinning ? 'крутится' : roulette.pending > 0 ? `в очереди ${roulette.pending}` : 'ожидает';
  } else if (queue) {
    tone = queue.items.length > 0 ? 'ok' : 'muted';
    label = `${queue.items.length} заданий`;
  } else if (auctionLots) {
    tone = auctionLots.lots.length > 0 ? 'ok' : 'muted';
    label = `${auctionLots.lots.length} лотов`;
  } else if (auctionTimer) {
    tone = auctionTimer.finished ? 'danger' : auctionTimer.running ? 'ok' : 'warn';
    label = auctionTimer.finished ? 'завершён' : auctionTimer.running ? 'идёт' : 'пауза';
  } else if (auctionRules) {
    tone = 'muted';
    label = `${auctionRules.text.length} символов`;
  }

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

        {timer ? (
          <>
            <div className="widget-timer">
              {formatTimer(timer.remaining, timer.timeFormat)}
            </div>
            <div className="widget-meta">
              <span>{formatMoney(timer.price, timer.currency)} / мин</span>
              <span>
                {formatMoney(timer.goalRaised, timer.currency)} из{' '}
                {formatMoney(timer.goalMax, timer.currency)}
              </span>
            </div>
            <div className="widget-bars">
              <span className="mini-bar">
                <i style={{ width: `${timer.timerBarPct}%` }} />
              </span>
              <span className="mini-bar mini-bar-goal">
                <i style={{ width: `${timer.goalPct}%` }} />
              </span>
            </div>
          </>
        ) : null}

        {price ? (
          <>
            <div className="widget-timer">{formatMoney(price.price, price.currency)}</div>
            <div className="widget-meta">
              <span>Цена за минуту</span>
              <span>{price.label}</span>
            </div>
          </>
        ) : null}

        {goal ? (
          <>
            <div className="widget-timer widget-timer-goal">
              {formatMoney(goal.raised, goal.currency)}
            </div>
            <div className="widget-meta">
              <span>{goal.label}</span>
              <span>из {formatMoney(goal.goalMax, goal.currency)}</span>
            </div>
            <div className="widget-bars">
              <span className="mini-bar mini-bar-goal">
                <i style={{ width: `${goal.goalPct}%` }} />
              </span>
            </div>
          </>
        ) : null}

        {prize ? (
          <>
            <div className="widget-timer widget-timer-goal">
              {formatMoney(prize.raised, prize.currency)}
            </div>
            <div className="widget-meta">
              <span>Сегментов: {prize.passed}</span>
              <span>из {formatMoney(prize.max, prize.currency)}</span>
            </div>
            <div className="widget-bars">
              <span className="mini-bar">
                <i style={{ width: `${Math.min(100, (prize.raised / prize.max) * 100)}%` }} />
              </span>
            </div>
          </>
        ) : null}

        {roulette ? (
          <>
            <div className="widget-timer widget-timer-goal">{roulette.pending}</div>
            <div className="widget-meta">
              <span>Прокрутов в очереди</span>
              <span>{roulette.lastWinner ?? 'ещё не крутилась'}</span>
            </div>
          </>
        ) : null}

        {queue ? (
          <>
            <div className="widget-timer widget-timer-goal">{queue.items.length}</div>
            <div className="widget-meta">
              <span>{queue.title}</span>
              <span>{queue.items[0]?.text ?? 'пусто'}</span>
            </div>
          </>
        ) : null}

        {auctionLots ? (
          <>
            <div className="widget-timer">{auctionLots.lots.length}</div>
            <div className="widget-meta">
              <span>{auctionLots.name}</span>
              <span>{formatMoney(auctionLots.total, 'RUB')}</span>
            </div>
          </>
        ) : null}

        {auctionTimer ? (
          <>
            <div className="widget-timer">{formatTimer(auctionTimer.remaining, 'hhmmss')}</div>
            <div className="widget-meta">
              <span>{auctionTimer.name}</span>
              <span>{auctionTimer.finished ? auctionTimer.endedText : auctionTimer.label}</span>
            </div>
          </>
        ) : null}

        {auctionRules ? (
          <>
            <div className="widget-timer widget-timer-goal">{auctionRules.text.length}</div>
            <div className="widget-meta">
              <span>{auctionRules.title}</span>
              <span>{auctionRules.text.slice(0, 48) || 'пусто'}</span>
            </div>
          </>
        ) : null}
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
