import { useEffect, useMemo, useState } from 'react';
import { Gavel, RotateCcw, Trash2, Trophy, Users } from 'lucide-react';
import { formatMoney, type AuctionHistoryEntry } from '@obs-widgets/core';
import { api } from '../api';
import { Button, Card, EmptyState, StatusChip, useToast } from './ui';
import { useConfirm } from './Confirm';

function formatDate(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AuctionHistory() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState<AuctionHistoryEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setItems(await api.auctionHistory());
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const stats = useMemo(() => {
    const total = items.reduce((sum, item) => sum + item.total, 0);
    const lots = items.reduce((sum, item) => sum + item.lotCount, 0);
    const participants = new Set(
      items.flatMap((item) => item.lots.flatMap((lot) => lot.contributors.map((person) => person.name))),
    ).size;
    return { total, lots, participants };
  }, [items]);

  const entry = items.find((item) => item.id === selected) ?? null;

  const remove = async (item: AuctionHistoryEntry) => {
    if (
      !(await confirm({
        title: 'Удалить аукцион',
        message: `Удалить аукцион «${item.name}» из истории?`,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      setItems(await api.deleteAuctionHistory(item.id));
      if (selected === item.id) setSelected(null);
      toast('Аукцион удалён из истории');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const restore = async (item: AuctionHistoryEntry) => {
    if (
      !(await confirm({
        title: 'Восстановить лоты',
        message: `Восстановить лоты аукциона «${item.name}» в текущий аукцион?`,
        confirmLabel: 'Восстановить',
      }))
    ) {
      return;
    }
    try {
      await api.restoreAuctionHistory(item.id);
      toast('Лоты восстановлены в текущем аукционе');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  return (
    <div className="auction-history">
      <div className="history-metrics">
        <Card>
          <span>Аукционов</span>
          <strong>{items.length}</strong>
        </Card>
        <Card>
          <span>Общая сумма</span>
          <strong>{formatMoney(stats.total, 'RUB')}</strong>
        </Card>
        <Card>
          <span>Лотов</span>
          <strong>{stats.lots}</strong>
        </Card>
        <Card>
          <span>Участников</span>
          <strong>{stats.participants}</strong>
        </Card>
      </div>

      {error ? <Card className="danger-card">{error}</Card> : null}

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Gavel size={26} />}
            title="Завершённых аукционов нет"
            text="Завершите аукцион на вкладке «Аукцион» или после прокрута колеса."
          />
        </Card>
      ) : null}

      <div className="history-auction-list">
        {items.map((item) => (
          <Card key={item.id} className={`history-auction-card ${selected === item.id ? 'selected' : ''}`}>
            <button type="button" className="history-auction-main" onClick={() => setSelected(item.id)}>
              <div>
                <div className="history-auction-title">
                  <span className="auction-number">#{item.number}</span>
                  <strong>{item.name}</strong>
                  <StatusChip tone={item.method === 'wheel' ? 'ok' : 'muted'}>
                    {item.method === 'wheel' ? 'колесо' : 'лидер'}
                  </StatusChip>
                </div>
                <p className="muted">
                  {formatDate(item.startedAt)} · {item.lotCount} лотов · {item.donationCount} донатов ·{' '}
                  {item.participantCount} участников
                </p>
              </div>
              <div className="history-auction-total">
                <strong>{formatMoney(item.total, 'RUB')}</strong>
                <span>общий банк</span>
              </div>
              <div className="history-auction-winner">
                <Trophy size={16} />
                <div>
                  <span>Победитель</span>
                  <strong>{item.winner?.title ?? '—'}</strong>
                </div>
              </div>
            </button>
            <div className="history-auction-actions">
              <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={() => void restore(item)}>
                Восстановить
              </Button>
              <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => void remove(item)}>
                Удалить
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {entry ? (
        <Card>
          <div className="card-head">
            <h2 className="card-title">Лоты аукциона «{entry.name}»</h2>
            <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
              Свернуть
            </Button>
          </div>
          <div className="history-lot-table">
            {entry.lots.map((lot, index) => (
              <div className={`history-lot-row ${entry.winner?.lotId === lot.id ? 'winner' : ''}`} key={lot.id}>
                <span>{index + 1}</span>
                <div>
                  <strong>{lot.title}</strong>
                  <p className="muted">
                    {lot.contributors.length > 0
                      ? lot.contributors.map((person) => `${person.name} · ${formatMoney(person.amount, 'RUB')}`).join(', ')
                      : 'Без донатов'}
                  </p>
                </div>
                <strong>{formatMoney(lot.total, 'RUB')}</strong>
                <span>{lot.chance.toFixed(1)}%</span>
                {entry.winner?.lotId === lot.id ? <Trophy size={16} /> : <span />}
              </div>
            ))}
          </div>
          <p className="muted history-note">
            <Users size={14} /> Участников: {entry.participantCount}. Завершён {formatDate(entry.endedAt)}.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
